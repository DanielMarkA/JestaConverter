
using JestaConverter.Core.Enums;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Services;
using Xunit;

namespace JestaConverter.Tests.Services;

public class ConversionHistoryServiceTests
{
    private readonly ConversionHistoryService _historyService = new();

    private static SupportedFormat CreateFormat(string id)
    {
        return new SupportedFormat
        {
            Id = id,
            DisplayName = id.ToUpperInvariant(),
            Extension = $".{id}",
            MimeType = $"image/{id}",
            Category = ConversionCategory.Image
        };
    }

    private static ConversionRequest CreateRequest()
    {
        return new ConversionRequest
        {
            SourceFilePath = "input.png",
            SourceFileName = "input.png",
            OutputFilePath = "output.jpg",
            SourceFormat = CreateFormat("png"),
            TargetFormat = CreateFormat("jpeg")
        };
    }

    [Fact]
    public void Add_ShouldCreatePendingHistoryEntry()
    {
        // Arrange
        ConversionRequest request = CreateRequest();

        // Act
        ConversionHistoryEntry entry = _historyService.Add(request);

        // Assert
        Assert.Equal(request.Id, entry.RequestId);
        Assert.Equal(ConversionStatus.Pending, entry.Status);
        Assert.Equal("input.png", entry.SourceFileName);
        Assert.Single(_historyService.GetAll());
    }

    [Fact]
    public void Add_ShouldRejectDuplicateRequestIds()
    {
        // Arrange
        ConversionRequest request = CreateRequest();
        _historyService.Add(request);

        // Act & Assert
        Assert.Throws<InvalidOperationException>(
            () => _historyService.Add(request));
    }

    [Fact]
    public void Update_ShouldUpdateExistingEntry()
    {
        // Arrange
        ConversionRequest request = CreateRequest();
        _historyService.Add(request);

        ConversionResult result = new()
        {
            RequestId = request.Id,
            Status = ConversionStatus.Completed,
            OutputFilePath = "output.jpg",
            OutputFileName = "output.jpg",
            StartedAtUtc = DateTimeOffset.UtcNow,
            CompletedAtUtc = DateTimeOffset.UtcNow
        };

        // Act
        bool updated = _historyService.Update(result);

        // Assert
        Assert.True(updated);

        ConversionHistoryEntry? entry =
            _historyService.GetByRequestId(request.Id);

        Assert.NotNull(entry);
        Assert.Equal(ConversionStatus.Completed, entry.Status);
        Assert.Equal("output.jpg", entry.OutputFileName);
    }

    [Fact]
    public void Update_ShouldReturnFalse_WhenEntryDoesNotExist()
    {
        // Arrange
        ConversionResult result = new()
        {
            RequestId = Guid.NewGuid(),
            Status = ConversionStatus.Failed,
            StartedAtUtc = DateTimeOffset.UtcNow,
            CompletedAtUtc = DateTimeOffset.UtcNow
        };

        // Act
        bool updated = _historyService.Update(result);

        // Assert
        Assert.False(updated);
    }

    [Fact]
    public void GetByRequestId_ShouldReturnNull_WhenEntryDoesNotExist()
    {
        // Act
        ConversionHistoryEntry? entry =
            _historyService.GetByRequestId(Guid.NewGuid());

        // Assert
        Assert.Null(entry);
    }

    [Fact]
    public void Clear_ShouldRemoveAllEntries()
    {
        // Arrange
        _historyService.Add(CreateRequest());

        // Act
        _historyService.Clear();

        // Assert
        Assert.Empty(_historyService.GetAll());
    }

    [Fact]
    public void Update_PreservesErrorCode_OnFailedAndCancelledResults()
    {
        // Arrange
        ConversionRequest failedRequest = CreateRequest();
        ConversionRequest cancelledRequest = CreateRequest();
        _historyService.Add(failedRequest);
        _historyService.Add(cancelledRequest);

        DateTimeOffset now = DateTimeOffset.UtcNow;

        // Act
        bool failedUpdated = _historyService.Update(new ConversionResult
        {
            RequestId = failedRequest.Id,
            Status = ConversionStatus.Failed,
            ErrorCode = ConversionErrorCode.ImageDimensionsExceeded,
            ErrorMessage = "Image dimensions exceed the maximum allowed limit.",
            StartedAtUtc = now.AddSeconds(-2),
            CompletedAtUtc = now
        });

        bool cancelledUpdated = _historyService.Update(new ConversionResult
        {
            RequestId = cancelledRequest.Id,
            Status = ConversionStatus.Cancelled,
            ErrorCode = ConversionErrorCode.Cancelled,
            ErrorMessage = "The conversion was cancelled.",
            StartedAtUtc = now.AddSeconds(-1),
            CompletedAtUtc = now
        });

        // Assert
        Assert.True(failedUpdated);
        Assert.True(cancelledUpdated);

        ConversionHistoryEntry? failedEntry = _historyService.GetByRequestId(failedRequest.Id);
        Assert.NotNull(failedEntry);
        Assert.Equal(ConversionStatus.Failed, failedEntry.Status);
        Assert.Equal(ConversionErrorCode.ImageDimensionsExceeded, failedEntry.ErrorCode);
        Assert.Equal("Image dimensions exceed the maximum allowed limit.", failedEntry.ErrorMessage);

        ConversionHistoryEntry? cancelledEntry = _historyService.GetByRequestId(cancelledRequest.Id);
        Assert.NotNull(cancelledEntry);
        Assert.Equal(ConversionStatus.Cancelled, cancelledEntry.Status);
        Assert.Equal(ConversionErrorCode.Cancelled, cancelledEntry.ErrorCode);
        Assert.Equal("The conversion was cancelled.", cancelledEntry.ErrorMessage);
    }

    [Fact]
    public void ClearAndReturnAll_AtomicallyClearsReturnsSnapshotAndFiresChangedOnce()
    {
        // Arrange
        int changedCount = 0;
        _historyService.Changed += () => changedCount++;

        // Act & Assert: empty history returns empty and does not fire Changed
        IReadOnlyList<ConversionHistoryEntry> emptySnapshot = _historyService.ClearAndReturnAll();
        Assert.Empty(emptySnapshot);
        Assert.Equal(0, changedCount);

        DateTimeOffset baseTime = DateTimeOffset.UtcNow.AddMinutes(-5);
        ConversionRequest older = CreateRequest() with { CreatedAtUtc = baseTime };
        ConversionRequest newer = CreateRequest() with { CreatedAtUtc = baseTime.AddSeconds(10) };

        _historyService.Add(older);
        _historyService.Add(newer);
        changedCount = 0;

        // Act
        IReadOnlyList<ConversionHistoryEntry> snapshot = _historyService.ClearAndReturnAll();

        // Assert
        Assert.Equal(1, changedCount);
        Assert.Equal(2, snapshot.Count);
        Assert.Equal(newer.Id, snapshot[0].RequestId);
        Assert.Equal(older.Id, snapshot[1].RequestId);
        Assert.Empty(_historyService.GetAll());
        Assert.Null(_historyService.GetByRequestId(older.Id));
        Assert.Null(_historyService.GetByRequestId(newer.Id));
    }

    [Fact]
    public void TrimToMaxCount_EvictsOldestEntriesAndPreservesNewest()
    {
        // Arrange
        DateTimeOffset baseTime = DateTimeOffset.UtcNow.AddMinutes(-5);
        ConversionRequest[] requests = Enumerable.Range(0, 5)
            .Select(index => CreateRequest() with { CreatedAtUtc = baseTime.AddSeconds(index) })
            .ToArray();

        foreach (ConversionRequest request in requests)
        {
            _historyService.Add(request);
        }

        // Verify Add + GetAll puts newest first before trimming
        IReadOnlyList<ConversionHistoryEntry> beforeTrim = _historyService.GetAll();
        Assert.Equal(
            requests.Reverse().Select(r => r.Id),
            beforeTrim.Select(e => e.RequestId));

        int changedCount = 0;
        _historyService.Changed += () => changedCount++;

        // Act & Assert: trimming when count <= maxCount returns empty and does not fire Changed
        IReadOnlyList<ConversionHistoryEntry> noOpEvicted = _historyService.TrimToMaxCount(5);
        Assert.Empty(noOpEvicted);
        Assert.Equal(0, changedCount);
        Assert.Equal(5, _historyService.GetAll().Count);

        // Act: trim to 2 newest out of 5
        IReadOnlyList<ConversionHistoryEntry> evicted = _historyService.TrimToMaxCount(2);

        // Assert
        Assert.Equal(1, changedCount);
        Assert.Equal(3, evicted.Count);
        Assert.Equal(
            new[] { requests[0].Id, requests[1].Id, requests[2].Id },
            evicted.Select(e => e.RequestId));

        IReadOnlyList<ConversionHistoryEntry> remaining = _historyService.GetAll();
        Assert.Equal(2, remaining.Count);
        Assert.Equal(
            new[] { requests[4].Id, requests[3].Id },
            remaining.Select(e => e.RequestId));

        Assert.Null(_historyService.GetByRequestId(requests[0].Id));
        Assert.Null(_historyService.GetByRequestId(requests[1].Id));
        Assert.Null(_historyService.GetByRequestId(requests[2].Id));
        Assert.NotNull(_historyService.GetByRequestId(requests[3].Id));
        Assert.NotNull(_historyService.GetByRequestId(requests[4].Id));
    }

    [Fact]
    public void TrimToMaxCount_WithNegativeMaxCount_ThrowsArgumentOutOfRangeException()
    {
        // Act & Assert
        Assert.Throws<ArgumentOutOfRangeException>(() => _historyService.TrimToMaxCount(-1));
    }
}
