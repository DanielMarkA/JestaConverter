using JestaConverter.Core.Interfaces;

namespace JestaConverter.Web.Endpoints;

public static class ConversionEndpoints
{
    public static IEndpointRouteBuilder MapConversionEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet(
            "/api/conversions/{requestId:guid}/download",
            (Guid requestId, IConversionWorkflowService workflowService) =>
            {
                if (!workflowService.TryGetDownloadableOutput(
                    requestId,
                    out string filePath,
                    out string downloadFileName,
                    out string contentType))
                {
                    return Results.NotFound();
                }

                return Results.File(
                    filePath,
                    contentType: contentType,
                    fileDownloadName: downloadFileName,
                    enableRangeProcessing: false);
            });

        return endpoints;
    }
}
