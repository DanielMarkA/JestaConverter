(function () {
    "use strict";

    var caps = window.jestaCapabilities;
    if (!caps) {
        return;
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    var tilesEl = document.getElementById("jc-land-tiles");

    if (tilesEl) {
        tilesEl.innerHTML = caps.getCategories().map(function (cat) {
            var metaText;
            if (cat.id === "audio") {
                var audioNames = cat.targetFormats.map(function (f) { return f.displayName; }).join(", ");
                var hasVideoSource = cat.sourceFormats.some(function (f) {
                    return cat.targetFormats.every(function (t) { return t.id !== f.id; });
                });
                metaText = hasVideoSource
                    ? audioNames + " · From video"
                    : audioNames;
            } else {
                var seen = {};
                metaText = cat.sourceFormats.concat(cat.targetFormats).filter(function (f) {
                    if (seen[f.id]) {
                        return false;
                    }
                    seen[f.id] = true;
                    return true;
                }).map(function (f) {
                    return f.displayName;
                }).join(", ");
            }

            return (
                '<a href="/converter?category=' + encodeURIComponent(cat.id) + '" class="jc-land-tile">' +
                    '<span class="jc-land-tile-title">' + escapeHtml(cat.name) + "</span>" +
                    '<span class="jc-land-tile-meta jc-mono">' + escapeHtml(metaText) + "</span>" +
                "</a>"
            );
        }).join("");
    }
})();
