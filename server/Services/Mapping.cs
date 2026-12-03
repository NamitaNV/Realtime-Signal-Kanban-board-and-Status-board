using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Models;

namespace RealTimeKanban.Api.Services;

public static class Mapping
{
    public static UserSummaryDto ToSummary(this User user) => new(
        user.Id,
        user.Name,
        user.Email,
        user.Title,
        user.Initials,
        user.AvatarColor);

    public static MemberDto ToMember(this BoardMember member) => new(
        member.User.Id,
        member.User.Name,
        member.User.Email,
        member.User.Title,
        member.User.Initials,
        member.User.AvatarColor,
        member.Role);

    public static CardDto ToCard(this Card card) => new(
        card.Id,
        card.ColumnId,
        card.Title,
        card.Description,
        card.Priority,
        card.Position,
        SplitLabels(card.Labels),
        card.Assignee?.ToSummary(),
        card.DueDate,
        card.CreatedBy.ToSummary(),
        card.CreatedAt,
        card.UpdatedAt);

    public static ColumnDto ToColumn(this BoardColumn column) => new(
        column.Id,
        column.Title,
        column.Accent,
        column.Position,
        column.WriteRole,
        column.WipLimit,
        column.Cards.OrderBy(x => x.Position).Select(x => x.ToCard()).ToList());

    public static ActivityDto ToActivity(this Activity activity) => new(
        activity.Id,
        activity.Type,
        activity.Text,
        activity.User.ToSummary(),
        activity.CardId,
        activity.CardTitle,
        activity.ColumnTitle,
        activity.CreatedAt);

    public static PermissionsDto ToPermissions(this BoardRole role) => new(
        CanEditBoard: role >= BoardRole.Admin,
        CanManageMembers: role >= BoardRole.Admin,
        CanManageColumns: role >= BoardRole.Admin,
        CanEditCards: role >= BoardRole.Member);

    public static List<string> SplitLabels(string labels) =>
        string.IsNullOrWhiteSpace(labels)
            ? []
            : labels.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();

    public static string JoinLabels(IEnumerable<string>? labels) =>
        string.Join(',', (labels ?? [])
            .Select(x => x.Trim())
            .Where(x => x.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(6));
}
