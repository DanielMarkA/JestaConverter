# JestaConverter

**Convert files in your browser. Keep them on your device.**

JestaConverter is a local-first workbench for images, spreadsheets, documents, audio, and video. Drop in a file or a batch, choose an output format, and save the results. There are no accounts or file uploads.

[Run locally](#run-locally) · [Supported formats](#supported-formats) · [Screenshots](#screenshots) · [Self-host](#self-host)

![JestaConverter workbench after converting two CSV files to Excel, with individual save buttons and a batch ZIP download](docs/screenshots/converter.png)

## Features

- **Batch conversion:** Queue up to 50 files. Save results individually or download the batch as a ZIP.
- **Format-specific controls:** Resize images, adjust quality, strip metadata, choose spreadsheet sheets, or extract audio from video.
- **Local session history:** Find past conversions and re-download results that are still stored in the browser.
- **Offline use:** After the app and the engines you need are cached, convert files without a connection.

## Supported formats

| Category | Formats and workflows |
| --- | --- |
| Images | PNG, JPEG, WebP, BMP, AVIF, GIF, TIFF |
| Spreadsheets | XLSX, CSV, TSV, JSON |
| Documents | PDF, DOCX, Markdown, TXT, HTML; images to PDF and PDF pages to images |
| Audio | MP3, WAV, OGG, FLAC, M4A; audio extraction from video |
| Video | MP4, WebM, MKV, MOV; video to GIF |

The workbench shows the outputs available for each input. Images, spreadsheets, and documents are limited to 50 MB per file; audio and video are limited to 100 MB per file. Output size, image dimensions, PDF page count, and available browser memory can also limit a conversion.

## Run locally

Install the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0), then run this from the repository root:

```bash
dotnet run --project src/JestaConverter.Web --launch-profile http
```

Open [localhost:5003/converter](http://localhost:5003/converter). The browser libraries and WASM binaries are included in the repository, so no npm install is needed. The optional `https` launch profile also serves [localhost:7114](https://localhost:7114).

**Going offline?** Use each engine you need while the host is reachable. ImageMagick and FFmpeg download on first use, including after engine updates. Reopen the same URL in the same browser profile while the cache is still retained.

**Clearing local data?** Use **History → Clear History** to remove saved conversion history. Clear the site’s data in your browser to also remove the offline cache and downloaded engines. Files you’ve already saved to your device stay there.

## Screenshots

### Home

![JestaConverter home page with an Open Converter button and cards for all five conversion categories](docs/screenshots/home.png)

### Session history

![Session History showing two completed CSV-to-XLSX conversions and their download actions](docs/screenshots/history.png)

## Self-host

Prepare the FFmpeg source download before publishing. This step requires [Node.js](https://nodejs.org/), `curl`, and `tar`; it does not require an npm install.

```bash
npm --prefix src/JestaConverter.Web run ffmpeg:source
dotnet publish src/JestaConverter.Web -c Release
```

Deploy the full publish output to an HTTPS site at the domain root. Leave `ServerConversion:Enabled` set to `false` for browser-only use. The host needs to serve the roughly **104 MiB source archive** and **31 MiB FFmpeg WASM binary**.

The app distributes `@ffmpeg/core` 0.12.10 under GPL-2.0-or-later. The About page links to the source archive, build scripts, and license texts on the same host. Verify the source download and a real-browser conversion after deployment. If you host `wwwroot` directly, prepare the archive first and serve it with the rest of the app.

## Development

ASP.NET Core serves the workbench. Web Workers run conversions in the browser, which also packages ZIP downloads and stores session history in IndexedDB. The optional .NET engine is disabled by default and exposes read-only preview and download routes when enabled. See [Architecture](ARCHITECTURE.md) and [Project structure](PROJECT_STRUCTURE.md) for details.

### Verification

Run the .NET suite and the Node-based conversion matrices, workbench contract checks, and offline cache upgrade check. Node.js 22 or later is recommended.

```bash
dotnet test JestaConverter.slnx
npm --prefix src/JestaConverter.Web run verify
```

To run one matrix, use the `wasm:verify`, `spreadsheet:verify`, `document:verify`, `audio:verify`, or `video:verify` script in [`src/JestaConverter.Web`](src/JestaConverter.Web).

### Refresh vendored assets

From `src/JestaConverter.Web`, run `npm install` after updating the dependencies, then `npm run wasm:sync` to refresh the browser bundles. When updating FFmpeg, review the upstream source revisions, bundle checksums, and About page notice together.
