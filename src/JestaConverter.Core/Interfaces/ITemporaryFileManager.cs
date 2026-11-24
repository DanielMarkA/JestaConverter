
namespace JestaConverter.Core.Interfaces;

public interface ITemporaryFileManager
{
    string CreateInputFilePath(string originalFileName);

    string CreateOutputFilePath(string originalFileName, string targetExtension);

    bool IsManagedFile(string filePath);

    Task DeleteFileAsync(string filePath);

    Task CleanupAsync();
}
