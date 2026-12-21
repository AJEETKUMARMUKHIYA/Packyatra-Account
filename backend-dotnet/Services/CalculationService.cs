using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Data;
using PackYatra.Api.DTOs;

namespace PackYatra.Api.Services;

public interface ICalculationService
{
    CalculationResultDto Calculate(CalculationPreviewRequest request, CalculationSettingsConfig? settings = null);
    Task<CalculationSettingsConfig> LoadSettingsAsync(PackYatraDbContext db, CancellationToken ct = default);
}

public class CalculationSettingsConfig
{
    public decimal LocalVendorSharePct { get; init; } = 85m;
    public decimal LocalTdsPct { get; init; } = 1m;
    public decimal LocalPackyatraPct { get; init; } = 15m;
    public decimal LineVendorSharePct { get; init; } = 80m;
    public decimal LineTdsPct { get; init; } = 1m;
    public decimal LinePackyatraPct { get; init; } = 20m;
    public decimal[] AllowedGstRates { get; init; } = [0m, 5m, 10m, 18m];
}

public class CalculationService : ICalculationService
{
    private static decimal Round2(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    public async Task<CalculationSettingsConfig> LoadSettingsAsync(PackYatraDbContext db, CancellationToken ct = default)
    {
        var rows = await db.ApplicationSettings.ToListAsync(ct);
        var map = rows.ToDictionary(r => r.SettingKey, r => r.SettingValue);
        decimal ParsePct(string key, decimal fallback) =>
            map.TryGetValue(key, out var raw) && decimal.TryParse(raw, out var val) ? val : fallback;

        var gstRates = map.TryGetValue("GST_RATES", out var gstRaw)
            ? gstRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(s => decimal.TryParse(s, out var v) ? v : -1m)
                .Where(v => v >= 0m)
                .ToArray()
            : [0m, 5m, 10m, 18m];

        return new CalculationSettingsConfig
        {
            LocalVendorSharePct = ParsePct("LOCAL_VENDOR_SHARE_PCT", 85m),
            LocalTdsPct = ParsePct("LOCAL_TDS_PCT", 1m),
            LocalPackyatraPct = ParsePct("LOCAL_PACKYATRA_PCT", 15m),
            LineVendorSharePct = ParsePct("LINE_VENDOR_SHARE_PCT", 80m),
            LineTdsPct = ParsePct("LINE_TDS_PCT", 1m),
            LinePackyatraPct = ParsePct("LINE_PACKYATRA_PCT", 20m),
            AllowedGstRates = gstRates.Length > 0 ? gstRates : [0m, 5m, 10m, 18m]
        };
    }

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

        decimal local85 = 0m, localTds = 0m, localNet = 0m, line80 = 0m, lineTds = 0m, lineNet = 0m, py15 = 0m, py20 = 0m;
        decimal grossShare, tdsPct, tdsAmt, pyRev;

        if (request.ShiftingType == "Local")
        {
            local85 = Round2(baseAmt * cfg.LocalVendorSharePct / 100m);
            localTds = Round2(local85 * cfg.LocalTdsPct / 100m);
            localNet = Round2(local85 - localTds);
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
            lineNet = Round2(line80 - lineTds);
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
            request.ShiftingType,
            local85, localTds, localNet, line80, lineTds, lineNet, py15, py20,
            grossShare, tdsPct, tdsAmt, netPayable, pyRev, fy
        );
    }
}
