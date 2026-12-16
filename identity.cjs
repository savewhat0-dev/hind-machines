module.exports = async ({
  b,
  path,
  user,
  sql,
  get,
  set,
  check,
  login,
  tw,
  sms,
  emailOTP,
}) => {
  const email = String(b.email || "")
      .trim()
      .toLowerCase(),
    byMail = b.channel === "email",
    phone = String(b.phone || "");
  check(byMail ? emailOTP : sms, "Verification unavailable.");
  check(
    email.length <= 120 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      (byMail || /^[6-9]\d{9}$/.test(phone)),
    "Check your contact details.",
  );
  const To = byMail ? email : "+91" + phone,
    service = byMail
      ? process.env.EMAIL_VERIFY_SID
      : process.env.TWILIO_VERIFY_SID;
  const key =
      "verify:" +
      require("crypto").createHash("sha256").update(To).digest("hex"),
    entry = get(key),
    now = Date.now();
  if (path === "/send") {
    const bucket = "messages:" + Math.floor(now / 60000),
      n = get(bucket) || 0;
    check(
      n < 20 && (!entry || now - entry.sent >= 30000),
      "Wait before resending.",
    );
    set(bucket, n + 1);
    set(key, { email, sent: now, tries: 0 });
    const r = await tw(
      "Verifications",
      { To, Channel: byMail ? "email" : "sms" },
      service,
    );
    check(r.status === "pending", "Code could not be sent.");
    return { ok: true };
  }
  check(
    entry?.email === email && now - entry.sent < 120000 && entry.tries < 5,
    "Code expired or attempts exceeded. Request another code.",
  );
  entry.tries++;
  set(key, entry);
  check(
    /^\d{6}$/.test(b.code) &&
      (await tw("VerificationCheck", { To, Code: b.code }, service)).status ===
        "approved" &&
      get(key)?.sent === entry.sent,
    "Incorrect or expired code.",
  );
  set(key, null);
  const existing = sql("SELECT * FROM users WHERE email=?").get(email);
  if (byMail) {
    if (
      existing &&
      !existing.sub &&
      !get("verified:" + existing.id) &&
      existing.phone
    )
      check(user?.id === existing.id, "Verify your linked mobile first.");
    if (!existing)
      sql("insert into users(email,name) values(?,?)").run(email, "");
  } else {
    const linked = sql("select * from users where phone=?").get(phone);
    check(
      !linked || linked.email === email,
      "Sign in with your existing email.",
    );
    if (existing) {
      check(
        existing.phone === phone ||
          (!existing.phone && user?.id === existing.id),
        "Sign in with your existing account before linking a number.",
      );
      sql("update users set phone=? where id=?").run(phone, existing.id);
    } else
      sql("insert into users(email,phone,name) values(?,?,?)").run(
        email,
        phone,
        "",
      );
  }
  const id = sql("select id from users where email=?").get(email).id;
  if (byMail) set("verified:" + id, true);
  login(id);
};
