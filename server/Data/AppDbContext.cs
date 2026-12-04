using Microsoft.EntityFrameworkCore;
using RealTimeKanban.Api.Models;

namespace RealTimeKanban.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Board> Boards => Set<Board>();
    public DbSet<BoardMember> BoardMembers => Set<BoardMember>();
    public DbSet<BoardColumn> Columns => Set<BoardColumn>();
    public DbSet<Card> Cards => Set<Card>();
    public DbSet<Activity> Activities => Set<Activity>();
    public DbSet<AgentSettings> AgentSettings => Set<AgentSettings>();
    public DbSet<AgentRun> AgentRuns => Set<AgentRun>();
    public DbSet<AgentAction> AgentActions => Set<AgentAction>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(entity =>
        {
            entity.HasIndex(x => x.Email).IsUnique();
            entity.Property(x => x.Email).HasMaxLength(256);
            entity.Property(x => x.Name).HasMaxLength(120);
        });

        modelBuilder.Entity<Board>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(120);
            entity.Property(x => x.Description).HasMaxLength(500);
            entity.Property(x => x.Accent).HasMaxLength(16);
        });

        modelBuilder.Entity<BoardMember>(entity =>
        {
            entity.HasKey(x => new { x.BoardId, x.UserId });
            entity.HasOne(x => x.Board)
                .WithMany(x => x.Members)
                .HasForeignKey(x => x.BoardId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.User)
                .WithMany(x => x.Memberships)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BoardColumn>(entity =>
        {
            entity.Property(x => x.Title).HasMaxLength(80);
            entity.HasIndex(x => new { x.BoardId, x.Position });
            entity.HasOne(x => x.Board)
                .WithMany(x => x.Columns)
                .HasForeignKey(x => x.BoardId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Card>(entity =>
        {
            entity.Property(x => x.Title).HasMaxLength(240);
            entity.Property(x => x.Description).HasMaxLength(4000);
            entity.Property(x => x.Labels).HasMaxLength(400);
            entity.HasIndex(x => new { x.ColumnId, x.Position });
            entity.HasOne(x => x.Board)
                .WithMany(x => x.Cards)
                .HasForeignKey(x => x.BoardId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.Column)
                .WithMany(x => x.Cards)
                .HasForeignKey(x => x.ColumnId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.Assignee)
                .WithMany()
                .HasForeignKey(x => x.AssigneeId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(x => x.CreatedBy)
                .WithMany()
                .HasForeignKey(x => x.CreatedById)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Activity>(entity =>
        {
            entity.Property(x => x.Type).HasMaxLength(60);
            entity.Property(x => x.Text).HasMaxLength(500);
            entity.Property(x => x.CardTitle).HasMaxLength(240);
            entity.Property(x => x.ColumnTitle).HasMaxLength(80);
            entity.HasIndex(x => new { x.BoardId, x.CreatedAt });
            entity.HasOne(x => x.Board)
                .WithMany(x => x.Activities)
                .HasForeignKey(x => x.BoardId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<AgentSettings>(entity =>
        {
            entity.HasKey(x => x.BoardId);
            entity.Property(x => x.UpdatedAt);
            entity.HasOne(x => x.Board)
                .WithOne()
                .HasForeignKey<AgentSettings>(x => x.BoardId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AgentRun>(entity =>
        {
            entity.Property(x => x.Summary).HasMaxLength(500);
            entity.HasIndex(x => new { x.BoardId, x.CreatedAt });
            entity.HasOne(x => x.Board)
                .WithMany()
                .HasForeignKey(x => x.BoardId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.TriggeredBy)
                .WithMany()
                .HasForeignKey(x => x.TriggeredById)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<AgentAction>(entity =>
        {
            entity.Property(x => x.Kind).HasMaxLength(40);
            entity.Property(x => x.CardTitle).HasMaxLength(240);
            entity.Property(x => x.Detail).HasMaxLength(400);
            entity.Property(x => x.Reason).HasMaxLength(400);
            entity.HasIndex(x => new { x.RunId, x.Sequence });
            entity.HasOne(x => x.Run)
                .WithMany(x => x.Actions)
                .HasForeignKey(x => x.RunId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
