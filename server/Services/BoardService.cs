using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Data;
using RealTimeKanban.Api.Infrastructure;
using RealTimeKanban.Api.Models;
using RealTimeKanban.Api.Realtime;

namespace RealTimeKanban.Api.Services;

public sealed partial class BoardService(
    AppDbContext db,
    IBoardRealtime realtime,
    ILogger<BoardService> logger)
{
    private static readonly string[] DefaultColumnAccents =
        ["#7C6FE8", "#D9A33B", "#DE6B4E", "#138A7E", "#5A8F6B"];

    public async Task<IReadOnlyList<BoardSummaryDto>> GetBoardsAsync(Guid userId, CancellationToken ct = default)
    {
        return await db.BoardMembers
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .OrderByDescending(x => x.Board.UpdatedAt)
            .Select(x => new BoardSummaryDto(
                x.Board.Id,
                x.Board.Name,
                x.Board.Description,
                x.Board.Accent,
                x.Role,
                x.Board.Cards.Count,
                x.Board.Members.Count,
                x.Board.UpdatedAt))
            .ToListAsync(ct);
    }

    public async Task<BoardSnapshotDto> GetBoardAsync(Guid boardId, Guid userId, CancellationToken ct = default)
    {
        var membership = await RequireMemberAsync(boardId, userId, ct);

        var board = await db.Boards
            .AsNoTracking()
            .AsSplitQuery()
            .Include(x => x.Columns)
            .Include(x => x.Cards).ThenInclude(x => x.Assignee)
            .Include(x => x.Cards).ThenInclude(x => x.CreatedBy)
            .Include(x => x.Members).ThenInclude(x => x.User)
            .FirstOrDefaultAsync(x => x.Id == boardId, ct)
            ?? throw new ApiException(404, "Board not found.");

        var activity = await db.Activities
            .AsNoTracking()
            .Include(x => x.User)
            .Where(x => x.BoardId == boardId)
            .OrderByDescending(x => x.CreatedAt)
            .Take(60)
            .ToListAsync(ct);

        var cardsByColumn = board.Cards
            .GroupBy(x => x.ColumnId)
            .ToDictionary(
                x => x.Key,
                x => x.OrderBy(card => card.Position).Select(card => card.ToCard()).ToList());

        return new BoardSnapshotDto(
            board.Id,
            board.Name,
            board.Description,
            board.Accent,
            board.Version,
            membership.Role,
            membership.Role.ToPermissions(),
            board.Columns
                .OrderBy(x => x.Position)
                .Select(column => new ColumnDto(
                    column.Id,
                    column.Title,
                    column.Accent,
                    column.Position,
                    column.WriteRole,
                    column.WipLimit,
                    cardsByColumn.GetValueOrDefault(column.Id, [])))
                .ToList(),
            board.Members.OrderByDescending(x => x.Role).ThenBy(x => x.User.Name).Select(x => x.ToMember()).ToList(),
            activity.Select(x => x.ToActivity()).ToList(),
            board.CreatedAt,
            board.UpdatedAt);
    }

    public async Task<IReadOnlyList<ActivityDto>> GetActivityAsync(
        Guid boardId,
        Guid userId,
        DateTime? before,
        int limit,
        CancellationToken ct = default)
    {
        await RequireMemberAsync(boardId, userId, ct);
        limit = Math.Clamp(limit, 1, 100);

        var query = db.Activities
            .AsNoTracking()
            .Include(x => x.User)
            .Where(x => x.BoardId == boardId);

        if (before.HasValue)
        {
            query = query.Where(x => x.CreatedAt < before.Value);
        }

        var activity = await query
            .OrderByDescending(x => x.CreatedAt)
            .Take(limit)
            .ToListAsync(ct);

        return activity.Select(x => x.ToActivity()).ToList();
    }

    public async Task<BoardSummaryDto> CreateBoardAsync(
        Guid userId,
        CreateBoardRequest request,
        CancellationToken ct = default)
    {
        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId, ct)
            ?? throw new ApiException(401, "User not found.");

        var now = DateTime.UtcNow;
        var board = new Board
        {
            Id = Guid.NewGuid(),
            Name = RequireText(request.Name, "Board name", 120),
            Description = LimitText(request.Description, 500),
            Accent = NormalizeAccent(request.Accent, "#635BFF"),
            Version = 1,
            CreatedAt = now,
            UpdatedAt = now
        };

        var defaults = new[] { "Backlog", "In progress", "Review", "Done" };
        for (var i = 0; i < defaults.Length; i++)
        {
            board.Columns.Add(new BoardColumn
            {
                Id = Guid.NewGuid(),
                Board = board,
                Title = defaults[i],
                Accent = DefaultColumnAccents[i],
                Position = i,
                WriteRole = defaults[i] == "Review" ? BoardRole.Admin : BoardRole.Member,
                CreatedAt = now,
                UpdatedAt = now
            });
        }

        board.Members.Add(new BoardMember
        {
            Board = board,
            User = user,
            UserId = user.Id,
            Role = BoardRole.Owner,
            JoinedAt = now
        });

        AddActivity(board, user, "board.created", "created the board", null, now);
        db.Boards.Add(board);
        await SaveAsync(ct);

        return new BoardSummaryDto(
            board.Id,
            board.Name,
            board.Description,
            board.Accent,
            BoardRole.Owner,
            0,
            1,
            board.UpdatedAt);
    }

    public async Task<BoardSnapshotDto> UpdateBoardAsync(
        Guid boardId,
        Guid userId,
        UpdateBoardRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);

        board.Name = RequireText(request.Name, "Board name", 120);
        board.Description = LimitText(request.Description, 500);
        board.Accent = NormalizeAccent(request.Accent, board.Accent);
        board.Version++;
        board.UpdatedAt = DateTime.UtcNow;

        var activity = AddActivity(board, member.User, "board.updated", "updated board details", null, board.UpdatedAt);
        await SaveAsync(ct);

        await PublishAsync(board, BoardEventTypes.BoardUpdated, null, new
        {
            board.Id,
            board.Name,
            board.Description,
            board.Accent
        }, activity, member.User);

        return await GetBoardAsync(boardId, userId, ct);
    }

    public async Task DeleteBoardAsync(Guid boardId, Guid userId, CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Owner);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);
        var version = board.Version + 1;

        db.Boards.Remove(board);
        await SaveAsync(ct);

        try
        {
            await realtime.PublishAsync(boardId, new BoardEventDto(
                BoardEventTypes.BoardDeleted,
                boardId,
                version,
                null,
                new BoardDeletedData(boardId),
                null,
                member.User.ToSummary()));
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not broadcast board deletion for {BoardId}.", boardId);
        }
    }

    public async Task<ColumnDto> CreateColumnAsync(
        Guid boardId,
        Guid userId,
        CreateColumnRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: true, ct);

        var writeRole = ValidateWriteRole(request.WriteRole ?? BoardRole.Member);
        var now = DateTime.UtcNow;
        var column = new BoardColumn
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            Title = RequireText(request.Title, "Column name", 80),
            Accent = NormalizeAccent(request.Accent, DefaultColumnAccents[board.Columns.Count % DefaultColumnAccents.Length]),
            Position = board.Columns.Count == 0 ? 0 : board.Columns.Max(x => x.Position) + 1,
            WriteRole = writeRole,
            WipLimit = ValidateWipLimit(request.WipLimit),
            CreatedAt = now,
            UpdatedAt = now
        };

        board.Columns.Add(column);
        board.Version++;
        board.UpdatedAt = now;

        var activity = AddActivity(board, member.User, "column.created", $"created column \"{column.Title}\"", column, now);
        await SaveAsync(ct);

        var dto = column.ToColumn();
        await PublishAsync(board, BoardEventTypes.ColumnCreated, null, dto, activity, member.User);
        return dto;
    }

    public async Task<ColumnDto> UpdateColumnAsync(
        Guid boardId,
        Guid columnId,
        Guid userId,
        UpdateColumnRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: true, ct);
        var column = board.Columns.FirstOrDefault(x => x.Id == columnId)
            ?? throw new ApiException(404, "Column not found.");

        column.Title = RequireText(request.Title, "Column name", 80);
        column.Accent = NormalizeAccent(request.Accent, column.Accent);
        column.WriteRole = ValidateWriteRole(request.WriteRole ?? column.WriteRole);
        column.WipLimit = ValidateWipLimit(request.WipLimit);
        column.UpdatedAt = DateTime.UtcNow;
        board.Version++;
        board.UpdatedAt = column.UpdatedAt;

        var activity = AddActivity(
            board,
            member.User,
            "column.updated",
            $"updated column \"{column.Title}\"",
            column,
            board.UpdatedAt);

        await SaveAsync(ct);

        var cardDtos = await db.Cards
            .AsNoTracking()
            .Include(x => x.Assignee)
            .Include(x => x.CreatedBy)
            .Where(x => x.ColumnId == columnId)
            .OrderBy(x => x.Position)
            .Select(x => x.ToCard())
            .ToListAsync(ct);

        var dto = new ColumnDto(
            column.Id,
            column.Title,
            column.Accent,
            column.Position,
            column.WriteRole,
            column.WipLimit,
            cardDtos);

        await PublishAsync(board, BoardEventTypes.ColumnUpdated, null, dto, activity, member.User);
        return dto;
    }

    public async Task DeleteColumnAsync(Guid boardId, Guid columnId, Guid userId, CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: true, ct);
        var column = board.Columns.FirstOrDefault(x => x.Id == columnId)
            ?? throw new ApiException(404, "Column not found.");

        if (await db.Cards.AnyAsync(x => x.ColumnId == columnId, ct))
        {
            throw new ApiException(409, "Move or delete this column's cards before removing it.");
        }

        var remaining = board.Columns.Where(x => x.Id != columnId).OrderBy(x => x.Position).ToList();
        for (var i = 0; i < remaining.Count; i++)
        {
            remaining[i].Position = i;
        }

        db.Columns.Remove(column);
        board.Version++;
        board.UpdatedAt = DateTime.UtcNow;

        var activity = AddActivity(
            board,
            member.User,
            "column.deleted",
            $"deleted column \"{column.Title}\"",
            null,
            board.UpdatedAt,
            columnTitle: column.Title);

        await SaveAsync(ct);
        await PublishAsync(
            board,
            BoardEventTypes.ColumnDeleted,
            null,
            new ColumnDeletedData(columnId),
            activity,
            member.User);
    }

    public async Task<CardDto> CreateCardAsync(
        Guid boardId,
        Guid userId,
        CreateCardRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        var board = await LoadBoardAsync(boardId, includeColumns: true, ct);
        var column = board.Columns.FirstOrDefault(x => x.Id == request.ColumnId)
            ?? throw new ApiException(404, "Column not found.");

        EnsureColumnWrite(member.Role, column);
        await EnsureWipAvailableAsync(column, ct);

        var assignee = await ResolveAssigneeAsync(boardId, request.AssigneeId, ct);
        var now = DateTime.UtcNow;
        var maxPosition = await db.Cards
            .Where(x => x.ColumnId == column.Id)
            .MaxAsync(x => (int?)x.Position, ct);

        var card = new Card
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            Column = column,
            ColumnId = column.Id,
            Title = RequireText(request.Title, "Card title", 240),
            Description = LimitText(request.Description, 4000),
            Priority = request.Priority ?? CardPriority.Medium,
            Position = maxPosition.GetValueOrDefault(-1) + 1,
            Labels = Mapping.JoinLabels(request.Labels),
            Assignee = assignee,
            AssigneeId = assignee?.Id,
            DueDate = NormalizeUtc(request.DueDate),
            CreatedBy = member.User,
            CreatedById = member.UserId,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Cards.Add(card);
        board.Version++;
        board.UpdatedAt = now;

        var activity = AddActivity(
            board,
            member.User,
            "card.created",
            $"created \"{card.Title}\" in {column.Title}",
            column,
            now,
            card: card);

        await SaveAsync(ct);

        var dto = card.ToCard();
        await PublishAsync(board, BoardEventTypes.CardCreated, request.OperationId, dto, activity, member.User);
        return dto;
    }

    public async Task<CardDto> UpdateCardAsync(
        Guid boardId,
        Guid cardId,
        Guid userId,
        UpdateCardRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);
        var card = await db.Cards
            .Include(x => x.Column)
            .Include(x => x.Assignee)
            .Include(x => x.CreatedBy)
            .FirstOrDefaultAsync(x => x.Id == cardId && x.BoardId == boardId, ct)
            ?? throw new ApiException(404, "Card not found.");

        EnsureColumnWrite(member.Role, card.Column);
        var assignee = await ResolveAssigneeAsync(boardId, request.AssigneeId, ct);

        card.Title = RequireText(request.Title, "Card title", 240);
        card.Description = LimitText(request.Description, 4000);
        card.Priority = request.Priority;
        card.Labels = Mapping.JoinLabels(request.Labels);
        card.Assignee = assignee;
        card.AssigneeId = assignee?.Id;
        card.DueDate = NormalizeUtc(request.DueDate);
        card.UpdatedAt = DateTime.UtcNow;
        board.Version++;
        board.UpdatedAt = card.UpdatedAt;

        var activity = AddActivity(
            board,
            member.User,
            "card.updated",
            $"updated \"{card.Title}\"",
            card.Column,
            card.UpdatedAt,
            card: card);

        await SaveAsync(ct);

        var dto = card.ToCard();
        await PublishAsync(board, BoardEventTypes.CardUpdated, request.OperationId, dto, activity, member.User);
        return dto;
    }

    public async Task DeleteCardAsync(Guid boardId, Guid cardId, Guid userId, CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);
        var card = await db.Cards
            .Include(x => x.Column)
            .FirstOrDefaultAsync(x => x.Id == cardId && x.BoardId == boardId, ct)
            ?? throw new ApiException(404, "Card not found.");

        EnsureColumnWrite(member.Role, card.Column);

        var remaining = await db.Cards
            .Where(x => x.ColumnId == card.ColumnId && x.Id != card.Id)
            .OrderBy(x => x.Position)
            .ToListAsync(ct);

        for (var i = 0; i < remaining.Count; i++)
        {
            remaining[i].Position = i;
        }

        db.Cards.Remove(card);
        board.Version++;
        board.UpdatedAt = DateTime.UtcNow;

        var activity = AddActivity(
            board,
            member.User,
            "card.deleted",
            $"deleted \"{card.Title}\" from {card.Column.Title}",
            card.Column,
            board.UpdatedAt,
            cardTitle: card.Title);

        await SaveAsync(ct);
        await PublishAsync(
            board,
            BoardEventTypes.CardDeleted,
            null,
            new CardDeletedData(card.Id, card.ColumnId, card.Title, remaining.Select(x => x.Id).ToList()),
            activity,
            member.User);
    }

    public async Task<CardMovedData> MoveCardAsync(MoveCardInput input, Guid userId, CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(input.BoardId, userId, ct);
        var board = await LoadBoardAsync(input.BoardId, includeColumns: true, ct);

        if (input.ExpectedVersion != board.Version)
        {
            throw new ApiException(409, "The board changed while you were dragging. Refresh to see the latest version.");
        }

        var card = await db.Cards
            .Include(x => x.Assignee)
            .Include(x => x.CreatedBy)
            .FirstOrDefaultAsync(x => x.Id == input.CardId && x.BoardId == input.BoardId, ct)
            ?? throw new ApiException(404, "Card not found.");

        var source = board.Columns.FirstOrDefault(x => x.Id == card.ColumnId)
            ?? throw new ApiException(409, "The source column no longer exists.");
        var target = board.Columns.FirstOrDefault(x => x.Id == input.ToColumnId)
            ?? throw new ApiException(404, "Destination column not found.");

        EnsureColumnWrite(member.Role, source);
        EnsureColumnWrite(member.Role, target);

        var sourceCards = await db.Cards
            .Where(x => x.ColumnId == source.Id && x.Id != card.Id)
            .OrderBy(x => x.Position)
            .ToListAsync(ct);

        var targetCards = source.Id == target.Id
            ? sourceCards
            : await db.Cards
                .Where(x => x.ColumnId == target.Id && x.Id != card.Id)
                .OrderBy(x => x.Position)
                .ToListAsync(ct);

        if (source.Id != target.Id && target.WipLimit is { } limit && targetCards.Count >= limit)
        {
            throw new ApiException(409, $"{target.Title} is at its WIP limit of {limit} cards.");
        }

        IReadOnlyList<Guid> sourceOrder;
        IReadOnlyList<Guid> targetOrder;

        if (source.Id == target.Id)
        {
            var index = Math.Clamp(input.Index, 0, sourceCards.Count);
            sourceCards.Insert(index, card);
            for (var i = 0; i < sourceCards.Count; i++)
            {
                sourceCards[i].Position = i;
            }

            card.ColumnId = target.Id;
            sourceOrder = sourceCards.Select(x => x.Id).ToList();
            targetOrder = sourceOrder;
        }
        else
        {
            var index = Math.Clamp(input.Index, 0, targetCards.Count);
            targetCards.Insert(index, card);
            for (var i = 0; i < sourceCards.Count; i++)
            {
                sourceCards[i].Position = i;
            }

            for (var i = 0; i < targetCards.Count; i++)
            {
                targetCards[i].Position = i;
            }

            card.ColumnId = target.Id;
            sourceOrder = sourceCards.Select(x => x.Id).ToList();
            targetOrder = targetCards.Select(x => x.Id).ToList();
        }

        card.UpdatedAt = DateTime.UtcNow;
        board.Version++;
        board.UpdatedAt = card.UpdatedAt;

        var text = source.Id == target.Id
            ? $"reordered \"{card.Title}\" in {target.Title}"
            : $"moved \"{card.Title}\" from {source.Title} to {target.Title}";
        var activity = AddActivity(
            board,
            member.User,
            "card.moved",
            text,
            target,
            board.UpdatedAt,
            card: card);

        await SaveAsync(ct);

        var data = new CardMovedData(
            card.Id,
            source.Id,
            target.Id,
            Math.Clamp(input.Index, 0, targetOrder.Count - 1),
            card.ToCard(),
            sourceOrder,
            targetOrder);

        await PublishAsync(board, BoardEventTypes.CardMoved, input.OperationId, data, activity, member.User);
        return data;
    }

    public async Task<MemberDto> AddMemberAsync(
        Guid boardId,
        Guid userId,
        AddMemberRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);

        var email = request.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(x => x.Email.ToLower() == email, ct)
            ?? throw new ApiException(404, "No Flowboard account uses that email.");

        if (await db.BoardMembers.AnyAsync(x => x.BoardId == boardId && x.UserId == user.Id, ct))
        {
            throw new ApiException(409, $"{user.Name} is already a member of this board.");
        }

        var role = ValidateMemberRole(request.Role);
        var boardMember = new BoardMember
        {
            Board = board,
            BoardId = board.Id,
            User = user,
            UserId = user.Id,
            Role = role,
            JoinedAt = DateTime.UtcNow
        };

        db.BoardMembers.Add(boardMember);
        board.Version++;
        board.UpdatedAt = DateTime.UtcNow;

        var activity = AddActivity(
            board,
            member.User,
            "member.added",
            $"added {user.Name} as a {RoleName(role)}",
            null,
            board.UpdatedAt);

        await SaveAsync(ct);

        var dto = boardMember.ToMember();
        await PublishAsync(board, BoardEventTypes.MemberAdded, null, dto, activity, member.User);
        return dto;
    }

    public async Task<MemberDto> UpdateMemberAsync(
        Guid boardId,
        Guid targetUserId,
        Guid userId,
        UpdateMemberRequest request,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);

        var target = await db.BoardMembers
            .Include(x => x.User)
            .FirstOrDefaultAsync(x => x.BoardId == boardId && x.UserId == targetUserId, ct)
            ?? throw new ApiException(404, "Board member not found.");

        if (target.Role == BoardRole.Owner)
        {
            throw new ApiException(400, "The board owner's role can't be changed.");
        }

        if (targetUserId == userId)
        {
            throw new ApiException(400, "You can't change your own role.");
        }

        var role = ValidateMemberRole(request.Role);
        target.Role = role;
        board.Version++;
        board.UpdatedAt = DateTime.UtcNow;

        var activity = AddActivity(
            board,
            member.User,
            "member.updated",
            $"changed {target.User.Name}'s role to {RoleName(role)}",
            null,
            board.UpdatedAt);

        await SaveAsync(ct);

        var dto = target.ToMember();
        await PublishAsync(board, BoardEventTypes.MemberUpdated, null, dto, activity, member.User);
        return dto;
    }

    public async Task RemoveMemberAsync(
        Guid boardId,
        Guid targetUserId,
        Guid userId,
        CancellationToken ct = default)
    {
        var member = await RequireMemberAsync(boardId, userId, ct);
        RequireRole(member.Role, BoardRole.Admin);
        var board = await LoadBoardAsync(boardId, includeColumns: false, ct);

        var target = await db.BoardMembers
            .Include(x => x.User)
            .FirstOrDefaultAsync(x => x.BoardId == boardId && x.UserId == targetUserId, ct)
            ?? throw new ApiException(404, "Board member not found.");

        if (target.Role == BoardRole.Owner)
        {
            throw new ApiException(400, "The board owner can't be removed.");
        }

        if (targetUserId == userId)
        {
            throw new ApiException(400, "You can't remove yourself from the board.");
        }

        await db.Cards
            .Where(x => x.BoardId == boardId && x.AssigneeId == targetUserId)
            .ExecuteUpdateAsync(x => x.SetProperty(c => c.AssigneeId, (Guid?)null), ct);

        db.BoardMembers.Remove(target);
        board.Version++;
        board.UpdatedAt = DateTime.UtcNow;

        var activity = AddActivity(
            board,
            member.User,
            "member.removed",
            $"removed {target.User.Name} from the board",
            null,
            board.UpdatedAt);

        await SaveAsync(ct);
        await PublishAsync(
            board,
            BoardEventTypes.MemberRemoved,
            null,
            new { userId = targetUserId },
            activity,
            member.User);
    }

    private async Task<BoardMember> RequireMemberAsync(Guid boardId, Guid userId, CancellationToken ct)
    {
        var member = await db.BoardMembers
            .Include(x => x.User)
            .FirstOrDefaultAsync(x => x.BoardId == boardId && x.UserId == userId, ct);

        return member ?? throw new ApiException(403, "You don't have access to this board.");
    }

    private async Task<Board> LoadBoardAsync(Guid boardId, bool includeColumns, CancellationToken ct)
    {
        var query = db.Boards.AsQueryable();
        if (includeColumns)
        {
            query = query.Include(x => x.Columns);
        }

        return await query.FirstOrDefaultAsync(x => x.Id == boardId, ct)
            ?? throw new ApiException(404, "Board not found.");
    }

    private async Task<User?> ResolveAssigneeAsync(Guid boardId, Guid? assigneeId, CancellationToken ct)
    {
        if (!assigneeId.HasValue)
        {
            return null;
        }

        var isMember = await db.BoardMembers
            .AnyAsync(x => x.BoardId == boardId && x.UserId == assigneeId.Value, ct);

        if (!isMember)
        {
            throw new ApiException(400, "Cards can only be assigned to board members.");
        }

        return await db.Users.FirstOrDefaultAsync(x => x.Id == assigneeId.Value, ct)
            ?? throw new ApiException(404, "Assignee not found.");
    }

    private async Task EnsureWipAvailableAsync(BoardColumn column, CancellationToken ct)
    {
        if (column.WipLimit is not { } limit)
        {
            return;
        }

        var count = await db.Cards.CountAsync(x => x.ColumnId == column.Id, ct);
        if (count >= limit)
        {
            throw new ApiException(409, $"{column.Title} is at its WIP limit of {limit} cards.");
        }
    }

    private static void EnsureColumnWrite(BoardRole role, BoardColumn column)
    {
        if (role < BoardRole.Member)
        {
            throw new ApiException(403, RoleRules.ReadOnly);
        }

        if (role < column.WriteRole)
        {
            throw new ApiException(403, column.WriteRole >= BoardRole.Admin
                ? RoleRules.ColumnRestricted
                : RoleRules.ColumnWriteRestricted);
        }
    }

    private static void RequireRole(BoardRole actual, BoardRole required)
    {
        if (actual < required)
        {
            throw new ApiException(403, actual < BoardRole.Member ? RoleRules.ReadOnly : RoleRules.InsufficientRole);
        }
    }

    private Activity AddActivity(
        Board board,
        User actor,
        string type,
        string text,
        BoardColumn? column,
        DateTime now,
        Card? card = null,
        string? cardTitle = null,
        string? columnTitle = null)
    {
        var activity = new Activity
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            User = actor,
            UserId = actor.Id,
            Type = type,
            Text = text,
            CardId = card?.Id,
            CardTitle = card?.Title ?? cardTitle,
            ColumnTitle = column?.Title ?? columnTitle,
            CreatedAt = now
        };

        db.Activities.Add(activity);
        return activity;
    }

    private async Task SaveAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            throw new ApiException(409, "This board changed before your update landed. Refresh to see the latest version.");
        }
    }

    private async Task PublishAsync(
        Board board,
        string type,
        string? operationId,
        object? data,
        Activity activity,
        User actor)
    {
        try
        {
            await realtime.PublishAsync(board.Id, new BoardEventDto(
                type,
                board.Id,
                board.Version,
                operationId,
                data,
                activity.ToActivity(),
                actor.ToSummary()));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to publish {EventType} for board {BoardId}.", type, board.Id);
        }
    }

    private static BoardRole ValidateWriteRole(BoardRole role) =>
        role is BoardRole.Member or BoardRole.Admin
            ? role
            : throw new ApiException(400, "Column write access must be Members or Admins.");

    private static BoardRole ValidateMemberRole(BoardRole role) =>
        role is BoardRole.Viewer or BoardRole.Member or BoardRole.Admin
            ? role
            : throw new ApiException(400, "Members can be Viewers, Members or Admins.");

    private static string RoleName(BoardRole role) => role.ToString().ToLowerInvariant();

    private static int? ValidateWipLimit(int? limit)
    {
        if (!limit.HasValue)
        {
            return null;
        }

        if (limit is < 1 or > 50)
        {
            throw new ApiException(400, "WIP limits must be between 1 and 50.");
        }

        return limit;
    }

    private static string RequireText(string? value, string field, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            throw new ApiException(400, $"{field} is required.");
        }

        var trimmed = value.Trim();
        if (trimmed.Length > maxLength)
        {
            throw new ApiException(400, $"{field} must be {maxLength} characters or fewer.");
        }

        return trimmed;
    }

    private static string LimitText(string? value, int maxLength)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        return trimmed.Length > maxLength ? trimmed[..maxLength] : trimmed;
    }

    private static string NormalizeAccent(string? accent, string fallback)
    {
        if (string.IsNullOrWhiteSpace(accent))
        {
            return fallback;
        }

        return HexColor().IsMatch(accent.Trim()) ? accent.Trim() : fallback;
    }

    private static DateTime? NormalizeUtc(DateTime? value) =>
        value switch
        {
            null => null,
            { Kind: DateTimeKind.Utc } utc => utc,
            _ => value.Value.ToUniversalTime()
        };

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexColor();
}
