# JestaConverter — Project Structure

`JestaConverter.Client` is the app you run locally and deploy to Vercel. The other projects provide .NET contracts, a separate .NET conversion library, and tests.

## 1. Repository tree

```text
JestaConverter/
├── docs/
│   └── screenshots/
├── scripts/
│   └── vercel-build.sh
├── ARCHITECTURE.md
├── JestaConverter.slnx
├── PROJECT_STRUCTURE.md
├── README.md
├── vercel.json
└── src/
    ├── JestaConverter.Client/
    │   ├── Components/
    │   │   └── Converter/
    │   ├── Formatting/
    │   ├── Layout/
    │   ├── Models/
    │   ├── Pages/
    │   ├── Services/
    │   ├── wwwroot/
    │   │   ├── converter/
    │   │   ├── css/
    │   │   ├── fonts/
    │   │   ├── js/
    │   │   │   ├── vendor/          # Vendored ESM bundles (fflate, pdf-lib, pdfjs-dist)
    │   │   │   ├── wasm/            # Versioned ImageMagick WASM bundle
    │   │   │   └── *.js / *.mjs     # Bridge, workers, cores, capabilities, history store
    │   │   ├── favicon.png
    │   │   ├── index.html
    │   │   └── sw.js               # Clears caches from the previous site
    │   ├── App.razor
    │   ├── Program.cs
    │   ├── _Imports.razor
    │   └── JestaConverter.Client.csproj
    │
    ├── JestaConverter.Core/
    │   ├── Enums/
    │   ├── Interfaces/
    │   ├── Models/
    │   └── JestaConverter.Core.csproj
    │
    ├── JestaConverter.Infrastructure/
    │   ├── Converters/
    │   │   └── Images/
    │   │       └── MagickNetImageConverter.cs
    │   ├── DependencyInjection/
    │   │   └── ServiceCollectionExtensions.cs
    │   ├── Services/
    │   └── JestaConverter.Infrastructure.csproj
    │
    └── JestaConverter.Tests/
        ├── Client/
        ├── Converters/
        ├── DependencyInjection/
        ├── Services/
        └── JestaConverter.Tests.csproj
```

---

## 2. Project responsibilities

### `JestaConverter.Client`

- Blazor WebAssembly SPA (`Pages/`, `Components/`, `Layout/`, `Services/`, `Models/`, `Formatting/`).
- Browser Web Workers, vendored ESM/WASM engines, and browser history storage under `wwwroot/`.
- Client entry point and DI setup (`Program.cs`, `Services/ServiceCollectionExtensions.cs`).

### `JestaConverter.Core`

- Domain contracts, models, and enums with zero dependencies on Client or Infrastructure packages.

### `JestaConverter.Infrastructure`

- Concrete .NET implementations (`Magick.NET-Q8-AnyCPU` image converter and format detector, conversion workflow, in-memory history, and temporary files). This library is outside the Blazor deployment.

### `JestaConverter.Tests`

- xUnit tests covering `Client`, `Core`, and `Infrastructure`.

---

## 3. Naming conventions

- Projects and namespaces: `JestaConverter.*`
- Classes and public members: `PascalCase`
- Interfaces: `I` prefix (e.g., `IFileConverter`, `IConversionWorkflowService`)
- Private fields: `_camelCase`
- Async methods: `Async` suffix
- Tests: `MethodName_StateUnderTest_ExpectedBehavior`
