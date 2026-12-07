# JestaConverter

**Convert files in your browser. Keep them on your device.**

JestaConverter converts images, spreadsheets, and documents individually or in batches. Conversions run on your device, and session history is stored in your browser. No accounts, file uploads, or backend database are required.

[Live demo](https://jestaconverter.vercel.app) · [Supported formats](#supported-formats) · [Run locally](#run-locally)

![JestaConverter workbench after converting two CSV files to Excel, with individual save buttons and a batch ZIP download](docs/screenshots/converter.png)

## Features

- **Batch conversion:** Queue up to 50 files. Save results individually or download the batch as a ZIP.
- **Format-specific controls:** Resize images, adjust quality, strip metadata, choose spreadsheet sheets, or set the render resolution for PDF pages.
- **Local session history:** Find past conversions and re-download results that are still stored in the browser.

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
dotnet run --project src/JestaConverter.Client
```

Open the localhost URL printed in the terminal. No API keys or npm install are required.

## Development

`JestaConverter.Client` is the Blazor WebAssembly frontend. Web Workers handle conversions, and IndexedDB stores session history. See [Architecture](ARCHITECTURE.md) and [Project structure](PROJECT_STRUCTURE.md) for details.

Run the .NET test suite:

```bash
dotnet test JestaConverter.slnx
```

## Deployment

Import the repository into Vercel and leave the root directory at the repository root. [`vercel.json`](vercel.json) invokes [`scripts/vercel-build.sh`](scripts/vercel-build.sh) to publish the client to `dist/blazor/wwwroot` and configures the `/index.html` fallback for direct links and refreshes.

For another static host, publish with `dotnet publish src/JestaConverter.Client -c Release -o dist/blazor` and serve `dist/blazor/wwwroot` at the domain root with the same fallback.
