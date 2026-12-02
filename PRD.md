# JestaConverter --- Product Requirements Document

-   **Product:** JestaConverter
-   **Document status:** Historical MVP specification. See [PRODUCT.md](PRODUCT.md) for the current product and UI.
-   **Target framework:** .NET 10
-   **Primary platform:** Windows initially; keep the design portable
    where practical
-   **Application model:** Local Blazor Web App using Interactive Server

## 1. Product summary

JestaConverter is a local-first file conversion application. It provides
a straightforward interface for selecting files, choosing a supported
output format, converting files locally, and downloading the result.

The product should evolve into a modular file utility. The MVP must
prioritize a reliable end-to-end conversion workflow over broad but
incomplete format coverage.

## 2. Problem statement

Users often need to convert files between formats but may rely on
websites that require uploading private or sensitive files to remote
services. Other desktop utilities may be difficult to use, fragmented,
or overloaded with features.

JestaConverter aims to provide a simple local alternative with a
consistent interface and an architecture that can grow over time.

## 3. Product vision

Provide a centralized, approachable, extensible file conversion utility
that runs locally and keeps file processing under the user's control.

## 4. Goals

1.  Convert supported files without sending them to a cloud conversion
    service.
2.  Make the common conversion workflow understandable and quick.
3.  Clearly communicate supported formats and conversion status.
4.  Keep conversion logic independent of the Blazor UI.
5.  Make it straightforward to add conversion engines later.
6.  Keep the MVP standalone and free of account/database requirements.

## 5. Non-goals

The MVP will not:

-   Provide cloud storage or remote conversion.
-   Require user registration or authentication.
-   Persist conversion history across application restarts.
-   Depend on Jesta Core.
-   Claim universal compatibility with every file format.
-   Execute uploaded files or macros.
-   Include every planned conversion category.
-   Provide a general-purpose file manager.
-   Guarantee recovery of temporary output after the application exits.

## 6. Target users

-   Students converting academic documents and images.
-   Office users handling common file formats.
-   Individuals who want local file processing.
-   Users who prefer a single interface for common file utilities.

## 7. Core user journey

1.  User opens JestaConverter in a browser on the same computer.
2.  User chooses a file or drags it into the upload area.
3.  The application validates the file and identifies its supported
    input format.
4.  The application displays only output formats supported for that
    input.
5.  User selects an output format.
6.  User starts conversion.
7.  The application reports progress or a clear processing state.
8.  On success, the application offers the generated file for download.
9.  The conversion appears in the current session's history.
10. The user may download the output again while it remains available.

## 8. Functional requirements

### FR-01: Local application

-   The app shall run as a local ASP.NET Core application.
-   It shall bind to loopback by default.
-   It shall not require a remote account or cloud service.
-   It shall work independently of Jesta Core.

### FR-02: File selection

-   The user shall be able to select a file using a file picker.
-   The user shall be able to drag and drop a file into the upload area.
-   The UI shall display the selected filename and detected format.
-   The app shall enforce configurable file-size limits.
-   The app shall reject unsupported or invalid inputs with a useful
    message.

### FR-03: Format detection and validation

-   The app shall not rely on a filename extension alone.
-   It should inspect file signatures/content where the format supports
    reliable detection.
-   It shall distinguish unsupported formats from malformed files where
    practical.
-   It shall only offer output formats supported by an installed
    converter.

### FR-04: Conversion

-   The user shall be able to select a target format from compatible
    choices.
-   The app shall execute conversion through an application service, not
    directly inside a Razor component.
-   Conversion operations should support cancellation where practical.
-   Conversion operations should use asynchronous APIs where
    appropriate.
-   The app shall not overwrite the user's original file.
-   A conversion result shall include enough information to identify
    success or failure and the generated output.

### FR-05: Status and errors

The UI shall communicate at least these states:

-   Ready / awaiting input
-   Validating
-   Queued or waiting, if a queue is implemented
-   Processing
-   Completed
-   Failed
-   Cancelled, if cancellation is supported

Errors shown to users shall be understandable and shall not expose stack
traces or sensitive local paths.

### FR-06: Download

-   On successful conversion, the app shall provide a download action.
-   The output shall have an appropriate filename and extension.
-   The output shall remain available for re-download during the current
    session, subject to cleanup and storage limits.
-   The browser's normal download flow shall be used for the MVP.

### FR-07: Conversion history

History shall be held in memory for the current application session.

Each entry should include:

-   Unique conversion identifier
-   Original filename
-   Detected source format
-   Target format
-   Start/completion timestamp
-   Status
-   Output filename or reference, if successful
-   Safe user-facing error summary, if failed

The user shall be able to view history, download an available output
again, and clear history.

History shall not be written to a database or persisted across
application restarts.

### FR-08: Temporary file management

-   The app shall store processing artifacts in an
    application-controlled temporary location.
-   Internal filenames shall be generated by the application.
-   User-provided filenames shall be treated as display metadata, not
    trusted paths.
-   Temporary data shall be removed after its retention period, when
    history is cleared, and during application shutdown where possible.
-   The application shall handle stale temporary data from previous runs
    using a safe cleanup strategy.
-   Cleanup failures shall not crash the application.

### FR-09: UI pages

The application shall provide these main areas:

**Dashboard** - Brief product introduction. - Primary upload/convert
entry point. - Quick access to supported conversion categories. - Recent
session conversions.

**Converter** - Upload/drop zone. - Selected-file details. - Source
format. - Compatible target-format selector. - Convert action. -
Status/progress. - Download action and error feedback.

**Tools** - A place to discover available utilities. - Only implemented
tools shall appear as usable. - Planned tools may be shown as clearly
marked unavailable/future items, or omitted from the MVP.

**History** - Current-session conversion list. - Status and format
details. - Re-download action when output remains available. -
Clear-history action.

**Settings** - Basic appearance preference, if implemented. - File size
or cleanup information where useful. - Application version/about
information. - Do not introduce settings that are not backed by
implemented behavior.

## 9. Conversion categories and scope

### MVP

Start with image conversion using ImageSharp, subject to supported
formats, package licensing, and tests.

A suggested initial set is PNG, JPEG, and WebP. The exact supported
source/target matrix must be explicit and tested.

### Future categories

  Category       Possible formats/tools                  Status
  -------------- --------------------------------------- -----------------
  Images         PNG, JPEG, WebP, BMP; resize/compress   MVP / expansion
  Documents      DOCX, PDF, TXT, RTF                     Future
  Spreadsheets   XLSX, CSV                               Future
  Archives       ZIP creation/extraction                 Future
  Audio/video    MP3, WAV, MP4, MKV                      Future

A library's ability to read or write one format does not imply it can
convert every pair in the category. Document rendering, PDF conversion,
codecs, and external binaries require separate technical evaluation.

## 10. UX and visual requirements

-   The UI should feel like a polished desktop utility rather than a
    generic marketing website.
-   Use a consistent application shell and sidebar navigation.
-   Use MudBlazor for functional controls and Tailwind CSS for layout
    and utility styling.
-   Keep the primary conversion action prominent.
-   Use clear labels for source and target formats.
-   Show file size and relevant metadata when available.
-   Provide empty, loading, success, and error states.
-   Ensure keyboard accessibility and readable contrast.
-   Support common desktop viewport sizes and remain usable on narrower
    screens.
-   Avoid excessive animation and unnecessary visual clutter.

## 11. Non-functional requirements

### Performance

-   Avoid unnecessary copies of large files.
-   Use streaming or bounded buffering where practical.
-   Enforce upload and output size limits.
-   Avoid blocking the UI thread during long operations.

### Reliability

-   Handle malformed input, unsupported formats, cancellation, and
    conversion failures.
-   Do not leave incomplete output presented as a successful conversion.
-   Use unique temporary paths to avoid collisions.

### Maintainability

-   Keep UI, domain logic, and infrastructure separate.
-   Use dependency injection.
-   Prefer small, focused services.
-   Document converter capabilities and constraints.

### Extensibility

-   Add new converters through a shared abstraction and registration
    mechanism.
-   Keep format compatibility discovery separate from UI rendering.
-   Avoid format-specific branching throughout the UI.

### Privacy and security

-   No remote file processing.
-   Loopback binding by default.
-   Validate files and size limits.
-   Prevent path traversal and arbitrary filesystem access.
-   Never execute uploaded files.
-   Do not expose internal paths or exception details to users.

## 12. Suggested domain concepts

The following are conceptual names; implementation details may be
refined during development.

-   `ConversionRequest`: input reference, source format, target format,
    and operation options.
-   `ConversionResult`: success/failure, output reference, output
    filename, and safe error information.
-   `ConversionHistoryEntry`: session history metadata and output
    reference.
-   `SupportedFormat`: normalized format identifier and display
    metadata.
-   `IFileConverter`: contract implemented by conversion engines.
-   `IConversionService`: coordinates converter selection and execution.
-   `IConversionHistoryService`: manages session history.
-   `ITemporaryFileService`: owns temporary file creation and cleanup.

## 13. Acceptance criteria

The MVP is accepted when:

-   [ ] The application builds and launches locally.
-   [ ] Hosting binds to loopback by default.
-   [ ] No account or database is required.
-   [ ] A user can select and drag/drop a file.
-   [ ] File size and type validation work.
-   [ ] Unsupported inputs are rejected with a clear message.
-   [ ] Compatible target formats are shown accurately.
-   [ ] At least one real conversion path is implemented and tested.
-   [ ] The converted output can be downloaded.
-   [ ] Conversion status and errors are communicated.
-   [ ] Successful and failed conversions appear in session history.
-   [ ] History can be cleared.
-   [ ] Available outputs can be downloaded again during the session.
-   [ ] Temporary files are cleaned up on normal completion and shutdown
    best-effort.
-   [ ] Tests cover core conversion behavior and failure cases.
-   [ ] The UI does not claim unsupported conversion capabilities.

## 14. Roadmap

  Phase             Deliverable
  ----------------- -----------------------------------------------
  Foundation        Solution, projects, UI framework, styling, DI
  MVP engine        Image converter and tests
  MVP workflow      Upload, validation, conversion, download
  MVP application   Dashboard, converter, history, settings
  Reliability       Cleanup, limits, error handling, tests
  V1.x              Batch conversion, queue, image utilities
  Later             Document, spreadsheet, and archive tools
  Later             Audio/video processing
  Future            Optional Jesta Core integration

## 15. Product decisions to preserve

-   JestaConverter is standalone.
-   File processing is local.
-   No user accounts.
-   No database for MVP.
-   Conversion history is in-memory and session-scoped.
-   The browser handles downloads.
-   New formats are added through modular converter implementations.
-   Build a complete, tested vertical slice before expanding format
    coverage.
