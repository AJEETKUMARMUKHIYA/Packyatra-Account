using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;
using PackYatra.Api.Models;

namespace PackYatra.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class VendorsController : ControllerBase
{
    private readonly PackYatraDbContext _db;

    public VendorsController(PackYatraDbContext db) => _db = db;

    private static decimal Round2(decimal val) => Math.Round(val, 2, MidpointRounding.AwayFromZero);

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var allVendors = await _db.Vendors.OrderBy(v => v.VendorName).ToListAsync(ct);
        var activeBookings = await _db.Bookings
            .Include(b => b.Financials)
            .ToListAsync(ct);
        var allPayments = await _db.VendorPayments.ToListAsync(ct);

        var bookingsByVendor = activeBookings.GroupBy(b => b.VendorId).ToDictionary(g => g.Key, g => g.ToList());
        var paidByVendor = allPayments.GroupBy(p => p.VendorId).ToDictionary(g => g.Key, g => Round2(g.Sum(p => p.AmountPaid)));

        var items = allVendors.Select(v =>
        {
            var vb = bookingsByVendor.GetValueOrDefault(v.VendorId) ?? [];
            var totalBaseAmount = Round2(vb.Sum(b => b.TotalAmount));
            var grossVendorShare = Round2(vb.Sum(b => b.Financials?.GrossVendorShare ?? 0m));
            var totalTds = Round2(vb.Sum(b => b.Financials?.TDSAmount ?? 0m));
            var localNetPayable = Round2(vb.Sum(b => b.Financials?.LocalNetPayable ?? 0m));
            var lineNetPayable = Round2(vb.Sum(b => b.Financials?.LineNetPayable ?? 0m));
            var netPayable = Round2(vb.Sum(b => b.Financials?.NetVendorPayable ?? 0m));
            var totalPaid = paidByVendor.GetValueOrDefault(v.VendorId, 0m);

            return new
            {
                id = v.VendorId,
                vendorName = v.VendorName,
                contactPerson = v.ContactPerson,
                mobileNumber = v.MobileNumber,
                emailAddress = v.EmailAddress,
                address = v.Address,
                gstNumber = v.GSTNumber,
                panNumber = v.PANNumber,
                bankAccountDetails = v.BankAccountDetails,
                ifscCode = v.IFSCCode,
                vendorType = v.VendorType,
                status = v.Status,
                createdDate = v.CreatedDate,
                modifiedDate = v.ModifiedDate,
                createdBy = v.CreatedBy,
                modifiedBy = v.ModifiedBy,
                bookingCount = vb.Count,
                totalBaseAmount,
                grossVendorShare,
                totalTds,
                localNetPayable,
                lineNetPayable,
                netPayable,
                totalPaid,
                outstandingPayable = Math.Max(0m, Round2(netPayable - totalPaid))
            };
        });

        return Ok(new { items });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.VendorId == id, ct);
        if (vendor is null) return NotFound(new { error = "Vendor not found." });

        var vendorBookings = await _db.Bookings
            .Include(b => b.Financials)
            .Where(b => b.VendorId == id)
            .OrderByDescending(b => b.ShiftingDate)
            .ToListAsync(ct);

        var payments = await _db.VendorPayments
            .Include(p => p.Booking)
            .Where(p => p.VendorId == id)
            .OrderByDescending(p => p.PaymentDate)
            .ToListAsync(ct);

        var tds = await _db.TDSRecords
            .Include(t => t.Booking)
            .Where(t => t.VendorId == id && t.Booking != null)
            .OrderByDescending(t => t.Booking!.ShiftingDate)
            .ToListAsync(ct);

        return Ok(new
        {
            vendor = new
            {
                id = vendor.VendorId,
                vendorName = vendor.VendorName,
                contactPerson = vendor.ContactPerson,
                mobileNumber = vendor.MobileNumber,
                emailAddress = vendor.EmailAddress,
                address = vendor.Address,
                gstNumber = vendor.GSTNumber,
                panNumber = vendor.PANNumber,
                bankAccountDetails = vendor.BankAccountDetails,
                ifscCode = vendor.IFSCCode,
                vendorType = vendor.VendorType,
                status = vendor.Status
            },
            bookings = vendorBookings.Select(b => new
            {
                id = b.BookingId,
                serialNo = b.SerialNo,
                bookingNumber = b.BookingNumber,
                customerName = b.CustomerName,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                shiftingFrom = b.ShiftingFrom,
                shiftingTo = b.ShiftingTo,
                shiftingType = b.ShiftingType,
                totalAmount = b.TotalAmount,
                localShifting85 = b.Financials?.LocalShifting85 ?? 0m,
                localTds1 = b.Financials?.LocalTDS1 ?? 0m,
                localNetPayable = b.Financials?.LocalNetPayable ?? 0m,
                lineShifting80 = b.Financials?.LineShifting80 ?? 0m,
                lineTds1 = b.Financials?.LineTDS1 ?? 0m,
                lineNetPayable = b.Financials?.LineNetPayable ?? 0m,
                grossVendorShare = b.Financials?.GrossVendorShare ?? 0m,
                tdsAmount = b.Financials?.TDSAmount ?? 0m,
                netVendorPayable = b.Financials?.NetVendorPayable ?? 0m
            }),
            payments = payments.Select(p => new
            {
                id = p.VendorPaymentId,
                bookingId = p.BookingId,
                vendorId = p.VendorId,
                grossVendorShare = p.GrossVendorShare,
                tdsAmount = p.TDSAmount,
                netPayable = p.NetPayable,
                amountPaid = p.AmountPaid,
                isAuthorizedAdjustment = p.IsAuthorizedAdjustment,
                paymentDate = p.PaymentDate.ToString("yyyy-MM-dd"),
                paymentMode = p.PaymentMode,
                transactionReference = p.TransactionReference,
                paymentStatus = p.PaymentStatus,
                remarks = p.Remarks,
                bookingNumber = p.Booking?.BookingNumber ?? "",
                customerName = p.Booking?.CustomerName ?? ""
            }),
            tdsRecords = tds.Select(t => new
            {
                id = t.TDSRecordId,
                bookingId = t.BookingId,
                vendorId = t.VendorId,
                shiftingType = t.ShiftingType,
                grossVendorShare = t.GrossVendorShare,
                tdsPercentage = t.TDSPercentage,
                tdsAmount = t.TDSAmount,
                financialYear = t.FinancialYear,
                paymentStatus = t.PaymentStatus,
                bookingNumber = t.Booking?.BookingNumber ?? "",
                customerName = t.Booking?.CustomerName ?? "",
                shiftingDate = t.Booking?.ShiftingDate.ToString("yyyy-MM-dd") ?? ""
            })
        });
    }

    [HttpPost]
    [Authorize(Roles = "Admin,Operations,Accountant")]
    public async Task<IActionResult> Create([FromBody] CreateVendorRequest request, CancellationToken ct)
    {
        var vendorName = request.VendorName.Trim();
        if (string.IsNullOrWhiteSpace(vendorName))
            return BadRequest(new { error = "Vendor Name is required." });

        if (await _db.Vendors.AnyAsync(v => v.VendorName.ToLower() == vendorName.ToLower(), ct))
            return Conflict(new { error = $"Vendor \"{vendorName}\" already exists." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        var vendor = new Vendor
        {
            VendorName = vendorName,
            ContactPerson = (request.ContactPerson ?? "").Trim(),
            MobileNumber = (request.MobileNumber ?? "").Trim(),
            EmailAddress = (request.EmailAddress ?? "").Trim(),
            Address = (request.Address ?? "").Trim(),
            GSTNumber = (request.GSTNumber ?? "").Trim().ToUpperInvariant(),
            PANNumber = (request.PANNumber ?? "").Trim().ToUpperInvariant(),
            BankAccountDetails = (request.BankAccountDetails ?? "").Trim(),
            IFSCCode = (request.IFSCCode ?? "").Trim().ToUpperInvariant(),
            VendorType = request.VendorType is "Local" or "Line" or "Both" ? request.VendorType : "Both",
            Status = request.Status == "Inactive" ? "Inactive" : "Active",
            CreatedBy = actor,
            ModifiedBy = actor
        };

        _db.Vendors.Add(vendor);
        await _db.SaveChangesAsync(ct);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Vendor",
            EntityId = vendor.VendorId.ToString(),
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Created vendor {vendor.VendorName}"
        });
        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new { vendor = new { id = vendor.VendorId, vendorName = vendor.VendorName } });
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Admin,Operations,Accountant")]
    public async Task<IActionResult> Update(int id, [FromBody] CreateVendorRequest request, CancellationToken ct)
    {
        var vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.VendorId == id, ct);
        if (vendor is null) return NotFound(new { error = "Vendor not found." });

        var vendorName = request.VendorName.Trim();
        if (string.IsNullOrWhiteSpace(vendorName))
            return BadRequest(new { error = "Vendor Name is required." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        vendor.VendorName = vendorName;
        vendor.ContactPerson = (request.ContactPerson ?? vendor.ContactPerson).Trim();
        vendor.MobileNumber = (request.MobileNumber ?? vendor.MobileNumber).Trim();
        vendor.EmailAddress = (request.EmailAddress ?? vendor.EmailAddress).Trim();
        vendor.Address = (request.Address ?? vendor.Address).Trim();
        vendor.GSTNumber = (request.GSTNumber ?? vendor.GSTNumber).Trim().ToUpperInvariant();
        vendor.PANNumber = (request.PANNumber ?? vendor.PANNumber).Trim().ToUpperInvariant();
        vendor.BankAccountDetails = (request.BankAccountDetails ?? vendor.BankAccountDetails).Trim();
        vendor.IFSCCode = (request.IFSCCode ?? vendor.IFSCCode).Trim().ToUpperInvariant();
        vendor.VendorType = request.VendorType is "Local" or "Line" or "Both" ? request.VendorType : vendor.VendorType;
        vendor.Status = request.Status == "Inactive" ? "Inactive" : "Active";
        vendor.ModifiedDate = DateTime.UtcNow;
        vendor.ModifiedBy = actor;

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Vendor",
            EntityId = id.ToString(),
            Action = "UPDATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Updated vendor {vendor.VendorName}"
        });

        await _db.SaveChangesAsync(ct);
        return Ok(new { vendor = new { id = vendor.VendorId, vendorName = vendor.VendorName } });
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.VendorId == id, ct);
        if (vendor is null) return NotFound(new { error = "Vendor not found." });

        var hasBookings = await _db.Bookings.AnyAsync(b => b.VendorId == id, ct);
        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        if (hasBookings)
        {
            vendor.Status = "Inactive";
            vendor.ModifiedDate = DateTime.UtcNow;
            vendor.ModifiedBy = actor;
            await _db.SaveChangesAsync(ct);
            return Ok(new { message = "Vendor marked Inactive because linked bookings exist." });
        }

        _db.Vendors.Remove(vendor);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Vendor deleted successfully." });
    }
}
