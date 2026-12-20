using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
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

    private async Task SignInCookieAsync(User user, string roleName)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.UserId.ToString()),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Name, user.DisplayName),
            new(ClaimTypes.Role, roleName)
        };
        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        var principal = new ClaimsPrincipal(identity);
        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties
            {
                IsPersistent = true,
                ExpiresUtc = DateTimeOffset.UtcNow.AddHours(8)
            });
    }

    [HttpGet("setup-status")]
    [AllowAnonymous]
    public async Task<IActionResult> SetupStatus(CancellationToken ct)
    {
        var hasAdmin = await _db.Users
            .Include(u => u.Role)
            .AnyAsync(u => u.IsActive && u.Role != null && u.Role.Name == "Admin" && u.PasswordHash != null && u.PasswordHash.Trim() != "", ct);

        string? defaultUsername = null;
        if (!hasAdmin)
        {
            var firstAdmin = await _db.Users
                .Include(u => u.Role)
                .Where(u => u.IsActive && u.Role != null && u.Role.Name == "Admin")
                .OrderBy(u => u.UserId)
                .FirstOrDefaultAsync(ct);
            defaultUsername = !string.IsNullOrWhiteSpace(firstAdmin?.Username) ? firstAdmin.Username : "admin";
        }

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

        UserProfileDto? currentUser = null;
        if (User.Identity?.IsAuthenticated == true &&
            int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var authUserId))
        {
            var dbUser = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.UserId == authUserId, ct);
            if (dbUser is not null && dbUser.IsActive)
            {
                currentUser = new UserProfileDto(
                    dbUser.UserId,
                    dbUser.Username,
                    dbUser.Email,
                    dbUser.DisplayName,
                    dbUser.Role?.Name ?? "Viewer",
                    MapPermissions(dbUser.Role),
                    dbUser.IsActive,
                    dbUser.LastLoginDate,
                    !string.IsNullOrWhiteSpace(dbUser.PasswordHash)
                );
            }
        }

        return Ok(new { needsAdminSetup = !hasAdmin, defaultUsername, roles, user = currentUser });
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
            .AnyAsync(u => u.IsActive && u.Role != null && u.Role.Name == "Admin" && u.PasswordHash != null && u.PasswordHash.Trim() != "", ct);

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

        var user = await _db.Users.FirstOrDefaultAsync(
            u => u.Username.ToLower() == username || u.Email.ToLower() == email,
            ct);

        if (user is not null)
        {
            user.Username = username;
            if (!string.IsNullOrWhiteSpace(request.DisplayName))
                user.DisplayName = request.DisplayName.Trim();
            user.PasswordHash = _auth.HashPassword(request.Password);
            user.RoleId = adminRole.RoleId;
            user.IsActive = true;
            user.IsLocked = false;
            user.FailedLoginAttempts = 0;
            user.LastLoginDate = now;
            user.ModifiedDate = now;
            user.ModifiedBy = username;
        }
        else
        {
            user = new User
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
        }

        _db.AuditLogs.Add(new AuditLog
        {
            EntityType = "Auth",
            EntityId = username,
            Action = "ADMIN_SETUP",
            ActorEmail = user.Email,
            ActorRole = "Admin",
            Details = $"Configured initial internal Admin account ({username})"
        });

        await _db.SaveChangesAsync(ct);
        await SignInCookieAsync(user, "Admin");

        return StatusCode(201, new LoginResponse(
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

        if (user is null)
            return Unauthorized(new { error = "Invalid username or password." });

        if (string.IsNullOrWhiteSpace(user.PasswordHash))
            return Unauthorized(new { error = "This account does not have a password set yet. Complete first-time Admin setup or set a password in User Management." });

        if (!_auth.VerifyPassword(request.Password, user.PasswordHash))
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
        await SignInCookieAsync(user, roleName);

        return Ok(new LoginResponse(
            new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, roleName, MapPermissions(user.Role), user.IsActive, user.LastLoginDate)
        ));
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Ok(new { message = "Signed out successfully." });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserProfileDto>> Me(CancellationToken ct)
    {
        var userIdRaw = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdRaw, out var userId))
            return Unauthorized();

        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.UserId == userId, ct);
        if (user is null) return Unauthorized();

        return Ok(new { user = new UserProfileDto(user.UserId, user.Username, user.Email, user.DisplayName, user.Role?.Name ?? "Viewer", MapPermissions(user.Role), user.IsActive, user.LastLoginDate, !string.IsNullOrWhiteSpace(user.PasswordHash)) });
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
