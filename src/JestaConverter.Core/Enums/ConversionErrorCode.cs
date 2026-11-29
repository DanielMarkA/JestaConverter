namespace JestaConverter.Core.Enums;

public enum ConversionErrorCode
{
    None = 0,
    EmptyInput = 1,
    InputSizeLimitExceeded = 2,
    UnsupportedSourceFormat = 3,
    UnsupportedTargetFormat = 4,
    InvalidOrMalformedInput = 5,
    ImageDimensionsExceeded = 6,
    OutputSizeLimitExceeded = 7,
    OutputWriteFailed = 8,
    ConversionEngineFailure = 9,
    Timeout = 10,
    Cancelled = 11,
    StorageUnavailable = 12,
    UnexpectedError = 13
}
