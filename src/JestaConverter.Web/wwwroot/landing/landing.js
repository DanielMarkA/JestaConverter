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

    var summary = caps.getSummary();
    var catsEl = document.getElementById("jc-land-stat-cats");
    var formatsEl = document.getElementById("jc-land-stat-formats");
    var pairsEl = document.getElementById("jc-land-stat-pairs");
    var quickPillsEl = document.getElementById("jc-land-quick-pills");
    var catGridEl = document.getElementById("jc-land-cat-grid");

    if (catsEl) {
        catsEl.textContent = String(summary.categoryCount);
    }
    if (formatsEl) {
        formatsEl.textContent = String(summary.formatCount);
    }
    if (pairsEl) {
        pairsEl.textContent = String(summary.pairCount);
    }

    var categories = caps.getCategories();

    if (quickPillsEl) {
        quickPillsEl.innerHTML = categories.map(function (cat) {
            return (
                '<a href="/converter?category=' + encodeURIComponent(cat.id) + '" class="jc-land-quick-pill">' +
                escapeHtml(cat.name) +
                "</a>"
            );
        }).join("");
    }

    if (catGridEl) {
        catGridEl.innerHTML = categories.map(function (cat) {
            var pairs = caps.getPairsForCategory(cat.id);
            var seen = {};
            var allFormats = cat.sourceFormats.concat(cat.targetFormats).filter(function (f) {
                if (seen[f.id]) {
                    return false;
                }
                seen[f.id] = true;
                return true;
            });

            var chipsHtml = allFormats.map(function (f) {
                return '<span class="jc-land-fmt-chip jc-mono">' + escapeHtml(f.displayName) + "</span>";
            }).join("");

            return (
                '<a href="/converter?category=' + encodeURIComponent(cat.id) + '" class="jc-panel jc-land-cat-card">' +
                    "<div>" +
                        '<div class="jc-land-cat-top">' +
                            '<h3 class="jc-land-cat-name">' + escapeHtml(cat.name) + "</h3>" +
                            '<span class="jc-pill jc-pill-neutral jc-mono">' + pairs.length + " pairs</span>" +
                        "</div>" +
                        '<p class="jc-land-cat-desc">' + escapeHtml(cat.tagline) + "</p>" +
                    "</div>" +
                    '<div class="jc-land-cat-formats">' + chipsHtml + "</div>" +
                    '<div class="jc-land-cat-link">Convert ' + escapeHtml(cat.name) + " →</div>" +
                "</a>"
            );
        }).join("");
    }
})();
