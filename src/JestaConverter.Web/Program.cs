using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.DependencyInjection;
using JestaConverter.Web.Endpoints;
using JestaConverter.Web.Services;

var builder = WebApplication.CreateBuilder(args);

// Bind and validate conversion workflow options
var workflowOptions = builder.Configuration.GetSection("ConversionWorkflow").Get<ConversionWorkflowOptions>() ?? new ConversionWorkflowOptions();
workflowOptions.Validate();

// Bind server-side conversion gating options (disabled by default for public browser-only deployments;
// when enabled, exposes only read-only staged-preview and output-download GET endpoints for the retained .NET engine)
var serverConversionOptions = builder.Configuration.GetSection(ServerConversionOptions.SectionName).Get<ServerConversionOptions>() ?? new ServerConversionOptions();
builder.Services.AddSingleton(serverConversionOptions);

// Configure Kestrel and FormOptions limits aligned with workflowOptions
builder.WebHost.ConfigureKestrel(options => { options.Limits.MaxRequestBodySize = workflowOptions.MaxUploadFileSizeBytes; });
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options => { options.MultipartBodyLengthLimit = workflowOptions.MaxUploadFileSizeBytes; });

// Add JestaConverter infrastructure services and conversion engines (used by self-hosted API / MCP)
builder.Services.AddJestaConverterInfrastructure(workflowOptions);

// Register temporary storage lifecycle hosted service only when server-side conversion is enabled
if (serverConversionOptions.Enabled)
{
    builder.Services.AddHostedService<TemporaryStorageLifecycleHostedService>();
}

var app = builder.Build();

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseStatusCodePagesWithReExecute("/not-found");
app.UseHttpsRedirection();

app.MapStaticAssets();
app.MapStaticWorkbenchEndpoints();
app.MapConversionEndpoints(serverConversionOptions);

app.Run();

public partial class Program;
