namespace PackYatra.Api.DTOs;

public record CalculationPreviewRequest(
    decimal TotalAmount,
    decimal GSTPercentage,
    string ShiftingType,
    DateOnly? ShiftingDate
);

public record CalculationResultDto(
    decimal BaseAmount,
    decimal GSTPercentage,
    decimal GSTAmount,
    decimal TotalWithGST,
    string ShiftingType,
    decimal LocalShifting85,
    decimal LocalTDS1,
    decimal LocalNetPayable,
    decimal LineShifting80,
    decimal LineTDS1,
    decimal LineNetPayable,
    decimal PackyatraRevenue15,
    decimal PackyatraRevenue20,
    decimal GrossVendorShare,
    decimal TDSPercentage,
    decimal TDSAmount,
    decimal NetVendorPayable,
    decimal PackyatraRevenue,
    string FinancialYear
);

public record CreateBookingRequest(
    string CustomerName,
    DateOnly ShiftingDate,
    string ShiftingFrom,
    string ShiftingTo,
    decimal GSTPercentage,
    string ShiftingType,
    decimal TotalAmount,
    int VendorId,
    string? Remarks
);

public record CreateTokenPaymentRequest(
    int BookingId,
    decimal ActualAmountReceived,
    DateOnly PaymentDate,
    string PaymentMode,
    string? TransactionReference,
    string? Remarks
);

public record CreateVendorPaymentRequest(
    int BookingId,
    decimal AmountPaid,
    DateOnly PaymentDate,
    string PaymentMode,
    string? TransactionReference,
    bool IsAuthorizedAdjustment,
    string? Remarks
);

public record LoginRequest(
    string Username,
    string Password,
    string? Role = null
);

public record SetupAdminRequest(
    string Username,
    string? DisplayName,
    string Password,
    string? Email = null
);

public record ChangePasswordRequest(
    string? CurrentPassword,
    string NewPassword
);

public record RolePermissionsDto(
    bool CanEditBookings,
    bool CanDeleteBookings,
    bool CanManagePayments,
    bool CanManageTax,
    bool CanManageSettingsAndUsers
);

public record RoleDto(
    int RoleId,
    string Name,
    string Description,
    bool IsSystem,
    bool CanEditBookings,
    bool CanDeleteBookings,
    bool CanManagePayments,
    bool CanManageTax,
    bool CanManageSettingsAndUsers,
    int UserCount
);

public record CreateRoleRequest(
    string Name,
    string Description,
    bool CanEditBookings,
    bool CanDeleteBookings,
    bool CanManagePayments,
    bool CanManageTax,
    bool CanManageSettingsAndUsers
);

public record UpdateRoleRequest(
    string? Name,
    string? Description,
    bool? CanEditBookings,
    bool? CanDeleteBookings,
    bool? CanManagePayments,
    bool? CanManageTax,
    bool? CanManageSettingsAndUsers
);

public record UserProfileDto(
    int UserId,
    string Username,
    string Email,
    string DisplayName,
    string RoleName,
    RolePermissionsDto Permissions,
    bool IsActive,
    DateTime? LastLoginDate
);

public record LoginResponse(
    string Token,
    DateTime ExpiresAtUtc,
    UserProfileDto User
);

public record CreateUserRequest(
    string Username,
    string? Email,
    string? DisplayName,
    string RoleName,
    string Password
);

public record UpdateUserRequest(
    string? Username,
    string? DisplayName,
    string? RoleName,
    bool? IsActive,
    string? Password
);

