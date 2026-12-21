using System.Security.Claims;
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
[Route("api/expenses")]
public class ExpensesController : ControllerBase
{
    private readonly PackYatraDbContext _db;

    public ExpensesController(PackYatraDbContext db) => _db = db;

    private static decimal Round2(decimal val) => Math.Round(val, 2, MidpointRounding.AwayFromZero);

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] string? category,
        [FromQuery] string? datePreset = "all",
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        var query = _db.OtherExpenses.AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(e =>
                e.Title.ToLower().Contains(term) ||
                e.Category.ToLower().Contains(term) ||
                e.PaidTo.ToLower().Contains(term) ||
                e.ReferenceNumber.ToLower().Contains(term) ||
                e.Remarks.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "all", StringComparison.OrdinalIgnoreCase))
        {
            var cat = category.Trim().ToLowerInvariant();
            query = query.Where(e => e.Category.ToLower() == cat);
        }

        var (start, end) = DateRangeHelper.ResolveDateRange(datePreset ?? "all", fromDate, toDate);
        if (start.HasValue) query = query.Where(e => e.ExpenseDate >= start.Value);
        if (end.HasValue) query = query.Where(e => e.ExpenseDate <= end.Value);

        var rows = await query
            .OrderByDescending(e => e.ExpenseDate)
            .ThenByDescending(e => e.OtherExpenseId)
            .ToListAsync(ct);

        var totalExpenses = Round2(rows.Sum(r => r.Amount));
        var byCategory = rows
            .GroupBy(r => r.Category)
            .Select(g => new { category = g.Key, total = Round2(g.Sum(x => x.Amount)) })
            .OrderByDescending(x => x.total)
            .ToList();

        var items = rows.Select(r => new
        {
            id = r.OtherExpenseId,
            expenseDate = r.ExpenseDate.ToString("yyyy-MM-dd"),
            category = r.Category,
            title = r.Title,
            amount = r.Amount,
            paymentMode = r.PaymentMode,
            paidTo = r.PaidTo,
            referenceNumber = r.ReferenceNumber,
            remarks = r.Remarks,
            isDeleted = r.IsDeleted,
            createdDate = r.CreatedDate,
            modifiedDate = r.ModifiedDate,
            createdBy = r.CreatedBy,
            modifiedBy = r.ModifiedBy
        });

        return Ok(new
        {
            items,
            summary = new
            {
                totalExpenses,
                totalCount = rows.Count,
                byCategory
            }
        });
    }

    [HttpPost]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> Create([FromBody] CreateOtherExpenseRequest request, CancellationToken ct)
    {
        var category = (request.Category ?? "").Trim();
        var title = (request.Title ?? "").Trim();
        var paymentMode = (request.PaymentMode ?? "").Trim();

        if (string.IsNullOrEmpty(category))
            return BadRequest(new { error = "Expense Category is required." });
        if (string.IsNullOrEmpty(title))
            return BadRequest(new { error = "Expense Title / Description is required." });
        if (request.Amount <= 0m)
            return BadRequest(new { error = "Amount must be greater than zero." });
        if (string.IsNullOrEmpty(paymentMode))
            return BadRequest(new { error = "Payment Mode is required." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        var expense = new OtherExpense
        {
            ExpenseDate = request.ExpenseDate,
            Category = category,
            Title = title,
            Amount = Round2(request.Amount),
            PaymentMode = paymentMode,
            PaidTo = (request.PaidTo ?? "").Trim(),
            ReferenceNumber = (request.ReferenceNumber ?? "").Trim(),
            Remarks = (request.Remarks ?? "").Trim(),
            IsDeleted = false,
            CreatedBy = actor,
            ModifiedBy = actor
        };

        _db.OtherExpenses.Add(expense);
        await _db.SaveChangesAsync(ct);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "OtherExpense",
            EntityId = expense.OtherExpenseId.ToString(),
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Recorded expense \"{expense.Title}\" ({expense.Category}) of ₹{expense.Amount}"
        });
        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new
        {
            expense = new
            {
                id = expense.OtherExpenseId,
                expenseDate = expense.ExpenseDate.ToString("yyyy-MM-dd"),
                category = expense.Category,
                title = expense.Title,
                amount = expense.Amount,
                paymentMode = expense.PaymentMode,
                paidTo = expense.PaidTo,
                referenceNumber = expense.ReferenceNumber,
                remarks = expense.Remarks
            }
        });
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateOtherExpenseRequest request, CancellationToken ct)
    {
        var existing = await _db.OtherExpenses.FirstOrDefaultAsync(e => e.OtherExpenseId == id, ct);
        if (existing is null) return NotFound(new { error = "Expense entry not found." });

        var category = string.IsNullOrWhiteSpace(request.Category) ? existing.Category : request.Category.Trim();
        var title = string.IsNullOrWhiteSpace(request.Title) ? existing.Title : request.Title.Trim();
        var paymentMode = string.IsNullOrWhiteSpace(request.PaymentMode) ? existing.PaymentMode : request.PaymentMode.Trim();
        var amount = request.Amount ?? existing.Amount;

        if (amount <= 0m)
            return BadRequest(new { error = "Amount must be greater than zero." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        existing.ExpenseDate = request.ExpenseDate ?? existing.ExpenseDate;
        existing.Category = category;
        existing.Title = title;
        existing.Amount = Round2(amount);
        existing.PaymentMode = paymentMode;
        existing.PaidTo = (request.PaidTo ?? existing.PaidTo).Trim();
        existing.ReferenceNumber = (request.ReferenceNumber ?? existing.ReferenceNumber).Trim();
        existing.Remarks = (request.Remarks ?? existing.Remarks).Trim();
        existing.ModifiedDate = DateTime.UtcNow;
        existing.ModifiedBy = actor;

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "OtherExpense",
            EntityId = id.ToString(),
            Action = "UPDATE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Updated expense #{id} \"{existing.Title}\" ({existing.Category}) to ₹{existing.Amount}"
        });

        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            expense = new
            {
                id = existing.OtherExpenseId,
                expenseDate = existing.ExpenseDate.ToString("yyyy-MM-dd"),
                category = existing.Category,
                title = existing.Title,
                amount = existing.Amount,
                paymentMode = existing.PaymentMode,
                paidTo = existing.PaidTo,
                referenceNumber = existing.ReferenceNumber,
                remarks = existing.Remarks
            }
        });
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin,Accountant")]
    public async Task<IActionResult> SoftDelete(int id, CancellationToken ct)
    {
        var existing = await _db.OtherExpenses.FirstOrDefaultAsync(e => e.OtherExpenseId == id, ct);
        if (existing is null) return NotFound(new { error = "Expense entry not found." });

        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "system";
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "Admin";

        existing.IsDeleted = true;
        existing.ModifiedDate = DateTime.UtcNow;
        existing.ModifiedBy = actor;

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "OtherExpense",
            EntityId = id.ToString(),
            Action = "SOFT_DELETE",
            ActorEmail = actor,
            ActorRole = actorRole,
            Details = $"Soft deleted expense \"{existing.Title}\" ({existing.Category}, ₹{existing.Amount})"
        });

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Expense entry deleted successfully.", id });
    }
}
