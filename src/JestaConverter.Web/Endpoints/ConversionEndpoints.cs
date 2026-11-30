using JestaConverter.Core.Interfaces;
using JestaConverter.Web.Services;

namespace JestaConverter.Web.Endpoints;

public static class ConversionEndpoints
{
    public static IEndpointRouteBuilder MapConversionEndpoints(
        this IEndpointRouteBuilder endpoints,
        ServerConversionOptions options)
    {
        ArgumentNullException.ThrowIfNull(options);

        if (!options.Enabled)
        {
            return endpoints;
        }

        endpoints.MapGet(
            "/api/conversions/staged/{stagedFileId:guid}/preview",
            (Guid stagedFileId, HttpContext httpContext, IConversionWorkflowService workflowService) =>
            {
                if (!workflowService.TryGetStagedPreview(
                    stagedFileId,
                    out string filePath,
                    out string contentType))
                {
                    return Results.NotFound();
                }

                FileStream? stream = TryOpenReadStream(filePath);
                if (stream is null)
                {
                    return Results.NotFound();
                }

                httpContext.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
                httpContext.Response.Headers["X-Content-Type-Options"] = "nosniff";
                return Results.File(stream, contentType: contentType);
            });

        endpoints.MapGet(
            "/api/conversions/{requestId:guid}/download",
            (Guid requestId, HttpContext httpContext, IConversionWorkflowService workflowService) =>
            {
                if (!workflowService.TryGetDownloadableOutput(
                    requestId,
                    out string filePath,
                    out string downloadFileName,
                    out string contentType))
                {
                    return Results.NotFound();
                }

                FileStream? stream = TryOpenReadStream(filePath);
                if (stream is null)
                {
                    return Results.NotFound();
                }

                httpContext.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
                httpContext.Response.Headers["X-Content-Type-Options"] = "nosniff";
                return Results.File(
                    stream,
                    contentType: contentType,
                    fileDownloadName: downloadFileName,
                    enableRangeProcessing: false);
            });

        return endpoints;
    }

    private static FileStream? TryOpenReadStream(string filePath)
    {
        try
        {
            return new FileStream(
                filePath,
                FileMode.Open,
                FileAccess.Read,
                FileShare.Read | FileShare.Delete,
                bufferSize: 65536,
                options: FileOptions.Asynchronous | FileOptions.SequentialScan);
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException or UnauthorizedAccessException or IOException)
        {
            return null;
        }
    }
}
