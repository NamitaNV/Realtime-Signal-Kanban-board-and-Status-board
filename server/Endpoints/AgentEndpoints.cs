using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Infrastructure;
using RealTimeKanban.Api.Services;

namespace RealTimeKanban.Api.Endpoints;

public static class AgentEndpoints
{
    public static RouteGroupBuilder MapAgentEndpoints(this RouteGroupBuilder api)
    {
        var agent = api.MapGroup("/boards/{boardId:guid}/agent").RequireAuthorization();

        agent.MapGet("/", async (
            Guid boardId,
            HttpContext context,
            AgentService service,
            CancellationToken ct) =>
            Results.Ok(await service.GetStateAsync(boardId, context.User.GetUserId(), ct)));

        agent.MapPut("/settings", async (
            Guid boardId,
            UpdateAgentSettingsRequest request,
            HttpContext context,
            AgentService service,
            CancellationToken ct) =>
            Results.Ok(await service.UpdateSettingsAsync(boardId, context.User.GetUserId(), request, ct)));

        agent.MapPost("/run", async (
            Guid boardId,
            RunAgentRequest? request,
            HttpContext context,
            AgentService service,
            CancellationToken ct) =>
            Results.Ok(await service.RunManuallyAsync(
                boardId,
                context.User.GetUserId(),
                request?.DryRun ?? false,
                ct)));

        return agent;
    }
}
