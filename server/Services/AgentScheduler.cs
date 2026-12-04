using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Data;

namespace RealTimeKanban.Api.Services;

/// <summary>
/// Gives the agent autonomy: boards that opt into background runs are triaged on
/// a fixed cadence, each in its own DI scope so one failure can't poison another.
/// </summary>
public sealed class AgentScheduler(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<AgentScheduler> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = Math.Clamp(configuration.GetValue("Agent:IntervalSeconds", 300), 30, 3600);
        logger.LogInformation(
            "Board agent scheduler started — checking for background runs every {Seconds} seconds.",
            seconds);

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await RunEnabledBoardsAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
    }

    private async Task RunEnabledBoardsAsync(CancellationToken ct)
    {
        List<Guid> boardIds;
        await using (var scope = scopeFactory.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            boardIds = await db.AgentSettings
                .AsNoTracking()
                .Where(x => x.AutoRunEnabled)
                .Select(x => x.BoardId)
                .ToListAsync(ct);
        }

        foreach (var boardId in boardIds)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var agent = scope.ServiceProvider.GetRequiredService<AgentService>();
                await agent.RunScheduledAsync(boardId, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Scheduled agent run failed for board {BoardId}.", boardId);
            }
        }
    }
}
