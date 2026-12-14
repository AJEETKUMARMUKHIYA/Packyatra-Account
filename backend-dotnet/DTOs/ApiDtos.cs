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
    decimal TokenPercentage,
    decimal ExpectedTokenAmount,
    string ShiftingType,
    decimal LocalShifting85,
    decimal LocalTDS1,
    decimal LineShifting80,
    decimal LineTDS1,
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
    DateOnly? TokenDate,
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
