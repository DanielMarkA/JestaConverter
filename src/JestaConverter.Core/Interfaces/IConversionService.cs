
using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface IConversionService
{
    IReadOnlyCollection<SupportedFormat> GetSupportedFormats();

    IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(
        SupportedFormat sourceFormat);

    Task<ConversionResult> ConvertAsync(
        ConversionRequest request,
        CancellationToken cancellationToken = default);
}
