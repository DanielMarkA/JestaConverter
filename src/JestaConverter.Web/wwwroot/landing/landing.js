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
            var seen = {};
            var metaText = cat.sourceFormats.concat(cat.targetFormats).filter(function (f) {
                if (seen[f.id]) {
                    return false;
                }
                seen[f.id] = true;
                return true;
            }).map(function (f) {
                return f.displayName;
            }).join(", ");

            return (
                '<a href="/converter?category=' + encodeURIComponent(cat.id) + '" class="jc-land-tile">' +
                    '<span class="jc-land-tile-title">' + escapeHtml(cat.name) + "</span>" +
                    '<span class="jc-land-tile-meta jc-mono">' + escapeHtml(metaText) + "</span>" +
                "</a>"
            );
        }).join("");
    }
})();
