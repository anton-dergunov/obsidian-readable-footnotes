// Run by `npm version <patch|minor|major>`: copy the new package.json version into
// manifest.json and record it in versions.json (version -> minimum Obsidian version),
// the files Obsidian, BRAT and the community plugin list read.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const version = process.env.npm_package_version;
if (!version) {
  console.error("Run this through `npm version`.");
  process.exit(1);
}
const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
manifest.version = version;
writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");

const versions = existsSync("versions.json") ? JSON.parse(readFileSync("versions.json", "utf8")) : {};
versions[version] = manifest.minAppVersion;
writeFileSync("versions.json", JSON.stringify(versions, null, 2) + "\n");
