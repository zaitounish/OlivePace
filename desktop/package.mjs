// Copies the built Windows installer to the name that the update feed and the signing script use.
import { constants } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const { version } = JSON.parse(await readFile(join(root, "src-tauri/tauri.conf.json"), "utf8"));
const built = join(root, "src-tauri/target/release/bundle/nsis", `OlivePace_${version}_x64-setup.exe`);
const folder = join(root, "artifacts/desktop");
const name = `OlivePace-${version}-win-x64.exe`;
await mkdir(folder, { recursive: true });
// A version that exists may be published already. Never replace it with another build.
await copyFile(built, join(folder, name), constants.COPYFILE_EXCL).catch((error) => {
  throw error.code === "EEXIST" ? new Error(`${name} already exists. Increase the version first.`) : error;
});
process.stdout.write(`PASS  artifacts/desktop/${name}\n`);
