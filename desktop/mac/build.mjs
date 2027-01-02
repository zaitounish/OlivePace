import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { build, transform } from "esbuild";
import { Leaf, Pause } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { checkCopies, dist, mac, overlay, root } from "./resolve.ts";
import { packScenes } from "./scenes/pack.mjs";

const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const ui = join(dist, "ui");
const icons = join(dist, "icons");
await Promise.all([ui, icons].map((path) => mkdir(path, { recursive: true })));

// Only forward the same two public values used by the Next client. A build
// without them asks for a project on first run. Never inline process.env.
const local = await readFile(join(root, ".env.local"), "utf8").then(parseEnv, (error) => {
  if (error.code !== "ENOENT") throw error;
  return {};
});
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? local.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ?? local.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
if ((url || publishable) && (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)
    || !/^sb_publishable_[A-Za-z0-9_-]{16,200}$/.test(publishable))) {
  throw new Error("Use a hosted project URL and public publishable key, or omit both.");
}

// Sample data instead of an account: in debug builds, and when a release build is measured.
const sample = process.env.TAURI_ENV_DEBUG === "true" || process.env.OLIVEPACE_SAMPLE === "1";
const define = {
  OLIVEPACE_SAMPLE: String(sample),
  "process.env.NODE_ENV": '"production"',
  "process.env.NEXT_PUBLIC_OLIVEPACE_VERSION": JSON.stringify(version),
  // Set by server.ts, so that a person can choose their own server instead.
  "process.env.NEXT_PUBLIC_SUPABASE_URL": "olivepaceServer.url",
  "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "olivepaceServer.key",
  OLIVEPACE_SERVER: JSON.stringify({ url, key: publishable }),
};
const compiled = await build({
  absWorkingDir: mac,
  tsconfig: "tsconfig.json",
  entryPoints: ["main.tsx", "tauri.ts", "companion-main.tsx", "tauri-companion.ts"],
  outdir: ui,
  bundle: true,
  minify: true,
  target: "es2022",
  loader: { ".css": "empty" },
  plugins: [overlay],
  define,
  write: false,
  metafile: true,
});
checkCopies(compiled.metafile.inputs, mac);
for (const file of compiled.outputFiles) {
  if (!sample && /mac_fixture|olivepace:sample/.test(file.text)) throw new Error("Sample data in the shipped client");
  if (/olivepace:preview:v1|Write the project introduction|sb_secret_[a-zA-Z0-9_-]+/.test(file.text))
    throw new Error("Private or preview fixture in packaged client");
  await writeFile(file.path, file.contents);
}

async function run(entry, name) {
  const { outputFiles } = await build({
    absWorkingDir: mac, tsconfig: "tsconfig.json", entryPoints: [entry], plugins: [overlay],
    bundle: true, write: false, format: "esm", platform: "node",
  });
  const path = join(dist, name);
  await writeFile(path, outputFiles[0].contents);
  return import(`${pathToFileURL(path).href}?t=${Date.now()}`);
}

const { appearanceBoot } = await run(join(root, "src/lib/appearance.ts"), "appearance.mjs");
await writeFile(join(ui, "boot.js"), appearanceBoot);
for (const locale of ["en", "ar"]) {
  const { fixture } = await run("design/fixture.ts", "fixture.mjs");
  await writeFile(join(dist, `fixture-${locale}.json`), JSON.stringify(fixture(locale === "ar" ? "ar-EG" : "en")));
}

// WebKit only knows some properties by their -webkit- names, user-select among them. This
// adds those names for the oldest web view the app runs in, the one of macOS 14.
for (const file of [join(root, "src/app/palettes.css"), ...["base.css", "smart.css", "app.css", "panels.css", "scenes.css"].map((name) => join(mac, "styles", name))]) {
  const source = (await readFile(file, "utf8")).replaceAll("url(/grove-", "url(grove-");
  const { code } = await transform(basename(file) === "app.css" ? '@import url("panels.css");\n' + source : source, { loader: "css", target: "safari17" });
  if (/(?<!-webkit-)user-select/.test(code.replace(/-webkit-user-select:[^;]*;\s*user-select/g, ""))) throw new Error("Text would be selectable");
  await writeFile(join(ui, basename(file)), code);
}
await packScenes(ui);
for (const file of ["olivepace.svg", "google.png", "icon-192.png", "grove-morning.webp", "grove-evening.webp",
  "third-party-notices.txt"]) await copyFile(join(root, "public", file), join(ui, file));
const page = (body, ...scripts) => `<!doctype html>
<html lang="en" dir="ltr" data-palette="classic" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OlivePace</title>
<script src="boot.js"></script>
<link rel="stylesheet" href="palettes.css">
<link rel="stylesheet" href="base.css">
<link rel="stylesheet" href="smart.css">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="scenes.css">
</head>
${body}<div id="root"></div>
${scripts.map((name) => `<script src="${name}.js"></script>`).join("\n")}
</body></html>`;
await writeFile(join(ui, "index.html"), page("<body>", "tauri", "main"));
for (const view of ["panel", "floating"])
  await writeFile(join(ui, `${view}.html`), page(`<body class="pane" data-view="${view}">`, "tauri-companion", "companion-main"));

// The web icon is a full square. A Mac icon is the same picture on the system's rounded
// tile, 824 of 1024 wide with a soft shadow, in every size the .icns needs.
const flat = (await readFile(join(root, "public/olivepace.svg"), "utf8")).replace(/<\/?svg[^>]*>/g, "");
const tile = (size) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <defs><filter id="s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity=".28"/></filter></defs>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="#f5f8f7" filter="url(#s)"/>
  <g transform="translate(163 176) scale(15.3)">${flat}</g></svg>`)).png();
const set = join(icons, "icon.iconset");
await mkdir(set, { recursive: true });
for (const size of [16, 32, 128, 256, 512]) for (const scale of [1, 2])
  await tile(size * scale).toFile(join(set, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`));
if (process.platform === "darwin" || !process.argv.includes("--ui-only")) execFileSync("iconutil", ["-c", "icns", "-o", join(icons, "icon.icns"), set]);
await tile(512).toFile(join(icons, "icon.png"));
// The menu bar draws a picture 22 points high. The leaf is 15 of them, as in the panel.
const mark = async (Icon, size) => sharp(Buffer.from(renderToStaticMarkup(createElement(Icon, { size, color: "#000" }))), { density: 72 }).png().toBuffer();
const [leaf, pause] = await Promise.all([mark(Leaf, 32), mark(Pause, 26)]);
for (const [name, width, marks] of [["menu", 36, [{ input: leaf, left: 2, top: 6 }]],
  ["menu-paused", 62, [{ input: leaf, left: 2, top: 6 }, { input: pause, left: 36, top: 9 }]]])
  await sharp({ create: { width, height: 44, channels: 4, background: "#0000" } }).composite(marks).png().toFile(join(icons, `${name}.png`));
process.stdout.write(`PASS  Packaged local assets, one version of each copied module, ${sample ? "WITH SAMPLE DATA, not to be shipped" : "no development fixtures"}\n`);
