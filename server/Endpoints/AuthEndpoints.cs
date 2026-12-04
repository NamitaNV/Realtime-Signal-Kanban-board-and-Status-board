using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Contracts;
using RealTimeKanban.Api.Data;
using RealTimeKanban.Api.Infrastructure;
using RealTimeKanban.Api.Services;

namespace RealTimeKanban.Api.Endpoints;

public static class AuthEndpoints
{
    public static RouteGroupBuilder MapAuthEndpoints(this RouteGroupBuilder api)
    {
        var auth = api.MapGroup("/auth");

        auth.MapGet("/demo-users", async (AppDbContext db, CancellationToken ct) =>
        {
            var users = await db.Users
                .AsNoTracking()
                .Where(x => x.Email != AgentService.AgentEmail)
                .OrderBy(x => x.Name)
                .Select(x => new DemoUserDto(x.Id, x.Name, x.Email, x.Title, x.Initials, x.AvatarColor))
                .ToListAsync(ct);

            return Results.Ok(users);
        });

        auth.MapPost("/login", async (
            LoginRequest request,
            AppDbContext db,
            HttpContext context) =>
        {
            var email = request.Email.Trim().ToLowerInvariant();
            var user = await db.Users.FirstOrDefaultAsync(x => x.Email.ToLower() == email);

            if (user is null || !PasswordHasher.Verify(request.Password, user.PasswordHash))
            {
                throw new ApiException(401, "That email and password combination doesn't match.");
            }

            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new(ClaimTypes.Name, user.Name),
                new(ClaimTypes.Email, user.Email)
            };

            var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
            await context.SignInAsync(
                CookieAuthenticationDefaults.AuthenticationScheme,
                new ClaimsPrincipal(identity),
                new AuthenticationProperties
                {
                    IsPersistent = true,
                    ExpiresUtc = DateTimeOffset.UtcNow.AddDays(14)
                });

            return Results.Ok(new MeDto(user.Id, user.Name, user.Email, user.Title, user.Initials, user.AvatarColor));
        });

        auth.MapGet("/me", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId)
                ?? throw new ApiException(401, "Your session has expired.");

            return Results.Ok(new MeDto(user.Id, user.Name, user.Email, user.Title, user.Initials, user.AvatarColor));
        }).RequireAuthorization();

        auth.MapPost("/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        }).RequireAuthorization();

        return auth;
    }
}
