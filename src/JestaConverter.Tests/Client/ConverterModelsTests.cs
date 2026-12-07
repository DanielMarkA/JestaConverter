using JestaConverter.Client.Formatting;
using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;

namespace JestaConverter.Tests.Client;

public class ConverterModelsTests
{
    private static readonly ClientLimits DefaultLimits = new()
    {
        MaxFileSizeBytes = 50L * 1024 * 1024,
        MaxFileSizeLabel = "50 MB",
        MaxImageDimension = 16384,
        MaxImagePixels = 100_000_000L,
        MaxBatchFiles = 50,
        DefaultQuality = 85
    };

    [Fact]
    public void ConverterOptionsModel_ApplyDefaultsAndReset_PopulatesExpectedValues()
    {
        var settings = new AppSettings
        {
            DefaultQuality = 92,
            StripMetadataByDefault = true,
            DefaultDocumentPageSize = "letter",
            DefaultPdfScale = 3,
            FirstRowHeadersByDefault = false,
            PrettyJsonByDefault = false
        };

        var options = new ConverterOptionsModel();
        options.ApplyDefaults(settings);

        Assert.Equal(92, options.Quality);
        Assert.True(options.StripMetadata);
        Assert.Equal("letter", options.PageSize);
        Assert.Equal(3, options.PdfScale);
        Assert.False(options.FirstRowHeaders);
        Assert.False(options.PrettyJson);

        var singleImage = new ConverterQueueItemModel(
            new ClientStagedFile { HandleId = "h1", Name = "photo.png", SizeBytes = 1024 },
            ConversionCategory.Image)
        {
            SourceFormatId = "png",
            SourceWidth = 1920,
            SourceHeight = 1080
        };

        options.ResizeEnabled = true;
        options.Reset(settings, singleImage);

        Assert.False(options.ResizeEnabled);
        Assert.Equal("1920", options.ResizeWidthText);
        Assert.Equal("1080", options.ResizeHeightText);
        Assert.Equal(92, options.Quality);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(101, false)]
    [InlineData(1, true)]
    [InlineData(85, true)]
    [InlineData(100, true)]
    public void ConverterOptionsModel_QualityValidation_EnforcesRange(int quality, bool isValid)
    {
        var options = new ConverterOptionsModel { Quality = quality };
        Assert.Equal(isValid, options.GetQualityError() is null);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(4, false)]
    [InlineData(1, true)]
    [InlineData(2, true)]
    [InlineData(3, true)]
    public void ConverterOptionsModel_PdfScaleValidation_EnforcesRange(int scale, bool isValid)
    {
        var options = new ConverterOptionsModel { PdfScale = scale };
        Assert.Equal(isValid, options.GetPdfScaleError() is null);
    }

    [Theory]
    [InlineData("", true)]
    [InlineData("Summary", true)]
    [InlineData("Bad/Sheet", false)]
    [InlineData("12345678901234567890123456789012", false)]
    public void ConverterOptionsModel_OutputSheetNameValidation_ChecksLengthAndCharacters(string name, bool isValid)
    {
        var options = new ConverterOptionsModel { OutputSheetName = name };
        Assert.Equal(isValid, options.GetOutputSheetNameError() is null);
    }

    [Fact]
    public void ConverterOptionsModel_ResizeValidationAndAspectLock_WorkAsExpected()
    {
        var single = new ConverterQueueItemModel(
            new ClientStagedFile { HandleId = "h1", Name = "photo.jpg", SizeBytes = 2048 },
            ConversionCategory.Image)
        {
            SourceFormatId = "jpeg",
            SourceWidth = 2000,
            SourceHeight = 1000
        };

        var options = new ConverterOptionsModel
        {
            ResizeEnabled = true,
            FitMode = ResizeFitMode.KeepAspectRatio
        };

        options.UpdateWidth("1000", single);
        Assert.Equal("500", options.ResizeHeightText);
        Assert.Null(options.GetResizeError(DefaultLimits, isBatch: false, isImageCategory: true));

        var resolvedFit = options.ResolveResizeDimensions(single);
        Assert.NotNull(resolvedFit);
        Assert.Equal(1000, resolvedFit!.Width);
        Assert.Equal(500, resolvedFit.Height);

        options.ResizeWidthText = "20000";
        Assert.NotNull(options.GetResizeError(DefaultLimits, isBatch: false, isImageCategory: true));

        options.ResizeWidthText = "12000";
        options.ResizeHeightText = "12000";
        Assert.NotNull(options.GetResizeError(DefaultLimits, isBatch: false, isImageCategory: true));

        options.FitMode = ResizeFitMode.Exact;
        options.ResizeWidthText = "800";
        options.ResizeHeightText = "";
        Assert.NotNull(options.GetResizeError(DefaultLimits, isBatch: false, isImageCategory: true));
    }

    [Fact]
    public void ConverterQueueItemModel_TracksOutputsAndResetsCleanly()
    {
        var item = new ConverterQueueItemModel(
            new ClientStagedFile { HandleId = "h-doc", Name = "slides.pdf", SizeBytes = 5000 },
            ConversionCategory.Document)
        {
            SourceFormatId = "pdf",
            SourceFormatDisplayName = "PDF",
            Status = QueueItemStatus.Completed,
            Inspection = new ClientFileInspectionResult { FormatId = "pdf", PageCount = 3 },
            Output = new ClientConversionOutput
            {
                OutputId = "out-1",
                FileName = "slides-page-1.png",
                SizeBytes = 1200,
                ExtraOutputs =
                [
                    new ClientExtraOutput { OutputId = "out-2", FileName = "slides-page-2.png", SizeBytes = 1300 },
                    new ClientExtraOutput { OutputId = "out-3", FileName = "slides-page-3.png", SizeBytes = 1400 }
                ]
            }
        };

        Assert.False(item.SupportsImagePreview);
        Assert.Equal(3, item.OutputCount);
        Assert.Equal(3900, item.TotalOutputBytes);
        Assert.Equal("3 pages", item.InspectionSummary);

        item.ResetOutputToQueued();
        Assert.Equal(QueueItemStatus.Queued, item.Status);
        Assert.Null(item.Output);
        Assert.Equal(0, item.OutputCount);
    }

    [Fact]
    public void DisplayFormatters_ComputeInspectorMeter_HandlesReductionAndIncrease()
    {
        var reduced = DisplayFormatters.ComputeInspectorMeter(1000, 400);
        Assert.NotNull(reduced);
        Assert.True(reduced!.IsReduction);
        Assert.False(reduced.IsIncrease);
        Assert.Equal(40, reduced.BarPercent);
        Assert.Contains("-60%", reduced.DetailText, StringComparison.Ordinal);

        var larger = DisplayFormatters.ComputeInspectorMeter(1000, 1500);
        Assert.NotNull(larger);
        Assert.False(larger!.IsReduction);
        Assert.True(larger.IsIncrease);
        Assert.Equal(100, larger.BarPercent);
        Assert.Contains("+50%", larger.DetailText, StringComparison.Ordinal);

        Assert.Null(DisplayFormatters.ComputeInspectorMeter(0, 100));
    }
}
