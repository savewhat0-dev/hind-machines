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

console.log("Admin URL: https://hind-machines.onrender.com/admin");
