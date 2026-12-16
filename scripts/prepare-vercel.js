import {cp, copyFile, mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicRoot = path.join(projectRoot, "public");

await mkdir(publicRoot, {recursive: true});
await copyFile(path.join(projectRoot, "index.html"), path.join(publicRoot, "index.html"));
await cp(path.join(projectRoot, "images"), path.join(publicRoot, "images"), {
    recursive: true,
    force: true
});
