const fs = require("node:fs"),
  assert = require("node:assert/strict");
process.chdir(__dirname);
// A flat upload can omit the nested media directory. Restore only missing files.
const pack = "catalog-media.pack";
if (fs.existsSync(pack)) {
  fs.mkdirSync("media", { recursive: true });
  const data = fs.readFileSync(pack);
  let pos = 0,
    restored = 0;
  while (pos < data.length) {
    const length = data.readUInt32BE(pos);
    const end = data.indexOf(0, pos + 4);
    assert(
      end > pos + 4 && end + 1 + length <= data.length,
      "Invalid media pack",
    );
    const name = data.toString("utf8", pos + 4, end);
    assert(/^[a-z0-9_-]+\.webp$/i.test(name));
    pos = end + 1;
    const file = "media/" + name;
    if (!fs.existsSync(file) || !fs.statSync(file).size) {
      fs.writeFileSync(file, data.subarray(pos, pos + length));
      restored++;
    }
    pos += length;
  }
  console.log("Restored " + restored + " missing images");
}
for (const f of [
  "access.cjs",
  "financials.cjs",
  "email-codes.cjs",
  "staff-config.cjs",
  "backup.cjs",
  "identity.cjs",
  "phone-login.cjs",
  "login.js",
  "geography.js",
  "reviews.cjs",
  "notifications.cjs",
  "operations.js",
  "server.cjs",
  "store.js",
  "experience.js",
  "commerce.cjs",
  "slides.js",
  "admin.js",
  "src/index.js",
  "mis.cjs",
])
  new Function(fs.readFileSync(f, "utf8"));
require("./src");
const catalog = JSON.parse(
  fs.readFileSync("seed.json", "utf8").replace(/^\uFEFF/, ""),
);
assert(catalog.every(p=>Number.isSafeInteger(p.price)&&p.price>0));
assert.equal(new Set(Object.values(require("./northeast.json")).flat()).size,8);
assert.equal(new Set(catalog.map((x) => x.sku)).size, 246);
for (const f of [
  ...catalog.map((x) => x.image.slice(1)),
  "media/hind-tractor-sunrise.webp",
  "media/duramax-power-tiller-field.webp",
  "media/brush-cutter-carburetor-detail.webp",
  "media/aquaflow-irrigation-pump.webp",
  "login.html",
  "src/styles/ui.css",
  "regions.json",
  "hind-machines-logo.png",
  "index.html",
  "base.css",
  "style.css",
  "admin.html",
  "earth.json",
  "delivery-route.png",
  "migration.sql",
])
  assert(fs.statSync(f).size > 0, f);
console.log("Store, admin and assets checked");
