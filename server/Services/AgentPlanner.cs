using RealTimeKanban.Api.Models;

namespace RealTimeKanban.Api.Services;

public sealed record AgentPolicy(
    bool AutoAssignHighPriority,
    bool EnforceWipLimits,
    bool FlagStaleCards,
    int StaleDays,
    int MaxActionsPerRun);

public sealed record AgentPlanCard(
    Guid Id,
    Guid ColumnId,
    string Title,
    CardPriority Priority,
    Guid? AssigneeId,
    IReadOnlyList<string> Labels,
    DateTime UpdatedAt);

public sealed record AgentPlanColumn(
    Guid Id,
    string Title,
    int Position,
    BoardRole WriteRole,
    int? WipLimit,
    int CardCount);

public sealed record AgentPlanMember(Guid Id, string Name, BoardRole Role, int OpenCards);

public sealed record AgentPlanContext(
    IReadOnlyList<AgentPlanCard> Cards,
    IReadOnlyList<AgentPlanColumn> Columns,
    IReadOnlyList<AgentPlanMember> Members);

public sealed record AgentPlanAction(
    string Kind,
    Guid CardId,
    string CardTitle,
    Guid? ToColumnId,
    string? ToColumnTitle,
    Guid? AssigneeId,
    string? AssigneeName,
    string? Label,
    string Detail,
    string Reason);

/// <summary>
/// Tool-call vocabulary shared by the planner and the executor.
/// </summary>
public static class AgentActions
{
    public const string Move = "move";
    public const string Assign = "assign";
    public const string Label = "label";
    public const string Blocked = "blocked";
    public const string StaleLabel = "stale";
}

/// <summary>
/// The reasoning seam. The default implementation is deterministic; an LLM
/// planner can implement this interface without touching the guarded executor.
/// </summary>
public interface IAgentPlanner
{
    IReadOnlyList<AgentPlanAction> Plan(AgentPlanContext context, AgentPolicy policy, DateTime now);
}

/// <summary>
/// Deterministic reasoning step of the board agent. The planner only reads a
/// snapshot and returns the next best set of tool calls; every call carries a
/// human-readable reason so the run stays auditable.
/// </summary>
public sealed class DeterministicAgentPlanner : IAgentPlanner
{
    private const int MaxBlockedNotes = 3;

    public IReadOnlyList<AgentPlanAction> Plan(
        AgentPlanContext context,
        AgentPolicy policy,
        DateTime now)
    {
        var actions = new List<AgentPlanAction>();
        var blocked = new List<AgentPlanAction>();

        if (context.Columns.Count < 2)
        {
            return actions;
        }

        var columns = context.Columns.OrderBy(x => x.Position).ToList();
        var first = columns[0];
        var last = columns[^1];
        var columnById = columns.ToDictionary(x => x.Id);
        var counts = columns.ToDictionary(x => x.Id, x => x.CardCount);
        var claimed = new HashSet<Guid>();
        var loads = context.Members.ToDictionary(x => x.Id, x => x.OpenCards);

        if (policy.EnforceWipLimits)
        {
            PlanWipMoves(context, policy, columns, columnById, counts, claimed, actions, blocked);
        }

        if (policy.AutoAssignHighPriority)
        {
            PlanAssignments(context, columns, last, columnById, loads, claimed, actions, blocked);
        }

        if (policy.FlagStaleCards)
        {
            PlanStaleLabels(context, policy, first, last, columnById, claimed, actions, now);
        }

        return actions
            .Take(Math.Clamp(policy.MaxActionsPerRun, 1, 50))
            .Concat(blocked.Take(MaxBlockedNotes))
            .ToList();
    }

    private static void PlanWipMoves(
        AgentPlanContext context,
        AgentPolicy policy,
        List<AgentPlanColumn> columns,
        Dictionary<Guid, AgentPlanColumn> columnById,
        Dictionary<Guid, int> counts,
        HashSet<Guid> claimed,
        List<AgentPlanAction> actions,
        List<AgentPlanAction> blocked)
    {
        foreach (var column in columns.Where(x => x.WipLimit is > 0))
        {
            var limit = column.WipLimit!.Value;
            while (counts[column.Id] > limit)
            {
                var victim = context.Cards
                    .Where(card => card.ColumnId == column.Id && !claimed.Contains(card.Id))
                    .OrderBy(card => (int)card.Priority)
                    .ThenBy(card => card.UpdatedAt)
                    .ThenBy(card => card.Title)
                    .FirstOrDefault();

                if (victim is null)
                {
                    break;
                }

                var target = columns
                    .Where(candidate => candidate.Position < column.Position)
                    .Where(candidate => candidate.WriteRole <= BoardRole.Admin)
                    .OrderByDescending(candidate => candidate.Position)
                    .FirstOrDefault(candidate =>
                        candidate.WipLimit is null || counts[candidate.Id] < candidate.WipLimit.Value);

                if (target is null)
                {
                    blocked.Add(new AgentPlanAction(
                        AgentActions.Blocked,
                        victim.Id,
                        victim.Title,
                        null,
                        null,
                        null,
                        null,
                        null,
                        $"{column.Title} is over its WIP limit of {limit} cards",
                        "No upstream column has free capacity, so the card stays put."));
                    break;
                }

                // Keep honouring the per-run action budget even when WIP is badly over.
                if (actions.Count >= policy.MaxActionsPerRun)
                {
                    return;
                }

                counts[column.Id]--;
                counts[target.Id]++;
                claimed.Add(victim.Id);
                actions.Add(new AgentPlanAction(
                    AgentActions.Move,
                    victim.Id,
                    victim.Title,
                    target.Id,
                    target.Title,
                    null,
                    null,
                    null,
                    $"Move \"{victim.Title}\" from {column.Title} to {target.Title}",
                    $"{column.Title} is over its WIP limit of {limit}; {target.Title} has capacity and accepts this role."));
            }
        }
    }

    private static void PlanAssignments(
        AgentPlanContext context,
        List<AgentPlanColumn> columns,
        AgentPlanColumn last,
        Dictionary<Guid, AgentPlanColumn> columnById,
        Dictionary<Guid, int> loads,
        HashSet<Guid> claimed,
        List<AgentPlanAction> actions,
        List<AgentPlanAction> blocked)
    {
        var candidates = context.Cards
            .Where(card => card.AssigneeId is null)
            .Where(card => card.ColumnId != last.Id)
            .Where(card => card.Priority >= CardPriority.High)
            .Where(card => !claimed.Contains(card.Id))
            .OrderByDescending(card => (int)card.Priority)
            .ThenBy(card => card.UpdatedAt)
            .ThenBy(card => card.Title)
            .ToList();

        foreach (var card in candidates)
        {
            if (!columnById.TryGetValue(card.ColumnId, out var column))
            {
                continue;
            }

            var eligible = context.Members
                .Where(member => member.Role >= BoardRole.Member && member.Role >= column.WriteRole)
                .OrderBy(member => loads.GetValueOrDefault(member.Id))
                .ThenBy(member => member.Name, StringComparer.OrdinalIgnoreCase)
                .ThenBy(member => member.Id)
                .FirstOrDefault();

            if (eligible is null)
            {
                blocked.Add(new AgentPlanAction(
                    AgentActions.Blocked,
                    card.Id,
                    card.Title,
                    null,
                    null,
                    null,
                    null,
                    null,
                    $"\"{card.Title}\" needs an owner in {column.Title}",
                    $"Nobody on the board has {RoleName(column.WriteRole)}+ access to {column.Title}."));
                continue;
            }

            if (actions.Count >= 50)
            {
                return;
            }

            var load = loads.GetValueOrDefault(eligible.Id);
            loads[eligible.Id] = load + 1;
            claimed.Add(card.Id);
            actions.Add(new AgentPlanAction(
                AgentActions.Assign,
                card.Id,
                card.Title,
                null,
                null,
                eligible.Id,
                eligible.Name,
                null,
                $"Assign \"{card.Title}\" to {eligible.Name}",
                $"\"{card.Title}\" is {card.Priority} priority with no owner, and {eligible.Name} has the lightest workload ({load} open {(load == 1 ? "card" : "cards")})."));
        }
    }

    private static void PlanStaleLabels(
        AgentPlanContext context,
        AgentPolicy policy,
        AgentPlanColumn first,
        AgentPlanColumn last,
        Dictionary<Guid, AgentPlanColumn> columnById,
        HashSet<Guid> claimed,
        List<AgentPlanAction> actions,
        DateTime now)
    {
        var days = Math.Clamp(policy.StaleDays, 1, 60);
        var threshold = now.AddDays(-days);

        var stale = context.Cards
            .Where(card => card.ColumnId != first.Id && card.ColumnId != last.Id)
            .Where(card => !card.Labels.Contains(AgentActions.StaleLabel, StringComparer.OrdinalIgnoreCase))
            .Where(card => card.UpdatedAt < threshold)
            .Where(card => !claimed.Contains(card.Id))
            .OrderBy(card => card.UpdatedAt)
            .ThenBy(card => card.Title)
            .ToList();

        foreach (var card in stale)
        {
            if (actions.Count >= 50)
            {
                return;
            }

            var column = columnById.GetValueOrDefault(card.ColumnId);
            var idleDays = Math.Max(days, (int)Math.Floor((now - card.UpdatedAt).TotalDays));
            claimed.Add(card.Id);
            actions.Add(new AgentPlanAction(
                AgentActions.Label,
                card.Id,
                card.Title,
                null,
                null,
                null,
                null,
                AgentActions.StaleLabel,
                $"Add the \"{AgentActions.StaleLabel}\" label to \"{card.Title}\"",
                $"Untouched in {column?.Title ?? "its column"} for {idleDays} days, past the {days}-day stale threshold."));
        }
    }

    private static string RoleName(BoardRole role) => role.ToString();
}
