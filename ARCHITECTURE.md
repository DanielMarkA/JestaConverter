# JestaConverter — Architecture

## 1. Architectural overview

JestaConverter is a standalone Blazor WebAssembly application. Vercel serves static files; conversion, ZIP packaging, and session history all stay in the browser. The deployed app does not need an ASP.NET Core host, a backend database, or API keys.

`JestaConverter.Client` contains the UI and browser conversion engines. `JestaConverter.Core` contains .NET models and contracts, and `JestaConverter.Infrastructure` retains the Magick.NET conversion and temporary-storage implementations. The browser app does not reference or run `JestaConverter.Infrastructure`.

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

- Render the UI (`Pages/`, `Components/`, `Layout/`) for `/`, `/converter`, `/history`, `/about`, `/privacy`, and `/terms`. `App.razor` handles unknown routes.
- Keep queue and conversion state in Razor components and C# models, with browser operations provided by DI-registered services.
- Bridge to browser Web Workers through `wwwroot/js/blazor-bridge.js` and `wwwroot/converter/converter-engine.js`. Vendor modules and ImageMagick WASM ship under `wwwroot/js/`.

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
5. **Downloads & local history**: `wwwroot/js/zip-builder.js` packages batch downloads. `wwwroot/js/local-history-store.js` stores conversion records and retained output blobs in IndexedDB (`jestaconverter-local`).

---

## 6. Static hosting and resource guardrails

- Vercel publishes `dist/blazor/wwwroot` and falls back to `/index.html` for client routes.
- `wwwroot/sw.js` clears caches from the previous site for browsers that still have its service worker registered. The Blazor app does not precache assets for offline use.
- Same-origin static assets only (no external CDN dependencies).
- Immutable cache headers (`Cache-Control: public, max-age=31536000, immutable`) on `/_framework/`, `/js/wasm/`, `/js/vendor/`, and `/fonts/` in `vercel.json`, with `must-revalidate` on `/index.html` and `/sw.js`.
- The browser workbench checks file and output sizes, image dimensions, and conversion timeouts. The separate .NET workflow has its own limits in `ConversionWorkflowOptions`.
- Path-traversal protection and application-owned temp directories in `TemporaryFileManager` and `ConversionWorkflowService`.
