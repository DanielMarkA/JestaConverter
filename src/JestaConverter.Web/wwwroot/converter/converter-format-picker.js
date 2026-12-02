export function createFormatPicker(queue, renderApp) {
    const els = {
        formatCount: document.getElementById("jc-format-count"),
        keepFormatBtn: document.getElementById("jc-keep-format-btn"),
        formatIntro: document.getElementById("jc-format-intro"),
        formatList: document.getElementById("jc-format-list")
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

        // 3-column grid: up to 5 primary options + "More" as the 6th/last item
        // whenever there are remaining compatible formats.
        let primaryTargets = [];
        let overflowTargets = [];
        const maxPrimary = 5;
        if (targets.length > maxPrimary) {
            if (cfg.id === "image") {
                const preferredOrder = ["png", "jpeg", "webp", "avif", "bmp"];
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
        let selectedIndex = -1;
        for (let i = 0; i < orderedTargets.length; i++) {
            if (activeTarget && orderedTargets[i].id === activeTarget.id) {
                selectedIndex = i;
                break;
            }
        }
        const tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;
        const busy = isBusy();

        function formatShortDesc(format) {
            if (single && format.id === single.format.id) {
                return "Keep format";
            }
            const raw = String(format.detail || "");
            const sep = raw.indexOf("\u00b7");
            return sep >= 0 ? raw.slice(sep + 1).trim() : raw;
        }

        function createFormatButton(format, index, onAfterSelect, isMenuItem) {
            const isSelected = index === selectedIndex;
            const desc = formatShortDesc(format);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.setAttribute("role", "radio");
            btn.setAttribute("aria-checked", String(isSelected));
            btn.tabIndex = index === tabStopIndex ? 0 : -1;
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
                if (desc) {
                    btn.title = desc;
                }
                const dot = document.createElement("span");
                dot.className = "jc-format-row-dot";
                dot.setAttribute("aria-hidden", "true");
                btn.appendChild(name);
                btn.appendChild(dot);
            }

            btn.addEventListener("click", () => {
                if (onAfterSelect) {
                    onAfterSelect();
                }
                handleTargetSelected(format);
            });

            btn.addEventListener("keydown", (event) => {
                if (isBusy() || orderedTargets.length === 0) {
                    return;
                }
                let nextIndex = -1;
                if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                    nextIndex = (index + 1) % orderedTargets.length;
                } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    nextIndex = (index - 1 + orderedTargets.length) % orderedTargets.length;
                } else if (event.key === "Home") {
                    nextIndex = 0;
                } else if (event.key === "End") {
                    nextIndex = orderedTargets.length - 1;
                }
                if (nextIndex >= 0) {
                    event.preventDefault();
                    handleTargetSelected(orderedTargets[nextIndex]);
                    const buttons = els.formatList.querySelectorAll('[role="radio"]');
                    if (buttons[nextIndex]) {
                        const parentDetails = buttons[nextIndex].closest("details.jc-format-more");
                        if (parentDetails && !parentDetails.open) {
                            parentDetails.open = true;
                        }
                        buttons[nextIndex].focus();
                    }
                }
            });

            return btn;
        }

        primaryTargets.forEach((format, idx) => {
            els.formatList.appendChild(createFormatButton(format, idx, null, false));
        });

        if (overflowTargets.length > 0) {
            let selectedOverflow = null;
            for (let k = 0; k < overflowTargets.length; k++) {
                if (activeTarget && overflowTargets[k].id === activeTarget.id) {
                    selectedOverflow = overflowTargets[k];
                    break;
                }
            }

            const details = document.createElement("details");
            details.className = "jc-format-more" + (selectedOverflow ? " jc-format-more-selected" : "");

            const summary = document.createElement("summary");
            const labelSpan = document.createElement("span");
            labelSpan.className = "jc-format-more-label";
            labelSpan.textContent = selectedOverflow ? selectedOverflow.displayName : "More";

            const metaSpan = document.createElement("span");
            metaSpan.className = "jc-format-more-meta";
            const countSpan = document.createElement("span");
            countSpan.textContent = "+" + overflowTargets.length;
            metaSpan.appendChild(countSpan);
            metaSpan.appendChild(createChevronIcon());

            summary.appendChild(labelSpan);
            summary.appendChild(metaSpan);
            details.appendChild(summary);

            const menu = document.createElement("div");
            menu.className = "jc-format-more-menu";

            const heading = document.createElement("div");
            heading.className = "jc-format-more-heading";
            heading.textContent = "Remaining formats";
            menu.appendChild(heading);

            overflowTargets.forEach((format, offset) => {
                const globalIndex = primaryTargets.length + offset;
                menu.appendChild(createFormatButton(format, globalIndex, () => {
                    details.open = false;
                }, true));
            });
            details.appendChild(menu);
            els.formatList.appendChild(details);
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
            const openDetails = document.querySelector("#jc-format-list details.jc-format-more[open]");
            if (openDetails) {
                openDetails.open = false;
                const summary = openDetails.querySelector("summary");
                if (summary) {
                    summary.focus();
                }
            }
        });

        document.addEventListener("click", (event) => {
            const openDetails = document.querySelector("#jc-format-list details.jc-format-more[open]");
            if (openDetails && !openDetails.contains(event.target)) {
                openDetails.open = false;
            }
        });
    }

    return { render, bindEvents };
}