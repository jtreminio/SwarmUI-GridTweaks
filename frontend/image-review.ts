import type { GalleryViewers } from "./gallery-viewers";

const imageSelector = ".table_img[data-img_path]";
const availableSelector = `td:not(.running-grid-image-hidden) > ${imageSelector}`;
const directions: Record<string, [number, number]> = {
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
};

export class ImageReview {
    private readonly marks = new Set<string>();
    // A key per marked cell lets two tabs edit different images independently.
    private readonly prefix =
        `running-grid-hidden-v1:${new URL(".", location.href).pathname}:`;
    private active: HTMLElement | null = null;
    private tabStop: HTMLElement | null = null;
    private hovered: HTMLElement | null = null;
    private hoverMarkOrigin: HTMLElement | null = null;
    private temporary = false;

    constructor(
        private readonly table: HTMLTableElement,
        readonly onlyHidden: HTMLInputElement,
        private readonly message: HTMLElement,
        private readonly viewers: GalleryViewers,
        private readonly onMarksChanged: () => void,
    ) {
        table.tabIndex = -1;
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key?.startsWith(this.prefix)) {
                    this.marks.add(key.slice(this.prefix.length));
                }
            }
        } catch {
            this.temporary = true;
        }
        window.addEventListener("storage", (event) => {
            if (event.storageArea !== localStorage) {
                return;
            }
            if (event.key === null) {
                this.marks.clear();
            } else if (event.key.startsWith(this.prefix)) {
                const path = event.key.slice(this.prefix.length);
                if (localStorage.getItem(event.key) === null) {
                    this.marks.delete(path);
                } else {
                    this.marks.add(path);
                }
            } else {
                return;
            }
            this.render();
            this.onMarksChanged();
        });
        table.addEventListener("pointermove", (event) => {
            this.hovered =
                event.target instanceof HTMLElement &&
                event.target.matches(availableSelector)
                    ? event.target
                    : null;
        });
        table.addEventListener("pointerleave", () => {
            this.hovered = null;
        });
        const selectTarget = (event: Event) => {
            if (
                event.target instanceof HTMLElement &&
                event.target.matches(availableSelector)
            ) {
                this.hovered = null;
                this.select(event.target);
            }
        };
        table.addEventListener("focusin", selectTarget);
        table.addEventListener("click", selectTarget);
        onlyHidden.addEventListener("change", () => this.render());
    }

    markedPaths(): ReadonlySet<string> {
        return this.marks;
    }

    private select(image: HTMLElement | null) {
        if (image) {
            this.hoverMarkOrigin = null;
        }
        this.active?.classList.remove("running-grid-image-active");
        if (this.tabStop) {
            this.tabStop.tabIndex = -1;
        }
        this.active = image;
        this.active?.classList.add("running-grid-image-active");
        this.tabStop =
            image ?? this.table.querySelector<HTMLElement>(availableSelector);
        if (this.tabStop) {
            this.tabStop.tabIndex = 0;
        }
    }

    render() {
        let count = 0;
        let marked = 0;
        const activePath = this.active?.dataset.img_path;
        let active: HTMLElement | null = null;
        const images = this.table.querySelectorAll<HTMLElement>(imageSelector);
        for (const image of images) {
            const hidden = this.marks.has(image.dataset.img_path ?? "");
            if (hidden) {
                marked++;
            }
            const visible = hidden === this.onlyHidden.checked;
            image.parentElement?.classList.toggle(
                "running-grid-image-hidden",
                !visible,
            );
            image.tabIndex = -1;
            if (visible && image.dataset.img_path === activePath) {
                active = image;
            }
            if (visible) {
                count++;
            }
        }
        this.viewers.refreshMark();
        this.select(active);
        if (
            this.hoverMarkOrigin &&
            (!this.table.contains(this.hoverMarkOrigin) ||
                this.hoverMarkOrigin.matches(availableSelector))
        ) {
            this.hoverMarkOrigin = null;
        }
        this.table.classList.toggle(
            "running-grid-hidden-only",
            this.onlyHidden.checked,
        );
        const empty = !count && (this.onlyHidden.checked || images.length > 0);
        this.table.classList.toggle("running-grid-review-empty", empty);
        this.message.textContent =
            (empty
                ? this.onlyHidden.checked
                    ? "No individually hidden images in this view."
                    : "All images in this view are individually hidden."
                : `${marked} individually hidden in this view.`) +
            (this.temporary ? " Marks are temporary in this tab." : "");
    }

    private neighbor(image: HTMLElement, [dy, dx]: [number, number]) {
        const cell = image.closest("td");
        const row = cell?.parentElement;
        if (!cell || !(row instanceof HTMLTableRowElement)) {
            return null;
        }
        let x = cell.cellIndex + dx;
        let y = row.rowIndex + dy;
        while (this.table.rows[y]?.cells[x]) {
            const next =
                this.table.rows[y].cells[x].querySelector<HTMLElement>(
                    availableSelector,
                );
            if (next) {
                return next;
            }
            x += dx;
            y += dy;
        }
        return null;
    }

    private nextInReadingOrder(image: HTMLElement) {
        const available = [
            ...this.table.querySelectorAll<HTMLElement>(availableSelector),
        ];
        const index = available.indexOf(image);
        return available[index + 1] ?? available[index - 1] ?? null;
    }

    private toggleMark(image: HTMLElement) {
        const path = image.dataset.img_path as string;
        const restore = this.marks.delete(path);
        if (!restore) {
            this.marks.add(path);
        }
        try {
            if (restore) {
                localStorage.removeItem(this.prefix + path);
            } else {
                localStorage.setItem(this.prefix + path, "1");
            }
        } catch {
            this.temporary = true;
        }
        this.render();
        this.onMarksChanged();
    }

    handleKey(event: KeyboardEvent) {
        if (
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.isComposing ||
            event.defaultPrevented
        ) {
            return;
        }
        if (this.viewers.compare.isOpen()) {
            this.viewers.handleCompareKey(event);
            return;
        }
        if (event.shiftKey && event.key !== "C") {
            return;
        }
        const legacyModal = document.getElementById("image_info_modal");
        const full = this.viewers.full;
        const popup =
            full.isOpen() || !!legacyModal?.classList.contains("show");
        const target = event.target;
        if (
            target instanceof HTMLElement &&
            (target.isContentEditable ||
                target.closest(
                    "textarea, select, input:not([type=checkbox]):not([type=radio])",
                ) ||
                (!popup &&
                    !this.hovered &&
                    target.closest(
                        "button, input, a, summary, [role=dialog], .modal",
                    )))
        ) {
            return;
        }
        if (event.key === "Escape") {
            if (full.isOpen()) {
                event.preventDefault();
                event.stopImmediatePropagation();
                full.close();
                return;
            }
            if (!popup) this.viewers.clearMark();
        }
        if (
            event.key === "Escape" &&
            !popup &&
            (this.active || this.hoverMarkOrigin)
        ) {
            this.select(null);
            this.hoverMarkOrigin = null;
            this.hovered = null;
            if (
                document.activeElement instanceof HTMLElement &&
                this.table.contains(document.activeElement)
            ) {
                document.activeElement.blur();
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        const mark = event.key.toLowerCase() === "x";
        const compare = event.key.toLowerCase() === "c";
        const direction = Object.hasOwn(directions, event.key)
            ? directions[event.key]
            : undefined;
        if (!mark && !compare && !direction) {
            return;
        }
        const image = popup
            ? popoverLastImg
            : mark || compare
              ? (this.hovered ?? this.active)
              : (this.active ?? this.hoverMarkOrigin ?? this.hovered);
        if (
            !(image instanceof HTMLElement) ||
            !this.table.contains(image) ||
            (!(direction && image === this.hoverMarkOrigin) &&
                !image.matches(availableSelector))
        ) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if ((mark || compare) && event.repeat) {
            return;
        }
        if (compare) {
            this.viewers.choose(image);
            return;
        }
        if (mark && !popup && image === this.hovered) {
            this.hovered = null;
            this.select(null);
            this.hoverMarkOrigin = image;
            this.table.focus({ preventScroll: true });
            this.toggleMark(image);
            return;
        }
        const next = direction
            ? this.neighbor(image, direction)
            : this.nextInReadingOrder(image);
        if (mark) {
            this.toggleMark(image);
        }
        if (direction && !next) {
            return;
        }
        this.hovered = null;
        this.select(next);
        if (full.isOpen() && next instanceof HTMLImageElement) {
            this.viewers.open(next);
        } else if (popup) {
            if (full.isOpen()) full.close();
            else if (legacyModal)
                bootstrap.Modal.getInstance(legacyModal)?.hide();
            next?.click();
        } else if (next) {
            next.focus({ preventScroll: true });
        }
        if (next) {
            next.scrollIntoView({ block: "nearest", inline: "nearest" });
        } else {
            this.onlyHidden.focus();
        }
    }
}
