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

const portalSlug = crypto.randomBytes(24).toString("hex");
const accessKey = crypto.randomBytes(24).toString("base64url");
console.log(
  "Save the owner access key privately with the URL. Configure these environment values.",
);
console.log("Owner access key: " + accessKey);
console.log(
  "OWNER_ACCESS_KEY_HASH=" +
    crypto.createHash("sha256").update(accessKey).digest("hex"),
);
console.log("STAFF_PORTAL_SLUG=" + portalSlug);

console.log("Private admin login after saving the new settings on Render:\nhttps://hind-machines.onrender.com/workspace-" + portalSlug + "/login");
