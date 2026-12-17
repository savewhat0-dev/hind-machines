const { portal } = require("./staff-config.cjs");
const crypto = require("node:crypto");
const E = process.env;
module.exports = ({
  get,
  set,
  sql,
  check,
  token,
  live,
  mailReady,
  mailCodes,
}) => {
  const accounts = () => get("staff-list") || [];
  const role = (name) =>
    !name
      ? null
      : name === E.ADMIN_USER
        ? "Owner"
        : accounts().find((a) => a.name === name && !a.disabled)?.role;
  const cookie = (req) =>
    req.headers.cookie?.match(/(?:^|; *)hmstaff=([a-f0-9]{48})(?:;|$)/)?.[1];
  const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
  const key = (req) => "access:" + hash(cookie(req) || "");
  const record = (actor, action, device, ref = "", detail = "") =>
    sql(
      "insert into history(at,actor,action,device,ref,detail) values(?,?,?,?,?,?)",
    ).run(new Date().toISOString(), actor, action, device, ref, detail);
  const stamp = (name) =>
    name === E.ADMIN_USER
      ? hash(
          "password-login:" +
            (E.ADMIN_PASSWORD_HASH || E.ADMIN_PASSWORD || "") +
            (E.OWNER_ACCESS_KEY_HASH || "") +
            (portal || "") + ":" + (E.ADMIN_EMAIL || "").trim().toLowerCase(),
        )
      : get("version:" + name);
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const service = "staff";
  const verifyStaff = live || mailReady;
  const ownerEmail = E.ADMIN_EMAIL?.trim().toLowerCase();
  const emailReady = !!(mailReady && emailPattern.test(ownerEmail || ""));
  if (verifyStaff && !emailReady)
    console.warn(
      "Staff setup: configure ADMIN_EMAIL and the Gmail sender OAuth credentials.",
    );
  function current(req) {
    const s = get(key(req));
    return s &&
      (!verifyStaff || (emailReady && s.emailVerified === true)) &&
      s.until > Date.now() &&
      role(s.name) &&
      stamp(s.name) === s.version
      ? s.name
      : null;
  }
  const ownerSecret = E.ADMIN_PASSWORD_HASH || "";
  const hashed = /^[a-f0-9]{48}:[a-f0-9]{128}$/.test(ownerSecret);
  const ready =
    !!E.ADMIN_USER?.trim() &&
    (hashed || (!live && !ownerSecret && E.ADMIN_PASSWORD?.length >= 16));
  if (!ready)
    console.warn("Staff setup: configure ADMIN_USER, ADMIN_PASSWORD_HASH");
  const ownerKey = E.OWNER_ACCESS_KEY_HASH || "";
  const lockPeriod = 24 * 60 * 60 * 1000;
  const lockKey = (name) => "staff-lock:" + hash(name);
  const locked = (name) => (get(lockKey(name))?.until || 0) > Date.now();
  function failure(name, device, city) {
    const detail = "Approximate location: " + city;
    if (!name) {
      record("Unknown", "Failed sign-in", device, "", detail);
      return;
    }
    const key = lockKey(name),
      now = Date.now(),
      current = get(key);
    if (current?.until > now) return;
    const count = (current?.window > now ? current.count : 0) + 1;
    set(key, {
      count,
      window: now + lockPeriod,
      until: count >= 3 ? now + lockPeriod : 0,
    });
    record(
      name,
      count >= 3 ? "Staff login locked for 24 hours" : "Failed sign-in",
      device,
      "",
      detail,
    );
  }
  const derive = require("node:util").promisify(crypto.scrypt);
  async function login(req, res, b, device, city) {
    check(
      portal &&
        ready &&
        (!live || /^[a-f0-9]{64}$/.test(ownerKey)) &&
        (!verifyStaff || emailReady),
      "Staff sign-in is unavailable. Check the service configuration.",
    );
    const input = String(b.name || "")
      .trim()
      .toLowerCase();
    const bucket =
      "attempt:" + hash(input) + ":" + Math.floor(Date.now() / 300000);
    const globalKey = "attempt:total:" + Math.floor(Date.now() / 60000);
    check(
      (get(bucket) || 0) < 8 && (get(globalKey) || 0) < 60,
      "Too many attempts. Try again in five minutes.",
    );
    set(bucket, (get(bucket) || 0) + 1);
    set(globalKey, (get(globalKey) || 0) + 1);
    const owner = input === E.ADMIN_USER.trim().toLowerCase();
    const a = owner
      ? null
      : accounts().find((x) => x.name.trim().toLowerCase() === input);
    const name = owner ? E.ADMIN_USER : a?.name;
    if (name && locked(name)) {
      record(
        name,
        "Blocked sign-in during lock",
        device,
        "",
        "Approximate location: " + city,
      );
      throw Error("Staff sign-in denied.");
    }
    const [salt, digest] =
      owner && hashed
        ? ownerSecret.split(":")
        : [a?.salt || "unknown", a?.digest];
    const password =
      typeof b.password === "string" && b.password.length <= 256
        ? b.password
        : "";
    const version = stamp(name);
    const candidate = await derive(password, salt, 64);
    const valid =
      owner && !hashed
        ? crypto.timingSafeEqual(
            Buffer.from(hash(password)),
            Buffer.from(hash(E.ADMIN_PASSWORD)),
          )
        : crypto.timingSafeEqual(
            candidate,
            digest ? Buffer.from(digest, "hex") : Buffer.alloc(64),
          );
    const accessKey =
      typeof b.accessKey === "string" && b.accessKey.length <= 128
        ? b.accessKey
        : "";
    const keyOkay =
      !owner ||
      !ownerKey ||
      crypto.timingSafeEqual(
        Buffer.from(hash(accessKey)),
        Buffer.from(ownerKey.padEnd(64).slice(0, 64)),
      );
    if (
      (name && locked(name)) ||
      !valid ||
      !keyOkay ||
      !role(name) ||
      version !== stamp(name)
    ) {
      failure(name, device, city);
      throw Error("Staff sign-in denied.");
    }
    set(bucket, 0);
    if (!verifyStaff) {
      set(lockKey(name), null);
      openSession(req, res, name, version, device, false);
      return { ok: true };
    }
    const email = owner ? ownerEmail : a.email?.trim().toLowerCase();
    check(
      emailPattern.test(email || ""),
      "Ask the owner to configure your work email.",
    );
    const now = Date.now();
    const destination = "staff-mail:" + hash(email);
    const windowKey = "staff-mail-total:" + Math.floor(now / 60000);
    check(
      now - (get(destination)?.sent || 0) >= 30000 &&
        (get(windowKey) || 0) < 15,
      "Wait before requesting another email.",
    );
    const challenge = token();
    const entry = {
      name,
      version,
      email,
      device,
      sent: now,
      tries: 0,
      challenge: hash(challenge),
    };
    set(destination, entry);
    set(windowKey, (get(windowKey) || 0) + 1);
    const result = await mailCodes(
      "Verifications",
      { To: email, Channel: "email" },
      service,
    );
    check(result.status === "pending", "Verification email could not be sent.");
    check(get(destination)?.challenge===entry.challenge && !locked(name) && version===stamp(name),"Restart staff sign-in.");
    set("staff-challenge:" + entry.challenge, email);
    res.setHeader(
      "Set-Cookie",
      "hmstaffpending=" +
        challenge +
        "; HttpOnly; SameSite=Strict; Path=" +
        portal +
        "/verify-email; Max-Age=180" +
        (live ? "; Secure" : ""),
    );
    return { emailRequired: true };
  }
  async function verifyEmail(req, res, b, device, city) {
    const pending = req.headers.cookie?.match(
      /(?:^|; *)hmstaffpending=([a-f0-9]{48})(?:;|$)/,
    )?.[1];
    check(verifyStaff && emailReady && pending, "Restart staff sign-in.");
    const id = hash(pending),
      index = "staff-challenge:" + id,
      email = get(index);
    const destination = "staff-mail:" + hash(email || ""),
      entry = get(destination);
    const valid = (current) =>
      current?.challenge === id &&
      Date.now() - current.sent < 180000 &&
      !locked(current.name) &&
      role(current.name) &&
      current.version === stamp(current.name);
    check(
      valid(entry) && entry.tries < 3,
      "Code expired or attempts exceeded. Restart staff sign-in.",
    );
    check(
      typeof b.code === "string" && /^\d{6}$/.test(b.code),
      "Enter the six-digit email code.",
    );
    set(destination, { ...entry, tries: entry.tries + 1 });
    const result = await mailCodes(
      "VerificationCheck",
      { To: email, Code: b.code },
      service,
    );
    if (result.status !== "approved" || !valid(get(destination))) {
      failure(entry.name, device, city);
      throw Error("Incorrect or expired email code.");
    }
    set(lockKey(entry.name), null);
    set(destination, { sent: entry.sent });
    set(index, null);
    res.setHeader("Set-Cookie",["hmstaffpending=; HttpOnly; SameSite=Strict; Path="+portal+"/verify-email; Max-Age=0"+(live?"; Secure":"")]);
    openSession(req, res, entry.name, entry.version, entry.device, true);
  }
  function openSession(req, res, name, version, device, emailVerified) {
    const id = token(),
      now = Date.now();
    set(key(req), null);
    set("access:" + hash(id), {
      id: token().slice(0, 16),
      name,
      version,
      emailVerified,
      device,
      start: now,
      seen: now,
      active: now,
      until: now + 3600000,
      module: "Home",
    });
    record(name, "Signed in", device);
    res.setHeader(
      "Set-Cookie",
      ["hmstaff=" +
        id +
        "; HttpOnly; SameSite=Strict; Path=" +
        portal +
        "; Max-Age=3600" +
        (live ? "; Secure" : ""),...(res.getHeader("Set-Cookie")||[])],
    );
  }
  function sessions() {
    return sql("select k,v from kv where k glob 'access:*' and v!='null'")
      .all()
      .flatMap(({ k, v }) => {
        const s = JSON.parse(v);
        if (
          (verifyStaff && (!emailReady || s.emailVerified !== true)) ||
          s.until <= Date.now() ||
          s.version !== stamp(s.name) ||
          !role(s.name)
        ) {
          sql("delete from kv where k=?").run(k);
          return [];
        }
        const { version, ...safe } = s;
        return [
          {
            ...safe,
            status:
              Date.now() - s.seen > 90000
                ? "Offline"
                : Date.now() - s.active > 120000
                  ? "Away"
                  : "Online",
          },
        ];
      });
  }
  function presence(req, b) {
    const s = get(key(req));
    check(current(req));
    if (b.revoke) {
      check(role(s.name) === "Owner");
      const r = sessions().find((x) => x.id === b.revoke);
      check(r);
      for (const row of sql("select k,v from kv where k glob 'access:*'").all())
        if (JSON.parse(row.v)?.id === r.id) set(row.k, null);
      record(s.name, "Revoked session", s.device, r.name);
      return {};
    }
    s.seen = Date.now();
    if (b.active) s.active = s.seen;
    s.module = String(b.module || "")
      .replace(/[^a-z ]/gi, "")
      .slice(0, 50);
    set(key(req), s);
    return {
      sessions:
        role(s.name) === "Owner"
          ? sessions()
          : sessions().filter((x) => x.name === s.name),
    };
  }
  function logout(req, res, all) {
    const name = current(req);
    if (name) {
      record(
        name,
        all ? "Signed out everywhere" : "Signed out",
        get(key(req)).device,
      );
      if (all)
        for (const row of sql(
          "select k,v from kv where k glob 'access:*'",
        ).all())
          if (JSON.parse(row.v)?.name === name) set(row.k, null);
    }
    set(key(req), null);
    res.setHeader(
      "Set-Cookie",
      "hmstaff=; HttpOnly; SameSite=Strict; Path=" +
        portal +
        "; Max-Age=0" +
        (live ? "; Secure" : ""),
    );
  }
  return {
    ready,
    accounts,
    role,
    current,
    login,
    verifyEmail,
    logout,
    sessions,
    presence,
  };
};
