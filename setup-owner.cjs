const crypto = require("node:crypto");
if (!process.stdout.isTTY || process.env.RENDER)
  throw Error("Run privately in an interactive local terminal.");
const password = crypto.randomBytes(24).toString("base64url"),
  salt = crypto.randomBytes(24).toString("hex");
const hash = salt + ":" + crypto.scryptSync(password, salt, 64).toString("hex");
const key = Array.from(
  crypto.randomBytes(32),
  (v) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[v % 32],
).join("");
console.log(
  "Save this password in your password manager. Do not paste it in chat or source control.\n",
  password,
);
console.log(
  "Configure your authenticator with this private time-based key, SHA1, six digits, 30 seconds.\nSet these private environment variables on the service.\nADMIN_TOTP_SECRET=" +
    key +
    "\nADMIN_PASSWORD_HASH=" +
    hash,
);
