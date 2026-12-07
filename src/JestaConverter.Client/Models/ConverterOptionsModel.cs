using System.Globalization;
using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Models;

/// <summary>
/// Resize dimension handling mode for image conversions.
/// </summary>
public enum ResizeFitMode
{
    KeepAspectRatio,
    Exact
}

/// <summary>
/// Category-aware conversion options and validation logic for the converter workbench.
/// </summary>
public sealed class ConverterOptionsModel
{
    private static readonly char[] InvalidExcelSheetChars = ['\\', '/', '?', '*', '[', ']', ':'];

    public int Quality { get; set; } = 85;
    public bool StripMetadata { get; set; }
    public bool ResizeEnabled { get; set; }
    public string ResizeWidthText { get; set; } = string.Empty;
    public string ResizeHeightText { get; set; } = string.Empty;
    public ResizeFitMode FitMode { get; set; } = ResizeFitMode.KeepAspectRatio;
    public bool KeepSourceFormat { get; set; }

    public string? SheetName { get; set; }
    public bool FirstRowHeaders { get; set; } = true;
    public bool PrettyJson { get; set; } = true;
    public string OutputSheetName { get; set; } = string.Empty;

    public string PageSize { get; set; } = "a4";
    public int PdfScale { get; set; } = 2;

    /// <summary>
    /// Applies persisted user defaults from <see cref="AppSettings"/>.
    /// </summary>
    public void ApplyDefaults(AppSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);

        Quality = Math.Clamp(settings.DefaultQuality, 1, 100);
        StripMetadata = settings.StripMetadataByDefault;
        FirstRowHeaders = settings.FirstRowHeadersByDefault;
        PrettyJson = settings.PrettyJsonByDefault;
        PageSize = string.Equals(settings.DefaultDocumentPageSize, "letter", StringComparison.OrdinalIgnoreCase)
            ? "letter"
            : "a4";
        PdfScale = Math.Clamp(settings.DefaultPdfScale, 1, 3);
    }

    /// <summary>
    /// Resets transient per-queue options back to defaults, preserving single-item dimensions when available.
    /// </summary>
    public void Reset(AppSettings defaults, ConverterQueueItemModel? singleItem)
    {
        ApplyDefaults(defaults);
        ResizeEnabled = false;
        FitMode = ResizeFitMode.KeepAspectRatio;
        KeepSourceFormat = false;
        ResizeWidthText = singleItem?.SourceWidth is > 0 ? singleItem.SourceWidth.Value.ToString(CultureInfo.InvariantCulture) : string.Empty;
        ResizeHeightText = singleItem?.SourceHeight is > 0 ? singleItem.SourceHeight.Value.ToString(CultureInfo.InvariantCulture) : string.Empty;
        SheetName = singleItem?.Inspection?.ActiveSheet;
        OutputSheetName = string.Empty;

        if (singleItem is { Category: ConversionCategory.Document } &&
            singleItem.SourceFormatId is "png" or "jpeg")
        {
            PageSize = "fit";
        }
    }

    public static int? ParsePositiveInt(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        var trimmed = raw.Trim();
        foreach (var ch in trimmed)
        {
            if (ch is < '0' or > '9')
            {
                return null;
            }
        }

        return int.TryParse(trimmed, NumberStyles.None, CultureInfo.InvariantCulture, out var value) && value > 0
            ? value
            : null;
    }

    public string? GetQualityError()
    {
        if (Quality is < 1 or > 100)
        {
            return "Quality must be a whole number between 1 and 100.";
        }

        return null;
    }

    public string? GetPdfScaleError()
    {
        if (PdfScale is < 1 or > 3)
        {
            return "PDF render scale must be between 1 and 3.";
        }

        return null;
    }

    public string? GetOutputSheetNameError()
    {
        if (string.IsNullOrWhiteSpace(OutputSheetName))
        {
            return null;
        }

        var trimmed = OutputSheetName.Trim();
        if (trimmed.Length > 31)
        {
            return "Worksheet name cannot exceed 31 characters.";
        }

        if (trimmed.IndexOfAny(InvalidExcelSheetChars) >= 0)
        {
            return "Worksheet name cannot contain \\ / ? * [ ] or :.";
        }

        return null;
    }

    public string? GetResizeError(ClientLimits? limits, bool isBatch, bool isImageCategory)
    {
        if (!isImageCategory || !ResizeEnabled)
        {
            return null;
        }

        var maxDimension = limits?.MaxImageDimension > 0 ? limits.MaxImageDimension : 16384;
        var maxPixels = limits?.MaxImagePixels > 0 ? limits.MaxImagePixels : 100_000_000L;

        var rawW = ResizeWidthText.Trim();
        var rawH = ResizeHeightText.Trim();
        var w = ParsePositiveInt(rawW);
        var h = ParsePositiveInt(rawH);

        if (rawW.Length > 0 && w is null)
        {
            return "Width must be a positive whole number.";
        }

        if (rawH.Length > 0 && h is null)
        {
            return "Height must be a positive whole number.";
        }

        if (isBatch || FitMode == ResizeFitMode.KeepAspectRatio)
        {
            if (w is null && h is null)
            {
                return "Enter a target width, height, or both.";
            }
        }
        else if (w is null || h is null)
        {
            return "Enter positive whole pixel dimensions for both width and height in Exact mode.";
        }

        if ((w is not null && w.Value > maxDimension) || (h is not null && h.Value > maxDimension))
        {
            return $"Dimensions cannot exceed {maxDimension:N0} px per side.";
        }

        if (w is not null && h is not null && (long)w.Value * h.Value > maxPixels)
        {
            return "Target dimensions exceed the 100 megapixel browser safety limit.";
        }

        return null;
    }

    public bool HasValidationErrors(
        ClientLimits? limits,
        ConversionCategory category,
        bool isBatch,
        bool hasLossyImageTarget,
        bool hasPdfToImages,
        bool hasXlsxTarget)
    {
        if (category == ConversionCategory.Image)
        {
            if (hasLossyImageTarget && GetQualityError() is not null)
            {
                return true;
            }

            if (GetResizeError(limits, isBatch, isImageCategory: true) is not null)
            {
                return true;
            }
        }
        else if (category == ConversionCategory.Document)
        {
            if (hasPdfToImages && GetPdfScaleError() is not null)
            {
                return true;
            }
        }
        else if (category == ConversionCategory.Spreadsheet)
        {
            if (hasXlsxTarget && GetOutputSheetNameError() is not null)
            {
                return true;
            }
        }

        return false;
    }

    public void UpdateWidth(string value, ConverterQueueItemModel? singleItem)
    {
        ResizeWidthText = value;
        if (FitMode != ResizeFitMode.KeepAspectRatio ||
            singleItem?.SourceWidth is not > 0 ||
            singleItem.SourceHeight is not > 0)
        {
            return;
        }

        var parsedW = ParsePositiveInt(value);
        if (parsedW is not null)
        {
            var computedH = Math.Max(1, (int)Math.Round(parsedW.Value * (double)singleItem.SourceHeight.Value / singleItem.SourceWidth.Value));
            ResizeHeightText = computedH.ToString(CultureInfo.InvariantCulture);
        }
    }

    public void UpdateHeight(string value, ConverterQueueItemModel? singleItem)
    {
        ResizeHeightText = value;
        if (FitMode != ResizeFitMode.KeepAspectRatio ||
            singleItem?.SourceWidth is not > 0 ||
            singleItem.SourceHeight is not > 0)
        {
            return;
        }

        var parsedH = ParsePositiveInt(value);
        if (parsedH is not null)
        {
            var computedW = Math.Max(1, (int)Math.Round(parsedH.Value * (double)singleItem.SourceWidth.Value / singleItem.SourceHeight.Value));
            ResizeWidthText = computedW.ToString(CultureInfo.InvariantCulture);
        }
    }

    public bool HasResizeChangeForItem(ConverterQueueItemModel item, ClientLimits? limits, bool isBatch)
    {
        if (item.Category != ConversionCategory.Image ||
            !ResizeEnabled ||
            GetResizeError(limits, isBatch, isImageCategory: true) is not null)
        {
            return false;
        }

        var resolved = ResolveResizeDimensions(item);
        if (resolved is null)
        {
            return false;
        }

        if (resolved.Width is not null && resolved.Height is not null)
        {
            return resolved.Width != item.SourceWidth || resolved.Height != item.SourceHeight;
        }

        if (resolved.Width is not null)
        {
            return resolved.Width != item.SourceWidth;
        }

        return resolved.Height is not null && resolved.Height != item.SourceHeight;
    }

    public ClientResizeOptions? ResolveResizeDimensions(ConverterQueueItemModel item)
    {
        if (!ResizeEnabled)
        {
            return null;
        }

        var w = ParsePositiveInt(ResizeWidthText);
        var h = ParsePositiveInt(ResizeHeightText);
        if (w is null && h is null)
        {
            return null;
        }

        if (FitMode == ResizeFitMode.KeepAspectRatio &&
            w is not null &&
            h is not null &&
            item.SourceWidth is > 0 &&
            item.SourceHeight is > 0)
        {
            var scale = Math.Min(w.Value / (double)item.SourceWidth.Value, h.Value / (double)item.SourceHeight.Value);
            var fitW = Math.Max(1, (int)Math.Round(item.SourceWidth.Value * scale));
            var fitH = Math.Max(1, (int)Math.Round(item.SourceHeight.Value * scale));
            return new ClientResizeOptions { Width = fitW, Height = fitH };
        }

        return new ClientResizeOptions { Width = w, Height = h };
    }

    public bool HasActiveImageTransform(
        ConverterQueueItemModel item,
        ClientFormatDescriptor? target,
        ClientLimits? limits,
        bool isBatch)
    {
        if (item.Category != ConversionCategory.Image || target is null)
        {
            return false;
        }

        return target.Lossy || StripMetadata || HasResizeChangeForItem(item, limits, isBatch);
    }

    public ClientConversionOptions BuildConversionOptions(
        ConverterQueueItemModel item,
        ClientFormatDescriptor target,
        ClientLimits? limits,
        bool isBatch)
    {
        if (item.Category == ConversionCategory.Document)
        {
            return new ClientConversionOptions
            {
                PageSize = PageSize,
                Scale = Math.Clamp(PdfScale, 1, 3),
                Quality = target.Lossy ? Math.Clamp(Quality, 1, 100) : null
            };
        }

        if (item.Category == ConversionCategory.Spreadsheet)
        {
            string? selectedSheet = null;
            if (!string.IsNullOrWhiteSpace(SheetName) &&
                item.Inspection?.Sheets is not null &&
                item.Inspection.Sheets.Contains(SheetName, StringComparer.Ordinal))
            {
                selectedSheet = SheetName;
            }

            return new ClientConversionOptions
            {
                SheetName = selectedSheet,
                FirstRowHeaders = FirstRowHeaders,
                PrettyJson = PrettyJson,
                OutputSheetName = string.IsNullOrWhiteSpace(OutputSheetName) ? null : OutputSheetName.Trim()
            };
        }

        return new ClientConversionOptions
        {
            Quality = target.Lossy ? Math.Clamp(Quality, 1, 100) : null,
            Resize = HasResizeChangeForItem(item, limits, isBatch) ? ResolveResizeDimensions(item) : null,
            StripMetadata = StripMetadata
        };
    }

    public int CountActiveOverrides(
        AppSettings defaults,
        ConversionCategory category,
        bool hasLossyImageTarget,
        bool hasPdfTarget,
        bool hasPdfToImages,
        bool hasJsonTarget,
        bool hasXlsxTarget)
    {
        var count = 0;

        if (category == ConversionCategory.Image)
        {
            if (hasLossyImageTarget && Quality != defaults.DefaultQuality) count++;
            if (ResizeEnabled) count++;
            if (StripMetadata != defaults.StripMetadataByDefault) count++;
        }
        else if (category == ConversionCategory.Spreadsheet)
        {
            if (hasJsonTarget && FirstRowHeaders != defaults.FirstRowHeadersByDefault) count++;
            if (hasJsonTarget && PrettyJson != defaults.PrettyJsonByDefault) count++;
            if (hasXlsxTarget && !string.IsNullOrWhiteSpace(OutputSheetName)) count++;
        }
        else if (category == ConversionCategory.Document)
        {
            if (hasPdfTarget && !string.Equals(PageSize, defaults.DefaultDocumentPageSize, StringComparison.OrdinalIgnoreCase)) count++;
            if (hasPdfToImages && PdfScale != defaults.DefaultPdfScale) count++;
        }

        return count;
    }
}
