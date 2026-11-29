
using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface IConversionHistoryService
{
    event Action? Changed;

    ConversionHistoryEntry Add(ConversionRequest request);

    bool Update(ConversionResult result);

    IReadOnlyList<ConversionHistoryEntry> GetAll();

    ConversionHistoryEntry? GetByRequestId(Guid requestId);

    void Clear();

    IReadOnlyList<ConversionHistoryEntry> ClearAndReturnAll();

    IReadOnlyList<ConversionHistoryEntry> TrimToMaxCount(int maxCount);
}
