import { GalleryViewers } from "./gallery-viewers";
import { ImageReview } from "./image-review";

export interface SimilarityRow {
    key: string;
    lpips: number;
    settings: "same" | "different" | "unknown";
}

export interface SimilarityPair {
    a: string;
    b: string;
    rows: SimilarityRow[];
}

export interface SimilarityData {
    galleryId?: string;
    axesFingerprint?: string;
    skippedValues?: Record<string, string[]>;
    expected_rows: number;
    pairs: SimilarityPair[];
}

export interface GridViewerValue {
    key: string;
    title: string;
}

export interface GridViewerAxis {
    id: string;
    title: string;
    values: GridViewerValue[];
}

interface ColumnDrag {
    handle: HTMLButtonElement;
    row: HTMLTableRowElement;
    pointerId: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    started: boolean;
    frame?: number;
    target?: { row: HTMLTableRowElement; after: boolean } | null;
}

export const RunningGridSimilarityMath = {
    summarize(pair: SimilarityPair | null | undefined, expected: number) {
        const valid = (pair?.rows || []).filter((row) =>
            Number.isFinite(row.lpips),
        );
        const count = valid.length;
        return {
            count,
            complete: expected > 0 && count === expected,
            mean: count
                ? valid.reduce((sum, row) => sum + row.lpips, 0) / count
                : null,
            worst: count
                ? valid.reduce((worst, row) => Math.max(worst, row.lpips), 0)
                : null,
            different: valid.some((row) => row.settings === "different"),
            unknown: valid.some((row) => row.settings === "unknown"),
        };
    },

    key(a: string, b: string) {
        return [a, b].sort().join("|");
    },

    fromReference(
        columns: string[],
        pairs: SimilarityPair[],
        expected: number,
        reference: string,
    ) {
        if (!columns.includes(reference)) {
            return [...columns];
        }
        const distances = new Map<string, number>();
        for (const pair of pairs) {
            if (pair.a !== reference && pair.b !== reference) {
                continue;
            }
            const score = RunningGridSimilarityMath.summarize(pair, expected);
            if (score.complete && score.mean != null) {
                distances.set(
                    pair.a === reference ? pair.b : pair.a,
                    score.mean,
                );
            }
        }
        const others = columns.filter((key) => key !== reference);
        others.sort((a, b) => {
            const left = distances.get(a),
                right = distances.get(b);
            if (left == null || right == null) {
                return left == null ? (right == null ? 0 : 1) : -1;
            }
            return left - right || a.localeCompare(b);
        });
        return [reference, ...others];
    },

    chain(columns: string[], pairs: SimilarityPair[], expected: number) {
        const remaining = new Set([...columns].sort());
        const distances = new Map<string, number>();
        const candidates = [];
        for (const pair of pairs) {
            const score = RunningGridSimilarityMath.summarize(pair, expected);
            if (
                score.complete &&
                score.mean != null &&
                pair.a !== pair.b &&
                remaining.has(pair.a) &&
                remaining.has(pair.b)
            ) {
                const keys: [string, string] =
                    pair.a < pair.b ? [pair.a, pair.b] : [pair.b, pair.a];
                distances.set(
                    RunningGridSimilarityMath.key(...keys),
                    score.mean,
                );
                candidates.push({ keys, distance: score.mean });
            }
        }
        candidates.sort(
            (a, b) =>
                a.distance - b.distance ||
                RunningGridSimilarityMath.key(...a.keys).localeCompare(
                    RunningGridSimilarityMath.key(...b.keys),
                ),
        );
        const nearest = (from: string) => {
            let best: { key: string; distance: number } | null = null;
            for (const key of remaining) {
                const distance = distances.get(
                    RunningGridSimilarityMath.key(from, key),
                );
                if (distance != null && (!best || distance < best.distance)) {
                    best = { key, distance };
                }
            }
            return best;
        };
        const order: string[] = [];
        while (remaining.size) {
            const next = order.length ? nearest(order[order.length - 1]) : null;
            if (next) {
                order.push(next.key);
                remaining.delete(next.key);
                continue;
            }
            const pair = candidates.find((candidate) =>
                candidate.keys.every((key) => remaining.has(key)),
            );
            if (!pair) {
                order.push(...columns.filter((key) => remaining.has(key)));
                break;
            }
            const [a, b] = pair.keys;
            remaining.delete(a);
            remaining.delete(b);
            if (
                (nearest(a)?.distance ?? Infinity) <
                (nearest(b)?.distance ?? Infinity)
            ) {
                order.push(b, a);
            } else {
                order.push(a, b);
            }
        }
        return order;
    },
};

function visibilityCheckbox(axis: GridViewerAxis, value: GridViewerValue) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = value.key;
    checkbox.checked = canShowVal(axis.id, value.key);
    checkbox.setAttribute("aria-label", `Show ${axis.title}: ${value.title}`);
    checkbox.addEventListener("change", () => {
        setShowVal(axis.id, value.key, checkbox.checked);
        toggleShowVal(axis.id, value.key);
    });
    return checkbox;
}

function showAllValues(axis: GridViewerAxis) {
    for (const value of axis.values) {
        setShowVal(axis.id, value.key, true);
    }
    fillTable();
}

function addHeightControl(panel: HTMLElement, name: string) {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "running-similarity-height";
    handle.textContent = "↕ Resize height";
    handle.title =
        "Drag up or down. Click to fit all items or restore the default height.";
    handle.setAttribute("aria-label", `Resize height of ${name}`);
    let startY = 0;
    let startHeight = 0;
    let dragged = false;
    handle.addEventListener("pointerdown", (event) => {
        if (!event.isPrimary || event.button !== 0) {
            return;
        }
        startY = event.clientY;
        startHeight = panel.getBoundingClientRect().height;
        dragged = false;
        handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
        if (!handle.hasPointerCapture(event.pointerId)) {
            return;
        }
        const delta = event.clientY - startY;
        if (dragged || Math.abs(delta) >= 3) {
            dragged = true;
            panel.style.height = `${Math.max(0, startHeight + delta)}px`;
        }
    });
    handle.addEventListener("click", (event) => {
        if (event.detail === 0 || !dragged) {
            panel.style.height =
                panel.scrollHeight > panel.clientHeight ? "auto" : "";
        }
    });
    panel.after(handle);
}

export class RunningGridSimilarityPage {
    // Ordering and comparisons always use the first generator axis, in every layout.
    readonly axis!: GridViewerAxis;
    readonly table!: HTMLElement;
    readonly original!: GridViewerValue[];
    customOrder!: string[];
    imagesAcross = 0;
    unanchoredOrder = "saved";
    lastReference!: string;
    readonly storageKey!: string;
    readonly pairs!: Map<string, SimilarityPair>;
    readonly titles!: Map<string, string>;
    readonly panel!: HTMLDetailsElement;
    readonly order!: HTMLSelectElement;
    readonly status!: HTMLElement;
    readonly reference!: HTMLSelectElement;
    readonly badges!: HTMLInputElement;
    readonly size!: HTMLInputElement;
    readonly scoreBody!: HTMLTableSectionElement;
    readonly scoreScroll!: HTMLDivElement;
    readonly observer!: MutationObserver;
    readonly review!: ImageReview;
    readonly imageModal?: HTMLElement | null;
    readonly imageObserver?: MutationObserver;
    private readonly axisFilters = new Map<string, (role?: string) => void>();
    private identityImage?: HTMLImageElement;
    private imageNameExpanded = false;
    private columnDrag: ColumnDrag | null = null;
    private changesetText = "";

    constructor(public readonly data: SimilarityData) {
        const axis = typeof rawData === "undefined" ? null : rawData.axes[0];
        const table = document.getElementById("image_table");
        if (
            !axis ||
            !(table instanceof HTMLTableElement) ||
            !axis.values.length
        ) {
            return;
        }
        this.axis = axis;
        this.table = table;
        this.original = [...this.axis.values];
        this.customOrder = this.original.map((value) => value.key);
        this.lastReference = this.original[0].key;
        this.storageKey = `running-grid-view-v1:${window.location.pathname}`;
        this.pairs = new Map(
            data.pairs.map((pair) => [
                RunningGridSimilarityMath.key(pair.a, pair.b),
                pair,
            ]),
        );
        this.titles = new Map(
            this.original.map((value) => [value.key, value.title]),
        );
        this.panel = document.createElement("details");
        this.panel.className = "running-similarity";
        this.panel.open = true;
        this.panel.setAttribute("aria-label", "Grid view");
        const changesetHint = data.axesFingerprint
            ? "Export unchecked axis values and rows or columns with every image X-marked across the full grid."
            : "Export unchecked axis values. Refresh the gallery page from Grid Tweaks to include complete X-marked rows and columns.";
        this.panel.innerHTML = `
            <summary class="running-similarity-summary">View <span class="running-similarity-count"></span></summary>
            <div class="running-similarity-content">
            <div class="running-similarity-toolbar">
                <label class="running-similarity-select-field">Column order <select class="running-similarity-order">
                    <option value="saved">Saved order</option><option value="custom">Custom order</option><option value="chain">Similarity chain</option>
                    <option value="reference">Similarity to selected column</option>
                </select></label>
                <label class="running-similarity-select-field running-similarity-reference-field" hidden>Reference column
                    <select class="running-similarity-reference"><option value="">None — restore previous order</option></select>
                </label>
                <label><input type="checkbox" class="running-similarity-badges"> Show row scores</label>
                <div class="running-similarity-size-controls">
                    <label title="Resize images to fit this many across the screen. Scroll sideways for the remaining columns.">Images per row
                        <input class="running-similarity-size" type="number" min="1" step="1" placeholder="Default" aria-label="Images per row">
                    </label>
                    <button class="running-similarity-size-reset" type="button" disabled>Reset size</button>
                </div>
            </div>
            <div class="running-similarity-image-review">
                <label><input type="checkbox" class="running-similarity-only-hidden"> Show only hidden images</label>
                <span class="running-similarity-hint">Hover an image and press X to hide or restore it. Arrow keys move the selection. Esc clears it. Press C on two images to compare.</span>
                <span class="running-similarity-review-status" role="status"></span>
            </div>
            <p class="running-similarity-order-note" role="status"></p>
                <div class="running-similarity-controls">
                    <span class="running-similarity-hint">Drag handles to reorder. Uncheck a name to hide matching images.</span>
                    <button type="button" class="running-similarity-show-all"></button>
                </div>
                <div class="running-similarity-scroll"><table class="running-similarity-scores">
                    <thead><tr><th scope="col" aria-label="Reorder"></th><th scope="col">Show</th><th scope="col" class="running-similarity-comparison-axis"></th><th scope="col">Compared with</th><th scope="col" title="Average LPIPS across matching images from these two columns. Lower means more alike.">Difference ↓</th></tr></thead>
                    <tbody></tbody></table></div>
            <div class="running-similarity-axis-filters"></div>
            <div class="running-similarity-export" hidden>
                <div class="running-similarity-export-controls">
                    <button type="button" class="running-similarity-copy-changeset" disabled>Copy changeset</button>
                    <span class="running-similarity-hint">${changesetHint}</span>
                </div>
                <p class="running-similarity-export-status running-similarity-hint" role="status"></p>
                <textarea class="running-similarity-changeset" aria-label="Changeset JSON" rows="6" readonly hidden spellcheck="false"></textarea>
            </div>
            <p class="running-similarity-status" role="status" hidden></p>
            </div>`;
        this.table.closest(".image_table_box")?.before(this.panel);
        this.order = this.control<HTMLSelectElement>(
            ".running-similarity-order",
        );
        this.status = this.control<HTMLElement>(".running-similarity-status");
        this.reference = this.control<HTMLSelectElement>(
            ".running-similarity-reference",
        );
        this.badges = this.control<HTMLInputElement>(
            ".running-similarity-badges",
        );
        this.size = this.control<HTMLInputElement>(".running-similarity-size");
        for (const value of this.original) {
            const option = document.createElement("option");
            option.value = value.key;
            option.textContent = value.title;
            this.reference.appendChild(option);
        }
        const usable = data.pairs.some(
            (pair) =>
                RunningGridSimilarityMath.summarize(pair, data.expected_rows)
                    .complete,
        );
        this.control<HTMLOptionElement>(
            '.running-similarity-order [value="chain"]',
        ).disabled = !usable;
        if (!usable) {
            this.status.hidden = false;
            this.status.textContent =
                "Open Grid Tweaks and select Analyze similarity to score saved images.";
        }
        this.order.addEventListener("change", () => {
            if (this.order.value === "reference") {
                this.reference.value = this.lastReference;
                setShowVal(this.axis.id, this.reference.value, true);
            } else {
                this.unanchoredOrder = this.order.value;
                this.reference.value = "";
            }
            this.sort();
        });
        this.reference.addEventListener("change", () => {
            this.order.value = this.reference.value
                ? "reference"
                : this.unanchoredOrder;
            if (this.reference.value) {
                this.lastReference = this.reference.value;
                setShowVal(this.axis.id, this.reference.value, true);
            }
            this.sort();
        });
        this.badges.addEventListener("change", () => this.render());
        this.size.addEventListener("input", () => {
            if (this.size.validity.rangeOverflow) {
                this.size.value = this.size.max;
            }
            if (this.size.validity.valid) {
                this.imagesAcross = this.size.value
                    ? Number(this.size.value)
                    : 0;
                this.applyImageSizing();
                this.savePreferences();
            }
        });
        const resetSize = () => {
            this.size.value = "";
            this.imagesAcross = 0;
            this.applyImageSizing();
            this.savePreferences();
        };
        this.control<HTMLButtonElement>(
            ".running-similarity-size-reset",
        ).addEventListener("click", resetSize);
        document
            .getElementById("autoScaleImages")
            ?.addEventListener("change", resetSize);
        window.addEventListener("resize", () => this.applyImageSizing());
        this.panel.addEventListener("toggle", () => {
            this.cancelColumnDrag();
            this.savePreferences();
        });
        const resetVisibility = this.control<HTMLButtonElement>(
            ".running-similarity-show-all",
        );
        resetVisibility.textContent = `Show all ${axis.title} values`;
        resetVisibility.addEventListener("click", () => showAllValues(axis));
        this.control<HTMLButtonElement>(
            ".running-similarity-copy-changeset",
        ).addEventListener("click", () => void this.copyChangeset());
        for (const otherAxis of rawData.axes.slice(1)) {
            this.addAxisFilter(otherAxis);
        }
        this.scoreBody = this.control<HTMLTableSectionElement>("tbody");
        this.scoreScroll = this.control<HTMLDivElement>(
            ".running-similarity-scroll",
        );
        addHeightControl(this.scoreScroll, "score table");
        this.scoreBody.addEventListener("pointerdown", (event) =>
            this.startColumnDrag(event),
        );
        this.scoreBody.addEventListener("pointermove", (event) =>
            this.updateColumnDrag(event),
        );
        this.scoreBody.addEventListener("pointerup", (event) =>
            this.finishColumnDrag(event),
        );
        this.scoreBody.addEventListener("pointercancel", () =>
            this.cancelColumnDrag(),
        );
        this.scoreBody.addEventListener("lostpointercapture", () =>
            this.cancelColumnDrag(),
        );
        this.scoreBody.addEventListener("keydown", (event) =>
            this.columnDragKey(event),
        );
        const viewers = new GalleryViewers(table);
        this.imageModal = viewers.full.modal;
        this.review = new ImageReview(
            table,
            this.control(".running-similarity-only-hidden"),
            this.control(".running-similarity-review-status"),
            viewers,
            () => this.renderChangeset(),
        );
        this.review.onlyHidden.addEventListener("change", () =>
            this.savePreferences(),
        );
        this.restorePreferences(usable);
        // Core replaces the table contents on axis, visibility and layout changes. Own badges only alter cells.
        this.observer = new MutationObserver(() => this.render());
        this.observer.observe(this.table, { childList: true });
        if (this.imageModal) {
            this.imageObserver = new MutationObserver(() =>
                this.renderImageIdentity(),
            );
            this.imageObserver.observe(viewers.full.content, {
                childList: true,
            });
            this.renderImageIdentity();
        }
        this.sort();
    }

    private control<T extends HTMLElement = HTMLElement>(selector: string): T {
        const element = this.panel.querySelector<T>(selector);
        if (!element) {
            throw new Error(`Missing grid view control: ${selector}`);
        }
        return element;
    }

    applyImageSizing() {
        const headers =
            this.table.querySelectorAll<HTMLTableCellElement>(
                "tr:first-child th",
            );
        const columns = Math.max(0, headers.length - 1);
        this.size.max = String(Math.max(1, columns));
        this.size.disabled = !columns;
        if (this.imagesAcross > columns && columns > 0) {
            this.imagesAcross = columns;
            this.size.value = String(columns);
        }
        this.control<HTMLButtonElement>(
            ".running-similarity-size-reset",
        ).disabled = !this.imagesAcross;
        this.table.classList.toggle(
            "running-grid-sized",
            this.imagesAcross > 0 && columns > 0,
        );
        if (!this.imagesAcross || !columns) {
            this.table.style.removeProperty("width");
            for (const header of headers) {
                header.style.removeProperty("width");
            }
            return;
        }
        const viewport = document.documentElement.clientWidth;
        let labelWidth = 1;
        const label = this.table.querySelector(".axis_label_td");
        if (label) {
            const style = getComputedStyle(label);
            const padding =
                parseFloat(style.paddingLeft) +
                parseFloat(style.paddingRight) +
                1;
            for (const text of this.table.querySelectorAll(
                ".axis_label_td b",
            )) {
                labelWidth = Math.max(
                    labelWidth,
                    Math.ceil(text.getBoundingClientRect().width + padding),
                );
            }
        }
        const columnWidth = Math.max(
            1,
            (viewport - labelWidth - 2) / this.imagesAcross,
        );
        this.table.style.width = `${labelWidth + columnWidth * columns}px`;
        this.table.style.setProperty(
            "--running-grid-image-width",
            `${Math.max(1, columnWidth - 2)}px`,
        );
        for (let i = 0; i < headers.length; i++) {
            headers[i].style.width = `${i ? columnWidth : labelWidth}px`;
        }
    }

    startColumnDrag(event: PointerEvent) {
        const handle =
            event.target instanceof Element
                ? event.target.closest<HTMLButtonElement>(
                      ".running-similarity-grip",
                  )
                : null;
        const row = handle?.closest("tr");
        if (
            !handle ||
            !row ||
            handle.disabled ||
            event.button !== 0 ||
            !event.isPrimary ||
            this.columnDrag
        ) {
            return;
        }
        event.preventDefault();
        handle.focus({ preventScroll: true });
        this.columnDrag = {
            handle,
            row,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            x: event.clientX,
            y: event.clientY,
            started: false,
        };
        handle.setPointerCapture(event.pointerId);
    }

    updateColumnDrag(event: PointerEvent) {
        const drag = this.columnDrag;
        if (!drag || drag.pointerId !== event.pointerId) {
            return;
        }
        event.preventDefault();
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (
            !drag.started &&
            Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 5
        ) {
            drag.started = true;
            drag.row.classList.add("running-similarity-dragging");
            this.scrollColumnDrag();
        }
        if (drag.started) {
            this.markColumnDrop();
        }
    }

    markColumnDrop() {
        const drag = this.columnDrag;
        if (!drag) {
            return;
        }
        drag.target?.row.classList.remove(
            "running-similarity-drop-before",
            "running-similarity-drop-after",
        );
        drag.target = null;
        const bounds = this.scoreScroll.getBoundingClientRect();
        if (
            drag.x < bounds.left ||
            drag.x > bounds.right ||
            drag.y < bounds.top ||
            drag.y > bounds.bottom
        ) {
            return;
        }
        const rows = Array.from(this.scoreBody.rows);
        const original = rows.indexOf(drag.row);
        rows.splice(original, 1);
        let index = rows.findIndex(
            (row) =>
                drag.y < row.getBoundingClientRect().top + row.offsetHeight / 2,
        );
        const after = index < 0;
        index = after ? rows.length : index;
        if (index === original) {
            return;
        }
        const row = rows[after ? rows.length - 1 : index];
        drag.target = { row, after };
        row.classList.add(
            after
                ? "running-similarity-drop-after"
                : "running-similarity-drop-before",
        );
    }

    scrollColumnDrag() {
        const drag = this.columnDrag;
        if (!drag?.started) {
            return;
        }
        const bounds = this.scoreScroll.getBoundingClientRect();
        const top = Math.max(0, bounds.top),
            bottom = Math.min(window.innerHeight, bounds.bottom);
        if (
            drag.x >= bounds.left &&
            drag.x <= bounds.right &&
            drag.y >= top &&
            drag.y <= bottom
        ) {
            this.scoreScroll.scrollTop +=
                drag.y < top + 40 ? -8 : drag.y > bottom - 32 ? 8 : 0;
            this.markColumnDrop();
        }
        drag.frame = requestAnimationFrame(() => this.scrollColumnDrag());
    }

    cancelColumnDrag() {
        const drag = this.columnDrag;
        if (!drag) {
            return;
        }
        this.columnDrag = null;
        if (drag.frame != null) {
            cancelAnimationFrame(drag.frame);
        }
        drag.target?.row.classList.remove(
            "running-similarity-drop-before",
            "running-similarity-drop-after",
        );
        drag.row.classList.remove("running-similarity-dragging");
        if (drag.handle.hasPointerCapture(drag.pointerId)) {
            drag.handle.releasePointerCapture(drag.pointerId);
        }
    }

    finishColumnDrag(event: PointerEvent) {
        if (!this.columnDrag || this.columnDrag.pointerId !== event.pointerId) {
            return;
        }
        this.updateColumnDrag(event);
        const { row, target } = this.columnDrag;
        this.cancelColumnDrag();
        const column = row.dataset.column;
        const targetColumn = target?.row.dataset.column;
        if (target && column && targetColumn) {
            this.moveColumn(column, targetColumn, target.after);
        }
    }

    columnDragKey(event: KeyboardEvent) {
        if (event.key === "Escape") {
            this.cancelColumnDrag();
            return;
        }
        const handle =
            event.target instanceof Element
                ? event.target.closest<HTMLButtonElement>(
                      ".running-similarity-grip",
                  )
                : null;
        if (
            !handle ||
            handle.disabled ||
            this.columnDrag ||
            !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
        ) {
            return;
        }
        event.preventDefault();
        const keys = this.axis.values.map((value) => value.key);
        const index = keys.indexOf(handle.value);
        const after = event.key === "ArrowDown" || event.key === "End";
        const target =
            event.key === "Home"
                ? 0
                : event.key === "End"
                  ? keys.length - 1
                  : index + (after ? 1 : -1);
        if (target >= 0 && target < keys.length && target !== index) {
            this.moveColumn(handle.value, keys[target], after);
        }
    }

    moveColumn(column: string, target: string, after: boolean) {
        const keys = this.axis.values.map((value) => value.key);
        if (
            column === target ||
            !keys.includes(column) ||
            !keys.includes(target)
        ) {
            return;
        }
        keys.splice(keys.indexOf(column), 1);
        keys.splice(keys.indexOf(target) + (after ? 1 : 0), 0, column);
        this.customOrder = keys;
        this.order.value = this.unanchoredOrder = "custom";
        this.reference.value = "";
        this.sort();
    }

    renderImageIdentity() {
        if (!this.imageModal) {
            return;
        }
        const image = this.imageModal?.querySelector<HTMLImageElement>(
            ".imageview_popup_modal_img",
        );
        if (!image || image === this.identityImage) {
            return;
        }
        this.identityImage = image;
        const path =
            typeof popoverLastImg === "undefined"
                ? null
                : popoverLastImg?.dataset.img_path;
        if (!path) {
            return;
        }
        const parts = path.split("/");
        const values = rawData.axes.map((axis, index) =>
            axis.values.find((value) => value.key === parts[index]),
        );
        if (!values[0]) {
            return;
        }
        const fullName = values[0].title;
        const shortName =
            this.axis.title.toLowerCase() === "model"
                ? fullName
                      .split(/[\\/]/)
                      .pop()
                      ?.replace(
                          /\.(safetensors|gguf|ckpt|pt|pth|sft|bin)$/i,
                          "",
                      )
                : `${this.axis.title}: ${fullName}`;
        const badge = document.createElement("div");
        badge.className =
            "running-grid-image-identity image_fullview_extra_buttons";
        badge.setAttribute("aria-live", "polite");
        badge.setAttribute("aria-atomic", "true");
        const name = document.createElement("button");
        name.type = "button";
        name.className = "running-grid-image-name";
        name.title = fullName;
        name.setAttribute(
            "aria-label",
            `${this.axis.title}: ${fullName}. Toggle full name.`,
        );
        const updateName = () => {
            name.textContent = this.imageNameExpanded
                ? fullName
                : (shortName ?? fullName);
            name.setAttribute(
                "aria-expanded",
                this.imageNameExpanded ? "true" : "false",
            );
        };
        name.addEventListener("click", () => {
            this.imageNameExpanded = !this.imageNameExpanded;
            updateName();
        });
        updateName();
        badge.appendChild(name);
        const coordinates = document.createElement("div");
        coordinates.className = "running-grid-image-coordinates";
        coordinates.textContent = rawData.axes
            .slice(1)
            .map((axis, index) => {
                const value = values[index + 1];
                return value ? `${axis.title} ${value.title}` : "";
            })
            .filter(Boolean)
            .join(" · ");
        if (coordinates.textContent) {
            badge.appendChild(coordinates);
        }
        image.closest(".imageview_modal_inner_div")?.append(badge);
    }

    restorePreferences(usable: boolean) {
        try {
            const stored: unknown = JSON.parse(
                localStorage.getItem(this.storageKey) ?? "null",
            );
            const saved = stored as Record<string, unknown> | null;
            if (!saved || typeof saved !== "object") {
                return;
            }
            const keys = this.original.map((value) => value.key);
            if (Array.isArray(saved.customOrder)) {
                this.customOrder = [
                    ...new Set([
                        ...saved.customOrder.filter(
                            (key): key is string =>
                                typeof key === "string" && keys.includes(key),
                        ),
                        ...keys,
                    ]),
                ];
            }
            this.unanchoredOrder =
                saved.unanchoredOrder === "custom"
                    ? "custom"
                    : saved.unanchoredOrder === "chain" && usable
                      ? "chain"
                      : "saved";
            if (
                typeof saved.reference === "string" &&
                this.titles.has(saved.reference)
            ) {
                this.lastReference = saved.reference;
            }
            this.order.value =
                saved.order === "reference"
                    ? "reference"
                    : saved.order === "custom"
                      ? "custom"
                      : saved.order === "chain" && usable
                        ? "chain"
                        : "saved";
            if (
                typeof saved.imagesAcross === "number" &&
                Number.isSafeInteger(saved.imagesAcross) &&
                saved.imagesAcross >= 1
            ) {
                this.imagesAcross = saved.imagesAcross;
                this.size.value = String(saved.imagesAcross);
            }
            this.reference.value =
                this.order.value === "reference" ? this.lastReference : "";
            this.badges.checked = saved.badges === true;
            this.review.onlyHidden.checked = saved.onlyHiddenImages === true;
            this.panel.open = saved.panelOpen !== false;
            // Older galleries stored the comparison axis separately from the remaining axes.
            const visibility = (saved.axisVisibility ?? {
                ...(saved.rowVisibility as Record<string, unknown>),
                [this.axis.id]: saved.visibility,
            }) as Record<string, Record<string, unknown>>;
            for (const axis of rawData.axes) {
                for (const value of axis.values) {
                    const show = visibility[axis.id]?.[value.key];
                    if (typeof show === "boolean") {
                        setShowVal(axis.id, value.key, show);
                    }
                }
            }
        } catch {
            // Blocked browser storage or an obsolete value must not prevent using a portable gallery.
        }
    }

    savePreferences() {
        try {
            localStorage.setItem(
                this.storageKey,
                JSON.stringify({
                    order: this.order.value,
                    reference: this.lastReference,
                    unanchoredOrder: this.unanchoredOrder,
                    customOrder: this.customOrder,
                    imagesAcross: this.imagesAcross,
                    badges: this.badges.checked,
                    onlyHiddenImages: this.review.onlyHidden.checked,
                    panelOpen: this.panel.open,
                    axisVisibility: Object.fromEntries(
                        rawData.axes.map((axis) => [
                            axis.id,
                            Object.fromEntries(
                                axis.values.map((value) => [
                                    value.key,
                                    canShowVal(axis.id, value.key),
                                ]),
                            ),
                        ]),
                    ),
                }),
            );
        } catch {
            // Storage is optional; controls still work for the current visit.
        }
    }

    sort() {
        this.cancelColumnDrag();
        let order = this.original.map((value) => value.key);
        if (this.reference.value) {
            order = RunningGridSimilarityMath.fromReference(
                order,
                this.data.pairs,
                this.data.expected_rows,
                this.reference.value,
            );
        } else if (this.order.value === "chain") {
            order = RunningGridSimilarityMath.chain(
                order,
                this.data.pairs,
                this.data.expected_rows,
            );
        } else if (this.order.value === "custom") {
            order = this.customOrder;
        }
        const rank = new Map(order.map((key, index) => [key, index]));
        this.axis.values = [...this.original].sort(
            (a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0),
        );
        if (this.order.value !== "saved") {
            const x = document.getElementById(
                `x_${this.axis.id}`,
            ) as HTMLInputElement | null;
            if (x && !x.checked) {
                if (getCurrentSelectedAxis("y") === this.axis.id) {
                    document
                        .getElementById(`y_${getCurrentSelectedAxis("x")}`)
                        ?.click();
                }
                x.click();
            }
        }
        fillTable();
        this.render();
    }

    references() {
        const result = new Map<string, string | null>();
        let previous: string | null = null;
        for (const value of this.axis.values) {
            if (!canShowVal(this.axis.id, value.key)) {
                continue;
            }
            result.set(value.key, this.reference.value || previous);
            previous = value.key;
        }
        return result;
    }

    render() {
        this.renderChangeset();
        this.review.render();
        this.cancelColumnDrag();
        this.applyImageSizing();
        const roles = new Map<string, string>();
        // Core gives the primary axes precedence over repeated secondary selections.
        for (const [slot, label] of [
            ["x", "Columns"],
            ["y", "Rows"],
            ["x2", "Column groups"],
            ["y2", "Row groups"],
        ] as const) {
            const id = getCurrentSelectedAxis(slot);
            if (!roles.has(id)) {
                roles.set(id, label);
            }
        }
        for (const [axisId, updateFilter] of this.axisFilters) {
            updateFilter(roles.get(axisId));
        }
        const comparisonRole = roles.get(this.axis.id);
        this.control(".running-similarity-comparison-axis").textContent =
            comparisonRole
                ? `${comparisonRole} · ${this.axis.title}`
                : this.axis.title;
        this.control<HTMLElement>(
            ".running-similarity-reference-field",
        ).hidden = this.order.value !== "reference";
        const shown = getShownItemsOfAxis(this.axis).length;
        this.control(".running-similarity-count").textContent =
            `${this.axis.title} · ${shown} of ${this.original.length} shown`;
        this.control<HTMLButtonElement>(
            ".running-similarity-show-all",
        ).disabled = shown === this.original.length;
        const orderNote = this.reference.value
            ? `Each column is compared with ${this.titles.get(this.reference.value)}${canShowVal(this.axis.id, this.reference.value) ? " (first column)" : " (hidden reference)"}.`
            : this.order.value === "chain"
              ? "Closest pair first, then the closest remaining column. Each entry is compared with the previous visible entry in this list."
              : `${this.order.value === "custom" ? "Custom order, saved in this browser." : "Saved gallery order."} Each entry is compared with the previous visible entry in this list.`;
        this.control(".running-similarity-order-note").textContent =
            `${orderNote} Difference averages matching image pairs; lower means more alike.`;
        const body = this.scoreBody;
        const active = document.activeElement;
        const focused =
            body.contains(active) &&
            (active instanceof HTMLButtonElement ||
                active instanceof HTMLInputElement)
                ? active.value
                : null;
        const gripFocused = document.activeElement?.classList.contains(
            "running-similarity-grip",
        );
        const scroll = this.scoreScroll;
        const scrollTop = scroll.scrollTop,
            scrollLeft = scroll.scrollLeft;
        const rows = document.createDocumentFragment();
        let focusedControl: HTMLButtonElement | HTMLInputElement | null = null;
        const references = this.references();
        for (const value of this.axis.values) {
            const column = value.key,
                reference = references.get(column);
            const visible = canShowVal(this.axis.id, column);
            const compared = reference != null && column !== reference;
            const pair =
                reference == null
                    ? undefined
                    : this.pairs.get(
                          RunningGridSimilarityMath.key(column, reference),
                      );
            const score = RunningGridSimilarityMath.summarize(
                pair,
                this.data.expected_rows,
            );
            const row = document.createElement("tr");
            row.dataset.column = column;
            row.dataset.reference = reference ?? "";
            row.classList.toggle("running-similarity-hidden-column", !visible);
            const gripCell = document.createElement("td");
            const grip = document.createElement("button");
            grip.type = "button";
            grip.className = "running-similarity-grip";
            grip.value = column;
            grip.textContent = "⠿";
            grip.disabled = this.axis.values.length < 2;
            grip.setAttribute("aria-label", `Reorder ${value.title}`);
            grip.title =
                "Drag to reorder. Keyboard: Up/Down, Home/End. Changes stay in this browser.";
            gripCell.appendChild(grip);
            row.appendChild(gripCell);
            const checkCell = document.createElement("td");
            const checkbox = visibilityCheckbox(this.axis, value);
            checkbox.className = "running-similarity-visible";
            checkbox.id = `running-similarity-visible-${column}`;
            checkCell.appendChild(checkbox);
            row.appendChild(checkCell);
            const nameCell = document.createElement("td");
            const nameLabel = document.createElement("label");
            nameLabel.className = "running-similarity-column-name";
            nameLabel.htmlFor = checkbox.id;
            nameLabel.textContent = value.title;
            nameCell.appendChild(nameLabel);
            row.appendChild(nameCell);
            const values = [
                compared
                    ? this.titles.get(reference)
                    : !visible
                      ? "Hidden"
                      : column === reference
                        ? "Reference column"
                        : "First visible column",
                compared
                    ? score.mean != null
                        ? `${score.mean.toFixed(5)}${score.complete ? "" : " (partial)"}`
                        : "Not scored"
                    : "—",
            ];
            for (const text of values) {
                const cell = document.createElement("td");
                cell.textContent = text ?? "";
                row.appendChild(cell);
            }
            if (compared) {
                (row.lastElementChild as HTMLTableCellElement).title =
                    `${value.title} compared with ${this.titles.get(reference)}. Average LPIPS over ${score.count} of ${this.data.expected_rows} matching image pairs. Lower means more alike.`;
            }
            rows.appendChild(row);
            if (focused === column) {
                focusedControl = gripFocused ? grip : checkbox;
            }
        }
        body.replaceChildren(rows);
        focusedControl?.focus({ preventScroll: true });
        scroll.scrollTop = scrollTop;
        scroll.scrollLeft = scrollLeft;
        this.renderBadges(references);
        this.savePreferences();
    }

    private renderChangeset() {
        const galleryId =
            this.data.galleryId ||
            window.location.pathname.match(
                /\/Grids\/RunningGrid\/[\da-f]{64}\/([\da-f]{32})(?:\/index\.html|\/)?$/i,
            )?.[1];
        if (!galleryId) {
            return;
        }
        const axesFingerprint = this.data.axesFingerprint;
        const coverage = axesFingerprint ? this.getMarkedCoverage() : [];
        const remove = rawData.axes
            .map((axis, index) => {
                const values: string[] = [];
                const markedValues: string[] = [];
                for (const { key } of axis === this.axis
                    ? this.original
                    : axis.values) {
                    if (!canShowVal(axis.id, key)) {
                        values.push(key);
                    } else if (coverage[index]?.has(key)) {
                        markedValues.push(key);
                    }
                }
                return {
                    axis: axis.id,
                    values,
                    ...(markedValues.length ? { markedValues } : {}),
                };
            })
            .filter(
                ({ values, markedValues }) =>
                    values.length || markedValues?.length,
            );
        const json = remove.length
            ? JSON.stringify(
                  {
                      format: "gridtweaks-changeset",
                      version: 1,
                      galleryId,
                      ...(remove.some(({ markedValues }) => markedValues)
                          ? { axesFingerprint }
                          : {}),
                      remove,
                  },
                  null,
                  2,
              )
            : "";
        this.control<HTMLElement>(".running-similarity-export").hidden = false;
        if (json === this.changesetText) {
            return;
        }
        this.changesetText = json;
        this.control<HTMLButtonElement>(
            ".running-similarity-copy-changeset",
        ).disabled = !json;
        this.control(".running-similarity-export-status").textContent = "";
        const output = this.control<HTMLTextAreaElement>(
            ".running-similarity-changeset",
        );
        output.hidden = true;
        output.value = "";
    }

    private getMarkedCoverage(): Set<string>[] {
        const markedPaths = this.review.markedPaths();
        if (!markedPaths.size) {
            return [];
        }
        const activeKeys = rawData.axes.map((axis) => {
            const skipped = new Set(this.data.skippedValues?.[axis.id]);
            return new Set(
                axis.values
                    .map(({ key }) => key)
                    .filter((key) => !skipped.has(key)),
            );
        });
        const combinations = activeKeys.reduce(
            (count, keys) => count * keys.size,
            1,
        );
        if (!combinations || !Number.isSafeInteger(combinations)) {
            return [];
        }
        // Each valid path contributes once to the count for each axis value it contains.
        const byAxis = activeKeys.map(() => new Map<string, number>());
        for (const path of markedPaths) {
            const keys = path.split("/");
            if (
                keys.length !== activeKeys.length ||
                !keys.every((key, index) => activeKeys[index].has(key))
            ) {
                continue;
            }
            for (const [index, key] of keys.entries()) {
                const counts = byAxis[index];
                counts.set(key, (counts.get(key) ?? 0) + 1);
            }
        }
        return byAxis.map((counts, index) => {
            const required = combinations / activeKeys[index].size;
            const fullyMarked = new Set<string>();
            for (const [key, count] of counts) {
                if (count === required) {
                    fullyMarked.add(key);
                }
            }
            return fullyMarked;
        });
    }

    private async copyChangeset() {
        const json = this.changesetText;
        if (!json) {
            return;
        }
        const status = this.control(".running-similarity-export-status");
        const output = this.control<HTMLTextAreaElement>(
            ".running-similarity-changeset",
        );
        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(json);
                if (json === this.changesetText) {
                    output.hidden = true;
                    status.textContent = "Changeset copied.";
                }
                return;
            } catch {
                // Clipboard access may be denied. Let the user copy the JSON.
            }
        }
        if (json === this.changesetText) {
            output.value = json;
            output.hidden = false;
            output.focus();
            output.select();
            status.textContent = "Copy the selected changeset JSON.";
        }
    }

    private addAxisFilter(axis: GridViewerAxis) {
        const section = document.createElement("section");
        section.className = "running-similarity-axis-filter";
        section.setAttribute("aria-label", axis.title);
        const controls = document.createElement("div");
        controls.className = "running-similarity-controls";
        const heading = document.createElement("span");
        heading.className = "running-similarity-axis-heading";
        const reset = document.createElement("button");
        reset.type = "button";
        reset.textContent = `Show all ${axis.title} values`;
        reset.addEventListener("click", () => showAllValues(axis));
        controls.append(heading, reset);
        const list = document.createElement("div");
        list.className = "running-similarity-axis-values";
        section.append(controls, list);
        addHeightControl(list, `${axis.title} values`);
        const checks = axis.values.map((value) => {
            const label = document.createElement("label");
            const check = visibilityCheckbox(axis, value);
            label.append(check, document.createTextNode(value.title));
            list.appendChild(label);
            return check;
        });
        this.control(".running-similarity-axis-filters").appendChild(section);
        this.axisFilters.set(axis.id, (role) => {
            section.hidden = !role;
            if (!role) {
                return;
            }
            for (const check of checks) {
                check.checked = canShowVal(axis.id, check.value);
            }
            const shown = checks.filter((check) => check.checked).length;
            heading.textContent = `${role} · ${axis.title} · ${shown} of ${checks.length} shown`;
            reset.disabled = shown === checks.length;
        });
    }

    renderBadges(references: Map<string, string | null>) {
        for (const old of this.table.querySelectorAll(
            ".running-similarity-badge",
        )) {
            old.remove();
        }
        if (!this.badges.checked) {
            return;
        }
        for (const image of this.table.querySelectorAll<HTMLImageElement>(
            ".table_img[data-img_path]",
        )) {
            const parts = image.dataset.img_path?.split("/");
            const column = parts?.shift();
            if (!parts || !column) {
                continue;
            }
            const rowKey = parts.join("/");
            const reference = references.get(column);
            const pair =
                reference == null
                    ? undefined
                    : this.pairs.get(
                          RunningGridSimilarityMath.key(column, reference),
                      );
            const row = pair?.rows.find(
                (item) => item.key === rowKey && Number.isFinite(item.lpips),
            );
            const badge = document.createElement("div");
            badge.className = "running-similarity-badge";
            badge.dataset.reference = reference || "";
            const label = this.reference.value
                ? "selected reference"
                : "previous column";
            badge.textContent =
                reference == null
                    ? "First column"
                    : column === reference
                      ? "Reference"
                      : row
                        ? `vs ${label} · LPIPS ${row.lpips.toFixed(5)}`
                        : `Not scored vs ${label}`;
            badge.title =
                reference == null
                    ? "No previous visible column."
                    : `Compared with ${this.titles.get(reference)}, same row.`;
            image.parentElement?.appendChild(badge);
        }
    }
}

// Core's auto-loc fragment contains five switches, four layout slots, then
// one selected key per axis. Its trailing hide entries refer to whole axis values.
function reconcileGalleryLocation(axes: GridViewerAxis[]) {
    const original = window.location.hash;
    if (!original.startsWith("#auto-loc,")) {
        return;
    }
    const [layout, ...options] = original.split("&");
    const valid = new Set(
        axes.flatMap((axis) =>
            axis.values.map((value) => `${axis.id},${value.key}`),
        ),
    );
    const retained = options.filter(
        (option) => !option.startsWith("hide=") || valid.has(option.slice(5)),
    );
    const fields = layout.split(",");
    const selectedStart = 10;
    if (fields.length === selectedStart + axes.length) {
        const hidden = new Set(retained);
        for (const [index, axis] of axes.entries()) {
            const position = selectedStart + index;
            if (!valid.has(`${axis.id},${fields[position]}`)) {
                const fallback =
                    axis.values.find(
                        (value) => !hidden.has(`hide=${axis.id},${value.key}`),
                    ) ?? axis.values[0];
                if (fallback) {
                    fields[position] = fallback.key;
                }
            }
        }
    }
    const repaired = [fields.join(","), ...retained].join("&");
    if (repaired !== original) {
        history.replaceState(history.state, "", repaired);
    }
}

if (typeof window !== "undefined") {
    // The published page loads this script in its head. Reconcile as soon
    // as data.js executes, before proc.js reads the saved location.
    const onGridDataLoad = (event: Event) => {
        if (
            event.target instanceof HTMLScriptElement &&
            new URL(event.target.src, document.baseURI).pathname.endsWith(
                "/data.js",
            )
        ) {
            document.removeEventListener("load", onGridDataLoad, true);
            if (typeof rawData !== "undefined") {
                reconcileGalleryLocation(rawData.axes);
            }
        }
    };
    document.addEventListener("load", onGridDataLoad, true);
    window.RunningGridSimilarityMath = RunningGridSimilarityMath;
    window.RunningGridSimilarityPage = RunningGridSimilarityPage;
    // The core viewer also captures arrow keys on window. Handle review navigation
    // first, then let core process all other shortcuts.
    window.addEventListener(
        "keydown",
        (event) => window.runningGridSimilarityPage?.review?.handleKey(event),
        true,
    );
    const initialize = () => {
        if (window.runningGridSimilarityData) {
            window.runningGridSimilarityPage = new RunningGridSimilarityPage(
                window.runningGridSimilarityData,
            );
        }
    };
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize, {
            once: true,
        });
    } else {
        initialize();
    }
}
