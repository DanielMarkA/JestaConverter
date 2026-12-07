# JestaConverter

**A local-first file conversion workbench.**

JestaConverter converts images, spreadsheets, documents, audio, and video locally in your browser without uploading your files to a remote server. It is hosted by a lightweight ASP.NET Core static host and executes conversions client-side using Web Workers and WebAssembly/ESM libraries.

---

## Architecture at a glance

- **Default mode — Browser-local workbench (`JestaConverter.Web`)**:
  ASP.NET Core serves static HTML/CSS/JS pages (`wwwroot/`) and registers `StaticWorkbenchEndpoints` (`/`, `/converter`, `/history`, `/about`, `/privacy`, `/terms`). All file inspection, conversion, batch ZIP packaging, and session history happen locally in the browser via Web Workers and IndexedDB.
- **Optional .NET server engine (`JestaConverter.Core` + `JestaConverter.Infrastructure`)**:
  A retained .NET conversion and temporary-storage engine (`Magick.NET-Q8-AnyCPU`, `ConversionWorkflowService`, `TemporaryFileManager`, `ConversionHistoryService`) for self-hosted/API scenarios. It is gated behind `ServerConversion:Enabled` (default `false` in `src/JestaConverter.Web/appsettings.json`). When enabled, `ConversionEndpoints` exposes read-only preview and download GET routes (`/api/conversions/staged/{stagedFileId:guid}/preview` and `/api/conversions/{requestId:guid}/download`) and `TemporaryStorageLifecycleHostedService` manages temp-file cleanup.

## Supported browser conversion categories

- **Images** (`converter.worker.js` + `magick-wasm`): PNG, JPEG, WebP, BMP, AVIF, GIF, TIFF (plus quality, resize, and metadata stripping).
- **Spreadsheets** (`spreadsheet.worker.js` + `spreadsheet-core.mjs` + `fflate`): XLSX, CSV, TSV, JSON.
- **Documents** (`document.worker.js` + `document-core.mjs` + `pdf-lib` + `pdfjs-dist`): PDF, DOCX, Markdown, TXT, HTML, and image-to-PDF / PDF-to-image workflows.
- **Audio & Video** (`media.worker.js` + `media-core.mjs` + `ffmpeg-core`): MP3, WAV, OGG, FLAC, M4A, MP4, WebM, MKV, MOV, and GIF.

---

## Getting started

### Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) (required to build, run, and test the solution)
- [Node.js](https://nodejs.org/) (v22+ recommended; required only to run the browser matrix verification scripts or refresh vendored/WASM assets)

### Run locally (using checked-in assets)

Vendored ESM libraries (`wwwroot/js/vendor/`) and WASM binaries (`wwwroot/js/wasm/`) are checked into the repository, so you can build and run immediately without `npm install`:

```bash
dotnet restore JestaConverter.slnx
dotnet run --project src/JestaConverter.Web
```

By default, the application binds to loopback:
- `http` profile: `http://localhost:5003`
- `https` profile: `https://localhost:7114` and `http://localhost:5003`

### Refreshing vendored / WASM assets (optional)

If you update `package.json` dependencies (`@imagemagick/magick-wasm`, `@ffmpeg/core`, `fflate`, `pdf-lib`, `pdfjs-dist`), install packages and sync the browser assets:

```bash
cd src/JestaConverter.Web
npm install
npm run wasm:sync
```

This runs `src/JestaConverter.Web/scripts/sync-wasm.js` to copy the runtime bundles into `wwwroot/js/wasm/` and `wwwroot/js/vendor/`.

### Publish for deployment

The site distributes `@ffmpeg/core` 0.12.10 under GPL-2.0-or-later. Prepare the source download before creating the Release artifact (requires Node.js, `curl`, and `tar`; no npm install is needed):

```bash
npm --prefix src/JestaConverter.Web run ffmpeg:source
dotnet publish src/JestaConverter.Web -c Release
```

Deploy the full publish output. The About page links to the roughly 104 MiB source archive on the same host. Serve it alongside the WASM loader and binary and verify the download after deployment. Hosting `wwwroot` directly also requires preparing the archive first. When changing `@ffmpeg/core`, update the pinned upstream source revisions, bundle checksums, and About link together.

## Personal Use

- From the repo root, run `dotnet run --project src/JestaConverter.Web` and open [http://localhost:5003/converter](http://localhost:5003/converter). Keep `ServerConversion:Enabled` set to `false` (the default) to use the browser-local workbench.
- The browser caches the workbench on first visit. ImageMagick and FFmpeg (shared by audio and video) download from the local host on first use. With the host running, use each engine you plan to use offline, and do so again after upgrading from an older unversioned build or after an engine update. You can then convert with the host stopped by opening the same URL in the same browser profile, as long as the browser retains the cache.
- The workbench accepts up to 50 files per batch, with a 50 MB per-file limit for images, spreadsheets, and documents and 100 MB for audio and video. Output limits, image dimensions, PDF page counts, and available browser memory can also constrain conversions.
- Use **History → Clear history** to remove conversion history. To remove all local app data, including the offline cache and downloaded engines, clear site data for `http://localhost:5003` in your browser. Files already saved to your device remain there.

---

## Verification

### .NET build & test suite

```bash
dotnet test JestaConverter.slnx
```

### Browser conversion matrix checks

Run all five Node conversion matrices, workbench contract checks, and the offline cache upgrade regression check against the checked-in `wwwroot/js/` assets:

```bash
cd src/JestaConverter.Web
npm run verify
```

Individual matrices can also be run separately:

```bash
npm run wasm:verify
npm run spreadsheet:verify
npm run document:verify
npm run audio:verify
npm run video:verify
```

---

## Further documentation

- `ARCHITECTURE.md` — System architecture, worker boundaries, server-conversion gate, and file lifecycle.
- `PROJECT_STRUCTURE.md` — Repository layout, project references, and naming conventions.
