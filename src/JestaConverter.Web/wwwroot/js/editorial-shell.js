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

    var MENU_SVG =
        '<svg class="jc-ed-menu-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<line x1="3" y1="6" x2="21" y2="6" />' +
        '<line x1="3" y1="12" x2="21" y2="12" />' +
        '<line x1="3" y1="18" x2="21" y2="18" />' +
        "</svg>";

    var CLOSE_SVG =
        '<svg class="jc-ed-close-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
        '<path d="m6 6 12 12M18 6 6 18" />' +
        "</svg>";

    var SHIELD_SVG =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />' +
        "</svg>";

    var CATEGORIES = [
        { id: "image", label: "Images", hint: "PNG · WebP" },
        { id: "spreadsheet", label: "Spreadsheets", hint: "XLSX · CSV" },
        { id: "document", label: "Documents", hint: "PDF · DOCX" },
        { id: "audio", label: "Audio", hint: "MP3 · WAV" },
        { id: "video", label: "Video", hint: "MP4 · GIF" }
    ];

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
            var desktopLinks = CATEGORIES.map(function (cat) {
                return '<a href="/converter?category=' + cat.id + '" class="jc-ed-cat-link">' + cat.label + "</a>";
            }).join("");

            var mobileLinks = CATEGORIES.map(function (cat) {
                return '<a href="/converter?category=' + cat.id + '"><span>' + cat.label + '</span><small class="jc-mono">' + cat.hint + "</small></a>";
            }).join("") +
                '<a href="/history" class="jc-ed-burger-history"><span>History</span></a>';

            headerHost.innerHTML =
                '<div class="jc-ed-header-inner">' +
                    '<a href="/" class="jc-ed-brand">' + BRAND_MARK_SVG + "<span>JestaConverter</span></a>" +
                    '<nav class="jc-ed-cat-links" aria-label="File categories">' + desktopLinks + "</nav>" +
                    '<div class="jc-ed-controls">' +
                        '<button type="button" class="jc-ed-theme-btn" id="jc-ed-theme-toggle"></button>' +
                        '<details class="jc-ed-burger" id="jc-ed-burger">' +
                            '<summary aria-label="Open navigation menu" aria-expanded="false" aria-controls="jc-ed-mobile-nav">' + MENU_SVG + CLOSE_SVG + "</summary>" +
                            '<nav class="jc-ed-burger-menu" id="jc-ed-mobile-nav" aria-label="Mobile navigation">' + mobileLinks + "</nav>" +
                        "</details>" +
                    "</div>" +
                "</div>";

            var themeBtn = document.getElementById("jc-ed-theme-toggle");
            var burger = document.getElementById("jc-ed-burger");

            updateThemeButton(themeBtn);
            if (themeBtn) {
                themeBtn.addEventListener("click", function () {
                    var next = currentTheme() === "dark" ? "light" : "dark";
                    if (window.jestaTheme && typeof window.jestaTheme.set === "function") {
                        window.jestaTheme.set(next);
                    }
                    updateThemeButton(themeBtn);
                });

                var mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
                if (mq && typeof mq.addEventListener === "function") {
                    mq.addEventListener("change", function () {
                        setTimeout(function () { updateThemeButton(themeBtn); }, 0);
                    });
                }
                window.addEventListener("storage", function (event) {
                    if (!event || event.key === "jc-theme" || event.key === null) {
                        updateThemeButton(themeBtn);
                    }
                });
            }

            if (burger) {
                var burgerSummary = burger.querySelector("summary");
                var mobile = window.matchMedia("(max-width: 840px)");
                burger.addEventListener("toggle", function () {
                    burgerSummary.setAttribute("aria-expanded", String(burger.open));
                    burgerSummary.setAttribute("aria-label", burger.open ? "Close navigation menu" : "Open navigation menu");
                });
                document.addEventListener("keydown", function (event) {
                    if (burger.open && event.key === "Escape") {
                        event.preventDefault();
                        burger.open = false;
                        burgerSummary.focus();
                    }
                });
                document.addEventListener("click", function (event) {
                    if (burger.open && !burger.contains(event.target)) {
                        burger.open = false;
                    }
                });
                burger.addEventListener("focusout", function (event) {
                    if (burger.open && event.relatedTarget && !burger.contains(event.relatedTarget)) {
                        burger.open = false;
                    }
                });
                mobile.addEventListener("change", function (event) {
                    if (!event.matches) {
                        burger.open = false;
                    }
                });
            }
        }

        if (footerHost) {
            var footerLinks = [
                { id: "converter", href: "/converter", label: "Converter" },
                { id: "history", href: "/history", label: "History" },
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
