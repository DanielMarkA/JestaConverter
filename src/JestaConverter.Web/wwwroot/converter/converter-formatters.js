export function formatMediaDuration(seconds) {
    if (typeof seconds !== "number" || !isFinite(seconds) || seconds <= 0) {
        return "—";
    }
    const total = Math.round(seconds);
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
}

export function formatBytes(bytes) {
    if (typeof bytes !== "number" || !isFinite(bytes) || bytes < 0) {
        return "—";
    }
    if (bytes < 1024) {
        return bytes + " B";
    }
    const kb = bytes / 1024;
    if (kb < 1024) {
        return kb.toFixed(kb < 10 ? 2 : 1) + " KB";
    }
    const mb = kb / 1024;
    return mb.toFixed(mb < 10 ? 2 : 1) + " MB";
}

export function formatDimensions(width, height) {
    if (!width || !height) {
        return "—";
    }
    return width + " × " + height + " px";
}

export function formatDuration(ms) {
    if (typeof ms !== "number" || !isFinite(ms) || ms < 0) {
        return "";
    }
    if (ms < 1000) {
        return Math.round(ms) + " ms";
    }
    return (ms / 1000).toFixed(2) + " s";
}

export function computeDelta(sourceBytes, outputBytes) {
    if (!sourceBytes || sourceBytes <= 0 || outputBytes == null) {
        return null;
    }
    const diff = outputBytes - sourceBytes;
    const pct = Math.round((Math.abs(diff) / sourceBytes) * 100);
    const isReduction = diff < 0;
    const isIncrease = diff > 0;
    const ratio = Math.min(100, Math.max(4, Math.round((outputBytes / sourceBytes) * 100)));

    const badgeLabel = isReduction
        ? "-" + pct + "% smaller"
        : isIncrease
            ? "+" + pct + "% larger"
            : "Same size";

    const detailText = isReduction
        ? "Saved " + formatBytes(Math.abs(diff)) + " (-" + pct + "%)"
        : isIncrease
            ? "Larger by " + formatBytes(diff) + " (+" + pct + "%)"
            : "Output matches source size";

    return {
        isReduction,
        isIncrease,
        badgeLabel,
        detailText,
        barPercent: ratio
    };
}

export function createSvgIcon(pathMarkup, color) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    if (color) {
        svg.style.color = color;
    }
    svg.innerHTML = pathMarkup;
    return svg;
}
