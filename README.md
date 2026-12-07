# JestaConverter

**Convert files in your browser. Keep them on your device.**

JestaConverter is a local-first workbench for images, spreadsheets, and documents. Drop in a file or a batch, choose an output format, and save the results. There are no accounts or file uploads.

[Run locally](#run-locally) · [Supported formats](#supported-formats) · [Screenshots](#screenshots) · [Deploy](#deploy)

![JestaConverter workbench after converting two CSV files to Excel, with individual save buttons and a batch ZIP download](docs/screenshots/converter.png)

## Features

- **Batch conversion:** Queue up to 50 files. Save results individually or download the batch as a ZIP.
- **Format-specific controls:** Resize images, adjust quality, strip metadata, choose spreadsheet sheets, or set the render resolution for PDF pages.
- **Local session history:** Find past conversions and re-download results that are still stored in the browser.
- **Offline use:** After the app and the engines you need are cached, convert files without a connection.

## Supported formats

| Category | Formats and workflows |
| --- | --- |
| Images | PNG, JPEG, WebP, BMP, AVIF, GIF, TIFF |
| Spreadsheets | XLSX, CSV, TSV, JSON |
| Documents | PDF, DOCX, Markdown, TXT, HTML; images to PDF and PDF pages to images |

The workbench shows the outputs available for each input. Files are limited to 50 MB each. Output size, image dimensions, PDF page count, and available browser memory can also limit a conversion.

## Run locally

Install the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0), then run this from the repository root:

```bash
dotnet run --project src/JestaConverter.Web --launch-profile http
```

Open [localhost:5003/converter](http://localhost:5003/converter). The browser libraries and WASM binaries are included in the repository, so no npm install is needed. The optional `https` launch profile also serves [localhost:7114](https://localhost:7114).

**Going offline?** Open the app while the host is reachable. Run an image conversion if you’ll need ImageMagick offline: the browser downloads it on first use and after engine updates. Reopen the same URL in the same browser profile while the cache is still retained.

**Clearing local data?** Use **History → Clear History** to remove saved conversion history. Clear the site’s data in your browser to also remove the offline cache and downloaded engines. Files you’ve already saved to your device stay there.

## Screenshots

### Home

![JestaConverter home page with an Open Converter button and cards for images, spreadsheets, and documents](docs/screenshots/home.png)

### Session history

![Session History showing two completed CSV-to-XLSX conversions and their download actions](docs/screenshots/history.png)

## Deploy

### Vercel Hobby

Import the repository into Vercel on the Hobby plan and leave the project root at the repository root. [`vercel.json`](vercel.json) runs [`scripts/vercel-build.sh`](scripts/vercel-build.sh) to install the .NET 10 SDK (if needed), publish the [`JestaConverter.Client`](src/JestaConverter.Client) Blazor WebAssembly app to `dist/blazor/wwwroot`, and serve SPA fallback routes to `/index.html`. Use the included HTTPS `vercel.app` address and verify a conversion and sub-page refresh in a real browser.

### ASP.NET Core or Docker

Publish the app with the .NET 10 SDK:

```bash
dotnet publish src/JestaConverter.Web -c Release
```

Deploy the full publish output to an HTTPS site at the domain root. Leave `ServerConversion:Enabled` set to `false` for browser-only use. The host needs to serve the roughly 15 MiB ImageMagick WASM binary.

Use the [Dockerfile](Dockerfile) for container hosts that expect an HTTP service on port `10000`.

## Development

ASP.NET Core serves the workbench. Web Workers run conversions in the browser, which also packages ZIP downloads and stores session history in IndexedDB. The optional .NET engine is disabled by default and exposes read-only preview and download routes when enabled. See [Architecture](ARCHITECTURE.md) and [Project structure](PROJECT_STRUCTURE.md) for details.

### Verification

Run the .NET suite and the Node-based conversion matrices, workbench contract checks, and offline cache upgrade check. Node.js 22 or later is recommended.

```bash
dotnet test JestaConverter.slnx
npm --prefix src/JestaConverter.Web run verify
```

To run one matrix, use the `wasm:verify`, `spreadsheet:verify`, or `document:verify` script in [`src/JestaConverter.Web`](src/JestaConverter.Web).

### Refresh vendored assets

From `src/JestaConverter.Web`, run `npm install` after updating the dependencies, then `npm run wasm:sync` to refresh the browser bundles.
