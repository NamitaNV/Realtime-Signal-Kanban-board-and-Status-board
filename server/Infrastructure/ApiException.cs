namespace RealTimeKanban.Api.Infrastructure;

public sealed class ApiException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}

public static class RoleRules
{
    public const string InsufficientRole = "Your role on this board doesn't allow that action.";
    public const string ReadOnly = "You have view-only access to this board.";
    public const string ColumnRestricted = "This column is restricted to board admins.";
    public const string ColumnWriteRestricted = "Your role can't edit cards in this column.";
}
