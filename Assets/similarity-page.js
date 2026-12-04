/*! SwarmUI viewer code and styles
The MIT License (MIT)

Copyright (c) 2024-2025 Alex "mcmonkey" Goodwin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(() => { function getRequiredElementById(id) {
    let elem = document.getElementById(id);
    if (!elem) {
        throw new Error(`Required element '${id}' not found.`);
    }
    return elem;
}
function findParentOfClass(elem, className) {
    while (elem != null) {
        if (elem.classList && elem.classList.contains(className)) {
            return elem;
        }
        elem = elem.parentElement;
    }
    return null;
}
function createDiv(id, classes, html = null) {
    let div = document.createElement('div');
    if (id) {
        div.id = id;
    }
    if (classes) {
        div.className = classes;
    }
    if (html) {
        div.innerHTML = html;
    }
    return div;
}
function escapeHtml(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;').replaceAll('\n', '\n<br>');
}
function escapeHtmlNoBr(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}
function escapeHtmlForUrl(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&', '%26').replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('"', '%22').replaceAll("'", '%27').replaceAll('\n', '%0A').replaceAll('\r', '%0D').replaceAll('\t', '%09');
}
function isVideoExt(filename) {
    if (filename.startsWith('data:')) {
        let semicolonIndex = filename.indexOf(';');
        let colonIndex = filename.indexOf(':');
        if (semicolonIndex >= 0 && colonIndex >= 0) {
            let mimeType = filename.substring(colonIndex + 1, semicolonIndex);
            if (mimeType == 'video/webp') {
                return false;
            }
            if (mimeType.startsWith('video/')) {
                return mimeType;
            }
        }
        return false;
    }
    let ext = filename.split('.').pop();
    if (['mp4', 'mpeg', 'mov', 'webm'].includes(ext)) {
        return `video/${ext}`;
    }
    return false;
}
function isAudioExt(filename) {
    if (filename.startsWith('data:')) {
        let semicolonIndex = filename.indexOf(';');
        let colonIndex = filename.indexOf(':');
        if (semicolonIndex >= 0 && colonIndex >= 0) {
            let mimeType = filename.substring(colonIndex + 1, semicolonIndex);
            if (mimeType.startsWith('audio/')) {
                return mimeType;
            }
            return false;
        }
    }
    let ext = filename.split('.').pop();
    if (['mp3', 'wav', 'aac', 'ogg', 'flac'].includes(ext)) {
        return `audio/${ext}`;
    }
    return false;
}
function updateRangeStyle(e) {
    const el = e.srcElement ? e.srcElement : e;
    el.parentElement.style.setProperty("--range-value", `${(el.value-el.min)/(el.max-el.min)*100}%`);
}
class ImageFullViewHelper {
    constructor() {
        this.zoomRate = 1.1;
        this.modal = getRequiredElementById('image_fullview_modal');
        this.content = getRequiredElementById('image_fullview_modal_content');
        this.modalJq = $('#image_fullview_modal');
        this.noClose = false;
        document.addEventListener('click', (e) => {
            if (e.target.tagName == 'BODY') {
                return; // it's impossible on the genpage to actually click body, so this indicates a bugged click, so ignore it
            }
            if (!this.noClose && this.modal.style.display == 'block' && !findParentOfClass(e.target, 'imageview_popup_modal_undertext') && !findParentOfClass(e.target, 'video-controls') && !findParentOfClass(e.target, 'audio-controls') && !findParentOfClass(e.target, 'audio-waveform-wrap') && !findParentOfClass(e.target, 'image_fullview_extra_buttons')) {
                this.close();
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
            this.noClose = false;
        }, true);
        this.modalJq.on('hidden.bs.modal', () => {
            this.close();
        });
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.isDragging = false;
        this.didDrag = false;
        this.isPinching = false;
        this.lastPinchDist = 0;
        this.lastPinchMidX = 0;
        this.lastPinchMidY = 0;
        this.content.addEventListener('wheel', this.onWheel.bind(this));
        this.content.addEventListener('mousedown', this.onMouseDown.bind(this));
        this.content.addEventListener('touchstart', this.onTouchStart.bind(this), { passive: false });
        this.content.addEventListener('touchmove', this.onTouchMove.bind(this), { passive: false });
        this.content.addEventListener('touchend', this.onTouchEnd.bind(this));
        this.content.addEventListener('touchcancel', this.onTouchEnd.bind(this));
        document.addEventListener('mouseup', this.onGlobalMouseUp.bind(this));
        document.addEventListener('mousemove', this.onGlobalMouseMove.bind(this));
        this.fixButtonDelay = null;
        this.lastClosed = 0;
        this.showMetadata = true;
        this.didPasteState = false;
    }

    getImgOrContainer() {
        return getRequiredElementById('imageview_popup_modal_img');
    }

    getImg() {
        let container = this.getImgOrContainer();
        if (container.classList.contains('video-container')) {
            return container.querySelector('video');
        }
        if (container.classList.contains('audio-container')) {
            return container.querySelector('audio');
        }
        return container;
    }

    getHeightPercent() {
        return parseFloat((this.getImgOrContainer().style.height || '100%').replaceAll('%', ''));
    }

    getImgLeft() {
        return parseFloat((this.getImgOrContainer().style.left || '0').replaceAll('px', ''));
    }

    getImgTop() {
        return parseFloat((this.getImgOrContainer().style.top || '0').replaceAll('px', ''));
    }

    /** True if a pointer event is on the image wrap (not media controls / modifiers). */
    isImageWrapGesture(e) {
        return findParentOfClass(e.target, 'imageview_modal_imagewrap') && !findParentOfClass(e.target, 'video-controls') && !findParentOfClass(e.target, 'audio-controls') && !findParentOfClass(e.target, 'audio-waveform-wrap') && !e.ctrlKey && !e.shiftKey;
    }

    onMouseDown(e) {
        if (this.modal.style.display != 'block') {
            return;
        }
        if (e.button == 2) { // right-click
            return;
        }
        if (!this.isImageWrapGesture(e)) {
            return;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.isDragging = true;
        this.getImgOrContainer().style.cursor = 'grabbing';
        e.preventDefault();
        e.stopPropagation();
    }

    onGlobalMouseUp(e) {
        if (!this.isDragging) {
            return;
        }
        this.getImgOrContainer().style.cursor = 'grab';
        this.isDragging = false;
        this.noClose = this.didDrag;
        this.didDrag = false;
    }

    /** Distance between two touch points. */
    touchDistance(a, b) {
        let dx = a.clientX - b.clientX;
        let dy = a.clientY - b.clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }

    onTouchStart(e) {
        if (this.modal.style.display != 'block' || !this.isImageWrapGesture(e)) {
            return;
        }
        if (e.touches.length >= 2) {
            this.isPinching = true;
            this.isDragging = false;
            this.lastPinchDist = this.touchDistance(e.touches[0], e.touches[1]);
            this.lastPinchMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            this.lastPinchMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            e.preventDefault();
            e.stopPropagation();
        }
        else if (e.touches.length == 1 && !this.isPinching) {
            this.lastMouseX = e.touches[0].clientX;
            this.lastMouseY = e.touches[0].clientY;
            this.isDragging = true;
        }
    }

    onTouchMove(e) {
        if (this.isPinching && e.touches.length >= 2) {
            e.preventDefault();
            e.stopPropagation();
            let dist = this.touchDistance(e.touches[0], e.touches[1]);
            let midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            let midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            if (this.lastPinchDist > 0) {
                this.zoomAround(midX, midY, dist / this.lastPinchDist);
            }
            this.moveImg(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
            this.lastPinchDist = dist;
            this.lastPinchMidX = midX;
            this.lastPinchMidY = midY;
            this.didDrag = true;
        }
        else if (this.isDragging && e.touches.length == 1) {
            let xDiff = e.touches[0].clientX - this.lastMouseX;
            let yDiff = e.touches[0].clientY - this.lastMouseY;
            if (!this.didDrag && Math.abs(xDiff) < 2 && Math.abs(yDiff) < 2) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            this.detachImg();
            this.lastMouseX = e.touches[0].clientX;
            this.lastMouseY = e.touches[0].clientY;
            this.moveImg(xDiff, yDiff);
            this.didDrag = true;
        }
    }

    onTouchEnd(e) {
        if (e.touches.length < 2) {
            this.isPinching = false;
            this.lastPinchDist = 0;
        }
        if (e.touches.length == 1) {
            this.lastMouseX = e.touches[0].clientX;
            this.lastMouseY = e.touches[0].clientY;
            this.isDragging = true;
        }
        else if (e.touches.length == 0) {
            this.isDragging = false;
            this.noClose = this.didDrag;
            this.didDrag = false;
        }
    }

    moveImg(xDiff, yDiff) {
        let img = this.getImgOrContainer();
        let newLeft = this.getImgLeft() + xDiff;
        let newTop = this.getImgTop() + yDiff;
        let overWidth = img.parentElement.offsetWidth / 2;
        let overHeight = img.parentElement.offsetHeight / 2;
        newLeft = Math.min(overWidth, Math.max(newLeft, img.parentElement.offsetWidth - img.offsetWidth - overWidth));
        newTop = Math.min(overHeight, Math.max(newTop, img.parentElement.offsetHeight - img.offsetHeight - overHeight));
        img.style.left = `${newLeft}px`;
        img.style.top = `${newTop}px`;
    }

    onGlobalMouseMove(e) {
        if (!this.isDragging) {
            return;
        }
        this.detachImg();
        let xDiff = e.clientX - this.lastMouseX;
        let yDiff = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.moveImg(xDiff, yDiff);
        if (Math.abs(xDiff) > 1 || Math.abs(yDiff) > 1) {
            this.didDrag = true;
        }
    }

    detachImg() {
        let wrap = getRequiredElementById('imageview_modal_imagewrap');
        if (wrap.style.textAlign == 'center') {
            let img = this.getImgOrContainer();
            let width = img.naturalWidth ?? img.videoWidth;
            let height = img.naturalHeight ?? img.videoHeight;
            let imgAspectRatio = width / height;
            let wrapAspectRatio = wrap.offsetWidth / wrap.offsetHeight;
            let targetWidth = wrap.offsetHeight * imgAspectRatio;
            if (targetWidth > wrap.offsetWidth) {
                img.style.top = `${(wrap.offsetHeight - (wrap.offsetWidth / imgAspectRatio)) / 2}px`;
                img.style.height = `${(wrapAspectRatio / imgAspectRatio) * 100}%`;
                img.style.left = '0px';
            }
            else {
                img.style.top = '0px';
                img.style.left = `${(wrap.offsetWidth - targetWidth) / 2}px`;
                img.style.height = `100%`;
            }
            img.style.objectFit = '';
            img.style.maxWidth = '';
            img.style.marginLeft = '0';
            img.style.marginRight = '0';
            wrap.style.textAlign = 'left';
        }
    }

    copyState() {
        let img = this.getImgOrContainer();
        if (img.style.objectFit) {
            return {};
        }
        return {
            left: this.getImgLeft(),
            top: this.getImgTop(),
            height: this.getHeightPercent(),
            showMetadata: this.showMetadata
        };
    }

    pasteState(state) {
        if (!state || !state.left) {
            return;
        }
        let img = this.getImgOrContainer();
        this.detachImg();
        img.style.left = `${state.left}px`;
        img.style.top = `${state.top}px`;
        img.style.height = `${state.height}%`;
        this.toggleMetadataVisibility(state.showMetadata);
        this.didPasteState = true;
    }

    /** Zoom the full-view image around a client-space point by a multiplicative factor. */
    zoomAround(clientX, clientY, zoom) {
        this.detachImg();
        let img = this.getImg();
        let container = this.getImgOrContainer();
        let origHeight = this.getHeightPercent();
        let width = img.naturalWidth ?? img.videoWidth;
        let height = img.naturalHeight ?? img.videoHeight;
        let maxHeight = Math.sqrt(width * height) * 2;
        let newHeight = Math.max(10, Math.min(origHeight * zoom, maxHeight));
        if (newHeight > maxHeight / 5) {
            img.style.imageRendering = 'pixelated';
        }
        else {
            img.style.imageRendering = '';
        }
        if (newHeight > 100.1) {
            this.toggleMetadataVisibility(false);
        }
        else if (newHeight < 100.1) {
            this.toggleMetadataVisibility(true);
        }
        container.style.cursor = 'grab';
        let [imgLeft, imgTop] = [this.getImgLeft(), this.getImgTop()];
        let [mouseX, mouseY] = [clientX - container.offsetLeft, clientY - container.offsetTop];
        let [origX, origY] = [mouseX / origHeight - imgLeft, mouseY / origHeight - imgTop];
        let [newX, newY] = [mouseX / newHeight - imgLeft, mouseY / newHeight - imgTop];
        this.moveImg((newX - origX) * newHeight, (newY - origY) * newHeight);
        container.style.height = `${newHeight}%`;
    }

    onWheel(e) {
        if (!this.isImageWrapGesture(e)) {
            return;
        }
        this.zoomAround(e.clientX, e.clientY, Math.pow(this.zoomRate, -e.deltaY / 100));
    }

    toggleMetadataVisibility(showMetadata) {
        this.showMetadata = showMetadata;
        let undertext = this.content.querySelector('.imageview_popup_modal_undertext');
        let imagewrap = this.content.querySelector('.imageview_modal_imagewrap');
        if (showMetadata) {
            undertext.classList.remove('minimized-mode');
            imagewrap.classList.remove('expanded-mode');
        }
        else {
            undertext.classList.add('minimized-mode');
            imagewrap.classList.add('expanded-mode');
        }
    }

    /** Format fixes that need to run after the image content has loaded. */
    onImgLoad() {
        if (this.didPasteState) {
            return;
        }
        let img = this.getImg();
        if (getUserSetting('ui.defaulthidemetadatainfullview')) {
            let width = img.naturalWidth ?? img.videoWidth;
            let height = img.naturalHeight ?? img.videoHeight;
            let aspectRatio = width / height;
            let screenAspectRatio = window.innerWidth / window.innerHeight;
            if (aspectRatio <= screenAspectRatio) {
                this.toggleMetadataVisibility(false);
            }
            else {
                this.toggleMetadataVisibility(true);
            }
        }
        if (img.tagName == 'VIDEO') {
            this.detachImg();
            let container = this.getImgOrContainer();
            let imagewrap = this.content.querySelector('.imageview_modal_imagewrap');
            let videoAspectRatio = img.videoWidth / img.videoHeight;
            let wrapAspectRatio = imagewrap.offsetWidth / imagewrap.offsetHeight;
            let defaultHeight = Math.min(100, (wrapAspectRatio / videoAspectRatio) * 100);
            container.style.height = `${defaultHeight}%`;
            container.style.left = `${(imagewrap.offsetWidth - container.offsetWidth) / 2}px`;
            container.style.top = `${(imagewrap.offsetHeight - imagewrap.offsetHeight * defaultHeight / 100) / 2}px`;
        }
    }

    showImage(src, metadata, batchId = null) {
        this.didPasteState = false;
        this.currentSrc = src;
        this.currentMetadata = metadata;
        this.currentBatchId = batchId;
        this.updateCounter();
        let wasAlreadyOpen = this.isOpen();
        let mediaType = getMediaType(src);
        let encodedSrc = escapeHtmlForUrl(src);
        let imgHtml = `<img class="imageview_popup_modal_img" id="imageview_popup_modal_img" style="cursor:grab;max-width:100%;object-fit:contain;" src="${encodedSrc}" onload="imageFullView.onImgLoad()">`;
        if (mediaType == 'video') {
            imgHtml = `<div class="video-container imageview_popup_modal_img" id="imageview_popup_modal_img"><video class="imageview_popup_modal_img" style="cursor:grab;max-width:100%;object-fit:contain;" autoplay loop muted onloadeddata="imageFullView.onImgLoad()"><source src="${encodedSrc}" type="${isVideoExt(src)}"></video></div>`;
        }
        else if (mediaType == 'audio') {
            imgHtml = `<div class="audio-container imageview_popup_modal_img" id="imageview_popup_modal_img" style="cursor:grab;max-width:100%;"><audio class="imageview_popup_modal_img" preload="metadata" src="${encodedSrc}" onloadedmetadata="imageFullView.onImgLoad()"></audio></div>`;
        }
        this.content.innerHTML = `
        <div class="modal-dialog" style="display:none">(click outside image to close)</div>
        <div class="imageview_modal_inner_div">
            <div class="imageview_modal_imagewrap" id="imageview_modal_imagewrap" style="text-align:center;">
                ${imgHtml}
            </div>
            <div class="imageview_popup_modal_undertext">
                <div class="image_fullview_extra_buttons"></div>
                <div class="image_fullview_metadata">${formatMetadata(metadata)}</div>
            </div>
        </div>`;
        let subDiv = this.content.querySelector('.image_fullview_extra_buttons');
        for (let added of buttonsForImage(getImageFullSrc(src), src, metadata)) {
            if (added.multi_only || (added.media_types && !added.media_types.includes(mediaType))) {
                continue;
            }
            if (added.href) {
                if (added.is_download) {
                    subDiv.appendChild(createDiv(null, 'inline-block', `<a class="text_button basic-button translate" href="${added.href}" title="${added.title}" download>${added.label}</a>`));
                }
                else {
                    subDiv.appendChild(createDiv(null, 'inline-block', `<a class="text_button basic-button translate" href="${added.href}" title="${added.title}">${added.label}</a>`));
                }
            }
            else {
                quickAppendButton(subDiv, added.label, (e, button) => added.onclick(button), added.className || '', added.title);
            }
        }
        if (getUserSetting('ui.defaulthidemetadatainfullview')) {
            this.getImgOrContainer().style.height = '100.2%';
            this.toggleMetadataVisibility(false);
        }
        else {
            this.toggleMetadataVisibility(true);
        }
        this.modalJq.modal('show');
        if (mediaType == 'video') {
            new VideoControls(this.getImg());
        }
        else if (mediaType == 'audio') {
            new AudioControls(this.getImg());
        }
        if (mediaType == 'video' || mediaType == 'audio') {
            currentImageHelper.doAutoPause();
        }
        if (this.fixButtonDelay) {
            clearTimeout(this.fixButtonDelay);
        }
        if (Date.now() - this.lastClosed > 200 && !wasAlreadyOpen) {
            subDiv.style.pointerEvents = 'none';
            for (let button of subDiv.getElementsByTagName('button')) {
                button.disabled = true;
                button.classList.add('simpler-button-disable');
            }
            this.fixButtonDelay = setTimeout(() => {
                if (subDiv && subDiv.parentElement) {
                    subDiv.style.pointerEvents = 'auto';
                    for (let button of subDiv.getElementsByTagName('button')) {
                        button.disabled = false;
                    }
                }
                this.fixButtonDelay = null;
            }, 500);
        }
    }

    close() {
        if (this.isOpen()) {
            this.modalJq.modal('hide');
            this.lastClosed = Date.now();
        }
        this.isDragging = false;
        this.didDrag = false;
        this.isPinching = false;
        this.lastPinchDist = 0;
        this.content.innerHTML = '';
    }

    isOpen() {
        return this.modalJq.is(':visible');
    }

    updateCounter() {
        let counterElem = getRequiredElementById('image_fullview_modal_counter');
        if (!this.currentSrc) {
            counterElem.textContent = ``;
            return;
        }
        let items = [];
        let index = -1;
        if (this.currentBatchId == 'history' && lastHistoryImageDiv && lastHistoryImageDiv.parentElement) {
            items = [...lastHistoryImageDiv.parentElement.children].filter(div => div.classList.contains('image-block'));
            index = items.findIndex(div => div == lastHistoryImageDiv);
        }
        else {
            let currentImageBatchDiv = getRequiredElementById('current_image_batch');
            items = [...currentImageBatchDiv.getElementsByClassName('image-block')].filter(block => !block.classList.contains('image-block-placeholder'));
            index = items.findIndex(block => block.dataset.src == this.currentSrc);
        }
        if (index != -1 && items.length > 0) {
            counterElem.textContent = `${index + 1}/${items.length} `;
        }
        else {
            counterElem.textContent = `1/${items.length} `;
        }
    }
}
class ImageCompareHelper {
    static modeDefinitions = {
        side: { layout: 'side' },
        slide_horizontal: { layout: 'slide', axis: 'x' },
        slide_vertical: { layout: 'slide', axis: 'y' },
        transparency: { layout: 'transparency' },
        single: { layout: 'single' }
    };

    constructor() {
        this.zoomRate = 1.1;
        this.modal = getRequiredElementById('image_compare_modal');
        this.modalJq = $(this.modal);
        this.stage = getRequiredElementById('image_compare_stage');
        document.addEventListener('click', (e) => {
            if (e.target.tagName == 'BODY') {
                return;
            }
            if (!this.noClose && this.isOpen() && !findParentOfClass(e.target, 'imageview_popup_modal_undertext') && !findParentOfClass(e.target, 'image_compare_metadata')) {
                this.close();
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
            this.noClose = false;
        }, true);
        this.modalJq.on('hidden.bs.modal', () => {
            this.close();
        });
        this.modalJq.on('shown.bs.modal', () => {
            if (this.hasSelection()) {
                this.applyView();
            }
        });
        this.stage.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
        this.stage.addEventListener('mousedown', this.onMouseDown.bind(this));
        document.addEventListener('mouseup', this.onGlobalMouseUp.bind(this));
        document.addEventListener('mousemove', this.onGlobalMouseMove.bind(this));
        window.addEventListener('resize', this.onWindowResize.bind(this));
        this.mode = 'side';
        this.left = null;
        this.right = null;
        this.showMetadata = false;
        this.resetViewportState();
        this.modeButtonMap = {};
        for (let button of this.modal.querySelectorAll('[data-compare-mode]')) {
            let mode = button.dataset.compareMode;
            button.addEventListener('click', () => this.setMode(mode));
            this.modeButtonMap[mode] = button;
        }
        this.swapButton = getRequiredElementById('image_compare_swap_button');
        this.swapButton.addEventListener('click', () => this.swapImages());
        this.metadataToggleButton = getRequiredElementById('image_compare_metadata_toggle_button');
        this.metadataToggleButton.addEventListener('click', () => this.toggleMetadataVisibility(!this.showMetadata));
        this.transparencyRow = getRequiredElementById('image_compare_transparency_row');
        this.transparencySlider = getRequiredElementById('image_compare_transparency_slider');
        this.transparencyValue = getRequiredElementById('image_compare_transparency_value');
        this.transparencySlider.addEventListener('input', () => {
            this.transparencyPercent = parseFloat(this.transparencySlider.value);
            this.transparencyValue.innerText = `${Math.round(this.transparencyPercent)}%`;
            this.getOverlay()?.style.setProperty('--image-compare-transparency', `${this.transparencyPercent / 100}`);
        });
        this.metadataDiv = createDiv(null, 'image_compare_metadata current-image-data extras-wrapper-sideblock');
        this.modal.querySelector('.imageview_modal_imagewrap').appendChild(this.metadataDiv);
        this.updateMetadataVisibility();
        this.updateModeControls();
        this.supportedTypes = ['image', 'video'];
        this.scrubRow = getRequiredElementById('image_compare_scrub_row');
        this.videoControls = null;
    }

    getImgOrContainer() {
        if (this.isOverlayMode()) {
            let overlay = this.getOverlay();
            return overlay ? [overlay] : [];
        }
        return [...this.stage.querySelectorAll('.image_compare_slot')];
    }

    getImg() {
        return [...this.stage.querySelectorAll('.image_compare_media')];
    }

    getContainerAlignment(container) {
        if (ImageCompareHelper.modeDefinitions[this.mode].layout != 'side' || window.matchMedia('(max-width: 900px)').matches) {
            return 'center';
        }
        if (this.getImgOrContainer()[0] == container) {
            return 'right';
        }
        return 'left';
    }

    getHeightPercent() {
        let img = this.getImg()[0];
        if (img && img.style.height) {
            return parseFloat((img.style.height || '100%').replaceAll('%', ''));
        }
        let layout = this.getStateLayout();
        if (!layout || !layout.rect.height) {
            return this.zoom * 100;
        }
        return (layout.mediaHeight * this.zoom / layout.rect.height) * 100;
    }

    getImgLeft() {
        let img = this.getImg()[0];
        let layout = this.getStateLayout();
        if (!img || !layout) {
            return this.panX;
        }
        let left = parseFloat((img.style.left || `${layout.baseLeft}px`).replaceAll('px', ''));
        if (isNaN(left)) {
            return this.panX;
        }
        return left - layout.baseLeft;
    }

    getImgTop() {
        let img = this.getImg()[0];
        let layout = this.getStateLayout();
        if (!img || !layout) {
            return this.panY;
        }
        let top = parseFloat((img.style.top || `${layout.baseTop}px`).replaceAll('px', ''));
        if (isNaN(top)) {
            return this.panY;
        }
        return top - layout.baseTop;
    }

    onMouseDown(e) {
        if (!this.hasSelection()) {
            return;
        }
        if (e.button == 2) { // right-click
            return;
        }
        let viewport = this.getViewportFromTarget(e.target);
        if (!viewport || e.ctrlKey || e.shiftKey) {
            return;
        }
        let divider = this.getOverlayDividerFromTarget(e.target);
        if (divider) {
            this.updateOverlaySplitFromClientPosition(viewport, e.clientX, e.clientY);
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
            this.isAdjustingOverlaySplit = true;
            this.setViewportCursor(this.getSlideAxis() == 'y' ? 'ns-resize' : 'ew-resize');
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.isDragging = true;
        this.setViewportCursor('grabbing');
        e.preventDefault();
        e.stopPropagation();
    }

    onGlobalMouseUp(e) {
        if (!this.isDragging && !this.isAdjustingOverlaySplit) {
            return;
        }
        this.setViewportCursor('grab');
        this.isDragging = false;
        this.isAdjustingOverlaySplit = false;
        this.noClose = this.didDrag;
        this.didDrag = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
    }

    moveImg(xDiff, yDiff) {
        if (this.getImgOrContainer().length == 0) {
            return;
        }
        let newLeft = this.getImgLeft() + xDiff;
        let newTop = this.getImgTop() + yDiff;
        this.clampPan(newLeft, newTop);
    }

    onGlobalMouseMove(e) {
        if (this.isAdjustingOverlaySplit) {
            let xDiff = e.clientX - this.lastMouseX;
            let yDiff = e.clientY - this.lastMouseY;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
            let overlay = this.getOverlay();
            if (overlay) {
                this.updateOverlaySplitFromClientPosition(overlay, e.clientX, e.clientY);
            }
            if (Math.abs(xDiff) > 1 || Math.abs(yDiff) > 1) {
                this.didDrag = true;
            }
            e.preventDefault();
            return;
        }
        if (!this.isDragging) {
            return;
        }
        let xDiff = e.clientX - this.lastMouseX;
        let yDiff = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.moveImg(xDiff, yDiff);
        if (Math.abs(xDiff) > 1 || Math.abs(yDiff) > 1) {
            this.didDrag = true;
        }
        this.applyView();
        e.preventDefault();
    }

    onWheel(e) {
        if (!this.hasSelection() || e.ctrlKey || e.shiftKey) {
            return;
        }
        let viewport = this.getViewportFromTarget(e.target);
        let layout = this.getViewportLayout(viewport);
        if (!viewport || !e.deltaY) {
            return;
        }
        if (!layout) {
            return;
        }
        let rect = layout.rect;
        if (!rect.width || !rect.height) {
            return;
        }
        let origHeight = this.getHeightPercent();
        let zoom = Math.pow(this.zoomRate, -e.deltaY / 100);
        let minHeight = 10;
        let maxHeight = this.getMaxHeight();
        if (maxHeight <= 0) {
            maxHeight = Math.max(minHeight, origHeight * 4);
        }
        let newHeight = Math.max(minHeight, Math.min(origHeight * zoom, maxHeight));
        if (Math.abs(newHeight - origHeight) < 0.0001) {
            e.preventDefault();
            return;
        }
        this.updateImageRendering(newHeight);
        this.setViewportCursor('grab');
        let localX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        let localY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        let zoomRatio = newHeight / origHeight;
        let imgLeft = this.getImgLeft();
        let imgTop = this.getImgTop();
        let newPanX = localX - layout.baseLeft - (localX - layout.baseLeft - imgLeft) * zoomRatio;
        let newPanY = localY - layout.baseTop - (localY - layout.baseTop - imgTop) * zoomRatio;
        this.panX = newPanX;
        this.panY = newPanY;
        this.setHeightPercent(newHeight);
        this.clampPan(newPanX, newPanY);
        this.applyView();
        e.preventDefault();
    }

    onImgLoad() {
        this.applyView();
    }

    renderMediaElement(src, mediaClass, imageAttrs = '', videoAttrs = '', audioAttrs = '', allowAudio = true) {
        let encodedSrc = escapeHtmlForUrl(src);
        let videoType = isVideoExt(src);
        if (videoType) {
            return `<video class="${mediaClass}" ${videoAttrs}><source src="${encodedSrc}" type="${videoType}"></video>`;
        }
        if (allowAudio && isAudioExt(src)) {
            return `<audio class="${mediaClass}" src="${encodedSrc}" ${audioAttrs}></audio>`;
        }
        return `<img class="${mediaClass}" src="${encodedSrc}" ${imageAttrs}>`;
    }

    getMetadataEntryMap(metadata) {
        let formatted = getFormattedMetadataEntries(metadata);
        let result = {};
        for (let entry of formatted.entries) {
            result[entry.id] = entry;
        }
        return result;
    }

    renderMetadataCell(entry) {
        if (!entry) {
            return '';
        }
        return entry.valueHtml + entry.extras;
    }

    renderMetadataTable() {
        let leftEntries = this.getMetadataEntryMap(this.left?.metadata);
        let rightEntries = this.getMetadataEntryMap(this.right?.metadata);
        let ids = Object.keys(leftEntries);
        for (let id of Object.keys(rightEntries)) {
            if (!ids.includes(id)) {
                ids.push(id);
            }
        }
        if (ids.length == 0) {
            return '';
        }
        let result = '<table class="image_compare_metadata_table"><thead><tr><th class="translate">Parameter</th><th class="translate">Image 1</th><th class="translate">Image 2</th></tr></thead><tbody>';
        for (let id of ids) {
            let entry = leftEntries[id] || rightEntries[id];
            let leftEntry = leftEntries[id];
            let rightEntry = rightEntries[id];
            let sameClass = leftEntry && rightEntry && leftEntry.compareValue == rightEntry.compareValue ? ' image_compare_metadata_same' : '';
            result += `<tr class="param_view_block tag-text tag-type-${entry.hash}${entry.added}${sameClass}"><td><span class="param_view_name" title="${escapeHtmlNoBr(entry.keyTitle)}">${escapeHtml(entry.key)}</span></td><td>${this.renderMetadataCell(leftEntry)}</td><td>${this.renderMetadataCell(rightEntry)}</td></tr>`;
        }
        return `${result}</tbody></table>`;
    }

    updateMetadataVisibility() {
        this.metadataDiv.style.display = this.showMetadata && this.metadataDiv.innerHTML ? '' : 'none';
        this.metadataToggleButton.setAttribute('aria-pressed', this.showMetadata ? 'true' : 'false');
    }

    toggleMetadataVisibility(showMetadata) {
        this.showMetadata = showMetadata;
        this.updateMetadataVisibility();
        if (this.hasSelection()) {
            this.applyView();
        }
    }

    showComparison(left, right) {
        if (this.left?.src != left?.src || this.right?.src != right?.src) {
            this.clearVideoControls();
        }
        this.left = left;
        this.right = right;
        let wasAlreadyOpen = this.isOpen();
        this.render();
        if (wasAlreadyOpen) {
            this.applyView();
        }
        else {
            this.modalJq.modal('show');
        }
    }

    close() {
        if (this.isOpen()) {
            if (this.modal.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            this.modalJq.modal('hide');
        }
        this.reset();
    }

    isOpen() {
        return this.modalJq.is(':visible');
    }

    isShowingPair(a, b) {
        return this.isOpen() && this.left?.src == a?.src && this.right?.src == b?.src;
    }

    getMediaLayout(container, media) {
        if (!container || !media) {
            return null;
        }
        let rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height) {
            return null;
        }
        let width = media.naturalWidth ?? media.videoWidth;
        let height = media.naturalHeight ?? media.videoHeight;
        if (!width || !height) {
            return null;
        }
        let imgAspectRatio = width / height;
        let targetWidth = rect.height * imgAspectRatio;
        let mediaWidth = targetWidth;
        let mediaHeight = rect.height;
        if (targetWidth > rect.width) {
            mediaWidth = rect.width;
            mediaHeight = rect.width / imgAspectRatio;
        }
        let baseLeft = 0;
        let alignment = this.getContainerAlignment(container);
        if (alignment == 'center') {
            baseLeft = (rect.width - mediaWidth) / 2;
        }
        else if (alignment == 'right') {
            baseLeft = rect.width - mediaWidth;
        }
        return {
            viewport: container,
            media: media,
            rect: rect,
            mediaWidth: mediaWidth,
            mediaHeight: mediaHeight,
            baseLeft: baseLeft,
            baseTop: (rect.height - mediaHeight) / 2
        };
    }

    getStateLayout() {
        return this.getViewportLayout(this.getImgOrContainer()[0]);
    }

    getMediaMaxHeight(img) {
        if (!img) {
            return 0;
        }
        let width = img.naturalWidth ?? img.videoWidth;
        let height = img.naturalHeight ?? img.videoHeight;
        if (!width || !height) {
            return 0;
        }
        return Math.sqrt(width * height) * 2;
    }

    getMaxHeight() {
        let maxHeight = 0;
        for (let img of this.getImg()) {
            maxHeight = Math.max(maxHeight, this.getMediaMaxHeight(img));
        }
        return maxHeight;
    }

    updateImageRendering(heightPercent = this.getHeightPercent()) {
        for (let img of this.getImg()) {
            let maxHeight = this.getMediaMaxHeight(img);
            if (maxHeight > 0 && heightPercent > maxHeight / 5) {
                img.style.imageRendering = 'pixelated';
            }
            else {
                img.style.imageRendering = '';
            }
        }
    }

    setHeightPercent(heightPercent) {
        let layout = this.getStateLayout();
        if (!layout || !layout.rect.height || !layout.mediaHeight) {
            this.zoom = Math.max(0.1, heightPercent / 100);
            return;
        }
        let baseHeightPercent = (layout.mediaHeight / layout.rect.height) * 100;
        if (baseHeightPercent <= 0) {
            return;
        }
        this.zoom = Math.max(0.1, heightPercent / baseHeightPercent);
    }

    resetViewportState() {
        this.overlaySplitPercent = 50;
        this.transparencyPercent = 50;
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.isDragging = false;
        this.isAdjustingOverlaySplit = false;
        this.didDrag = false;
        this.noClose = false;
    }

    reset() {
        this.stopPanning(true);
        this.left = null;
        this.right = null;
        this.mode = 'side';
        this.showMetadata = false;
        this.resetViewportState();
        this.setStageContent('side', '');
        this.clearVideoControls();
        this.metadataDiv.innerHTML = '';
        this.updateMetadataVisibility();
        this.updateModeControls();
    }

    isOverlayMode() {
        return this.isSlideMode() || ImageCompareHelper.modeDefinitions[this.mode].layout == 'transparency';
    }

    isSlideMode() {
        return ImageCompareHelper.modeDefinitions[this.mode].layout == 'slide';
    }

    getSlideAxis() {
        return ImageCompareHelper.modeDefinitions[this.mode].axis || 'x';
    }

    swapImages() {
        if (!this.hasSelection()) {
            return;
        }
        [this.left, this.right] = [this.right, this.left];
        this.render();
    }

    setMode(mode) {
        if (mode == this.mode) {
            this.updateModeControls();
            return;
        }
        this.mode = mode;
        if (this.hasSelection()) {
            this.render();
        }
        else {
            this.updateModeControls();
        }
    }

    updateModeControls() {
        for (let [mode, button] of Object.entries(this.modeButtonMap)) {
            button.setAttribute('aria-pressed', this.mode == mode ? 'true' : 'false');
        }
        this.transparencyRow.style.display = ImageCompareHelper.modeDefinitions[this.mode].layout == 'transparency' ? '' : 'none';
        this.transparencySlider.value = this.transparencyPercent;
        updateRangeStyle(this.transparencySlider);
        this.transparencyValue.innerText = `${Math.round(this.transparencyPercent)}%`;
    }

    setStageContent(layout, html) {
        for (let media of this.stage.querySelectorAll('video, audio')) {
            media.pause();
        }
        this.stage.classList.toggle('image_compare_stage_overlay', layout == 'overlay');
        this.stage.classList.toggle('image_compare_stage_side', layout == 'side');
        this.stage.classList.toggle('image_compare_stage_single', layout == 'single');
        this.stage.innerHTML = html;
    }

    render() {
        this.stopPanning(true);
        this.updateModeControls();
        let resumeTime = this.videoControls ? this.videoControls.media.currentTime : 0;
        let resumePaused = this.videoControls ? this.videoControls.media.paused : false;
        if (!this.hasSelection()) {
            this.setStageContent('side', '');
            this.clearVideoControls();
            this.metadataDiv.innerHTML = '';
            this.updateMetadataVisibility();
            this.updateModeControls();
            return;
        }
        if (this.isOverlayMode()) {
            this.renderOverlay();
        }
        else if (ImageCompareHelper.modeDefinitions[this.mode].layout == 'single') {
            this.setStageContent('single', `<div class="image_compare_slot">${this.renderMedia(this.left, 'left')}</div>`);
        }
        else {
            this.setStageContent('side', `
                <div class="image_compare_slot">${this.renderMedia(this.left, 'left')}</div>
                <div class="image_compare_slot">${this.renderMedia(this.right, 'right')}</div>`
            );
        }
        this.setupVideoControls(resumeTime, resumePaused);
        let metadataHtml = this.renderMetadataTable();
        this.metadataDiv.innerHTML = metadataHtml;
        this.updateMetadataVisibility();
        this.applyView();
    }

    renderOverlay() {
        let overlayClasses = ['image_compare_overlay'];
        if (this.isSlideMode()) {
            if (this.getSlideAxis() == 'y') {
                overlayClasses.push('image_compare_overlay_slide_vertical');
            }
        }
        else {
            overlayClasses.push('image_compare_overlay_transparency');
        }
        this.setStageContent('overlay', `
            <div class="image_compare_slot">
                <div class="${overlayClasses.join(' ')}" style="--image-compare-split:${this.overlaySplitPercent}%;--image-compare-transparency:${this.transparencyPercent / 100};">
                    <div class="image_compare_overlay_layer image_compare_overlay_layer_left">${this.renderMedia(this.left, 'left')}</div>
                    <div class="image_compare_overlay_layer image_compare_overlay_layer_right">${this.renderMedia(this.right, 'right')}</div>
                    ${this.isSlideMode() ? '<div class="image_compare_overlay_divider"></div>' : ''}
                </div>
            </div>`
        );
    }

    setupVideoControls(resumeTime, resumePaused) {
        this.videoControls?.destroy();
        this.videoControls = null;
        let videos = [...this.stage.querySelectorAll('video.image_compare_media')];
        this.scrubRow.classList.toggle('image_compare_scrub_row_active', videos.length > 0);
        if (videos.length == 0) {
            return;
        }
        let primary = videos.find(video => video.dataset.compareSide == 'left') ?? videos[0];
        this.videoControls = new CompareVideoControls(videos, primary, this.scrubRow, resumeTime, resumePaused);
    }

    clearVideoControls() {
        this.videoControls?.destroy();
        this.videoControls = null;
        this.scrubRow.classList.remove('image_compare_scrub_row_active');
    }

    updateOverlaySplitFromClientPosition(stage, clientX, clientY) {
        let rect = stage.getBoundingClientRect();
        let split;
        if (this.getSlideAxis() == 'y') {
            if (!rect.height) {
                return;
            }
            split = ((clientY - rect.top) / rect.height) * 100;
        }
        else {
            if (!rect.width) {
                return;
            }
            split = ((clientX - rect.left) / rect.width) * 100;
        }
        this.overlaySplitPercent = Math.max(2, Math.min(98, split));
        stage.style.setProperty('--image-compare-split', `${this.overlaySplitPercent}%`);
    }

    stopPanning(ignoreDragClose = false) {
        this.setViewportCursor('grab');
        this.isDragging = false;
        this.isAdjustingOverlaySplit = false;
        this.noClose = ignoreDragClose ? false : this.didDrag;
        this.didDrag = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
    }

    getViewportLayout(viewport) {
        if (!viewport) {
            return;
        }
        let media = viewport.querySelector('.image_compare_media');
        if (!media) {
            return;
        }
        return this.getMediaLayout(media.parentElement, media);
    }

    clampPan(panX = this.getImgLeft(), panY = this.getImgTop()) {
        let imgs = this.getImg();
        if (imgs.length == 0) {
            return;
        }
        let minPanX = -Infinity;
        let maxPanX = Infinity;
        let minPanY = -Infinity;
        let maxPanY = Infinity;
        for (let img of imgs) {
            let layout = this.getMediaLayout(img.parentElement, img);
            if (!layout) {
                continue;
            }
            let zoomedWidth = layout.mediaWidth * this.zoom;
            let zoomedHeight = layout.mediaHeight * this.zoom;
            let overWidth = layout.rect.width / 2;
            let overHeight = layout.rect.height / 2;
            minPanX = Math.max(minPanX, layout.rect.width - zoomedWidth - overWidth - layout.baseLeft);
            maxPanX = Math.min(maxPanX, overWidth - layout.baseLeft);
            minPanY = Math.max(minPanY, layout.rect.height - zoomedHeight - overHeight - layout.baseTop);
            maxPanY = Math.min(maxPanY, overHeight - layout.baseTop);
        }
        if (minPanX > maxPanX) {
            this.panX = (minPanX + maxPanX) / 2;
        }
        else {
            this.panX = Math.min(maxPanX, Math.max(minPanX, panX));
        }
        if (minPanY > maxPanY) {
            this.panY = (minPanY + maxPanY) / 2;
        }
        else {
            this.panY = Math.min(maxPanY, Math.max(minPanY, panY));
        }
    }

    getViewportFromTarget(target) {
        if (!target || !target.closest) {
            return null;
        }
        if (this.isOverlayMode()) {
            return target.closest('.image_compare_overlay');
        }
        return target.closest('.image_compare_slot');
    }

    getOverlayDividerFromTarget(target) {
        if (!this.isSlideMode() || !target || !target.closest) {
            return null;
        }
        return target.closest('.image_compare_overlay_divider');
    }

    setViewportCursor(cursor) {
        for (let viewport of this.getImgOrContainer()) {
            viewport.style.cursor = cursor;
        }
        let divider = this.stage.querySelector('.image_compare_overlay_divider');
        if (divider) {
            let idleCursor = this.getSlideAxis() == 'y' ? 'ns-resize' : 'ew-resize';
            divider.style.cursor = cursor == 'grab' ? idleCursor : cursor;
        }
    }

    getOverlay() {
        return this.stage.querySelector('.image_compare_overlay');
    }

    applyView() {
        let imgs = this.getImg();
        if (imgs.length == 0) {
            return;
        }
        this.clampPan(this.panX, this.panY);
        for (let img of imgs) {
            let container = img.parentElement;
            let layout = this.getMediaLayout(container, img);
            if (!layout) {
                continue;
            }
            img.style.left = `${layout.baseLeft + this.panX}px`;
            img.style.top = `${layout.baseTop + this.panY}px`;
            img.style.height = `${(layout.mediaHeight * this.zoom / layout.rect.height) * 100}%`;
            img.style.maxWidth = 'none';
            img.style.maxHeight = 'none';
            img.style.objectFit = 'unset';
            img.style.margin = '0';
        }
        let overlay = this.getOverlay();
        overlay?.style.setProperty('--image-compare-split', `${this.overlaySplitPercent}%`);
        overlay?.style.setProperty('--image-compare-transparency', `${this.transparencyPercent / 100}`);
        this.updateImageRendering();
    }

    onWindowResize() {
        if (!this.hasSelection() || !this.isOpen()) {
            return;
        }
        this.applyView();
    }

    renderMedia(media, side) {
        return this.renderMediaElement(
            media.src,
            'image_compare_media',
            `alt="Compared media" data-compare-side="${side}" onload="imageCompareHelper.onImgLoad()"`,
            `autoplay loop muted playsinline data-compare-side="${side}" onloadedmetadata="imageCompareHelper.onImgLoad()"`,
            '',
            false,
        );
    }

    hasSelection() {
        return this.left && this.right;
    }

    evaluateSelection(items) {
        if (items.length == 0) {
            return { state: 'partial', reason: 'Select 2 images or 2 videos to compare.' };
        }
        if (items.length == 1) {
            return { state: 'partial', reason: 'Select 1 more image or video to compare.' };
        }
        if (items.length > 2) {
            return { state: 'invalid', reason: 'Compare only supports exactly 2 selected items.' };
        }
        if (!this.supportedTypes.includes(items[0].mediaType) || !this.supportedTypes.includes(items[1].mediaType)) {
            return { state: 'invalid', reason: 'Compare only supports images and videos.' };
        }
        return { state: 'ready', reason: 'Compare the selected items.' };
    }
}
window.runningGridViewerHost = { ImageFullViewHelper, ImageCompareHelper, html: "<div class=\"modal modal-fullscreen imageview_popup_modal_background\" id=\"image_fullview_modal\">\n            <div id=\"image_fullview_modal_content\" style=\"width:fit-content;margin:auto;min-width:70vw;\"></div>\n            <div class=\"image_fullview_modal_close\">\n                <span id=\"image_fullview_modal_counter\" class=\"image_fullview_modal_counter\"></span>\n                <span class=\"text_button translate\" onclick=\"imageFullView.close()\">[Close]</span><br>\n            </div>\n        </div>\n<div class=\"modal modal-fullscreen image_compare_modal\" id=\"image_compare_modal\">\n            <div class=\"modal-dialog\"></div>\n            <div class=\"imageview_modal_inner_div\">\n                <div class=\"imageview_modal_imagewrap\">\n                    <div class=\"image_compare_stage image_compare_stage_side\" id=\"image_compare_stage\"></div>\n                </div>\n                <div class=\"imageview_popup_modal_undertext\">\n                    <div id=\"image_compare_transparency_row\" class=\"image_compare_transparency_row\" style=\"display: none;\">\n                        <label class=\"translate\" for=\"image_compare_transparency_slider\">Overlay Opacity</label>\n                        <div class=\"auto-slider-range-wrapper\" style=\"--range-value: 50%;\">\n                            <input class=\"auto-slider-range\" type=\"range\" min=\"0\" max=\"100\" value=\"50\" step=\"1\" id=\"image_compare_transparency_slider\" data-ispot=\"false\" autocomplete=\"off\" oninput=\"updateRangeStyle(this)\" onchange=\"updateRangeStyle(this)\">\n                        </div>\n                        <span id=\"image_compare_transparency_value\" class=\"image_compare_transparency_value\">50%</span>\n                    </div>\n                    <div id=\"image_compare_scrub_row\" class=\"image_compare_scrub_row\"></div>\n                    <div class=\"image_fullview_extra_buttons\">\n                        <button class=\"basic-button translate\" data-compare-mode=\"side\" type=\"button\">Side by Side</button>\n                        <button class=\"basic-button translate\" data-compare-mode=\"slide_horizontal\" type=\"button\">Horizontal Slide</button>\n                        <button class=\"basic-button translate\" data-compare-mode=\"slide_vertical\" type=\"button\">Vertical Slide</button>\n                        <button class=\"basic-button translate\" data-compare-mode=\"transparency\" type=\"button\">Transparency Overlay</button>\n                        <button class=\"basic-button translate\" data-compare-mode=\"single\" type=\"button\">Single View</button>\n                        <button class=\"basic-button translate\" id=\"image_compare_swap_button\" type=\"button\">Switch Image</button>\n                        <button class=\"basic-button translate\" id=\"image_compare_metadata_toggle_button\" type=\"button\">Toggle Metadata</button>\n                    </div>\n                </div>\n            </div>\n        </div>", css: ".imageview_popup_modal_background {font-family: var(--font-monospace); background-color: rgb(50, 50, 50, 0.7);}\n.image_fullview_modal_close {position: fixed; top: 1rem; right: 10%; width: 0; height: 0; white-space: nowrap;}\n.image_fullview_modal_counter {background-color: color-mix(in srgb, var(--button-background) 50%, transparent); color: var(--text);}\n.imageview_modal_imagewrap {height: calc(100vh - 7rem); max-width: 95vw; overflow: hidden; touch-action: none;}\n.imageview_popup_modal_img {height: 100%; position: relative; margin: auto;}\n.imageview_popup_modal_img video {max-width: unset !important;}\n.imageview_popup_modal_undertext {background-color: var(--background); overflow-wrap: break-word; height: 7rem; overflow-y: auto; text-align: center;}\n.imageview_popup_modal_undertext.minimized-mode {height: 2em !important; overflow: hidden;}\n.imageview_popup_modal_undertext.minimized-mode .image_fullview_metadata {visibility: hidden;}\n.imageview_modal_imagewrap.expanded-mode {height: calc(100vh - 2em) !important;}\n.imageview_popup_modal_undertext.expanded-mode .image_fullview_metadata {visibility: visible;}\n.imageview_modal_inner_div {max-width: 95vw; overflow: hidden; margin: auto;}\n.image_compare_modal .modal-dialog {display: none;}\n.image_compare_modal .imageview_modal_inner_div {display: flex; flex-direction: column; height: 100vh;}\n.image_compare_modal .imageview_modal_imagewrap {flex: 1 1 auto; min-height: 0; display: flex; align-items: stretch;}\n.image_compare_modal .imageview_popup_modal_undertext {flex: 0 0 auto; min-height: 2rem; height: auto; display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 0.25rem 0;}\n.image_compare_transparency_row {display: flex; align-items: center; gap: 0.5rem;}\n.image_compare_transparency_row .auto-slider-range-wrapper {width: 14rem; max-width: 60vw; margin-top: 0; margin-bottom: 0; flex-shrink: 0;}\n.image_compare_transparency_value {min-width: 2.75rem; text-align: left; white-space: nowrap;}\n.image_compare_scrub_row {display: none; align-self: stretch; padding: 0 1rem;}\n.image_compare_scrub_row.image_compare_scrub_row_active {display: block;}\n.image_compare_scrub_row .image_compare_video_controls {position: static; opacity: 1; background: none; padding: 0;}\n.image_compare_scrub_row .image_compare_video_controls .video-time {color: var(--text);}\n.image_compare_scrub_row .image_compare_video_controls button {color: var(--text);}\n.image_compare_scrub_row .image_compare_video_controls .video-progress-inner {background: var(--range-track-color);}\n.image_compare_modal .image_fullview_extra_buttons {display: flex; align-items: center;}\n.image_compare_modal .image_fullview_extra_buttons [aria-pressed=\"true\"] {background-color: var(--button-background-hover); border-color: var(--emphasis);}\n.image_compare_metadata {width: min(42rem, 40vw); max-width: min(42rem, 40vw); height: 100%; overflow: auto; text-align: left; flex: 0 0 auto; padding: 0.25rem; background-color: var(--background); border-left: 1px solid var(--light-border); box-sizing: border-box;}\n.image_compare_metadata_table {width: 100%; border-collapse: separate; border-spacing: 0 0.15rem;}\n.image_compare_metadata_table th, .image_compare_metadata_table td {padding: 0.15rem 0.35rem; vertical-align: top; overflow-wrap: anywhere;}\n.image_compare_metadata_table th {color: var(--text); background-color: var(--background-soft);}\n.image_compare_metadata_table .param_view_block {display: table-row; width: auto;}\n.image_compare_metadata_table td {border-top: 1px solid var(--light-border); border-bottom: 1px solid var(--light-border); color: inherit;}\n.image_compare_metadata_table td:first-child {border-left: 1px solid var(--light-border); border-top-left-radius: 0.3rem; border-bottom-left-radius: 0.3rem; min-width: 8rem;}\n.image_compare_metadata_table td:last-child {border-right: 1px solid var(--light-border); border-top-right-radius: 0.3rem; border-bottom-right-radius: 0.3rem;}\n.image_compare_metadata_table .param_view_block_model td {background-color: color-mix(in srgb, transparent 99%, var(--tag-color));}\n.image_compare_metadata_same {opacity: 0.45;}\n.image_compare_stage {width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; padding: 0; background-color: transparent; flex: 1 1 auto;}\n.image_compare_stage.image_compare_stage_side {display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; gap: 0;}\n.image_compare_stage.image_compare_stage_single {display: block;}\n.image_compare_stage.image_compare_stage_side .image_compare_slot,\n.image_compare_stage.image_compare_stage_overlay .image_compare_slot,\n.image_compare_stage.image_compare_stage_single .image_compare_slot {width: 100%; height: 100%;}\n.image_compare_stage .image_compare_slot {position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; text-align: left; cursor: grab;}\n.image_compare_stage .image_compare_media {width: auto; height: auto; max-width: 100%; max-height: 100%; object-fit: contain; background-color: transparent; display: block; position: relative; margin: auto;}\n.image_compare_stage.image_compare_stage_overlay {display: flex;}\n.image_compare_stage .image_compare_overlay {position: relative; width: 100%; height: 100%; overflow: hidden; --image-compare-split: 50%; cursor: grab;}\n.image_compare_stage .image_compare_overlay_layer {position: absolute; inset: 0; overflow: hidden; pointer-events: none;}\n.image_compare_stage .image_compare_overlay_layer_left {clip-path: inset(0 calc(100% - var(--image-compare-split)) 0 0);}\n.image_compare_stage .image_compare_overlay_layer_right {clip-path: inset(0 0 0 var(--image-compare-split));}\n.image_compare_stage .image_compare_overlay_slide_vertical .image_compare_overlay_layer_left {clip-path: inset(0 0 calc(100% - var(--image-compare-split)) 0);}\n.image_compare_stage .image_compare_overlay_slide_vertical .image_compare_overlay_layer_right {clip-path: inset(var(--image-compare-split) 0 0 0);}\n.image_compare_stage .image_compare_overlay_transparency .image_compare_overlay_layer_left,\n.image_compare_stage .image_compare_overlay_transparency .image_compare_overlay_layer_right {clip-path: none;}\n.image_compare_stage .image_compare_overlay_transparency .image_compare_overlay_layer_right {opacity: var(--image-compare-transparency, 0.5);}\n.image_compare_stage .image_compare_overlay_divider {position: absolute; top: 0; bottom: 0; left: var(--image-compare-split); width: 12rem; transform: translateX(-50%); background-color: transparent; pointer-events: auto; cursor: ew-resize; z-index: 2;}\n.image_compare_stage .image_compare_overlay_slide_vertical .image_compare_overlay_divider {top: var(--image-compare-split); left: 0; right: 0; width: 100%; height: 12rem; transform: translateY(-50%); cursor: ns-resize;}\n.image_compare_stage .image_compare_overlay_divider::before {content: ''; position: absolute; top: 0; bottom: 0; left: calc(50% - 1px); width: 2px; background-color: var(--emphasis); box-shadow: 0 0 0.75rem var(--emphasis);}\n.image_compare_stage .image_compare_overlay_slide_vertical .image_compare_overlay_divider::before {top: calc(50% - 1px); left: 0; right: 0; width: auto; height: 2px;}\n.image_compare_stage .image_compare_overlay_divider::after {content: ''; position: absolute; top: 50%; left: 50%; width: 1rem; height: 1rem; border-radius: 50%; transform: translate(-50%, -50%); background-color: var(--emphasis); pointer-events: none;}\n@media (max-width: 900px) { .image_compare_modal .imageview_modal_imagewrap {flex-direction: column;}\n.image_compare_stage.image_compare_stage_side {grid-template-columns: 1fr; grid-template-rows: 1fr 1fr;}\n.image_compare_metadata {width: 100%; max-width: 100%; height: 35vh; padding-left: 0;} }\n.small-window #image_fullview_modal_content {width: 100% !important; min-width: 0 !important; max-width: 100vw; margin: 0 !important;}\n.small-window #image_fullview_modal .imageview_modal_inner_div {display: flex; flex-direction: column; height: 100dvh; max-width: 100vw; overflow: hidden;}\n.small-window #image_fullview_modal .imageview_modal_imagewrap {flex: 1 1 auto; min-height: 0; height: auto !important; max-width: 100vw;}\n.small-window #image_fullview_modal.imageview_popup_modal_background {background-color: rgb(20, 20, 20, 0.94);}\n.small-window #image_fullview_modal .imageview_popup_modal_undertext {flex: 0 0 auto; height: auto; max-height: 45vh; overflow-y: auto; padding-bottom: 0.5rem; box-sizing: border-box;}" };
})();
"use strict";
(() => {
  // frontend/gallery-viewers.ts
  function metadataFor(image) {
    const parts = (image.dataset.img_path ?? "").split("/");
    const coordinates = rawData.axes.map((axis, i) => [
      axis.title,
      axis.values.find((v) => v.key === parts[i])?.title ?? parts[i]
    ]);
    const saved = typeof all_metadata === "undefined" ? void 0 : all_metadata[parts.join("/")];
    return {
      ...saved?.sui_image_params ?? crunchMetadata(parts),
      ...saved?.sui_extra_data,
      ...Object.fromEntries(coordinates)
    };
  }
  function formatValue(value) {
    return typeof value === "string" ? value : JSON.stringify(value) ?? "";
  }
  function escapeValue(value) {
    const span = document.createElement("span");
    span.textContent = value;
    return span.innerHTML;
  }
  var GalleryViewers = class {
    constructor(table) {
      this.table = table;
      const host = window.runningGridViewerHost;
      const style = document.createElement("style");
      style.textContent = host.css;
      document.head.append(style);
      document.body.insertAdjacentHTML("beforeend", host.html);
      this.full = new host.ImageFullViewHelper();
      Object.assign(window, { imageFullView: this.full });
      this.compare = window.imageCompareHelper = new class extends host.ImageCompareHelper {
        getMetadataEntryMap(metadata) {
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
                  extras: ""
                }
              ];
            })
          );
        }
      }();
      for (const [modal, label] of [
        [this.full.modal, "Full image"],
        [this.compare.modal, "Compare images"]
      ]) {
        modal.tabIndex = -1;
        modal.setAttribute("aria-label", label);
      }
      for (const [digit, symbol, selector] of [
        ["1", "!", '[data-compare-mode="side"]'],
        ["2", "@", '[data-compare-mode="slide_horizontal"]'],
        ["3", "#", '[data-compare-mode="slide_vertical"]'],
        ["4", "$", '[data-compare-mode="transparency"]'],
        ["5", "%", '[data-compare-mode="single"]'],
        ["6", "^", "#image_compare_swap_button"],
        ["7", "&", "#image_compare_metadata_toggle_button"]
      ]) {
        const button = this.compare.modal.querySelector(selector);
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
    table;
    full;
    compare;
    shortcutButtons = /* @__PURE__ */ new Map();
    first = null;
    returnTo = null;
    available(image) {
      return this.table.contains(image) && !image.closest(".running-grid-image-hidden") && !image.dataset.errored_src;
    }
    handleCompareKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.compare.close();
        return;
      }
      const button = this.shortcutButtons.get(event.key);
      const target = event.target;
      if (!button || target instanceof HTMLElement && (target.isContentEditable || target.closest(
        'input:not([type="range"]), select, textarea'
      )))
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) button.click();
    }
    open(image) {
      const state = this.full.isOpen() ? this.full.copyState() : null;
      popoverLastImg = image;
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
        ".image_fullview_metadata"
      );
      if (!metadata) return;
      const savedParameters = typeof getMetadataForImage === "function" ? getMetadataForImage(image)?.trim() : "";
      const details = savedParameters || Object.entries(metadataFor(image)).map(([key, value]) => `${key}: ${formatValue(value)}`).join("\n");
      metadata.textContent = [`Image: ${image.alt}`, details].filter(Boolean).join("\n");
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
    choose(image) {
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
        const item = (img) => ({
          src: img.currentSrc || img.src,
          mediaType: "image",
          metadata: metadataFor(img)
        });
        this.compare.showComparison(item(first), item(image));
      }
    }
  };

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
    constructor(table, onlyHidden, message, viewers, onMarksChanged) {
      this.table = table;
      this.onlyHidden = onlyHidden;
      this.message = message;
      this.viewers = viewers;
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
    viewers;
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
      this.viewers.refreshMark();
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
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.defaultPrevented) {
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
      const popup = full.isOpen() || !!legacyModal?.classList.contains("show");
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest(
        "textarea, select, input:not([type=checkbox]):not([type=radio])"
      ) || !popup && !this.hovered && target.closest(
        "button, input, a, summary, [role=dialog], .modal"
      ))) {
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
      const compare = event.key.toLowerCase() === "c";
      const direction = Object.hasOwn(directions, event.key) ? directions[event.key] : void 0;
      if (!mark && !compare && !direction) {
        return;
      }
      const image = popup ? popoverLastImg : mark || compare ? this.hovered ?? this.active : this.active ?? this.hoverMarkOrigin ?? this.hovered;
      if (!(image instanceof HTMLElement) || !this.table.contains(image) || !(direction && image === this.hoverMarkOrigin) && !image.matches(availableSelector)) {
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
      const next = direction ? this.neighbor(image, direction) : this.nextInReadingOrder(image);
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
      const viewers = new GalleryViewers(table);
      this.imageModal = viewers.full.modal;
      this.review = new ImageReview(
        table,
        this.control(".running-similarity-only-hidden"),
        this.control(".running-similarity-review-status"),
        viewers,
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
        this.imageObserver.observe(viewers.full.content, {
          childList: true
        });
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
        ".imageview_popup_modal_img"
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
      badge.className = "running-grid-image-identity image_fullview_extra_buttons";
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
      image.closest(".imageview_modal_inner_div")?.append(badge);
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
