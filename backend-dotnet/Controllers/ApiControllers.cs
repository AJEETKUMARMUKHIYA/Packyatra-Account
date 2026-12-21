using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;
using PackYatra.Api.Models;
using PackYatra.Api.Repositories;
using PackYatra.Api.Services;

namespace PackYatra.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class CalculationsController : ControllerBase
{
    private readonly ICalculationService _calc;
    private readonly PackYatraDbContext _db;

    public CalculationsController(ICalculationService calc, PackYatraDbContext db)
    {
        _calc = calc;
        _db = db;
    }

    [HttpPost("preview")]
    public async Task<ActionResult<CalculationResultDto>> Preview([FromBody] CalculationPreviewRequest request, CancellationToken ct)
    {
        try
        {
            var settings = await _calc.LoadSettingsAsync(_db, ct);
            return Ok(_calc.Calculate(request, settings));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpGet("settings")]
    public async Task<IActionResult> GetSettings(CancellationToken ct)
    {
        var rows = await _db.ApplicationSettings.OrderBy(s => s.SettingId).ToListAsync(ct);
        var structured = await _calc.LoadSettingsAsync(_db, ct);
        return Ok(new
        {
            settings = rows.Select(r => new
            {
                id = r.SettingId,
                settingKey = r.SettingKey,
                settingValue = r.SettingValue,
                description = r.Description
            }),
            structured = new
            {
                localVendorSharePct = structured.LocalVendorSharePct,
                localTdsPct = structured.LocalTdsPct,
                localPackyatraPct = structured.LocalPackyatraPct,
                lineVendorSharePct = structured.LineVendorSharePct,
                lineTdsPct = structured.LineTdsPct,
                linePackyatraPct = structured.LinePackyatraPct,
                allowedGstRates = structured.AllowedGstRates
            }
        });
    }

    [HttpPut("settings")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateSettings([FromBody] UpdateSettingsRequest request, CancellationToken ct)
    {
        var updates = new Dictionary<string, string>
        {
            ["COMPANY_NAME"] = string.IsNullOrWhiteSpace(request.CompanyName)
                ? "Packyatra Relocation Private Limited"
                : request.CompanyName.Trim(),
            ["LOCAL_VENDOR_SHARE_PCT"] = request.LocalVendorSharePct.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["LOCAL_TDS_PCT"] = request.LocalTdsPct.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["LOCAL_PACKYATRA_PCT"] = request.LocalPackyatraPct.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["LINE_VENDOR_SHARE_PCT"] = request.LineVendorSharePct.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["LINE_TDS_PCT"] = request.LineTdsPct.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["LINE_PACKYATRA_PCT"] = request.LinePackyatraPct.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["GST_RATES"] = string.IsNullOrWhiteSpace(request.GstRates) ? "0,5,10,18" : request.GstRates.Trim()
        };

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        foreach (var (key, value) in updates)
        {
            var row = await _db.ApplicationSettings.FirstOrDefaultAsync(s => s.SettingKey == key, ct);
            if (row is not null)
            {
                row.SettingValue = value;
                row.ModifiedDate = DateTime.UtcNow;
                row.ModifiedBy = actor;
            }
            else
            {
                _db.ApplicationSettings.Add(new ApplicationSetting
                {
                    SettingKey = key,
                    SettingValue = value,
                    CreatedBy = actor,
                    ModifiedBy = actor
                });
            }
        }

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "ApplicationSettings",
            EntityId = "GLOBAL",
            Action = "UPDATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = "Updated configurable calculation percentages and GST rates"
        });

        await _db.SaveChangesAsync(ct);
        return await GetSettings(ct);
    }
}

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class BookingsController : ControllerBase
{
    private readonly IBookingRepository _repo;
    private readonly PackYatraDbContext _db;
    private readonly ICalculationService _calc;

    public BookingsController(IBookingRepository repo, PackYatraDbContext db, ICalculationService calc)
    {
        _repo = repo;
        _db = db;
        _calc = calc;
    }

    private static decimal Round2(decimal val) => Math.Round(val, 2, MidpointRounding.AwayFromZero);

    private IQueryable<Booking> ApplyBookingFilters(
        string? search, string? shiftingType, string? gstPercentage,
        string? vendorId, string? datePreset, string? fromDate, string? toDate)
    {
        var query = _db.Bookings
            .Include(b => b.Financials)
            .Include(b => b.Vendor)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(b =>
                b.CustomerName.ToLower().Contains(term) ||
                b.BookingNumber.ToLower().Contains(term) ||
                b.ShiftingFrom.ToLower().Contains(term) ||
                b.ShiftingTo.ToLower().Contains(term) ||
                (b.Vendor != null && b.Vendor.VendorName.ToLower().Contains(term)) ||
                b.Remarks.ToLower().Contains(term));
        }

        if (shiftingType is "Local" or "Line")
            query = query.Where(b => b.ShiftingType == shiftingType);

        if (decimal.TryParse(gstPercentage, out var gstPct))
            query = query.Where(b => b.GSTPercentage == gstPct);

        if (int.TryParse(vendorId, out var vId) && vId > 0)
            query = query.Where(b => b.VendorId == vId);

        var (start, end) = DateRangeHelper.ResolveDateRange(datePreset ?? "all", fromDate, toDate);
        if (start.HasValue) query = query.Where(b => b.ShiftingDate >= start.Value);
        if (end.HasValue) query = query.Where(b => b.ShiftingDate <= end.Value);

        return query;
    }

    [HttpGet("summary")]
    public async Task<IActionResult> Summary(
        [FromQuery] string? search, [FromQuery] string? shiftingType, [FromQuery] string? gstPercentage,
        [FromQuery] string? vendorId, [FromQuery] string? datePreset, [FromQuery] string? fromDate, [FromQuery] string? toDate,
        CancellationToken ct)
    {
        var rows = await ApplyBookingFilters(search, shiftingType, gstPercentage, vendorId, datePreset, fromDate, toDate)
            .OrderBy(b => b.ShiftingDate)
            .ThenBy(b => b.SerialNo)
            .ToListAsync(ct);

        var tokenMap = (await _db.TokenPayments.ToListAsync(ct))
            .GroupBy(t => t.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.ActualAmountReceived)));

        var refundMap = (await _db.TokenRefunds.ToListAsync(ct))
            .GroupBy(r => r.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.RefundAmount)));

        var vendorPaidMap = (await _db.VendorPayments.ToListAsync(ct))
            .GroupBy(v => v.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.AmountPaid)));

        var (rangeStart, rangeEnd) = DateRangeHelper.ResolveDateRange(datePreset ?? "all", fromDate, toDate);
        var expenseQuery = _db.OtherExpenses.AsQueryable();
        if (rangeStart.HasValue) expenseQuery = expenseQuery.Where(e => e.ExpenseDate >= rangeStart.Value);
        if (rangeEnd.HasValue) expenseQuery = expenseQuery.Where(e => e.ExpenseDate <= rangeEnd.Value);
        var expenseRows = await expenseQuery.ToListAsync(ct);
        var totalOtherExpenses = Round2(expenseRows.Sum(e => e.Amount));
        var otherExpensesCount = expenseRows.Count;

        var localRows = rows.Where(b => b.ShiftingType == "Local").ToList();
        var lineRows = rows.Where(b => b.ShiftingType == "Line").ToList();

        var totalBaseRevenue = Round2(rows.Sum(b => b.TotalAmount));
        var totalGstAmount = Round2(rows.Sum(b => b.GSTAmount));
        var totalRevenueIncludingGst = Round2(rows.Sum(b => b.TotalWithGST));
        var actualTokenCollected = Round2(rows.Sum(b => tokenMap.GetValueOrDefault(b.BookingId, 0m)));
        var totalRefundAmount = Round2(rows.Sum(b => refundMap.GetValueOrDefault(b.BookingId, 0m)));
        var refundedBookingsCount = rows.Count(b => refundMap.GetValueOrDefault(b.BookingId, 0m) > 0m);
        var totalInsuranceAmount = Round2(rows.Sum(b => b.InsuranceAmount.HasValue && b.InsuranceAmount.Value > 0m ? b.InsuranceAmount.Value : 0m));
        var insuredBookingsCount = rows.Count(b => b.InsuranceAmount.HasValue && b.InsuranceAmount.Value > 0m);

        var totalLocalShiftingAmount = Round2(localRows.Sum(b => b.TotalAmount));
        var totalLineShiftingAmount = Round2(lineRows.Sum(b => b.TotalAmount));
        var totalLocalVendorShare = Round2(localRows.Sum(b => b.Financials?.LocalShifting85 ?? 0m));
        var totalLineVendorShare = Round2(lineRows.Sum(b => b.Financials?.LineShifting80 ?? 0m));
        var totalLocalTds = Round2(localRows.Sum(b => b.Financials?.LocalTDS1 ?? 0m));
        var totalLineTds = Round2(lineRows.Sum(b => b.Financials?.LineTDS1 ?? 0m));
        var totalLocalNetPayable = Round2(localRows.Sum(b => b.Financials?.LocalNetPayable ?? 0m));
        var totalLineNetPayable = Round2(lineRows.Sum(b => b.Financials?.LineNetPayable ?? 0m));
        var totalTds = Round2(rows.Sum(b => b.Financials?.TDSAmount ?? 0m));
        var localPackYatraRevenue = Round2(localRows.Sum(b => b.Financials?.PackyatraRevenue15 ?? 0m));
        var linePackYatraRevenue = Round2(lineRows.Sum(b => b.Financials?.PackyatraRevenue20 ?? 0m));
        var totalPackYatraRevenue = Round2(
            rows.Sum(b => b.Financials?.PackyatraRevenue ?? 0m) +
            totalInsuranceAmount +
            totalTds);

        var monthlySeries = rows.GroupBy(b => b.ShiftingDate.ToString("yyyy-MM"))
            .OrderBy(g => g.Key)
            .Select(g =>
            {
                var monthIns = Round2(g.Sum(b => b.InsuranceAmount.HasValue && b.InsuranceAmount.Value > 0m ? b.InsuranceAmount.Value : 0m));
                var monthTds = Round2(g.Sum(b => b.Financials?.TDSAmount ?? 0m));
                var monthPy = Round2(g.Sum(b => b.Financials?.PackyatraRevenue ?? 0m));
                return new
                {
                    month = g.Key,
                    baseRevenue = Round2(g.Sum(b => b.TotalAmount)),
                    gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                    totalWithGst = Round2(g.Sum(b => b.TotalWithGST)),
                    localRevenue = Round2(g.Where(b => b.ShiftingType == "Local").Sum(b => b.Financials?.PackyatraRevenue15 ?? 0m)),
                    lineRevenue = Round2(g.Where(b => b.ShiftingType == "Line").Sum(b => b.Financials?.PackyatraRevenue20 ?? 0m)),
                    insuranceAmount = monthIns,
                    tdsAmount = monthTds,
                    packyatraTotal = Round2(monthPy + monthIns + monthTds),
                    localCount = g.Count(b => b.ShiftingType == "Local"),
                    lineCount = g.Count(b => b.ShiftingType == "Line"),
                    totalCount = g.Count()
                };
            })
            .ToList();

        var gstSummary = rows.GroupBy(b => b.GSTPercentage)
            .OrderBy(g => g.Key)
            .Select(g => new
            {
                rate = $"{g.Key:0.##}%",
                percentage = g.Key,
                baseAmount = Round2(g.Sum(b => b.TotalAmount)),
                gstAmount = Round2(g.Sum(b => b.GSTAmount)),
                totalWithGst = Round2(g.Sum(b => b.TotalWithGST)),
                count = g.Count()
            })
            .ToList();

        var vendorPaymentSummary = rows.GroupBy(b => b.Vendor?.VendorName ?? "Unknown")
            .Select(g =>
            {
                var netPayable = Round2(g.Sum(b => b.Financials?.NetVendorPayable ?? 0m));
                var amountPaid = Round2(g.Sum(b => vendorPaidMap.GetValueOrDefault(b.BookingId, 0m)));
                return new
                {
                    vendorName = g.Key,
                    grossShare = Round2(g.Sum(b => b.Financials?.GrossVendorShare ?? 0m)),
                    tds = Round2(g.Sum(b => b.Financials?.TDSAmount ?? 0m)),
                    netPayable,
                    amountPaid,
                    outstanding = Math.Max(0m, Round2(netPayable - amountPaid))
                };
            })
            .OrderByDescending(v => v.netPayable)
            .ToList();

        return Ok(new
        {
            kpis = new
            {
                totalBookings = rows.Count,
                totalBaseRevenue,
                totalGstAmount,
                totalRevenueIncludingGst,
                actualTokenCollected,
                totalLocalShiftingAmount,
                totalLineShiftingAmount,
                totalLocalVendorShare,
                totalLineVendorShare,
                totalLocalTds,
                totalLineTds,
                totalLocalNetPayable,
                totalLineNetPayable,
                totalTds,
                totalPackYatraRevenue,
                localPackYatraRevenue,
                linePackYatraRevenue,
                totalInsuranceAmount,
                insuredBookingsCount,
                totalRefundAmount,
                refundedBookingsCount,
                totalOtherExpenses,
                otherExpensesCount
            },
            charts = new
            {
                monthlyRevenue = monthlySeries,
                localVsLineRevenue = new[]
                {
                    new
                    {
                        name = "Local Shifting (85/15)",
                        baseRevenue = totalLocalShiftingAmount,
                        vendorShare = totalLocalVendorShare,
                        netPayable = totalLocalNetPayable,
                        packyatraRevenue = localPackYatraRevenue,
                        count = localRows.Count
                    },
                    new
                    {
                        name = "Line Shifting (80/20)",
                        baseRevenue = totalLineShiftingAmount,
                        vendorShare = totalLineVendorShare,
                        netPayable = totalLineNetPayable,
                        packyatraRevenue = linePackYatraRevenue,
                        count = lineRows.Count
                    }
                },
                gstSummary,
                vendorPaymentSummary,
                packyatraRevenueTrend = monthlySeries,
                monthlyBookingCount = monthlySeries
            }
        });
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25,
        [FromQuery] string sortBy = "serialNo",
        [FromQuery] string sortDir = "desc",
        [FromQuery] string? search = null,
        [FromQuery] string? shiftingType = null,
        [FromQuery] string? gstPercentage = null,
        [FromQuery] string? vendorId = null,
        [FromQuery] string? datePreset = "all",
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 500);
        var asc = string.Equals(sortDir, "asc", StringComparison.OrdinalIgnoreCase);

        var query = ApplyBookingFilters(search, shiftingType, gstPercentage, vendorId, datePreset, fromDate, toDate);
        query = (sortBy, asc) switch
        {
            ("bookingNumber", true) => query.OrderBy(b => b.BookingNumber),
            ("bookingNumber", false) => query.OrderByDescending(b => b.BookingNumber),
            ("customerName", true) => query.OrderBy(b => b.CustomerName),
            ("customerName", false) => query.OrderByDescending(b => b.CustomerName),
            ("shiftingDate", true) => query.OrderBy(b => b.ShiftingDate),
            ("shiftingDate", false) => query.OrderByDescending(b => b.ShiftingDate),
            ("gstPercentage", true) => query.OrderBy(b => b.GSTPercentage),
            ("gstPercentage", false) => query.OrderByDescending(b => b.GSTPercentage),
            ("shiftingType", true) => query.OrderBy(b => b.ShiftingType),
            ("shiftingType", false) => query.OrderByDescending(b => b.ShiftingType),
            ("totalAmount", true) => query.OrderBy(b => b.TotalAmount),
            ("totalAmount", false) => query.OrderByDescending(b => b.TotalAmount),
            ("gstAmount", true) => query.OrderBy(b => b.GSTAmount),
            ("gstAmount", false) => query.OrderByDescending(b => b.GSTAmount),
            ("totalWithGst", true) => query.OrderBy(b => b.TotalWithGST),
            ("totalWithGst", false) => query.OrderByDescending(b => b.TotalWithGST),
            ("vendorName", true) => query.OrderBy(b => b.Vendor!.VendorName),
            ("vendorName", false) => query.OrderByDescending(b => b.Vendor!.VendorName),
            (_, true) => query.OrderBy(b => b.SerialNo),
            _ => query.OrderByDescending(b => b.SerialNo)
        };

        var totalCount = await query.CountAsync(ct);
        var sliced = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        var tokenMap = (await _db.TokenPayments.ToListAsync(ct))
            .GroupBy(t => t.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.ActualAmountReceived)));

        var vpMap = (await _db.VendorPayments.ToListAsync(ct))
            .GroupBy(v => v.BookingId)
            .ToDictionary(g => g.Key, g => Round2(g.Sum(x => x.AmountPaid)));

        var items = sliced.Select(b =>
        {
            var actualTokenReceived = tokenMap.GetValueOrDefault(b.BookingId, 0m);
            var vendorPaid = vpMap.GetValueOrDefault(b.BookingId, 0m);
            var netPayable = b.Financials?.NetVendorPayable ?? 0m;

            return new
            {
                id = b.BookingId,
                serialNo = b.SerialNo,
                bookingNumber = b.BookingNumber,
                customerName = b.CustomerName,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                shiftingFrom = b.ShiftingFrom,
                shiftingTo = b.ShiftingTo,
                gstPercentage = b.GSTPercentage,
                shiftingType = b.ShiftingType,
                totalAmount = b.TotalAmount,
                gstAmount = b.GSTAmount,
                totalWithGst = b.TotalWithGST,
                insuranceAmount = b.InsuranceAmount,
                actualTokenReceived,
                vendorId = b.VendorId,
                vendorName = b.Vendor?.VendorName ?? "",
                localShifting85 = b.Financials?.LocalShifting85 ?? 0m,
                localTds1 = b.Financials?.LocalTDS1 ?? 0m,
                localNetPayable = b.Financials?.LocalNetPayable ?? 0m,
                lineShifting80 = b.Financials?.LineShifting80 ?? 0m,
                lineTds1 = b.Financials?.LineTDS1 ?? 0m,
                lineNetPayable = b.Financials?.LineNetPayable ?? 0m,
                packyatraRevenue15 = b.Financials?.PackyatraRevenue15 ?? 0m,
                packyatraRevenue20 = b.Financials?.PackyatraRevenue20 ?? 0m,
                grossVendorShare = b.Financials?.GrossVendorShare ?? 0m,
                tdsAmount = b.Financials?.TDSAmount ?? 0m,
                netVendorPayable = netPayable,
                vendorAmountPaid = vendorPaid,
                vendorOutstanding = Math.Max(0m, Round2(netPayable - vendorPaid)),
                packyatraRevenue = b.Financials?.PackyatraRevenue ?? 0m,
                remarks = b.Remarks,
                createdDate = b.CreatedDate,
                modifiedDate = b.ModifiedDate,
                createdBy = b.CreatedBy,
                modifiedBy = b.ModifiedBy
            };
        });

        return Ok(new
        {
            items,
            totalCount,
            page,
            pageSize,
            totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize))
        });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var b = await _repo.GetByIdAsync(id, ct);
        if (b is null) return NotFound(new { error = "Booking not found." });

        var tokens = await _db.TokenPayments
            .Where(t => t.BookingId == id)
            .OrderByDescending(t => t.PaymentDate)
            .ToListAsync(ct);

        var vPayments = await _db.VendorPayments
            .Where(v => v.BookingId == id)
            .OrderByDescending(v => v.PaymentDate)
            .ToListAsync(ct);

        var tds = await _db.TDSRecords.FirstOrDefaultAsync(t => t.BookingId == id, ct);

        return Ok(new
        {
            booking = new
            {
                id = b.BookingId,
                serialNo = b.SerialNo,
                bookingNumber = b.BookingNumber,
                customerName = b.CustomerName,
                shiftingDate = b.ShiftingDate.ToString("yyyy-MM-dd"),
                shiftingFrom = b.ShiftingFrom,
                shiftingTo = b.ShiftingTo,
                gstPercentage = b.GSTPercentage,
                shiftingType = b.ShiftingType,
                totalAmount = b.TotalAmount,
                gstAmount = b.GSTAmount,
                totalWithGst = b.TotalWithGST,
                insuranceAmount = b.InsuranceAmount,
                vendorId = b.VendorId,
                vendorName = b.Vendor?.VendorName ?? "",
                remarks = b.Remarks
            },
            financials = b.Financials is null
                ? null
                : new
                {
                    localShifting85 = b.Financials.LocalShifting85,
                    localTds1 = b.Financials.LocalTDS1,
                    localNetPayable = b.Financials.LocalNetPayable,
                    lineShifting80 = b.Financials.LineShifting80,
                    lineTds1 = b.Financials.LineTDS1,
                    lineNetPayable = b.Financials.LineNetPayable,
                    packyatraRevenue15 = b.Financials.PackyatraRevenue15,
                    packyatraRevenue20 = b.Financials.PackyatraRevenue20,
                    grossVendorShare = b.Financials.GrossVendorShare,
                    tdsAmount = b.Financials.TDSAmount,
                    netVendorPayable = b.Financials.NetVendorPayable,
                    packyatraRevenue = b.Financials.PackyatraRevenue
                },
            tokenPayments = tokens.Select(t => new
            {
                id = t.TokenPaymentId,
                actualAmountReceived = t.ActualAmountReceived,
                paymentDate = t.PaymentDate.ToString("yyyy-MM-dd"),
                paymentMode = t.PaymentMode,
                transactionReference = t.TransactionReference
            }),
            vendorPayments = vPayments.Select(v => new
            {
                id = v.VendorPaymentId,
                amountPaid = v.AmountPaid,
                paymentDate = v.PaymentDate.ToString("yyyy-MM-dd"),
                paymentMode = v.PaymentMode,
                paymentStatus = v.PaymentStatus
            }),
            tdsRecord = tds is null
                ? null
                : new
                {
                    id = tds.TDSRecordId,
                    tdsAmount = tds.TDSAmount,
                    financialYear = tds.FinancialYear,
                    paymentStatus = tds.PaymentStatus
                }
        });
    }

    [HttpPost]
    [Authorize(Roles = "Admin,Operations,Accountant")]
    public async Task<IActionResult> Create([FromBody] CreateBookingRequest request, CancellationToken ct)
    {
        try
        {
            var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
            var created = await _repo.CreateWithFinancialsAsync(request, actor, ct);
            return CreatedAtAction(nameof(GetById), new { id = created.BookingId }, new
            {
                booking = new { id = created.BookingId, bookingNumber = created.BookingNumber }
            });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Admin,Operations,Accountant")]
    public async Task<IActionResult> Update(int id, [FromBody] CreateBookingRequest request, CancellationToken ct)
    {
        try
        {
            var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
            var updated = await _repo.UpdateWithFinancialsAsync(id, request, actor, ct);
            if (updated is null) return NotFound(new { error = "Booking not found." });
            return Ok(new { booking = new { id = updated.BookingId, bookingNumber = updated.BookingNumber } });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SoftDelete(int id, CancellationToken ct)
    {
        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var deleted = await _repo.SoftDeleteAsync(id, actor, ct);
        return deleted ? Ok(new { message = "Booking soft deleted.", id }) : NotFound(new { error = "Booking not found." });
    }

    [HttpPost("import")]
    [Authorize(Roles = "Admin,Operations,Accountant")]
    public async Task<IActionResult> Import([FromBody] ImportBookingsRequest request, CancellationToken ct)
    {
        var rows = request.Rows ?? [];
        if (rows.Count == 0) return BadRequest(new { error = "No rows supplied for import." });
        if (rows.Count > 1000) return BadRequest(new { error = "Maximum 1,000 rows per import batch." });

        var settings = await _calc.LoadSettingsAsync(_db, ct);
        var existingVendors = await _db.Vendors.ToListAsync(ct);
        var vendorByName = existingVendors.ToDictionary(v => v.VendorName.Trim().ToLowerInvariant(), v => v);

        var existingKeys = (await _db.Bookings.ToListAsync(ct))
            .Select(b => $"{b.CustomerName.Trim().ToLowerInvariant()}|{b.ShiftingDate:yyyy-MM-dd}|{b.ShiftingFrom.Trim().ToLowerInvariant()}|{b.ShiftingTo.Trim().ToLowerInvariant()}|{b.TotalAmount:F2}")
            .ToHashSet();

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var errors = new List<object>();
        var importedCount = 0;

        for (var i = 0; i < rows.Count; i++)
        {
            var raw = rows[i];
            var rowNum = raw.RowNumber ?? (i + 2);
            var customerName = (raw.CustomerName ?? "").Trim();
            var shiftingDate = DateRangeHelper.TryParseDate(raw.ShiftingDate);
            var shiftingFrom = (raw.ShiftingFrom ?? "").Trim();
            var shiftingTo = (raw.ShiftingTo ?? "").Trim();
            var gstRaw = (raw.GstPercentage?.ToString() ?? "").Replace("%", "").Trim();
            var hasGst = decimal.TryParse(gstRaw, out var gstPct);
            var typeRaw = (raw.ShiftingType ?? "").Trim().ToLowerInvariant();
            var shiftingType = typeRaw == "local" ? "Local" : typeRaw == "line" ? "Line" : "";
            var amtRaw = (raw.TotalAmount?.ToString() ?? "").Replace("₹", "").Replace(",", "").Trim();
            var hasAmt = decimal.TryParse(amtRaw, out var totalAmount);
            var insRaw = (raw.InsuranceAmount?.ToString() ?? "").Replace("₹", "").Replace(",", "").Trim();
            decimal? insuranceAmount = null;
            var hasInvalidIns = false;
            if (!string.IsNullOrEmpty(insRaw))
            {
                if (decimal.TryParse(insRaw, out var parsedIns) && parsedIns >= 0m)
                    insuranceAmount = Round2(parsedIns);
                else
                    hasInvalidIns = true;
            }
            var vendorName = (raw.VendorName ?? "").Trim();

            var issues = new List<string>();
            if (string.IsNullOrEmpty(customerName)) issues.Add("Missing Customer Name");
            if (!shiftingDate.HasValue) issues.Add("Invalid or missing Shifting Date");
            if (string.IsNullOrEmpty(shiftingFrom)) issues.Add("Missing Shifting From");
            if (string.IsNullOrEmpty(shiftingTo)) issues.Add("Missing Shifting To");
            if (string.IsNullOrEmpty(shiftingType)) issues.Add("Shifting Type must be Local or Line");
            if (!hasGst || !settings.AllowedGstRates.Contains(gstPct)) issues.Add("Invalid GST %");
            if (!hasAmt || totalAmount <= 0) issues.Add("Total Amount must be greater than 0");
            if (hasInvalidIns) issues.Add("Insurance Amount must be a valid non-negative number");
            if (string.IsNullOrEmpty(vendorName)) issues.Add("Missing Vendor Name");

            if (issues.Count > 0)
            {
                errors.Add(new { rowNumber = rowNum, customerName = string.IsNullOrEmpty(customerName) ? "(Blank)" : customerName, reason = string.Join("; ", issues), rawRow = raw });
                continue;
            }

            var dedupKey = $"{customerName.ToLowerInvariant()}|{shiftingDate!.Value:yyyy-MM-dd}|{shiftingFrom.ToLowerInvariant()}|{shiftingTo.ToLowerInvariant()}|{Round2(totalAmount):F2}";
            if (existingKeys.Contains(dedupKey))
            {
                errors.Add(new { rowNumber = rowNum, customerName, reason = "Duplicate booking detected", rawRow = raw });
                continue;
            }

            if (!vendorByName.TryGetValue(vendorName.ToLowerInvariant(), out var vendor))
            {
                if (request.AutoCreateVendors)
                {
                    vendor = new Vendor
                    {
                        VendorName = vendorName,
                        VendorType = shiftingType,
                        Status = "Active",
                        CreatedBy = actor,
                        ModifiedBy = actor
                    };
                    _db.Vendors.Add(vendor);
                    await _db.SaveChangesAsync(ct);
                    vendorByName[vendorName.ToLowerInvariant()] = vendor;
                }
                else
                {
                    errors.Add(new { rowNumber = rowNum, customerName, reason = $"Vendor \"{vendorName}\" does not exist in Vendor Master", rawRow = raw });
                    continue;
                }
            }

            await _repo.CreateWithFinancialsAsync(
                new CreateBookingRequest(customerName, shiftingDate.Value, shiftingFrom, shiftingTo, gstPct, shiftingType, totalAmount, vendor.VendorId, raw.Remarks, insuranceAmount),
                actor,
                ct);

            existingKeys.Add(dedupKey);
            importedCount++;
        }

        return Ok(new { importedCount, errorCount = errors.Count, errors });
    }
}

[ApiController]
[Authorize]
[Route("api/audit-logs")]
public class AuditLogsController : ControllerBase
{
    private readonly PackYatraDbContext _db;

    public AuditLogsController(PackYatraDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var logs = await _db.AuditLogs
            .OrderByDescending(l => l.CreatedDate)
            .Take(100)
            .Select(l => new
            {
                id = l.AuditLogId,
                entityType = l.EntityType,
                entityId = l.EntityId,
                action = l.Action,
                actorEmail = l.ActorEmail,
                actorRole = l.ActorRole,
                details = l.Details,
                createdDate = l.CreatedDate
            })
            .ToListAsync(ct);

        return Ok(new { items = logs });
    }
}
