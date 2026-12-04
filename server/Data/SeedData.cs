using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Data;
using RealTimeKanban.Api.Models;
using RealTimeKanban.Api.Services;

namespace RealTimeKanban.Api.Data;

public static class SeedData
{
    private const string DemoPassword = "demo123";
    private static readonly DateTime Now = DateTime.UtcNow;

    public static async Task InitializeAsync(AppDbContext db, ILogger logger)
    {
        await db.Database.EnsureCreatedAsync();

        if (await db.Users.AnyAsync())
        {
            return;
        }

        logger.LogInformation("Seeding demo workspace...");

        var maya = new User
        {
            Id = Guid.Parse("11111111-1111-4111-8111-111111111111"),
            Name = "Maya Chen",
            Email = "maya@flowboard.dev",
            Title = "Product Lead",
            Initials = "MC",
            AvatarColor = "#635BFF",
            PasswordHash = PasswordHasher.Hash(DemoPassword),
            CreatedAt = Now.AddDays(-120)
        };

        var dev = new User
        {
            Id = Guid.Parse("22222222-2222-4222-8222-222222222222"),
            Name = "Dev Patel",
            Email = "dev@flowboard.dev",
            Title = "Staff Engineer",
            Initials = "DP",
            AvatarColor = "#138A7E",
            PasswordHash = PasswordHasher.Hash(DemoPassword),
            CreatedAt = Now.AddDays(-118)
        };

        var lena = new User
        {
            Id = Guid.Parse("33333333-3333-4333-8333-333333333333"),
            Name = "Lena Ortiz",
            Email = "lena@flowboard.dev",
            Title = "Product Designer",
            Initials = "LO",
            AvatarColor = "#DE6B4E",
            PasswordHash = PasswordHasher.Hash(DemoPassword),
            CreatedAt = Now.AddDays(-110)
        };

        var sam = new User
        {
            Id = Guid.Parse("44444444-4444-4444-8444-444444444444"),
            Name = "Sam Okafor",
            Email = "sam@flowboard.dev",
            Title = "QA Engineer",
            Initials = "SO",
            AvatarColor = "#B96A9C",
            PasswordHash = PasswordHasher.Hash(DemoPassword),
            CreatedAt = Now.AddDays(-90)
        };

        var jordan = new User
        {
            Id = Guid.Parse("55555555-5555-4555-8555-555555555555"),
            Name = "Jordan Lee",
            Email = "jordan@flowboard.dev",
            Title = "Stakeholder",
            Initials = "JL",
            AvatarColor = "#6B7280",
            PasswordHash = PasswordHasher.Hash(DemoPassword),
            CreatedAt = Now.AddDays(-75)
        };

        // System actor for agent runs. It has no board memberships and no usable
        // password, so it only appears as the author of automated activity.
        var flowbot = new User
        {
            Id = AgentService.AgentUserId,
            Name = "Flowbot",
            Email = AgentService.AgentEmail,
            Title = "Board agent",
            Initials = "FB",
            AvatarColor = "#3C7DCE",
            PasswordHash = PasswordHasher.Hash(Guid.NewGuid().ToString("N")),
            CreatedAt = Now.AddDays(-60)
        };

        db.Users.AddRange(maya, dev, lena, sam, jordan, flowbot);

        var productBoard = BuildProductBoard(maya, dev, lena, sam, jordan);
        var websiteBoard = BuildWebsiteBoard(maya, dev, lena, jordan);
        var designBoard = BuildDesignBoard(maya, lena, dev);

        db.Boards.AddRange(productBoard, websiteBoard, designBoard);

        await db.SaveChangesAsync();
        logger.LogInformation("Seeded {BoardCount} boards and {UserCount} demo users.", 3, 5);
    }

    private static Board BuildProductBoard(User maya, User dev, User lena, User sam, User jordan)
    {
        var board = new Board
        {
            Id = Guid.Parse("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
            Name = "Product Launch",
            Description = "Everything we need to ship the collaborative workspace.",
            Accent = "#635BFF",
            Version = 18,
            CreatedAt = Now.AddDays(-42),
            UpdatedAt = Now.AddMinutes(-12)
        };

        var ideas = AddColumn(board, "Ideas", "#7C6FE8", 0, BoardRole.Member);
        var design = AddColumn(board, "Design", "#DE6B4E", 1, BoardRole.Member);
        var build = AddColumn(board, "Build", "#138A7E", 2, BoardRole.Member, wipLimit: 4);
        var review = AddColumn(board, "Review", "#D9A33B", 3, BoardRole.Admin);
        var shipped = AddColumn(board, "Shipped", "#5A8F6B", 4, BoardRole.Member);

        AddCard(board, ideas, maya, "Customer interview synthesis", "Cluster the last 12 conversations into themes we can use for launch messaging.", CardPriority.High, lena, ["Research", "Insights"], 0, dueInDays: 2,
            descriptionUpdated: Now.AddHours(-5));
        AddCard(board, ideas, maya, "Self-serve onboarding flow", "Reduce time-to-first-board to under three minutes with a guided starter template.", CardPriority.Medium, maya, ["Growth"], 1, dueInDays: 6);
        AddCard(board, ideas, dev, "Usage analytics events", "Instrument board creation, first card move and weekly active teams.", CardPriority.Medium, dev, ["Engineering"], 2, dueInDays: 8);

        AddCard(board, design, lena, "Card detail experience", "A focused side panel for editing cards, labels, assignees and due dates.", CardPriority.High, lena, ["Design"], 0, dueInDays: 1);
        AddCard(board, design, lena, "Empty board states", "Make the first-run experience feel intentional, not empty.", CardPriority.Low, lena, ["Design", "Polish"], 1, dueInDays: 4);
        AddCard(board, design, lena, "Mobile board gestures", "Horizontal swipe, long-press drag and a compact card layout.", CardPriority.Medium, lena, ["Mobile"], 2, dueInDays: 5);
        AddCard(board, design, maya, "Presence & online indicators", "Show who is viewing the board right now without adding distraction.", CardPriority.Medium, maya, ["Real-time"], 3, dueInDays: 3);

        AddCard(board, build, dev, "Realtime board sync", "Broadcast card mutations over SignalR and reconcile with board versions.", CardPriority.Urgent, dev, ["Real-time", "Engineering"], 0, dueInDays: 2,
            descriptionUpdated: Now.AddMinutes(-48));
        AddCard(board, build, dev, "Column-level permissions", "Let admins lock sensitive columns such as Review and Shipped.", CardPriority.High, dev, ["Security"], 1, dueInDays: 3);
        AddCard(board, build, sam, "Optimistic card moves", "Apply drag-and-drop locally, then confirm the authoritative order from the hub.", CardPriority.High, dev, ["Real-time", "UX"], 2, dueInDays: 4);
        AddCard(board, build, dev, "Activity timeline API", "Persisted, paginated board activity with actor and card context.", CardPriority.Medium, sam, ["API"], 3, dueInDays: 5);
        AddCard(board, build, lena, "Board settings redesign", "A roomier settings dialog for members, columns and board details.", CardPriority.Medium, lena, ["Design"], 4, dueInDays: 7);

        AddCard(board, review, dev, "SignalR reconnect handling", "Rejoin groups after a dropped socket and resync if events were missed.", CardPriority.High, sam, ["Real-time", "QA"], 0, dueInDays: 1);
        AddCard(board, review, maya, "Accessibility pass", "Keyboard drag-and-drop, focus states and screen-reader labels.", CardPriority.Medium, lena, ["Accessibility"], 1, dueInDays: 3);

        AddCard(board, shipped, dev, "Cookie auth + demo accounts", "One-click demo sign-in with role-aware permissions.", CardPriority.Medium, dev, ["Auth"], 0);
        AddCard(board, shipped, dev, "Project scaffold", "ASP.NET Core + React workspace with a shared typed API.", CardPriority.Low, dev, ["Foundation"], 1);

        AddMember(board, maya, BoardRole.Owner, 42);
        AddMember(board, dev, BoardRole.Admin, 40);
        AddMember(board, lena, BoardRole.Member, 39);
        AddMember(board, sam, BoardRole.Member, 33);
        AddMember(board, jordan, BoardRole.Viewer, 21);

        AddActivity(board, dev, "card.moved", "moved \"SignalR reconnect handling\" to Review", review, 12, cardTitle: "SignalR reconnect handling");
        AddActivity(board, lena, "card.updated", "updated \"Card detail experience\"", design, 28, cardTitle: "Card detail experience");
        AddActivity(board, sam, "card.moved", "moved \"Optimistic card moves\" to Build", build, 54, cardTitle: "Optimistic card moves");
        AddActivity(board, maya, "column.updated", "changed Review to admins-only", review, 78);
        AddActivity(board, dev, "card.created", "created \"Realtime board sync\" in Build", build, 120, cardTitle: "Realtime board sync");
        AddActivity(board, lena, "card.created", "created \"Mobile board gestures\" in Design", design, 190, cardTitle: "Mobile board gestures");
        AddActivity(board, jordan, "member.added", "joined the board as a viewer", null, 300);
        AddActivity(board, maya, "board.updated", "updated board details", null, 420);

        return board;
    }

    private static Board BuildWebsiteBoard(User maya, User dev, User lena, User jordan)
    {
        var board = new Board
        {
            Id = Guid.Parse("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"),
            Name = "Website Refresh",
            Description = "A sharper story for the next chapter of the product.",
            Accent = "#DE6B4E",
            Version = 9,
            CreatedAt = Now.AddDays(-24),
            UpdatedAt = Now.AddHours(-3)
        };

        var discover = AddColumn(board, "Discover", "#DE6B4E", 0, BoardRole.Member);
        var wireframes = AddColumn(board, "Wireframes", "#7C6FE8", 1, BoardRole.Member);
        var copy = AddColumn(board, "Copy", "#D9A33B", 2, BoardRole.Member);
        var live = AddColumn(board, "Live", "#5A8F6B", 3, BoardRole.Admin);

        AddCard(board, discover, lena, "Competitor narrative audit", "Pull positioning and proof points from eight adjacent products.", CardPriority.Medium, lena, ["Research"], 0, dueInDays: 3);
        AddCard(board, discover, maya, "Homepage message hierarchy", "Decide what a first-time visitor should understand in five seconds.", CardPriority.High, maya, ["Content"], 1, dueInDays: 1);
        AddCard(board, wireframes, lena, "Homepage wireframes", "Desktop and mobile layouts with a modular proof section.", CardPriority.High, lena, ["Design"], 0, dueInDays: 2);
        AddCard(board, wireframes, maya, "Pricing page exploration", "Test a simpler three-tier story against usage-based pricing.", CardPriority.Medium, maya, ["Design"], 1, dueInDays: 4);
        AddCard(board, copy, dev, "Developer story draft", "A crisp explanation of the real-time architecture and .NET stack.", CardPriority.Medium, dev, ["Content"], 0, dueInDays: 5);
        AddCard(board, live, maya, "Launch checklist", "Analytics, redirects, metadata and a rollback plan.", CardPriority.Low, maya, ["Ops"], 0);

        AddMember(board, maya, BoardRole.Owner, 24);
        AddMember(board, lena, BoardRole.Admin, 24);
        AddMember(board, dev, BoardRole.Member, 20);
        AddMember(board, jordan, BoardRole.Viewer, 14);

        AddActivity(board, lena, "card.moved", "moved \"Homepage wireframes\" to Wireframes", wireframes, 180, cardTitle: "Homepage wireframes");
        AddActivity(board, maya, "card.created", "created \"Homepage message hierarchy\" in Discover", discover, 260, cardTitle: "Homepage message hierarchy");
        AddActivity(board, dev, "card.created", "created \"Developer story draft\" in Copy", copy, 390, cardTitle: "Developer story draft");
        AddActivity(board, maya, "member.added", "added Jordan Lee as a viewer", null, 500);

        return board;
    }

    private static Board BuildDesignBoard(User maya, User lena, User dev)
    {
        var board = new Board
        {
            Id = Guid.Parse("cccccccc-cccc-4ccc-8ccc-cccccccccccc"),
            Name = "Design System",
            Description = "Shared foundations for every surface we ship.",
            Accent = "#138A7E",
            Version = 6,
            CreatedAt = Now.AddDays(-60),
            UpdatedAt = Now.AddDays(-2)
        };

        var backlog = AddColumn(board, "Backlog", "#7C6FE8", 0, BoardRole.Member);
        var building = AddColumn(board, "In progress", "#D9A33B", 1, BoardRole.Member);
        var ready = AddColumn(board, "Ready", "#138A7E", 2, BoardRole.Member);
        var adopted = AddColumn(board, "Adopted", "#5A8F6B", 3, BoardRole.Admin);

        AddCard(board, backlog, lena, "Motion guidelines", "Timing, easing and reduced-motion defaults for product surfaces.", CardPriority.Low, lena, ["Docs"], 0, dueInDays: 9);
        AddCard(board, backlog, maya, "Data visualization tokens", "A small palette and type scale for charts and metrics.", CardPriority.Medium, lena, ["Tokens"], 1, dueInDays: 12);
        AddCard(board, building, lena, "Avatar component", "Presence stacks, fallback initials and accessible labels.", CardPriority.Medium, lena, ["Components"], 0, dueInDays: 3);
        AddCard(board, ready, lena, "Focus ring update", "Increase contrast and standardise keyboard focus across inputs.", CardPriority.High, lena, ["Accessibility"], 0, dueInDays: 1);
        AddCard(board, adopted, maya, "Color tokens v2", "Semantic colors now used across the app and marketing site.", CardPriority.Medium, maya, ["Tokens"], 0);

        AddMember(board, maya, BoardRole.Owner, 60);
        AddMember(board, lena, BoardRole.Admin, 60);
        AddMember(board, dev, BoardRole.Viewer, 45);

        AddActivity(board, lena, "card.moved", "moved \"Focus ring update\" to Ready", ready, 1440, cardTitle: "Focus ring update");
        AddActivity(board, lena, "card.created", "created \"Avatar component\" in In progress", building, 2880, cardTitle: "Avatar component");
        AddActivity(board, maya, "card.moved", "moved \"Color tokens v2\" to Adopted", adopted, 4320, cardTitle: "Color tokens v2");

        return board;
    }

    private static BoardColumn AddColumn(
        Board board,
        string title,
        string accent,
        int position,
        BoardRole writeRole,
        int? wipLimit = null)
    {
        var column = new BoardColumn
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            Title = title,
            Accent = accent,
            Position = position,
            WriteRole = writeRole,
            WipLimit = wipLimit,
            CreatedAt = board.CreatedAt,
            UpdatedAt = board.CreatedAt
        };

        board.Columns.Add(column);
        return column;
    }

    private static void AddCard(
        Board board,
        BoardColumn column,
        User creator,
        string title,
        string description,
        CardPriority priority,
        User? assignee,
        string[] labels,
        int position,
        int? dueInDays = null,
        DateTime? descriptionUpdated = null)
    {
        var changedAt = descriptionUpdated ?? Now.AddHours(-position - 1);
        var card = new Card
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            Column = column,
            ColumnId = column.Id,
            Title = title,
            Description = description,
            Priority = priority,
            Position = position,
            Labels = string.Join(',', labels),
            Assignee = assignee,
            AssigneeId = assignee?.Id,
            DueDate = dueInDays.HasValue ? Now.Date.AddDays(dueInDays.Value).AddHours(17) : null,
            CreatedBy = creator,
            CreatedById = creator.Id,
            CreatedAt = changedAt.AddDays(-1),
            UpdatedAt = changedAt
        };

        board.Cards.Add(card);
        column.Cards.Add(card);
    }

    private static void AddMember(Board board, User user, BoardRole role, int joinedDaysAgo)
    {
        var member = new BoardMember
        {
            Board = board,
            BoardId = board.Id,
            User = user,
            UserId = user.Id,
            Role = role,
            JoinedAt = Now.AddDays(-joinedDaysAgo)
        };

        board.Members.Add(member);
    }

    private static void AddActivity(
        Board board,
        User actor,
        string type,
        string text,
        BoardColumn? column,
        int minutesAgo,
        string? cardTitle = null)
    {
        board.Activities.Add(new Activity
        {
            Id = Guid.NewGuid(),
            Board = board,
            BoardId = board.Id,
            User = actor,
            UserId = actor.Id,
            Type = type,
            Text = text,
            CardTitle = cardTitle,
            ColumnTitle = column?.Title,
            CreatedAt = Now.AddMinutes(-minutesAgo)
        });
    }
}
