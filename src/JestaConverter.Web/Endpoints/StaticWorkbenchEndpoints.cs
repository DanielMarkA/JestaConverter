using Microsoft.Extensions.FileProviders;

namespace JestaConverter.Web.Endpoints;

public static class StaticWorkbenchEndpoints
{
    public const string ConverterIndexRelativePath = "converter/index.html";

    public static IEndpointRouteBuilder MapStaticWorkbenchEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Endpoint routing matches both /converter and /converter/ with a single route template.
        endpoints.MapGet("/converter", ServeStaticConverter);

        return endpoints;
    }

    private static IResult ServeStaticConverter(HttpContext httpContext, IWebHostEnvironment environment)
    {
        IFileInfo fileInfo = environment.WebRootFileProvider.GetFileInfo(ConverterIndexRelativePath);
        if (!fileInfo.Exists || fileInfo.IsDirectory)
        {
            return Results.NotFound();
        }

        httpContext.Response.Headers.CacheControl = "no-cache";
        httpContext.Response.Headers["X-Content-Type-Options"] = "nosniff";

        if (!string.IsNullOrEmpty(fileInfo.PhysicalPath))
        {
            return Results.File(fileInfo.PhysicalPath, contentType: "text/html; charset=utf-8");
        }

        return Results.Stream(fileInfo.CreateReadStream(), contentType: "text/html; charset=utf-8");
    }
}
