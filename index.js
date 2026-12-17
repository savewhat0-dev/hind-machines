const fs = require("node:fs");
const bundles = {
  "store.js": ["src/auth/CustomerSignIn.js", "store.js"],
  "slides.js": [
    "src/core.js",
    "src/motion/hooks.js",
    "src/motion/controls.js",
    "src/storefront/HeroCarousel.js",
    "slides.js",
  ],
  "admin.js": ["src/admin/AdminSidebar.js", "admin.js"],
  "globe.js": ["src/admin/LiveGlobe.js"],
  "glass.css": ["src/styles/ui.css"],
};
const assets = new Map();
for (const [name, paths] of Object.entries(bundles)) {
  const code = paths.map((path) => fs.readFileSync(path, "utf8")).join("\n");
  if (name.endsWith(".js")) new Function(code);
  assets.set(name, Buffer.from(code));
}
module.exports = assets;
