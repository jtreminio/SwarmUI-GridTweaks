import { expect, type Page, test } from "@playwright/test";
import type {
    GridViewerAxis,
    RunningGridSimilarityPage,
    SimilarityData,
} from "../frontend/similarity-page";
import { assetPath, fixturePath } from "./paths";

declare const rawData: { axes: GridViewerAxis[] };
declare const runningGridSimilarityData: SimilarityData;
declare const runningGridSimilarityPage: RunningGridSimilarityPage;
declare const popoverLastImg: HTMLImageElement;
declare function setShowVal(axis: string, value: string, show: boolean): void;
declare function canShowVal(axis: string, value: string): boolean;
declare function fillTable(): void;
declare function getCurrentSelectedAxis(prefix: "x" | "y"): string;

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
    const errors: string[] = [];
    pageErrors.set(page, errors);
    page.on("pageerror", (error) => errors.push(error.message));
    await routeViewer(page);
});

async function routeViewer(page: Page) {
    await page.unrouteAll({ behavior: "wait" });
    await page.route("http://running-grid.test/**", (route) =>
        route.fulfill({
            path: fixturePath(new URL(route.request().url()).pathname.slice(1)),
        }),
    );
    await page.route("**/*.png", (route) =>
        route.fulfill({
            body: Buffer.from(
                "iVBORw0KGgoAAAANSUhEUgAAAgAAAAIAAQAAAADcA+lXAAAAjElEQVR4nO3MMQ0AAAwDoPo33YrYtQQEkB5FIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKB4HcwNvqHcrKrBEkAAAAASUVORK5CYII=",
                "base64",
            ),
            contentType: "image/png",
        }),
    );
    await page.route("**/*.metadata.js", (route) =>
        route.fulfill({ body: "", contentType: "text/javascript" }),
    );
    await page.route("**/similarity-page.js?*", (route) =>
        route.fulfill({
            path: assetPath("similarity-page.js"),
            contentType: "text/javascript",
        }),
    );
    await page.route("**/similarity-page.css?*", (route) =>
        route.fulfill({
            path: assetPath("similarity-page.css"),
            contentType: "text/css",
        }),
    );
}

test.afterEach(async ({ page }) => {
    expect(pageErrors.get(page)).toEqual([]);
});

async function openViewer(page: Page) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("http://running-grid.test/index.html");
    return {
        order: page.locator(".running-similarity-order"),
        reference: page.locator(".running-similarity-reference"),
        original: await page.evaluate(() =>
            rawData.axes[0].values.map((value) => value.key),
        ),
    };
}

function visiblePaths(page: Page) {
    return page
        .locator(".table_img")
        .evaluateAll((images: HTMLImageElement[]) =>
            images.map((image) => image.dataset.img_path!).sort(),
        );
}

async function checkComparisons(page: Page) {
    return page.evaluate(() => {
        const visible = rawData.axes[0].values.filter((value) =>
            canShowVal("axis0", value.key),
        );
        const rows = [
            ...document.querySelectorAll<HTMLTableRowElement>(
                ".running-similarity-scores tbody tr",
            ),
        ].filter((row) => row.dataset.reference);
        if (rows.length !== visible.length - 1) {
            throw new Error("Wrong number of adjacent column comparisons.");
        }
        for (let i = 1; i < visible.length; i++) {
            const column = visible[i].key,
                reference = visible[i - 1].key;
            const pair = runningGridSimilarityData.pairs.find(
                (pair) =>
                    [pair.a, pair.b].includes(column) &&
                    [pair.a, pair.b].includes(reference),
            )!;
            const mean =
                pair.rows.reduce((sum, row) => sum + row.lpips, 0) /
                pair.rows.length;
            const actual = rows[i - 1];
            if (
                actual.dataset.column !== column ||
                actual.dataset.reference !== reference ||
                actual.cells[2].textContent !== visible[i].title ||
                actual.cells[3].textContent !== visible[i - 1].title ||
                actual.cells[4].textContent !== mean.toFixed(5)
            ) {
                throw new Error(
                    "Aggregate comparison does not describe adjacent visible columns.",
                );
            }
            for (const image of document.querySelectorAll<HTMLImageElement>(
                ".table_img",
            )) {
                const [key, ...coordinates] =
                    image.dataset.img_path!.split("/");
                if (key !== column) {
                    continue;
                }
                const score = pair.rows.find(
                    (row) => row.key === coordinates.join("/"),
                )!;
                const badge = image.parentElement!.querySelector<HTMLElement>(
                    ".running-similarity-badge",
                )!;
                if (
                    badge.dataset.reference !== reference ||
                    !badge.textContent!.includes(
                        `LPIPS ${score.lpips.toFixed(5)}`,
                    ) ||
                    !badge.textContent!.startsWith("vs previous column")
                ) {
                    throw new Error(
                        "Image badge compares the wrong column or row.",
                    );
                }
            }
        }
    });
}

async function checkImageIdentity(page: Page, path: string) {
    await page.waitForFunction((path) => {
        const badge = document.querySelector<HTMLElement>(
            ".running-grid-image-identity",
        )!;
        return badge && popoverLastImg.dataset.img_path! === path;
    }, path);
    await page.evaluate((path) => {
        const parts = path.split("/");
        const values = rawData.axes.map(
            (axis, index) =>
                axis.values.find((value) => value.key === parts[index])!,
        );
        const badge = document.querySelector<HTMLElement>(
            ".running-grid-image-identity",
        )!;
        const coordinates = rawData.axes
            .slice(1)
            .map((axis, index) => `${axis.title} ${values[index + 1].title}`)
            .join(" · ");
        if (
            document.querySelectorAll(".running-grid-image-identity").length !==
                1 ||
            badge.querySelector<HTMLElement>(".running-grid-image-name")!
                .title !== values[0].title ||
            badge.querySelector<HTMLElement>(".running-grid-image-coordinates")!
                .textContent !== coordinates
        ) {
            throw new Error(
                "Full-image badge does not identify the displayed cell.",
            );
        }
    }, path);
}

test("persists the collapsed view panel", async ({ page }) => {
    await openViewer(page);
    if (!(await page.locator(".running-similarity-scores").isVisible())) {
        throw new Error("The score table should be visible by default.");
    }
    await page.locator(".running-similarity-summary").click();
    await page.waitForFunction(
        () =>
            JSON.parse(
                localStorage.getItem(runningGridSimilarityPage.storageKey)!,
            ).panelOpen === false,
    );
    await page.reload();
    if (
        (await page.locator(".running-similarity-toolbar").isVisible()) ||
        (await page.locator(".running-similarity-scores").isVisible()) ||
        !(await page.locator(".running-similarity-summary").isVisible())
    ) {
        throw new Error(
            "Collapsing the View panel did not hide its contents or persist through reload.",
        );
    }
    await page.locator(".running-similarity-summary").click();
});

test("renders a republished gallery opened with deleted selections and hide entries", async ({
    page,
}) => {
    await openViewer(page);
    const axes = await page.evaluate(() => rawData.axes);
    // Simulate returning to a saved URL after its active column and two hidden values were deleted.
    const [column, row] = axes;
    const hiddenColumn = column.values[0].key;
    const selectedRow = row.values[1].key;
    const saved = [
        `#auto-loc,true,false,false,true,false,${row.id},${column.id},none,none,deleted-column,${selectedRow}`,
        `hide=${row.id},deleted-row`,
        `hide=${column.id},${hiddenColumn}`,
        `hide=${column.id},deleted-column`,
    ].join("&");
    await page.evaluate(() => localStorage.clear());
    await page.goto("about:blank");
    await page.goto(`http://running-grid.test/index.html${saved}`);
    await expect(page.locator(".table_img:visible")).toHaveCount(
        (column.values.length - 1) * row.values.length,
    );
    expect(
        await page.evaluate(() => [
            getCurrentSelectedAxis("x"),
            getCurrentSelectedAxis("y"),
        ]),
    ).toEqual([row.id, column.id]);
    const current = new URL(page.url()).hash;
    expect(current).toContain(`,${column.values[1].key},${selectedRow}`);
    expect(current).toContain(`&hide=${column.id},${hiddenColumn}`);
    expect(current).not.toContain("deleted-");
    await page.reload();
    await expect(page.locator(".table_img:visible")).toHaveCount(
        (column.values.length - 1) * row.values.length,
    );
});

test("exports unchecked values and complete X-marked slices with a clipboard fallback", async ({
    page,
}) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
            value: {
                writeText: () => Promise.reject(new Error("Clipboard denied")),
            },
        });
    });
    await openViewer(page);
    const copy = page.getByRole("button", { name: "Copy changeset" });
    await expect(copy).toBeDisabled();
    const { galleryId, axesFingerprint, column, row } = await page.evaluate(
        () => ({
            galleryId: runningGridSimilarityData.galleryId,
            axesFingerprint: runningGridSimilarityData.axesFingerprint,
            column: rawData.axes[0],
            row: rawData.axes.find(
                (axis) => axis.id === getCurrentSelectedAxis("y"),
            )!,
        }),
    );
    expect(galleryId).toBeTruthy();
    expect(axesFingerprint).toBeTruthy();
    const columnImages = page.locator(
        `.table_img[data-img_path^="${column.values[0].key}/"]`,
    );
    const mark = async (image: ReturnType<Page["locator"]>) => {
        await image.hover();
        await page.keyboard.press("x");
        await expect(image).toBeHidden();
    };
    const images = await columnImages.all();
    expect(images).toHaveLength(row.values.length);
    for (const image of images.slice(0, -1)) {
        await mark(image);
    }
    await expect(copy).toBeDisabled();

    const rowChecks = page
        .getByRole("region", { name: row.title, exact: true })
        .getByRole("checkbox");
    const rowCheck = rowChecks.last();
    const columnCheck = page.locator(
        `.running-similarity-visible[value="${column.values[1].key}"]`,
    );
    const rowKey = await rowCheck.inputValue();
    const output = page.getByRole("textbox", { name: "Changeset JSON" });
    await rowCheck.uncheck();
    await copy.click();
    expect(JSON.parse(await output.inputValue())).toEqual({
        format: "gridtweaks-changeset",
        version: 1,
        galleryId,
        remove: [{ axis: row.id, values: [rowKey] }],
    });
    await rowCheck.check();
    await expect(output).toBeHidden();
    await expect(copy).toBeDisabled();
    await mark(columnImages.last());
    await expect(copy).toBeEnabled();

    const markedRow = await rowChecks.first().inputValue();
    for (const value of column.values.slice(1)) {
        await mark(
            page.locator(
                `.table_img[data-img_path="${value.key}/${markedRow}"]`,
            ),
        );
    }
    await rowCheck.uncheck();
    await columnCheck.uncheck();
    await page.reload();
    await copy.click();

    await expect(output).toBeFocused();
    expect(
        await output.evaluate((field: HTMLTextAreaElement) =>
            field.value.slice(field.selectionStart, field.selectionEnd),
        ),
    ).toBe(await output.inputValue());
    expect(JSON.parse(await output.inputValue())).toEqual({
        format: "gridtweaks-changeset",
        version: 1,
        galleryId,
        axesFingerprint,
        remove: [
            {
                axis: column.id,
                values: [column.values[1].key],
                markedValues: [column.values[0].key],
            },
            { axis: row.id, values: [rowKey], markedValues: [markedRow] },
        ],
    });
    await rowCheck.check();
    await expect(output).toBeHidden();
    await columnCheck.check();
    await expect(copy).toBeEnabled();
});

test("persists row visibility across reloads and axis swaps, including all rows hidden", async ({
    page,
}) => {
    const { order, original } = await openViewer(page);
    const paths = await visiblePaths(page);
    const rowAxis = await page.evaluate(() => {
        const index = rawData.axes.findIndex(
            (axis) => axis.id === getCurrentSelectedAxis("y"),
        );
        return { ...rawData.axes[index], index };
    });
    const filter = page.getByRole("region", {
        name: rowAxis.title,
        exact: true,
    });
    const rowChecks = filter.getByRole("checkbox");
    const reset = filter.getByRole("button", {
        name: `Show all ${rowAxis.title} values`,
    });
    await expect(rowChecks).toHaveCount(rowAxis.values.length);
    const hiddenRow = rowAxis.values[0].key;
    const rowCheck = filter.locator(`input[value="${hiddenRow}"]`);
    await rowCheck.uncheck();
    const remainingPaths = paths.filter(
        (path) => path.split("/")[rowAxis.index] !== hiddenRow,
    );
    await expect.poll(() => visiblePaths(page)).toEqual(remainingPaths);
    await page.reload();
    await expect(rowCheck).not.toBeChecked();
    await expect.poll(() => visiblePaths(page)).toEqual(remainingPaths);
    await order.selectOption("chain");
    await expect.poll(() => visiblePaths(page)).toEqual(remainingPaths);
    await page.evaluate((rowAxisId) => {
        document.getElementById(`x_${rowAxisId}`)!.click();
        document.getElementById(`y_${rawData.axes[0].id}`)!.click();
    }, rowAxis.id);
    await expect(filter).toContainText(`Columns · ${rowAxis.title}`);
    await expect(rowChecks).toHaveCount(rowAxis.values.length);
    await expect(rowCheck).not.toBeChecked();
    const modelChecks = page.locator(".running-similarity-visible");
    await expect(modelChecks).toHaveCount(original.length);
    const modelCheck = modelChecks.first();
    const hiddenModel = await modelCheck.inputValue();
    await modelCheck.uncheck();
    await expect
        .poll(() => visiblePaths(page))
        .toEqual(
            remainingPaths.filter((path) => path.split("/")[0] !== hiddenModel),
        );
    await reset.click();
    await expect
        .poll(() => visiblePaths(page))
        .toEqual(paths.filter((path) => path.split("/")[0] !== hiddenModel));
    await rowCheck.uncheck();
    await modelCheck.check();
    await page.evaluate((rowAxisId) => {
        document.getElementById(`x_${rawData.axes[0].id}`)!.click();
        document.getElementById(`y_${rowAxisId}`)!.click();
    }, rowAxis.id);
    await expect(rowCheck).not.toBeChecked();
    await expect.poll(() => visiblePaths(page)).toEqual(remainingPaths);
    for (const checkbox of await rowChecks.all()) {
        await checkbox.uncheck();
    }
    await expect(page.locator(".table_img")).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".table_img")).toHaveCount(0);
    await reset.click();
    await expect.poll(() => visiblePaths(page)).toEqual(paths);
    await expect(reset).toBeDisabled();
});

test("connects similarity orders, references and visible-column scores to the grid", async ({
    page,
}) => {
    const { order, original } = await openViewer(page);
    await expect(order.locator('option[value="chain"]')).toBeEnabled();
    const paths = await visiblePaths(page);
    await order.selectOption("saved");
    await order.selectOption("reference");
    if (
        (await page.locator(".running-similarity-reference").inputValue()) !==
            original[0] ||
        (await page.evaluate(() => rawData.axes[0].values[0].key)) !==
            original[0]
    ) {
        throw new Error(
            "Selected-model order is not directly available with the first model as default.",
        );
    }
    await order.selectOption("chain");
    await expect
        .poll(() =>
            page.evaluate(() =>
                rawData.axes[0].values.map((value) => value.key),
            ),
        )
        .toEqual([original[0], original[2], original[1], original[3]]);
    await expect
        .poll(() => visiblePaths(page), "Sorting changed cell identities.")
        .toEqual(paths);
    if (
        (await page.locator(".running-similarity-reference").inputValue()) !==
        ""
    ) {
        throw new Error("Reference selection must default to None.");
    }
    await page.locator(".running-similarity-badges").check();
    await page.waitForFunction(
        () =>
            document.querySelectorAll(".running-similarity-badge").length ===
            48,
    );
    await checkComparisons(page);
    if (
        (await page
            .locator(".running-similarity-badge", { hasText: /^First column$/ })
            .count()) !== 12
    ) {
        throw new Error("First column must have no predecessor.");
    }
    const beforeReference = await page.evaluate(() =>
        JSON.stringify(rawData.axes[0].values.map((value) => value.key)),
    );
    const reference = page.locator(".running-similarity-reference");
    const chooseReference = async (key: string) => {
        if (key && (await order.inputValue()) !== "reference") {
            await order.selectOption("reference");
        }
        await reference.selectOption(key);
    };
    const checkReference = async (key: string, expected: number[]) => {
        if (
            (await order.inputValue()) !== "reference" ||
            (await reference.inputValue()) !== key ||
            (await page
                .locator(".running-similarity-badge", {
                    hasText: /^Reference$/,
                })
                .count()) !== 12
        ) {
            throw new Error(
                "Selected-model controls or badges are inconsistent.",
            );
        }
        await expect
            .poll(() =>
                page.evaluate(() =>
                    rawData.axes[0].values.map((value) => value.key),
                ),
            )
            .toEqual(expected.map((index) => original[index]));
        await page.evaluate((key) => {
            const column = rawData.axes[0].values[1].key;
            const pair = runningGridSimilarityData.pairs.find(
                (pair) =>
                    [pair.a, pair.b].includes(key) &&
                    [pair.a, pair.b].includes(column),
            )!;
            const row = document.querySelector<HTMLTableRowElement>(
                `.running-similarity-scores tr[data-column="${column}"]`,
            )!;
            const mean =
                pair.rows.reduce((sum, score) => sum + score.lpips, 0) /
                pair.rows.length;
            if (
                row.dataset.reference !== key ||
                row.cells[4].textContent !== mean.toFixed(5)
            ) {
                throw new Error("Scores do not match the selected reference.");
            }
            const image = [
                ...document.querySelectorAll<HTMLImageElement>(".table_img"),
            ].find((image) =>
                image.dataset.img_path!.startsWith(`${column}/`),
            )!;
            const coordinates = image.dataset
                .img_path!.split("/")
                .slice(1)
                .join("/");
            const score = pair.rows.find((row) => row.key === coordinates)!;
            const badge = image.parentElement!.querySelector<HTMLElement>(
                ".running-similarity-badge",
            )!;
            if (
                badge.dataset.reference !== key ||
                !badge.textContent!.includes(`LPIPS ${score.lpips.toFixed(5)}`)
            ) {
                throw new Error("Selected-model badge compares the wrong row.");
            }
        }, key);
        await expect
            .poll(
                () => visiblePaths(page),
                "Selected-model ordering changed image identities.",
            )
            .toEqual(paths);
    };
    await chooseReference(original[1]);
    await checkReference(original[1], [1, 3, 0, 2]);
    await chooseReference(original[2]);
    await checkReference(original[2], [2, 0, 1, 3]);
    await reference.selectOption("");
    if (
        (await order.inputValue()) !== "chain" ||
        beforeReference !==
            (await page.evaluate(() =>
                JSON.stringify(
                    rawData.axes[0].values.map((value) => value.key),
                ),
            ))
    ) {
        throw new Error("None failed to restore the previous chain.");
    }
    await checkComparisons(page);
    await order.selectOption("saved");
    await chooseReference(original[3]);
    await checkReference(original[3], [3, 1, 0, 2]);
    await reference.selectOption("");
    if ((await order.inputValue()) !== "saved") {
        throw new Error("None failed to restore Saved order.");
    }
    if (
        JSON.stringify(original) !==
        (await page.evaluate(() =>
            JSON.stringify(rawData.axes[0].values.map((value) => value.key)),
        ))
    ) {
        throw new Error("Saved column order was not restored.");
    }
    await checkComparisons(page);
    await chooseReference(original[2]);
    await order.selectOption("chain");
    if (
        (await reference.inputValue()) !== "" ||
        (await order
            .locator('[value="reference"]')
            .evaluate((option: HTMLOptionElement) => option.disabled))
    ) {
        throw new Error("Choosing a column order retained the model override.");
    }
    await checkComparisons(page);
    await chooseReference(original[1]);
    await order.selectOption("saved");
    if (
        (await reference.inputValue()) !== "" ||
        JSON.stringify(original) !==
            (await page.evaluate(() =>
                JSON.stringify(
                    rawData.axes[0].values.map((value) => value.key),
                ),
            ))
    ) {
        throw new Error(
            "Saved order did not clear the selected model and restore the original columns.",
        );
    }
    await page.evaluate(() => {
        document.getElementById("x_axis1")!.click();
        document.getElementById("y_axis0")!.click();
    });
    await order.selectOption("chain");
    if (
        !(await page.evaluate(
            () =>
                getCurrentSelectedAxis("x") === "axis0" &&
                getCurrentSelectedAxis("y") === "axis1",
        ))
    ) {
        throw new Error(
            "Similarity ordering failed to restore model columns after an axis swap.",
        );
    }
    await page.waitForFunction(
        () =>
            document.querySelectorAll(".running-similarity-badge").length ===
            48,
    );
    await checkComparisons(page);
    const hidden = await page.evaluate(() => rawData.axes[0].values[1].key);
    await page
        .locator(`.running-similarity-visible[value="${hidden}"]`)
        .uncheck();
    await page.waitForFunction(
        () =>
            document.querySelectorAll<HTMLImageElement>(".table_img").length ===
                36 &&
            document.querySelectorAll<HTMLTableRowElement>(
                ".running-similarity-scores tbody tr",
            ).length === 4,
    );
    await checkComparisons(page);
    await order.selectOption("saved");
    await checkComparisons(page);
    await page
        .locator(`.running-similarity-visible[value="${hidden}"]`)
        .check();
    await order.selectOption("chain");
    await checkComparisons(page);
    await page.evaluate((key) => {
        setShowVal("axis0", key, false);
        document.getElementById("x_axis1")!.click();
        document.getElementById("y_axis0")!.click();
        fillTable();
    }, original[1]);
    await chooseReference(original[1]);
    await page.waitForFunction(
        () =>
            document.querySelectorAll<HTMLImageElement>(".table_img").length ===
            48,
    );
    await checkReference(original[1], [1, 3, 0, 2]);
    if (
        !(await page.evaluate(
            () =>
                getCurrentSelectedAxis("x") === "axis0" &&
                getCurrentSelectedAxis("y") === "axis1",
        ))
    ) {
        throw new Error("Selecting a model did not restore model columns.");
    }
});

for (const mode of ["chain", "reference"]) {
    test(`${mode} order preserves view preferences across reloads`, async ({
        page,
    }) => {
        const { order, reference, original } = await openViewer(page);
        await order.selectOption(mode);
        await page.locator(".running-similarity-badges").check();
        if (
            (await page.locator(".running-similarity-visible").count()) !==
            original.length
        ) {
            throw new Error(`Missing visibility checkboxes in ${mode} order.`);
        }
        await page
            .locator(`.running-similarity-visible[value="${original[3]}"]`)
            .uncheck();
        await page.waitForFunction(
            () =>
                document.querySelectorAll<HTMLImageElement>(".table_img")
                    .length === 36,
        );
        const preference = await page.evaluate(() => ({
            order: runningGridSimilarityPage.order.value,
            reference: runningGridSimilarityPage.reference.value,
            keys: rawData.axes[0].values.map((value) => value.key),
            badges: runningGridSimilarityPage.badges.checked,
        }));
        await page.reload();
        if (
            (await order.inputValue()) !== mode ||
            !(await page
                .locator(".running-similarity")
                .evaluate((element: HTMLDetailsElement) => element.open)) ||
            !(await page.locator(".running-similarity-badges").isChecked()) ||
            (await page
                .locator(`.running-similarity-visible[value="${original[3]}"]`)
                .isChecked()) ||
            JSON.stringify(preference.keys) !==
                (await page.evaluate(() =>
                    JSON.stringify(
                        rawData.axes[0].values.map((value) => value.key),
                    ),
                )) ||
            preference.reference !== (await reference.inputValue())
        ) {
            throw new Error(
                `Refreshing lost view preferences in ${mode} order.`,
            );
        }
        await page.locator(".running-similarity-show-all").click();
        await expect(page.locator(".table_img")).toHaveCount(48);
    });
}

test("image identity follows navigation through reordered and hidden columns", async ({
    page,
}) => {
    const { original } = await openViewer(page);
    await page.locator(".running-similarity-grip").first().focus();
    await page.keyboard.press("End");
    await page
        .locator(`.running-similarity-visible[value="${original[3]}"]`)
        .uncheck();
    await expect(page.locator(".table_img")).toHaveCount(36);
    const visiblePaths = await page
        .locator(".table_img")
        .evaluateAll((images: HTMLImageElement[]) =>
            images.map((image) => image.dataset.img_path!),
        );
    await page.locator(".table_img").first().click();
    await checkImageIdentity(page, visiblePaths[0]);
    const imageName = page.locator(".running-grid-image-name");
    const fullName = await imageName.getAttribute("title");
    if (
        (await imageName.textContent())!.includes("/") ||
        (await imageName.textContent())!.endsWith(".safetensors")
    ) {
        throw new Error("Full-image badge did not shorten the model filename.");
    }
    await imageName.click();
    if (
        (await imageName.textContent()) !== fullName ||
        !(await page.locator("#image_fullview_modal").isVisible())
    ) {
        throw new Error(
            "Tapping the badge did not reveal the full name while keeping the viewer open.",
        );
    }
    await imageName.click();
    for (const [key, index] of [
        ["ArrowRight", 1],
        ["ArrowDown", 4],
    ] as const) {
        await page.keyboard.press(key);
        await checkImageIdentity(page, visiblePaths[index]);
    }
    await page.keyboard.press("Escape");
    if (await page.locator(".running-grid-image-identity").isVisible()) {
        throw new Error(
            "Full-image badge remained visible after closing the viewer.",
        );
    }
});

test("reviews individual images by hover and arrow keys within the selected axes", async ({
    page,
}) => {
    await openViewer(page);
    const paths = await page
        .locator(".table_img")
        .evaluateAll((images: HTMLElement[]) =>
            images.map((image) => image.dataset.img_path!),
        );
    const image = (index: number) =>
        page.locator(`.table_img[data-img_path="${paths[index]}"]`);
    const hiddenOnly = page.getByRole("checkbox", {
        name: "Show only hidden images",
    });
    const visible = page.locator(".table_img:visible");
    const url = page.url();
    await image(1).hover();
    await page.keyboard.press("x");
    await expect(image(1)).toBeHidden();
    await expect(page.locator(".running-grid-image-active")).toHaveCount(0);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".running-grid-image-active")).toHaveCount(0);
    await page.keyboard.press("ArrowLeft");
    await expect(image(0)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(image(2)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(image(6)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(image(2)).toBeFocused();
    await page.keyboard.press("x");
    await expect(visible).toHaveCount(paths.length - 2);
    expect(page.url()).toBe(url);
    await hiddenOnly.check();
    await expect(visible).toHaveCount(2);
    await page.reload();
    await expect(hiddenOnly).toBeChecked();
    await expect(image(1)).toBeVisible();
    await expect(image(2)).toBeVisible();
    const modelCheck = page.locator(
        `.running-similarity-visible[value="${paths[1].split("/")[0]}"]`,
    );
    await modelCheck.uncheck();
    await expect(visible).toHaveCount(1);
    await image(2).hover();
    await page.keyboard.press("x");
    await expect(visible).toHaveCount(0);
    await expect(
        page.getByText("No individually hidden images in this view."),
    ).toBeVisible();
    await modelCheck.check();
    await expect(image(1)).toBeVisible();
    await hiddenOnly.uncheck();
    await expect(image(2)).toBeVisible();
    await expect(image(1)).toBeHidden();
});

test("hiding a hovered image at the viewport edge waits for an arrow before scrolling", async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openViewer(page);
    await page.getByRole("spinbutton", { name: "Images per row" }).fill("3");
    const images = page.locator(".table_img");
    const active = page.locator(".running-grid-image-active");
    await images.first().focus();
    await images.nth(2).hover();
    const scroll = () => page.evaluate(() => [window.scrollX, window.scrollY]);
    const before = await scroll();
    await page.keyboard.press("x");
    await expect(images.nth(2)).toBeHidden();
    await expect(active).toHaveCount(0);
    expect(await scroll()).toEqual(before);
    await page.mouse.move(0, 0);
    await page.keyboard.press("ArrowRight");
    await expect(images.nth(3)).toBeFocused();
    await expect(images.nth(3)).toHaveClass(/running-grid-image-active/);
    await expect
        .poll(async () => (await scroll())[0])
        .toBeGreaterThan(before[0]);
    await images.nth(6).hover();
    await page.keyboard.press("x");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowDown");
    await expect(active).toHaveCount(0);
});

test("image marks follow coordinates across tabs and swapped axes, and ignore typing", async ({
    page,
    context,
}) => {
    await openViewer(page);
    const target = page.locator(".table_img").first();
    const path = await target.getAttribute("data-img_path");
    const other = await context.newPage();
    await routeViewer(other);
    await other.goto(page.url());
    const sameImage = other.locator(`.table_img[data-img_path="${path}"]`);
    const otherImage = other.locator(".table_img").nth(2);
    await page.getByRole("spinbutton", { name: "Images per row" }).focus();
    await target.hover();
    await page.keyboard.press("x");
    await expect(target).toBeVisible();
    await target.focus();
    await page.keyboard.press("x");
    await expect(sameImage).toBeHidden();
    await otherImage.hover();
    await other.keyboard.press("x");
    await page.evaluate(() => {
        document.getElementById("x_axis1")!.click();
        document.getElementById("y_axis0")!.click();
    });
    await page
        .getByRole("checkbox", { name: "Show only hidden images" })
        .check();
    await expect(page.locator(".table_img:visible")).toHaveCount(2);
    await expect(
        page.locator(`.table_img[data-img_path="${path}"]`),
    ).toBeVisible();
    await other.close();
});

test("modal arrows bring the highlighted grid image into view before closing", async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openViewer(page);
    await page.setViewportSize({ width: 800, height: 600 });
    await page.getByRole("spinbutton", { name: "Images per row" }).fill("2");
    const images = page.locator(".table_img");
    const modal = page.locator("#image_fullview_modal");
    await images.first().click();
    await expect(images.nth(2)).not.toBeInViewport({ ratio: 0.9 });
    for (const [key, index] of [
        ["ArrowRight", 1],
        ["ArrowRight", 2],
        ["ArrowDown", 6],
        ["ArrowDown", 10],
        ["ArrowLeft", 9],
        ["ArrowUp", 5],
    ] as const) {
        await page.keyboard.press(key);
        await expect(modal).toBeVisible();
        await expect(images.nth(index)).toHaveClass(
            /running-grid-image-active/,
        );
        await expect(images.nth(index)).toBeInViewport({ ratio: 0.99 });
    }
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    await expect(images.nth(5)).toBeInViewport({ ratio: 0.99 });
});

test("closing the modal anchors arrow navigation, scrolls the highlight, and Escape clears it", async ({
    page,
}) => {
    await openViewer(page);
    await page.setViewportSize({ width: 800, height: 600 });
    const images = page.locator(".table_img");
    const selected = page.locator(".table_img.running-grid-image-active");
    await images.nth(4).click();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.locator("#image_fullview_modal")).toBeHidden();
    const dimensions = () =>
        images
            .nth(9)
            .evaluate((img: HTMLElement) => [
                img.offsetWidth,
                img.offsetHeight,
            ]);
    const before = await dimensions();
    await page.keyboard.press("ArrowDown");
    await expect(images.nth(9)).toBeFocused();
    await expect(images.nth(9)).toHaveClass(/running-grid-image-active/);
    await expect(images.nth(9)).toBeInViewport();
    expect(await dimensions()).toEqual(before);
    await page.keyboard.press("ArrowLeft");
    await expect(images.nth(8)).toHaveClass(/running-grid-image-active/);
    await page.keyboard.press("x");
    await expect(images.nth(8)).toBeHidden();
    await expect(images.nth(9)).toHaveClass(/running-grid-image-active/);
    await page.keyboard.press("Escape");
    await expect(selected).toHaveCount(0);
    await page.keyboard.press("x");
    await expect(images.nth(9)).toBeVisible();
});

test("single-image footer follows the image with and without published parameters", async ({
    page,
}) => {
    await openViewer(page);
    if (
        !(await page.evaluate(() => typeof getMetadataForImage === "function"))
    ) {
        await page.addScriptTag({
            path: fixturePath("swarmui_gridgen_local.js"),
        });
    }
    const images = page.locator(".table_img");
    const footer = page.locator(
        "#image_fullview_modal .image_fullview_metadata",
    );
    const first = await images.first().evaluate((img: HTMLImageElement) => ({
        file: img.alt,
        axes: rawData.axes.map((axis, i) => {
            const key = img.dataset.img_path!.split("/")[i];
            return `${axis.title}: ${axis.values.find((value) => value.key === key)!.title}`;
        }),
    }));
    const secondFile = await images.nth(1).evaluate((img: HTMLImageElement) => {
        all_metadata[img.dataset.img_path!] = {
            sui_image_params: { prompt: "<b>saved prompt</b>" },
        };
        return img.alt;
    });
    await images.first().click();
    await expect(footer).toBeInViewport();
    await expect(footer).toContainText(first.file);
    for (const label of first.axes) await expect(footer).toContainText(label);
    await page.keyboard.press("ArrowRight");
    await expect(footer).toContainText(secondFile);
    await expect(footer).toContainText("prompt: <b>saved prompt</b>");
    await expect(footer.locator("b")).toHaveCount(0);
    await page.keyboard.press("ArrowLeft");
    await expect(footer).toContainText(first.file);
    await expect(footer).not.toContainText("saved prompt");
});

test("zooms and pans the full image and compares two modal selections", async ({
    page,
}) => {
    await openViewer(page);
    const images = page.locator(".table_img");
    const full = page.locator("#image_fullview_modal");
    const photo = full.locator("#imageview_popup_modal_img");
    const compare = page.locator("#image_compare_modal");
    await images.first().click();
    await expect(photo).toBeVisible();
    const before = (await photo.boundingBox())!;
    const x = before.x + before.width / 2,
        y = before.y + before.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -400);
    await expect
        .poll(async () => (await photo.boundingBox())!.width)
        .toBeGreaterThan(before.width * 1.25);
    const zoomed = (await photo.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(x + 55, y + 35, { steps: 5 });
    await page.mouse.up();
    await expect(full).toBeVisible();
    expect((await photo.boundingBox())!.x).toBeGreaterThan(zoomed.x + 35);
    await page.keyboard.press("c");
    await expect(images.first()).toHaveClass(/running-grid-compare-mark/);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("c");
    await expect(compare).toBeVisible();
    await expect(full).toBeHidden();
    const panes = compare.locator(".image_compare_media");
    await expect(panes).toHaveCount(2);
    for (const i of [0, 1]) {
        expect(
            await panes.nth(i).evaluate((el: HTMLImageElement) => el.src),
        ).toBe(await images.nth(i).evaluate((el: HTMLImageElement) => el.src));
    }
    const right = (await panes.nth(1).boundingBox())!;
    const left = (await panes.first().boundingBox())!;
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width - 1);
    await panes.first().hover();
    await page.mouse.wheel(0, -400);
    await expect
        .poll(async () => (await panes.nth(1).boundingBox())!.width)
        .toBeGreaterThan(right.width * 1.25);
    await compare.getByRole("button", { name: "Horizontal Slide" }).click();
    await expect(
        compare.locator(".image_compare_overlay_divider"),
    ).toBeVisible();
    await compare.getByRole("button", { name: "Toggle Metadata" }).click();
    await expect(
        compare.locator(".image_compare_metadata_table"),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(compare).toBeHidden();
    await expect(full).toBeVisible();
    await expect(images.nth(1)).toHaveClass(/running-grid-image-active/);
    await page.keyboard.press("Escape");
    await expect(full).toBeHidden();
});

test("comparison buttons and WhatTheDuck shortcuts operate the same native controls", async ({
    page,
}) => {
    await openViewer(page);
    const images = page.locator(".table_img");
    for (const index of [0, 1]) {
        await images.nth(index).hover();
        await page.keyboard.press("c");
    }
    const compare = page.locator("#image_compare_modal");
    const modes = [
        "Side by Side",
        "Horizontal Slide",
        "Vertical Slide",
        "Transparency Overlay",
        "Single View",
    ];
    for (const prefix of ["", "Shift+"]) {
        for (const [index, mode] of modes.entries()) {
            await page.keyboard.press(`${prefix}Digit${index + 1}`);
            const button = compare.getByRole("button", {
                name: mode,
                exact: true,
            });
            await expect(button).toBeInViewport();
            await expect(button).toHaveAttribute("aria-pressed", "true");
        }
        const src = () =>
            compare.locator(".image_compare_media").first().getAttribute("src");
        const before = await src();
        if (prefix) await page.keyboard.down("Shift");
        await page.keyboard.down("Digit6");
        await page.keyboard.down("Digit6");
        await page.keyboard.up("Digit6");
        if (prefix) await page.keyboard.up("Shift");
        expect(await src()).not.toBe(before);
        const metadata = compare.getByRole("button", {
            name: "Toggle Metadata",
        });
        const pressed = await metadata.getAttribute("aria-pressed");
        await page.keyboard.press(`${prefix}Digit7`);
        await expect(metadata).toHaveAttribute(
            "aria-pressed",
            pressed === "true" ? "false" : "true",
        );
    }
    await compare.getByRole("button", { name: "Vertical Slide" }).click();
    const divider = compare.locator(".image_compare_overlay_divider");
    const box = (await divider.boundingBox())!;
    const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 50, { steps: 3 });
    await page.mouse.up();
    expect((await divider.boundingBox())!.y).toBeGreaterThan(box.y + 30);
    await page.keyboard.press("4");
    const opacity = compare.getByRole("slider");
    await opacity.focus();
    const value = Number(await opacity.inputValue());
    await page.keyboard.press("ArrowRight");
    expect(Number(await opacity.inputValue())).toBe(value + 1);
    await page.keyboard.press("1");
    await expect(opacity).toBeHidden();
});

test("compares hovered thumbnails and clears cancelled or repeated C marks", async ({
    page,
}) => {
    await openViewer(page);
    const images = page.locator(".table_img");
    const marked = page.locator(".running-grid-compare-mark");
    const compare = page.locator("#image_compare_modal");
    await images.first().hover();
    await page.keyboard.press("c");
    await page.keyboard.press("c");
    await expect(marked).toHaveCount(0);
    await page.keyboard.press("c");
    await page.keyboard.press("Escape");
    await expect(marked).toHaveCount(0);
    await images.nth(1).hover();
    await page.keyboard.down("c");
    await page.keyboard.down("c");
    await page.keyboard.up("c");
    await expect(marked).toHaveCount(1);
    await images.nth(2).hover();
    await page.keyboard.press("c");
    await expect(compare).toBeVisible();
    await expect(marked).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".modal.show")).toHaveCount(0);
});

test("full-image navigation skips hidden cells and X restores the last hidden image", async ({
    page,
}) => {
    await openViewer(page);
    const images = page.locator(".table_img");
    const paths = await images.evaluateAll((items: HTMLElement[]) =>
        items.map((item) => item.dataset.img_path!),
    );
    await images.nth(1).hover();
    await page.keyboard.press("x");
    await images.first().click();
    await page.keyboard.press("ArrowRight");
    await checkImageIdentity(page, paths[2]);
    await page.keyboard.press("x");
    await checkImageIdentity(page, paths[3]);
    await page.keyboard.press("ArrowLeft");
    await checkImageIdentity(page, paths[0]);
    await page.keyboard.press("Escape");
    const toggle = page.getByRole("checkbox", {
        name: "Show only hidden images",
    });
    await toggle.check();
    await images.nth(1).click();
    await page.keyboard.press("x");
    await checkImageIdentity(page, paths[2]);
    await page.keyboard.press("x");
    await expect(page.locator("#image_fullview_modal")).toBeHidden();
    await expect(page.locator(".table_img:visible")).toHaveCount(0);
    await toggle.uncheck();
    await expect(page.locator(".table_img:visible")).toHaveCount(paths.length);
});

test("visible height controls resize each list by dragging or keyboard activation", async ({
    page,
}) => {
    await openViewer(page);
    for (const selector of [
        ".running-similarity-scroll",
        ".running-similarity-axis-values:visible",
    ]) {
        const panel = page.locator(selector).first();
        const handle = panel
            .locator("+ button")
            .filter({ hasText: "Resize height" });
        await expect(handle).toBeVisible();
        // Constrain the fixture's short lists so both have items to reveal.
        await panel.evaluate((element) => {
            element.style.height = "32px";
        });
        await handle.scrollIntoViewIfNeeded();
        const box = (await handle.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 12, { steps: 3 });
        await page.mouse.up();
        await expect(panel).toHaveCSS("height", "44px");
        await handle.focus();
        await page.keyboard.press("Enter");
        expect(
            await panel.evaluate((e) => e.scrollHeight - e.clientHeight),
        ).toBe(0);
    }
});

test("keeps score headers above names and preserves scroll and focus when toggling columns", async ({
    page,
}) => {
    await openViewer(page);
    await page
        .locator(".running-similarity-scroll")
        .evaluate((scroll: HTMLElement) => {
            scroll.style.maxHeight = "100px";
            scroll.scrollTop = 80;
        });
    await page.locator(".running-similarity-scroll").scrollIntoViewIfNeeded();
    const headerPaint = await page
        .locator(".running-similarity-scores th")
        .nth(2)
        .evaluate((header) => {
            const box = header.getBoundingClientRect();
            const top = document.elementFromPoint(
                box.x + 10,
                box.y + box.height / 2,
            );
            return {
                onTop: top === header || header.contains(top),
                background: getComputedStyle(header).backgroundColor,
            };
        });
    if (!headerPaint.onTop || headerPaint.background === "rgba(0, 0, 0, 0)") {
        throw new Error(
            "The Column header does not paint above scrolling model names.",
        );
    }
    const lastColumnName = page
        .locator(".running-similarity-column-name")
        .last();
    for (const checked of [false, true]) {
        await lastColumnName.scrollIntoViewIfNeeded();
        const beforeScroll = await page
            .locator(".running-similarity-scroll")
            .evaluate((scroll) => scroll.scrollTop);
        if (beforeScroll <= 0) {
            throw new Error(
                "Scroll preservation check requires a scrolled column list.",
            );
        }
        await lastColumnName.click();
        await page.waitForFunction(
            (count) =>
                document.querySelectorAll<HTMLImageElement>(".table_img")
                    .length === count,
            checked ? 48 : 36,
        );
        const retained = await page
            .locator(".running-similarity-scroll")
            .evaluate((scroll) => ({
                top: scroll.scrollTop,
                max: scroll.scrollHeight - scroll.clientHeight,
                focused:
                    document.activeElement ===
                    scroll.querySelector("tbody tr:last-child input"),
            }));
        if (
            Math.abs(retained.top - Math.min(beforeScroll, retained.max)) > 1 ||
            !retained.focused
        ) {
            throw new Error(
                `Toggling Show lost scroll or focus: ${JSON.stringify({ beforeScroll, retained })}`,
            );
        }
    }
    await page
        .locator(".running-similarity-scroll")
        .evaluate((scroll: HTMLElement) => {
            scroll.style.maxHeight = "";
            scroll.scrollTop = 0;
        });
});

test("drag and keyboard reordering preserve custom order through size changes and reloads", async ({
    page,
}) => {
    const { order, reference, original } = await openViewer(page);
    await page.locator(".running-similarity-badges").check();
    await order.selectOption("reference");
    const before = await page.evaluate(() =>
        rawData.axes[0].values.map((value) => value.key),
    );
    const grip = page.locator(".running-similarity-grip").first();
    await grip.scrollIntoViewIfNeeded();
    const from = (await grip.boundingBox())!;
    const to = (await page
        .locator(".running-similarity-scores tbody tr")
        .nth(2)
        .boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, to.y + to.height - 3, {
        steps: 8,
    });
    if (
        (await page
            .locator(
                ".running-similarity-drop-after, .running-similarity-drop-before",
            )
            .count()) !== 1
    ) {
        throw new Error("Dragging did not show an insertion line.");
    }
    await page.mouse.up();
    const expected = [before[1], before[2], before[0], before[3]];
    if (
        (await order.inputValue()) !== "custom" ||
        (await reference.inputValue()) !== "" ||
        JSON.stringify(expected) !==
            (await page.evaluate(() =>
                JSON.stringify(
                    rawData.axes[0].values.map((value) => value.key),
                ),
            ))
    ) {
        throw new Error("Dragging did not create the expected custom order.");
    }
    await checkComparisons(page);
    const grips = page.locator(".running-similarity-grip");
    await grips.first().focus();
    const firstKey = await grips.first().getAttribute("value");
    await page.keyboard.press("End");
    if (
        (await grips.last().getAttribute("value")) !== firstKey ||
        !(await grips
            .last()
            .evaluate((grip) => grip === document.activeElement))
    ) {
        throw new Error("Keyboard reordering lost the column or grip focus.");
    }
    const custom = await page.evaluate(() =>
        rawData.axes[0].values.map((value) => value.key),
    );
    const size = page.locator(".running-similarity-size");
    await size.fill("2");
    const verifySize = async () =>
        page.waitForFunction(() => {
            const cells = document.querySelector<HTMLTableRowElement>(
                "#image_table tr:nth-child(2)",
            )!.children;
            const first = cells[1].getBoundingClientRect(),
                second = cells[2].getBoundingClientRect();
            const label = cells[0].getBoundingClientRect();
            const available =
                document.documentElement.clientWidth - label.width;
            return (
                Math.abs(first.width + second.width - available) <= 6 &&
                Math.abs(first.width - second.width) <= 1
            );
        });
    await verifySize();
    await page.reload();
    if (
        (await size.inputValue()) !== "2" ||
        (await order.inputValue()) !== "custom" ||
        JSON.stringify(custom) !==
            (await page.evaluate(() =>
                JSON.stringify(
                    rawData.axes[0].values.map((value) => value.key),
                ),
            ))
    ) {
        throw new Error("Reload lost the custom order or image size.");
    }
    await verifySize();
    await page.setViewportSize({ width: 390, height: 844 });
    await verifySize();
    await page.setViewportSize({ width: 1280, height: 900 });
    await order.selectOption("saved");
    if (
        JSON.stringify(original) !==
        (await page.evaluate(() =>
            JSON.stringify(rawData.axes[0].values.map((value) => value.key)),
        ))
    ) {
        throw new Error(
            "Custom arrangement overwrote the published saved order.",
        );
    }
    await order.selectOption("custom");
    if (
        JSON.stringify(custom) !==
        (await page.evaluate(() =>
            JSON.stringify(rawData.axes[0].values.map((value) => value.key)),
        ))
    ) {
        throw new Error("Switching order discarded the custom arrangement.");
    }
    await page.locator(".running-similarity-size-reset").click();
    if (
        await page
            .locator("#image_table")
            .evaluate((table) => table.classList.contains("running-grid-sized"))
    ) {
        throw new Error("Reset size did not restore core sizing.");
    }
});

test("keeps the panel centered while scrolling and within the mobile viewport", async ({
    page,
}, testInfo) => {
    await openViewer(page);
    await page.evaluate(() => window.scrollTo(600, window.scrollY));
    const horizontal = await page
        .locator(".running-similarity")
        .evaluate((panel) => ({
            left: panel.getBoundingClientRect().left,
            width: panel.getBoundingClientRect().width,
            viewport: window.innerWidth,
            x: window.scrollX,
        }));
    if (
        horizontal.x < 100 ||
        Math.abs(
            horizontal.left - (horizontal.viewport - horizontal.width) / 2,
        ) > 1
    ) {
        throw new Error(
            `Similarity panel did not stay centered while scrolling horizontally: ${JSON.stringify(horizontal)}`,
        );
    }
    await page.evaluate(() => window.scrollTo(0, window.scrollY));
    await page
        .locator(".running-similarity")
        .screenshot({ path: testInfo.outputPath("similarity-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    const panelFits = await page
        .locator(".running-similarity")
        .evaluate(
            (panel) =>
                panel.scrollWidth <= panel.clientWidth + 1 &&
                panel.getBoundingClientRect().width <= window.innerWidth,
        );
    if (!panelFits) {
        throw new Error("Similarity controls overflow on mobile.");
    }
    await page
        .locator(".running-similarity")
        .screenshot({ path: testInfo.outputPath("similarity-mobile.png") });
});

test("restores filters saved by the previous viewer for both axes", async ({
    page,
}) => {
    await openViewer(page);
    const paths = await visiblePaths(page);
    const [model, seed] = await page.evaluate(() => {
        const [model, seed] = rawData.axes.map((axis) => axis.values[0].key);
        localStorage.setItem(
            runningGridSimilarityPage.storageKey,
            JSON.stringify({
                visibility: { [model]: false },
                rowVisibility: { axis1: { [seed]: false } },
            }),
        );
        return [model, seed];
    });
    const remaining = paths.filter((path) => {
        const [modelKey, seedKey] = path.split("/");
        return modelKey !== model && seedKey !== seed;
    });
    await page.reload();
    await expect.poll(() => visiblePaths(page)).toEqual(remaining);
    await expect(
        page.locator(`.running-similarity-visible[value="${model}"]`),
    ).not.toBeChecked();
    await expect(
        page
            .getByRole("region", { name: "Seed" })
            .locator(`input[value="${seed}"]`),
    ).not.toBeChecked();
});

test("ignores deleted preferences and remains usable when storage is blocked", async ({
    page,
}) => {
    const { order, reference, original } = await openViewer(page);
    await page.evaluate(() => {
        localStorage.setItem(
            runningGridSimilarityPage.storageKey,
            JSON.stringify({
                order: "reference",
                reference: "deleted-model",
                details: true,
                badges: true,
                visibility: { "deleted-model": false },
            }),
        );
    });
    await page.reload();
    if (
        (await reference.inputValue()) !== original[0] ||
        (await page.locator(".running-similarity-visible:checked").count()) !==
            4
    ) {
        throw new Error(
            "Stale saved preferences hid new columns or retained a deleted reference.",
        );
    }
    await page.addInitScript(() => {
        Storage.prototype.getItem = () => {
            throw new Error("Storage blocked");
        };
        Storage.prototype.setItem = () => {
            throw new Error("Storage blocked");
        };
    });
    await page.reload();
    await order.selectOption("reference");
    if (
        (await reference.inputValue()) !== original[0] ||
        (await page.locator(".running-similarity-visible").count()) !== 4
    ) {
        throw new Error("Storage failure prevented using the controls.");
    }
});

test("filters secondary row and column headers by axis identity", async ({
    page,
}) => {
    await page.goto("http://running-grid.test/ThreeAxes/index.html");
    const seed = page.getByRole("region", { name: "Seed", exact: true });
    const steps = page.getByRole("region", { name: "Steps", exact: true });
    await expect(seed).toBeHidden();
    await page.evaluate(() => document.getElementById("x2_axis1")!.click());
    await expect(seed).toContainText("Column groups · Seed");
    const paths = await visiblePaths(page);
    expect(paths).toHaveLength(8);
    const seedCheck = seed.getByRole("checkbox").first();
    const stepsCheck = steps.getByRole("checkbox").first();
    const hiddenSeed = await seedCheck.inputValue();
    const hiddenSteps = await stepsCheck.inputValue();
    await seedCheck.uncheck();
    await stepsCheck.uncheck();
    const remaining = paths.filter((path) => {
        const [, seedKey, stepsKey] = path.split("/");
        return seedKey !== hiddenSeed && stepsKey !== hiddenSteps;
    });
    await expect.poll(() => visiblePaths(page)).toEqual(remaining);
    await page.evaluate(() => {
        document.getElementById("x2_none")!.click();
        document.getElementById("y2_axis1")!.click();
    });
    await expect(seed).toContainText("Row groups · Seed");
    await expect.poll(() => visiblePaths(page)).toEqual(remaining);
    await seed.getByRole("button", { name: "Show all Seed values" }).click();
    await expect
        .poll(() => visiblePaths(page))
        .toEqual(paths.filter((path) => path.split("/")[2] !== hiddenSteps));
});

test("hiding the active tab uses the next visible value in a three-axis grid", async ({
    page,
}) => {
    await page.goto("http://running-grid.test/ThreeAxes/index.html");
    await page.locator(".running-similarity-order").selectOption("saved");
    const keys = await page.evaluate(() => {
        document.getElementById("x_axis1")!.click();
        document.getElementById("y_axis2")!.click();
        return rawData.axes[0].values.map((value) => value.key);
    });
    const visibleColumns = () =>
        page
            .locator(".table_img")
            .evaluateAll((images: HTMLImageElement[]) => [
                ...new Set(
                    images.map(
                        (image) => image.dataset.img_path!.split("/")[0],
                    ),
                ),
            ]);
    await expect(page.locator(".table_img")).toHaveCount(4);
    await expect.poll(visibleColumns).toEqual([keys[0]]);
    await page
        .locator(`.running-similarity-visible[value="${keys[0]}"]`)
        .uncheck();
    await expect.poll(visibleColumns).toEqual([keys[1]]);
    await expect(page.locator(".table_img")).toHaveCount(4);
});
