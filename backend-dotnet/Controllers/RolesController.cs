using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;
using PackYatra.Api.Models;

namespace PackYatra.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin")]
public partial class RolesController : ControllerBase
{
    private readonly PackYatraDbContext _db;

    public RolesController(PackYatraDbContext db) => _db = db;

    [GeneratedRegex(@"^[A-Za-z0-9 _-]+$")]
    private static partial Regex ValidRoleNameRegex();

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var userCounts = await _db.Users
            .GroupBy(u => u.RoleId)
            .Select(g => new { RoleId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.RoleId, x => x.Count, ct);

        var roles = await _db.Roles.OrderBy(r => r.RoleId).ToListAsync(ct);
        var dtos = roles.Select(r => new RoleDto(
            r.RoleId,
            r.Name,
            r.Description,
            r.IsSystem,
            r.CanEditBookings,
            r.CanDeleteBookings,
            r.CanManagePayments,
            r.CanManageTax,
            r.CanManageSettingsAndUsers,
            userCounts.GetValueOrDefault(r.RoleId, 0)
        ));

        return Ok(new { roles = dtos });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateRoleRequest request, CancellationToken ct)
    {
        var name = request.Name.Trim();
        var description = request.Description.Trim();

        if (name.Length < 2 || name.Length > 50 || !ValidRoleNameRegex().IsMatch(name) ||
            string.Equals(name, "Auto", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { error = "Role name must be 2-50 alphanumeric characters (and cannot be 'Auto')." });
        }

        if (string.IsNullOrWhiteSpace(description))
            return BadRequest(new { error = "Role description is required." });

        if (await _db.Roles.AnyAsync(r => r.Name.ToLower() == name.ToLower(), ct))
            return Conflict(new { error = $"Role \"{name}\" already exists." });

        var role = new Role
        {
            Name = name,
            Description = description,
            IsSystem = false,
            CanEditBookings = request.CanEditBookings,
            CanDeleteBookings = request.CanDeleteBookings,
            CanManagePayments = request.CanManagePayments,
            CanManageTax = request.CanManageTax,
            CanManageSettingsAndUsers = request.CanManageSettingsAndUsers
        };

        _db.Roles.Add(role);
        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Role",
            EntityId = name,
            Action = "CREATE",
            ActorEmail = User.Identity?.Name ?? "system",
            ActorRole = "Admin",
            Details = $"Created custom role \"{name}\""
        });

        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new
        {
            role = new RoleDto(
                role.RoleId,
                role.Name,
                role.Description,
                role.IsSystem,
                role.CanEditBookings,
                role.CanDeleteBookings,
                role.CanManagePayments,
                role.CanManageTax,
                role.CanManageSettingsAndUsers,
                0
            )
        });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateRoleRequest request, CancellationToken ct)
    {
        var role = await _db.Roles.FirstOrDefaultAsync(r => r.RoleId == id, ct);
        if (role is null) return NotFound(new { error = "Role not found." });

        if (!role.IsSystem && !string.IsNullOrWhiteSpace(request.Name))
        {
            var nextName = request.Name.Trim();
            if (nextName.Length < 2 || nextName.Length > 50 || !ValidRoleNameRegex().IsMatch(nextName) ||
                string.Equals(nextName, "Auto", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { error = "Invalid role name." });
            }
            if (await _db.Roles.AnyAsync(r => r.RoleId != id && r.Name.ToLower() == nextName.ToLower(), ct))
                return Conflict(new { error = $"Role \"{nextName}\" already exists." });

            role.Name = nextName;
        }

        if (!string.IsNullOrWhiteSpace(request.Description))
            role.Description = request.Description.Trim();

        var isSystemAdmin = role.IsSystem && role.Name == "Admin";
        role.CanEditBookings = isSystemAdmin || (request.CanEditBookings ?? role.CanEditBookings);
        role.CanDeleteBookings = isSystemAdmin || (request.CanDeleteBookings ?? role.CanDeleteBookings);
        role.CanManagePayments = isSystemAdmin || (request.CanManagePayments ?? role.CanManagePayments);
        role.CanManageTax = isSystemAdmin || (request.CanManageTax ?? role.CanManageTax);
        role.CanManageSettingsAndUsers = isSystemAdmin || (request.CanManageSettingsAndUsers ?? role.CanManageSettingsAndUsers);

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Role",
            EntityId = role.RoleId.ToString(),
            Action = "UPDATE",
            ActorEmail = User.Identity?.Name ?? "system",
            ActorRole = "Admin",
            Details = $"Updated role \"{role.Name}\" permissions"
        });

        await _db.SaveChangesAsync(ct);
        var userCount = await _db.Users.CountAsync(u => u.RoleId == id, ct);

        return Ok(new
        {
            role = new RoleDto(
                role.RoleId,
                role.Name,
                role.Description,
                role.IsSystem,
                role.CanEditBookings,
                role.CanDeleteBookings,
                role.CanManagePayments,
                role.CanManageTax,
                role.CanManageSettingsAndUsers,
                userCount
            )
        });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var role = await _db.Roles.FirstOrDefaultAsync(r => r.RoleId == id, ct);
        if (role is null) return NotFound(new { error = "Role not found." });
        if (role.IsSystem) return BadRequest(new { error = $"Built-in system role \"{role.Name}\" cannot be deleted." });

        var userCount = await _db.Users.CountAsync(u => u.RoleId == id, ct);
        if (userCount > 0)
            return Conflict(new { error = $"Cannot delete role \"{role.Name}\" while {userCount} user(s) are assigned to it." });

        _db.Roles.Remove(role);
        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Role",
            EntityId = id.ToString(),
            Action = "DELETE",
            ActorEmail = User.Identity?.Name ?? "system",
            ActorRole = "Admin",
            Details = $"Deleted custom role \"{role.Name}\""
        });

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = $"Role \"{role.Name}\" deleted.", id });
    }
}
