namespace JestaConverter.Core.Models;

public sealed record StageUploadResult
{
    public bool IsSuccess { get; init; }

    public StagedFile? File { get; init; }

    public string? ErrorMessage { get; init; }

    public static StageUploadResult Success(StagedFile file) =>
        new()
        {
            IsSuccess = true,
            File = file
        };

    public static StageUploadResult Failure(string errorMessage) =>
        new()
        {
            IsSuccess = false,
            ErrorMessage = errorMessage
        };
}
