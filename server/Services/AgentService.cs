using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Data;
using RealTimeKanban.Api.Infrastructure;
using RealTimeKanban.Api.Models;
using RealTimeKanban.Api.Realtime;

namespace RealTimeKanban.Api.Services;

/// <summary>
/// The agent loop: perceive the board, plan with <see cref="AgentPlanner"/>, act
/// through guarded tool calls, then record what happened. Every run is persisted
/// as a <see cref="AgentRun"/> with one auditable <see cref="AgentAction"/> per
/// decision, and the same SignalR events a human edit would produce are broadcast.
/// </summary>
public sealed class AgentService(
    AppDbContext db,
    IAgentPlanner planner,
    IBoardRealtime realtime,
    ILogger<AgentService> logger)
{
    public const string AgentEmail = "flowbot@flowboard.dev";
    public static readonly Guid AgentUserId = Guid.Parse("99999999-9999-4999-8999-999999999999");

    private const string ActivityAssigned = "agent.assigned";
    private const string ActivityMoved = "agent.moved";
    private const string ActivityFlagged = "agent.flagged";
    private const string ActivityRun = "agent.run";

    public async Task<AgentStateDto> GetStateAsync(Guid boardId, Guid userId, CancellationToken ct = default)
    {
        await RequireAdminAsync(boardId, userId, ct);
        var settings = await LoadSettingsAsync(boardId, ct);
        var runs = await LoadRunsAsync(boardId, 12, ct);
        return new AgentStateDto(settings, runs);
    }

    public async Task<AgentSettingsDto> UpdateSettingsAsync(
        Guid boardId,
        Guid userId,
        UpdateAgentSettingsRequest request,
        CancellationToken ct = default)
    {
        await RequireAdminAsync(boardId, userId, ct);

        var now = DateTime.UtcNow;
        var settings = await db.AgentSettings.FirstOrDefaultAsync(x => x.BoardId == boardId, ct);
        if (settings is null)
        {
            settings = new AgentSettings { BoardId = boardId };
            db.AgentSettings.Add(settings);
        }

        settings.AutoRunEnabled = request.AutoRunEnabled;
        settings.AutoAssignHighPriority = request.AutoAssignHighPriority;
        settings.EnforceWipLimits = request.EnforceWipLimits;
        settings.FlagStaleCards = request.FlagStaleCards;
        settings.StaleDays = Math.Clamp(request.StaleDays, 1, 60);
        settings.MaxActionsPerRun = Math.Clamp(request.MaxActionsPerRun, 1, 20);
        settings.UpdatedAt = now;

        await db.SaveChangesAsync(ct);
        return ToDto(settings);
    }

    public async Task<AgentRunDto> RunManuallyAsync(
        Guid boardId,
        Guid userId,
        bool dryRun,
        CancellationToken ct = default)
    {
        var member = await RequireAdminAsync(boardId, userId, ct);
        return await ExecuteAsync(boardId, member.User, dryRun, AgentRunTrigger.Manual, ct);
    }

    public async Task RunScheduledAsync(Guid boardId, CancellationToken ct = default)
    {
        var settings = await LoadSettingsAsync(boardId, ct);
        if (!settings.AutoRunEnabled)
        {
            return;
        }

        await ExecuteAsync(boardId, null, dryRun: false, AgentRunTrigger.Schedule, ct);
    }

    private async Task<AgentRunDto> ExecuteAsync(
        Guid boardId,
        User? triggeredBy,
        bool dryRun,
        AgentRunTrigger trigger,
        CancellationToken ct)
    {
        var board = await db.Boards
            .AsSplitQuery()
            .Include(x => x.Columns)
            .Include(x => x.Cards).ThenInclude(x => x.Assignee)
            .Include(x => x.Cards).ThenInclude(x => x.CreatedBy)
            .Include(x => x.Members).ThenInclude(x => x.User)
            .FirstOrDefaultAsync(x => x.Id == boardId, ct)
            ?? throw new ApiException(404, "Board not found.");

        var agent = await db.Users.FirstOrDefaultAsync(x => x.Email == AgentEmail, ct)
            ?? throw new ApiException(500, "The board agent account is not seeded.");

        var settings = await LoadSettingsAsync(boardId, ct);
        var now = DateTime.UtcNow;
        var columns = board.Columns.OrderBy(x => x.Position).ToList();
        var lastColumn = columns.Count > 0 ? columns[^1] : null;

        var plan = planner.Plan(
            new AgentPlanContext(
                board.Cards
                    .OrderBy(x => x.Position)
                    .Select(x => new AgentPlanCard(
                        x.Id,
                        x.ColumnId,
                        x.Title,
                        x.Priority,
                        x.AssigneeId,
                        Mapping.SplitLabels(x.Labels),
                        x.UpdatedAt))
                    .ToList(),
                columns
                    .Select(x => new AgentPlanColumn(
                        x.Id,
                        x.Title,
                        x.Position,
                        x.WriteRole,
                        x.WipLimit,
                        board.Cards.Count(card => card.ColumnId == x.Id)))
                    .ToList(),
                board.Members
                    .Select(x => new AgentPlanMember(
                        x.UserId,
                        x.User.Name,
                        x.Role,
                        board.Cards.Count(card => card.AssigneeId == x.UserId && card.ColumnId != lastColumn?.Id)))
                    .ToList()),
            new AgentPolicy(
                settings.AutoAssignHighPriority,
                settings.EnforceWipLimits,
                settings.FlagStaleCards,
                settings.StaleDays,
                settings.MaxActionsPerRun),
            now);

        var run = new AgentRun
        {
            Id = Guid.NewGuid(),
            BoardId = board.Id,
            Board = board,
            Trigger = trigger,
            Status = AgentRunStatus.Proposed,
            DryRun = dryRun,
            TriggeredById = triggeredBy?.Id,
            TriggeredBy = triggeredBy,
            CreatedAt = now,
            Summary = string.Empty
        };

        // Background ticks should not fill the audit trail (or the activity feed)
        // with no-op runs, so quiet scheduled ticks are not persisted.
        if (trigger == AgentRunTrigger.Schedule && plan.Count == 0)
        {
            logger.LogDebug("Scheduled agent tick for board {BoardId} found nothing to do.", boardId);
            return new AgentRunDto(
                run.Id,
                board.Id,
                trigger,
                AgentRunStatus.Applied,
                false,
                0,
                0,
                "Checked every card — the board is already in good shape.",
                null,
                now,
                now,
                []);
        }

        db.AgentRuns.Add(run);

        var rows = new List<(AgentPlanAction Plan, AgentAction Row)>();
        for (var i = 0; i < plan.Count; i++)
        {
            var row = new AgentAction
            {
                Id = Guid.NewGuid(),
                Run = run,
                RunId = run.Id,
                Sequence = i + 1,
                Kind = plan[i].Kind,
                CardId = plan[i].CardId,
                CardTitle = plan[i].CardTitle,
                Detail = plan[i].Detail,
                Reason = plan[i].Reason,
                Status = plan[i].Kind == AgentActions.Blocked
                    ? AgentActionStatus.Skipped
                    : AgentActionStatus.Proposed,
                CreatedAt = now
            };
            rows.Add((plan[i], row));
            run.Actions.Add(row);
        }

        if (dryRun)
        {
            var planned = plan.Count(x => x.Kind != AgentActions.Blocked);
            run.Summary = Summarize(
                plan,
                planned,
                rows.Count(x => x.Row.Status == AgentActionStatus.Skipped),
                dryRun: true);
            run.Actions = run.Actions.OrderBy(x => x.Sequence).ToList();
            await db.SaveChangesAsync(ct);
            return ToDto(run);
        }

        var published = new List<PublishedChange>();
        var applied = 0;
        var skipped = 0;

        foreach (var (step, row) in rows)
        {
            if (step.Kind == AgentActions.Blocked)
            {
                skipped++;
                continue;
            }

            var card = board.Cards.FirstOrDefault(x => x.Id == step.CardId);
            if (card is null)
            {
                Skip(row, "The card no longer exists on this board.");
                skipped++;
                continue;
            }

            switch (step.Kind)
            {
                case AgentActions.Move:
                {
                    var source = columns.FirstOrDefault(x => x.Id == card.ColumnId);
                    var target = columns.FirstOrDefault(x => x.Id == step.ToColumnId);
                    if (source is null || target is null)
                    {
                        Skip(row, "That column no longer exists.");
                        skipped++;
                        continue;
                    }

                    if (source.Id == target.Id)
                    {
                        Skip(row, "The card is already in that column.");
                        skipped++;
                        continue;
                    }

                    var targetCount = board.Cards.Count(x => x.ColumnId == target.Id);
                    if (target.WipLimit is { } limit && targetCount >= limit)
                    {
                        Skip(row, $"{target.Title} is now at its WIP limit of {limit} cards.");
                        skipped++;
                        continue;
                    }

                    var previousColumn = source.Id;
                    var fromTitle = source.Title;
                    card.ColumnId = target.Id;
                    card.Position = targetCount;
                    card.UpdatedAt = now;
                    board.Version++;
                    board.UpdatedAt = now;

                    var activity = AddAgentActivity(
                        board,
                        agent,
                        ActivityMoved,
                        $"moved \"{card.Title}\" from {fromTitle} to {target.Title} to restore the WIP limit",
                        card,
                        target,
                        now);

                    applied++;
                    row.Status = AgentActionStatus.Applied;
                    published.Add(new PublishedChange(
                        BoardEventTypes.CardMoved,
                        card.Id,
                        previousColumn,
                        target.Id,
                        activity));
                    break;
                }

                case AgentActions.Assign:
                {
                    if (card.AssigneeId is not null)
                    {
                        Skip(row, "The card already has an owner.");
                        skipped++;
                        continue;
                    }

                    var assignee = board.Members.FirstOrDefault(x => x.UserId == step.AssigneeId);
                    if (assignee is null)
                    {
                        Skip(row, "That member is no longer on the board.");
                        skipped++;
                        continue;
                    }

                    card.AssigneeId = assignee.UserId;
                    card.Assignee = assignee.User;
                    card.UpdatedAt = now;
                    board.Version++;
                    board.UpdatedAt = now;

                    var activity = AddAgentActivity(
                        board,
                        agent,
                        ActivityAssigned,
                        $"assigned \"{card.Title}\" to {assignee.User.Name} for balance",
                        card,
                        null,
                        now);

                    applied++;
                    row.Status = AgentActionStatus.Applied;
                    published.Add(new PublishedChange(
                        BoardEventTypes.CardUpdated,
                        card.Id,
                        null,
                        null,
                        activity));
                    break;
                }

                case AgentActions.Label:
                {
                    var labels = Mapping.SplitLabels(card.Labels);
                    if (labels.Contains(AgentActions.StaleLabel, StringComparer.OrdinalIgnoreCase))
                    {
                        Skip(row, "The card is already flagged.");
                        skipped++;
                        continue;
                    }

                    if (labels.Count >= 6)
                    {
                        Skip(row, "The card already has the maximum number of labels.");
                        skipped++;
                        continue;
                    }

                    var idleDays = Math.Max(1, (int)Math.Floor((now - card.UpdatedAt).TotalDays));
                    card.Labels = Mapping.JoinLabels(labels.Append(AgentActions.StaleLabel));
                    card.UpdatedAt = now;
                    board.Version++;
                    board.UpdatedAt = now;

                    var activity = AddAgentActivity(
                        board,
                        agent,
                        ActivityFlagged,
                        $"flagged \"{card.Title}\" as stale after {idleDays} days without changes",
                        card,
                        null,
                        now);

                    applied++;
                    row.Status = AgentActionStatus.Applied;
                    published.Add(new PublishedChange(
                        BoardEventTypes.CardUpdated,
                        card.Id,
                        null,
                        null,
                        activity));
                    break;
                }

                default:
                    Skip(row, "Unsupported agent action.");
                    skipped++;
                    break;
            }
        }

        RenumberColumns(board);

        run.ActionsApplied = applied;
        run.ActionsSkipped = skipped;
        run.Status = AgentRunStatus.Applied;
        run.CompletedAt = DateTime.UtcNow;
        run.Summary = Summarize(plan, applied, skipped, dryRun: false);

        var runActivity = AddAgentActivity(
            board,
            agent,
            ActivityRun,
            run.Summary,
            null,
            null,
            run.CompletedAt.Value);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            var failed = new AgentRun
            {
                Id = Guid.NewGuid(),
                BoardId = boardId,
                Trigger = trigger,
                Status = AgentRunStatus.Failed,
                DryRun = false,
                TriggeredById = triggeredBy?.Id,
                CreatedAt = now,
                CompletedAt = DateTime.UtcNow,
                Summary = "The board changed while the agent was working, so nothing was applied."
            };
            db.AgentRuns.Add(failed);
            await db.SaveChangesAsync(ct);
            throw new ApiException(409, "The board changed while the agent was working. Nothing was applied — run it again.");
        }

        var runDto = ToDto(run);
        var actorSummary = agent.ToSummary();

        foreach (var change in published)
        {
            var card = board.Cards.First(x => x.Id == change.CardId);
            object data = change.Type == BoardEventTypes.CardMoved
                ? BuildMovedPayload(board, card, change.FromColumnId!.Value, change.ToColumnId!.Value)
                : card.ToCard();

            await PublishAsync(board.Id, new BoardEventDto(
                change.Type,
                board.Id,
                board.Version,
                null,
                data,
                change.Activity.ToActivity(),
                actorSummary));
        }

        await PublishAsync(board.Id, new BoardEventDto(
            BoardEventTypes.AgentRun,
            board.Id,
            board.Version,
            null,
            runDto,
            runActivity.ToActivity(),
            actorSummary));

        return runDto;
    }

    private CardMovedData BuildMovedPayload(Board board, Card card, Guid fromColumnId, Guid toColumnId)
    {
        var source = board.Cards
            .Where(x => x.ColumnId == fromColumnId)
            .OrderBy(x => x.Position)
            .Select(x => x.Id)
            .ToList();

        var target = board.Cards
            .Where(x => x.ColumnId == toColumnId)
            .OrderBy(x => x.Position)
            .Select(x => x.Id)
            .ToList();

        return new CardMovedData(
            card.Id,
            fromColumnId,
            toColumnId,
            Math.Max(0, target.IndexOf(card.Id)),
            card.ToCard(),
            source,
            target);
    }

    private static void RenumberColumns(Board board)
    {
        foreach (var group in board.Cards.GroupBy(x => x.ColumnId))
        {
            var ordered = group.OrderBy(x => x.Position).ThenBy(x => x.CreatedAt).ToList();
            for (var i = 0; i < ordered.Count; i++)
            {
                ordered[i].Position = i;
            }
        }
    }

    private static void Skip(AgentAction row, string reason)
    {
        row.Status = AgentActionStatus.Skipped;
        row.Reason = reason;
    }

    private Activity AddAgentActivity(
        Board board,
        User agent,
        string type,
        string text,
        Card? card,
        BoardColumn? column,
        DateTime now)
    {
        var activity = new Activity
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            User = agent,
            UserId = agent.Id,
            Type = type,
            Text = text,
            CardId = card?.Id,
            CardTitle = card?.Title,
            ColumnTitle = column?.Title,
            CreatedAt = now
        };

        db.Activities.Add(activity);
        return activity;
    }

    private async Task PublishAsync(Guid boardId, BoardEventDto boardEvent)
    {
        try
        {
            await realtime.PublishAsync(boardId, boardEvent);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not broadcast {EventType} for board {BoardId}.", boardEvent.Type, boardId);
        }
    }

    private static string Summarize(
        IReadOnlyList<AgentPlanAction> plan,
        int applied,
        int skipped,
        bool dryRun)
    {
        var moveCount = plan.Count(x => x.Kind == AgentActions.Move);
        var assignCount = plan.Count(x => x.Kind == AgentActions.Assign);
        var labelCount = plan.Count(x => x.Kind == AgentActions.Label);

        var total = applied + skipped;
        if (total == 0)
        {
            return "Checked every card — the board is already in good shape.";
        }

        if (applied == 0)
        {
            return $"No actions taken — {skipped} {Plural(skipped, "decision")} blocked.";
        }

        var parts = new List<string>();
        if (assignCount > 0)
        {
            parts.Add($"assign {assignCount} {Plural(assignCount, "card")}");
        }

        if (moveCount > 0)
        {
            parts.Add($"move {moveCount} {Plural(moveCount, "card")}");
        }

        if (labelCount > 0)
        {
            parts.Add($"flag {labelCount} stale {Plural(labelCount, "card")}");
        }

        var verb = dryRun ? "Would " : applied > 0 ? "Applied " : "Tried to ";
        var summary = parts.Count > 0
            ? $"{verb}{JoinParts(parts)}"
            : $"{verb}no changes";

        if (dryRun && skipped > 0)
        {
            summary += $" · {skipped} blocked";
        }
        else if (!dryRun && skipped > 0)
        {
            summary += $" · {skipped} {Plural(skipped, "action")} skipped";
        }

        return summary;
    }

    private static string JoinParts(List<string> parts) =>
        parts.Count switch
        {
            1 => parts[0],
            2 => $"{parts[0]} and {parts[1]}",
            _ => $"{string.Join(", ", parts.Take(parts.Count - 1))} and {parts[^1]}"
        };

    private static string Plural(int count, string word) => count == 1 ? word : $"{word}s";

    private async Task<AgentSettingsDto> LoadSettingsAsync(Guid boardId, CancellationToken ct)
    {
        var settings = await db.AgentSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.BoardId == boardId, ct);

        return settings is null
            ? new AgentSettingsDto(
                AgentSettingsDefaults.AutoRunEnabled,
                AgentSettingsDefaults.AutoAssignHighPriority,
                AgentSettingsDefaults.EnforceWipLimits,
                AgentSettingsDefaults.FlagStaleCards,
                AgentSettingsDefaults.StaleDays,
                AgentSettingsDefaults.MaxActionsPerRun,
                null)
            : ToDto(settings);
    }

    private async Task<IReadOnlyList<AgentRunDto>> LoadRunsAsync(Guid boardId, int limit, CancellationToken ct)
    {
        var runs = await db.AgentRuns
            .AsNoTracking()
            .AsSplitQuery()
            .Include(x => x.TriggeredBy)
            .Include(x => x.Actions)
            .Where(x => x.BoardId == boardId)
            .OrderByDescending(x => x.CreatedAt)
            .Take(Math.Clamp(limit, 1, 50))
            .ToListAsync(ct);

        return runs.Select(ToDto).ToList();
    }

    private static AgentSettingsDto ToDto(AgentSettings settings) => new(
        settings.AutoRunEnabled,
        settings.AutoAssignHighPriority,
        settings.EnforceWipLimits,
        settings.FlagStaleCards,
        settings.StaleDays,
        settings.MaxActionsPerRun,
        settings.UpdatedAt == default ? null : settings.UpdatedAt);

    private static AgentRunDto ToDto(AgentRun run) => new(
        run.Id,
        run.BoardId,
        run.Trigger,
        run.Status,
        run.DryRun,
        run.ActionsApplied,
        run.ActionsSkipped,
        run.Summary,
        run.TriggeredBy?.ToSummary(),
        run.CreatedAt,
        run.CompletedAt,
        run.Actions
            .OrderBy(x => x.Sequence)
            .Select(x => new AgentActionDto(
                x.Id,
                x.Sequence,
                x.Kind,
                x.CardId,
                x.CardTitle,
                x.Detail,
                x.Reason,
                x.Status))
            .ToList());

    private async Task<BoardMember> RequireAdminAsync(Guid boardId, Guid userId, CancellationToken ct)
    {
        var member = await db.BoardMembers
            .Include(x => x.User)
            .FirstOrDefaultAsync(x => x.BoardId == boardId && x.UserId == userId, ct)
            ?? throw new ApiException(403, "You don't have access to this board.");

        if (member.Role < BoardRole.Admin)
        {
            throw new ApiException(403, "Only board admins can configure or run the agent.");
        }

        return member;
    }

    private sealed record PublishedChange(
        string Type,
        Guid CardId,
        Guid? FromColumnId,
        Guid? ToColumnId,
        Activity Activity);
}
