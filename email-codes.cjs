const crypto = require("node:crypto");
const {
  GMAIL_CLIENT_ID,
  GMAIL_CLIENT_SECRET,
  GMAIL_REFRESH_TOKEN,
  GMAIL_SENDER,
} = process.env;
const configured = !!(
  GMAIL_CLIENT_ID &&
  GMAIL_CLIENT_SECRET &&
  GMAIL_REFRESH_TOKEN &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(GMAIL_SENDER || "")
);

function makeEmailCodes({ get, set, check }) {
  let access,
    expires = 0;
  async function send(email, code, staff) {
    if (!access || Date.now() >= expires) {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: GMAIL_CLIENT_ID,
          client_secret: GMAIL_CLIENT_SECRET,
          refresh_token: GMAIL_REFRESH_TOKEN,
        }),
      });
      check(response.ok, "Email delivery unavailable. Try again later.");
      const token = await response.json();
      check(
        typeof token.access_token === "string",
        "Email delivery unavailable. Try again later.",
      );
      access = token.access_token;
      expires =
        Date.now() +
        Math.max(0, Math.min(3600, Number(token.expires_in) || 0) - 60) * 1000;
    }
    const purpose = staff ? "staff sign-in" : "customer sign-in";
    const message = [
      "From: " + GMAIL_SENDER,
      "To: " + email,
      "Subject: Hind Machines " + purpose + " code",
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      "Your Hind Machines " + purpose + " code is " + code + ".",
      "It expires in 3 minutes. If you did not request it, ignore this email.",
    ].join("\r\n");
    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + access,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: Buffer.from(message).toString("base64url"),
        }),
      },
    );
    if (response.status === 401) {
      access = null;
      expires = 0;
    }
    check(response.ok, "Email delivery unavailable. Try again later.");
  }

  return async (action, { To, Code }, scope) => {
    check(
      configured &&
        ["staff", "customer"].includes(scope) &&
        typeof To === "string" &&
        To.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(To),
      "Email verification unavailable.",
    );
    const key =
      "mail-code:" +
      crypto
        .createHash("sha256")
        .update(scope + "\0" + To)
        .digest("hex");
    const digest = (salt, value) =>
      crypto
        .createHmac("sha256", GMAIL_REFRESH_TOKEN)
        .update(key + "\0" + salt + "\0" + value)
        .digest("hex");
    if (action === "Verifications") {
      const code = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString("hex");
      set(key, null);
      await send(To, code, scope === "staff");
      set(key, { salt, mac: digest(salt, code), until: Date.now() + 180000 });
      return { status: "pending" };
    }
    const entry = get(key);
    if (
      action !== "VerificationCheck" ||
      !entry ||
      entry.until <= Date.now() ||
      !/^\d{6}$/.test(Code || "") ||
      !crypto.timingSafeEqual(
        Buffer.from(entry.mac, "hex"),
        Buffer.from(digest(entry.salt, Code), "hex"),
      )
    )
      return { status: "rejected" };
    set(key, null);
    return { status: "approved" };
  };
}
module.exports = { configured, makeEmailCodes };
