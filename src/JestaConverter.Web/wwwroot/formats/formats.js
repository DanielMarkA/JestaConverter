(function () {
    "use strict";

    var caps = window.jestaCapabilities;
    if (!caps) {
        return;
    }

    var state = {
        activeCategory: "all",
        query: ""
    };

    var els = {
        catPill: document.getElementById("jc-formats-cat-pill"),
        pairPill: document.getElementById("jc-formats-pair-pill"),
        filterPills: document.getElementById("jc-formats-filter-pills"),
        searchInput: document.getElementById("jc-formats-search"),
        emptyBox: document.getElementById("jc-formats-empty"),
        resetBtn: document.getElementById("jc-formats-reset-btn"),
        stack: document.getElementById("jc-formats-stack")
    };

    var CHECK_SVG =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polyline points="20 6 9 17 4 12" />' +
        "</svg>";

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function matchesQuery(category, query) {
        if (!query) {
            return true;
        }
        var haystack = [category.name, category.title, category.engine, category.tagline]
            .concat(category.utilities || [])
            .concat(category.sourceFormats.map(function (f) { return f.displayName + " " + f.extension + " " + f.id; }))
            .concat(category.targetFormats.map(function (f) { return f.displayName + " " + f.extension + " " + f.id; }))
            .join(" ")
            .toLowerCase();
        return haystack.indexOf(query) !== -1;
    }

    function renderFilterPills() {
        var categories = caps.getCategories();
        var items = [{ id: "all", name: "All" }].concat(categories.map(function (c) {
            return { id: c.id, name: c.name };
        }));

        els.filterPills.innerHTML = items.map(function (item) {
            var active = item.id === state.activeCategory;
            return (
                '<button type="button" role="tab" aria-selected="' + active + '" ' +
                'class="jc-filter-pill' + (active ? " jc-filter-pill-active" : "") + '" ' +
                'data-filter="' + escapeHtml(item.id) + '">' +
                escapeHtml(item.name) +
                "</button>"
            );
        }).join("");
    }

    function renderCategoryCard(category) {
        var pairs = caps.getPairsForCategory(category.id);
        var utilitiesHtml = (category.utilities || []).map(function (u) {
            return '<span class="jc-utility-tag">' + escapeHtml(u) + "</span>";
        }).join("");

        var targetCardsHtml = category.targetFormats.map(function (fmt) {
            var href = "/converter?category=" + encodeURIComponent(category.id) + "&target=" + encodeURIComponent(fmt.id);
            return (
                '<a href="' + href + '" class="jc-format-card">' +
                    "<div>" +
                        '<div class="jc-format-card-name">' + escapeHtml(fmt.displayName) + "</div>" +
                        '<div class="jc-format-card-detail jc-mono">' + escapeHtml(fmt.detail) + "</div>" +
                    "</div>" +
                    '<div class="jc-format-card-cta">Convert to ' + escapeHtml(fmt.displayName) + " →</div>" +
                "</a>"
            );
        }).join("");

        var headerCols = category.targetFormats.map(function (t) {
            return '<th scope="col" class="jc-mono">' + escapeHtml(t.displayName) + "</th>";
        }).join("");

        var rowsHtml = category.sourceFormats.map(function (src) {
            var allowed = category.compatibleTargets[src.id] || [];
            var cells = category.targetFormats.map(function (target) {
                if (src.id === target.id) {
                    return '<td><span class="jc-matrix-same jc-mono" title="Same format">—</span></td>';
                }
                if (allowed.indexOf(target.id) !== -1) {
                    var href = "/converter?category=" + encodeURIComponent(category.id) + "&target=" + encodeURIComponent(target.id);
                    return (
                        '<td><a href="' + href + '" class="jc-matrix-ok jc-mono" ' +
                        'aria-label="Convert ' + escapeHtml(src.displayName) + " to " + escapeHtml(target.displayName) + '" ' +
                        'title="Open Converter targeting ' + escapeHtml(target.displayName) + '">' +
                        CHECK_SVG + "<span>Yes</span></a></td>"
                    );
                }
                return '<td><span class="jc-matrix-no jc-mono" title="Not supported">×</span></td>';
            }).join("");

            return (
                "<tr>" +
                    '<th scope="row" class="jc-matrix-rowhead jc-mono">' + escapeHtml(src.displayName) + "</th>" +
                    cells +
                "</tr>"
            );
        }).join("");

        return (
            '<article class="jc-panel jc-cat-panel">' +
                '<div class="jc-cat-header">' +
                    '<div class="jc-min-w-0">' +
                        '<div class="jc-cat-title-row">' +
                            '<h2 class="jc-cat-title">' + escapeHtml(category.name) + "</h2>" +
                            '<span class="jc-pill jc-pill-emerald jc-mono">' + pairs.length + " verified pairs</span>" +
                            '<span class="jc-pill jc-pill-neutral jc-mono">' + escapeHtml(category.engine) + "</span>" +
                            '<span class="jc-pill jc-pill-neutral jc-mono">Max ' + escapeHtml(category.maxFileSizeLabel) + "</span>" +
                        "</div>" +
                        '<p class="jc-cat-tagline">' + escapeHtml(category.tagline) + "</p>" +
                        '<div class="jc-cat-utilities">' + utilitiesHtml + "</div>" +
                    "</div>" +
                    '<a href="/converter?category=' + encodeURIComponent(category.id) + '" class="jc-btn-primary">Open ' + escapeHtml(category.name) + "</a>" +
                "</div>" +
                '<div>' +
                    '<h3 class="jc-section-label">Target formats</h3>' +
                    '<div class="jc-format-chip-grid" style="margin-top: 10px;">' + targetCardsHtml + "</div>" +
                "</div>" +
                '<div class="jc-matrix-section">' +
                    '<div class="jc-matrix-header">' +
                        '<h3 class="jc-section-label">Verified format matrix</h3>' +
                        '<span class="jc-matrix-hint">Source rows → target columns · Click any cell to pre-select target</span>' +
                    "</div>" +
                    '<div class="jc-matrix-wrap">' +
                        '<table class="jc-matrix" aria-label="' + escapeHtml(category.name) + ' format compatibility matrix">' +
                            '<thead><tr><th scope="col" class="jc-matrix-corner jc-mono">Source ↓ / Target →</th>' + headerCols + "</tr></thead>" +
                            "<tbody>" + rowsHtml + "</tbody>" +
                        "</table>" +
                    "</div>" +
                "</div>" +
            "</article>"
        );
    }

    function render() {
        var summary = caps.getSummary();
        els.catPill.textContent = summary.categoryCount + " categories · " + summary.formatCount + " formats";
        els.pairPill.textContent = summary.pairCount + " verified pairs";

        renderFilterPills();

        var q = state.query.trim().toLowerCase();
        var filtered = caps.getCategories().filter(function (cat) {
            if (state.activeCategory !== "all" && cat.id !== state.activeCategory) {
                return false;
            }
            return matchesQuery(cat, q);
        });

        if (filtered.length === 0) {
            els.emptyBox.hidden = false;
            els.stack.innerHTML = "";
            return;
        }

        els.emptyBox.hidden = true;
        els.stack.innerHTML = filtered.map(renderCategoryCard).join("");
    }

    function init() {
        var params = new URLSearchParams(window.location.search);
        var catParam = (params.get("category") || "").trim().toLowerCase();
        if (catParam && caps.getCategory(catParam)) {
            state.activeCategory = catParam;
        }

        els.filterPills.addEventListener("click", function (event) {
            var btn = event.target.closest("[data-filter]");
            if (!btn) {
                return;
            }
            state.activeCategory = btn.getAttribute("data-filter") || "all";
            render();
        });

        els.searchInput.addEventListener("input", function () {
            state.query = els.searchInput.value || "";
            render();
        });

        els.resetBtn.addEventListener("click", function () {
            state.activeCategory = "all";
            state.query = "";
            els.searchInput.value = "";
            render();
        });

        render();
    }

    init();
})();
