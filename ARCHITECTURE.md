# JestaConverter — Architecture

## 1. Architectural overview

JestaConverter is a local-first file conversion workbench with two clearly separated layers:

1. **Default Browser-Local Workbench (`JestaConverter.Web` static host + `wwwroot/`)**:
   ASP.NET Core serves static HTML/CSS/JS pages and assets on loopback. File parsing, conversion, batch ZIP packaging, and session history run entirely client-side inside dedicated Web Workers using checked-in WebAssembly and ESM libraries.
2. **Retained .NET Server Engine (`JestaConverter.Core` + `JestaConverter.Infrastructure`)**:
   A layered .NET conversion and temporary-storage engine (`Magick.NET-Q8-AnyCPU` image conversion, workflow orchestration, in-memory history, and temporary file lifecycle). It is disabled for public HTTP routes by default via the `ServerConversion:Enabled` gate (`false`).

---

## 2. High-level architecture

```mermaid
flowchart TD
    U[User / Local Browser]
    H[JestaConverter.Web<br/>StaticWorkbenchEndpoints + wwwroot]
    W[Browser Web Workers<br/>converter / spreadsheet / document / media]
    IDB[(Browser IndexedDB<br/>jestaconverter-local)]

    G{ServerConversion:Enabled?}
    CE[ConversionEndpoints<br/>Read-only preview & download GET]
    C[JestaConverter.Core<br/>Models & Interfaces]
    A[JestaConverter.Infrastructure<br/>ConversionWorkflowService & Magick.NET]
    T[(Managed Temp Storage)]

    U <--> H
    H --> W
    H <--> IDB
    H -.-> G
    G -- "true" --> CE
    CE --> C
    CE --> A
    A --> C
    A <--> T
```

---

## 3. Project responsibilities

### `JestaConverter.Web`

Responsibilities:

- Host static workbench routes via `StaticWorkbenchEndpoints.cs` (`/`, `/converter`, `/history`, `/about`, `/privacy`, `/terms`, `/not-found`).
- Serve same-origin static assets (`wwwroot/`), Web Workers (`wwwroot/js/*.worker.js`), vendored ESM modules (`wwwroot/js/vendor/`), WASM binaries (`wwwroot/js/wasm/`), and offline Service Worker (`wwwroot/sw.js`).
- Gate optional server endpoints via `ServerConversionOptions` (`ServerConversion:Enabled`, default `false`) in `Program.cs` and `ConversionEndpoints.cs`.
- Register `TemporaryStorageLifecycleHostedService` only when `ServerConversion:Enabled` is `true`.

### `JestaConverter.Core`

Responsibilities:

- Domain models and enums (`ConversionRequest`, `ConversionResult`, `ConversionHistoryEntry`, `ConversionWorkflowOptions`, `StagedFile`, `SupportedFormat`, `ConversionStatus`, `ConversionErrorCode`).
- Service and converter contracts (`IFileConverter`, `IFileFormatDetector`, `IConversionService`, `IConversionWorkflowService`, `IConversionHistoryService`, `ITemporaryFileManager`).

Must not reference `JestaConverter.Web`, `JestaConverter.Infrastructure`, or concrete processing libraries.

### `JestaConverter.Infrastructure`

Responsibilities:

- `MagickNetImageConverter` and `MagickNetFormatDetector` (using `Magick.NET-Q8-AnyCPU`).
- `ConversionService` (`Services/ConversionService.cs`) for converter capability discovery and dispatch.
- `ConversionWorkflowService` (`Services/ConversionWorkflowService.cs`) for staged upload validation, concurrency/timeout enforcement, output verification, history updates, and orphaned output cleanup if history is cleared or evicted mid-conversion.
- `ConversionHistoryService` (`Services/ConversionHistoryService.cs`) for thread-safe in-memory session history.
- `TemporaryFileManager` (`Services/TemporaryFileManager.cs`) for application-owned temporary directories and safe cleanup.
- `ServiceCollectionExtensions.cs` for DI registration (`AddJestaConverterInfrastructure`).

### `JestaConverter.Tests`

Responsibilities:

- Unit and integration tests for `Core`, `Infrastructure`, and `Web` (`StaticWorkbenchTests`, `TemporaryStorageLifecycleHostedServiceTests`, `ConversionWorkflowServiceTests`, `ConversionServiceTests`, `ConversionHistoryServiceTests`, `MagickNetImageConverterTests`, `MagickNetFormatDetectorTests`, `TemporaryFileManagerTests`, `ServiceRegistrationTests`).

---

## 4. Dependency direction

```text
JestaConverter.Web
 ├── JestaConverter.Core
 └── JestaConverter.Infrastructure
      └── JestaConverter.Core

JestaConverter.Tests
 ├── JestaConverter.Core
 ├── JestaConverter.Infrastructure
 └── JestaConverter.Web
```

1. `Core` has no project references to other JestaConverter projects.
2. `Infrastructure` references `Core`.
3. `Web` references `Core` and `Infrastructure`.
4. `Tests` references `Core`, `Infrastructure`, and `Web`.

---

## 5. Browser workbench conversion flow

1. **Capability discovery**: `wwwroot/js/capabilities.js` (backed by `wwwroot/js/browser-contracts.js`) defines supported formats, limits, and compatibility rules.
2. **Page & UI controller**: `wwwroot/converter/index.html` and `wwwroot/converter/converter.js` manage file selection, drag-and-drop, queue state, options, and downloads.
3. **Engine adapter**: `wwwroot/converter/converter-engine.js` routes `inspect` and `convert` calls to the appropriate Web Worker channel with per-category timeouts.
4. **Workers & cores**:
   - `wwwroot/js/converter.worker.js` → versioned `@imagemagick/magick-wasm` loader and binary in `/js/wasm/`
   - `wwwroot/js/spreadsheet.worker.js` → `wwwroot/js/spreadsheet-core.mjs` + `/js/vendor/fflate.mjs`
   - `wwwroot/js/document.worker.js` → `wwwroot/js/document-core.mjs` + `/js/vendor/pdf-lib.mjs` (plus `/js/vendor/pdf.min.mjs` for PDF page rendering)
   - `wwwroot/js/media.worker.js` → `wwwroot/js/media-core.mjs` + versioned FFmpeg loader and binary in `/js/wasm/`
5. **Local history & offline cache**: `wwwroot/js/local-history-store.js` stores conversion records and output blobs in IndexedDB (`jestaconverter-local`), scoped by a session cookie (`jc_browser_session`) that browsers may restore. `wwwroot/sw.js` precaches core shell, worker, and vendor assets and caches WASM binaries on first use. The versioned engine URLs keep each loader paired with its matching binary across updates.

---

## 6. Server-conversion gate (`ServerConversionOptions`)

- `ServerConversion:Enabled` defaults to `false` in `appsettings.json`.
- When `false`, `ConversionEndpoints.MapConversionEndpoints` registers no API routes and `TemporaryStorageLifecycleHostedService` is not started.
- When `true`, `ConversionEndpoints` maps only read-only GET endpoints (`/api/conversions/staged/{stagedFileId:guid}/preview` and `/api/conversions/{requestId:guid}/download`) backed by `IConversionWorkflowService`. Public upload/start HTTP endpoints are intentionally not exposed.

---

## 7. Security and resource guardrails

- Same-origin static assets only (no external CDN dependencies).
- `AllowedHosts` restricted to loopback (`localhost;127.0.0.1;[::1]`) in `appsettings.json`.
- `X-Content-Type-Options: nosniff` and explicit `Cache-Control` headers on served HTML and gated API responses.
- Upload size, output size, image dimension/pixel limits, and conversion timeouts enforced in both browser workers and `.NET` `ConversionWorkflowOptions`.
- Path-traversal protection and application-owned temp directories in `TemporaryFileManager` and `ConversionWorkflowService`.
