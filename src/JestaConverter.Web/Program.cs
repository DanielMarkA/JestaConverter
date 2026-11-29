using JestaConverter.Core.Interfaces;
using JestaConverter.Infrastructure.DependencyInjection;
using JestaConverter.Web.Components;
using JestaConverter.Web.Endpoints;
using JestaConverter.Web.Services;
using MudBlazor.Services;

var builder = WebApplication.CreateBuilder(args);

// Add UI and framework services
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();
builder.Services.AddMudServices();
builder.Services.AddScoped<AppearanceState>();

// Add JestaConverter infrastructure services and conversion engines
builder.Services.AddJestaConverterInfrastructure();

var app = builder.Build();

// Clear session history and temporary files when the application shuts down
app.Lifetime.ApplicationStopping.Register(() =>
{
    try
    {
        var historyService = app.Services.GetRequiredService<IConversionHistoryService>();
        var temporaryFileManager = app.Services.GetRequiredService<ITemporaryFileManager>();

        historyService.Clear();
        temporaryFileManager.CleanupAsync().GetAwaiter().GetResult();
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "Failed to clean up temporary files during shutdown.");
    }
});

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
app.MapConversionEndpoints();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();
