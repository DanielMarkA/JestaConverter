#!/usr/bin/env bash
set -euo pipefail

# Ensure .NET 10 SDK is available on Vercel's Linux build image.
export DOTNET_ROOT="${DOTNET_ROOT:-$HOME/.dotnet}"
export PATH="$DOTNET_ROOT:$DOTNET_ROOT/tools:$PATH"

if ! command -v dotnet >/dev/null 2>&1 || ! dotnet --list-sdks 2>/dev/null | grep -q '^10\.'; then
  echo "Installing .NET 10 SDK..."
  curl -sSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh
  chmod +x /tmp/dotnet-install.sh
  /tmp/dotnet-install.sh --channel 10.0 --install-dir "$DOTNET_ROOT"
  rm -f /tmp/dotnet-install.sh
fi

echo "Using dotnet $(dotnet --version)"

dotnet publish src/JestaConverter.Client/JestaConverter.Client.csproj \
  -c Release \
  -o dist/blazor \
  --nologo
