(function () {
    "use strict";

    var BRAND_MARK_SVG =
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<rect x="2" y="2" width="20" height="20" rx="4" fill="#1e50a2" />' +
        '<rect x="6" y="6" width="12" height="12" rx="1.5" stroke="#ffffff" stroke-width="1.8" />' +
        '<path d="M9.5 14.5L14.5 9.5M14.5 9.5H10.5M14.5 9.5V13.5" stroke="#7ee2b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />' +
        "</svg>";

    var SUN_SVG =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="4" />' +
        '<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />' +
        "</svg>";

    var MOON_SVG =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />' +
        "</svg>";

    var SHIELD_SVG =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />' +
        "</svg>";

    function currentTheme() {
        if (window.jestaTheme && typeof window.jestaTheme.get === "function") {
            return window.jestaTheme.get();
        }
        return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    }

    function updateThemeButton(btn) {
        if (!btn) {
            return;
        }
        var isDark = currentTheme() === "dark";
        btn.innerHTML = isDark ? SUN_SVG : MOON_SVG;
        btn.setAttribute("aria-label", isDark ? "Switch to Daylight Workbench (light theme)" : "Switch to Darkroom Slate (dark theme)");
        btn.setAttribute("title", isDark ? "Switch to light theme" : "Switch to dark theme");
    }

    function mountEditorial() {
        var headerHost = document.querySelector("[data-editorial-header]");
        var footerHost = document.querySelector("[data-editorial-footer]");
        var activePage = document.body.getAttribute("data-editorial-page") || "";

        if (headerHost) {
            headerHost.innerHTML =
                '<div class="jc-ed-header-inner">' +
                    '<a href="/" class="jc-ed-brand">' + BRAND_MARK_SVG + "<span>JestaConverter</span></a>" +
                    '<nav class="jc-ed-nav" aria-label="Primary">' +
                        '<a href="/formats" class="jc-ed-nav-link">Formats</a>' +
                        '<button type="button" class="jc-ed-theme-btn" id="jc-ed-theme-toggle"></button>' +
                        '<a href="/converter" class="jc-btn-primary jc-ed-cta">Open Converter</a>' +
                    "</nav>" +
                "</div>";

            var themeBtn = document.getElementById("jc-ed-theme-toggle");
            updateThemeButton(themeBtn);
            if (themeBtn) {
                themeBtn.addEventListener("click", function () {
                    var next = currentTheme() === "dark" ? "light" : "dark";
                    if (window.jestaTheme && typeof window.jestaTheme.set === "function") {
                        window.jestaTheme.set(next);
                    }
                    updateThemeButton(themeBtn);
                });
            }
        }

        if (footerHost) {
            var footerLinks = [
                { id: "converter", href: "/converter", label: "Converter" },
                { id: "formats", href: "/formats", label: "Formats" },
                { id: "about", href: "/about", label: "About" },
                { id: "privacy", href: "/privacy", label: "Privacy Policy" },
                { id: "terms", href: "/terms", label: "Terms of Service" }
            ];

            var linksHtml = footerLinks.map(function (link) {
                var currentAttr = link.id === activePage ? ' aria-current="page"' : "";
                return '<a href="' + link.href + '"' + currentAttr + ">" + link.label + "</a>";
            }).join("");

            footerHost.innerHTML =
                '<div class="jc-ed-footer-inner">' +
                    '<div class="jc-ed-footer-note">' +
                        SHIELD_SVG +
                        "<span>All conversions run locally in your browser. Files never leave your device.</span>" +
                    "</div>" +
                    '<nav class="jc-ed-footer-links" aria-label="Footer">' + linksHtml + "</nav>" +
                "</div>";
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mountEditorial);
    } else {
        mountEditorial();
    }
})();
