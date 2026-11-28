/**
 * Post-build script: copies static assets into dist/
 * Run after `vite build` to assemble the final extension.
 */
import { cpSync, mkdirSync, existsSync, writeFileSync, readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dist = resolve(__dirname, "dist");

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

// Copy side panel HTML & CSS
ensureDir(resolve(dist, "sidepanel"));
cpSync(
  resolve(__dirname, "src/sidepanel/sidepanel.html"),
  resolve(dist, "sidepanel/sidepanel.html")
);
cpSync(
  resolve(__dirname, "src/sidepanel/sidepanel.css"),
  resolve(dist, "sidepanel/sidepanel.css")
);

// Update the HTML to point to the bundled JS
let html = readFileSync(resolve(dist, "sidepanel/sidepanel.html"), "utf-8");
html = html.replace('src="sidepanel.js"', 'src="../sidepanel.js"');
writeFileSync(resolve(dist, "sidepanel/sidepanel.html"), html);

// Copy content script
ensureDir(resolve(dist, "content"));
cpSync(
  resolve(__dirname, "src/content/content.js"),
  resolve(dist, "content/content.js")
);

// Copy icons
ensureDir(resolve(dist, "icons"));
for (const size of ["icon16.png", "icon32.png", "icon48.png", "icon128.png"]) {
  cpSync(resolve(__dirname, "icons", size), resolve(dist, "icons", size));
}

// Generate dist/manifest.json from root manifest.json with bundled paths
const manifest = JSON.parse(readFileSync(resolve(__dirname, "manifest.json"), "utf-8"));
manifest.background = { service_worker: "background.js", type: "module" };
manifest.side_panel = { default_path: "sidepanel/sidepanel.html" };
if (Array.isArray(manifest.content_scripts)) {
  manifest.content_scripts = manifest.content_scripts.map((cs) => ({
    ...cs,
    js: cs.js.map((p) => p.replace(/^src\//, "")),
  }));
}
const requiredHosts = [
  "https://firebasevertexai.googleapis.com/*",
  "https://firebaseinstallations.googleapis.com/*",
  "https://firebaseappcheck.googleapis.com/*",
];
manifest.host_permissions = Array.from(
  new Set([...(manifest.host_permissions || []), ...requiredHosts])
);
writeFileSync(resolve(dist, "manifest.json"), JSON.stringify(manifest, null, 2));

console.log("✓ Static assets copied to dist/");
