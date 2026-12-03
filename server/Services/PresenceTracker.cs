using System.Collections.Concurrent;

namespace RealTimeKanban.Api.Services;

/// <summary>Tracks unique online users per board across reconnects and multiple tabs.</summary>
public sealed class PresenceTracker
{
    private readonly ConcurrentDictionary<Guid, ConcurrentDictionary<string, Guid>> _boards = new();

    public IReadOnlyCollection<Guid> Add(Guid boardId, string connectionId, Guid userId)
    {
        var connections = _boards.GetOrAdd(boardId, _ => new ConcurrentDictionary<string, Guid>());
        connections[connectionId] = userId;
        return SnapshotUsers(connections);
    }

    public IReadOnlyCollection<Guid> Remove(Guid boardId, string connectionId)
    {
        if (!_boards.TryGetValue(boardId, out var connections))
        {
            return [];
        }

        connections.TryRemove(connectionId, out _);
        if (connections.IsEmpty)
        {
            _boards.TryRemove(boardId, out _);
            return [];
        }

        return SnapshotUsers(connections);
    }

    /// <summary>Removes a dropped connection from every board and returns the affected boards.</summary>
    public IReadOnlyList<(Guid BoardId, IReadOnlyCollection<Guid> OnlineUsers)> RemoveConnection(string connectionId)
    {
        var results = new List<(Guid, IReadOnlyCollection<Guid>)>();
        foreach (var (boardId, connections) in _boards)
        {
            if (!connections.TryRemove(connectionId, out _))
            {
                continue;
            }

            if (connections.IsEmpty)
            {
                _boards.TryRemove(boardId, out _);
            }

            results.Add((boardId, SnapshotUsers(connections)));
        }

        return results;
    }

    public IReadOnlyCollection<Guid> GetUsers(Guid boardId) =>
        _boards.TryGetValue(boardId, out var connections)
            ? SnapshotUsers(connections)
            : [];

    private static List<Guid> SnapshotUsers(ConcurrentDictionary<string, Guid> connections) =>
        connections.Values.Distinct().ToList();
}
