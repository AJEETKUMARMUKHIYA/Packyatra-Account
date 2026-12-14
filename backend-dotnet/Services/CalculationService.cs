using PackYatra.Api.DTOs;

namespace PackYatra.Api.Services;

public interface ICalculationService
{
    CalculationResultDto Calculate(CalculationPreviewRequest request, CalculationSettingsConfig? settings = null);
}

public class CalculationSettingsConfig
{
    public decimal TokenPercentage { get; init; } = 10m;
    public decimal LocalVendorSharePct { get; init; } = 85m;
    public decimal LocalTdsPct { get; init; } = 1m;
    public decimal LocalPackyatraPct { get; init; } = 15m;
    public decimal LineVendorSharePct { get; init; } = 80m;
    public decimal LineTdsPct { get; init; } = 1m;
    public decimal LinePackyatraPct { get; init; } = 20m;
    public decimal[] AllowedGstRates { get; init; } = [0m, 10m, 18m];
}

public class CalculationService : ICalculationService
{
    private static decimal Round2(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    public CalculationResultDto Calculate(CalculationPreviewRequest request, CalculationSettingsConfig? settings = null)
    {
        var cfg = settings ?? new CalculationSettingsConfig();
        if (request.TotalAmount <= 0)
            throw new ArgumentException("Total Amount must be greater than zero.");
        if (!cfg.AllowedGstRates.Contains(request.GSTPercentage))
            throw new ArgumentException($"GST Percentage {request.GSTPercentage}% is not permitted.");
        if (request.ShiftingType != "Local" && request.ShiftingType != "Line")
            throw new ArgumentException("ShiftingType must be 'Local' or 'Line'.");

        var baseAmt = Round2(request.TotalAmount);
        var gstAmt = Round2(baseAmt * request.GSTPercentage / 100m);
        var totalWithGst = Round2(baseAmt + gstAmt);
        var tokenAmt = Round2(baseAmt * cfg.TokenPercentage / 100m);

        decimal local85 = 0m, localTds = 0m, line80 = 0m, lineTds = 0m, py15 = 0m, py20 = 0m;
        decimal grossShare, tdsPct, tdsAmt, pyRev;

        if (request.ShiftingType == "Local")
        {
            local85 = Round2(baseAmt * cfg.LocalVendorSharePct / 100m);
            localTds = Round2(local85 * cfg.LocalTdsPct / 100m);
            py15 = Round2(baseAmt * cfg.LocalPackyatraPct / 100m);
            grossShare = local85;
            tdsPct = cfg.LocalTdsPct;
            tdsAmt = localTds;
            pyRev = py15;
        }
        else
        {
            line80 = Round2(baseAmt * cfg.LineVendorSharePct / 100m);
            lineTds = Round2(line80 * cfg.LineTdsPct / 100m);
            py20 = Round2(baseAmt * cfg.LinePackyatraPct / 100m);
            grossShare = line80;
            tdsPct = cfg.LineTdsPct;
            tdsAmt = lineTds;
            pyRev = py20;
        }

        var netPayable = Round2(grossShare - tdsAmt);
        var dt = request.ShiftingDate ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var fyStart = dt.Month >= 4 ? dt.Year : dt.Year - 1;
        var fy = $"{fyStart}-{(fyStart + 1) % 100:D2}";

        return new CalculationResultDto(
            baseAmt, request.GSTPercentage, gstAmt, totalWithGst,
            cfg.TokenPercentage, tokenAmt, request.ShiftingType,
            local85, localTds, line80, lineTds, py15, py20,
            grossShare, tdsPct, tdsAmt, netPayable, pyRev, fy
        );
    }
}
