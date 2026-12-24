// Builds plugin/dist. The output is committed, so it must be the same on every machine.
import { build } from "esbuild";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build as buildUi } from "vite";

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const cliOnly = process.argv.includes("--cli-only");
const out = option("--out") ?? "plugin/dist";
const withUi = !cliOnly && existsSync("vite.config.ts");

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
if (out === "plugin/dist") rmSync(out, { recursive: true, force: true });

const cli = await build({
  entryPoints: ["src/cli/main.ts"],
  outfile: `${out}/courtside.mjs`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  loader: { ".md": "text" },
  define: { COURTSIDE_VERSION: JSON.stringify(version) },
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);" },
  legalComments: "none",
  charset: "utf8",
  metafile: true,
  logLevel: "warning",
});

if (withUi) await buildUi({ logLevel: "warn" });

// Licences of everything that ends up inside the bundle.
const bundled = new Set(Object.keys(cli.metafile.inputs).map((f) => /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1]).filter(Boolean));
if (withUi) for (const name of ["react", "react-dom", "scheduler", "@fontsource/barlow", "@fontsource/barlow-condensed"]) bundled.add(name);
const notices = [...bundled].sort().map((name) => {
  const dir = `node_modules/${name}`;
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  return `## ${name} ${pkg.version} (${pkg.license})\n\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : ""}\n`;
});
writeFileSync(`${out}/THIRD_PARTY_NOTICES.md`, `# Third-party notices\n\n${notices.join("\n")}`);
