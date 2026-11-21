
using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface IFileConverter
{
    string Name { get; }

    bool CanConvert(
        SupportedFormat sourceFormat,
        SupportedFormat targetFormat);

    Task<ConversionResult> ConvertAsync(
        ConversionRequest request,
        CancellationToken cancellationToken = default);
}
