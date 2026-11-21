
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;

namespace JestaConverter.Infrastructure.Services;

public sealed class ConversionHistoryService : IConversionHistoryService
{
    private readonly Dictionary<Guid, ConversionHistoryEntry> _entries = new();

    private readonly Lock _lock = new();

    public ConversionHistoryEntry Add(ConversionRequest request)
    {
        var entry = new ConversionHistoryEntry
        {
            RequestId = request.Id,
            SourceFileName = request.SourceFileName,
            SourceFormat = request.SourceFormat,
            TargetFormat = request.TargetFormat,
            Status = ConversionStatus.Pending,
            StartedAtUtc = request.CreatedAtUtc
        };

        lock (_lock)
        {
            if (!_entries.TryAdd(request.Id, entry))
            {
                throw new InvalidOperationException(
                    "A history entry with this request ID already exists.");
            }
        }

        return entry;
    }

    public bool Update(ConversionResult result)
    {
        lock (_lock)
        {
            if (!_entries.TryGetValue(result.RequestId, out var existing))
            {
                return false;
            }

            _entries[result.RequestId] = existing with
            {
                Status = result.Status,
                OutputFilePath = result.OutputFilePath,
                OutputFileName = result.OutputFileName,
                ErrorMessage = result.ErrorMessage,
                StartedAtUtc = result.StartedAtUtc,
                CompletedAtUtc = result.CompletedAtUtc
            };

            return true;
        }
    }

    public IReadOnlyList<ConversionHistoryEntry> GetAll()
    {
        lock (_lock)
        {
            return _entries.Values
                .OrderByDescending(entry => entry.StartedAtUtc)
                .ToArray();
        }
    }

    public ConversionHistoryEntry? GetByRequestId(Guid requestId)
    {
        lock (_lock)
        {
            return _entries.TryGetValue(requestId, out var entry)
                ? entry
                : null;
        }
    }

    public void Clear()
    {
        lock (_lock)
        {
            _entries.Clear();
        }
    }
}
