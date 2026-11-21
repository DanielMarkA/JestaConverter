using JestaConverter.Web.Components;
using JestaConverter.Core.Interfaces;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;

var builder = WebApplication.CreateBuilder(args);

// Conversion engines
builder.Services.AddSingleton<IFileConverter, ImageSharpConverter>();

// Add services to the container.
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();
builder.Services.AddSingleton<IConversionService, ConversionService>();
builder.Services.AddSingleton<ITemporaryFileManager, TemporaryFileManager>();
builder.Services.AddSingleton<IConversionHistoryService, ConversionHistoryService>();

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
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();
