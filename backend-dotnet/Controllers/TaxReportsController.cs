using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;
using PackYatra.Api.Models;
using PackYatra.Api.Services;

namespace PackYatra.Api.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public partial class TaxReportsController : ControllerBase
{
    private readonly PackYatraDbContext _db;

    public TaxReportsController(PackYatraDbContext db) => _db = db;

    private static decimal Round2(decimal val) => Math.Round(val, 2, MidpointRounding.AwayFromZero);

    [GeneratedRegex(@"^\d{4}-\d{2}$")]
    private static partial Regex YearMonthRegex();

    private async Task<List<Booking>> FetchFilteredBookingsAsync(
        string? shiftingType,
        string? vendorId,
        string? gstPercentage,
        string? month,
        string? datePreset,
        string? fromDate,
        string? toDate,
        CancellationToken ct)
    {
        var query = _db.Bookings
            .Include(b => b.Financials)
            .Include(b => b.Vendor)
            .AsQueryable();

        if (shiftingType is "Local" or "Line")
            query = query.Where(b => b.ShiftingType == shiftingType);

        if (int.TryParse(vendorId, out var vId) && vId > 0)
            query = query.Where(b => b.VendorId == vId);

        if (decimal.TryParse(gstPercentage, out var gstPct))
            query = query.Where(b => b.GSTPercentage == gstPct);

        if (!string.IsNullOrWhiteSpace(month) && YearMonthRegex().IsMatch(month))
        {
            var parts = month.Split('-');
            var y = int.Parse(parts[0]);
            var m = int.Parse(parts[1]);
            var start = new DateOnly(y, m, 1);
            var end = new DateOnly(y, m, DateTime.DaysInMonth(y, m));
            query = query.Where(b => b.ShiftingDate >= start && b.ShiftingDate <= end);
        }
        else
        {
            var (start, end) = DateRangeHelper.ResolveDateRange(datePreset ?? "custom", fromDate, toDate);
            if (start.HasValue) query = query.Where(b => b.ShiftingDate >= start.Value);
            if (end.HasValue) query = query.Where(b => b.ShiftingDate <= end.Value);
        }

        return await query
            .OrderBy(b => b.ShiftingDate)
            .ThenBy(b => b.SerialNo)
            .ToListAsync(ct);
    }

    [HttpGet("tds")]
    public async Task<IActionResult> GetTds(
        [FromQuery] string? financialYear,
        [FromQuery] string? shiftingType,
        [FromQuery] int? vendorId,
        CancellationToken ct)
    {
        var fy = string.IsNullOrWhiteSpace(financialYear) ? "all" : financialYear;
        var sType = string.IsNullOrWhiteSpace(shiftingType) ? "all" : shiftingType;

        var rows = await _db.TDSRecords
            .Include(t => t.Booking)!.ThenInclude(b => b!.Financials)
            .Include(t => t.Vendor)
            .Where(t => t.Booking != null)
            .OrderByDescending(t => t.Booking!.ShiftingDate)
            .ToListAsync(ct);

        var filtered = rows.Where(r =>
            (fy == "all" || r.FinancialYear == fy) &&
            (sType == "all" || r.ShiftingType == sType) &&
            (!vendorId.HasValue || vendorId.Value <= 0 || r.VendorId == vendorId.Value)
        ).ToList();

        var items = filtered.Select(r =>
        {
            var fin = r.Booking?.Financials;
            return new
            {
                id = r.TDSRecordId,
                bookingId = r.BookingId,
                bookingNumber = r.Booking?.BookingNumber ?? "",
                customerName = r.Booking?.CustomerName ?? "",
                shiftingDate = r.Booking?.ShiftingDate.ToString("yyyy-MM-dd") ?? "",
                vendorId = r.VendorId,
                vendorName = r.Vendor?.VendorName ?? "",
                panNumber = r.Vendor?.PANNumber ?? "",
                shiftingType = r.ShiftingType,
                localShifting85 = fin?.LocalShifting85 ?? 0m,
                localTds1 = fin?.LocalTDS1 ?? 0m,
                localNetPayable = fin?.LocalNetPayable ?? 0m,
                lineShifting80 = fin?.LineShifting80 ?? 0m,
                lineTds1 = fin?.LineTDS1 ?? 0m,
                lineNetPayable = fin?.LineNetPayable ?? 0m,
                grossVendorShare = r.GrossVendorShare,
                tdsPercentage = r.TDSPercentage,
                tdsAmount = r.TDSAmount,
                netVendorPayable = fin?.NetVendorPayable ?? Round2(r.GrossVendorShare - r.TDSAmount),
                financialYear = r.FinancialYear,
                paymentStatus = r.PaymentStatus,
                depositedDate = r.DepositedDate?.ToString("yyyy-MM-dd") ?? "",
                challanNumber = r.ChallanNumber
            };
        }).ToList();

        var localTdsTotal = Round2(items.Where(i => i.shiftingType == "Local").Sum(i => i.tdsAmount));
        var lineTdsTotal = Round2(items.Where(i => i.shiftingType == "Line").Sum(i => i.tdsAmount));
        var localNetPayableTotal = Round2(items.Where(i => i.shiftingType == "Local").Sum(i => i.localNetPayable));
        var lineNetPayableTotal = Round2(items.Where(i => i.shiftingType == "Line").Sum(i => i.lineNetPayable));
        var depositedTotal = Round2(items.Where(i => i.paymentStatus == "Deposited").Sum(i => i.tdsAmount));

        return Ok(new
        {
            items,
            summary = new
            {
                localTdsTotal,
                lineTdsTotal,
                localNetPayableTotal,
                lineNetPayableTotal,
                totalTds = Round2(localTdsTotal + lineTdsTotal),
                depositedTotal,
                pendingDepositTotal = Math.Max(0m, Round2(localTdsTotal + lineTdsTotal - depositedTotal))
            }
        });
    }

    [HttpPut("tds/{id:int}")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> UpdateTds(int id, [FromBody] UpdateTdsRequest request, CancellationToken ct)
    {
        var existing = await _db.TDSRecords.FirstOrDefaultAsync(t => t.TDSRecordId == id, ct);
        if (existing is null) return NotFound(new { error = "TDS record not found." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        existing.PaymentStatus = string.IsNullOrWhiteSpace(request.PaymentStatus) ? existing.PaymentStatus : request.PaymentStatus.Trim();
        existing.DepositedDate = DateRangeHelper.TryParseDate(request.DepositedDate);
        existing.ChallanNumber = (request.ChallanNumber ?? existing.ChallanNumber).Trim();
        existing.ModifiedDate = DateTime.UtcNow;
        existing.ModifiedBy = actor;

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "TDSRecord",
            EntityId = id.ToString(),
            Action = "UPDATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Updated TDS record #{id} status to {existing.PaymentStatus}"
        });

        await _db.SaveChangesAsync(ct);
        return Ok(new { tdsRecord = new { id = existing.TDSRecordId, paymentStatus = existing.PaymentStatus } });
    }

    [HttpGet("gst/remittances")]
    public async Task<IActionResult> GetGstRemittances(CancellationToken ct)
    {
        var rows = await _db.GSTRemittances.OrderByDescending(g => g.DepositedDate).ToListAsync(ct);
        return Ok(new
        {
            items = rows.Select(r => new
            {
                id = r.GSTRemittanceId,
                periodMonth = r.PeriodMonth,
                gstPercentage = r.GSTPercentage,
                amountDeposited = r.AmountDeposited,
                depositedDate = r.DepositedDate.ToString("yyyy-MM-dd"),
                challanReference = r.ChallanReference,
                remarks = r.Remarks,
                createdDate = r.CreatedDate,
                createdBy = r.CreatedBy
            })
        });
    }

    [HttpPost("gst/remittances")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> CreateGstRemittance([FromBody] CreateGstRemittanceRequest request, CancellationToken ct)
    {
        var periodMonth = request.PeriodMonth.Trim();
        if (!YearMonthRegex().IsMatch(periodMonth))
            return BadRequest(new { error = "Period Month must be in YYYY-MM format." });
        if (request.GstPercentage < 0)
            return BadRequest(new { error = "Valid GST percentage is required." });
        if (request.AmountDeposited <= 0)
            return BadRequest(new { error = "Amount Deposited must be greater than zero." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        var created = new GSTRemittance
        {
            PeriodMonth = periodMonth,
            GSTPercentage = Round2(request.GstPercentage),
            AmountDeposited = Round2(request.AmountDeposited),
            DepositedDate = request.DepositedDate,
            ChallanReference = (request.ChallanReference ?? "").Trim(),
            Remarks = (request.Remarks ?? "").Trim(),
            CreatedBy = actor
        };

        _db.GSTRemittances.Add(created);
        await _db.SaveChangesAsync(ct);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "GSTRemittance",
            EntityId = created.GSTRemittanceId.ToString(),
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Recorded GST remittance of ₹{created.AmountDeposited} for {periodMonth} ({created.GSTPercentage}%)"
        });
        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new { remittance = new { id = created.GSTRemittanceId, periodMonth = created.PeriodMonth } });
    }

    [HttpGet("reports/daily-revenue")]
    public async Task<IActionResult> DailyRevenue(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var items = rows.GroupBy(b => b.ShiftingDate.ToString("yyyy-MM-dd"))
            .Select(g => new
            {
                date = g.Key,
                bookingCount = g.Count(),
                baseAmount = Round2(g.Sum(b => b.TotalAmount)),
                gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                totalWithGst = Round2(g.Sum(b => b.TotalWithGST)),
                vendorShare = Round2(g.Sum(b => b.Financials?.GrossVendorShare ?? 0m)),
                tdsAmount = Round2(g.Sum(b => b.Financials?.TDSAmount ?? 0m)),
                packyatraRevenue = Round2(g.Sum(b => b.Financials?.PackyatraRevenue ?? 0m))
            })
            .OrderByDescending(x => x.date);

        return Ok(new { items });
    }

    [HttpGet("reports/monthly-revenue")]
    public async Task<IActionResult> MonthlyRevenue(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var items = rows.GroupBy(b => b.ShiftingDate.ToString("yyyy-MM"))
            .Select(g => new
            {
                month = g.Key,
                bookingCount = g.Count(),
                localCount = g.Count(b => b.ShiftingType == "Local"),
                lineCount = g.Count(b => b.ShiftingType == "Line"),
                baseAmount = Round2(g.Sum(b => b.TotalAmount)),
                gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                totalWithGst = Round2(g.Sum(b => b.TotalWithGST)),
                vendorShare = Round2(g.Sum(b => b.Financials?.GrossVendorShare ?? 0m)),
                tdsAmount = Round2(g.Sum(b => b.Financials?.TDSAmount ?? 0m)),
                packyatraRevenue = Round2(g.Sum(b => b.Financials?.PackyatraRevenue ?? 0m))
            })
            .OrderByDescending(x => x.month);

        return Ok(new { items });
    }

    [HttpGet("reports/customer-wise")]
    public async Task<IActionResult> CustomerWise(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var items = rows.GroupBy(b => b.CustomerName.Trim().ToLowerInvariant())
            .Select(g => new
            {
                customerName = g.First().CustomerName,
                bookingCount = g.Count(),
                lastShiftingDate = g.Max(b => b.ShiftingDate).ToString("yyyy-MM-dd"),
                baseAmount = Round2(g.Sum(b => b.TotalAmount)),
                gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                totalWithGst = Round2(g.Sum(b => b.TotalWithGST)),
                packyatraRevenue = Round2(g.Sum(b => b.Financials?.PackyatraRevenue ?? 0m))
            })
            .OrderByDescending(x => x.baseAmount);

        return Ok(new { items });
    }

    [HttpGet("reports/gst")]
    public async Task<IActionResult> GstReport(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);

        var byRate = rows.GroupBy(b => b.GSTPercentage)
            .Select(g => new
            {
                gstPercentage = g.Key,
                bookingCount = g.Count(),
                totalBaseAmount = Round2(g.Sum(b => b.TotalAmount)),
                gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                totalWithGst = Round2(g.Sum(b => b.TotalWithGST))
            })
            .OrderBy(x => x.gstPercentage)
            .ToList();

        var byMonth = rows.GroupBy(b => (Month: b.ShiftingDate.ToString("yyyy-MM"), Pct: b.GSTPercentage))
            .Select(g => new
            {
                month = g.Key.Month,
                gstPercentage = g.Key.Pct,
                bookingCount = g.Count(),
                totalBaseAmount = Round2(g.Sum(b => b.TotalAmount)),
                gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                totalWithGst = Round2(g.Sum(b => b.TotalWithGST))
            })
            .OrderByDescending(x => x.month)
            .ToList();

        var remittances = await _db.GSTRemittances.OrderByDescending(g => g.DepositedDate).ToListAsync(ct);
        var totalGstCollected = Round2(byRate.Sum(r => r.gstAmount));
        var totalGstDeposited = Round2(remittances.Sum(r => r.AmountDeposited));

        return Ok(new
        {
            byRate,
            byMonth,
            remittances = remittances.Select(r => new
            {
                id = r.GSTRemittanceId,
                periodMonth = r.PeriodMonth,
                gstPercentage = r.GSTPercentage,
                amountDeposited = r.AmountDeposited,
                depositedDate = r.DepositedDate.ToString("yyyy-MM-dd"),
                challanReference = r.ChallanReference,
                remarks = r.Remarks
            }),
            totals = new
            {
                totalGstCollected,
                totalGstDeposited,
                netGstLiabilityRemaining = Math.Max(0m, Round2(totalGstCollected - totalGstDeposited))
            }
        });
    }

    [HttpGet("reports/vendor")]
    public async Task<IActionResult> VendorReport(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var vpRows = await _db.VendorPayments.ToListAsync(ct);
        var paidByBooking = vpRows.GroupBy(p => p.BookingId).ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.AmountPaid)));

        var items = rows.GroupBy(b => b.VendorId)
            .Select(g =>
            {
                var netVendorPayable = Round2(g.Sum(b => b.Financials?.NetVendorPayable ?? 0m));
                var amountPaid = Round2(g.Sum(b => paidByBooking.GetValueOrDefault(b.BookingId, 0m)));
                return new
                {
                    vendorId = g.Key,
                    vendorName = g.First().Vendor?.VendorName ?? "",
                    bookingCount = g.Count(),
                    baseAmount = Round2(g.Sum(b => b.TotalAmount)),
                    localNetPayable = Round2(g.Sum(b => b.Financials?.LocalNetPayable ?? 0m)),
                    lineNetPayable = Round2(g.Sum(b => b.Financials?.LineNetPayable ?? 0m)),
                    grossVendorShare = Round2(g.Sum(b => b.Financials?.GrossVendorShare ?? 0m)),
                    tdsAmount = Round2(g.Sum(b => b.Financials?.TDSAmount ?? 0m)),
                    netVendorPayable,
                    amountPaid,
                    outstanding = Math.Max(0m, Round2(netVendorPayable - amountPaid))
                };
            })
            .OrderByDescending(x => x.grossVendorShare);

        return Ok(new { items });
    }

    [HttpGet("reports/tds")]
    public async Task<IActionResult> TdsReport(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var tdsMap = await _db.TDSRecords.ToDictionaryAsync(t => t.BookingId, t => t, ct);

        var items = rows.Select(b =>
        {
            tdsMap.TryGetValue(b.BookingId, out var tds);
            return new
            {
                bookingId = b.BookingId,
                bookingNumber = b.BookingNumber,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                customerName = b.CustomerName,
                vendorName = b.Vendor?.VendorName ?? "",
                shiftingType = b.ShiftingType,
                localShifting85 = b.Financials?.LocalShifting85 ?? 0m,
                localTds1 = b.Financials?.LocalTDS1 ?? 0m,
                localNetPayable = b.Financials?.LocalNetPayable ?? 0m,
                lineShifting80 = b.Financials?.LineShifting80 ?? 0m,
                lineTds1 = b.Financials?.LineTDS1 ?? 0m,
                lineNetPayable = b.Financials?.LineNetPayable ?? 0m,
                grossVendorShare = b.Financials?.GrossVendorShare ?? 0m,
                tdsPercentage = tds?.TDSPercentage ?? 1m,
                tdsAmount = b.Financials?.TDSAmount ?? 0m,
                netVendorPayable = b.Financials?.NetVendorPayable ?? 0m,
                financialYear = tds?.FinancialYear ?? "",
                paymentStatus = tds?.PaymentStatus ?? "Accrued"
            };
        });

        return Ok(new { items });
    }

    [HttpGet("reports/packyatra-revenue")]
    public async Task<IActionResult> PackyatraRevenue(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var items = rows.Select(b =>
        {
            var insuranceAmount = b.InsuranceAmount.HasValue && b.InsuranceAmount.Value > 0m ? b.InsuranceAmount.Value : 0m;
            var tdsAmount = b.Financials?.TDSAmount ?? 0m;
            var basePackyatraRevenue = b.Financials?.PackyatraRevenue ?? 0m;
            return new
            {
                bookingId = b.BookingId,
                serialNo = b.SerialNo,
                bookingNumber = b.BookingNumber,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                customerName = b.CustomerName,
                vendorName = b.Vendor?.VendorName ?? "",
                shiftingType = b.ShiftingType,
                totalAmount = b.TotalAmount,
                packyatraRevenue15 = b.Financials?.PackyatraRevenue15 ?? 0m,
                packyatraRevenue20 = b.Financials?.PackyatraRevenue20 ?? 0m,
                insuranceAmount,
                tdsAmount,
                packyatraRevenue = Round2(basePackyatraRevenue + insuranceAmount + tdsAmount)
            };
        });

        return Ok(new { items });
    }

    [HttpGet("reports/token-collection")]
    public async Task<IActionResult> TokenCollection(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var tpRows = await _db.TokenPayments.ToListAsync(ct);
        var paidMap = tpRows.GroupBy(t => t.BookingId).ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.ActualAmountReceived)));

        var items = rows.Select(b =>
        {
            var received = paidMap.GetValueOrDefault(b.BookingId, 0m);
            return new
            {
                bookingId = b.BookingId,
                bookingNumber = b.BookingNumber,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                customerName = b.CustomerName,
                totalAmount = b.TotalAmount,
                actualAmountReceived = received,
                paymentStatus = received > 0m ? "Paid" : "Pending"
            };
        });

        return Ok(new { items });
    }

    [HttpGet("reports/vendor-payments")]
    public async Task<IActionResult> VendorPaymentsReport(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var vpRows = await _db.VendorPayments.ToListAsync(ct);
        var paidMap = vpRows.GroupBy(v => v.BookingId).ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.AmountPaid)));

        var items = rows.Select(b =>
        {
            var netPayable = b.Financials?.NetVendorPayable ?? 0m;
            var amountPaid = paidMap.GetValueOrDefault(b.BookingId, 0m);
            var outstanding = Math.Max(0m, Round2(netPayable - amountPaid));
            var status = amountPaid <= 0m ? "Pending" : amountPaid >= netPayable ? "Paid" : "Partially Paid";

            return new
            {
                bookingId = b.BookingId,
                bookingNumber = b.BookingNumber,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                customerName = b.CustomerName,
                vendorName = b.Vendor?.VendorName ?? "",
                shiftingType = b.ShiftingType,
                localShifting85 = b.Financials?.LocalShifting85 ?? 0m,
                localTds1 = b.Financials?.LocalTDS1 ?? 0m,
                localNetPayable = b.Financials?.LocalNetPayable ?? 0m,
                lineShifting80 = b.Financials?.LineShifting80 ?? 0m,
                lineTds1 = b.Financials?.LineTDS1 ?? 0m,
                lineNetPayable = b.Financials?.LineNetPayable ?? 0m,
                grossVendorShare = b.Financials?.GrossVendorShare ?? 0m,
                tdsAmount = b.Financials?.TDSAmount ?? 0m,
                netPayable,
                amountPaid,
                outstanding,
                paymentStatus = status
            };
        });

        return Ok(new { items });
    }

    [HttpGet("reports/shifting-type")]
    public async Task<IActionResult> ShiftingTypeReport(
        [FromQuery] string? shiftingType, [FromQuery] string? vendorId, [FromQuery] string? gstPercentage,
        [FromQuery] string? month, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await FetchFilteredBookingsAsync(shiftingType, vendorId, gstPercentage, month, datePreset, fromDate, toDate, ct);
        var items = rows.Select(b => new
        {
            bookingId = b.BookingId,
            serialNo = b.SerialNo,
            bookingNumber = b.BookingNumber,
            shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
            customerName = b.CustomerName,
            shiftingFrom = b.ShiftingFrom,
            shiftingTo = b.ShiftingTo,
            shiftingType = b.ShiftingType,
            vendorName = b.Vendor?.VendorName ?? "",
            totalAmount = b.TotalAmount,
            gstPercentage = b.GSTPercentage,
            gstAmount = b.GSTAmount,
            totalWithGst = b.TotalWithGST,
            localShifting85 = b.Financials?.LocalShifting85 ?? 0m,
            localTds1 = b.Financials?.LocalTDS1 ?? 0m,
            localNetPayable = b.Financials?.LocalNetPayable ?? 0m,
            lineShifting80 = b.Financials?.LineShifting80 ?? 0m,
            lineTds1 = b.Financials?.LineTDS1 ?? 0m,
            lineNetPayable = b.Financials?.LineNetPayable ?? 0m,
            grossVendorShare = b.Financials?.GrossVendorShare ?? 0m,
            tdsAmount = b.Financials?.TDSAmount ?? 0m,
            netVendorPayable = b.Financials?.NetVendorPayable ?? 0m,
            packyatraRevenue = b.Financials?.PackyatraRevenue ?? 0m
        });

        return Ok(new { items });
    }
}
