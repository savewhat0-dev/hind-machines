const crypto = require("node:crypto");
const { MSG91_AUTH_KEY: secret, MSG91_TEMPLATE_ID: template } = process.env;
exports.ready = Boolean(secret && template);
exports.handle = async ({ b, path, user, sql, get, set, check, login }) => {
  check(exports.ready, "Use email or Google sign-in.");
  const phone = String(b.phone || "")
    .replace(/[ ()-]/g, "")
    .replace(/^\+91/, "");
  check(/^[6-9]\d{9}$/.test(phone), "Enter a valid Indian mobile number.");
  const key =
    "sms:" + crypto.createHmac("sha256", secret).update(phone).digest("hex");
  const linked = sql("SELECT id FROM users WHERE phone=?").get(phone);
  const entry = get(key),
    now = Date.now(),
    actor = user?.id || null;
  const digest = (nonce, code) =>
    crypto
      .createHmac("sha256", secret)
      .update([key, actor, nonce, code].join(":"))
      .digest("hex");
  if (path === "/send") {
    const bucket = "sms-count:" + Math.floor(now / 60000),
      count = get(bucket) || 0;
    check(
      count < 20 && (!entry || now - entry.sent >= 30000),
      "Wait before resending.",
    );
    set(bucket, count + 1);
    const nonce = crypto.randomBytes(16).toString("hex");
    const challenge = { nonce, actor, sent: now, tries: 0 };
    set(key, challenge);
    if (actor) check(!user.phone && !linked, "This number cannot be linked.");

    const code = String(crypto.randomInt(100000, 1000000));
    const query = new URLSearchParams({
      mobile: "91" + phone,
      template_id: template,
      otp: code,
      otp_length: "6",
      otp_expiry: "3",
    });
    let accepted = false;
    try {
      const r = await fetch("https://control.msg91.com/api/v5/otp?" + query, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: { authkey: secret, "Content-Type": "application/json" },
        body: "{}",
      });
      accepted = r.ok && (await r.json()).type === "success";
    } catch {}
    check(
      accepted && get(key)?.nonce === nonce,
      "SMS delivery failed. Try again later.",
    );
    set(key, {
      ...challenge,
      target: actor || linked?.id || null,
      mac: digest(nonce, code),
    });
    return { ok: true };
  }
  check(
    entry?.actor === actor && now - entry.sent < 180000 && entry.tries < 5,
    "Code expired or attempts exceeded. Request another code.",
  );
  set(key, { ...entry, tries: entry.tries + 1 });
  check(
    entry.mac &&
      /^\d{6}$/.test(b.code) &&
      crypto.timingSafeEqual(
        Buffer.from(entry.mac, "hex"),
        Buffer.from(digest(entry.nonce, b.code), "hex"),
      ),
    "Incorrect or expired code.",
  );
  set(key, { sent: entry.sent });
  if (actor) {
    check(
      !linked && !user.phone && actor === entry.target,
      "This number cannot be linked.",
    );
    check(
      sql("UPDATE users SET phone=? WHERE id=? AND phone IS NULL").run(
        phone,
        actor,
      ).changes === 1,
      "Check your profile.",
    );
  } else if(entry.target===null){
   check(!linked,"Sign in again.");
   entry.target=sql("INSERT INTO users(phone,name) VALUES(?,?)").run(phone,"").lastInsertRowid;
  }else check(linked?.id === entry.target, "Sign in again.");
  login(entry.target);
};
