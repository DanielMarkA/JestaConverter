# JestaConverter — Architecture

## 1. Architectural overview

JestaConverter is a local-first file conversion workbench structured around two layers:

1. **Browser-Local Workbench (`JestaConverter.Client` Blazor WebAssembly + `wwwroot/`)**:
   A standalone Blazor WebAssembly SPA that renders the UI, manages queue/settings/history state, and delegates file parsing, conversion, batch ZIP packaging, and IndexedDB persistence to browser Web Workers and ES modules via `js/blazor-bridge.js`.
2. **Retained .NET Engine (`JestaConverter.Core` + `JestaConverter.Infrastructure`)**:
   A layered .NET conversion and temporary-storage library (`Magick.NET-Q8-AnyCPU` image conversion, workflow orchestration, in-memory history, and temporary file lifecycle).

---

## 2. High-level architecture

```mermaid
flowchart TD
    U[User / Local Browser]
    B[JestaConverter.Client<br/>Blazor WASM UI + Services]
    J[js/blazor-bridge.js<br/>+ converter-engine.js]
    W[Browser Web Workers<br/>converter / spreadsheet / document]
    IDB[(Browser IndexedDB<br/>jestaconverter-local)]

    C[JestaConverter.Core<br/>Models & Interfaces]
    A[JestaConverter.Infrastructure<br/>ConversionWorkflowService & Magick.NET]
    T[(Managed Temp Storage)]

    U <--> B
    B <--> J
    J --> W
    J <--> IDB
    B --> C
    A --> C
    A <--> T
```

---

## 3. Project responsibilities

### `JestaConverter.Client`

Responsibilities:

- Render the Blazor WebAssembly UI (`Pages/`, `Components/`, `Layout/`) with client-side routing (`/`, `/converter`, `/history`, `/about`, `/privacy`, `/terms`, `/not-found`).
- Manage queue state, conversion options, settings, and history via DI services (`Services/`, `Models/`, `Formatting/`).
- Bridge to browser Web Workers (`wwwroot/js/blazor-bridge.js`, `wwwroot/converter/converter-engine.js`), vendored ESM modules (`wwwroot/js/vendor/`), WASM binaries (`wwwroot/js/wasm/`), and offline Service Worker (`wwwroot/sw.js`).

### `JestaConverter.Core`

Responsibilities:

- Domain models and enums (`ConversionRequest`, `ConversionResult`, `ConversionHistoryEntry`, `ConversionWorkflowOptions`, `StagedFile`, `SupportedFormat`, `ConversionStatus`, `ConversionErrorCode`).
- Service and converter contracts (`IFileConverter`, `IFileFormatDetector`, `IConversionService`, `IConversionWorkflowService`, `IConversionHistoryService`, `ITemporaryFileManager`).

Must not reference `JestaConverter.Client`, `JestaConverter.Infrastructure`, or concrete processing libraries.

### `JestaConverter.Infrastructure`

Responsibilities:

- `MagickNetImageConverter` and `MagickNetFormatDetector` (using `Magick.NET-Q8-AnyCPU`).
- `ConversionService` (`Services/ConversionService.cs`) for converter capability discovery and dispatch.
- `ConversionWorkflowService` (`Services/ConversionWorkflowService.cs`) for staged upload validation, concurrency/timeout enforcement, output verification, history updates, and orphaned output cleanup.
- `ConversionHistoryService` (`Services/ConversionHistoryService.cs`) for thread-safe in-memory session history.
- `TemporaryFileManager` (`Services/TemporaryFileManager.cs`) for application-owned temporary directories and safe cleanup.
- `ServiceCollectionExtensions.cs` for DI registration (`AddJestaConverterInfrastructure`).

### `JestaConverter.Tests`

Responsibilities:

- Unit and integration tests for `Core`, `Infrastructure`, and `Client` (`Client/` services & model tests, `Converters/`, `DependencyInjection/`, `Services/`).

---

## 4. Dependency direction

```text
JestaConverter.Client
 └── JestaConverter.Core

JestaConverter.Infrastructure
 └── JestaConverter.Core

JestaConverter.Tests
 ├── JestaConverter.Client
 ├── JestaConverter.Core
 └── JestaConverter.Infrastructure
```

1. `Core` has no project references to other JestaConverter projects.
2. `Client` references `Core`.
3. `Infrastructure` references `Core`.
4. `Tests` references `Client`, `Core`, and `Infrastructure`.

---

## 5. Browser workbench conversion flow

1. **Capability discovery**: `wwwroot/js/capabilities.js` (backed by `wwwroot/js/browser-contracts.js`) defines supported formats, limits, and compatibility rules.
2. **UI & state**: `Pages/Converter.razor` and `Services/BrowserConversionService.cs` manage file selection, drag-and-drop, queue state, options, and downloads.
3. **Engine adapter**: `wwwroot/js/blazor-bridge.js` and `wwwroot/converter/converter-engine.js` route `inspect` and `convert` calls to the appropriate Web Worker channel with per-category timeouts.
4. **Workers & cores**:
   - `wwwroot/js/converter.worker.js` → versioned `@imagemagick/magick-wasm` loader and binary in `/js/wasm/`
   - `wwwroot/js/spreadsheet.worker.js` → `wwwroot/js/spreadsheet-core.mjs` + `/js/vendor/fflate.mjs`
   - `wwwroot/js/document.worker.js` → `wwwroot/js/document-core.mjs` + `/js/vendor/pdf-lib.mjs` (plus `/js/vendor/pdf.min.mjs` for PDF page rendering)
5. **Local history & offline cache**: `wwwroot/js/local-history-store.js` stores conversion records and output blobs in IndexedDB (`jestaconverter-local`). `wwwroot/sw.js` precaches core shell, worker, and vendor assets and caches WASM binaries on first use.

---

## 6. Security and resource guardrails

- Same-origin static assets only (no external CDN dependencies).
- Immutable cache headers (`Cache-Control: public, max-age=31536000, immutable`) on `/_framework/`, `/js/wasm/`, `/js/vendor/`, and `/fonts/` in `vercel.json`, with `must-revalidate` on `/index.html` and `/sw.js`.
- Upload size, output size, image dimension/pixel limits, and conversion timeouts enforced in both browser workers and `.NET` `ConversionWorkflowOptions`.
- Path-traversal protection and application-owned temp directories in `TemporaryFileManager` and `ConversionWorkflowService`.
