using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Infrastructure;
using RealTimeKanban.Api.Services;

namespace RealTimeKanban.Api.Endpoints;

public static class BoardEndpoints
{
    public static RouteGroupBuilder MapBoardEndpoints(this RouteGroupBuilder api)
    {
        var boards = api.MapGroup("/boards").RequireAuthorization();

        boards.MapGet("/", async (HttpContext context, BoardService service, CancellationToken ct) =>
            Results.Ok(await service.GetBoardsAsync(context.User.GetUserId(), ct)));

        boards.MapGet("/{boardId:guid}", async (
            Guid boardId,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.GetBoardAsync(boardId, context.User.GetUserId(), ct)));

        boards.MapGet("/{boardId:guid}/activity", async (
            Guid boardId,
            DateTime? before,
            int? limit,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.GetActivityAsync(
                boardId,
                context.User.GetUserId(),
                before,
                limit ?? 30,
                ct)));

        boards.MapPost("/", async (
            CreateBoardRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
        {
            var board = await service.CreateBoardAsync(context.User.GetUserId(), request, ct);
            return Results.Created($"/api/boards/{board.Id}", board);
        });

        boards.MapPatch("/{boardId:guid}", async (
            Guid boardId,
            UpdateBoardRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.UpdateBoardAsync(boardId, context.User.GetUserId(), request, ct)));

        boards.MapDelete("/{boardId:guid}", async (
            Guid boardId,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
        {
            await service.DeleteBoardAsync(boardId, context.User.GetUserId(), ct);
            return Results.NoContent();
        });

        boards.MapPost("/{boardId:guid}/columns", async (
            Guid boardId,
            CreateColumnRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.CreateColumnAsync(boardId, context.User.GetUserId(), request, ct)));

        boards.MapPatch("/{boardId:guid}/columns/{columnId:guid}", async (
            Guid boardId,
            Guid columnId,
            UpdateColumnRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.UpdateColumnAsync(boardId, columnId, context.User.GetUserId(), request, ct)));

        boards.MapDelete("/{boardId:guid}/columns/{columnId:guid}", async (
            Guid boardId,
            Guid columnId,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
        {
            await service.DeleteColumnAsync(boardId, columnId, context.User.GetUserId(), ct);
            return Results.NoContent();
        });

        boards.MapPost("/{boardId:guid}/cards", async (
            Guid boardId,
            CreateCardRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.CreateCardAsync(boardId, context.User.GetUserId(), request, ct)));

        boards.MapPatch("/{boardId:guid}/cards/{cardId:guid}", async (
            Guid boardId,
            Guid cardId,
            UpdateCardRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.UpdateCardAsync(boardId, cardId, context.User.GetUserId(), request, ct)));

        boards.MapDelete("/{boardId:guid}/cards/{cardId:guid}", async (
            Guid boardId,
            Guid cardId,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
        {
            await service.DeleteCardAsync(boardId, cardId, context.User.GetUserId(), ct);
            return Results.NoContent();
        });

        boards.MapPost("/{boardId:guid}/members", async (
            Guid boardId,
            AddMemberRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.AddMemberAsync(boardId, context.User.GetUserId(), request, ct)));

        boards.MapPatch("/{boardId:guid}/members/{memberId:guid}", async (
            Guid boardId,
            Guid memberId,
            UpdateMemberRequest request,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
            Results.Ok(await service.UpdateMemberAsync(boardId, memberId, context.User.GetUserId(), request, ct)));

        boards.MapDelete("/{boardId:guid}/members/{memberId:guid}", async (
            Guid boardId,
            Guid memberId,
            HttpContext context,
            BoardService service,
            CancellationToken ct) =>
        {
            await service.RemoveMemberAsync(boardId, memberId, context.User.GetUserId(), ct);
            return Results.NoContent();
        });

        return boards;
    }
}
