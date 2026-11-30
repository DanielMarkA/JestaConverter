namespace JestaConverter.Web.Services;

public sealed record ServerConversionOptions
{
    public const string SectionName = "ServerConversion";

    /// <summary>
    /// Enables server-side upload staging, preview, and download endpoints for explicit self-hosted deployments.
    /// Disabled by default so public deployments never accept file uploads or touch server temporary storage.
    /// </summary>
    public bool Enabled { get; init; }
}
