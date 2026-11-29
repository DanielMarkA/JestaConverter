using System.Globalization;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Models;

namespace JestaConverter.Web.Components.Shared;

public static class FormatDisplayHelper
{
    public static string GetCategoryDisplayName(ConversionCategory category) =>
        category switch
        {
            ConversionCategory.Image => "Images",
            ConversionCategory.Document => "Documents",
            ConversionCategory.Spreadsheet => "Spreadsheets",
            ConversionCategory.Archive => "Archives",
            ConversionCategory.Audio => "Audio",
            ConversionCategory.Video => "Video",
            _ => category.ToString()
        };

    public static string FormatTimestamp(DateTimeOffset utcTimestamp) =>
        utcTimestamp.ToLocalTime().ToString("HH:mm:ss", CultureInfo.InvariantCulture);
    public static string FormatBytes(long bytes)
    {
        if (bytes < 0)
        {
            return "0 B";
        }

        const double kb = 1024d;
        const double mb = kb * 1024d;

        if (bytes >= mb)
        {
            return $"{(bytes / mb).ToString("0.00", CultureInfo.InvariantCulture)} MB";
        }

        if (bytes >= kb)
        {
            double value = bytes / kb;
            string pattern = value >= 100d ? "0" : "0.0";
            return $"{value.ToString(pattern, CultureInfo.InvariantCulture)} KB";
        }

        return $"{bytes.ToString(CultureInfo.InvariantCulture)} B";
    }

    public static string FormatDimensions(int? width, int? height)
    {
        if (width is > 0 && height is > 0)
        {
            return $"{width.Value} × {height.Value} px";
        }

        return "—";
    }

    public static string FormatDuration(TimeSpan? duration)
    {
        if (duration is null)
        {
            return string.Empty;
        }

        double ms = Math.Max(1d, duration.Value.TotalMilliseconds);
        if (ms < 1000d)
        {
            return $"{Math.Round(ms).ToString("0", CultureInfo.InvariantCulture)} ms";
        }

        return $"{(ms / 1000d).ToString("0.00", CultureInfo.InvariantCulture)} s";
    }

    public static string GetFormatDetail(SupportedFormat format)
    {
        string detail = format.Id.ToLowerInvariant() switch
        {
            "png" => "Lossless",
            "jpeg" => "Quality 85",
            "webp" => "Quality 80",
            "bmp" => "Uncompressed",
            _ => format.Category.ToString()
        };

        return $"{format.Extension} · {detail}";
    }

    public static SizeDeltaSummary ComputeDelta(long sourceBytes, long outputBytes)
    {
        if (sourceBytes <= 0)
        {
            return new SizeDeltaSummary(0d, 100d, "0%", "Size unchanged", IsReduction: false, IsIncrease: false);
        }

        long diff = outputBytes - sourceBytes;
        double pct = (diff / (double)sourceBytes) * 100d;
        double ratioBar = Math.Clamp((outputBytes / (double)sourceBytes) * 100d, 4d, 100d);

        if (diff < 0)
        {
            double savedPct = Math.Abs(pct);
            string badge = $"Saved {savedPct.ToString("0.0", CultureInfo.InvariantCulture)}%";
            string summary = $"{FormatBytes(Math.Abs(diff))} smaller (−{savedPct.ToString("0.0", CultureInfo.InvariantCulture)}%)";
            return new SizeDeltaSummary(pct, ratioBar, badge, summary, IsReduction: true, IsIncrease: false);
        }

        if (diff > 0)
        {
            string badge = $"+{pct.ToString("0.0", CultureInfo.InvariantCulture)}%";
            string summary = $"{FormatBytes(diff)} larger (+{pct.ToString("0.0", CultureInfo.InvariantCulture)}%)";
            return new SizeDeltaSummary(pct, 100d, badge, summary, IsReduction: false, IsIncrease: true);
        }

        return new SizeDeltaSummary(0d, 100d, "0.0%", "Same file size", IsReduction: false, IsIncrease: false);
    }

    public sealed record SizeDeltaSummary(
        double PercentChange,
        double BarPercent,
        string BadgeLabel,
        string DetailText,
        bool IsReduction,
        bool IsIncrease);
}
