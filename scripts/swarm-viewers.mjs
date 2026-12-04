// The generation page initializes other SwarmUI tools at script scope. Package
// just its viewer declarations and markup for offline grid pages.
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import cssom from "rrweb-cssom";
import ts from "typescript";

const host = new URL("../../../", import.meta.url);
const read = (file) => readFile(new URL(file, host), "utf8");

async function declarations(file, names) {
    const source = ts.createSourceFile(
        file,
        await read(file),
        ts.ScriptTarget.Latest,
        false,
        ts.ScriptKind.JS,
    );
    return names
        .map((name) => {
            const node = source.statements.find(
                (node) => node.name?.text === name,
            );
            if (!node)
                throw new Error(
                    `Missing SwarmUI viewer dependency ${name} in ${file}`,
                );
            return node.getText(source);
        })
        .join("\n");
}

function viewerStyles(rules) {
    return [...rules]
        .map((rule) => {
            if (rule.media && rule.cssRules) {
                const nested = viewerStyles(rule.cssRules);
                return nested
                    ? `@media ${rule.media.mediaText} { ${nested} }`
                    : "";
            }
            return /[.#]image(?:view_|_compare_|_fullview_)/.test(
                rule.selectorText ?? "",
            )
                ? rule.cssText
                : "";
        })
        .filter(Boolean)
        .join("\n");
}

export async function swarmViewerPrelude() {
    const [classes, utilities, range, template, css, license] =
        await Promise.all([
            declarations("wwwroot/js/genpage/gentab/currentimagehandler.js", [
                "ImageFullViewHelper",
                "ImageCompareHelper",
            ]),
            declarations("wwwroot/js/util.js", [
                "getRequiredElementById",
                "findParentOfClass",
                "createDiv",
                "escapeHtml",
                "escapeHtmlNoBr",
                "escapeHtmlForUrl",
                "isVideoExt",
                "isAudioExt",
            ]),
            declarations("wwwroot/js/site.js", ["updateRangeStyle"]),
            read("Pages/_Generate/GenerateTab.cshtml"),
            read("wwwroot/css/genpage.css"),
            read("../LICENSE.txt"),
        ]);
    const page = JSDOM.fragment(template);
    const html = ["image_fullview_modal", "image_compare_modal"]
        .map((id) => page.querySelector(`#${id}`).outerHTML)
        .join("\n");
    const style = viewerStyles(cssom.parse(css).cssRules);
    return `/*! SwarmUI viewer code and styles
${license.trim()}
*/
(() => { ${utilities}\n${range}\n${classes}
window.runningGridViewerHost = { ImageFullViewHelper, ImageCompareHelper, html: ${JSON.stringify(html)}, css: ${JSON.stringify(style)} };
})();`;
}
