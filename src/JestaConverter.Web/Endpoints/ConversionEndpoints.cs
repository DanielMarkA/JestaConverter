using JestaConverter.Core.Interfaces;

namespace JestaConverter.Web.Endpoints;

public static class ConversionEndpoints
{
    public static IEndpointRouteBuilder MapConversionEndpoints(this IEndpointRouteBuilder endpoints)
    {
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

                httpContext.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
                return Results.File(filePath, contentType: contentType);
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

                httpContext.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
                return Results.File(
                    filePath,
                    contentType: contentType,
                    fileDownloadName: downloadFileName,
                    enableRangeProcessing: false);
            });

        return endpoints;
    }
}
