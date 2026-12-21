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
[Route("api")]
public class PaymentsController : ControllerBase
{
    private readonly PackYatraDbContext _db;

    public PaymentsController(PackYatraDbContext db) => _db = db;

    private static decimal Round2(decimal val) => Math.Round(val, 2, MidpointRounding.AwayFromZero);

    [HttpGet("token-payments")]
    public async Task<IActionResult> GetTokenPayments(CancellationToken ct)
    {
        var activeBookings = await _db.Bookings
            .OrderByDescending(b => b.ShiftingDate)
            .ToListAsync(ct);

        var allPayments = await _db.TokenPayments
            .Include(t => t.Booking)
            .Where(t => t.Booking != null)
            .OrderByDescending(t => t.PaymentDate)
            .ThenByDescending(t => t.TokenPaymentId)
            .ToListAsync(ct);

        var allRefunds = await _db.TokenRefunds
            .Include(r => r.Booking)
            .Where(r => r.Booking != null)
            .OrderByDescending(r => r.RefundDate)
            .ThenByDescending(r => r.TokenRefundId)
            .ToListAsync(ct);

        var paidByBooking = allPayments
            .GroupBy(p => p.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.ActualAmountReceived)));

        var refundByBooking = allRefunds
            .GroupBy(r => r.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.RefundAmount)));

        var bookingSummaries = activeBookings.Select(b =>
        {
            var received = paidByBooking.GetValueOrDefault(b.BookingId, 0m);
            var refunded = refundByBooking.GetValueOrDefault(b.BookingId, 0m);
            var status = received <= 0m && refunded <= 0m
                ? "Pending"
                : refunded > 0m && refunded >= received
                    ? "Refunded"
                    : refunded > 0m
                        ? "Partially Refunded"
                        : "Paid";

            return new
            {
                bookingId = b.BookingId,
                serialNo = b.SerialNo,
                bookingNumber = b.BookingNumber,
                customerName = b.CustomerName,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                totalAmount = b.TotalAmount,
                actualTokenReceived = received,
                refundAmount = refunded,
                paymentStatus = status
            };
        });

        var ledger = allPayments.Select(p => new
        {
            id = p.TokenPaymentId,
            bookingId = p.BookingId,
            actualAmountReceived = p.ActualAmountReceived,
            paymentDate = p.PaymentDate.ToString("yyyy-MM-dd"),
            paymentMode = p.PaymentMode,
            transactionReference = p.TransactionReference,
            remarks = p.Remarks,
            bookingNumber = p.Booking?.BookingNumber ?? "",
            customerName = p.Booking?.CustomerName ?? "",
            shiftingDate = p.Booking?.ShiftingDate.ToString("yyyy-MM-dd") ?? ""
        });

        var refundLedger = allRefunds.Select(r => new
        {
            id = r.TokenRefundId,
            bookingId = r.BookingId,
            refundAmount = r.RefundAmount,
            refundDate = r.RefundDate.ToString("yyyy-MM-dd"),
            paymentMode = r.PaymentMode,
            transactionReference = r.TransactionReference,
            remarks = r.Remarks,
            bookingNumber = r.Booking?.BookingNumber ?? "",
            customerName = r.Booking?.CustomerName ?? "",
            shiftingDate = r.Booking?.ShiftingDate.ToString("yyyy-MM-dd") ?? ""
        });

        return Ok(new { bookingSummaries, ledger, refundLedger });
    }

    [HttpPost("token-payments")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> CreateTokenPayment([FromBody] CreateTokenPaymentRequest request, CancellationToken ct)
    {
        if (request.BookingId <= 0)
            return BadRequest(new { error = "Valid Booking must be selected." });
        if (request.ActualAmountReceived <= 0)
            return BadRequest(new { error = "Actual Amount Received must be greater than zero." });
        if (string.IsNullOrWhiteSpace(request.PaymentMode))
            return BadRequest(new { error = "Payment Mode is required." });

        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.BookingId == request.BookingId, ct);
        if (booking is null) return NotFound(new { error = "Booking not found." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        var payment = new TokenPayment
        {
            BookingId = request.BookingId,
            ActualAmountReceived = Round2(request.ActualAmountReceived),
            PaymentDate = request.PaymentDate,
            PaymentMode = request.PaymentMode.Trim(),
            TransactionReference = (request.TransactionReference ?? "").Trim(),
            Remarks = (request.Remarks ?? "").Trim(),
            CreatedBy = actor,
            ModifiedBy = actor
        };

        _db.TokenPayments.Add(payment);
        await _db.SaveChangesAsync(ct);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "TokenPayment",
            EntityId = payment.TokenPaymentId.ToString(),
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Recorded token receipt ₹{payment.ActualAmountReceived} for {booking.BookingNumber}"
        });
        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new { payment = new { id = payment.TokenPaymentId, actualAmountReceived = payment.ActualAmountReceived } });
    }

    [HttpPut("token-payments/{id:int}")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> UpdateTokenPayment(int id, [FromBody] UpdateTokenPaymentRequest request, CancellationToken ct)
    {
        var existing = await _db.TokenPayments.FirstOrDefaultAsync(t => t.TokenPaymentId == id, ct);
        if (existing is null) return NotFound(new { error = "Token payment record not found." });

        var amount = request.ActualAmountReceived ?? existing.ActualAmountReceived;
        if (amount <= 0) return BadRequest(new { error = "Actual Amount Received must be greater than zero." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        existing.ActualAmountReceived = Round2(amount);
        existing.PaymentDate = request.PaymentDate ?? existing.PaymentDate;
        existing.PaymentMode = string.IsNullOrWhiteSpace(request.PaymentMode) ? existing.PaymentMode : request.PaymentMode.Trim();
        existing.TransactionReference = (request.TransactionReference ?? existing.TransactionReference).Trim();
        existing.Remarks = (request.Remarks ?? existing.Remarks).Trim();
        existing.ModifiedDate = DateTime.UtcNow;
        existing.ModifiedBy = actor;

        await _db.SaveChangesAsync(ct);
        return Ok(new { payment = new { id = existing.TokenPaymentId, actualAmountReceived = existing.ActualAmountReceived } });
    }

    [HttpPost("token-refunds")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> CreateTokenRefund([FromBody] CreateTokenRefundRequest request, CancellationToken ct)
    {
        if (request.BookingId <= 0)
            return BadRequest(new { error = "Valid Booking must be selected." });
        if (request.RefundAmount <= 0)
            return BadRequest(new { error = "Refund Amount must be greater than zero." });
        if (string.IsNullOrWhiteSpace(request.PaymentMode))
            return BadRequest(new { error = "Payment Mode is required." });

        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.BookingId == request.BookingId, ct);
        if (booking is null) return NotFound(new { error = "Booking not found." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        var refund = new TokenRefund
        {
            BookingId = request.BookingId,
            RefundAmount = Round2(request.RefundAmount),
            RefundDate = request.RefundDate,
            PaymentMode = request.PaymentMode.Trim(),
            TransactionReference = (request.TransactionReference ?? "").Trim(),
            Remarks = (request.Remarks ?? "").Trim(),
            CreatedBy = actor,
            ModifiedBy = actor
        };

        _db.TokenRefunds.Add(refund);
        await _db.SaveChangesAsync(ct);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "TokenRefund",
            EntityId = refund.TokenRefundId.ToString(),
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Recorded refund ₹{refund.RefundAmount} for {booking.BookingNumber}"
        });
        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new
        {
            refund = new
            {
                id = refund.TokenRefundId,
                bookingId = refund.BookingId,
                refundAmount = refund.RefundAmount,
                refundDate = refund.RefundDate.ToString("yyyy-MM-dd"),
                paymentMode = refund.PaymentMode,
                transactionReference = refund.TransactionReference,
                remarks = refund.Remarks
            }
        });
    }

    [HttpGet("vendor-payments")]
    public async Task<IActionResult> GetVendorPayments(CancellationToken ct)
    {
        var activeBookings = await _db.Bookings
            .Include(b => b.Financials)
            .Include(b => b.Vendor)
            .OrderByDescending(b => b.ShiftingDate)
            .ToListAsync(ct);

        var allPayments = await _db.VendorPayments
            .Include(v => v.Booking)
            .Include(v => v.Vendor)
            .Where(v => v.Booking != null)
            .OrderByDescending(v => v.PaymentDate)
            .ThenByDescending(v => v.VendorPaymentId)
            .ToListAsync(ct);

        var paidByBooking = allPayments
            .GroupBy(p => p.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.AmountPaid)));

        var payableSummaries = activeBookings.Select(b =>
        {
            var netPayable = b.Financials?.NetVendorPayable ?? 0m;
            var totalPaid = paidByBooking.GetValueOrDefault(b.BookingId, 0m);
            var outstanding = Math.Max(0m, Round2(netPayable - totalPaid));
            var status = totalPaid <= 0m ? "Pending" : totalPaid >= netPayable ? "Paid" : "Partially Paid";

            return new
            {
                bookingId = b.BookingId,
                bookingNumber = b.BookingNumber,
                customerName = b.CustomerName,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                shiftingType = b.ShiftingType,
                vendorId = b.VendorId,
                vendorName = b.Vendor?.VendorName ?? "",
                totalAmount = b.TotalAmount,
                localShifting85 = b.Financials?.LocalShifting85 ?? 0m,
                localTds1 = b.Financials?.LocalTDS1 ?? 0m,
                localNetPayable = b.Financials?.LocalNetPayable ?? 0m,
                lineShifting80 = b.Financials?.LineShifting80 ?? 0m,
                lineTds1 = b.Financials?.LineTDS1 ?? 0m,
                lineNetPayable = b.Financials?.LineNetPayable ?? 0m,
                grossVendorShare = b.Financials?.GrossVendorShare ?? 0m,
                tdsAmount = b.Financials?.TDSAmount ?? 0m,
                netPayable,
                amountPaid = totalPaid,
                outstanding,
                paymentStatus = status
            };
        });

        var ledger = allPayments.Select(p => new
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
            customerName = p.Booking?.CustomerName ?? "",
            vendorName = p.Vendor?.VendorName ?? "",
            shiftingType = p.Booking?.ShiftingType ?? "Local",
            shiftingDate = p.Booking?.ShiftingDate.ToString("yyyy-MM-dd") ?? ""
        });

        return Ok(new { payableSummaries, ledger });
    }

    [HttpPost("vendor-payments")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> CreateVendorPayment([FromBody] CreateVendorPaymentRequest request, CancellationToken ct)
    {
        if (request.BookingId <= 0)
            return BadRequest(new { error = "Valid Booking reference is required." });
        if (request.AmountPaid <= 0)
            return BadRequest(new { error = "Amount Paid must be greater than zero." });
        if (string.IsNullOrWhiteSpace(request.PaymentMode))
            return BadRequest(new { error = "Payment Mode is required." });

        var booking = await _db.Bookings
            .Include(b => b.Financials)
            .Include(b => b.Vendor)
            .FirstOrDefaultAsync(b => b.BookingId == request.BookingId, ct);

        if (booking is null || booking.Financials is null)
            return NotFound(new { error = "Booking or financial breakdown not found." });

        var netPayable = booking.Financials.NetVendorPayable;
        var alreadyPaid = await _db.VendorPayments
            .Where(v => v.BookingId == request.BookingId)
            .SumAsync(v => (decimal?)v.AmountPaid, ct) ?? 0m;
        var remaining = Math.Max(0m, Round2(netPayable - alreadyPaid));
        var roundedAmount = Round2(request.AmountPaid);
        var remarks = (request.Remarks ?? "").Trim();

        if (roundedAmount > remaining && !request.IsAuthorizedAdjustment)
        {
            return BadRequest(new
            {
                error = $"Payment of ₹{roundedAmount:F2} exceeds remaining Net Vendor Payable of ₹{remaining:F2}. Enable Authorized Adjustment with remarks if intentional."
            });
        }
        if (request.IsAuthorizedAdjustment && string.IsNullOrWhiteSpace(remarks))
        {
            return BadRequest(new { error = "Remarks are mandatory when recording an Authorized Adjustment." });
        }

        var newTotalPaid = Round2(alreadyPaid + roundedAmount);
        var paymentStatus = newTotalPaid >= netPayable ? "Paid" : "Partially Paid";
        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        var payment = new VendorPayment
        {
            BookingId = request.BookingId,
            VendorId = booking.VendorId,
            GrossVendorShare = booking.Financials.GrossVendorShare,
            TDSAmount = booking.Financials.TDSAmount,
            NetPayable = booking.Financials.NetVendorPayable,
            AmountPaid = roundedAmount,
            IsAuthorizedAdjustment = request.IsAuthorizedAdjustment,
            PaymentDate = request.PaymentDate,
            PaymentMode = request.PaymentMode.Trim(),
            TransactionReference = (request.TransactionReference ?? "").Trim(),
            PaymentStatus = paymentStatus,
            Remarks = remarks,
            CreatedBy = actor,
            ModifiedBy = actor
        };

        _db.VendorPayments.Add(payment);
        await _db.SaveChangesAsync(ct);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "VendorPayment",
            EntityId = payment.VendorPaymentId.ToString(),
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Paid ₹{roundedAmount} to {booking.Vendor?.VendorName ?? ""} for {booking.BookingNumber} ({paymentStatus})"
        });
        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new { payment = new { id = payment.VendorPaymentId, amountPaid = payment.AmountPaid, paymentStatus } });
    }

    [HttpPut("vendor-payments/{id:int}")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> UpdateVendorPayment(int id, [FromBody] UpdateVendorPaymentRequest request, CancellationToken ct)
    {
        var existing = await _db.VendorPayments.FirstOrDefaultAsync(v => v.VendorPaymentId == id, ct);
        if (existing is null) return NotFound(new { error = "Vendor payment record not found." });

        var roundedAmount = Round2(request.AmountPaid ?? existing.AmountPaid);
        if (roundedAmount <= 0) return BadRequest(new { error = "Amount Paid must be greater than zero." });

        var isAdj = request.IsAuthorizedAdjustment ?? existing.IsAuthorizedAdjustment;
        var otherPaid = await _db.VendorPayments
            .Where(v => v.BookingId == existing.BookingId && v.VendorPaymentId != id)
            .SumAsync(v => (decimal?)v.AmountPaid, ct) ?? 0m;
        var remaining = Math.Max(0m, Round2(existing.NetPayable - otherPaid));

        if (roundedAmount > remaining && !isAdj)
        {
            return BadRequest(new
            {
                error = $"Updated amount ₹{roundedAmount:F2} exceeds remaining Net Payable ₹{remaining:F2}."
            });
        }

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var newTotalPaid = Round2(otherPaid + roundedAmount);
        existing.AmountPaid = roundedAmount;
        existing.IsAuthorizedAdjustment = isAdj;
        existing.PaymentDate = request.PaymentDate ?? existing.PaymentDate;
        existing.PaymentMode = string.IsNullOrWhiteSpace(request.PaymentMode) ? existing.PaymentMode : request.PaymentMode.Trim();
        existing.TransactionReference = (request.TransactionReference ?? existing.TransactionReference).Trim();
        existing.Remarks = (request.Remarks ?? existing.Remarks).Trim();
        existing.PaymentStatus = newTotalPaid >= existing.NetPayable ? "Paid" : "Partially Paid";
        existing.ModifiedDate = DateTime.UtcNow;
        existing.ModifiedBy = actor;

        await _db.SaveChangesAsync(ct);
        return Ok(new { payment = new { id = existing.VendorPaymentId, amountPaid = existing.AmountPaid, paymentStatus = existing.PaymentStatus } });
    }
}
