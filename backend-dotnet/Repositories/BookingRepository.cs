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
    Task<Booking?> UpdateWithFinancialsAsync(int id, CreateBookingRequest request, string actorEmail, CancellationToken ct = default);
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

        var settings = await _calc.LoadSettingsAsync(_db, ct);
        var res = _calc.Calculate(new CalculationPreviewRequest(
            req.TotalAmount, req.GSTPercentage, req.ShiftingType, req.ShiftingDate), settings);

        var maxSerial = await _db.Bookings.IgnoreQueryFilters().MaxAsync(b => (int?)b.SerialNo, ct) ?? 0;
        var nextSerial = maxSerial + 1;

        var customer = new Customer
        {
            Name = req.CustomerName.Trim(),
            City = req.ShiftingFrom.Trim(),
            CreatedBy = actorEmail,
            ModifiedBy = actorEmail
        };
        _db.Customers.Add(customer);
        await _db.SaveChangesAsync(ct);

        var booking = new Booking
        {
            SerialNo = nextSerial,
            BookingNumber = $"PY-{DateTime.UtcNow.Year}-{nextSerial:D4}",
            CustomerId = customer.CustomerId,
            CustomerName = req.CustomerName.Trim(),
            ShiftingDate = req.ShiftingDate,
            ShiftingFrom = req.ShiftingFrom.Trim(),
            ShiftingTo = req.ShiftingTo.Trim(),
            GSTPercentage = res.GSTPercentage,
            ShiftingType = res.ShiftingType,
            TotalAmount = res.BaseAmount,
            GSTAmount = res.GSTAmount,
            TotalWithGST = res.TotalWithGST,
            InsuranceAmount = NormalizeInsuranceAmount(req.InsuranceAmount),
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

    public async Task<Booking?> UpdateWithFinancialsAsync(int id, CreateBookingRequest req, string actorEmail, CancellationToken ct = default)
    {
        var booking = await _db.Bookings
            .Include(b => b.Financials)
            .FirstOrDefaultAsync(b => b.BookingId == id, ct);
        if (booking is null) return null;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var settings = await _calc.LoadSettingsAsync(_db, ct);
        var res = _calc.Calculate(new CalculationPreviewRequest(
            req.TotalAmount, req.GSTPercentage, req.ShiftingType, req.ShiftingDate), settings);

        booking.CustomerName = req.CustomerName.Trim();
        booking.ShiftingDate = req.ShiftingDate;
        booking.ShiftingFrom = req.ShiftingFrom.Trim();
        booking.ShiftingTo = req.ShiftingTo.Trim();
        booking.GSTPercentage = res.GSTPercentage;
        booking.ShiftingType = res.ShiftingType;
        booking.TotalAmount = res.BaseAmount;
        booking.GSTAmount = res.GSTAmount;
        booking.TotalWithGST = res.TotalWithGST;
        booking.InsuranceAmount = NormalizeInsuranceAmount(req.InsuranceAmount);
        booking.VendorId = req.VendorId;
        booking.Remarks = req.Remarks ?? string.Empty;
        booking.ModifiedDate = DateTime.UtcNow;
        booking.ModifiedBy = actorEmail;

        if (booking.Financials is null)
        {
            booking.Financials = new BookingFinancial { BookingId = booking.BookingId, CreatedBy = actorEmail };
            _db.BookingFinancials.Add(booking.Financials);
        }

        booking.Financials.LocalShifting85 = res.LocalShifting85;
        booking.Financials.LocalTDS1 = res.LocalTDS1;
        booking.Financials.LocalNetPayable = res.LocalNetPayable;
        booking.Financials.LineShifting80 = res.LineShifting80;
        booking.Financials.LineTDS1 = res.LineTDS1;
        booking.Financials.LineNetPayable = res.LineNetPayable;
        booking.Financials.PackyatraRevenue15 = res.PackyatraRevenue15;
        booking.Financials.PackyatraRevenue20 = res.PackyatraRevenue20;
        booking.Financials.GrossVendorShare = res.GrossVendorShare;
        booking.Financials.TDSAmount = res.TDSAmount;
        booking.Financials.NetVendorPayable = res.NetVendorPayable;
        booking.Financials.PackyatraRevenue = res.PackyatraRevenue;
        booking.Financials.ModifiedDate = DateTime.UtcNow;
        booking.Financials.ModifiedBy = actorEmail;

        var tds = await _db.TDSRecords.FirstOrDefaultAsync(t => t.BookingId == booking.BookingId, ct);
        if (tds is not null)
        {
            tds.VendorId = booking.VendorId;
            tds.ShiftingType = booking.ShiftingType;
            tds.GrossVendorShare = res.GrossVendorShare;
            tds.TDSPercentage = res.TDSPercentage;
            tds.TDSAmount = res.TDSAmount;
            tds.FinancialYear = res.FinancialYear;
            tds.ModifiedDate = DateTime.UtcNow;
            tds.ModifiedBy = actorEmail;
        }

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

    private static decimal? NormalizeInsuranceAmount(decimal? amount)
    {
        if (!amount.HasValue) return null;
        if (amount.Value < 0m)
            throw new ArgumentException("Insurance Amount must be a valid non-negative amount.");
        return Math.Round(amount.Value, 2, MidpointRounding.AwayFromZero);
    }
}
