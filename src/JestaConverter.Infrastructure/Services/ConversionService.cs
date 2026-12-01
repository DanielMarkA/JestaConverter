
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace JestaConverter.Infrastructure.Services;

public sealed class ConversionService : IConversionService
{
    private readonly IReadOnlyCollection<IFileConverter> _converters;
    private readonly ILogger<ConversionService> _logger;

    public ConversionService(
        IEnumerable<IFileConverter> converters,
        ILogger<ConversionService>? logger = null)
    {
        _converters = converters.ToArray();
        _logger = logger ?? NullLogger<ConversionService>.Instance;
    }

    public IReadOnlyCollection<ConverterInfo> GetRegisteredConverters()
    {
        return _converters
            .Select(converter =>
            {
                SupportedFormat[] formats = converter.SupportedFormats
                    .DistinctBy(format => format.Id, StringComparer.OrdinalIgnoreCase)
                    .ToArray();

                List<FormatPair> pairs = [];
                foreach (SupportedFormat source in formats)
                {
                    foreach (SupportedFormat target in formats)
                    {
                        if (!source.Id.Equals(target.Id, StringComparison.OrdinalIgnoreCase) &&
                            converter.CanConvert(source, target))
                        {
                            pairs.Add(new FormatPair(source, target));
                        }
                    }
                }

                return new ConverterInfo
                {
                    Name = converter.Name,
                    SupportedFormats = formats,
                    SupportedPairs = pairs.ToArray()
                };
            })
            .ToArray();
    }

    public IReadOnlyCollection<SupportedFormat> GetSupportedFormats()
    {
        return _converters
            .SelectMany(converter => converter.SupportedFormats)
            .DistinctBy(format => format.Id, StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    public IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(
        SupportedFormat sourceFormat)
    {
        return _converters
            .SelectMany(converter => converter.SupportedFormats
                .Where(target =>
                    !target.Id.Equals(sourceFormat.Id, StringComparison.OrdinalIgnoreCase) &&
                    converter.CanConvert(sourceFormat, target)))
            .DistinctBy(format => format.Id, StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    public async Task<ConversionResult> ConvertAsync(
        ConversionRequest request,
        CancellationToken cancellationToken = default)
    {
        IFileConverter? converter = _converters.FirstOrDefault(
            candidate => candidate.CanConvert(
                request.SourceFormat,
                request.TargetFormat));

        if (converter is null)
        {
            bool sourceSupported = _converters.Any(candidate =>
                candidate.SupportedFormats.Any(format =>
                    string.Equals(format.Id, request.SourceFormat.Id, StringComparison.OrdinalIgnoreCase)));

            ConversionErrorCode errorCode = sourceSupported
                ? ConversionErrorCode.UnsupportedTargetFormat
                : ConversionErrorCode.UnsupportedSourceFormat;

            string errorMessage = sourceSupported
                ? "No available converter supports the requested target format for this file."
                : "No available converter supports the source file format.";

            _logger.LogWarning(
                "No converter available for request {RequestId} ({SourceFormat} -> {TargetFormat}). ErrorCode={ErrorCode}.",
                request.Id,
                request.SourceFormat.Id,
                request.TargetFormat.Id,
                errorCode);

            DateTimeOffset now = DateTimeOffset.UtcNow;

            return new ConversionResult
            {
                RequestId = request.Id,
                Status = ConversionStatus.Failed,
                ErrorCode = errorCode,
                ErrorMessage = errorMessage,
                StartedAtUtc = now,
                CompletedAtUtc = now
            };
        }

        return await converter.ConvertAsync(request, cancellationToken);
    }
}
