export function createFormatPicker(queue, renderApp) {
    const els = {
        formatCount: document.getElementById("jc-format-count"),
        keepFormatBtn: document.getElementById("jc-keep-format-btn"),
        formatIntro: document.getElementById("jc-format-intro"),
        formatList: document.getElementById("jc-format-list"),
        formatMoreHost: document.getElementById("jc-format-more-host")
    };

    const {
        state,
        getCategoryConfig,
        isSpreadsheetCategory,
        getSingleItem,
        hasStagedFiles,
        isBusy,
        isLossyFormat,
        shouldIncludeSourceFormat,
        syncTargetsForUtilities,
        clearLastResultOnOptionChange,
        handleTargetSelected
    } = queue;

    function createChevronIcon() {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "jc-format-more-chev");
        svg.setAttribute("viewBox", "0 0 12 12");
        svg.setAttribute("fill", "none");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M3 4.5L6 7.5L9 4.5");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.6");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        return svg;
    }

    function render() {
        els.formatList.innerHTML = "";
        if (els.formatMoreHost) {
            els.formatMoreHost.innerHTML = "";
            els.formatMoreHost.hidden = true;
        }
        const staged = hasStagedFiles();
        const single = getSingleItem();
        const cfg = getCategoryConfig();

        // Keep the same rich target controls whether or not files are staged. With an
        // empty queue every category format is offered for pre-selection; once a file
        // is staged the list narrows to formats compatible with that source.
        const targets = staged ? state.compatibleTargets : cfg.targetFormats;
        const activeTarget = staged ? state.selectedTarget : state.preferredTarget;

        els.formatIntro.hidden = staged;
        if (!staged) {
            els.formatIntro.textContent = "Pick a target format, then add a source file.";
        }
        els.formatCount.hidden = false;
        els.formatCount.textContent = targets.length + (staged ? " available" : " formats");
        if (els.keepFormatBtn) {
            const showKeepBtn = Boolean(!isSpreadsheetCategory() && single && isLossyFormat(single.format) && !shouldIncludeSourceFormat());
            els.keepFormatBtn.hidden = !showKeepBtn;
            if (showKeepBtn) {
                els.keepFormatBtn.textContent = "Optimize " + single.format.displayName;
                els.keepFormatBtn.disabled = isBusy();
            }
        }
        els.formatList.setAttribute("role", "radiogroup");

        // 3-column grid: display all targets directly without hiding formats behind a
        // More menu when 9 or fewer formats are available (max catalog size is 7).
        let primaryTargets = [];
        let overflowTargets = [];
        const maxPrimary = 9;
        if (targets.length > maxPrimary) {
            if (cfg.id === "image") {
                const preferredOrder = ["png", "jpeg", "webp", "avif", "bmp", "gif", "tiff"];
                const chosenIds = new Set();
                preferredOrder.forEach((id) => {
                    if (primaryTargets.length >= maxPrimary) {
                        return;
                    }
                    for (let t = 0; t < targets.length; t++) {
                        if (targets[t].id === id) {
                            primaryTargets.push(targets[t]);
                            chosenIds.add(id);
                            break;
                        }
                    }
                });
                targets.forEach((fmt) => {
                    if (chosenIds.has(fmt.id)) {
                        return;
                    }
                    if (primaryTargets.length < maxPrimary) {
                        primaryTargets.push(fmt);
                        chosenIds.add(fmt.id);
                    } else {
                        overflowTargets.push(fmt);
                    }
                });
            } else {
                primaryTargets = targets.slice(0, maxPrimary);
                overflowTargets = targets.slice(maxPrimary);
            }
        } else {
            primaryTargets = targets.slice();
        }

        const orderedTargets = primaryTargets.concat(overflowTargets);
        let selectedPrimaryIndex = -1;
        for (let i = 0; i < primaryTargets.length; i++) {
            if (activeTarget && primaryTargets[i].id === activeTarget.id) {
                selectedPrimaryIndex = i;
                break;
            }
        }
        const tabStopIndex = selectedPrimaryIndex >= 0 ? selectedPrimaryIndex : 0;
        const busy = isBusy();

        const COMPACT_FORMAT_DESCS = {
            png: "Lossless",
            jpeg: "Lossy",
            webp: "Web",
            bmp: "Raw",
            avif: "Tiny",
            gif: "Indexed",
            tiff: "Archival",
            xlsx: "Excel",
            csv: "CSV",
            tsv: "TSV",
            json: "JSON",
            pdf: "Document",
            html: "Web page",
            txt: "Text",
            mp3: "Universal",
            wav: "PCM",
            ogg: "Vorbis",
            flac: "Lossless",
            m4a: "AAC",
            mp4: "H.264",
            webm: "VP8",
            mkv: "Matroska",
            mov: "MOV"
        };

        function formatShortDesc(format) {
            if (single && format.id === single.format.id) {
                return "Keep";
            }
            if (cfg.id === "document") {
                if (format.id === "png") return "Page PNG";
                if (format.id === "jpeg") return "Page JPG";
            } else if (cfg.id === "video" && format.id === "gif") {
                return "Animated";
            }
            if (COMPACT_FORMAT_DESCS[format.id]) {
                return COMPACT_FORMAT_DESCS[format.id];
            }
            const raw = String(format.detail || "");
            const sep = raw.indexOf("\u00b7");
            return sep >= 0 ? raw.slice(sep + 1).trim() : raw;
        }

        function createFormatButton(format, index, onAfterSelect, isMenuItem) {
            const isSelected = Boolean(activeTarget && format.id === activeTarget.id);
            const desc = formatShortDesc(format);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.setAttribute("role", isMenuItem ? "menuitemradio" : "radio");
            btn.setAttribute("aria-checked", String(isSelected));
            btn.tabIndex = isMenuItem ? -1 : (index === tabStopIndex ? 0 : -1);
            btn.disabled = busy;
            btn.className = "jc-format-option jc-format-radio" + (isSelected ? " jc-format-selected" : "");

            const name = document.createElement("span");
            name.className = "jc-format-radio-name";
            name.textContent = format.displayName;

            if (isMenuItem) {
                const detail = document.createElement("span");
                detail.className = "jc-format-radio-detail";
                detail.textContent = desc;
                btn.appendChild(name);
                btn.appendChild(detail);
            } else {
                const textWrap = document.createElement("span");
                textWrap.className = "jc-format-radio-text";
                textWrap.appendChild(name);
                if (desc) {
                    const detail = document.createElement("span");
                    detail.className = "jc-format-radio-detail";
                    detail.textContent = desc;
                    textWrap.appendChild(detail);
                }
                const dot = document.createElement("span");
                dot.className = "jc-format-row-dot";
                dot.setAttribute("aria-hidden", "true");
                btn.appendChild(textWrap);
                btn.appendChild(dot);
            }

            btn.addEventListener("click", () => {
                if (onAfterSelect) {
                    onAfterSelect();
                }
                handleTargetSelected(format);
            });

            if (!isMenuItem) {
                btn.addEventListener("keydown", (event) => {
                    if (isBusy() || primaryTargets.length === 0) {
                        return;
                    }
                    let nextIndex = -1;
                    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                        nextIndex = (index + 1) % primaryTargets.length;
                    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                        nextIndex = (index - 1 + primaryTargets.length) % primaryTargets.length;
                    } else if (event.key === "Home") {
                        nextIndex = 0;
                    } else if (event.key === "End") {
                        nextIndex = primaryTargets.length - 1;
                    }
                    if (nextIndex >= 0) {
                        event.preventDefault();
                        handleTargetSelected(primaryTargets[nextIndex]);
                        const buttons = els.formatList.querySelectorAll('[role="radio"]');
                        if (buttons[nextIndex]) {
                            buttons[nextIndex].focus();
                        }
                    }
                });
            }

            return btn;
        }

        primaryTargets.forEach((format, idx) => {
            els.formatList.appendChild(createFormatButton(format, idx, null, false));
        });

        if (overflowTargets.length > 0 && els.formatMoreHost) {
            let selectedOverflow = null;
            for (let k = 0; k < overflowTargets.length; k++) {
                if (activeTarget && overflowTargets[k].id === activeTarget.id) {
                    selectedOverflow = overflowTargets[k];
                    break;
                }
            }

            els.formatMoreHost.hidden = false;
            const details = document.createElement("details");
            details.className = "jc-format-more" + (selectedOverflow ? " jc-format-more-selected" : "");

            const summary = document.createElement("summary");
            summary.setAttribute("aria-haspopup", "menu");
            summary.setAttribute("aria-expanded", "false");
            if (busy) {
                summary.setAttribute("aria-disabled", "true");
            }
            if (selectedOverflow) {
                const textWrap = document.createElement("span");
                textWrap.className = "jc-format-radio-text";
                const labelSpan = document.createElement("span");
                labelSpan.className = "jc-format-more-label";
                labelSpan.textContent = selectedOverflow.displayName;
                const subSpan = document.createElement("span");
                subSpan.className = "jc-format-more-sub";
                subSpan.textContent = "Selected";
                textWrap.appendChild(labelSpan);
                textWrap.appendChild(subSpan);
                summary.appendChild(textWrap);
                summary.appendChild(createChevronIcon());
            } else {
                const labelSpan = document.createElement("span");
                labelSpan.className = "jc-format-more-label";
                labelSpan.textContent = "More";

                const metaSpan = document.createElement("span");
                metaSpan.className = "jc-format-more-meta";
                const countSpan = document.createElement("span");
                countSpan.textContent = "+" + overflowTargets.length;
                metaSpan.appendChild(countSpan);
                metaSpan.appendChild(createChevronIcon());

                summary.appendChild(labelSpan);
                summary.appendChild(metaSpan);
            }
            details.appendChild(summary);

            const menu = document.createElement("div");
            menu.className = "jc-format-more-menu";
            menu.setAttribute("role", "menu");
            menu.setAttribute("aria-label", "Additional target formats");

            const heading = document.createElement("div");
            heading.className = "jc-format-more-heading";
            heading.textContent = "Remaining formats";
            menu.appendChild(heading);

            const menuItems = overflowTargets.map((format, offset) => {
                const itemBtn = createFormatButton(format, primaryTargets.length + offset, () => {
                    details.open = false;
                }, true);
                itemBtn.addEventListener("keydown", (event) => {
                    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                        event.preventDefault();
                        menuItems[(offset + 1) % menuItems.length].focus();
                    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                        event.preventDefault();
                        menuItems[(offset - 1 + menuItems.length) % menuItems.length].focus();
                    } else if (event.key === "Home") {
                        event.preventDefault();
                        menuItems[0].focus();
                    } else if (event.key === "End") {
                        event.preventDefault();
                        menuItems[menuItems.length - 1].focus();
                    }
                });
                menu.appendChild(itemBtn);
                return itemBtn;
            });

            details.addEventListener("toggle", () => {
                summary.setAttribute("aria-expanded", String(details.open));
                if (details.open && menuItems.length > 0) {
                    const checkedIdx = overflowTargets.findIndex((fmt) => activeTarget && fmt.id === activeTarget.id);
                    const focusTarget = menuItems[checkedIdx >= 0 ? checkedIdx : 0];
                    requestAnimationFrame(() => focusTarget.focus());
                }
            });

            details.appendChild(menu);
            els.formatMoreHost.appendChild(details);
        }
    }

    function bindEvents() {
        if (els.keepFormatBtn) {
            els.keepFormatBtn.addEventListener("click", () => {
                const single = getSingleItem();
                if (isBusy() || !single) {
                    return;
                }
                state.utilities.keepSourceFormat = true;
                syncTargetsForUtilities();
                state.selectedTarget = single.format;
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape") {
                return;
            }
            const openDetails = document.querySelector("#jc-format-more-host details.jc-format-more[open]");
            if (openDetails) {
                openDetails.open = false;
                const summary = openDetails.querySelector("summary");
                if (summary) {
                    summary.focus();
                }
            }
        });

        document.addEventListener("click", (event) => {
            const openDetails = document.querySelector("#jc-format-more-host details.jc-format-more[open]");
            if (openDetails && !openDetails.contains(event.target)) {
                openDetails.open = false;
            }
        });
    }

    return { render, bindEvents };
}