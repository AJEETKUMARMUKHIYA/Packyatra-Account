using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;
using PackYatra.Api.Models;
using PackYatra.Api.Services;

namespace PackYatra.Api.Repositories;

public interface IBookingRepository
{
    Task<IReadOnlyList<Booking>> GetAllAsync(CancellationToken ct = default);
    Task<Booking?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<Booking> CreateWithFinancialsAsync(CreateBookingRequest request, string actorEmail, CancellationToken ct = default);
    Task<bool> SoftDeleteAsync(int id, string actorEmail, CancellationToken ct = default);
}

public class BookingRepository : IBookingRepository
{
    private readonly PackYatraDbContext _db;
    private readonly ICalculationService _calc;

    public BookingRepository(PackYatraDbContext db, ICalculationService calc)
    {
        _db = db;
        _calc = calc;
    }

    public async Task<IReadOnlyList<Booking>> GetAllAsync(CancellationToken ct = default) =>
        await _db.Bookings
            .Include(b => b.Financials)
            .Include(b => b.Vendor)
            .OrderByDescending(b => b.SerialNo)
            .ToListAsync(ct);

    public async Task<Booking?> GetByIdAsync(int id, CancellationToken ct = default) =>
        await _db.Bookings
            .Include(b => b.Financials)
            .Include(b => b.Vendor)
            .FirstOrDefaultAsync(b => b.BookingId == id, ct);

    public async Task<Booking> CreateWithFinancialsAsync(CreateBookingRequest req, string actorEmail, CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var res = _calc.Calculate(new CalculationPreviewRequest(
            req.TotalAmount, req.GSTPercentage, req.ShiftingType, req.ShiftingDate));

        var maxSerial = await _db.Bookings.IgnoreQueryFilters().MaxAsync(b => (int?)b.SerialNo, ct) ?? 0;
        var nextSerial = maxSerial + 1;

        var booking = new Booking
        {
            SerialNo = nextSerial,
            BookingNumber = $"PY-{DateTime.UtcNow.Year}-{nextSerial:D4}",
            CustomerName = req.CustomerName.Trim(),
            ShiftingDate = req.ShiftingDate,
            ShiftingFrom = req.ShiftingFrom.Trim(),
            ShiftingTo = req.ShiftingTo.Trim(),
            GSTPercentage = res.GSTPercentage,
            ShiftingType = res.ShiftingType,
            TotalAmount = res.BaseAmount,
            GSTAmount = res.GSTAmount,
            TotalWithGST = res.TotalWithGST,
            VendorId = req.VendorId,
            Remarks = req.Remarks ?? string.Empty,
            CreatedBy = actorEmail,
            ModifiedBy = actorEmail,
            Financials = new BookingFinancial
            {
                LocalShifting85 = res.LocalShifting85,
                LocalTDS1 = res.LocalTDS1,
                LocalNetPayable = res.LocalNetPayable,
                LineShifting80 = res.LineShifting80,
                LineTDS1 = res.LineTDS1,
                LineNetPayable = res.LineNetPayable,
                PackyatraRevenue15 = res.PackyatraRevenue15,
                PackyatraRevenue20 = res.PackyatraRevenue20,
                GrossVendorShare = res.GrossVendorShare,
                TDSAmount = res.TDSAmount,
                NetVendorPayable = res.NetVendorPayable,
                PackyatraRevenue = res.PackyatraRevenue,
                CreatedBy = actorEmail,
                ModifiedBy = actorEmail
            }
        };

        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync(ct);

        _db.TDSRecords.Add(new TDSRecord
        {
            BookingId = booking.BookingId,
            VendorId = booking.VendorId,
            ShiftingType = booking.ShiftingType,
            GrossVendorShare = res.GrossVendorShare,
            TDSPercentage = res.TDSPercentage,
            TDSAmount = res.TDSAmount,
            FinancialYear = res.FinancialYear,
            CreatedBy = actorEmail,
            ModifiedBy = actorEmail
        });

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return booking;
    }

    public async Task<bool> SoftDeleteAsync(int id, string actorEmail, CancellationToken ct = default)
    {
        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.BookingId == id, ct);
        if (booking is null) return false;
        booking.IsDeleted = true;
        booking.ModifiedBy = actorEmail;
        booking.ModifiedDate = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}
