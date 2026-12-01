using Microsoft.Extensions.FileProviders;

namespace JestaConverter.Web.Endpoints;

public static class StaticWorkbenchEndpoints
{
    public const string LandingIndexRelativePath = "index.html";
    public const string ConverterIndexRelativePath = "converter/index.html";
    public const string HistoryIndexRelativePath = "history/index.html";
    public const string FormatsIndexRelativePath = "formats/index.html";
    public const string SettingsIndexRelativePath = "settings/index.html";
    public const string AboutIndexRelativePath = "about/index.html";
    public const string PrivacyIndexRelativePath = "privacy/index.html";
    public const string TermsIndexRelativePath = "terms/index.html";
    public const string NotFoundRelativePath = "404.html";

    public static IEndpointRouteBuilder MapStaticWorkbenchEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Endpoint routing matches both /route and /route/ with a single route template.
        endpoints.MapGet("/", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, LandingIndexRelativePath));

        endpoints.MapGet("/converter", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, ConverterIndexRelativePath));

        endpoints.MapGet("/history", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, HistoryIndexRelativePath));

        endpoints.MapGet("/formats", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, FormatsIndexRelativePath));

        endpoints.MapGet("/settings", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, SettingsIndexRelativePath));

        endpoints.MapGet("/about", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, AboutIndexRelativePath));

        endpoints.MapGet("/privacy", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, PrivacyIndexRelativePath));

        endpoints.MapGet("/terms", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, TermsIndexRelativePath));

        endpoints.MapGet("/not-found", (HttpContext httpContext, IWebHostEnvironment environment) =>
            ServeStaticHtml(httpContext, environment, NotFoundRelativePath, StatusCodes.Status404NotFound));

        endpoints.MapGet("/dashboard", () => Results.Redirect("/converter", permanent: true));
        endpoints.MapGet("/tools", () => Results.Redirect("/formats", permanent: true));

        return endpoints;
    }

    private static IResult ServeStaticHtml(
        HttpContext httpContext,
        IWebHostEnvironment environment,
        string relativePath,
        int? statusCode = null)
    {
        IFileInfo fileInfo = environment.WebRootFileProvider.GetFileInfo(relativePath);
        if (!fileInfo.Exists || fileInfo.IsDirectory)
        {
            return Results.NotFound();
        }

        if (statusCode.HasValue)
        {
            httpContext.Response.StatusCode = statusCode.Value;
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
