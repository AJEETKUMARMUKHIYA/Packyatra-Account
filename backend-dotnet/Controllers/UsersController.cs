using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;
using PackYatra.Api.Models;
using PackYatra.Api.Services;

namespace PackYatra.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    private readonly PackYatraDbContext _db;
    private readonly IAuthService _auth;

    public UsersController(PackYatraDbContext db, IAuthService auth)
    {
        _db = db;
        _auth = auth;
    }

    private static RolePermissionsDto MapPermissions(Role? role) => role is null
        ? new RolePermissionsDto(false, false, false, false, false)
        : new RolePermissionsDto(
            role.CanEditBookings,
            role.CanDeleteBookings,
            role.CanManagePayments,
            role.CanManageTax,
            role.CanManageSettingsAndUsers
        );

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var userList = await _db.Users
            .Include(u => u.Role)
            .OrderBy(u => u.UserId)
            .ToListAsync(ct);

        var users = userList.Select(u => new UserProfileDto(
            u.UserId,
            u.Username,
            u.Email,
            u.DisplayName,
            u.Role?.Name ?? "Viewer",
            MapPermissions(u.Role),
            u.IsActive,
            u.LastLoginDate,
            !string.IsNullOrWhiteSpace(u.PasswordHash)
        )).ToList();

        var roleCounts = userList.GroupBy(u => u.RoleId).ToDictionary(g => g.Key, g => g.Count());
        var roleRows = await _db.Roles.OrderBy(r => r.RoleId).ToListAsync(ct);
        var roles = roleRows.Select(r => new RoleDto(
            r.RoleId,
            r.Name,
            r.Description,
            r.IsSystem,
            r.CanEditBookings,
            r.CanDeleteBookings,
            r.CanManagePayments,
            r.CanManageTax,
            r.CanManageSettingsAndUsers,
            roleCounts.GetValueOrDefault(r.RoleId, 0)
        )).ToList();

        return Ok(new { users, roles });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest request, CancellationToken ct)
    {
        var username = request.Username.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(username) || username.Length < 3)
            return BadRequest(new { error = "Username must be at least 3 characters long." });

        var email = !string.IsNullOrWhiteSpace(request.Email) && request.Email.Contains('@')
            ? request.Email.Trim().ToLowerInvariant()
            : $"{username}@packyatra.internal";

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 6)
            return BadRequest(new { error = "Password must be at least 6 characters long." });

        if (await _db.Users.AnyAsync(u => u.Username.ToLower() == username, ct))
            return Conflict(new { error = $"Username \"{username}\" is already taken." });

        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == email, ct))
            return Conflict(new { error = $"User with email {email} already exists." });

        var role = await _db.Roles.FirstOrDefaultAsync(r => r.Name == request.RoleName, ct);
        if (role is null)
            return BadRequest(new { error = $"Role \"{request.RoleName}\" does not exist. Create the role first." });

        var actor = User.Identity?.Name ?? "system";
        var user = new User
        {
            Username = username,
            Email = email,
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? username : request.DisplayName.Trim(),
            PasswordHash = _auth.HashPassword(request.Password),
            RoleId = role.RoleId,
            IsActive = true,
            CreatedBy = actor,
            ModifiedBy = actor
        };

        _db.Users.Add(user);
        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "User",
            EntityId = username,
            Action = "CREATE",
            ActorEmail = actor,
            ActorRole = "Admin",
            Details = $"Created internal user \"{username}\" with role {role.Name}"
        });

        await _db.SaveChangesAsync(ct);

        return StatusCode(201, new
        {
            user = new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, role.Name, MapPermissions(role), user.IsActive, user.LastLoginDate)
        });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateUserRequest request, CancellationToken ct)
    {
        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.UserId == id, ct);
        if (user is null) return NotFound(new { error = "User not found." });

        if (!string.IsNullOrWhiteSpace(request.Username))
        {
            var nextUsername = request.Username.Trim().ToLowerInvariant();
            if (await _db.Users.AnyAsync(u => u.UserId != id && u.Username.ToLower() == nextUsername, ct))
                return Conflict(new { error = $"Username \"{nextUsername}\" is already taken." });
            user.Username = nextUsername;
        }

        if (!string.IsNullOrWhiteSpace(request.RoleName))
        {
            var role = await _db.Roles.FirstOrDefaultAsync(r => r.Name == request.RoleName, ct);
            if (role is null) return BadRequest(new { error = "Invalid role." });
            user.RoleId = role.RoleId;
            user.Role = role;
        }

        if (!string.IsNullOrWhiteSpace(request.DisplayName))
            user.DisplayName = request.DisplayName.Trim();

        if (request.IsActive.HasValue)
            user.IsActive = request.IsActive.Value;

        if (!string.IsNullOrWhiteSpace(request.Password))
        {
            if (request.Password.Length < 6)
                return BadRequest(new { error = "Password must be at least 6 characters long." });
            user.PasswordHash = _auth.HashPassword(request.Password);
        }

        user.ModifiedDate = DateTime.UtcNow;
        user.ModifiedBy = User.Identity?.Name ?? "system";
        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            user = new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, user.Role?.Name ?? "Viewer", MapPermissions(user.Role), user.IsActive, user.LastLoginDate)
        });
    }
}
