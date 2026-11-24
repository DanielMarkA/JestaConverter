using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface IFileFormatDetector
{
    Task<FileDetectionResult> DetectAsync(
        string filePath,
        string originalFileName,
        CancellationToken cancellationToken = default);
}
