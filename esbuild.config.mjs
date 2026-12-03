import esbuild from "esbuild";

// Obsidian supplies these modules at runtime, on desktop and on mobile.
const external = ["obsidian", "electron", "@codemirror/state", "@codemirror/view", "@codemirror/language"];

const options = {
  entryPoints: ["src/main.ts"],
  bundle: true,
  external,
  format: "cjs",
  target: "es2021",
  platform: "browser",
  outfile: "main.js",
  logLevel: "info",
  sourcemap: process.argv[2] === "watch" ? "inline" : false,
  treeShaking: true,
};

if (process.argv[2] === "watch") {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
