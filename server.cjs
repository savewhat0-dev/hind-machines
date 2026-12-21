const http = require("node:http"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  { DatabaseSync } = require("node:sqlite");
const { configured: mailReady, makeEmailCodes } = require("./email-codes.cjs");
process.chdir(__dirname);
const E = process.env,
  port = +(E.PORT || 3187),
  origin = new URL(
    E.PUBLIC_ORIGIN || E.RENDER_EXTERNAL_URL || "http://localhost:" + port,
  ).origin,
  live = !!E.RENDER || E.MODE === "production",
  sms = require("./phone-login.cjs").ready,
  emailOTP = mailReady,
  gateway = !!(
    E.RAZORPAY_KEY_ID &&
    E.RAZORPAY_KEY_SECRET &&
    E.RAZORPAY_WEBHOOK_SECRET
  );
if (live && !origin.startsWith("https://"))
  throw Error("HTTPS origin required");
const northeast = require("./northeast.json");
const regional = live || !E.SERVICE_PINS;
const pins = new Set(regional ? Object.keys(northeast) : E.SERVICE_PINS.split(",").map(p=>p.trim()).filter(p=>/^[1-9]\d{5}$/.test(p)));
const fee = Number(E.COD_FEE || 0),
  limit = 50000;
if (
  !Number.isSafeInteger(fee) ||
  fee < 0 ||
  !Number.isSafeInteger(limit) ||
  limit < 1
)
  throw Error("Check COD terms");
const orderConfig =
  E.COD_ENABLED === "true" &&
  pins.size &&
  (!live || E.DATA_DIR) &&
  (sms || emailOTP || E.GOOGLE_CLIENT_ID);
if (E.DATA_DIR) fs.mkdirSync(E.DATA_DIR, { recursive: true });
const html = fs.readFileSync("index.html", "utf8"),
  db = new DatabaseSync(require("path").join(E.DATA_DIR || ".", "store.db"));
db.exec(
  "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL",
);
db.exec(
  "CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT); CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,phone TEXT UNIQUE,sub TEXT UNIQUE,name TEXT)",
);
// Reuse frequently executed statements without retaining arbitrary SQL forever.
const statements = new Map();
function sql(q) {
  if (!statements.has(q)) {
    if (statements.size >= 100) statements.delete(statements.keys().next().value);
    statements.set(q, db.prepare(q));
  }
  return statements.get(q);
}
const get = (k) =>
    JSON.parse(sql("select v from kv where k=?").get(k)?.v || "null"),
  set = (k, v) =>
    sql("insert or replace into kv values(?,?)").run(k, JSON.stringify(v));
const token = () => crypto.randomBytes(24).toString("hex"),
  check = (ok, msg = "Invalid request") => {
    if (!ok) throw new Error(msg);
  },
  basic = (u, p) => "Basic " + Buffer.from(u + ":" + p).toString("base64");
async function provider(url, opts) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), ...opts });
  check(r.ok, "Provider unavailable or verification rejected. Retry.");
  return r.json();
}
const mailCodes = makeEmailCodes({ get, set, check });
const rz = (path, data) =>
  provider("https://api.razorpay.com/v1/orders" + path, {
    headers: {
      Authorization: basic(E.RAZORPAY_KEY_ID, E.RAZORPAY_KEY_SECRET),
      "Content-Type": "application/json",
    },
    ...(data ? { method: "POST", body: JSON.stringify(data) } : {}),
  });
async function google(jwt) {
  check(typeof jwt==="string" && jwt.length<=8192 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwt),"Invalid Google identity");
  const [h, p, s] = jwt.split("."),
    decode = (x) => JSON.parse(Buffer.from(x, "base64url")),
    header = decode(h),
    claims = decode(p);
  check(header?.alg==="RS256" && typeof header.kid==="string" && typeof claims?.sub==="string" && claims.sub.length>0 && claims.sub.length<=255 && typeof claims.email==="string" && claims.email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email) && Number.isSafeInteger(claims.exp),"Invalid Google identity");
  const { keys } = await provider("https://www.googleapis.com/oauth2/v3/certs");
  const key = keys.find((k) => k.kid === header.kid);
  check(
    key &&
      header.alg === "RS256" &&
      crypto.verify(
        "RSA-SHA256",
        Buffer.from(h + "." + p),
        crypto.createPublicKey({ key, format: "jwk" }),
        Buffer.from(s, "base64url"),
      ) &&
      claims.exp > Date.now() / 1000 &&
      claims.aud === E.GOOGLE_CLIENT_ID &&
      ["accounts.google.com", "https://accounts.google.com"].includes(
        claims.iss,
      ) &&
      claims.email_verified === true &&
      claims.sub,
    "Invalid Google identity",
  );
  return claims;
}
function quote(d) {
  const a = d.address;
  check(
    a &&
      ["name", "street", "house", "city", "state", "area", "district"].every(
        (k) => typeof a[k] === "string" && a[k].trim(),
      ) &&
      /^[6-9]\d{9}$/.test(a.phone) &&
      (!a.alternate || /^[6-9]\d{9}$/.test(a.alternate)) &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email) &&
      a.country === "India" &&
      ["Home", "Work"].includes(a.type) &&
      Object.values(a).every(
        (v) => typeof v === "string" && v.length <= 160 && !/[<>]/.test(v),
      ),
    "Check delivery address",
  );
  check(/^[1-9]\d{5}$/.test(a.pin) && pins.has(a.pin), "PIN not served");
  check(!regional || northeast[a.pin]?.includes(a.state.trim().toUpperCase()),"State and PIN do not match.");
  const inv = mis.inventory();
  check(
    d.lines.length &&
      new Set(d.lines.map((l) => String(l.id))).size === d.lines.length,
  );
  let sum = 0;
  const lines = d.lines.map(({ id, q }) => {
    const i = inv[id];
    check(
      Number.isInteger(id) &&
        i &&
        i.price > 0 &&
        Number.isInteger(q) &&
        q > 0 &&
        (q <= i.stock || (i.stock===0 && i.backorder && q<=99)),
      "Stock changed. Review your cart.",
    );
    sum += i.price * q;
    return { id, q, backorder: i.stock===0, price: i.price, variant: i.variant || "" };
  });
  const saving = mis.discount(lines, d.coupon, d.id),
    total = sum + (sum >= 5000 ? 0 : 99) + fee - saving;
  check(
    Number.isSafeInteger(total) && total > 0 && total <= limit,
    "Cash on delivery unavailable for this amount.",
  );
  return {
    lines,
    total,
    saving,
    coupon: d.coupon || "",
    cod: true,
    fee,
    delivery: sum >= 5000 ? 0 : 99,
  };
}
async function status(o) {
  if (o.rid && o.state !== "paid") {
    const { items } = await rz("/" + o.rid + "/payments");
    const paid = items.find(
      (p) =>
        p.status === "captured" &&
        p.order_id === o.rid &&
        p.currency === "INR" &&
        p.amount === o.total * 100,
    );
    if (paid) {
      o.state = "paid";
      o.payment = paid.id;
      mis.commit(o);
    } else
      o.state = items.some((p) => ["authorized", "created"].includes(p.status))
        ? "pending"
        : items.length
          ? "failed"
          : "ready";
  }
  return {
    fulfilment: o.fulfilment,
    review: o.review,
    denialReason: o.denialReason,
    cancelled: o.cancelled,
    awaitingStock: o.awaitingStock,
    tracking: o.tracking,
    refunded: o.refunded,
    state: o.state,
    total: o.total,
    rid: o.rid,
    method: o.method,
  };
}
const commerce = require("./commerce.cjs")({
  get,
  set,
  sql,
  token,
  check,
  live,
});
const canOrder = !!orderConfig;
const mis = require("./mis.cjs")({
  db,
  sql,
  get,
  set,
  check,
  token,
  origin,
  live,
  html,
  pins,
  commerce,
});
let backupTimer;
const backupDirectory = E.BACKUP_DIR || (live && E.DATA_DIR && require("node:path").join(E.DATA_DIR, "backups"));
if (backupDirectory) {
  let running = false;
  const runBackup = async () => {
    if (running) return;
    running = true;
    try {
      await require("./backup.cjs")(db, backupDirectory);
      const directory = require("node:path");
      const copies = fs.readdirSync(backupDirectory)
        .filter(name => /^hind-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.sqlite$/.test(name)).sort();
      const keep = Number(E.BACKUP_KEEP || (E.BACKUP_DIR ? 0 : 7));
      if (Number.isSafeInteger(keep) && keep >= 2)
        for (const file of copies.slice(0, -keep)) fs.unlinkSync(directory.join(backupDirectory, file));
      set("backup:failed", null);
      set("backup:last", Date.now());
    } catch {
      set("backup:failed", Date.now());
      console.error("Snapshot failed. Check backup storage.");
    } finally {
      running = false;
    }
  };
  backupTimer = setInterval(() => {
    if (Date.now() - (get("backup:last") || 0) >= 86400000) void runBackup();
  }, 3600000);
  backupTimer.unref();
  if (Date.now() - (get("backup:last") || 0) > 86400000) void runBackup();
}
const locks = new Set();
function publicError(error) {
  if (error instanceof SyntaxError) return "Invalid request data.";
  if (error.code || error instanceof TypeError || error instanceof RangeError) {
    console.error("Request failed internally", error.name);
    return "Unable to complete the request.";
  }
  return error.message;
}
module.exports = http
  .createServer(
    { requestTimeout: 30000, headersTimeout: 10000 },
    async (req, res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      res.setHeader(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=()",
      );
      res.setHeader("X-Frame-Options", "DENY");
      if (live) res.setHeader("Strict-Transport-Security", "max-age=31536000");
      res.setHeader("Cache-Control", "no-store");
      try {
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob: https://*.googleusercontent.com; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com",
        );
        if (req.method === "GET" && req.url.startsWith("/my-hub/")) {
          const url = new URL(req.url, origin),
            cookie = req.headers.cookie?.match(
              /(?:^|; *)hm=([a-f0-9]{48})(?:;|$)/,
            )?.[1];
          const session = cookie && get("s:" + cookie);
          if (
            !session?.hub ||
            session.until <= Date.now() ||
            url.pathname !== "/my-hub/" + session.hub
          ) {
            res.writeHead(404, { "Content-Type": "text/plain" });
            res.end("Not found");
            return;
          }
          req.url =
            "/?" +
            (url.searchParams.has("page")
              ? url.searchParams.toString()
              : "page=hub");
        }
        if (await mis.route(req, res)) return;
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: publicError(e) }));
        return;
      }
      res.setHeader("Content-Type", "application/json");
      const send = (v) => res.end(JSON.stringify(v));
      try {
        check(req.method === "POST");
        req.setEncoding("utf8");
        let raw = "";
        for await (const part of req) {
          raw += part;
          check(raw.length < (req.url === "/reviews" ? 1250000 : 50000));
        }
        const b = JSON.parse(raw),
          path = req.url;
        if (path === "/webhook") {
          const signature = req.headers["x-razorpay-signature"];
          check(
            gateway &&
              typeof signature === "string" &&
              /^[a-f0-9]{64}$/i.test(signature),
          );
          const expected = crypto
            .createHmac("sha256", E.RAZORPAY_WEBHOOK_SECRET)
            .update(raw)
            .digest();
          check(
            crypto.timingSafeEqual(expected, Buffer.from(signature, "hex")),
          );

          const id = get("rz:" + b.payload?.payment?.entity?.order_id);
          if (id) await status(get("order:" + id));
          return send({});
        }
        check(
          req.headers.origin === origin &&
            req.headers["content-type"] === "application/json",
          "Origin mismatch",
        );
        const sid =
            req.headers.cookie?.match(/(?:^|; )hm=([a-f0-9]+)/)?.[1] || "",
          session = get("s:" + sid),
          user =
            session?.until > Date.now()
              ? sql("select * from users where id=?").get(session.id)
              : null;
        if (path === "/reviews")
          return send(require("./reviews.cjs")({ user, b, sql, check, get }));
        function login(id) {
          const t = token();
          set("s:" + sid, null);
          set("s:" + t, { id, hub: token(), until: Date.now() + 3600000 });
          res.setHeader(
            "Set-Cookie",
            "hm=" +
              t +
              "; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600" +
              (live ? "; Secure" : ""),
          );
          send({ ok: true });
        }
        if (path === "/account") {
          check(
            user &&
              typeof b.name === "string" &&
              b.name.trim() &&
              b.name.length <= 70 &&
              !/[<>]/.test(b.name),
          );
          sql("update users set name=? where id=?").run(b.name.trim(), user.id);
          return send({ ok: true });
        }
        if (path === "/pin")
          return send({ served: pins.has(b.pin), states:northeast[b.pin]||[], fee, limit });
        if(path==="/support"){
          check(user,"Sign in to send a request.");
          return send(mis.support(user,b));
        }
        if (path === "/profile") return send(commerce.profile(user, b));
        if (path === "/session")
          return send({
            user: user && {
              email: user.email, profileKey:user.email || "mobile-"+user.id,
              name: user.name,
              phone: user.phone,
              google: !!user.sub,
            },
            hub: user && session.hub ? "/my-hub/" + session.hub : null,
            transit: +E.TRANSIT_DAYS || null,
            client: E.GOOGLE_CLIENT_ID,
            emailOTP,
            ordering: !!canOrder, limit,
            fee,
            sms,
          });
        if (path === "/logout") {
          set("s:" + sid, null);
          return send({});
        }
        if (path === "/google") {
          check(E.GOOGLE_CLIENT_ID);
          const g = await google(b.credential),
            email = g.email.toLowerCase();
          let u = sql("select * from users where sub=? OR email=?").all(
            g.sub,
            email,
          );
          check(u.length <= 1, "Conflicting accounts");
          u = u[0];
          check(!user || user.id===u?.id,"Sign out before switching Google accounts.");
          if (u && !u.sub) {
            check(
              user?.id === u.id,
              "Sign in with your existing method first, then link Google from your profile.",
            );
            sql("update users set sub=? where id=?").run(g.sub, u.id);
          } else if (u) check(u.sub === g.sub);
          else {
            check(!user, "Use the same account email to link Google.");
            sql("insert into users(email,sub,name) values(?,?,?)").run(
              email,
              g.sub,
              g.name || "",
            );
          }
          return login(sql("select id from users where sub=?").get(g.sub).id);
        }
        if (path === "/send" || path === "/verify") {
          const result = await require("./identity.cjs")({
            b,
            path,
            user,
            sql,
            get,
            set,
            check,
            login,
            mailCodes,
            sms,
            emailOTP,
          });
          if (result) send(result);
          return;
        }
        if (path === "/validate") {
          check(user, "Sign in to continue.");
          check(canOrder, "Ordering is currently unavailable.");
          return send(quote({ ...b, id: undefined }));
        }
        check(user, "Sign in to continue.");
        const id = b.id;
        check(typeof id === "string" && /^[A-F0-9]{8,32}$/.test(id));
        let o = get("order:" + id);
        check(
          !o || o.owner === user.id,
          "Use the account that started this order.",
        );
        if (path === "/cancel") {
          check(
            o &&
              o.method === "cod" &&
              o.state === "cod" &&
              !o.automated &&
              !o.tracking,
            "Contact support for cancellation.",
          );
          mis.cancel(id, user.id);
          return send({ ok: true });
        }
        if (path === "/receipt") {
          check(o);
          return send(commerce.receipt(o));
        }
        if (path === "/status") {
          check(o, "Order not found");
          if (o.rid) check(gateway, "Payment lookup unavailable.");
          return send(await status(o));
        }
        check(path === "/pay" && !locks.has(id), "Already processing");
        check(
          canOrder && b.method === "cod",
          "Only cash on delivery is available.",
        );
        locks.add(id);
        try {
          check(!o?.cancelled && !o?.refunded, "Order closed");
          if (o && ["paid", "cod"].includes(o.state)) {
            check(
              JSON.stringify(b.address) === JSON.stringify(o.address) &&
                b.amount === o.total &&
                JSON.stringify(b.lines) ===
                  JSON.stringify(o.lines.map(({ id, q }) => ({ id, q }))),
              "Already ordered. Open My Hub.",
            );
            return send(await status(o));
          }
          check(!o, "Use a new checkout.");
          const q = quote(b);
          if (
            q.total !== b.amount ||
            q.lines.some(
              (l, i) =>
                l.backorder !== Boolean(b.backorders?.[i]) || l.price !== b.prices?.[i] ||
                l.variant !== (b.variants?.[i] || ""),
            )
          )
            return send({ ...q, state: "changed" });

          o = {
            id,
            created: Date.now(),
            owner: user.id,

            address: b.address,
            method: b.method,
            ...q,
            state: "ready",
          };
          o.state = "cod";
          o.review = "Pending";
          mis.commit(
            o,
            req.headers.cookie?.match(/(?:^|; *)hm_visit=([0-9a-f]{48})/)?.[1],
          );
          return send({ state: o.state, rid: o.rid, total: o.total });
        } finally {
          locks.delete(id);
        }
      } catch (e) {
        res.statusCode = 400;
        send({
          error: publicError(e),
        });
      }
    },
  )
  .once("close", () => {
    clearInterval(backupTimer);
    db.close();
  })
  .listen(port, E.RENDER ? "0.0.0.0" : "127.0.0.1", () => console.log(origin));
