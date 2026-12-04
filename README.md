# Grid Tweaks

**Find similar results. Keep comparisons organized.**

Find results that look alike with visual similarity scores and sorting. Keep your saved comparisons in one place, and delete unwanted columns along with their images.

![Models compared side by side using the same seeds](docs/images/model-comparison.webp)

*Same seeds, different models.*

[Start your first comparison](#start-a-comparison)

## Choose what grows

For galleries created through Grid Tweaks, the **first axis** is the part of your comparison you can keep adding to. **All other axes keep their original values**, giving each new addition the same comparison points.

For example, put **Model first and Seed second**. When you find another model worth trying, add it to the gallery and compare it using the same seeds and saved settings as the earlier models.

- **Return to your saved setup.** Choose a named gallery to use its captured prompts, seeds, and settings.
- **Skip duplicates.** Paste a list of models or LoRAs and use **Keep only new** to remove repeats and values already in the gallery.
- **Try a temporary change.** Use **Overrides for this run** to apply selected settings without changing your saved setup or existing images.
- **Refresh changed models.** Regenerate affected results when a model file changes.

![Saved comparison controls for adding values and generating missing images](docs/images/add-to-comparison.webp)

## Find the results that look alike

Comparing lots of models? Bring similar outputs together, or use a favorite column as your reference.

Select **Analyze similarity** in Grid Tweaks, then open or reload the gallery. Under **View**, choose:

- **Similarity chain** to place visually similar columns next to one another.
- **Similarity to selected column** to rank columns against your chosen **Reference column**.

![Columns ranked by visual difference from a selected reference](docs/images/compare-similarity.webp)

Lower **Difference** scores mean the images look more alike; they do not measure quality. Turn on **Show row scores** to compare individual images. Enable **Update after each generation run** in Grid Tweaks to keep scores current as the gallery grows.

## Focus on what matters

Under **View**, uncheck a value to hide every image that uses it on that axis. The comparison table lists the first generator field. The other row and column fields, including grouped headers, each have their own checkboxes. Grid Tweaks adds controls to drag columns into your preferred order and adjust **Images per row** for a closer look or a wider overview. Your browser remembers these choices for each gallery.

![View controls for choosing visible columns and rows and adjusting image size](docs/images/focus-comparison.webp)

To hide one image, hover over it or open it full size and press **X**. Use the arrow keys to move the highlight between visible images, including after closing a full-size image. **Esc** clears the grid selection. Pressing **X** over a hovered image keeps the viewport in place and clears the highlight. The next arrow key moves from that cell to the nearest visible image in the chosen direction. When reviewing by keyboard or in the full-size viewer, **X** advances to the next visible image in reading order, or the previous one at the end. Turn on **Show only hidden images** to review your marks within the selected rows and columns. Press **X** again to restore an image. Your browser saves each mark locally for that gallery. Sharing the URL keeps those marks private to your browser.

Open an image and use the mouse wheel or pinch to zoom. Drag to pan. Press **C** to mark the first image, move to another with the arrow keys, and press **C** again to open SwarmUI’s side-by-side comparison. You can also press **C** over two thumbnails. Pressing **C** twice on the same image cancels the mark. **Esc** closes the comparison.

Use the buttons at the bottom of the comparison or their keyboard shortcuts.

| Action | Keys |
| --- | --- |
| Side by side | `1` or `!` |
| Horizontal slide | `2` or `@` |
| Vertical slide | `3` or `#` |
| Transparency overlay | `4` or `$` |
| Single view | `5` or `%` |
| Swap the two images | `6` or `^` |
| Toggle metadata | `7` or `&` |

## Clear out old results

To permanently remove the rows and columns you have hidden, choose **Copy changeset** in the gallery’s **View** panel. The JSON identifies this gallery and the axis values you unchecked. It also includes any axis value where you marked every active image combination with **X**, even across tabs and grouped axes. A few X marks in a partially reviewed row stay local.

In **Grid Tweaks**, select the same gallery, choose **Import changes…**, paste the JSON, and select **Preview changes**. The preview lists the axis values to remove, how many saved images will be deleted, and how many grid cells will remain. Overlapping rows and columns count once. Choose **Apply Changes** to delete those results and update the gallery, or **Cancel** to keep them. Reload the gallery after applying.

Finished comparing a model? In **Grid Tweaks**, select its column under **Column order** and choose **Remove selected**. This permanently removes that column and its generated images from the gallery. Your model files and other galleries stay untouched.

Done with the whole comparison? Choose **Delete gallery…** to remove the gallery and all its generated images. Your model files are kept.

## Start a comparison

![Create a running grid panel showing a gallery name, which setting can grow later, and Create & generate](docs/images/create-running-grid.webp)

1. Set your generation settings in SwarmUI. Open **Tools** and select **Grid Generator**.
2. Choose your axes and enter the values to compare. Put the setting you want to expand later on the **first axis**—for example, Model first and Seed second.
3. Under **Create a running grid**, enter a name and select **Create & generate**.
4. Select **Grid Tweaks** from the Tools dropdown to manage the saved comparison, then **Open gallery** to browse it.
5. To expand it later, enter **Values to add** and select **Run missing / changed cells**. You can also choose **Add without running** to prepare the next batch.

Want a different set of seeds, other axes, or saved settings? Start a new gallery for that comparison. Existing ordinary grids cannot be imported.

First-time similarity analysis downloads about 250 MB and requires **Install Features** permission.

After updating the extension, restart SwarmUI, select **Refresh gallery page**, and reload your gallery to get the latest controls.
