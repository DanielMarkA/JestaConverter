
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;

namespace JestaConverter.Infrastructure.Services;

public sealed class ConversionHistoryService : IConversionHistoryService
{
    private readonly LinkedList<ConversionHistoryEntry> _entries = new();
    private readonly Dictionary<Guid, LinkedListNode<ConversionHistoryEntry>> _nodesById = new();

    private readonly Lock _lock = new();

    public event Action? Changed;

    public ConversionHistoryEntry Add(ConversionRequest request)
    {
        var entry = new ConversionHistoryEntry
        {
            RequestId = request.Id,
            SourceFileName = request.SourceFileName,
            SourceFileSizeBytes = request.SourceFileSizeBytes,
            SourceFormat = request.SourceFormat,
            TargetFormat = request.TargetFormat,
            Status = ConversionStatus.Pending,
            StartedAtUtc = request.CreatedAtUtc
        };

        lock (_lock)
        {
            if (_nodesById.ContainsKey(request.Id))
            {
                throw new InvalidOperationException(
                    "A history entry with this request ID already exists.");
            }

            LinkedListNode<ConversionHistoryEntry> node = _entries.AddFirst(entry);
            _nodesById.Add(request.Id, node);
        }

        Changed?.Invoke();
        return entry;
    }

    public bool Update(ConversionResult result)
    {
        bool updated;

        lock (_lock)
        {
            if (!_nodesById.TryGetValue(result.RequestId, out LinkedListNode<ConversionHistoryEntry>? node))
            {
                return false;
            }

            node.Value = node.Value with
            {
                Status = result.Status,
                OutputFilePath = result.OutputFilePath,
                OutputFileName = result.OutputFileName,
                OutputFileSizeBytes = result.OutputFileSizeBytes,
                ErrorCode = result.ErrorCode,
                ErrorMessage = result.ErrorMessage,
                StartedAtUtc = result.StartedAtUtc,
                CompletedAtUtc = result.CompletedAtUtc
            };

            updated = true;
        }

        if (updated)
        {
            Changed?.Invoke();
        }

        return updated;
    }

    public IReadOnlyList<ConversionHistoryEntry> GetAll()
    {
        lock (_lock)
        {
            return _entries
                .OrderByDescending(entry => entry.StartedAtUtc)
                .ToArray();
        }
    }

    public ConversionHistoryEntry? GetByRequestId(Guid requestId)
    {
        lock (_lock)
        {
            return _nodesById.TryGetValue(requestId, out LinkedListNode<ConversionHistoryEntry>? node)
                ? node.Value
                : null;
        }
    }

    public void Clear()
    {
        _ = ClearAndReturnAll();
    }

    public IReadOnlyList<ConversionHistoryEntry> ClearAndReturnAll()
    {
        IReadOnlyList<ConversionHistoryEntry> snapshot;

        lock (_lock)
        {
            if (_entries.Count == 0)
            {
                return Array.Empty<ConversionHistoryEntry>();
            }

            snapshot = _entries
                .OrderByDescending(entry => entry.StartedAtUtc)
                .ToArray();

            _entries.Clear();
            _nodesById.Clear();
        }

        Changed?.Invoke();
        return snapshot;
    }

    public IReadOnlyList<ConversionHistoryEntry> TrimToMaxCount(int maxCount)
    {
        if (maxCount < 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(maxCount),
                maxCount,
                "Max count cannot be negative.");
        }

        List<ConversionHistoryEntry>? evicted = null;

        lock (_lock)
        {
            while (_entries.Count > maxCount && _entries.Last is { } oldestNode)
            {
                evicted ??= new List<ConversionHistoryEntry>();
                evicted.Add(oldestNode.Value);
                _nodesById.Remove(oldestNode.Value.RequestId);
                _entries.RemoveLast();
            }
        }

        if (evicted is { Count: > 0 })
        {
            Changed?.Invoke();
            return evicted;
        }

        return Array.Empty<ConversionHistoryEntry>();
    }
}
