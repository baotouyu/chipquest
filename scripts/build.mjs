import { existsSync, readFileSync } from "node:fs";
import { resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const build = resolve(root, "skills/chip-hardware-workbench/scripts/build-workbench.mjs");
const data = resolve(root, "doc/方案初稿/RK3568-workbench.json");
const config = resolve(root, "chipquest.local.json");
const mode = process.argv[2] ?? "--portable";
if (!["--portable","--local","--board"].includes(mode)) throw Error("Unknown build mode");
const portable = mode === "--portable";
const options = !portable && existsSync(config) ? JSON.parse(readFileSync(config, "utf8").replace(/^\uFEFF/, "")) : {};
const index = resolve(root,"index.html");
let output = portable ? index : resolve(root, "ChipQuest.local.html");
if (mode === "--board") {
  if (!options.boardPage) throw Error("请在 chipquest.local.json 填写 boardPage，指向原板卡生成的 HTML。");
  output = resolve(root,options.boardPage);
  if (extname(output).toLowerCase() !== ".html" || output.toLowerCase() === index.toLowerCase()) {
    throw Error("boardPage 必须指向单独的 HTML 文件。");
  }
}
const args = portable ? ["--portable"] : options.library ? ["--library", resolve(root,options.library)] : [];
execFileSync(process.execPath, [build, data, output, ...args], { cwd:root, stdio:"inherit" });
