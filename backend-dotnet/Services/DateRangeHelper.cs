using System.Globalization;

namespace PackYatra.Api.Services;

public static class DateRangeHelper
{
    public static (DateOnly? StartDate, DateOnly? EndDate) ResolveDateRange(
        string? preset,
        string? fromDateRaw,
        string? toDateRaw)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        switch (preset)
        {
            case "today":
                return (today, today);
            case "week":
            {
                var diff = ((int)today.DayOfWeek + 6) % 7; // Monday start
                var monday = today.AddDays(-diff);
                return (monday, monday.AddDays(6));
            }
            case "month":
                return (new DateOnly(today.Year, today.Month, 1), today);
            case "prevMonth":
            {
                var firstPrev = new DateOnly(today.Year, today.Month, 1).AddMonths(-1);
                var lastPrev = new DateOnly(firstPrev.Year, firstPrev.Month, DateTime.DaysInMonth(firstPrev.Year, firstPrev.Month));
                return (firstPrev, lastPrev);
            }
            case "fy":
            {
                var fyStartYear = today.Month >= 4 ? today.Year : today.Year - 1;
                return (new DateOnly(fyStartYear, 4, 1), new DateOnly(fyStartYear + 1, 3, 31));
            }
            case "custom":
                return (TryParseDate(fromDateRaw), TryParseDate(toDateRaw));
            default:
                return (null, null);
        }
    }

    public static DateOnly? TryParseDate(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var s = raw.Trim();
        if (DateOnly.TryParseExact(s, ["yyyy-MM-dd", "dd-MM-yyyy", "dd/MM/yyyy", "MM/dd/yyyy"],
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
        {
            return d;
        }
        if (DateOnly.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.None, out d))
        {
            return d;
        }
        if (DateTime.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var dt))
        {
            return DateOnly.FromDateTime(dt);
        }
        return null;
    }
}
