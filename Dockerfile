FROM node:22-bookworm AS ffmpeg-source
WORKDIR /source
COPY src/JestaConverter.Web/package.json ./
COPY src/JestaConverter.Web/scripts/package-ffmpeg-source.mjs ./scripts/
COPY src/JestaConverter.Web/wwwroot/ ./wwwroot/
RUN npm run ffmpeg:source

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /repo
COPY src/ ./src/
COPY --from=ffmpeg-source /source/wwwroot/third-party/ ./src/JestaConverter.Web/wwwroot/third-party/
RUN dotnet publish src/JestaConverter.Web/JestaConverter.Web.csproj -c Release -o /publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=10000
EXPOSE 10000
COPY --from=build /publish/ ./
USER $APP_UID
ENTRYPOINT ["dotnet", "JestaConverter.Web.dll"]
