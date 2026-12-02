(function () {
    "use strict";

    var BRAND_MARK_SVG =
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<rect x="2" y="2" width="20" height="20" rx="4" fill="#1e50a2" />' +
        '<rect x="6" y="6" width="12" height="12" rx="1.5" stroke="#ffffff" stroke-width="1.8" />' +
        '<path d="M9.5 14.5L14.5 9.5M14.5 9.5H10.5M14.5 9.5V13.5" stroke="#7ee2b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />' +
        "</svg>";

    var BRAND_MARK_SM_SVG =
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<rect x="2" y="2" width="20" height="20" rx="4" fill="#1e50a2" />' +
        '<rect x="6" y="6" width="12" height="12" rx="1.5" stroke="#ffffff" stroke-width="1.8" />' +
        '<path d="M9.5 14.5L14.5 9.5M14.5 9.5H10.5M14.5 9.5V13.5" stroke="#7ee2b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />' +
        "</svg>";

    var NAV_ITEMS = [
        {
            id: "converter",
            href: "/converter",
            label: "Converter",
            icon:
                '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M7 16V4m0 0L3 8m4-4l4 4" />' +
                '<path d="M17 8v12m0 0l4-4m-4 4l-4-4" />' +
                "</svg>"
        },
        {
            id: "history",
            href: "/history",
            label: "History",
            hasCount: true,
            icon:
                '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M3 12a9 9 0 1 0 3-6.7L3 8" />' +
                '<path d="M3 3v5h5" />' +
                '<path d="M12 7v5l4 2" />' +
                "</svg>"
        }
    ];

    var SHIELD_SVG =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />' +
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

    var drawerOpen = false;
    var initialized = false;

    function currentTheme() {
        if (window.jestaTheme && typeof window.jestaTheme.get === "function") {
            return window.jestaTheme.get();
        }
        return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    }

    function updateRailThemeButton(btn) {
        var isDark = currentTheme() === "dark";
        btn.innerHTML = (isDark ? SUN_SVG : MOON_SVG) + "<span>" + (isDark ? "Daylight Workbench" : "Darkroom Slate") + "</span>";
        btn.setAttribute("aria-label", isDark ? "Switch to Daylight Workbench (light theme)" : "Switch to Darkroom Slate (dark theme)");
        btn.setAttribute("title", isDark ? "Switch to light theme" : "Switch to dark theme");
    }

    function buildShellMarkup(activeId) {
        var linksHtml = NAV_ITEMS.map(function (item) {
            var isActive = item.id === activeId;
            var cls = isActive ? "jc-nav-link jc-nav-active" : "jc-nav-link";
            var currentAttr = isActive ? ' aria-current="page"' : "";
            var countHtml = item.hasCount
                ? '<span class="jc-nav-count jc-mono" id="jc-history-count" hidden>0</span>'
                : "";
            return (
                '<a href="' + item.href + '" class="' + cls + '"' + currentAttr + ">" +
                '<span class="jc-nav-left">' + item.icon + "<span>" + item.label + "</span></span>" +
                countHtml +
                "</a>"
            );
        }).join("");

        return (
            '<a href="#main-content" class="jc-skip-link">Skip to main content</a>' +
            '<header class="jc-mobile-bar">' +
                '<button type="button" class="jc-mobile-menu-btn" id="jc-mobile-menu-btn" aria-label="Open navigation menu" aria-expanded="false" aria-controls="jc-sidebar">' +
                    '<svg id="jc-menu-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                        '<line x1="3" y1="6" x2="21" y2="6" />' +
                        '<line x1="3" y1="12" x2="21" y2="12" />' +
                        '<line x1="3" y1="18" x2="21" y2="18" />' +
                    "</svg>" +
                    '<svg id="jc-close-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" hidden>' +
                        '<line x1="18" y1="6" x2="6" y2="18" />' +
                        '<line x1="6" y1="6" x2="18" y2="18" />' +
                    "</svg>" +
                "</button>" +
                '<a href="/" class="jc-mobile-brand">' + BRAND_MARK_SM_SVG + "<span>JestaConverter</span></a>" +
            "</header>" +
            '<div class="jc-drawer-backdrop" id="jc-drawer-backdrop" hidden aria-hidden="true"></div>' +
            '<aside class="jc-sidebar" id="jc-sidebar" aria-label="Primary navigation">' +
                '<div class="jc-rail">' +
                    '<div class="jc-rail-top">' +
                        '<div class="jc-rail-brand-row">' +
                            '<a href="/" class="jc-brand">' +
                                '<div class="jc-brand-mark" aria-hidden="true">' + BRAND_MARK_SVG + "</div>" +
                                '<div><div class="jc-brand-name">JestaConverter</div></div>' +
                            "</a>" +
                            '<button type="button" class="jc-drawer-close-btn" id="jc-drawer-close-btn" aria-label="Close navigation menu">' +
                                '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                                    '<line x1="18" y1="6" x2="6" y2="18" />' +
                                    '<line x1="6" y1="6" x2="18" y2="18" />' +
                                "</svg>" +
                            "</button>" +
                        "</div>" +
                        '<nav class="jc-nav" aria-label="Workspace sections">' + linksHtml + "</nav>" +
                    "</div>" +
                    '<div class="jc-rail-footer">' +
                        '<button type="button" class="jc-rail-theme-btn" id="jc-rail-theme-toggle"></button>' +
                        '<div class="jc-session-status">' +
                            '<div class="jc-session-title">' + SHIELD_SVG + "<span>Private session</span></div>" +
                            '<p class="jc-session-detail">No uploads · Runs locally</p>' +
                        "</div>" +
                        '<nav class="jc-rail-links" aria-label="Information">' +
                            '<a href="/about">About</a>' +
                            '<a href="/privacy">Privacy</a>' +
                            '<a href="/terms">Terms</a>' +
                        "</nav>" +
                    "</div>" +
                "</div>" +
            "</aside>"
        );
    }

    function isMobileViewport() {
        return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 959px)").matches;
    }

    function syncDrawerInertState() {
        var sidebar = document.getElementById("jc-sidebar");
        var main = document.getElementById("main-content");
        var mobileBar = document.querySelector(".jc-mobile-bar");
        var isMobile = isMobileViewport();

        if (!isMobile && drawerOpen) {
            drawerOpen = false;
        }
        if (sidebar) {
            sidebar.classList.toggle("jc-sidebar-open", drawerOpen);
            if ("inert" in sidebar) {
                sidebar.inert = isMobile && !drawerOpen;
            }
        }
        if (mobileBar && "inert" in mobileBar) {
            mobileBar.inert = isMobile && drawerOpen;
        }
        if (main && "inert" in main) {
            main.inert = isMobile && drawerOpen;
        }
    }

    function setMobileDrawerOpen(open) {
        var wasOpen = drawerOpen;
        drawerOpen = Boolean(open);
        var sidebar = document.getElementById("jc-sidebar");
        var backdrop = document.getElementById("jc-drawer-backdrop");
        var menuIcon = document.getElementById("jc-menu-icon");
        var closeIcon = document.getElementById("jc-close-icon");
        var menuBtn = document.getElementById("jc-mobile-menu-btn");
        var drawerCloseBtn = document.getElementById("jc-drawer-close-btn");

        syncDrawerInertState();

        if (backdrop) {
            backdrop.hidden = !drawerOpen;
        }
        if (menuIcon) {
            menuIcon.hidden = drawerOpen;
        }
        if (closeIcon) {
            closeIcon.hidden = !drawerOpen;
        }
        if (menuBtn) {
            menuBtn.setAttribute("aria-expanded", String(drawerOpen));
            menuBtn.setAttribute("aria-label", drawerOpen ? "Close navigation menu" : "Open navigation menu");
        }

        if (drawerOpen && drawerCloseBtn) {
            requestAnimationFrame(function () {
                drawerCloseBtn.focus();
            });
        } else if (wasOpen && !drawerOpen && menuBtn && (!sidebar || sidebar.contains(document.activeElement) || document.activeElement === document.body)) {
            menuBtn.focus();
        }
    }

    function updateHistoryCount(count) {
        var badge = document.getElementById("jc-history-count");
        if (!badge) {
            return;
        }
        var numeric = typeof count === "number" && isFinite(count) ? count : 0;
        if (numeric > 0) {
            badge.textContent = String(numeric);
            badge.setAttribute("aria-label", numeric + " session conversions");
            badge.hidden = false;
        } else {
            badge.textContent = "0";
            badge.hidden = true;
        }
    }

    function refreshHistoryCount() {
        if (!window.JestaLocalHistory || typeof window.JestaLocalHistory.getCount !== "function") {
            return Promise.resolve(0);
        }
        return window.JestaLocalHistory.getCount().then(function (count) {
            updateHistoryCount(count);
            return count;
        }).catch(function () {
            return 0;
        });
    }

    function mount() {
        if (initialized) {
            return;
        }
        var shell = document.getElementById("jc-shell");
        if (!shell) {
            return;
        }

        initialized = true;
        var activeId = shell.getAttribute("data-nav-active") || "";

        if (!document.getElementById("jc-sidebar")) {
            var template = document.createElement("template");
            template.innerHTML = buildShellMarkup(activeId);
            shell.insertBefore(template.content, shell.firstChild);
        }

        var menuBtn = document.getElementById("jc-mobile-menu-btn");
        var drawerCloseBtn = document.getElementById("jc-drawer-close-btn");
        var backdrop = document.getElementById("jc-drawer-backdrop");
        var themeBtn = document.getElementById("jc-rail-theme-toggle");

        if (menuBtn) {
            menuBtn.addEventListener("click", function () {
                setMobileDrawerOpen(!drawerOpen);
            });
        }
        if (drawerCloseBtn) {
            drawerCloseBtn.addEventListener("click", function () {
                setMobileDrawerOpen(false);
            });
        }
        if (backdrop) {
            backdrop.addEventListener("click", function () {
                setMobileDrawerOpen(false);
            });
        }
        syncDrawerInertState();
        var mobileMq = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 959px)") : null;
        if (mobileMq && typeof mobileMq.addEventListener === "function") {
            mobileMq.addEventListener("change", syncDrawerInertState);
        }
        if (themeBtn) {
            updateRailThemeButton(themeBtn);
            themeBtn.addEventListener("click", function () {
                var next = currentTheme() === "dark" ? "light" : "dark";
                if (window.jestaTheme && typeof window.jestaTheme.set === "function") {
                    window.jestaTheme.set(next);
                }
                updateRailThemeButton(themeBtn);
            });

            var mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
            if (mq && typeof mq.addEventListener === "function") {
                mq.addEventListener("change", function () {
                    setTimeout(function () { updateRailThemeButton(themeBtn); }, 0);
                });
            }
            window.addEventListener("storage", function (event) {
                if (!event || event.key === "jc-theme" || event.key === null) {
                    updateRailThemeButton(themeBtn);
                }
            });
        }
        document.addEventListener("keydown", function (event) {
            if (drawerOpen && event.key === "Escape") {
                setMobileDrawerOpen(false);
            }
        });

        refreshHistoryCount();
        if (window.JestaLocalHistory && typeof window.JestaLocalHistory.onChange === "function") {
            window.JestaLocalHistory.onChange(refreshHistoryCount);
        }
    }

    window.jestaShell = {
        mount: mount,
        setMobileDrawerOpen: setMobileDrawerOpen,
        updateHistoryCount: updateHistoryCount,
        refreshHistoryCount: refreshHistoryCount
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mount);
    } else {
        mount();
    }
})();
