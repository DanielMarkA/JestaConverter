
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;

namespace JestaConverter.Infrastructure.Services;

public sealed class ConversionService : IConversionService
{
    private readonly IReadOnlyCollection<IFileConverter> _converters;

    public ConversionService(IEnumerable<IFileConverter> converters)
    {
        _converters = converters.ToArray();
    }

    public IReadOnlyCollection<SupportedFormat> GetSupportedFormats()
    {
        return _converters
            .SelectMany(converter => converter.SupportedFormats)
            .DistinctBy(format => format.Id)
            .ToArray();
    }

    public IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(
        SupportedFormat sourceFormat)
    {
        return _converters
            .Where(converter => converter.SupportedFormats.Any(format =>
                format.Id.Equals(
                    sourceFormat.Id,
                    StringComparison.OrdinalIgnoreCase)))
            .SelectMany(converter => converter.SupportedFormats)
            .Where(format => !format.Id.Equals(
                sourceFormat.Id,
                StringComparison.OrdinalIgnoreCase))
            .DistinctBy(format => format.Id)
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
            DateTimeOffset now = DateTimeOffset.UtcNow;

            return new ConversionResult
            {
                RequestId = request.Id,
                Status = JestaConverter.Core.Enums.ConversionStatus.Failed,
                ErrorMessage = "No available converter supports this format combination.",
                StartedAtUtc = now,
                CompletedAtUtc = now
            };
        }

        return await converter.ConvertAsync(request, cancellationToken);
    }
}
