const crypto = require("node:crypto"),
  E = process.env;
const derive = require("node:util").promisify(crypto.scrypt);
module.exports = ({ get, set, sql, token, check, live, preview }) => {
  const accounts = () => get("staff-list") || [];
  const ownerIssues = [];
  if (preview) {
    if (!E.ADMIN_USER?.trim()) ownerIssues.push("ADMIN_USER missing");
    else if (E.ADMIN_USER.trim().length > 100) ownerIssues.push("ADMIN_USER exceeds 100 characters");
    if (!E.ADMIN_PASSWORD) ownerIssues.push("ADMIN_PASSWORD missing");
    else if (E.ADMIN_PASSWORD.length < 16 || E.ADMIN_PASSWORD.length >= 256)
      ownerIssues.push("ADMIN_PASSWORD must have 16–255 characters");
    if (ownerIssues.length) console.warn("Staff setup:", ownerIssues.join(", "));
    for (const key of ["ADMIN_USER", "ADMIN_PASSWORD"]) {
      const value = E[key];
      if (value && (value !== value.trim() || /^(["']).*\1$/.test(value)))
        console.warn("Staff setup: check surrounding spaces or quotes in", key);
    }
  }
  const role = (name) => {
    if (!name) return null;
    if (
      name === E.ADMIN_USER &&
      E.ADMIN_PASSWORD &&
      (!E.RENDER || E.ADMIN_PASSWORD.length >= 16)
    )
      return "Owner";
    if (name === E.VIEWER_USER && E.VIEWER_PASSWORD && !get("viewerDisabled"))
      return "Viewer";
    return accounts().find((x) => x.name === name && !x.disabled)?.role;
  };
  const cookie = (req) =>
    req.headers.cookie?.match(/(?:^|; )hmstaff=([a-f0-9]{48})/)?.[1];
  function current(req) {
    const s = get("staff-session:" + cookie(req));
    if (!s || s.until < Date.now() || s.version !== get("version:" + s.name))
      return null;
    return role(s.name) ? s.name : null;
  }
  async function login(req, res, b) {
    const { name: input, password } = b;
    check(
      typeof input === "string" &&
        input.trim().length <= 100 &&
        typeof password === "string" &&
        password.length < 256,
    );
    const key = "staff-attempts:" + Math.floor(Date.now() / 60000);
    check((get(key) || 0) < 20, "Too many attempts. Try again in one minute.");
    set(key, (get(key) || 0) + 1);
    const ids = [E.ADMIN_USER, E.VIEWER_USER, ...accounts().map(x => x.name)].filter(Boolean);
    const matches = ids.filter(id => id.trim().toLowerCase() === input.trim().toLowerCase());
    const name = ids.includes(input) ? input : matches.length === 1 ? matches[0] : input.trim();
    const a = accounts().find((x) => x.name === name);
    const secret =
      name === E.ADMIN_USER
        ? E.ADMIN_PASSWORD
        : name === E.VIEWER_USER
          ? E.VIEWER_PASSWORD
          : null;
    const digest = (v) => crypto.createHash("sha256").update(v).digest();
    const valid = secret
      ? crypto.timingSafeEqual(digest(password), digest(secret))
      : crypto.timingSafeEqual(
          await derive(password, a?.salt || "unknown", 64),
          a ? Buffer.from(a.digest, "hex") : Buffer.alloc(64),
        );
    check(
      valid && role(name) && !(name === E.ADMIN_USER && ownerIssues.length),
      ownerIssues.length
        ? "Staff setup is incomplete. Ask the owner to check the Staff setup warnings in Render logs."
        : "Staff sign-in failed. Check your credentials or contact the store owner.",
    );
    const id = token();
    set("staff-session:" + id, {
      name,
      until: Date.now() + 3600000,
      version: get("version:" + name),
    });
    res.setHeader(
      "Set-Cookie",
      "hmstaff=" +
        id +
        "; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600" +
        (live || E.RENDER ? "; Secure" : ""),
    );
  }
  function logout(req, res) {
    if (cookie(req)) set("staff-session:" + cookie(req), null);
    res.setHeader("Set-Cookie", "hmstaff=; HttpOnly; Path=/; Max-Age=0");
  }
  async function staff(b, actor, audit) {
    check(role(actor) === "Owner", "Owner access required");
    const { name, password } = b;
    check(
      typeof name === "string" &&
        name !== E.ADMIN_USER &&
        name !== E.VIEWER_USER,
    );
    if (b.action === "Create") {
      check(
        /^[\w .-]{2,60}$/.test(name) &&
          ["Editor", "Viewer"].includes(b.role) &&
          typeof password === "string" &&
          password.length >= 16 &&
          password.length <= 128,
        "Provide a staff ID and a password of 16–128 characters.",
      );
      const salt = token(),
        digest = (await derive(password, salt, 64)).toString("hex");
      const list = accounts();
      check(!list.some((a) => a.name === name), "Staff ID already in use.");
      list.push({ name, salt, digest, role: b.role });
      set("staff-list", list);
      audit(actor, "Created " + b.role, name);
    } else {
      const list = accounts(),
        a = list.find((x) => x.name === name);
      check(a && typeof b.disabled === "boolean");
      a.disabled = b.disabled;
      set("staff-list", list);
      set("version:" + name, token());
      audit(actor, a.disabled ? "Suspended staff" : "Restored staff", name);
    }
  }
  const all = () =>
    sql("select v from kv where k like 'order:%'")
      .all()
      .map((r) => JSON.parse(r.v));
  function profile(user, b) {
    check(user && b.email === user.email, "Sign in first");
    const key = "customer:" + user.id;
    const state = get(key) || {};
    if (b.update) {
      const { field, data } = b.update;
      check(
        ["cart", "saved", "addresses"].includes(field) &&
          data &&
          typeof data === "object",
      );
      if (field === "addresses") {
        check(
          Array.isArray(data) &&
            data.length <= 30 &&
            data.every(
              (a) =>
                a &&
                typeof a.id === "string" &&
                /^[a-z0-9-]+$/i.test(a.id) &&
                Object.values(a).every(
                  (x) =>
                    typeof x === "string" && x.length <= 300 && !/[<>]/.test(x),
                ),
            ),
        );
        state.addresses = data;
      } else {
        const entries = Object.entries(data);
        check(
          entries.length <= 3000 &&
            entries.every(
              ([k, v]) =>
                /^\d+$/.test(k) &&
                (field === "cart"
                  ? Number.isInteger(v) && v >= 0 && v <= 100000
                  : typeof v === "boolean"),
            ),
        );
        state[field] = Object.fromEntries(entries.filter(([, v]) => v));
      }
      set(key, state);
      return { ok: true };
    }
    return {
      ...state,
      orders: all()
        .filter(
          (o) =>
            o.owner === user.id &&
            o.reserved &&
            ["paid", "cod"].includes(o.state),
        )
        .map(
          ({
            id,
            lines,
            address,
            total,
            method,
            created,
            fulfilment,
            tracking,
            cancelled,
            refunded,
            saving,
          }) => ({
            id,
            lines,
            address,
            total,
            method,
            created,
            fulfilment,
            tracking,
            cancelled,
            refunded,
            saving,
          }),
        )
        .sort((a, b) => b.created - a.created),
    };
  }
  function receipt(o) {
    check(
      o.reserved &&
        ["paid", "cod"].includes(o.state) &&
        !o.cancelled &&
        !o.refunded,
      "Order unavailable",
    );
    const seller = o.seller || {},
      sum = o.lines.reduce((s, l) => s + l.price * l.q, 0);
    const ready =
      live &&
      E.GST_INVOICES === "enabled" &&
      seller.gstin &&
      seller.name &&
      seller.state &&
      seller.address &&
      o.lines.every((l) => l.hsn && l.tax !== "" && l.tax != null) &&
      o.address.state;
    const numberKey = "invoice:" + o.id;
    let invoice = get(numberKey);
    if (!invoice && ready) {
      const now = new Date(Date.now() + 19800000),
        year = now.getUTCFullYear() - (now.getUTCMonth() < 3 ? 1 : 0);
      const key = "gst-sequence:" + year,
        n = (get(key) || 0) + 1;
      set(key, n);
      invoice = {
        number: "HM/" + year + "/" + n,
        date: now.toISOString().slice(0, 10),
      };
      set(numberKey, invoice);
    }
    let left = o.total * 100;
    const rows = o.lines.map((l, i) => {
      const amount =
        i === o.lines.length - 1
          ? left
          : Math.round((l.q * l.price * o.total * 100) / sum);
      left -= amount;
      const base = Math.round((amount * 100) / (100 + Number(l.tax || 0)));
      return { ...l, amount, base, taxAmount: amount - base };
    });
    return {
      invoice,
      seller,
      rows,
      total: o.total,
      id: o.id,
      address: o.address,
      local:
        seller.state?.trim().toLowerCase() ===
        o.address.state?.trim().toLowerCase(),
    };
  }
  let running = false;
  async function ship() {
    if (
      running ||
      !live ||
      !E.SHIPPING_URL?.startsWith("https://") ||
      !E.SHIPPING_TOKEN
    )
      return;
    running = true;
    try {
      for (const o of all()
        .filter(
          (o) =>
            o.owner &&
            o.reserved &&
            !o.refunded &&
            !o.cancelled &&
            !o.refundId &&
            ["paid", "cod"].includes(o.state) &&
            o.fulfilment !== "Delivered" &&
            (!o.tracking || o.automated) &&
            !(get("shipping-job:" + o.id)?.after > Date.now()),
        )
        .slice(0, 50)) {
        const key = "shipping-job:" + o.id;
        const job = get(key) || {};
        if (job.after > Date.now()) continue;
        try {
          const r = await fetch(E.SHIPPING_URL, {
            method: "POST",
            signal: AbortSignal.timeout(9000),
            redirect: "error",
            headers: {
              Authorization: "Bearer " + E.SHIPPING_TOKEN,
              "Content-Type": "application/json",
              "Idempotency-Key":
                o.id +
                (o.tracking
                  ? "-status-" + Math.floor(Date.now() / 600000)
                  : ""),
            },
            body: JSON.stringify(
              o.tracking
                ? { action: "status", id: o.id, tracking: o.tracking }
                : {
                    action: "book",
                    id: o.id,
                    address: o.address,
                    items: o.lines,
                    cod: o.state === "cod" ? o.total : 0,
                  },
            ),
          });
          check(r.ok);
          const result = await r.json();
          check(
            typeof result.tracking === "string" &&
              /^[\w -]{3,90}$/.test(result.tracking) &&
              [
                "Packed",
                "Dispatched",
                "Out for delivery",
                "Delivered",
              ].includes(result.status),
          );
          const latest = get("order:" + o.id);
          if (
            latest.cancelled ||
            latest.refunded ||
            latest.tracking !== o.tracking
          )
            continue;
          latest.automated = true;
          latest.tracking = result.tracking;
          latest.fulfilment = result.status;
          if (
            result.status === "Delivered" &&
            latest.state === "cod" &&
            result.collected === true
          )
            latest.state = "paid";
          set("order:" + o.id, latest);
          set(key, { after: Date.now() + 600000 });
        } catch {
          set(key, { after: Date.now() + 300000, error: true });
        }
      }
    } finally {
      running = false;
    }
  }
  if (live && E.SHIPPING_URL && E.SHIPPING_TOKEN)
    setInterval(() => ship().catch(() => {}), 60000).unref();
  return { role, current, login, logout, staff, accounts, profile, receipt };
};
