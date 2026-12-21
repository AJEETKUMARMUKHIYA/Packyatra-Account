using System.Text.Json.Serialization;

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
    [property: JsonPropertyName("totalWithGst")] decimal TotalWithGST,
    string ShiftingType,
    decimal LocalShifting85,
    [property: JsonPropertyName("localTds1")] decimal LocalTDS1,
    decimal LocalNetPayable,
    decimal LineShifting80,
    [property: JsonPropertyName("lineTds1")] decimal LineTDS1,
    decimal LineNetPayable,
    decimal PackyatraRevenue15,
    decimal PackyatraRevenue20,
    decimal GrossVendorShare,
    [property: JsonPropertyName("tdsPercentage")] decimal TDSPercentage,
    [property: JsonPropertyName("tdsAmount")] decimal TDSAmount,
    decimal NetVendorPayable,
    decimal PackyatraRevenue,
    string FinancialYear
);

public record UpdateSettingsRequest(
    string? CompanyName,
    decimal LocalVendorSharePct,
    decimal LocalTdsPct,
    decimal LocalPackyatraPct,
    decimal LineVendorSharePct,
    decimal LineTdsPct,
    decimal LinePackyatraPct,
    string? GstRates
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
    string? Remarks,
    decimal? InsuranceAmount = null
);

public record ImportBookingRowRequest(
    int? RowNumber,
    string? CustomerName,
    string? ShiftingDate,
    string? ShiftingFrom,
    string? ShiftingTo,
    object? GstPercentage,
    string? ShiftingType,
    object? TotalAmount,
    string? VendorName,
    string? Remarks,
    object? InsuranceAmount = null
);

public record ImportBookingsRequest(
    List<ImportBookingRowRequest>? Rows,
    bool AutoCreateVendors = false
);

public record CreateVendorRequest(
    string VendorName,
    string? ContactPerson,
    string? MobileNumber,
    string? EmailAddress,
    string? Address,
    string? GSTNumber,
    string? PANNumber,
    string? BankAccountDetails,
    string? IFSCCode,
    string? VendorType,
    string? Status
);

public record CreateTokenPaymentRequest(
    int BookingId,
    decimal ActualAmountReceived,
    DateOnly PaymentDate,
    string PaymentMode,
    string? TransactionReference,
    string? Remarks
);

public record UpdateTokenPaymentRequest(
    decimal? ActualAmountReceived,
    DateOnly? PaymentDate,
    string? PaymentMode,
    string? TransactionReference,
    string? Remarks
);

public record CreateTokenRefundRequest(
    int BookingId,
    decimal RefundAmount,
    DateOnly RefundDate,
    string PaymentMode,
    string? TransactionReference,
    string? Remarks
);

public record CreateOtherExpenseRequest(
    DateOnly ExpenseDate,
    string Category,
    string Title,
    decimal Amount,
    string PaymentMode,
    string? PaidTo,
    string? ReferenceNumber,
    string? Remarks
);

public record UpdateOtherExpenseRequest(
    DateOnly? ExpenseDate,
    string? Category,
    string? Title,
    decimal? Amount,
    string? PaymentMode,
    string? PaidTo,
    string? ReferenceNumber,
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

public record UpdateVendorPaymentRequest(
    decimal? AmountPaid,
    DateOnly? PaymentDate,
    string? PaymentMode,
    string? TransactionReference,
    bool? IsAuthorizedAdjustment,
    string? Remarks
);

public record UpdateTdsRequest(
    string? PaymentStatus,
    string? DepositedDate,
    string? ChallanNumber
);

public record CreateGstRemittanceRequest(
    string PeriodMonth,
    decimal GstPercentage,
    decimal AmountDeposited,
    DateOnly DepositedDate,
    string? ChallanReference,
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
    [property: JsonPropertyName("id")] int RoleId,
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
    [property: JsonPropertyName("id")] int UserId,
    string Username,
    string Email,
    string DisplayName,
    string RoleName,
    RolePermissionsDto Permissions,
    bool IsActive,
    DateTime? LastLoginDate,
    bool HasPassword = true
);

public record LoginResponse(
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
