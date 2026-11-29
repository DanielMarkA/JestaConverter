
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Services;
using Xunit;

namespace JestaConverter.Tests.Services;

public class ConversionServiceTests
{
    private static SupportedFormat Png => new()
    {
        Id = "png",
        DisplayName = "PNG",
        Extension = ".png",
        MimeType = "image/png",
        Category = ConversionCategory.Image
    };

    private static SupportedFormat Jpeg => new()
    {
        Id = "jpeg",
        DisplayName = "JPEG",
        Extension = ".jpg",
        MimeType = "image/jpeg",
        Category = ConversionCategory.Image
    };

    private sealed class FakeConverter : IFileConverter
    {
        public string Name => "FakeConverter";

        public IReadOnlyCollection<SupportedFormat> SupportedFormats =>
            [Png, Jpeg];

        public bool CanConvert(
            SupportedFormat sourceFormat,
            SupportedFormat targetFormat)
        {
            return SupportedFormats.Any(format =>
                       format.Id == sourceFormat.Id)
                   && SupportedFormats.Any(format =>
                       format.Id == targetFormat.Id);
        }

        public Task<ConversionResult> ConvertAsync(
            ConversionRequest request,
            CancellationToken cancellationToken = default)
        {
            return Task.FromResult(new ConversionResult
            {
                RequestId = request.Id,
                Status = ConversionStatus.Completed,
                OutputFilePath = request.OutputFilePath,
                OutputFileName = Path.GetFileName(request.OutputFilePath),
                StartedAtUtc = DateTimeOffset.UtcNow,
                CompletedAtUtc = DateTimeOffset.UtcNow
            });
        }
    }

    [Fact]
    public void GetSupportedFormats_ShouldReturnUniqueFormats()
    {
        // Arrange
        var service = new ConversionService(
            [new FakeConverter(), new FakeConverter()]);

        // Act
        var formats = service.GetSupportedFormats();

        // Assert
        Assert.Equal(2, formats.Count);
    }

    [Fact]
    public void GetSupportedTargetFormats_ShouldReturnCompatibleFormats()
    {
        // Arrange
        var service = new ConversionService([new FakeConverter()]);

        // Act
        var formats = service.GetSupportedTargetFormats(Png);

        // Assert
        Assert.Single(formats);
        Assert.Contains(formats, format => format.Id == "jpeg");
        Assert.DoesNotContain(formats, format => format.Id == "png");
    }

    [Fact]
    public async Task ConvertAsync_ShouldUseMatchingConverter()
    {
        // Arrange
        var service = new ConversionService([new FakeConverter()]);

        var request = new ConversionRequest
        {
            SourceFilePath = "input.png",
            SourceFileName = "input.png",
            OutputFilePath = "output.jpg",
            SourceFormat = Png,
            TargetFormat = Jpeg
        };

        // Act
        ConversionResult result = await service.ConvertAsync(request);

        // Assert
        Assert.Equal(ConversionStatus.Completed, result.Status);
        Assert.Equal(request.Id, result.RequestId);
    }

    [Fact]
    public async Task ConvertAsync_ShouldFail_WhenNoConverterSupportsFormats()
    {
        // Arrange
        var service = new ConversionService([]);

        var request = new ConversionRequest
        {
            SourceFilePath = "input.png",
            SourceFileName = "input.png",
            OutputFilePath = "output.jpg",
            SourceFormat = Png,
            TargetFormat = Jpeg
        };

        // Act
        ConversionResult result = await service.ConvertAsync(request);

        // Assert
        Assert.Equal(ConversionStatus.Failed, result.Status);
        Assert.NotNull(result.ErrorMessage);
    }

    [Fact]
    public void GetRegisteredConverters_ShouldExposeCapabilitiesAndExcludeSameFormatPairs()
    {
        // Arrange
        var service = new ConversionService([new FakeConverter()]);

        // Act
        IReadOnlyCollection<ConverterInfo> converters = service.GetRegisteredConverters();

        // Assert
        ConverterInfo converter = Assert.Single(converters);
        Assert.Equal("FakeConverter", converter.Name);
        Assert.Equal(2, converter.SupportedFormats.Count);
        Assert.Equal(2, converter.SupportedPairs.Count);
        Assert.Contains(converter.SupportedPairs, pair => pair.Source.Id == "png" && pair.Target.Id == "jpeg");
        Assert.Contains(converter.SupportedPairs, pair => pair.Source.Id == "jpeg" && pair.Target.Id == "png");
        Assert.DoesNotContain(converter.SupportedPairs, pair => pair.Source.Id == pair.Target.Id);
    }
}
