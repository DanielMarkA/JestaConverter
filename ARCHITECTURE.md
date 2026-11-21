# JestaConverter --- Architecture

## 1. Architectural overview

JestaConverter uses a layered, modular architecture built around a
Blazor Web App hosted locally by ASP.NET Core.

The Web project handles presentation and browser interactions. Core
defines domain concepts and contracts. Infrastructure implements file
processing, conversion engines, temporary storage, and history storage.

The UI must not contain conversion-library calls or format-specific
processing logic.

## 2. High-level architecture

``` mermaid
flowchart TD
    U[User / Local Browser]
    W[JestaConverter.Web<br/>Blazor UI]
    C[JestaConverter.Core<br/>Models and Interfaces]
    A[JestaConverter.Infrastructure<br/>Implementations]
    R[Converter Registry]
    I[Image Converter]
    T[Temporary File Service]
    H[In-memory History Service]
    F[(Local Temporary Storage)]

    U <--> W
    W --> C
    W --> A
    A --> C
    A --> R
    R --> I
    A --> T
    A --> H
    T <--> F
```

The diagram represents compile-time dependencies and runtime
collaboration at a conceptual level. Web may reference Infrastructure
for dependency registration/composition, while Infrastructure references
Core to implement its contracts.

## 3. Project responsibilities

### JestaConverter.Web

Responsibilities:

-   Blazor pages and reusable components.
-   Application layout and navigation.
-   File picker and drag-and-drop interactions.
-   Upload validation at the application boundary.
-   Calling application services.
-   Displaying conversion status and errors.
-   Initiating browser downloads.
-   Registering dependencies and configuring hosting.

Must not:

-   Implement image/document/media conversion.
-   Select conversion libraries inside Razor components.
-   Own arbitrary filesystem path construction.
-   Persist conversion history to a database.

### JestaConverter.Core

Responsibilities:

-   Domain models and enums.
-   Conversion contracts.
-   Supported-format concepts.
-   Application-level business rules that do not depend on
    infrastructure.
-   Result and error abstractions.

Must not reference:

-   JestaConverter.Web
-   JestaConverter.Infrastructure
-   MudBlazor
-   ImageSharp
-   Other concrete processing libraries

Core should remain independent of UI and infrastructure implementation
details.

### JestaConverter.Infrastructure

Responsibilities:

-   Implement converter interfaces.
-   Register and discover converter implementations.
-   Use ImageSharp for the initial image conversion implementation.
-   Manage temporary files and output references.
-   Implement in-memory session history.
-   Perform safe cleanup.
-   Translate library-specific errors into safe application-level
    results.

### JestaConverter.Tests

Responsibilities:

-   Unit tests for Core behavior.
-   Converter tests using controlled sample files.
-   Service and registry tests.
-   Temporary storage and cleanup tests.
-   Validation and error-path tests.
-   Integration tests where useful.

## 4. Dependency direction

``` text
JestaConverter.Web
    |             \
    v              v
JestaConverter.Core  JestaConverter.Infrastructure
                           |
                           v
                    JestaConverter.Core

JestaConverter.Tests
    |             \
    v              v
Core          Infrastructure
```

Rules:

1.  Core has no project references to other JestaConverter projects.
2.  Infrastructure references Core.
3.  Web references Core and Infrastructure for composition and UI
    integration.
4.  Tests reference the projects they test.
5.  Infrastructure implementations are injected behind Core contracts.
6.  Do not create circular project references.

## 5. Conversion flow

``` mermaid
sequenceDiagram
    actor User
    participant UI as Blazor UI
    participant Service as Conversion Service
    participant Registry as Converter Registry
    participant Converter as Image Converter
    participant Temp as Temporary File Service
    participant History as History Service

    User->>UI: Select file and target format
    UI->>Service: Request compatible formats
    Service->>Registry: Find compatible converter
    Registry-->>Service: Converter capability
    Service-->>UI: Compatible target formats
    User->>UI: Start conversion
    UI->>Service: Convert request
    Service->>Temp: Create controlled input/output paths
    Service->>Registry: Resolve converter
    Registry-->>Service: Converter instance
    Service->>Converter: Convert asynchronously
    Converter->>Temp: Read input / write output
    Converter-->>Service: Conversion result
    Service->>History: Record result
    Service-->>UI: Status and output reference
    UI-->>User: Show download action
```

The UI should receive an application-level result, not a raw ImageSharp
object or arbitrary filesystem path.

## 6. Core contracts

A converter contract should expose its identity and capabilities and
perform conversion. One possible starting point:

``` csharp
public interface IFileConverter
{
    string Name { get; }

    IReadOnlyCollection<FormatConversion> SupportedConversions { get; }

    Task<ConversionResult> ConvertAsync(
        ConversionRequest request,
        CancellationToken cancellationToken);
}
```

`FormatConversion` represents a supported source/target pair. This is
preferable to assuming that every format a library can read can also be
written to every other format.

A service contract may look like:

``` csharp
public interface IConversionService
{
    IReadOnlyCollection<FormatConversion> GetSupportedConversions();

    Task<ConversionResult> ConvertAsync(
        ConversionRequest request,
        CancellationToken cancellationToken);
}
```

Other useful contracts:

``` csharp
public interface IConversionHistoryService
{
    IReadOnlyCollection<ConversionHistoryEntry> GetHistory();

    void Add(ConversionHistoryEntry entry);

    void Clear();
}
```

``` csharp
public interface ITemporaryFileService
{
    Task<TemporaryFile> CreateInputAsync(
        Stream source,
        string safeExtension,
        CancellationToken cancellationToken);

    TemporaryFile CreateOutput(string safeExtension);

    Task DeleteAsync(
        TemporaryFile file,
        CancellationToken cancellationToken);
}
```

These are starting contracts, not a mandate to use these exact
signatures. Keep file references controlled and avoid passing arbitrary
user-supplied paths through the domain.

## 7. Converter registry and capability discovery

The application should resolve converters through a registry or a
service that coordinates registered `IFileConverter` implementations.

The registry should:

-   Receive converter implementations through dependency injection.
-   Enumerate supported source/target pairs.
-   Resolve an implementation for a requested pair.
-   Reject unsupported pairs before conversion.
-   Avoid hard-coded format checks scattered through Razor components.

For the MVP, a simple in-process registry is sufficient. A dynamic
plugin loader is not required.

## 8. File lifecycle and storage

### Input

1.  Receive the uploaded stream at the Web boundary.
2.  Enforce a maximum file size.
3.  Generate a unique internal filename.
4.  Store the input in an application-controlled temporary directory if
    staging is required.
5.  Validate the file content before conversion.
6.  Keep the original user file unchanged.

### Output

1.  Generate a unique output path with an application-selected
    extension.
2.  Write output to a temporary or session-managed location.
3.  Verify that the output exists and is non-empty before reporting
    success.
4.  Store a controlled output reference in session history.
5.  Provide a download endpoint/action that resolves the reference
    safely.
6.  Delete output when the corresponding history entry is cleared or
    when its retention policy expires.

### Cleanup

-   Use application-owned directories and filenames.
-   Do not recursively delete user-selected directories.
-   Cleanup on completion when the output is no longer needed.
-   Preserve successful output while history promises re-download.
-   Clear session artifacts on history clear.
-   Perform best-effort cleanup during graceful shutdown.
-   On startup, clean stale artifacts only from a known
    application-owned directory and only under a safe ownership/age
    policy.

Shutdown events are not guaranteed in every crash or forced termination
scenario. Startup cleanup is therefore also necessary.

## 9. Session history lifetime

History is in-memory and session-scoped, not database-backed.

Important implementation decision:

Blazor Interactive Server can have multiple browser circuits.
Registering a history service as a singleton would mix the history of
different users/browser sessions. Register it with an appropriate
per-circuit lifetime (typically scoped) and ensure temporary output
references follow the same ownership boundary.

If the product later needs history shared across tabs or browser
sessions, define that behavior explicitly rather than silently changing
service lifetime.

## 10. Hosting and browser boundary

The ASP.NET Core process runs on the user's computer and listens on
loopback. The browser communicates with that local process.

The server-side application can process files in its own local process
and filesystem. The browser itself does not receive unrestricted
filesystem access.

For the MVP:

-   Use browser upload APIs to send selected file content to the local
    app.
-   Use the browser's normal download flow for output.
-   Do not assume the app can silently write files to arbitrary user
    folders.
-   Do not expose the app to the LAN by default.
-   Configure production and development hosting consistently for
    loopback-only use.

## 11. Security considerations

-   Enforce upload size limits at both framework and application
    boundaries.
-   Validate file content, not only extensions or MIME types.
-   Normalize format identifiers using a controlled allowlist.
-   Generate server-side filenames.
-   Prevent path traversal.
-   Do not execute uploaded content.
-   Use safe error mapping; log technical details locally without
    returning stack traces to the browser.
-   Avoid returning absolute filesystem paths.
-   Consider decompression bombs and resource exhaustion for formats
    that expand significantly.
-   Apply timeouts/cancellation and reasonable resource limits to
    expensive conversions.
-   Keep external processing binaries disabled unless explicitly
    configured and safely invoked.

## 12. Error handling

Use structured application-level failure information. Examples:

-   Unsupported source format.
-   Unsupported target format.
-   Invalid or malformed input.
-   Input exceeds configured size limit.
-   Conversion engine failure.
-   Output could not be written.
-   Operation cancelled.
-   Temporary storage unavailable.

The UI should display safe, actionable messages. Detailed exception
information should remain in local diagnostic logs.

## 13. Progress reporting

Not every conversion library reports meaningful progress.

Use a progress abstraction only where the underlying operation can
provide reliable progress. Otherwise display an indeterminate processing
state rather than inventing a percentage.

If progress is implemented, keep it separate from the conversion result
and associate it with a conversion identifier.

## 14. Testing strategy

-   Unit-test format compatibility and converter resolution.
-   Test successful conversions with small known-good fixtures.
-   Verify output signatures and that output can be reopened.
-   Test malformed, empty, oversized, and unsupported inputs.
-   Test cancellation and failure cleanup.
-   Test history isolation and clear behavior.
-   Test that output references cannot access arbitrary paths.
-   Test stale temporary file cleanup against only application-owned
    storage.

## 15. Future extensibility

Potential future converter modules:

-   Document conversion
-   PDF operations
-   Spreadsheet conversion
-   Archive creation/extraction
-   Audio/video transcoding
-   Image resize/compression

Add each category behind the same capability and conversion abstractions
where appropriate. Some categories may need specialized workflows; do
not force every utility into a generic file-to-file conversion contract
if that makes the domain less clear.

A future Jesta Core integration should be optional and isolated behind a
separate integration boundary. The standalone application must remain
fully functional without it.
