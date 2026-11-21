# JestaConverter

**A simple, local-first file converter.**

JestaConverter is being built to make everyday file conversion
straightforward while keeping your files on your own computer. Choose a
file, select a supported output format, convert it, and download the
result---all through a clean interface hosted locally on your device.

> **Development status:** JestaConverter is currently in development.
> Features and supported formats described below represent the product
> direction and may not all be available yet.

------------------------------------------------------------------------

## Why JestaConverter?

Converting a file shouldn't mean handing it over to an unfamiliar
website or navigating a complicated tool.

JestaConverter is designed around three ideas:

-   **Your files stay local.** File conversion is intended to happen on
    your own computer, not through a remote conversion service.
-   **Keep it straightforward.** The main workflow is simple: add a
    file, choose a format, convert, and save.
-   **Grow without getting complicated.** The application is being
    designed to support different file types and utilities through a
    consistent experience.

## What we're building

JestaConverter is planned as a central place for common file conversion
and file utility tasks.

### Image conversion

Convert between supported image formats, with additional image utilities
planned.

Potential formats include:

-   PNG
-   JPEG
-   WebP
-   BMP

### Document conversion

Document format support is planned for a later release. Potential
formats include DOCX, PDF, TXT, and RTF. Availability will depend on the
capabilities of the selected processing tools.

### Spreadsheet conversion

Planned spreadsheet workflows include working with formats such as XLSX
and CSV.

### Archive tools

Future utilities may include creating and extracting ZIP archives.

### Audio and video

Audio and video conversion are longer-term goals. Potential formats
include MP3, WAV, MP4, and MKV.

**Format availability will be explicit.** Not every format can be
converted to every other format. JestaConverter will only offer
conversion options supported by the installed conversion engine.

## Designed with privacy in mind

JestaConverter is designed as a local-first application:

-   Files are processed by the application running on your computer.
-   The product does not require an account.
-   The planned core workflow does not rely on cloud file conversion.
-   Conversion history is intended to last for the current application
    session rather than being stored permanently.

Local processing is an architectural goal, not a guarantee that every
future optional integration will work offline. Any feature that
communicates with an external service should be clearly identified.

## A simple workflow

The intended conversion experience:

1.  **Add a file** --- Choose a file or drag it into the application.
2.  **Choose a format** --- See the output formats available for that
    file.
3.  **Convert** --- Start the conversion and view its status.
4.  **Save** --- Download the converted file.
5.  **Find it again** --- Review recent conversions during the current
    session.

## Project status

JestaConverter is under active development. The initial release is
focused on establishing a dependable foundation and delivering a
complete image-conversion workflow.

Planned development stages:

  -----------------------------------------------------------------------
  Stage                               Focus
  ----------------------------------- -----------------------------------
  Initial release                     Local application, image
                                      conversion, file upload and
                                      download

  Follow-up                           Batch conversion and conversion
                                      queue

  Follow-up                           Image resizing and compression

  Future                              Document, PDF, and spreadsheet
                                      utilities

  Future                              Archive tools

  Future                              Audio and video conversion
  -----------------------------------------------------------------------

The roadmap may change as features are tested and evaluated.

## Technology

JestaConverter is built with:

-   **C# and .NET 10**
-   **Blazor Web App** with Interactive Server
-   **MudBlazor** for interface components
-   **Tailwind CSS** for styling
-   **ImageSharp** for the initial image-processing implementation

## Getting started

JestaConverter is not yet at a stable public-release stage. Installation
and usage instructions will be published when a distributable release is
available.

For development information, architecture notes, and contribution setup,
refer to the project documentation maintained in the repository.

## Feedback

Suggestions, bug reports, and ideas for useful conversion workflows are
welcome. When reporting an issue, include:

-   What you were trying to do.
-   The source and target formats involved.
-   What you expected to happen.
-   What happened instead.
-   Any error message shown by the application.

Do not attach private or sensitive files to an issue. If a sample file
is necessary, use a small file that contains no personal information.

------------------------------------------------------------------------

**JestaConverter --- file conversion, kept close to home.**
