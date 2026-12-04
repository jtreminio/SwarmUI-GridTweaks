import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

import { swarmViewerPrelude } from "./swarm-viewers.mjs";

const projectRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
);

const options = {
    absWorkingDir: projectRoot,
    outdir: "Assets",
    bundle: true,
    format: "iife",
    target: "es2022",
    minify: false,
    sourcemap: true,
    charset: "utf8",
    legalComments: "none",
};
await Promise.all([
    build({ ...options, entryPoints: ["frontend/running-grid.ts"] }),
    build({
        ...options,
        entryPoints: ["frontend/similarity-page.ts"],
        banner: { js: await swarmViewerPrelude() },
    }),
]);
