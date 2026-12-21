using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace PackYatra.Api.Models;

public abstract class AuditableEntity
{
    public DateTime CreatedDate { get; set; } = DateTime.UtcNow;
    public DateTime ModifiedDate { get; set; } = DateTime.UtcNow;
    [MaxLength(150)] public string CreatedBy { get; set; } = "system";
    [MaxLength(150)] public string ModifiedBy { get; set; } = "system";
}

public class Role
{
    [Key] public int RoleId { get; set; }
    [Required, MaxLength(50)] public string Name { get; set; } = string.Empty;
    [MaxLength(300)] public string Description { get; set; } = string.Empty;
    public bool IsSystem { get; set; } = false;
    public bool CanEditBookings { get; set; } = false;
    public bool CanDeleteBookings { get; set; } = false;
    public bool CanManagePayments { get; set; } = false;
    public bool CanManageTax { get; set; } = false;
    public bool CanManageSettingsAndUsers { get; set; } = false;
    public DateTime CreatedDate { get; set; } = DateTime.UtcNow;
}

public class User : AuditableEntity
{
    [Key] public int UserId { get; set; }
    [Required, MaxLength(80)] public string Username { get; set; } = string.Empty;
    [Required, MaxLength(180)] public string Email { get; set; } = string.Empty;
    [Required, MaxLength(150)] public string DisplayName { get; set; } = string.Empty;
    [Required, MaxLength(500)] public string PasswordHash { get; set; } = string.Empty;
    public int RoleId { get; set; }
    public Role? Role { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? LastLoginDate { get; set; }
    public int FailedLoginAttempts { get; set; } = 0;
    public bool IsLocked { get; set; } = false;
}

public class Customer : AuditableEntity
{
    [Key] public int CustomerId { get; set; }
    [Required, MaxLength(150)] public string Name { get; set; } = string.Empty;
    [MaxLength(20)] public string Phone { get; set; } = string.Empty;
    [MaxLength(150)] public string Email { get; set; } = string.Empty;
    [MaxLength(120)] public string City { get; set; } = string.Empty;
}

public class Vendor : AuditableEntity
{
    [Key] public int VendorId { get; set; }
    [Required, MaxLength(200)] public string VendorName { get; set; } = string.Empty;
    [MaxLength(150)] public string ContactPerson { get; set; } = string.Empty;
    [MaxLength(20)] public string MobileNumber { get; set; } = string.Empty;
    [MaxLength(150)] public string EmailAddress { get; set; } = string.Empty;
    [MaxLength(400)] public string Address { get; set; } = string.Empty;
    [MaxLength(20)] public string GSTNumber { get; set; } = string.Empty;
    [MaxLength(20)] public string PANNumber { get; set; } = string.Empty;
    [MaxLength(200)] public string BankAccountDetails { get; set; } = string.Empty;
    [MaxLength(20)] public string IFSCCode { get; set; } = string.Empty;
    [MaxLength(20)] public string VendorType { get; set; } = "Both";
    [MaxLength(20)] public string Status { get; set; } = "Active";
}

public class GSTRate
{
    [Key] public int GSTRateId { get; set; }
    [Column(TypeName = "decimal(5,2)")] public decimal Percentage { get; set; }
    [MaxLength(100)] public string Label { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
}

public class ApplicationSetting : AuditableEntity
{
    [Key] public int SettingId { get; set; }
    [Required, MaxLength(80)] public string SettingKey { get; set; } = string.Empty;
    [Required, MaxLength(250)] public string SettingValue { get; set; } = string.Empty;
    [MaxLength(300)] public string Description { get; set; } = string.Empty;
}

public class Booking : AuditableEntity
{
    [Key] public int BookingId { get; set; }
    public int SerialNo { get; set; }
    [Required, MaxLength(40)] public string BookingNumber { get; set; } = string.Empty;
    public int? CustomerId { get; set; }
    public Customer? Customer { get; set; }
    [Required, MaxLength(180)] public string CustomerName { get; set; } = string.Empty;
    public DateOnly ShiftingDate { get; set; }
    [Required, MaxLength(200)] public string ShiftingFrom { get; set; } = string.Empty;
    [Required, MaxLength(200)] public string ShiftingTo { get; set; } = string.Empty;
    [Column(TypeName = "decimal(5,2)")] public decimal GSTPercentage { get; set; }
    [Required, MaxLength(10)] public string ShiftingType { get; set; } = "Local";
    [Column(TypeName = "decimal(18,2)")] public decimal TotalAmount { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal GSTAmount { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal TotalWithGST { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal? InsuranceAmount { get; set; }
    public int VendorId { get; set; }
    public Vendor? Vendor { get; set; }
    [MaxLength(500)] public string Remarks { get; set; } = string.Empty;
    public bool IsDeleted { get; set; } = false;
    public BookingFinancial? Financials { get; set; }
}

public class BookingFinancial : AuditableEntity
{
    [Key] public int BookingFinancialId { get; set; }
    public int BookingId { get; set; }
    public Booking? Booking { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal LocalShifting85 { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal LocalTDS1 { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal LocalNetPayable { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal LineShifting80 { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal LineTDS1 { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal LineNetPayable { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal PackyatraRevenue15 { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal PackyatraRevenue20 { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal GrossVendorShare { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal TDSAmount { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal NetVendorPayable { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal PackyatraRevenue { get; set; }
}

public class TokenPayment : AuditableEntity
{
    [Key] public int TokenPaymentId { get; set; }
    public int BookingId { get; set; }
    public Booking? Booking { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal ActualAmountReceived { get; set; }
    public DateOnly PaymentDate { get; set; }
    [MaxLength(30)] public string PaymentMode { get; set; } = "UPI";
    [MaxLength(120)] public string TransactionReference { get; set; } = string.Empty;
    [MaxLength(300)] public string Remarks { get; set; } = string.Empty;
}

public class TokenRefund : AuditableEntity
{
    [Key] public int TokenRefundId { get; set; }
    public int BookingId { get; set; }
    public Booking? Booking { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal RefundAmount { get; set; }
    public DateOnly RefundDate { get; set; }
    [MaxLength(30)] public string PaymentMode { get; set; } = "UPI";
    [MaxLength(120)] public string TransactionReference { get; set; } = string.Empty;
    [MaxLength(300)] public string Remarks { get; set; } = string.Empty;
}

public class VendorPayment : AuditableEntity
{
    [Key] public int VendorPaymentId { get; set; }
    public int BookingId { get; set; }
    public Booking? Booking { get; set; }
    public int VendorId { get; set; }
    public Vendor? Vendor { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal GrossVendorShare { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal TDSAmount { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal NetPayable { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal AmountPaid { get; set; }
    public bool IsAuthorizedAdjustment { get; set; } = false;
    public DateOnly PaymentDate { get; set; }
    [MaxLength(30)] public string PaymentMode { get; set; } = "NEFT";
    [MaxLength(120)] public string TransactionReference { get; set; } = string.Empty;
    [MaxLength(30)] public string PaymentStatus { get; set; } = "Pending";
    [MaxLength(300)] public string Remarks { get; set; } = string.Empty;
}

public class TDSRecord : AuditableEntity
{
    [Key] public int TDSRecordId { get; set; }
    public int BookingId { get; set; }
    public Booking? Booking { get; set; }
    public int VendorId { get; set; }
    public Vendor? Vendor { get; set; }
    [MaxLength(10)] public string ShiftingType { get; set; } = "Local";
    [Column(TypeName = "decimal(18,2)")] public decimal GrossVendorShare { get; set; }
    [Column(TypeName = "decimal(5,2)")] public decimal TDSPercentage { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal TDSAmount { get; set; }
    [MaxLength(15)] public string FinancialYear { get; set; } = string.Empty;
    [MaxLength(40)] public string PaymentStatus { get; set; } = "Accrued";
    public DateOnly? DepositedDate { get; set; }
    [MaxLength(120)] public string ChallanNumber { get; set; } = string.Empty;
}

public class GSTRemittance
{
    [Key] public int GSTRemittanceId { get; set; }
    [Required, MaxLength(7)] public string PeriodMonth { get; set; } = string.Empty;
    [Column(TypeName = "decimal(5,2)")] public decimal GSTPercentage { get; set; }
    [Column(TypeName = "decimal(18,2)")] public decimal AmountDeposited { get; set; }
    public DateOnly DepositedDate { get; set; }
    [MaxLength(120)] public string ChallanReference { get; set; } = string.Empty;
    [MaxLength(300)] public string Remarks { get; set; } = string.Empty;
    public DateTime CreatedDate { get; set; } = DateTime.UtcNow;
    [MaxLength(150)] public string CreatedBy { get; set; } = "system";
}

public class OtherExpense : AuditableEntity
{
    [Key] public int OtherExpenseId { get; set; }
    public DateOnly ExpenseDate { get; set; }
    [Required, MaxLength(100)] public string Category { get; set; } = "Miscellaneous";
    [Required, MaxLength(250)] public string Title { get; set; } = string.Empty;
    [Column(TypeName = "decimal(18,2)")] public decimal Amount { get; set; }
    [Required, MaxLength(30)] public string PaymentMode { get; set; } = "UPI";
    [MaxLength(150)] public string PaidTo { get; set; } = string.Empty;
    [MaxLength(120)] public string ReferenceNumber { get; set; } = string.Empty;
    [MaxLength(500)] public string Remarks { get; set; } = string.Empty;
    public bool IsDeleted { get; set; } = false;
}

public class AuditLog
{
    [Key] public long AuditLogId { get; set; }
    [MaxLength(60)] public string EntityType { get; set; } = string.Empty;
    [MaxLength(60)] public string EntityId { get; set; } = string.Empty;
    [MaxLength(40)] public string Action { get; set; } = string.Empty;
    [MaxLength(150)] public string ActorEmail { get; set; } = string.Empty;
    [MaxLength(40)] public string ActorRole { get; set; } = string.Empty;
    [MaxLength(500)] public string Details { get; set; } = string.Empty;
    public DateTime CreatedDate { get; set; } = DateTime.UtcNow;
}
