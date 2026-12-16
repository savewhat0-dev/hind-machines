const crypto = require("node:crypto");
const E = process.env;
function otp(secret, step) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret]
    .map((c) => abc.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((v) => parseInt(v, 2)));
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", key).update(buf).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}
module.exports = ({ get, set, sql, check, token, live }) => {
  const accounts = () => get("staff-list") || [];
  const role = (name) =>
    !name
      ? null
      : name === E.ADMIN_USER
        ? "Owner"
        : accounts().find((a) => a.name === name && !a.disabled)?.role;
  const cookie = (req) =>
    req.headers.cookie?.match(/(?:^|; *)hmstaff=([a-f0-9]{48})/)?.[1];
  const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
  const key = (req) => "access:" + hash(cookie(req) || "");
  const record = (actor, action, device, ref = "") =>
    sql(
      "insert into history(at,actor,action,device,ref,detail) values(?,?,?,?,?,?)",
    ).run(new Date().toISOString(), actor, action, device, ref, "");
  const stamp = (name) =>
    name === E.ADMIN_USER
      ? crypto
          .createHmac("sha256", E.ADMIN_TOTP_SECRET || "")
          .update(E.ADMIN_PASSWORD_HASH || E.ADMIN_PASSWORD || "")
          .digest("hex")
      : get("version:" + name);
  function current(req) {
    const s = get(key(req));
    return s &&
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
    (hashed || (!ownerSecret && E.ADMIN_PASSWORD?.length >= 16)) &&
    /^[A-Z2-7]{32}$/.test(E.ADMIN_TOTP_SECRET || "");
  if (!ready)
    console.warn(
      "Staff setup: configure ADMIN_USER, ADMIN_PASSWORD_HASH (or ADMIN_PASSWORD of 16+ characters), ADMIN_TOTP_SECRET (32 Base32 characters)",
    );
  const derive = require("node:util").promisify(crypto.scrypt);
  async function login(req, res, b, device) {
    check(
      ready,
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
    const secret = owner ? E.ADMIN_TOTP_SECRET : a?.mfa;
    const step = Math.floor(Date.now() / 30000);
    const tick =
      secret &&
      [step, step - 1, step + 1].find((n) => otp(secret, n) === String(b.code));
    if (
      !valid ||
      !role(name) ||
      version !== stamp(name) ||
      !tick ||
      tick <= (get("mfa:" + name) || 0)
    ) {
      record("Unknown", "Failed sign-in", device);
      throw Error("Check your ID, password and current authenticator code.");
    }
    set("mfa:" + name, tick);
    set(bucket, 0);
    const id = token(),
      now = Date.now();
    set(key(req), null);
    set("access:" + hash(id), {
      id: token().slice(0, 16),
      name,
      version,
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
      "hmstaff=" +
        id +
        "; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600" +
        (live ? "; Secure" : ""),
    );
  }
  function sessions() {
    return sql("select k,v from kv where k glob 'access:*' and v!='null'")
      .all()
      .flatMap(({ k, v }) => {
        const s = JSON.parse(v);
        if (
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
    res.setHeader("Set-Cookie", "hmstaff=; HttpOnly; Path=/; Max-Age=0");
  }
  return { ready, accounts, role, current, login, logout, sessions, presence };
};
module.exports.otp = otp;
