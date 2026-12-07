using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Models;

/// <summary>
/// Structured error details surfaced by browser conversion, storage, or JSInterop operations.
/// </summary>
public sealed record ClientServiceError(
    ConversionErrorCode Code,
    string Message,
    string? Hint = null,
    bool IsCancelled = false)
{
    /// <summary>
    /// Maps a JavaScript worker or bridge error code to a strongly-typed <see cref="ConversionErrorCode"/>.
    /// </summary>
    public static ConversionErrorCode MapErrorCode(string? code, bool isCancelled = false)
    {
        if (isCancelled)
        {
            return ConversionErrorCode.Cancelled;
        }

        return code switch
        {
            "EmptyFile" or "EmptyInput" => ConversionErrorCode.EmptyInput,
            "InputTooLarge" => ConversionErrorCode.InputSizeLimitExceeded,
            "UnsupportedFormat" or "UnsupportedOrCorrupt" => ConversionErrorCode.UnsupportedSourceFormat,
            "UnsupportedTarget" or "UnsupportedConversion" or "SameFormatNotAllowed" => ConversionErrorCode.UnsupportedTargetFormat,
            "InvalidInput" or "InvalidQuality" or "InvalidResizeDimensions" or "InvalidRequest" => ConversionErrorCode.InvalidOrMalformedInput,
            "InvalidDimensions" or "DimensionLimitExceeded" or "PixelLimitExceeded" => ConversionErrorCode.ImageDimensionsExceeded,
            "OutputTooLarge" or "EmptyOutput" or "ZipTooLarge" => ConversionErrorCode.OutputSizeLimitExceeded,
            "Timeout" => ConversionErrorCode.Timeout,
            "Cancelled" or "AbortError" => ConversionErrorCode.Cancelled,
            "StorageUnavailable" => ConversionErrorCode.StorageUnavailable,
            "EngineInitFailed" or "WorkerError" or "ConversionFailed" or "UnknownCommand" => ConversionErrorCode.ConversionEngineFailure,
            _ => ConversionErrorCode.UnexpectedError
        };
    }
}

/// <summary>
/// Represents the outcome of a non-value client service operation.
/// </summary>
public sealed record ClientServiceResult
{
    public bool IsSuccess { get; init; }
    public ClientServiceError? Error { get; init; }

    public static ClientServiceResult Success() => new() { IsSuccess = true };

    public static ClientServiceResult Failure(ClientServiceError error)
    {
        ArgumentNullException.ThrowIfNull(error);
        return new() { IsSuccess = false, Error = error };
    }

    public static ClientServiceResult Failure(
        ConversionErrorCode code,
        string message,
        string? hint = null,
        bool isCancelled = false) =>
        Failure(new ClientServiceError(code, message, hint, isCancelled));
}

/// <summary>
/// Represents the typed outcome of a client service operation returning <typeparamref name="T"/>.
/// </summary>
public sealed record ClientServiceResult<T>
{
    public bool IsSuccess { get; init; }
    public T? Value { get; init; }
    public ClientServiceError? Error { get; init; }

    public static ClientServiceResult<T> Success(T value) => new()
    {
        IsSuccess = true,
        Value = value
    };

    public static ClientServiceResult<T> Failure(ClientServiceError error)
    {
        ArgumentNullException.ThrowIfNull(error);
        return new()
        {
            IsSuccess = false,
            Error = error
        };
    }

    public static ClientServiceResult<T> Failure(
        ConversionErrorCode code,
        string message,
        string? hint = null,
        bool isCancelled = false) =>
        Failure(new ClientServiceError(code, message, hint, isCancelled));
}
