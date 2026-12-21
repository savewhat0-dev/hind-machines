const crypto = require("node:crypto"),
  E = process.env;
const derive = require("node:util").promisify(crypto.scrypt);
module.exports = ({ get, set, sql, token, check, live }) => {
  const access = require("./access.cjs")({
    get,
    set,
    sql,
    token,
    check,
    live,
  });
  const { accounts, role } = access;
  async function staff(b, actor, audit) {
    check(role(actor) === "Owner", "Owner access required");
    const { name, password } = b;
    check(
      typeof name === "string" &&
        name !== E.ADMIN_USER &&
        name !== E.VIEWER_USER,
    );
    const roles = [
      "Editor",
      "Viewer",
      "Inventory Manager",
      "Order Manager",
      "Marketing Manager",
      "Finance Manager",
      "Customer Support",
      "Delivery Manager",
      "Analyst",
      "Store Manager",
      "Administrator",
    ];
    if (["Invite", "Reset access", "Update profile"].includes(b.action)) {
      const list = accounts();
      let a = list.find((x) => x.name === name);
      check(
        name.trim() === name &&
          /^[\w .-]{2,60}$/.test(name) &&
          name.toLowerCase() !== E.ADMIN_USER.trim().toLowerCase(),
      );
      if (b.action === "Invite") {
        check(
          !list.some((x) => x.name.toLowerCase() === name.toLowerCase()),
          "ID already exists.",
        );
        a = { name, employee: token().slice(0, 8) };
        list.push(a);
      }
      check(a);
      if (b.action !== "Reset access") {
        check(
          roles.includes(b.role) &&
            typeof b.email === "string" &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email),
          "Check role and work email.",
        );
        check(b.email.length <= 120 && !list.some(other =>
          other !== a && other.email?.toLowerCase() === b.email.toLowerCase()
        ), "Use a unique staff email address.");
        Object.assign(a, {
          role: b.role,
          email: b.email.slice(0, 120),
          department: String(b.department || "").slice(0, 60),
          fullName: String(b.fullName || "").slice(0, 90),
          designation: String(b.designation || "").slice(0, 90),
        });
      }
      if (b.action !== "Update profile") {
        check(/^[a-f0-9]{64}$/.test(b.invite));
        a.invite = b.invite;
        a.expires = Date.now() + 86400000;
        a.disabled = true;
        delete a.digest;
        delete a.mfa;
      }
      set("staff-list", list);
      set("version:" + name, token());
      audit(actor, b.action, name, a.role);
      return;
    }
    if (b.action === "Create") {
      check(
        /^[\w .-]{2,60}$/.test(name) &&
          [
            "Editor",
            "Viewer",
            "Inventory Manager",
            "Order Manager",
            "Marketing Manager",
            "Finance Manager",
            "Customer Support",
          ].includes(b.role) &&
          typeof password === "string" &&
          password.length >= 16 &&
          password.length <= 128,
        "Provide a staff ID and a password of 16–128 characters.",
      );
      const salt = token(),
        digest = (await derive(password, salt, 64)).toString("hex");
      const list = accounts();
      check(
        ![E.ADMIN_USER, ...list.map((a) => a.name)].some(
          (id) => id?.trim().toLowerCase() === name.trim().toLowerCase(),
        ) && name.trim() === name,
        "Staff ID already in use.",
      );
      list.push({
        name,
        salt,
        digest,
        department: String(b.department || "").slice(0, 60),
        email: String(b.email || "").slice(0, 120),
        joined: Date.now(),
        role: b.role,
      });
      set("staff-list", list);
      audit(actor, "Created " + b.role, name);
    } else {
      const list = accounts(),
        a = list.find((x) => x.name === name);
      check(a && typeof b.disabled === "boolean");
      check(a.digest, "Reset access to enroll this employee first.");
      a.disabled = b.disabled;
      set("staff-list", list);
      set("version:" + name, token());
      audit(actor, a.disabled ? "Suspended staff" : "Restored staff", name);
    }
  }
  async function accept(b, audit) {
    const hash = crypto
      .createHash("sha256")
      .update(String(b.invite))
      .digest("hex");
    const valid = (x) =>
      x.invite === hash && x.expires > Date.now() && x.name === b.name;
    check(accounts().some(valid), "Invitation expired or invalid.");
    check(
      typeof b.password === "string" &&
        b.password.length >= 16 &&
        b.password.length <= 128,
      "Provide a password of 16–128 characters.",
    );
    const salt = token(),
      digest = (await derive(b.password, salt, 64)).toString("hex");
    const list = accounts(),
      a = list.find(valid);
    check(a);
    Object.assign(a, {
      salt,
      digest,
      joined: a.joined || Date.now(),
      disabled: false,
    });
    delete a.invite;
    delete a.expires;
    set("staff-list", list);
    audit(a.name, "Accepted invitation", a.employee || a.name);
  }
  const all = () =>
    sql("select v from kv where k like 'order:%'")
      .all()
      .map((r) => JSON.parse(r.v));
  function profile(user, b) {
    check(user && b.email === (user.email || "mobile-"+user.id), "Sign in first");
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
        const updated = b.update.patch === true ? { ...state[field] } : {};
        for (const [id, value] of entries) {
          if (value) updated[id] = value;
          else delete updated[id];
        }
        check(Object.keys(updated).length <= 3000);
        state[field] = updated;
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
            review,
            denialReason,
            awaitingStock,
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
            review,
            denialReason,
            awaitingStock,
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
            o.review !== "Pending" &&
            !o.awaitingStock &&
            o.reserved &&
            !o.refunded &&
            !o.cancelled &&
            !o.reverse &&
            !o.refundId &&
            ["paid", "cod"].includes(o.state) &&
            o.fulfilment !== "Delivered" &&
            (!o.tracking || o.automated) &&
            !(get("shipping-job:" + o.id)?.after > Date.now()),
        )
        .slice(0, 50)) {
        const key = "shipping-job:" + o.id;
        const job = get(key) || {};
        const current = get("order:" + o.id);
        if (job.after > Date.now() || !current || current.cancelled || current.refunded ||
            current.review === "Pending" || current.tracking !== o.tracking) continue;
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
          ) {
            latest.state = "paid";
            latest.collectedAt = Date.now();
            latest.collectedBy = "Courier";
          }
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
  return { ...access, accept, staff, profile, receipt };
};
