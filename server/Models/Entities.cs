using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace RealTimeKanban.Api.Models;

public enum BoardRole
{
    Viewer = 1,
    Member = 2,
    Admin = 3,
    Owner = 4
}

public enum CardPriority
{
    Low = 1,
    Medium = 2,
    High = 3,
    Urgent = 4
}

[Index(nameof(Email), IsUnique = true)]
public sealed class User
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Initials { get; set; } = string.Empty;
    public string AvatarColor { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }

    public ICollection<BoardMember> Memberships { get; set; } = new List<BoardMember>();
}

public sealed class Board
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Accent { get; set; } = "#635BFF";

    [ConcurrencyCheck]
    public int Version { get; set; }

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public ICollection<BoardColumn> Columns { get; set; } = new List<BoardColumn>();
    public ICollection<Card> Cards { get; set; } = new List<Card>();
    public ICollection<BoardMember> Members { get; set; } = new List<BoardMember>();
    public ICollection<Activity> Activities { get; set; } = new List<Activity>();
}

public sealed class BoardMember
{
    public Guid BoardId { get; set; }
    public Board Board { get; set; } = null!;
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public BoardRole Role { get; set; }
    public DateTime JoinedAt { get; set; }
}

public sealed class BoardColumn
{
    public Guid Id { get; set; }
    public Guid BoardId { get; set; }
    public Board Board { get; set; } = null!;
    public string Title { get; set; } = string.Empty;
    public string Accent { get; set; } = "#635BFF";
    public int Position { get; set; }

    /// <summary>Minimum board role required to add, edit or move cards in this column.</summary>
    public BoardRole WriteRole { get; set; } = BoardRole.Member;

    public int? WipLimit { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public ICollection<Card> Cards { get; set; } = new List<Card>();
}

public sealed class Card
{
    public Guid Id { get; set; }
    public Guid BoardId { get; set; }
    public Board Board { get; set; } = null!;
    public Guid ColumnId { get; set; }
    public BoardColumn Column { get; set; } = null!;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public CardPriority Priority { get; set; } = CardPriority.Medium;
    public int Position { get; set; }
    public string Labels { get; set; } = string.Empty;
    public Guid? AssigneeId { get; set; }
    public User? Assignee { get; set; }
    public DateTime? DueDate { get; set; }
    public Guid CreatedById { get; set; }
    public User CreatedBy { get; set; } = null!;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class Activity
{
    public Guid Id { get; set; }
    public Guid BoardId { get; set; }
    public Board Board { get; set; } = null!;
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public string Type { get; set; } = string.Empty;
    public string Text { get; set; } = string.Empty;
    public Guid? CardId { get; set; }
    public string? CardTitle { get; set; }
    public string? ColumnTitle { get; set; }
    public DateTime CreatedAt { get; set; }
}

public enum AgentRunTrigger
{
    Manual = 1,
    Schedule = 2
}

public enum AgentRunStatus
{
    Proposed = 1,
    Applied = 2,
    Failed = 3
}

public enum AgentActionStatus
{
    Proposed = 1,
    Applied = 2,
    Skipped = 3
}

/// <summary>
/// Per-board guardrails for the automation agent. When no row exists the agent
/// falls back to <see cref="AgentSettingsDefaults"/> so every board is opt-in.
/// </summary>
public sealed class AgentSettings
{
    public Guid BoardId { get; set; }
    public Board Board { get; set; } = null!;
    public bool AutoRunEnabled { get; set; }
    public bool AutoAssignHighPriority { get; set; } = true;
    public bool EnforceWipLimits { get; set; } = true;
    public bool FlagStaleCards { get; set; } = true;
    public int StaleDays { get; set; } = 7;
    public int MaxActionsPerRun { get; set; } = 6;
    public DateTime UpdatedAt { get; set; }
}

public static class AgentSettingsDefaults
{
    public const bool AutoRunEnabled = false;
    public const bool AutoAssignHighPriority = true;
    public const bool EnforceWipLimits = true;
    public const bool FlagStaleCards = true;
    public const int StaleDays = 7;
    public const int MaxActionsPerRun = 6;
}

/// <summary>An auditable agent execution: what it was asked to do and what happened.</summary>
public sealed class AgentRun
{
    public Guid Id { get; set; }
    public Guid BoardId { get; set; }
    public Board Board { get; set; } = null!;
    public AgentRunTrigger Trigger { get; set; }
    public AgentRunStatus Status { get; set; }
    public bool DryRun { get; set; }
    public int ActionsApplied { get; set; }
    public int ActionsSkipped { get; set; }
    public string Summary { get; set; } = string.Empty;
    public Guid? TriggeredById { get; set; }
    public User? TriggeredBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? CompletedAt { get; set; }

    public ICollection<AgentAction> Actions { get; set; } = new List<AgentAction>();
}

public sealed class AgentAction
{
    public Guid Id { get; set; }
    public Guid RunId { get; set; }
    public AgentRun Run { get; set; } = null!;
    public int Sequence { get; set; }
    public string Kind { get; set; } = string.Empty;
    public Guid? CardId { get; set; }
    public string CardTitle { get; set; } = string.Empty;
    public string Detail { get; set; } = string.Empty;
    public string? Reason { get; set; }
    public AgentActionStatus Status { get; set; }
    public DateTime CreatedAt { get; set; }
}
