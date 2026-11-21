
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
}
