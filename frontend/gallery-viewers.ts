interface CompareItem {
    src: string;
    mediaType: "image";
    metadata: Record<string, unknown>;
}
interface FullView {
    modal: HTMLElement;
    content: HTMLElement;
    isOpen(): boolean;
    close(): void;
    copyState(): object;
    pasteState(state: object): void;
}
interface CompareView {
    modal: HTMLElement;
    isOpen(): boolean;
    close(): void;
    showComparison(left: CompareItem, right: CompareItem): void;
}
declare global {
    interface Window {
        runningGridViewerHost: {
            ImageFullViewHelper: new () => FullView;
            ImageCompareHelper: new () => CompareView;
            html: string;
            css: string;
        };
        imageCompareHelper: CompareView;
        doPopupFor(image: HTMLElement): void;
    }
    const all_metadata: Record<
        string,
        {
            sui_image_params?: Record<string, unknown>;
            sui_extra_data?: Record<string, unknown>;
        }
    >;
    function crunchMetadata(parts: string[]): Record<string, unknown>;
    function getMetadataForImage(image: HTMLElement): string;
}

function metadataFor(image: HTMLElement) {
    const parts = (image.dataset.img_path ?? "").split("/");
    const coordinates = rawData.axes.map((axis, i) => [
        axis.title,
        axis.values.find((v) => v.key === parts[i])?.title ?? parts[i],
    ]);
    const saved =
        typeof all_metadata === "undefined"
            ? undefined
            : all_metadata[parts.join("/")];
    return {
        ...(saved?.sui_image_params ?? crunchMetadata(parts)),
        ...saved?.sui_extra_data,
        ...Object.fromEntries(coordinates),
    };
}

function formatValue(value: unknown): string {
    return typeof value === "string" ? value : (JSON.stringify(value) ?? "");
}

// Use DOM text nodes for gallery labels and parameter values before passing
// them to the native comparison table, which accepts formatted HTML.
function escapeValue(value: string) {
    const span = document.createElement("span");
    span.textContent = value;
    return span.innerHTML;
}

export class GalleryViewers {
    readonly full: FullView;
    readonly compare: CompareView;
    private readonly shortcutButtons = new Map<string, HTMLButtonElement>();
    private first: HTMLImageElement | null = null;
    private returnTo: HTMLImageElement | null = null;

    constructor(private readonly table: HTMLTableElement) {
        const host = window.runningGridViewerHost;
        const style = document.createElement("style");
        style.textContent = host.css;
        document.head.append(style);
        document.body.insertAdjacentHTML("beforeend", host.html);
        this.full = new host.ImageFullViewHelper();
        Object.assign(window, { imageFullView: this.full });
        // Generation-page metadata uses parameter registry entries. Published
        // galleries have their own saved parameters and axis titles.
        this.compare = window.imageCompareHelper =
            new (class extends host.ImageCompareHelper {
                getMetadataEntryMap(metadata: Record<string, unknown>) {
                    return Object.fromEntries(
                        Object.entries(metadata).map(([key, value]) => {
                            const text = formatValue(value);
                            return [
                                key,
                                {
                                    key,
                                    keyTitle: key,
                                    hash: "",
                                    added: "",
                                    compareValue: text,
                                    valueHtml: escapeValue(text),
                                    extras: "",
                                },
                            ];
                        }),
                    );
                }
            })();
        for (const [modal, label] of [
            [this.full.modal, "Full image"],
            [this.compare.modal, "Compare images"],
        ] as const) {
            modal.tabIndex = -1;
            modal.setAttribute("aria-label", label);
        }
        // WhatTheDuck's shortcuts activate SwarmUI's existing toolbar buttons.
        for (const [digit, symbol, selector] of [
            ["1", "!", '[data-compare-mode="side"]'],
            ["2", "@", '[data-compare-mode="slide_horizontal"]'],
            ["3", "#", '[data-compare-mode="slide_vertical"]'],
            ["4", "$", '[data-compare-mode="transparency"]'],
            ["5", "%", '[data-compare-mode="single"]'],
            ["6", "^", "#image_compare_swap_button"],
            ["7", "&", "#image_compare_metadata_toggle_button"],
        ]) {
            const button =
                this.compare.modal.querySelector<HTMLButtonElement>(selector);
            if (!button) continue;
            this.shortcutButtons.set(digit, button);
            this.shortcutButtons.set(symbol, button);
            button.title = `${button.textContent} (${digit} or ${symbol})`;
            button.setAttribute("aria-keyshortcuts", `${digit} Shift+${digit}`);
            const key = document.createElement("kbd");
            key.textContent = digit;
            key.setAttribute("aria-hidden", "true");
            button.append(" ", key);
        }
        // The generated range input updates its own SwarmUI-themed track.
        const slider = this.compare.modal.querySelector("input[type=range]");
        slider?.removeAttribute("oninput");
        slider?.removeAttribute("onchange");
        const originalPopup = window.doPopupFor;
        window.doPopupFor = (image) => {
            if (image instanceof HTMLImageElement && table.contains(image)) {
                this.open(image);
            } else {
                originalPopup(image);
            }
        };
        this.compare.modal.addEventListener("hidden.bs.modal", () => {
            const image = this.returnTo;
            this.returnTo = null;
            if (image && this.available(image)) this.open(image);
        });
    }

    private available(image: HTMLImageElement) {
        return (
            this.table.contains(image) &&
            !image.closest(".running-grid-image-hidden") &&
            !image.dataset.errored_src
        );
    }

    handleCompareKey(event: KeyboardEvent) {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopImmediatePropagation();
            this.compare.close();
            return;
        }
        const button = this.shortcutButtons.get(event.key);
        const target = event.target;
        if (
            !button ||
            (target instanceof HTMLElement &&
                (target.isContentEditable ||
                    target.closest(
                        'input:not([type="range"]), select, textarea',
                    )))
        )
            return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) button.click();
    }

    open(image: HTMLImageElement) {
        const state = this.full.isOpen() ? this.full.copyState() : null;
        popoverLastImg = image;
        // The static gallery supplies its own metadata and identity badge.
        // Use the full-view helper's image wrap for its native zoom and pan.
        this.full.content.innerHTML = `<div class="modal-dialog" hidden></div>
            <div class="imageview_modal_inner_div">
                <div id="imageview_modal_imagewrap" class="imageview_modal_imagewrap" style="text-align:center">
                    <img class="imageview_popup_modal_img" id="imageview_popup_modal_img" draggable="false" style="cursor:grab;max-width:100%;object-fit:contain">
                </div>
                <div class="imageview_popup_modal_undertext"><div class="image_fullview_metadata"></div></div>
            </div>`;
        const img = this.full.content.querySelector("img");
        if (!img) return;
        img.alt = image.alt;
        img.src = image.currentSrc || image.src;
        const metadata = this.full.content.querySelector(
            ".image_fullview_metadata",
        );
        if (!metadata) return;
        const savedParameters =
            typeof getMetadataForImage === "function"
                ? getMetadataForImage(image)?.trim()
                : "";
        const details =
            savedParameters ||
            Object.entries(metadataFor(image))
                .map(([key, value]) => `${key}: ${formatValue(value)}`)
                .join("\n");
        metadata.textContent = [`Image: ${image.alt}`, details]
            .filter(Boolean)
            .join("\n");
        bootstrap.Modal.getOrCreateInstance(this.full.modal).show();
        if (state) {
            const restore = () => {
                if (img.isConnected && this.full.isOpen())
                    this.full.pasteState(state);
            };
            if (img.complete && img.naturalWidth) restore();
            else img.addEventListener("load", restore, { once: true });
        }
    }

    clearMark() {
        this.first?.classList.remove("running-grid-compare-mark");
        this.first = null;
        this.full.modal.classList.remove("running-grid-compare-pending");
    }

    refreshMark() {
        if (this.first && !this.available(this.first)) this.clearMark();
    }

    choose(image: HTMLElement) {
        if (!(image instanceof HTMLImageElement) || !this.available(image))
            return;
        this.refreshMark();
        const first = this.first;
        this.clearMark();
        if (!first) {
            this.first = image;
            image.classList.add("running-grid-compare-mark");
            this.full.modal.classList.add("running-grid-compare-pending");
        } else if (first !== image) {
            if (this.full.isOpen()) {
                this.returnTo = image;
                this.full.close();
            }
            const item = (img: HTMLImageElement): CompareItem => ({
                src: img.currentSrc || img.src,
                mediaType: "image",
                metadata: metadataFor(img),
            });
            this.compare.showComparison(item(first), item(image));
        }
    }
}
