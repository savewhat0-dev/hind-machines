module.exports = async ({
  b,
  path,
  user,
  sql,
  get,
  set,
  check,
  login,
  mailCodes,
  emailOTP,
}) => {
  if (b.channel === "sms")
    return require("./phone-login.cjs").handle({
      b,
      path,
      user,
      sql,
      get,
      set,
      check,
      login,
    });
  const email = String(b.email || "")
    .trim()
    .toLowerCase();
  check(emailOTP && b.channel === "email", "Use email or Google sign-in.");
  check(
    email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    "Check your email address.",
  );
  const To = email,
    service = "customer";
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
    const r = await mailCodes(
      "Verifications",
      { To, Channel: "email" },
      service,
    );
    check(r.status === "pending", "Code could not be sent.");
    return { ok: true };
  }
  check(
    entry?.email === email && now - entry.sent < 180000 && entry.tries < 5,
    "Code expired or attempts exceeded. Request another code.",
  );
  entry.tries++;
  set(key, entry);
  check(
    /^\d{6}$/.test(b.code) &&
      (await mailCodes("VerificationCheck", { To, Code: b.code }, service))
        .status === "approved" &&
      get(key)?.sent === entry.sent,
    "Incorrect or expired code.",
  );
  set(key, null);
  const existing = sql("SELECT * FROM users WHERE email=?").get(email);
  if (
    existing &&
    !existing.sub &&
    !get("verified:" + existing.id) &&
    existing.phone
  )
    check(
      user?.id === existing.id,
      "Contact support to recover this older account.",
    );
  if (!existing)
    sql("insert into users(email,name) values(?,?)").run(email, "");

  const id = sql("select id from users where email=?").get(email).id;
  set("verified:" + id, true);
  login(id);
};
