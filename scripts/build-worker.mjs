import { readFile, readdir } from "node:fs/promises";
import { build } from "esbuild";

const buildId = (await readFile(".next/BUILD_ID", "utf8")).trim();
const urls = [
  "/offline",
  "/manifest.webmanifest",
  "/olivepace.svg",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable.png",
  ...(await readdir("public")).filter(name => /\.(?:webp|woff2)$/.test(name)).map(name => "/" + name),
];
const files = await readdir(".next/static", { recursive: true });
const assets = files
  .filter((name) => /\.(?:js|css|woff2)$/.test(name))
  .map((name) => ({ url: "/_next/static/" + name.replaceAll("\\", "/"), revision: null }));
if (!assets.length) throw new Error("Missing Next.js static chunks");

await build({
  entryPoints: ["src/sw.ts"],
  outfile: "public/sw.js",
  bundle: true,
  minify: true,
  target: "es2022",
  legalComments: "inline",
  define: {
    PUBLIC_ASSETS: JSON.stringify([...urls.map((url) => ({ url, revision: buildId })), ...assets]),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
});
