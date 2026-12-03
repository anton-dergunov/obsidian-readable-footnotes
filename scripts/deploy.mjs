// Copy the built plugin into the vault. The vault path defaults to ~/obsidian;
// set OBSIDIAN_VAULT to deploy elsewhere.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const vault = process.env.OBSIDIAN_VAULT ?? join(homedir(), "obsidian");
if (!existsSync(join(vault, ".obsidian"))) {
  console.error(`No Obsidian vault at ${vault}`);
  process.exit(1);
}
const dest = join(vault, ".obsidian", "plugins", "readable-footnotes");
mkdirSync(dest, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) copyFileSync(f, join(dest, f));
console.log(`Deployed to ${dest}`);
