using Microsoft.AspNetCore.SignalR;
using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Services;

namespace RealTimeKanban.Api.Realtime;

public interface IBoardClient
{
    Task BoardEvent(BoardEventDto boardEvent);
    Task PresenceChanged(PresenceDto presence);
}

public interface IBoardRealtime
{
    Task PublishAsync(Guid boardId, BoardEventDto boardEvent);
}

public sealed class BoardRealtime(IHubContext<BoardHub, IBoardClient> hub) : IBoardRealtime
{
    public Task PublishAsync(Guid boardId, BoardEventDto boardEvent) =>
        hub.Clients.Group(BoardHub.GroupName(boardId)).BoardEvent(boardEvent);
}
