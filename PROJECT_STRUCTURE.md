# JestaConverter — Project Structure

This document describes the current repository layout, project responsibilities, and conventions.

## 1. Repository tree

```text
JestaConverter/
├── .github/
│   └── workflows/
│       └── ci.yml
├── AGENTS.md
├── ARCHITECTURE.md
├── JestaConverter.slnx
├── PROJECT_STRUCTURE.md
├── README.md
└── src/
    ├── JestaConverter.Core/
    │   ├── Enums/
    │   │   ├── ConversionCategory.cs
    │   │   ├── ConversionErrorCode.cs
    │   │   └── ConversionStatus.cs
    │   ├── Interfaces/
    │   │   ├── IConversionHistoryService.cs
    │   │   ├── IConversionService.cs
    │   │   ├── IConversionWorkflowService.cs
    │   │   ├── IFileConverter.cs
    │   │   ├── IFileFormatDetector.cs
    │   │   └── ITemporaryFileManager.cs
    │   ├── Models/
    │   │   ├── ConversionHistoryEntry.cs
    │   │   ├── ConversionRequest.cs
    │   │   ├── ConversionResult.cs
    │   │   ├── ConversionWorkflowOptions.cs
    │   │   ├── ConverterInfo.cs
    │   │   ├── FileDetectionResult.cs
    │   │   ├── StagedFile.cs
    │   │   ├── StageUploadResult.cs
    │   │   ├── SupportedFormat.cs
    │   │   └── TemporaryStorageSummary.cs
    │   └── JestaConverter.Core.csproj
    │
    ├── JestaConverter.Infrastructure/
    │   ├── Converters/
    │   │   └── Images/
    │   │       └── MagickNetImageConverter.cs
    │   ├── DependencyInjection/
    │   │   └── ServiceCollectionExtensions.cs
    │   ├── Services/
    │   │   ├── ConversionHistoryService.cs
    │   │   ├── ConversionService.cs
    │   │   ├── ConversionWorkflowService.cs
    │   │   ├── MagickNetFormatDetector.cs
    │   │   └── TemporaryFileManager.cs
    │   └── JestaConverter.Infrastructure.csproj
    │
    ├── JestaConverter.Web/
    │   ├── Endpoints/
    │   │   ├── ConversionEndpoints.cs
    │   │   └── StaticWorkbenchEndpoints.cs
    │   ├── Properties/
    │   │   └── launchSettings.json
    │   ├── Services/
    │   │   ├── ServerConversionOptions.cs
    │   │   └── TemporaryStorageLifecycleHostedService.cs
    │   ├── scripts/
    │   │   ├── sync-wasm.js
    │   │   ├── verify-audio-matrix.mjs
    │   │   ├── verify-document-matrix.mjs
    │   │   ├── verify-spreadsheet-matrix.mjs
    │   │   ├── verify-video-matrix.mjs
    │   │   └── verify-wasm-matrix.mjs
    │   ├── wwwroot/
    │   │   ├── about/
    │   │   ├── converter/
    │   │   ├── css/
    │   │   ├── fonts/
    │   │   ├── history/
    │   │   ├── js/
    │   │   │   ├── vendor/          # Synced ESM bundles (fflate, pdf-lib, pdfjs-dist)
    │   │   │   ├── wasm/            # Synced WASM binaries (magick-wasm, ffmpeg-core)
    │   │   │   └── *.js / *.mjs     # Workers, cores, capabilities, history store, shell
    │   │   ├── landing/
    │   │   ├── privacy/
    │   │   ├── settings/
    │   │   ├── terms/
    │   │   ├── 404.html
    │   │   ├── index.html
    │   │   └── sw.js
    │   ├── Program.cs
    │   ├── appsettings.json
    │   ├── package.json
    │   └── JestaConverter.Web.csproj
    │
    └── JestaConverter.Tests/
        ├── Converters/
        ├── DependencyInjection/
        ├── Services/
        ├── Web/
        └── JestaConverter.Tests.csproj
```

---

## 2. Project responsibilities

### `JestaConverter.Web`

- Static workbench endpoints (`Endpoints/StaticWorkbenchEndpoints.cs`) and gated server-conversion read endpoints (`Endpoints/ConversionEndpoints.cs`).
- Static HTML/CSS/JS pages and Web Workers under `wwwroot/`.
- Asset sync script (`scripts/sync-wasm.js`) and Node matrix verification scripts (`scripts/verify-*.mjs`).
- Hosting configuration and composition root (`Program.cs`, `appsettings.json`).

### `JestaConverter.Core`

- Domain contracts, models, and enums with zero dependencies on Web or Infrastructure packages.

### `JestaConverter.Infrastructure`

- Concrete .NET implementations (`Magick.NET-Q8-AnyCPU` image converter and format detector, `ConversionService`, `ConversionWorkflowService`, `ConversionHistoryService`, `TemporaryFileManager`, and DI registration).

### `JestaConverter.Tests`

- xUnit tests covering `Core`, `Infrastructure`, and `Web` (`StaticWorkbenchTests`, `TemporaryStorageLifecycleHostedServiceTests`, service/converter tests).

---

## 3. Naming conventions

- Projects and namespaces: `JestaConverter.*`
- Classes and public members: `PascalCase`
- Interfaces: `I` prefix (e.g., `IFileConverter`, `IConversionWorkflowService`)
- Private fields: `_camelCase`
- Async methods: `Async` suffix
- Tests: `MethodName_StateUnderTest_ExpectedBehavior`
