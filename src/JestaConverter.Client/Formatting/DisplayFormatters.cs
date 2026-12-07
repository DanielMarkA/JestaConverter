using System.Globalization;

namespace JestaConverter.Client.Formatting;

/// <summary>
/// Reusable human-readable formatting helpers for file sizes, durations, deltas, and timestamps.
/// </summary>
public static class DisplayFormatters
{
    /// <summary>
    /// Formats a byte count into a human-readable string (B, KB, MB, GB).
    /// </summary>
    public static string FormatBytes(long? bytes)
    {
        if (bytes is null or < 0)
        {
            return "—";
        }

        var value = bytes.Value;
        if (value < 1024)
        {
            return $"{value} B";
        }

        double kb = value / 1024.0;
        if (kb < 1024)
        {
            return kb < 10
                ? $"{kb.ToString("0.00", CultureInfo.InvariantCulture)} KB"
                : $"{kb.ToString("0.0", CultureInfo.InvariantCulture)} KB";
        }

        double mb = kb / 1024.0;
        if (mb < 1024)
        {
            return mb < 10
                ? $"{mb.ToString("0.00", CultureInfo.InvariantCulture)} MB"
                : $"{mb.ToString("0.0", CultureInfo.InvariantCulture)} MB";
        }

        double gb = mb / 1024.0;
        return $"{gb.ToString("0.00", CultureInfo.InvariantCulture)} GB";
    }

    /// <summary>
    /// Formats a duration in milliseconds into a concise ms or seconds string.
    /// </summary>
    public static string FormatDuration(double? milliseconds)
    {
        if (milliseconds is null || double.IsNaN(milliseconds.Value) || double.IsInfinity(milliseconds.Value) || milliseconds.Value < 0)
        {
            return string.Empty;
        }

        var ms = milliseconds.Value;
        if (ms < 1000)
        {
            return $"{Math.Round(ms).ToString(CultureInfo.InvariantCulture)} ms";
        }

        return $"{(ms / 1000.0).ToString("0.00", CultureInfo.InvariantCulture)} s";
    }

    /// <summary>
    /// Formats a Unix-millisecond timestamp into local time (or date + time if from a prior day).
    /// </summary>
    public static string FormatTimestamp(long createdAtMs)
    {
        if (createdAtMs <= 0)
        {
            return "—";
        }

        try
        {
            var local = DateTimeOffset.FromUnixTimeMilliseconds(createdAtMs).ToLocalTime();
            var today = DateTimeOffset.Now.Date;
            return local.Date == today
                ? local.ToString("HH:mm:ss", CultureInfo.CurrentCulture)
                : local.ToString("MMM d, HH:mm", CultureInfo.CurrentCulture);
        }
        catch (ArgumentOutOfRangeException)
        {
            return "—";
        }
    }

    /// <summary>
    /// Computes a human-readable size delta label and CSS modifier class between source and output byte counts.
    /// </summary>
    public static SizeDelta? ComputeSizeDelta(long? sourceBytes, long? outputBytes)
    {
        if (sourceBytes is null or <= 0 || outputBytes is null or < 0)
        {
            return null;
        }

        long diff = outputBytes.Value - sourceBytes.Value;
        int pct = (int)Math.Round((Math.Abs(diff) / (double)sourceBytes.Value) * 100.0);

        if (diff < 0)
        {
            return new SizeDelta($"-{pct}% smaller", "jc-size-delta-down");
        }

        if (diff > 0)
        {
            return new SizeDelta($"+{pct}% larger", "jc-size-delta-up");
        }

        return new SizeDelta("Same size", "jc-size-delta-same");
    }

    /// <summary>
    /// Computes byte-delta meter fill percentage, direction flags, and descriptive detail text for the inspector footer.
    /// </summary>
    public static InspectorMeterInfo? ComputeInspectorMeter(long? sourceBytes, long? outputBytes)
    {
        if (sourceBytes is null or <= 0 || outputBytes is null or < 0)
        {
            return null;
        }

        long diff = outputBytes.Value - sourceBytes.Value;
        int pct = (int)Math.Round((Math.Abs(diff) / (double)sourceBytes.Value) * 100.0);
        bool isReduction = diff < 0;
        bool isIncrease = diff > 0;
        int barPercent = Math.Clamp((int)Math.Round((outputBytes.Value / (double)sourceBytes.Value) * 100.0), 4, 100);

        string detailText = isReduction
            ? $"Saved {FormatBytes(Math.Abs(diff))} (-{pct}%)"
            : isIncrease
                ? $"Larger by {FormatBytes(diff)} (+{pct}%)"
                : "Output matches source size";

        return new InspectorMeterInfo(barPercent, isReduction, isIncrease, detailText);
    }
}

/// <summary>
/// Represents a formatted size comparison label and its associated CSS modifier class.
/// </summary>
public sealed record SizeDelta(string Label, string CssClass);

/// <summary>
/// Represents byte-delta meter progress and descriptive text for the converter inspector.
/// </summary>
public sealed record InspectorMeterInfo(
    int BarPercent,
    bool IsReduction,
    bool IsIncrease,
    string DetailText);
