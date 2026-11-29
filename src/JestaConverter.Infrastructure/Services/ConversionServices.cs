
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
