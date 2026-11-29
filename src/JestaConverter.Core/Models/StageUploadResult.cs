using JestaConverter.Core.Enums;

namespace JestaConverter.Core.Models;

public sealed record StageUploadResult
{
    public bool IsSuccess { get; init; }

    public StagedFile? File { get; init; }

    public ConversionErrorCode ErrorCode { get; init; } = ConversionErrorCode.None;

    public string? ErrorMessage { get; init; }

    public static StageUploadResult Success(StagedFile file) =>
        new()
        {
            IsSuccess = true,
            File = file,
            ErrorCode = ConversionErrorCode.None
        };

    public static StageUploadResult Failure(
        string errorMessage,
        ConversionErrorCode errorCode = ConversionErrorCode.UnexpectedError) =>
        new()
        {
            IsSuccess = false,
            ErrorCode = errorCode,
            ErrorMessage = errorMessage
        };
}
