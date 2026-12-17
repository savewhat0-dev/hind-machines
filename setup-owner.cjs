const crypto = require("node:crypto");
if (!process.stdout.isTTY || process.env.RENDER)
  throw Error("Run privately in an interactive local terminal.");
const password = crypto.randomBytes(24).toString("base64url"),
  salt = crypto.randomBytes(24).toString("hex");
const hash = salt + ":" + crypto.scryptSync(password, salt, 64).toString("hex");
console.log(
  "Save this password in your password manager. Do not paste it in chat or source control.\n",
  password,
);
console.log("Set ADMIN_PASSWORD_HASH in the service environment:\n" + hash);

const slug = crypto.randomBytes(24).toString("hex");
console.log(
  "OWNER_ACCESS_KEY_HASH=" +
    crypto.createHash("sha256").update(crypto.randomBytes(32)).digest("hex"),
);
console.log("STAFF_PORTAL_SLUG=" + slug);
console.log(
  "Also set ADMIN_EMAIL to the owner's Google account and keep GOOGLE_CLIENT_ID set.",
);
console.log(
  "Private login: https://hind-machines.onrender.com/workspace-" +
    slug +
    "/login",
);
