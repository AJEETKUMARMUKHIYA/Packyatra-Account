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
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly PackYatraDbContext _db;
    private readonly IAuthService _auth;

    public AuthController(PackYatraDbContext db, IAuthService auth)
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

    [HttpGet("setup-status")]
    [AllowAnonymous]
    public async Task<IActionResult> SetupStatus(CancellationToken ct)
    {
        var hasAdmin = await _db.Users
            .Include(u => u.Role)
            .AnyAsync(u => u.IsActive && u.Role != null && u.Role.Name == "Admin" && u.PasswordHash != "", ct);

        var roles = await _db.Roles
            .OrderBy(r => r.RoleId)
            .Select(r => new
            {
                id = r.RoleId,
                r.Name,
                r.Description,
                r.IsSystem,
                r.CanEditBookings,
                r.CanDeleteBookings,
                r.CanManagePayments,
                r.CanManageTax,
                r.CanManageSettingsAndUsers
            })
            .ToListAsync(ct);

        return Ok(new { needsAdminSetup = !hasAdmin, roles });
    }

    [HttpPost("setup-admin")]
    [AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> SetupInitialAdmin([FromBody] SetupAdminRequest request, CancellationToken ct)
    {
        var username = request.Username.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(username) || username.Length < 3)
            return BadRequest(new { error = "Username must be at least 3 characters long." });

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 6)
            return BadRequest(new { error = "Password must be at least 6 characters long." });

        var hasAdmin = await _db.Users
            .Include(u => u.Role)
            .AnyAsync(u => u.IsActive && u.Role != null && u.Role.Name == "Admin" && u.PasswordHash != "", ct);

        if (hasAdmin)
            return StatusCode(403, new { error = "Initial Admin account is already configured." });

        var adminRole = await _db.Roles.FirstOrDefaultAsync(r => r.Name == "Admin", ct);
        if (adminRole is null)
        {
            adminRole = new Role
            {
                Name = "Admin",
                Description = "Full system access",
                IsSystem = true,
                CanEditBookings = true,
                CanDeleteBookings = true,
                CanManagePayments = true,
                CanManageTax = true,
                CanManageSettingsAndUsers = true
            };
            _db.Roles.Add(adminRole);
            await _db.SaveChangesAsync(ct);
        }

        var email = !string.IsNullOrWhiteSpace(request.Email) && request.Email.Contains('@')
            ? request.Email.Trim().ToLowerInvariant()
            : $"{username}@packyatra.internal";
        var now = DateTime.UtcNow;
        var user = new User
        {
            Username = username,
            Email = email,
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? username : request.DisplayName.Trim(),
            PasswordHash = _auth.HashPassword(request.Password),
            RoleId = adminRole.RoleId,
            IsActive = true,
            LastLoginDate = now,
            CreatedBy = username,
            ModifiedBy = username
        };

        _db.Users.Add(user);
        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Auth",
            EntityId = username,
            Action = "ADMIN_SETUP",
            ActorEmail = email,
            ActorRole = "Admin",
            Details = $"Configured initial internal Admin account ({username})"
        });

        await _db.SaveChangesAsync(ct);

        var (token, expiresAtUtc) = _auth.GenerateJwtToken(user, "Admin");
        return StatusCode(201, new LoginResponse(
            token,
            expiresAtUtc,
            new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, "Admin", MapPermissions(adminRole), user.IsActive, user.LastLoginDate)
        ));
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var identifier = request.Username.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(identifier) || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { error = "Username and password are required." });

        var user = await _db.Users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Username.ToLower() == identifier || u.Email.ToLower() == identifier, ct);

        if (user is null || !_auth.VerifyPassword(request.Password, user.PasswordHash))
            return Unauthorized(new { error = "Invalid username or password." });

        if (!user.IsActive || user.IsLocked)
            return StatusCode(403, new { error = "Your user account is inactive or locked. Contact an Administrator." });

        var roleName = user.Role?.Name ?? "Viewer";
        if (!string.IsNullOrWhiteSpace(request.Role) &&
            !string.Equals(request.Role, "Auto", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(roleName, request.Role.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(403, new { error = $"Role mismatch: Your account is assigned the {roleName} role, not {request.Role}." });
        }

        user.LastLoginDate = DateTime.UtcNow;
        user.FailedLoginAttempts = 0;
        user.ModifiedDate = DateTime.UtcNow;
        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Auth",
            EntityId = user.UserId.ToString(),
            Action = "LOGIN",
            ActorEmail = user.Email,
            ActorRole = roleName,
            Details = $"Signed in as {user.Username} ({roleName})"
        });

        await _db.SaveChangesAsync(ct);

        var (token, expiresAtUtc) = _auth.GenerateJwtToken(user, roleName);
        return Ok(new LoginResponse(
            token,
            expiresAtUtc,
            new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, roleName, MapPermissions(user.Role), user.IsActive, user.LastLoginDate)
        ));
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserProfileDto>> Me(CancellationToken ct)
    {
        var email = User.FindFirstValue(ClaimTypes.Email);
        if (string.IsNullOrWhiteSpace(email)) return Unauthorized();

        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Email == email, ct);
        if (user is null || !user.IsActive) return Unauthorized();

        return Ok(new { user = new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, user.Role?.Name ?? "Viewer", MapPermissions(user.Role), user.IsActive, user.LastLoginDate) });
    }

    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
            return BadRequest(new { error = "New password must be at least 6 characters long." });

        var email = User.FindFirstValue(ClaimTypes.Email);
        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Email == email, ct);
        if (user is null) return NotFound(new { error = "User not found." });

        if (!string.IsNullOrEmpty(user.PasswordHash) &&
            !_auth.VerifyPassword(request.CurrentPassword ?? "", user.PasswordHash))
        {
            return Unauthorized(new { error = "Current password is incorrect." });
        }

        user.PasswordHash = _auth.HashPassword(request.NewPassword);
        user.ModifiedDate = DateTime.UtcNow;
        user.ModifiedBy = user.Email;
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Password updated successfully." });
    }
}
