"use strict";
(() => {
  // frontend/image-review.ts
  var imageSelector = ".table_img[data-img_path]";
  var availableSelector = `td:not(.running-grid-image-hidden) > ${imageSelector}`;
  var directions = {
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0]
  };
  var ImageReview = class {
    constructor(table, onlyHidden, message, modal, onMarksChanged) {
      this.table = table;
      this.onlyHidden = onlyHidden;
      this.message = message;
      this.modal = modal;
      this.onMarksChanged = onMarksChanged;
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
        this.hovered = event.target instanceof HTMLElement && event.target.matches(availableSelector) ? event.target : null;
      });
      table.addEventListener("pointerleave", () => {
        this.hovered = null;
      });
      const selectTarget = (event) => {
        if (event.target instanceof HTMLElement && event.target.matches(availableSelector)) {
          this.hovered = null;
          this.select(event.target);
        }
      };
      table.addEventListener("focusin", selectTarget);
      table.addEventListener("click", selectTarget);
      onlyHidden.addEventListener("change", () => this.render());
    }
    table;
    onlyHidden;
    message;
    modal;
    onMarksChanged;
    marks = /* @__PURE__ */ new Set();
    // A key per marked cell lets two tabs edit different images independently.
    prefix = `running-grid-hidden-v1:${new URL(".", location.href).pathname}:`;
    active = null;
    tabStop = null;
    hovered = null;
    hoverMarkOrigin = null;
    temporary = false;
    markedPaths() {
      return this.marks;
    }
    select(image) {
      if (image) {
        this.hoverMarkOrigin = null;
      }
      this.active?.classList.remove("running-grid-image-active");
      if (this.tabStop) {
        this.tabStop.tabIndex = -1;
      }
      this.active = image;
      this.active?.classList.add("running-grid-image-active");
      this.tabStop = image ?? this.table.querySelector(availableSelector);
      if (this.tabStop) {
        this.tabStop.tabIndex = 0;
      }
    }
    render() {
      let count = 0;
      let marked = 0;
      const activePath = this.active?.dataset.img_path;
      let active = null;
      const images = this.table.querySelectorAll(imageSelector);
      for (const image of images) {
        const hidden = this.marks.has(image.dataset.img_path ?? "");
        if (hidden) {
          marked++;
        }
        const visible = hidden === this.onlyHidden.checked;
        image.parentElement?.classList.toggle(
          "running-grid-image-hidden",
          !visible
        );
        image.tabIndex = -1;
        if (visible && image.dataset.img_path === activePath) {
          active = image;
        }
        if (visible) {
          count++;
        }
      }
      this.select(active);
      if (this.hoverMarkOrigin && (!this.table.contains(this.hoverMarkOrigin) || this.hoverMarkOrigin.matches(availableSelector))) {
        this.hoverMarkOrigin = null;
      }
      this.table.classList.toggle(
        "running-grid-hidden-only",
        this.onlyHidden.checked
      );
      const empty = !count && (this.onlyHidden.checked || images.length > 0);
      this.table.classList.toggle("running-grid-review-empty", empty);
      this.message.textContent = (empty ? this.onlyHidden.checked ? "No individually hidden images in this view." : "All images in this view are individually hidden." : `${marked} individually hidden in this view.`) + (this.temporary ? " Marks are temporary in this tab." : "");
    }
    neighbor(image, [dy, dx]) {
      const cell = image.closest("td");
      const row = cell?.parentElement;
      if (!cell || !(row instanceof HTMLTableRowElement)) {
        return null;
      }
      let x = cell.cellIndex + dx;
      let y = row.rowIndex + dy;
      while (this.table.rows[y]?.cells[x]) {
        const next = this.table.rows[y].cells[x].querySelector(
          availableSelector
        );
        if (next) {
          return next;
        }
        x += dx;
        y += dy;
      }
      return null;
    }
    nextInReadingOrder(image) {
      const available = [
        ...this.table.querySelectorAll(availableSelector)
      ];
      const index = available.indexOf(image);
      return available[index + 1] ?? available[index - 1] ?? null;
    }
    toggleMark(image) {
      const path = image.dataset.img_path;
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
    handleKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.defaultPrevented) {
        return;
      }
      const popup = this.modal?.classList.contains("show") ?? false;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest(
        "textarea, select, input:not([type=checkbox]):not([type=radio])"
      ) || !popup && !this.hovered && target.closest(
        "button, input, a, summary, [role=dialog], .modal"
      ))) {
        return;
      }
      if (event.key === "Escape" && !popup && (this.active || this.hoverMarkOrigin)) {
        this.select(null);
        this.hoverMarkOrigin = null;
        this.hovered = null;
        if (document.activeElement instanceof HTMLElement && this.table.contains(document.activeElement)) {
          document.activeElement.blur();
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const mark = event.key.toLowerCase() === "x";
      const direction = Object.hasOwn(directions, event.key) ? directions[event.key] : void 0;
      if (!mark && !direction) {
        return;
      }
      const image = popup ? popoverLastImg : mark ? this.hovered ?? this.active : this.active ?? this.hoverMarkOrigin ?? this.hovered;
      if (!(image instanceof HTMLElement) || !this.table.contains(image) || !(direction && image === this.hoverMarkOrigin) && !image.matches(availableSelector)) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (mark && event.repeat) {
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
      const next = direction ? this.neighbor(image, direction) : this.nextInReadingOrder(image);
      if (mark) {
        this.toggleMark(image);
      }
      if (direction && !next) {
        return;
      }
      this.hovered = null;
      this.select(next);
      if (popup && this.modal) {
        bootstrap.Modal.getInstance(this.modal)?.hide();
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
  };

  // frontend/similarity-page.ts
  var RunningGridSimilarityMath = {
    summarize(pair, expected) {
      const valid = (pair?.rows || []).filter(
        (row) => Number.isFinite(row.lpips)
      );
      const count = valid.length;
      return {
        count,
        complete: expected > 0 && count === expected,
        mean: count ? valid.reduce((sum, row) => sum + row.lpips, 0) / count : null,
        worst: count ? valid.reduce((worst, row) => Math.max(worst, row.lpips), 0) : null,
        different: valid.some((row) => row.settings === "different"),
        unknown: valid.some((row) => row.settings === "unknown")
      };
    },
    key(a, b) {
      return [a, b].sort().join("|");
    },
    fromReference(columns, pairs, expected, reference) {
      if (!columns.includes(reference)) {
        return [...columns];
      }
      const distances = /* @__PURE__ */ new Map();
      for (const pair of pairs) {
        if (pair.a !== reference && pair.b !== reference) {
          continue;
        }
        const score = RunningGridSimilarityMath.summarize(pair, expected);
        if (score.complete && score.mean != null) {
          distances.set(
            pair.a === reference ? pair.b : pair.a,
            score.mean
          );
        }
      }
      const others = columns.filter((key) => key !== reference);
      others.sort((a, b) => {
        const left = distances.get(a), right = distances.get(b);
        if (left == null || right == null) {
          return left == null ? right == null ? 0 : 1 : -1;
        }
        return left - right || a.localeCompare(b);
      });
      return [reference, ...others];
    },
    chain(columns, pairs, expected) {
      const remaining = new Set([...columns].sort());
      const distances = /* @__PURE__ */ new Map();
      const candidates = [];
      for (const pair of pairs) {
        const score = RunningGridSimilarityMath.summarize(pair, expected);
        if (score.complete && score.mean != null && pair.a !== pair.b && remaining.has(pair.a) && remaining.has(pair.b)) {
          const keys = pair.a < pair.b ? [pair.a, pair.b] : [pair.b, pair.a];
          distances.set(
            RunningGridSimilarityMath.key(...keys),
            score.mean
          );
          candidates.push({ keys, distance: score.mean });
        }
      }
      candidates.sort(
        (a, b) => a.distance - b.distance || RunningGridSimilarityMath.key(...a.keys).localeCompare(
          RunningGridSimilarityMath.key(...b.keys)
        )
      );
      const nearest = (from) => {
        let best = null;
        for (const key of remaining) {
          const distance = distances.get(
            RunningGridSimilarityMath.key(from, key)
          );
          if (distance != null && (!best || distance < best.distance)) {
            best = { key, distance };
          }
        }
        return best;
      };
      const order = [];
      while (remaining.size) {
        const next = order.length ? nearest(order[order.length - 1]) : null;
        if (next) {
          order.push(next.key);
          remaining.delete(next.key);
          continue;
        }
        const pair = candidates.find(
          (candidate) => candidate.keys.every((key) => remaining.has(key))
        );
        if (!pair) {
          order.push(...columns.filter((key) => remaining.has(key)));
          break;
        }
        const [a, b] = pair.keys;
        remaining.delete(a);
        remaining.delete(b);
        if ((nearest(a)?.distance ?? Infinity) < (nearest(b)?.distance ?? Infinity)) {
          order.push(b, a);
        } else {
          order.push(a, b);
        }
      }
      return order;
    }
  };
  function visibilityCheckbox(axis, value) {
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
  function showAllValues(axis) {
    for (const value of axis.values) {
      setShowVal(axis.id, value.key, true);
    }
    fillTable();
  }
  function addHeightControl(panel, name) {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "running-similarity-height";
    handle.textContent = "↕ Resize height";
    handle.title = "Drag up or down. Click to fit all items or restore the default height.";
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
        panel.style.height = panel.scrollHeight > panel.clientHeight ? "auto" : "";
      }
    });
    panel.after(handle);
  }
  var RunningGridSimilarityPage = class {
    constructor(data) {
      this.data = data;
      const axis = typeof rawData === "undefined" ? null : rawData.axes[0];
      const table = document.getElementById("image_table");
      if (!axis || !(table instanceof HTMLTableElement) || !axis.values.length) {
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
          pair
        ])
      );
      this.titles = new Map(
        this.original.map((value) => [value.key, value.title])
      );
      this.panel = document.createElement("details");
      this.panel.className = "running-similarity";
      this.panel.open = true;
      this.panel.setAttribute("aria-label", "Grid view");
      const changesetHint = data.axesFingerprint ? "Export unchecked axis values and rows or columns with every image X-marked across the full grid." : "Export unchecked axis values. Refresh the gallery page from Grid Tweaks to include complete X-marked rows and columns.";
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
                <span class="running-similarity-hint">Hover an image and press X to hide or restore it. Arrow keys move the selection. Esc clears it.</span>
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
      this.order = this.control(
        ".running-similarity-order"
      );
      this.status = this.control(".running-similarity-status");
      this.reference = this.control(
        ".running-similarity-reference"
      );
      this.badges = this.control(
        ".running-similarity-badges"
      );
      this.size = this.control(".running-similarity-size");
      for (const value of this.original) {
        const option = document.createElement("option");
        option.value = value.key;
        option.textContent = value.title;
        this.reference.appendChild(option);
      }
      const usable = data.pairs.some(
        (pair) => RunningGridSimilarityMath.summarize(pair, data.expected_rows).complete
      );
      this.control(
        '.running-similarity-order [value="chain"]'
      ).disabled = !usable;
      if (!usable) {
        this.status.hidden = false;
        this.status.textContent = "Open Grid Tweaks and select Analyze similarity to score saved images.";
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
        this.order.value = this.reference.value ? "reference" : this.unanchoredOrder;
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
          this.imagesAcross = this.size.value ? Number(this.size.value) : 0;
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
      this.control(
        ".running-similarity-size-reset"
      ).addEventListener("click", resetSize);
      document.getElementById("autoScaleImages")?.addEventListener("change", resetSize);
      window.addEventListener("resize", () => this.applyImageSizing());
      this.panel.addEventListener("toggle", () => {
        this.cancelColumnDrag();
        this.savePreferences();
      });
      const resetVisibility = this.control(
        ".running-similarity-show-all"
      );
      resetVisibility.textContent = `Show all ${axis.title} values`;
      resetVisibility.addEventListener("click", () => showAllValues(axis));
      this.control(
        ".running-similarity-copy-changeset"
      ).addEventListener("click", () => void this.copyChangeset());
      for (const otherAxis of rawData.axes.slice(1)) {
        this.addAxisFilter(otherAxis);
      }
      this.scoreBody = this.control("tbody");
      this.scoreScroll = this.control(
        ".running-similarity-scroll"
      );
      addHeightControl(this.scoreScroll, "score table");
      this.scoreBody.addEventListener(
        "pointerdown",
        (event) => this.startColumnDrag(event)
      );
      this.scoreBody.addEventListener(
        "pointermove",
        (event) => this.updateColumnDrag(event)
      );
      this.scoreBody.addEventListener(
        "pointerup",
        (event) => this.finishColumnDrag(event)
      );
      this.scoreBody.addEventListener(
        "pointercancel",
        () => this.cancelColumnDrag()
      );
      this.scoreBody.addEventListener(
        "lostpointercapture",
        () => this.cancelColumnDrag()
      );
      this.scoreBody.addEventListener(
        "keydown",
        (event) => this.columnDragKey(event)
      );
      this.imageModal = document.getElementById("image_info_modal");
      this.review = new ImageReview(
        table,
        this.control(".running-similarity-only-hidden"),
        this.control(".running-similarity-review-status"),
        this.imageModal,
        () => this.renderChangeset()
      );
      this.review.onlyHidden.addEventListener(
        "change",
        () => this.savePreferences()
      );
      this.restorePreferences(usable);
      this.observer = new MutationObserver(() => this.render());
      this.observer.observe(this.table, { childList: true });
      if (this.imageModal) {
        this.imageObserver = new MutationObserver(
          () => this.renderImageIdentity()
        );
        this.imageObserver.observe(this.imageModal, { childList: true });
        this.renderImageIdentity();
      }
      this.sort();
    }
    data;
    // Ordering and comparisons always use the first generator axis, in every layout.
    axis;
    table;
    original;
    customOrder;
    imagesAcross = 0;
    unanchoredOrder = "saved";
    lastReference;
    storageKey;
    pairs;
    titles;
    panel;
    order;
    status;
    reference;
    badges;
    size;
    scoreBody;
    scoreScroll;
    observer;
    review;
    imageModal;
    imageObserver;
    axisFilters = /* @__PURE__ */ new Map();
    identityImage;
    imageNameExpanded = false;
    columnDrag = null;
    changesetText = "";
    control(selector) {
      const element = this.panel.querySelector(selector);
      if (!element) {
        throw new Error(`Missing grid view control: ${selector}`);
      }
      return element;
    }
    applyImageSizing() {
      const headers = this.table.querySelectorAll(
        "tr:first-child th"
      );
      const columns = Math.max(0, headers.length - 1);
      this.size.max = String(Math.max(1, columns));
      this.size.disabled = !columns;
      if (this.imagesAcross > columns && columns > 0) {
        this.imagesAcross = columns;
        this.size.value = String(columns);
      }
      this.control(
        ".running-similarity-size-reset"
      ).disabled = !this.imagesAcross;
      this.table.classList.toggle(
        "running-grid-sized",
        this.imagesAcross > 0 && columns > 0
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
        const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 1;
        for (const text of this.table.querySelectorAll(
          ".axis_label_td b"
        )) {
          labelWidth = Math.max(
            labelWidth,
            Math.ceil(text.getBoundingClientRect().width + padding)
          );
        }
      }
      const columnWidth = Math.max(
        1,
        (viewport - labelWidth - 2) / this.imagesAcross
      );
      this.table.style.width = `${labelWidth + columnWidth * columns}px`;
      this.table.style.setProperty(
        "--running-grid-image-width",
        `${Math.max(1, columnWidth - 2)}px`
      );
      for (let i = 0; i < headers.length; i++) {
        headers[i].style.width = `${i ? columnWidth : labelWidth}px`;
      }
    }
    startColumnDrag(event) {
      const handle = event.target instanceof Element ? event.target.closest(
        ".running-similarity-grip"
      ) : null;
      const row = handle?.closest("tr");
      if (!handle || !row || handle.disabled || event.button !== 0 || !event.isPrimary || this.columnDrag) {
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
        started: false
      };
      handle.setPointerCapture(event.pointerId);
    }
    updateColumnDrag(event) {
      const drag = this.columnDrag;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      event.preventDefault();
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (!drag.started && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 5) {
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
        "running-similarity-drop-after"
      );
      drag.target = null;
      const bounds = this.scoreScroll.getBoundingClientRect();
      if (drag.x < bounds.left || drag.x > bounds.right || drag.y < bounds.top || drag.y > bounds.bottom) {
        return;
      }
      const rows = Array.from(this.scoreBody.rows);
      const original = rows.indexOf(drag.row);
      rows.splice(original, 1);
      let index = rows.findIndex(
        (row2) => drag.y < row2.getBoundingClientRect().top + row2.offsetHeight / 2
      );
      const after = index < 0;
      index = after ? rows.length : index;
      if (index === original) {
        return;
      }
      const row = rows[after ? rows.length - 1 : index];
      drag.target = { row, after };
      row.classList.add(
        after ? "running-similarity-drop-after" : "running-similarity-drop-before"
      );
    }
    scrollColumnDrag() {
      const drag = this.columnDrag;
      if (!drag?.started) {
        return;
      }
      const bounds = this.scoreScroll.getBoundingClientRect();
      const top = Math.max(0, bounds.top), bottom = Math.min(window.innerHeight, bounds.bottom);
      if (drag.x >= bounds.left && drag.x <= bounds.right && drag.y >= top && drag.y <= bottom) {
        this.scoreScroll.scrollTop += drag.y < top + 40 ? -8 : drag.y > bottom - 32 ? 8 : 0;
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
        "running-similarity-drop-after"
      );
      drag.row.classList.remove("running-similarity-dragging");
      if (drag.handle.hasPointerCapture(drag.pointerId)) {
        drag.handle.releasePointerCapture(drag.pointerId);
      }
    }
    finishColumnDrag(event) {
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
    columnDragKey(event) {
      if (event.key === "Escape") {
        this.cancelColumnDrag();
        return;
      }
      const handle = event.target instanceof Element ? event.target.closest(
        ".running-similarity-grip"
      ) : null;
      if (!handle || handle.disabled || this.columnDrag || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
        return;
      }
      event.preventDefault();
      const keys = this.axis.values.map((value) => value.key);
      const index = keys.indexOf(handle.value);
      const after = event.key === "ArrowDown" || event.key === "End";
      const target = event.key === "Home" ? 0 : event.key === "End" ? keys.length - 1 : index + (after ? 1 : -1);
      if (target >= 0 && target < keys.length && target !== index) {
        this.moveColumn(handle.value, keys[target], after);
      }
    }
    moveColumn(column, target, after) {
      const keys = this.axis.values.map((value) => value.key);
      if (column === target || !keys.includes(column) || !keys.includes(target)) {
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
      const image = this.imageModal?.querySelector(
        ".popup_modal_img"
      );
      if (!image || image === this.identityImage) {
        return;
      }
      this.identityImage = image;
      const path = typeof popoverLastImg === "undefined" ? null : popoverLastImg?.dataset.img_path;
      if (!path) {
        return;
      }
      const parts = path.split("/");
      const values = rawData.axes.map(
        (axis, index) => axis.values.find((value) => value.key === parts[index])
      );
      if (!values[0]) {
        return;
      }
      const fullName = values[0].title;
      const shortName = this.axis.title.toLowerCase() === "model" ? fullName.split(/[\\/]/).pop()?.replace(
        /\.(safetensors|gguf|ckpt|pt|pth|sft|bin)$/i,
        ""
      ) : `${this.axis.title}: ${fullName}`;
      const badge = document.createElement("div");
      badge.className = "running-grid-image-identity";
      badge.setAttribute("aria-live", "polite");
      badge.setAttribute("aria-atomic", "true");
      const name = document.createElement("button");
      name.type = "button";
      name.className = "running-grid-image-name";
      name.title = fullName;
      name.setAttribute(
        "aria-label",
        `${this.axis.title}: ${fullName}. Toggle full name.`
      );
      const updateName = () => {
        name.textContent = this.imageNameExpanded ? fullName : shortName ?? fullName;
        name.setAttribute(
          "aria-expanded",
          this.imageNameExpanded ? "true" : "false"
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
      coordinates.textContent = rawData.axes.slice(1).map((axis, index) => {
        const value = values[index + 1];
        return value ? `${axis.title} ${value.title}` : "";
      }).filter(Boolean).join(" · ");
      if (coordinates.textContent) {
        badge.appendChild(coordinates);
      }
      this.imageModal.appendChild(badge);
    }
    restorePreferences(usable) {
      try {
        const stored = JSON.parse(
          localStorage.getItem(this.storageKey) ?? "null"
        );
        const saved = stored;
        if (!saved || typeof saved !== "object") {
          return;
        }
        const keys = this.original.map((value) => value.key);
        if (Array.isArray(saved.customOrder)) {
          this.customOrder = [
            .../* @__PURE__ */ new Set([
              ...saved.customOrder.filter(
                (key) => typeof key === "string" && keys.includes(key)
              ),
              ...keys
            ])
          ];
        }
        this.unanchoredOrder = saved.unanchoredOrder === "custom" ? "custom" : saved.unanchoredOrder === "chain" && usable ? "chain" : "saved";
        if (typeof saved.reference === "string" && this.titles.has(saved.reference)) {
          this.lastReference = saved.reference;
        }
        this.order.value = saved.order === "reference" ? "reference" : saved.order === "custom" ? "custom" : saved.order === "chain" && usable ? "chain" : "saved";
        if (typeof saved.imagesAcross === "number" && Number.isSafeInteger(saved.imagesAcross) && saved.imagesAcross >= 1) {
          this.imagesAcross = saved.imagesAcross;
          this.size.value = String(saved.imagesAcross);
        }
        this.reference.value = this.order.value === "reference" ? this.lastReference : "";
        this.badges.checked = saved.badges === true;
        this.review.onlyHidden.checked = saved.onlyHiddenImages === true;
        this.panel.open = saved.panelOpen !== false;
        const visibility = saved.axisVisibility ?? {
          ...saved.rowVisibility,
          [this.axis.id]: saved.visibility
        };
        for (const axis of rawData.axes) {
          for (const value of axis.values) {
            const show = visibility[axis.id]?.[value.key];
            if (typeof show === "boolean") {
              setShowVal(axis.id, value.key, show);
            }
          }
        }
      } catch {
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
                    canShowVal(axis.id, value.key)
                  ])
                )
              ])
            )
          })
        );
      } catch {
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
          this.reference.value
        );
      } else if (this.order.value === "chain") {
        order = RunningGridSimilarityMath.chain(
          order,
          this.data.pairs,
          this.data.expected_rows
        );
      } else if (this.order.value === "custom") {
        order = this.customOrder;
      }
      const rank = new Map(order.map((key, index) => [key, index]));
      this.axis.values = [...this.original].sort(
        (a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0)
      );
      if (this.order.value !== "saved") {
        const x = document.getElementById(
          `x_${this.axis.id}`
        );
        if (x && !x.checked) {
          if (getCurrentSelectedAxis("y") === this.axis.id) {
            document.getElementById(`y_${getCurrentSelectedAxis("x")}`)?.click();
          }
          x.click();
        }
      }
      fillTable();
      this.render();
    }
    references() {
      const result = /* @__PURE__ */ new Map();
      let previous = null;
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
      const roles = /* @__PURE__ */ new Map();
      for (const [slot, label] of [
        ["x", "Columns"],
        ["y", "Rows"],
        ["x2", "Column groups"],
        ["y2", "Row groups"]
      ]) {
        const id = getCurrentSelectedAxis(slot);
        if (!roles.has(id)) {
          roles.set(id, label);
        }
      }
      for (const [axisId, updateFilter] of this.axisFilters) {
        updateFilter(roles.get(axisId));
      }
      const comparisonRole = roles.get(this.axis.id);
      this.control(".running-similarity-comparison-axis").textContent = comparisonRole ? `${comparisonRole} · ${this.axis.title}` : this.axis.title;
      this.control(
        ".running-similarity-reference-field"
      ).hidden = this.order.value !== "reference";
      const shown = getShownItemsOfAxis(this.axis).length;
      this.control(".running-similarity-count").textContent = `${this.axis.title} · ${shown} of ${this.original.length} shown`;
      this.control(
        ".running-similarity-show-all"
      ).disabled = shown === this.original.length;
      const orderNote = this.reference.value ? `Each column is compared with ${this.titles.get(this.reference.value)}${canShowVal(this.axis.id, this.reference.value) ? " (first column)" : " (hidden reference)"}.` : this.order.value === "chain" ? "Closest pair first, then the closest remaining column. Each entry is compared with the previous visible entry in this list." : `${this.order.value === "custom" ? "Custom order, saved in this browser." : "Saved gallery order."} Each entry is compared with the previous visible entry in this list.`;
      this.control(".running-similarity-order-note").textContent = `${orderNote} Difference averages matching image pairs; lower means more alike.`;
      const body = this.scoreBody;
      const active = document.activeElement;
      const focused = body.contains(active) && (active instanceof HTMLButtonElement || active instanceof HTMLInputElement) ? active.value : null;
      const gripFocused = document.activeElement?.classList.contains(
        "running-similarity-grip"
      );
      const scroll = this.scoreScroll;
      const scrollTop = scroll.scrollTop, scrollLeft = scroll.scrollLeft;
      const rows = document.createDocumentFragment();
      let focusedControl = null;
      const references = this.references();
      for (const value of this.axis.values) {
        const column = value.key, reference = references.get(column);
        const visible = canShowVal(this.axis.id, column);
        const compared = reference != null && column !== reference;
        const pair = reference == null ? void 0 : this.pairs.get(
          RunningGridSimilarityMath.key(column, reference)
        );
        const score = RunningGridSimilarityMath.summarize(
          pair,
          this.data.expected_rows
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
        grip.title = "Drag to reorder. Keyboard: Up/Down, Home/End. Changes stay in this browser.";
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
          compared ? this.titles.get(reference) : !visible ? "Hidden" : column === reference ? "Reference column" : "First visible column",
          compared ? score.mean != null ? `${score.mean.toFixed(5)}${score.complete ? "" : " (partial)"}` : "Not scored" : "—"
        ];
        for (const text of values) {
          const cell = document.createElement("td");
          cell.textContent = text ?? "";
          row.appendChild(cell);
        }
        if (compared) {
          row.lastElementChild.title = `${value.title} compared with ${this.titles.get(reference)}. Average LPIPS over ${score.count} of ${this.data.expected_rows} matching image pairs. Lower means more alike.`;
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
    renderChangeset() {
      const galleryId = this.data.galleryId || window.location.pathname.match(
        /\/Grids\/RunningGrid\/[\da-f]{64}\/([\da-f]{32})(?:\/index\.html|\/)?$/i
      )?.[1];
      if (!galleryId) {
        return;
      }
      const axesFingerprint = this.data.axesFingerprint;
      const coverage = axesFingerprint ? this.getMarkedCoverage() : [];
      const remove = rawData.axes.map((axis, index) => {
        const values = [];
        const markedValues = [];
        for (const { key } of axis === this.axis ? this.original : axis.values) {
          if (!canShowVal(axis.id, key)) {
            values.push(key);
          } else if (coverage[index]?.has(key)) {
            markedValues.push(key);
          }
        }
        return {
          axis: axis.id,
          values,
          ...markedValues.length ? { markedValues } : {}
        };
      }).filter(
        ({ values, markedValues }) => values.length || markedValues?.length
      );
      const json = remove.length ? JSON.stringify(
        {
          format: "gridtweaks-changeset",
          version: 1,
          galleryId,
          ...remove.some(({ markedValues }) => markedValues) ? { axesFingerprint } : {},
          remove
        },
        null,
        2
      ) : "";
      this.control(".running-similarity-export").hidden = false;
      if (json === this.changesetText) {
        return;
      }
      this.changesetText = json;
      this.control(
        ".running-similarity-copy-changeset"
      ).disabled = !json;
      this.control(".running-similarity-export-status").textContent = "";
      const output = this.control(
        ".running-similarity-changeset"
      );
      output.hidden = true;
      output.value = "";
    }
    getMarkedCoverage() {
      const markedPaths = this.review.markedPaths();
      if (!markedPaths.size) {
        return [];
      }
      const activeKeys = rawData.axes.map((axis) => {
        const skipped = new Set(this.data.skippedValues?.[axis.id]);
        return new Set(
          axis.values.map(({ key }) => key).filter((key) => !skipped.has(key))
        );
      });
      const combinations = activeKeys.reduce(
        (count, keys) => count * keys.size,
        1
      );
      if (!combinations || !Number.isSafeInteger(combinations)) {
        return [];
      }
      const byAxis = activeKeys.map(() => /* @__PURE__ */ new Map());
      for (const path of markedPaths) {
        const keys = path.split("/");
        if (keys.length !== activeKeys.length || !keys.every((key, index) => activeKeys[index].has(key))) {
          continue;
        }
        for (const [index, key] of keys.entries()) {
          const counts = byAxis[index];
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
      return byAxis.map((counts, index) => {
        const required = combinations / activeKeys[index].size;
        const fullyMarked = /* @__PURE__ */ new Set();
        for (const [key, count] of counts) {
          if (count === required) {
            fullyMarked.add(key);
          }
        }
        return fullyMarked;
      });
    }
    async copyChangeset() {
      const json = this.changesetText;
      if (!json) {
        return;
      }
      const status = this.control(".running-similarity-export-status");
      const output = this.control(
        ".running-similarity-changeset"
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
    addAxisFilter(axis) {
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
    renderBadges(references) {
      for (const old of this.table.querySelectorAll(
        ".running-similarity-badge"
      )) {
        old.remove();
      }
      if (!this.badges.checked) {
        return;
      }
      for (const image of this.table.querySelectorAll(
        ".table_img[data-img_path]"
      )) {
        const parts = image.dataset.img_path?.split("/");
        const column = parts?.shift();
        if (!parts || !column) {
          continue;
        }
        const rowKey = parts.join("/");
        const reference = references.get(column);
        const pair = reference == null ? void 0 : this.pairs.get(
          RunningGridSimilarityMath.key(column, reference)
        );
        const row = pair?.rows.find(
          (item) => item.key === rowKey && Number.isFinite(item.lpips)
        );
        const badge = document.createElement("div");
        badge.className = "running-similarity-badge";
        badge.dataset.reference = reference || "";
        const label = this.reference.value ? "selected reference" : "previous column";
        badge.textContent = reference == null ? "First column" : column === reference ? "Reference" : row ? `vs ${label} · LPIPS ${row.lpips.toFixed(5)}` : `Not scored vs ${label}`;
        badge.title = reference == null ? "No previous visible column." : `Compared with ${this.titles.get(reference)}, same row.`;
        image.parentElement?.appendChild(badge);
      }
    }
  };
  function reconcileGalleryLocation(axes) {
    const original = window.location.hash;
    if (!original.startsWith("#auto-loc,")) {
      return;
    }
    const [layout, ...options] = original.split("&");
    const valid = new Set(
      axes.flatMap(
        (axis) => axis.values.map((value) => `${axis.id},${value.key}`)
      )
    );
    const retained = options.filter(
      (option) => !option.startsWith("hide=") || valid.has(option.slice(5))
    );
    const fields = layout.split(",");
    const selectedStart = 10;
    if (fields.length === selectedStart + axes.length) {
      const hidden = new Set(retained);
      for (const [index, axis] of axes.entries()) {
        const position = selectedStart + index;
        if (!valid.has(`${axis.id},${fields[position]}`)) {
          const fallback = axis.values.find(
            (value) => !hidden.has(`hide=${axis.id},${value.key}`)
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
    const onGridDataLoad = (event) => {
      if (event.target instanceof HTMLScriptElement && new URL(event.target.src, document.baseURI).pathname.endsWith(
        "/data.js"
      )) {
        document.removeEventListener("load", onGridDataLoad, true);
        if (typeof rawData !== "undefined") {
          reconcileGalleryLocation(rawData.axes);
        }
      }
    };
    document.addEventListener("load", onGridDataLoad, true);
    window.RunningGridSimilarityMath = RunningGridSimilarityMath;
    window.RunningGridSimilarityPage = RunningGridSimilarityPage;
    window.addEventListener(
      "keydown",
      (event) => window.runningGridSimilarityPage?.review?.handleKey(event),
      true
    );
    const initialize = () => {
      if (window.runningGridSimilarityData) {
        window.runningGridSimilarityPage = new RunningGridSimilarityPage(
          window.runningGridSimilarityData
        );
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initialize, {
        once: true
      });
    } else {
      initialize();
    }
  }
})();
//# sourceMappingURL=similarity-page.js.map
