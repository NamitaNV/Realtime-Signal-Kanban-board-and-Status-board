using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Data;
using RealTimeKanban.Api.Infrastructure;
using RealTimeKanban.Api.Models;
using RealTimeKanban.Api.Services;

namespace RealTimeKanban.Api.Realtime;

[Authorize]
public sealed class BoardHub(
    AppDbContext db,
    BoardService boards,
    PresenceTracker presence) : Hub<IBoardClient>
{
    public static string GroupName(Guid boardId) => $"board:{boardId}";

    public async Task<JoinBoardResult> JoinBoard(Guid boardId)
    {
        var userId = Context.User!.GetUserId();
        var isMember = await db.BoardMembers.AnyAsync(x => x.BoardId == boardId && x.UserId == userId);
        if (!isMember)
        {
            throw new HubException("You don't have access to this board.");
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, GroupName(boardId));
        var onlineIds = presence.Add(boardId, Context.ConnectionId, userId);
        var onlineUsers = await LoadUsersAsync(onlineIds);

        await Clients.Group(GroupName(boardId)).PresenceChanged(new PresenceDto(boardId, onlineUsers));
        return new JoinBoardResult(boardId, onlineUsers);
    }

    public async Task LeaveBoard(Guid boardId)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, GroupName(boardId));
        var onlineIds = presence.Remove(boardId, Context.ConnectionId);
        await BroadcastPresenceAsync(boardId, onlineIds);
    }

    public async Task MoveCard(MoveCardInput input)
    {
        try
        {
            var userId = Context.User!.GetUserId();
            await boards.MoveCardAsync(input, userId, Context.ConnectionAborted);
        }
        catch (ApiException ex)
        {
            throw new HubException(ex.Message);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var affectedBoards = presence.RemoveConnection(Context.ConnectionId);
        foreach (var (boardId, onlineIds) in affectedBoards)
        {
            await BroadcastPresenceAsync(boardId, onlineIds);
        }

        await base.OnDisconnectedAsync(exception);
    }

    private async Task BroadcastPresenceAsync(Guid boardId, IReadOnlyCollection<Guid> onlineIds)
    {
        var users = await LoadUsersAsync(onlineIds);
        await Clients.Group(GroupName(boardId)).PresenceChanged(new PresenceDto(boardId, users));
    }

    private async Task<List<UserSummaryDto>> LoadUsersAsync(IReadOnlyCollection<Guid> ids)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var users = await db.Users
            .AsNoTracking()
            .Where(x => ids.Contains(x.Id))
            .ToListAsync();

        return users
            .OrderBy(x => x.Name)
            .Select(x => x.ToSummary())
            .ToList();
    }
}
