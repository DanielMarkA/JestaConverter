# JestaConverter --- Project Structure

This document describes the intended repository layout, project
responsibilities, and where new code should live.

## 1. Repository tree

``` text
JestaConverter/
│
├── JestaConverter.slnx
├── README.md
├── PRD.md
├── ARCHITECTURE.md
├── PROJECT_STRUCTURE.md
├── .gitignore
├── .editorconfig
│
└── src/
    │
    ├── JestaConverter.Web/
    │   ├── Components/
    │   │   ├── Layout/
    │   │   │   ├── MainLayout.razor
    │   │   │   ├── NavMenu.razor
    │   │   │   └── ...
    │   │   │
    │   │   ├── Pages/
    │   │   │   ├── Home.razor
    │   │   │   ├── Converter.razor
    │   │   │   ├── Tools.razor
    │   │   │   ├── History.razor
    │   │   │   ├── Settings.razor
    │   │   │   └── ...
    │   │   │
    │   │   ├── Shared/
    │   │   │   ├── FileDropZone.razor
    │   │   │   ├── FileInformation.razor
    │   │   │   ├── FormatSelector.razor
    │   │   │   ├── ConversionStatus.razor
    │   │   │   └── ...
    │   │   │
    │   │   └── App.razor
    │   │
    │   ├── Services/
    │   │   └── ...                  # UI-specific adapters only, if needed
    │   │
    │   ├── wwwroot/
    │   │   ├── css/
    │   │   │   ├── app.css
    │   │   │   ├── tailwind.input.css
    │   │   │   └── tailwind.css
    │   │   └── ...
    │   │
    │   ├── Properties/
    │   │   └── launchSettings.json
    │   │
    │   ├── Program.cs
    │   ├── appsettings.json
    │   └── JestaConverter.Web.csproj
    │
    ├── JestaConverter.Core/
    │   ├── Abstractions/
    │   │   ├── IFileConverter.cs
    │   │   ├── IConversionService.cs
    │   │   ├── IConversionHistoryService.cs
    │   │   └── ITemporaryFileService.cs
    │   │
    │   ├── Models/
    │   │   ├── ConversionRequest.cs
    │   │   ├── ConversionResult.cs
    │   │   ├── ConversionHistoryEntry.cs
    │   │   ├── FormatConversion.cs
    │   │   └── TemporaryFile.cs
    │   │
    │   ├── Enums/
    │   │   ├── ConversionStatus.cs
    │   │   └── ...
    │   │
    │   └── JestaConverter.Core.csproj
    │
    ├── JestaConverter.Infrastructure/
    │   ├── Converters/
    │   │   ├── Image/
    │   │   │   ├── ImageConverter.cs
    │   │   │   └── ...
    │   │   └── ...
    │   │
    │   ├── Services/
    │   │   ├── ConversionService.cs
    │   │   ├── ConverterRegistry.cs
    │   │   ├── ConversionHistoryService.cs
    │   │   └── TemporaryFileService.cs
    │   │
    │   ├── FileManagement/
    │   │   ├── FileTypeDetector.cs
    │   │   ├── FileValidator.cs
    │   │   └── ...
    │   │
    │   ├── DependencyInjection/
    │   │   └── ServiceCollectionExtensions.cs
    │   │
    │   └── JestaConverter.Infrastructure.csproj
    │
    └── JestaConverter.Tests/
        ├── Core/
        ├── Converters/
        │   └── Image/
        ├── Services/
        ├── FileManagement/
        ├── Fixtures/
        └── JestaConverter.Tests.csproj
```

This is a target structure, not a requirement to create every file
immediately. Add folders when they contain real code. Remove or rename
examples to match the implemented design.

## 2. Project responsibilities

### `JestaConverter.Web`

Contains the Blazor application and presentation layer.

Put here:

-   Razor pages and components.
-   Layout and navigation.
-   Browser-facing file selection and download workflows.
-   UI state and validation messages.
-   MudBlazor integration.
-   Tailwind CSS assets.
-   Hosting configuration and composition root.

Do not put image processing or other conversion-library calls in this
project.

### `JestaConverter.Core`

Contains the application/domain contracts and models.

Put here:

-   Conversion request/result models.
-   Supported source/target pair models.
-   Conversion status.
-   Converter and service interfaces.
-   Domain validation rules that do not depend on infrastructure.

Keep this project independent of Blazor, MudBlazor, ImageSharp, and
Infrastructure.

### `JestaConverter.Infrastructure`

Contains concrete implementations.

Put here:

-   ImageSharp-based image converter.
-   Future document, spreadsheet, archive, or media adapters.
-   Converter registry.
-   Conversion service implementation.
-   Temporary file storage.
-   File signature/type detection.
-   In-memory history implementation.
-   Dependency injection registration extensions.

### `JestaConverter.Tests`

Contains automated tests.

Organize tests by the production area being tested. Use small fixture
files that are safe to commit and do not contain private user data.

## 3. Project references

Expected references:

``` text
JestaConverter.Web
 ├── JestaConverter.Core
 └── JestaConverter.Infrastructure

JestaConverter.Infrastructure
 └── JestaConverter.Core

JestaConverter.Tests
 ├── JestaConverter.Core
 └── JestaConverter.Infrastructure
```

Do not add a reference from Core to Web or Infrastructure. Avoid
circular references.

## 4. Naming conventions

-   Projects and namespaces: `JestaConverter.*`
-   Classes and public members: `PascalCase`
-   Interfaces: `I` prefix, such as `IFileConverter`
-   Private fields: follow one consistent convention, such as
    `_camelCase`
-   Async methods: `Async` suffix
-   Razor components: descriptive `PascalCase.razor` names
-   Tests: `MethodName_StateUnderTest_ExpectedBehavior`

Prefer names that describe responsibilities rather than implementation
details.

## 5. Where should new features go?

  -----------------------------------------------------------------------
  Feature                             Location
  ----------------------------------- -----------------------------------
  New dashboard component             Web / Components / Pages

  Reusable upload/drop zone           Web / Components / Shared

  New conversion request model        Core / Models

  New converter interface             Core / Abstractions

  Image conversion implementation     Infrastructure / Converters / Image

  Converter lookup/selection          Infrastructure / Services

  File signature detection            Infrastructure / FileManagement

  Temporary file cleanup              Infrastructure / Services

  Session history implementation      Infrastructure / Services

  Conversion unit tests               Tests / Converters

  UI interaction tests                Tests or a future Web-specific test
                                      project
  -----------------------------------------------------------------------

## 6. Dependency injection

Keep registrations centralized. A possible Infrastructure extension:

``` csharp
public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddJestaConverterInfrastructure(
        this IServiceCollection services)
    {
        // Register converter implementations and infrastructure services.
        return services;
    }
}
```

The Web composition root (`Program.cs`) should call the extension and
register Web-specific dependencies.

Be deliberate about service lifetimes:

-   Stateless converter implementations can generally be singleton if
    they are thread-safe and hold no per-operation state.
-   Conversion orchestration services should not retain mutable request
    state.
-   In-memory history should be scoped to the intended browser/circuit
    session, not globally shared by default.
-   Temporary file ownership and cleanup should match the history
    lifetime.
-   Never store a user's uploaded file content in a singleton service.

## 7. File and folder growth rules

1.  Do not create empty folders for hypothetical features.
2.  Keep each converter category grouped by responsibility.
3.  Keep shared abstractions in Core only when they are genuinely shared
    domain contracts.
4.  Keep library-specific types inside Infrastructure.
5.  Keep Razor components focused on presentation and interaction.
6.  Avoid giant service classes that handle every file category.
7.  Add tests alongside each meaningful feature.
8.  Update README and architecture documentation when setup or design
    decisions change.

## 8. Suggested first files to implement

Start with a small vertical slice:

1.  `Core/Models/FormatConversion.cs`
2.  `Core/Models/ConversionRequest.cs`
3.  `Core/Models/ConversionResult.cs`
4.  `Core/Abstractions/IFileConverter.cs`
5.  `Core/Abstractions/IConversionService.cs`
6.  `Infrastructure/Services/ConverterRegistry.cs`
7.  `Infrastructure/Services/ConversionService.cs`
8.  `Infrastructure/Converters/Image/ImageConverter.cs`
9.  `Infrastructure/DependencyInjection/ServiceCollectionExtensions.cs`
10. Corresponding tests under `JestaConverter.Tests`

Then connect the tested conversion workflow to a simple Blazor page.

## 9. Keep the structure honest

The repository structure should describe code that exists or is actively
being implemented. Do not add placeholder projects, converter
categories, or interfaces solely to make the tree look complete. Update
this document as the actual codebase evolves.
