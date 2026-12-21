using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Models;

namespace PackYatra.Api.Data;

public class PackYatraDbContext : DbContext
{
    public PackYatraDbContext(DbContextOptions<PackYatraDbContext> options) : base(options) { }

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Vendor> Vendors => Set<Vendor>();
    public DbSet<GSTRate> GSTRates => Set<GSTRate>();
    public DbSet<ApplicationSetting> ApplicationSettings => Set<ApplicationSetting>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<BookingFinancial> BookingFinancials => Set<BookingFinancial>();
    public DbSet<TokenPayment> TokenPayments => Set<TokenPayment>();
    public DbSet<TokenRefund> TokenRefunds => Set<TokenRefund>();
    public DbSet<VendorPayment> VendorPayments => Set<VendorPayment>();
    public DbSet<TDSRecord> TDSRecords => Set<TDSRecord>();
    public DbSet<GSTRemittance> GSTRemittances => Set<GSTRemittance>();
    public DbSet<OtherExpense> OtherExpenses => Set<OtherExpense>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Booking>(e =>
        {
            e.HasIndex(b => b.BookingNumber).IsUnique();
            e.HasIndex(b => b.ShiftingDate);
            e.HasIndex(b => b.VendorId);
            e.HasIndex(b => b.ShiftingType);
            e.HasQueryFilter(b => !b.IsDeleted);
        });

        modelBuilder.Entity<BookingFinancial>()
            .HasIndex(f => f.BookingId)
            .IsUnique();

        modelBuilder.Entity<TDSRecord>()
            .HasIndex(t => t.BookingId)
            .IsUnique();

        modelBuilder.Entity<ApplicationSetting>()
            .HasIndex(s => s.SettingKey)
            .IsUnique();

        modelBuilder.Entity<TokenRefund>(e =>
        {
            e.HasIndex(r => r.BookingId);
            e.HasIndex(r => r.RefundDate);
        });

        modelBuilder.Entity<OtherExpense>(e =>
        {
            e.HasIndex(x => x.ExpenseDate);
            e.HasIndex(x => x.Category);
            e.HasIndex(x => x.IsDeleted);
            e.HasQueryFilter(x => !x.IsDeleted);
        });
    }
}
