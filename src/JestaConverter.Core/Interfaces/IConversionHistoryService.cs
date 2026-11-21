
using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface IConversionHistoryService
{
    ConversionHistoryEntry Add(ConversionRequest request);

    bool Update(ConversionResult result);

    IReadOnlyList<ConversionHistoryEntry> GetAll();

    ConversionHistoryEntry? GetByRequestId(Guid requestId);

    void Clear();
}
