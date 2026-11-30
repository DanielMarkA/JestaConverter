using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.DependencyInjection;
using JestaConverter.Web.Components;
using JestaConverter.Web.Endpoints;
using JestaConverter.Web.Services;
using MudBlazor.Services;

var builder = WebApplication.CreateBuilder(args);

// Bind and validate conversion workflow options
var workflowOptions = builder.Configuration.GetSection("ConversionWorkflow").Get<ConversionWorkflowOptions>() ?? new ConversionWorkflowOptions();
workflowOptions.Validate();

// Bind server-side conversion gating options (disabled by default for public browser-only deployments)
var serverConversionOptions = builder.Configuration.GetSection(ServerConversionOptions.SectionName).Get<ServerConversionOptions>() ?? new ServerConversionOptions();
builder.Services.AddSingleton(serverConversionOptions);

// Configure Kestrel and FormOptions limits aligned with workflowOptions
builder.WebHost.ConfigureKestrel(options => { options.Limits.MaxRequestBodySize = workflowOptions.MaxUploadFileSizeBytes; });
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options => { options.MultipartBodyLengthLimit = workflowOptions.MaxUploadFileSizeBytes; });

// Add UI and framework services
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();
builder.Services.AddMudServices();
builder.Services.AddScoped<AppearanceState>();

// Add JestaConverter infrastructure services and conversion engines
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
    app.UseExceptionHandler("/Error", createScopeForErrors: true);
    // The default HSTS value is 30 days. You may want to change this for production scenarios, see https://aka.ms/aspnetcore-hsts.
    app.UseHsts();
}
app.UseStatusCodePagesWithReExecute("/not-found", createScopeForStatusCodePages: true);
app.UseHttpsRedirection();

app.UseAntiforgery();

app.MapStaticAssets();
app.MapStaticWorkbenchEndpoints();
app.MapConversionEndpoints(serverConversionOptions);
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();

public partial class Program;
