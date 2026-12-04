using RealTimeKanban.Api.Models;

namespace RealTimeKanban.Api.Contracts;

public static class BoardEventTypes
{
    public const string BoardUpdated = "board.updated";
    public const string BoardDeleted = "board.deleted";
    public const string ColumnCreated = "column.created";
    public const string ColumnUpdated = "column.updated";
    public const string ColumnDeleted = "column.deleted";
    public const string CardCreated = "card.created";
    public const string CardUpdated = "card.updated";
    public const string CardMoved = "card.moved";
    public const string CardDeleted = "card.deleted";
    public const string MemberAdded = "member.added";
    public const string MemberUpdated = "member.updated";
    public const string MemberRemoved = "member.removed";
    public const string AgentRun = "agent.run";
}

public sealed record UserSummaryDto(
    Guid Id,
    string Name,
    string Email,
    string Title,
    string Initials,
    string AvatarColor);

public sealed record MemberDto(
    Guid Id,
    string Name,
    string Email,
    string Title,
    string Initials,
    string AvatarColor,
    BoardRole Role);

public sealed record CardDto(
    Guid Id,
    Guid ColumnId,
    string Title,
    string Description,
    CardPriority Priority,
    int Position,
    IReadOnlyList<string> Labels,
    UserSummaryDto? Assignee,
    DateTime? DueDate,
    UserSummaryDto CreatedBy,
    DateTime CreatedAt,
    DateTime UpdatedAt);

public sealed record ColumnDto(
    Guid Id,
    string Title,
    string Accent,
    int Position,
    BoardRole WriteRole,
    int? WipLimit,
    IReadOnlyList<CardDto> Cards);

public sealed record ActivityDto(
    Guid Id,
    string Type,
    string Text,
    UserSummaryDto Actor,
    Guid? CardId,
    string? CardTitle,
    string? ColumnTitle,
    DateTime CreatedAt);

public sealed record PermissionsDto(
    bool CanEditBoard,
    bool CanManageMembers,
    bool CanManageColumns,
    bool CanEditCards);

public sealed record BoardSnapshotDto(
    Guid Id,
    string Name,
    string Description,
    string Accent,
    int Version,
    BoardRole Role,
    PermissionsDto Permissions,
    IReadOnlyList<ColumnDto> Columns,
    IReadOnlyList<MemberDto> Members,
    IReadOnlyList<ActivityDto> Activity,
    DateTime CreatedAt,
    DateTime UpdatedAt);

public sealed record BoardSummaryDto(
    Guid Id,
    string Name,
    string Description,
    string Accent,
    BoardRole Role,
    int CardCount,
    int MemberCount,
    DateTime UpdatedAt);

public sealed record BoardEventDto(
    string Type,
    Guid BoardId,
    int Version,
    string? OperationId,
    object? Data,
    ActivityDto? Activity,
    UserSummaryDto? Actor);

public sealed record PresenceDto(Guid BoardId, IReadOnlyList<UserSummaryDto> Users);

public sealed record JoinBoardResult(Guid BoardId, IReadOnlyList<UserSummaryDto> OnlineUsers);

// Event payloads -------------------------------------------------------------

public sealed record CardMovedData(
    Guid CardId,
    Guid FromColumnId,
    Guid ToColumnId,
    int Index,
    CardDto Card,
    IReadOnlyList<Guid> SourceOrder,
    IReadOnlyList<Guid> TargetOrder);

public sealed record CardDeletedData(
    Guid CardId,
    Guid ColumnId,
    string Title,
    IReadOnlyList<Guid> ColumnOrder);

public sealed record ColumnDeletedData(Guid ColumnId);

public sealed record BoardDeletedData(Guid BoardId);

// Requests -------------------------------------------------------------------

public sealed record LoginRequest(string Email, string Password);

public sealed record DemoUserDto(
    Guid Id,
    string Name,
    string Email,
    string Title,
    string Initials,
    string AvatarColor);

public sealed record MeDto(
    Guid Id,
    string Name,
    string Email,
    string Title,
    string Initials,
    string AvatarColor);

public sealed record CreateBoardRequest(string Name, string? Description, string? Accent);

public sealed record UpdateBoardRequest(string Name, string? Description, string? Accent);

public sealed record CreateColumnRequest(string Title, string? Accent, BoardRole? WriteRole, int? WipLimit);

public sealed record UpdateColumnRequest(string Title, string? Accent, BoardRole? WriteRole, int? WipLimit);

public sealed record CreateCardRequest(
    Guid ColumnId,
    string Title,
    string? Description,
    CardPriority? Priority,
    IReadOnlyList<string>? Labels,
    Guid? AssigneeId,
    DateTime? DueDate,
    string? OperationId);

public sealed record UpdateCardRequest(
    string Title,
    string? Description,
    CardPriority Priority,
    IReadOnlyList<string>? Labels,
    Guid? AssigneeId,
    DateTime? DueDate,
    string? OperationId);

public sealed record MoveCardInput(
    Guid BoardId,
    Guid CardId,
    Guid ToColumnId,
    int Index,
    int ExpectedVersion,
    string? OperationId);

public sealed record AddMemberRequest(string Email, BoardRole Role);

public sealed record UpdateMemberRequest(BoardRole Role);

// Agent ----------------------------------------------------------------------

public sealed record AgentSettingsDto(
    bool AutoRunEnabled,
    bool AutoAssignHighPriority,
    bool EnforceWipLimits,
    bool FlagStaleCards,
    int StaleDays,
    int MaxActionsPerRun,
    DateTime? UpdatedAt);

public sealed record AgentActionDto(
    Guid Id,
    int Sequence,
    string Kind,
    Guid? CardId,
    string CardTitle,
    string Detail,
    string? Reason,
    AgentActionStatus Status);

public sealed record AgentRunDto(
    Guid Id,
    Guid BoardId,
    AgentRunTrigger Trigger,
    AgentRunStatus Status,
    bool DryRun,
    int ActionsApplied,
    int ActionsSkipped,
    string Summary,
    UserSummaryDto? TriggeredBy,
    DateTime CreatedAt,
    DateTime? CompletedAt,
    IReadOnlyList<AgentActionDto> Actions);

public sealed record AgentStateDto(
    AgentSettingsDto Settings,
    IReadOnlyList<AgentRunDto> Runs);

public sealed record UpdateAgentSettingsRequest(
    bool AutoRunEnabled,
    bool AutoAssignHighPriority,
    bool EnforceWipLimits,
    bool FlagStaleCards,
    int StaleDays,
    int MaxActionsPerRun);

public sealed record RunAgentRequest(bool? DryRun);
