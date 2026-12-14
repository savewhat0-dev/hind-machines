const fs = require("node:fs"),
  crypto = require("node:crypto"),
  env = process.env;
module.exports = ({
  db,
  get,
  set,
  sql,
  check,
  token,
  origin,
  live,
  html,
  commerce,
  preview,
}) => {
  db.exec(fs.readFileSync("migration.sql", "utf8"));
  const now = () => new Date().toISOString(),
    uid = () => token().slice(0, 12),
    seed = JSON.parse(
      fs.readFileSync("seed.json", "utf8").replace(/^\uFEFF/, ""),
    );
  const aliases = {
    ...Object.fromEntries(seed.map((p) => [p.id, p.image.slice(7, -5)])),
    ...{
      tractor: "hind-tractor-sunrise",
      slide2: "duramax-power-tiller-field",
      slide8: "brush-cutter-carburetor-detail",
      slide3: "aquaflow-irrigation-pump",
    },
  };
  const resolveImage = (name) =>
    Object.hasOwn(aliases, name) ? aliases[name] : name;
  const imageOwner = new Map(
    Object.entries(aliases)
      .filter(([k]) => k !== "tractor")
      .map(([id, name]) => [name, id.replace("slide", "")]),
  );
  const read = () => get("operations"),
    save = (s) => set("operations", s);
  if (live) for (const p of seed) p.stockBySite.Main = 0;
  if (!read())
    save({
      products: seed,
      collections: [],
      drafts: [],
      purchases: [],
      transfers: [],
      cards: [],
      segments: [],
      campaigns: [],
      discounts: [{ id: "welcome", code: "WELCOME200", amount: 200 }],
      pages: [],
      preferences: [
        {
          id: "site",
          title: "Hind Machines | Machinery, tools & spares",
          description: "Farm machinery, workshop tools and spare parts.",
          image: "tractor",
        },
      ],
      slides: [
        [
          "tractor",
          "From field",
          "to workshop",
          "Farm machinery, power tools and spare parts.",
          "Red tractor crossing a sunlit field",
          "",
        ],
        [
          "slide2",
          "Turn the soil",
          "with DuraMax",
          "PT-450  •  9 HP diesel power tiller",
          "DuraMax tiller in a field",
          2,
        ],
        [
          "slide8",
          "Inside the",
          "brush cutter",
          "Universal two-stroke carburetor kit",
          "Close view of a brush cutter carburetor",
          8,
        ],
        [
          "slide3",
          "Move water",
          "with AquaFlow",
          "AgroTech WP-12 water pump",
          "Water pump beside an irrigation channel",
          3,
        ],
      ].map(([image, title, line, caption, alt, product], i) => ({
        id: uid(),
        image,
        title,
        line,
        caption,
        alt,
        product,
        position: i + 1,
      })),
    });
  const initial = read();
  for (const p of initial.products)
    p.image = "/media/" + resolveImage(p.image.slice(7, -5)) + ".webp";
  for (const record of [...initial.slides, ...initial.preferences])
    record.image = resolveImage(record.image);
  save(initial);
  const orders = () =>
    sql("select v from kv where k like 'order:%'")
      .all()
      .map((x) => JSON.parse(x.v))
      .sort((a, b) => b.created - a.created);
  function tx(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  if (
    !sql("PRAGMA table_info(history)")
      .all()
      .some((x) => x.name === "device")
  )
    db.exec(
      "ALTER TABLE history ADD COLUMN device TEXT DEFAULT 'Not recorded'",
    );
  const context = new (require("node:async_hooks").AsyncLocalStorage)();
  function device(req) {
    const ua = req.headers["user-agent"] || "";
    const platform = /iPhone/.test(ua)
      ? "iPhone"
      : /iPad/.test(ua)
        ? "iPad"
        : /Android/.test(ua)
          ? "Android"
          : /Windows/.test(ua)
            ? "Windows"
            : /Macintosh/.test(ua)
              ? "Mac"
              : /Linux/.test(ua)
                ? "Linux"
                : "Unknown platform";
    const browser = /Edg/.test(ua)
      ? "Edge"
      : /Firefox|FxiOS/.test(ua)
        ? "Firefox"
        : /Chrome|CriOS/.test(ua)
          ? "Chrome"
          : /Safari/.test(ua)
            ? "Safari"
            : "Other client";
    const label = String(req.headers["x-device-name"] || "").trim();
    return [
      req.url.startsWith("/admin/") && /^[a-zA-Z0-9 ._-]{1,40}$/.test(label)
        ? label
        : null,
      platform,
      browser,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const audit = (actor, action, ref, detail = "") =>
    sql(
      "insert into history(at,actor,action,ref,detail,device) values(?,?,?,?,?,?)",
    ).run(
      now(),
      actor,
      action,
      String(ref),
      detail,
      context.getStore() || "Server",
    );
  const event = (kind, source = "") =>
    sql("insert into activity values(?,?,?)").run(now(), kind, source);
  const inventory = () =>
    Object.fromEntries(
      read()
        .products.filter((p) => !p.hidden)
        .map((p) => [p.id, { price: p.price, stock: p.stockBySite.Main || 0 }]),
    );
  const find = (arr, id) => {
    const row = arr.find((x) => String(x.id) === String(id));
    check(row, "Record unavailable");
    return row;
  };
  const int = (v, min = 1) => {
    check(
      Number.isSafeInteger(+v) && +v >= min && +v <= 100000000,
      "Check amount or quantity",
    );
    return +v;
  };
  function move(s, sku, site, q, actor, ref) {
    check(
      /^[a-zA-Z0-9][\w -]{0,39}$/.test(site) && !(site in Object.prototype),
      "Invalid location",
    );
    const p = s.products.find((p) => p.sku === sku);
    check(p, "Unknown SKU");
    let n = (p.stockBySite[site] || 0) + q;
    check(n >= 0, "Insufficient stock at " + site);
    p.stockBySite[site] = n;
    audit(actor, "Stock " + (q > 0 ? "+" : "") + q, sku, site + " · " + ref);
  }
  function discount(lines, code, except) {
    if (!code) return 0;
    const s = read(),
      d = s.discounts.find(
        (x) => x.code === (code === true ? "WELCOME200" : code),
      ),
      today = now().slice(0, 10);
    check(
      d &&
        !d.disabled &&
        (!d.start || d.start <= today) &&
        (!d.end || d.end >= today),
      "Code unavailable",
    );
    if (+d.limit)
      check(
        orders().filter(
          (o) =>
            o.id !== except &&
            o.coupon === d.code &&
            o.reserved &&
            !o.cancelled,
        ).length < +d.limit,
        "Code fully used",
      );
    const sum = lines.reduce((n, l) => {
      const p = find(s.products, l.id);
      return (
        n +
        ((!d.sku || d.sku === p.sku) &&
        (!d.collection || d.collection === p.collection)
          ? l.price * l.q
          : 0)
      );
    }, 0);
    check(sum > 0, "Code does not apply");
    return Math.min(sum, d.amount);
  }
  db.exec(
    "CREATE TABLE IF NOT EXISTS visits (sid TEXT PRIMARY KEY, started INTEGER, seen INTEGER, cart INTEGER, checkout INTEGER, city TEXT)",
  );
  const geography = require("./earth.json");
  const known = new Set(geography.cities.map((c) => c[0].toLowerCase()));
  const cityOf = (v) =>
    typeof v === "string" && known.has(v.toLowerCase()) ? v.toLowerCase() : "";
  function writeOrder(s, o, actor) {
    const old = get("order:" + o.id);
    if (old?.reserved) {
      if (o.state === "paid" && old.state !== "paid") {
        old.state = "paid";
        old.payment = o.payment;
        set("order:" + o.id, old);
        audit(actor, "Payment captured", o.id);
        event("order");
      }
      return;
    }
    if (["paid", "cod"].includes(o.state) || o.rid || o.state === "unpaid") {
      if (o.coupon)
        check(
          discount(o.lines, o.coupon, o.id) === o.saving,
          "Discount changed",
        );
      for (const l of o.lines) {
        const p = find(s.products, l.id);
        check(!p.hidden && p.price === l.price, "Product changed");
        Object.assign(l, {
          sku: p.sku,
          name: p.name,
          variant: p.variant || "",
          hsn: p.hsn || "",
          tax: p.tax ?? "",
        });
        move(s, p.sku, "Main", -l.q, actor, o.id);
      }
      const pref = s.preferences[0];
      o.seller = {
        name: pref.legalName,
        state: pref.sellerState,
        gstin: pref.gstin,
        address: pref.businessAddress,
      };
      o.reserved = true;
      o.fulfilment = "Unfulfilled";
      if (!o.rid) event("order");
    }
    set("order:" + o.id, o);
    audit(actor, o.state, o.id);
  }
  const commit = (o) =>
    tx(() => {
      const s = read();
      writeOrder(s, o, "Checkout");
      save(s);
    });
  const fields = {
    products:
      "name brand price oldPrice variant category collection hidden fuel dispatch hsn tax",
    collections: "name description",
    drafts: "name phone address sku quantity",
    purchases: "supplier sku quantity site",
    transfers: "sku quantity site destination",
    cards: "amount",
    segments: "name city minimumOrders minimumSpend since",
    campaigns: "name source",
    discounts: "code amount start end limit sku collection disabled",
    pages: "title slug body published",
    preferences:
      "title description image supportEmail salesEmail whatsapp businessAddress legalName gstin sellerState",
    slides: "image title line caption alt product position disabled",
  };
  const images = fs
    .readdirSync("media")
    .filter((f) => /^[\w-]+\.webp$/.test(f))
    .map((f) => f.slice(0, -5));
  const uploads = new Set(
    sql("SELECT name FROM uploads")
      .all()
      .map((r) => r.name),
  );
  images.unshift(...uploads);
  function change(b, actor) {
    const { type, id, action } = b,
      s = read(),
      a = b.data || {};
    let result = {};
    check(typeof id === "string" || typeof id === "number" || id === undefined);
    const key = b.key;
    check(/^[\w-]{10,64}$/.test(key));
    if (get("done:" + key)) return {};
    if (type === "orders") {
      const o = get("order:" + id);
      check(o?.reserved && !o.cancelled, "Order unavailable");
      if (action === "Collect") {
        check(o.state === "unpaid" && o.method === "manual");
        o.state = "paid";
        event("order");
      } else if (action === "Cancel") {
        check(
          o.fulfilment === "Unfulfilled" &&
            (!o.rid || o.refunded) &&
            (!["paid"].includes(o.state) || o.refunded),
          "Resolve payment or shipment first",
        );
        o.cancelled = true;
        o.fulfilment = "Cancelled";
        for (const l of o.lines) move(s, l.sku, "Main", l.q, actor, id);
      } else if (action === "Refund") {
        check(
          o.state === "paid" &&
            !o.refunded &&
            (!o.rid || o.refundStatus === "processed"),
          "Refund not confirmed",
        );
        o.refunded = o.total;
      } else {
        check(
          !o.refundId &&
            !o.refunded &&
            ["cod", "paid"].includes(o.state) &&
            ["Dispatch", "Deliver", "Tracking"].includes(action),
        );
        if (action === "Deliver") {
          check(o.fulfilment === "Dispatched");
          o.fulfilment = "Delivered";
          if (o.state === "cod") o.state = "paid";
        } else {
          check(
            typeof a.tracking === "string" &&
              a.tracking.trim() &&
              o.fulfilment !== "Delivered",
          );
          o.tracking = a.tracking;
          if (action === "Dispatch") o.fulfilment = "Dispatched";
        }
      }
      set("order:" + id, o);
    } else if (type === "inventory") {
      move(s, a.sku, a.site, int(a.delta, -1000000), actor, String(a.reason));
    } else {
      check(Object.hasOwn(fields, type));
      const list = s[type],
        r = id ? find(list, id) : { id: uid() };
      if (action === "Save") {
        check(!id || !["cards", "purchases", "transfers"].includes(type));
        check(!r.order);
        if (!id) {
          check(type !== "preferences");
          if (type === "products") {
            check(a.photos?.length, "Upload or choose a product image.");
            r.id = Math.max(...list.map((p) => p.id)) + 1;
            Object.assign(r, {
              sku: "HM-" + r.id,
              stockBySite: { Main: int(a.openingStock || 0, 0) },
              rating: null,
              reviews: null,
              specs: [],
              limit: null,
              discount: "",
              availability: "Unavailable",
              stock: "Unavailable",
            });
          }
          list.push(r);
        }
        for (const k of fields[type].split(" ")) {
          const v = a[k] ?? (type === "products" ? r[k] : null) ?? "";
          check(
            ["string", "boolean", "number"].includes(typeof v) &&
              String(v).length < 12000,
          );
          r[k] = typeof v === "string" ? v.trim() : v;
        }
        if (type === "products") {
          check(
            r.name &&
              r.category &&
              !/["<>]/.test(r.category + r.brand + r.variant) &&
              !/[<>"'&]/.test(
                [r.name, r.brand, r.category, r.variant]
                  .join("")
                  .replaceAll(" & ", " ")
                  .replaceAll('"', ""),
              ),
          );
          check(!r.hsn || /^\d{4,8}$/.test(r.hsn), "Check the HSN code");
          check(
            r.tax === "" || /^\d{1,2}(\.\d{1,3})?$/.test(r.tax),
            "Enter the GST percentage",
          );
          r.price = r.price ? int(r.price) : null;
          r.oldPrice = r.oldPrice ? int(r.oldPrice) : null;
          check(
            !/[<>"]/.test(r.fuel + r.dispatch),
            "Use plain text for fuel and dispatch details",
          );
          if (typeof a.features === "string") {
            check(
              !/[<>]/.test(a.features) && a.features.length <= 2000,
              "Use plain text up to 2,000 characters",
            );
            r.specs = a.features
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean);
          }
          if (a.photos !== undefined) {
            check(
              Array.isArray(a.photos) &&
                a.photos.length > 0 &&
                a.photos.length <= 8 &&
                new Set(a.photos).size === a.photos.length,
              "Choose one to eight different images",
            );
            check(
              a.photos.every((n) => uploads.has(n) || n === aliases[r.id]),
              "Use an uploaded image or the original product image",
            );
            r.photos = a.photos;
            r.image = "/media/" + r.photos[0] + ".webp";
            r.fit = uploads.has(r.photos[0])
              ? "position:absolute;inset:0;width:100%;height:100%;object-fit:contain"
              : seed.find((p) => p.id === r.id).fit;
          }
        }
        if (type === "drafts") check(r.sku && r.name, "Enter buyer and SKU");
        if (r.sku)
          check(
            s.products.some((p) => p.sku === r.sku),
            "Invalid SKU",
          );
        if (type === "purchases" || type === "transfers")
          check(
            r.site && (!("destination" in r) || r.destination),
            "Provide stock locations",
          );
        if ("quantity" in r) {
          r.quantity = int(r.quantity);
          check(r.sku);
          r.received = 0;
        }
        if (type === "collections") {
          check(
            r.name && !s.collections.some((x) => x !== r && x.name === r.name),
            "Use a unique name",
          );
          if (id) {
            const old = find(read().collections, id).name;
            for (const item of [...s.products, ...s.discounts])
              if (item.collection === old) item.collection = r.name;
          }
        }
        if ("amount" in r) r.amount = int(r.amount);
        if (type === "transfers") check(r.site !== r.destination);
        if (type === "cards") {
          result.code = token().slice(0, 20).toUpperCase();
          r.hash = hash(result.code).toString("hex");
          r.code = "•••• " + result.code.slice(-4);
          r.balance = r.amount;
          r.history = [];
        }
        if (type === "discounts") {
          if (r.limit) int(r.limit);
          check(!r.start || !r.end || r.end >= r.start, "Check dates");
          r.code = r.code.toUpperCase();
          check(
            /^[A-Z0-9_-]+$/.test(r.code) &&
              !list.some((x) => x !== r && x.code === r.code),
          );
        }
        if (type === "pages")
          check(
            /^[a-z0-9-]+$/.test(r.slug) &&
              !list.some((x) => x !== r && x.slug === r.slug),
          );
        if (["slides", "preferences"].includes(type))
          check(images.includes(r.image), "Select a media asset");
        if (type === "preferences") {
          check(
            !r.gstin || /^[0-9]{2}[A-Z0-9]{13}$/.test(r.gstin),
            "Check the GSTIN",
          );
          for (const email of [r.supportEmail, r.salesEmail])
            check(
              !email || /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email),
              "Enter a valid email address",
            );
          r.whatsapp = String(r.whatsapp || "").replace(/[+ ()-]/g, "");
          check(
            !r.whatsapp || /^[1-9]\d{7,14}$/.test(r.whatsapp),
            "Use a WhatsApp number with country code",
          );
          check(
            r.title && r.businessAddress.length <= 350,
            "Provide a title and an address under 350 characters",
          );
        }
        if (type === "slides") {
          if (r.product) find(s.products, r.product);
          check(
            r.title && r.alt && Number(r.position) > 0,
            "Provide title, alt text and position",
          );
          check(
            s.slides.some((x) => !x.disabled),
            "Keep one slide enabled",
          );
        }
      } else if (type === "drafts" && action === "Convert") {
        check(!r.order, "Already converted");
        const p = s.products.find((x) => x.sku === r.sku);
        check(p?.price);
        r.order = uid().toUpperCase();
        writeOrder(
          s,
          {
            id: r.order,
            created: Date.now(),
            method: "manual",
            state: "unpaid",
            lines: [{ id: p.id, q: r.quantity, price: p.price }],
            address: { name: r.name, phone: r.phone, street: r.address },
            total: r.quantity * p.price,
          },
          actor,
        );
      } else if (type === "cards" && !r.disabled) {
        if (action === "Deactivate") r.disabled = true;
        else {
          const n = int(a.amount);
          check(
            hash(String(a.code)).toString("hex") === r.hash && n <= r.balance,
            "Invalid code or balance",
          );
          r.balance -= n;
          r.history.push({ at: now(), actor, amount: n });
        }
      } else if (type === "transfers" && action === "Dispatch") {
        check(!r.sent);
        move(s, r.sku, r.site, -r.quantity, actor, id);
        r.sent = true;
      } else if (
        action === "Receive" &&
        (type === "purchases" || (type === "transfers" && r.sent))
      ) {
        const n = int(a.quantity);
        check(
          r.received === int(a.previous, 0) && r.received + n <= r.quantity,
          "Receipt changed. Refresh first.",
        );
        move(s, r.sku, r.destination || r.site, n, actor, id);
        r.received += n;
      } else throw Error("Operation unavailable");
      audit(actor, type + " · " + action, r.id);
    }
    save(s);
    set("done:" + key, true);
    return result;
  }
  const hash = (v) => crypto.createHash("sha256").update(v).digest();

  async function route(req, res) {
    const url = new URL(req.url, origin),
      path = url.pathname,
      params = url.searchParams;
    const send = (v, type = "application/json") => {
      res.setHeader("Content-Type", type + "; charset=utf-8");
      res.end(type === "application/json" ? JSON.stringify(v) : v);
      return true;
    };
    const redirect = () => {
      res.writeHead(302, { Location: "/?page=home#catalog" });
      res.end();
      return true;
    };
    const file = (name) =>
      send(
        fs.readFileSync(name),
        name.endsWith(".css")
          ? "text/css"
          : name.endsWith(".js")
            ? "text/javascript"
            : name.endsWith(".webp")
              ? "image/webp"
              : "text/html",
      );
    function photo(name) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (!uploads.has(name)) return file("media/" + name + ".webp");
      return send(
        Buffer.from(
          sql("select bytes from uploads where name=?").get(name).bytes,
        ),
        "image/webp",
      );
    }
    async function body() {
      check(
        req.headers.origin === origin &&
          req.headers["content-type"] === "application/json",
      );
      let raw = "";
      req.setEncoding("utf8");
      for await (const x of req) {
        raw += x;
        check(raw.length < 40000);
      }
      return JSON.parse(raw);
    }
    if (path.startsWith("/admin")) {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      res.setHeader("X-Frame-Options", "DENY");
      const auth = Buffer.from(
          (req.headers.authorization || "").slice(6),
          "base64",
        ).toString(),
        basicName = auth.split(":")[0],
        password =
          basicName === env.ADMIN_USER
            ? env.ADMIN_PASSWORD
            : basicName === env.VIEWER_USER
              ? env.VIEWER_PASSWORD
              : null,
        actor =
          commerce.current(req) ||
          (!env.RENDER &&
          !live &&
          password &&
          crypto.timingSafeEqual(hash(auth), hash(basicName + ":" + password))
            ? basicName
            : null),
        role = commerce.role(actor),
        owner = role === "Owner",
        writer = owner || role === "Editor";
      if (!role) {
        if ((env.RENDER || live) && (path === "/admin" || path === "/admin/")) {
          res.writeHead(302, { Location: "/?staff=1" });
          res.end();
          return true;
        }
        res.statusCode = 401;
        if (!env.RENDER && !live)
          res.setHeader(
            "WWW-Authenticate",
            'Basic realm="Hind Machines staff"',
          );
        return send({ error: "Staff access required" });
      }
      if (path === "/admin" || path === "/admin/") return file("admin.html");
      if (path === "/admin/globe.js") return file("globe.js");
      if (path === "/admin/earth") {
        res.setHeader("Cache-Control", "private, max-age=86400");
        return send(geography);
      }
      if (path === "/admin/live") {
        const time = Date.now(),
          day = Math.floor((time + 19800000) / 86400000) * 86400000 - 19800000;
        const sessions = sql(
          "select started,seen,cart,checkout,city from visits where started>=? or seen>=?",
        ).all(day, time - 600000);
        const prior = new Set(),
          sales = [];
        for (const o of orders().reverse()) {
          if (
            !o.reserved ||
            o.cancelled ||
            o.refunded ||
            !["paid", "cod"].includes(o.state)
          )
            continue;
          if (o.created >= day)
            sales.push({
              at: o.created,
              total: o.total,
              city: cityOf(o.address?.city),
              returning: prior.has(o.owner),
              items: o.lines.map((l) => [l.name || l.sku, l.price * l.q]),
            });
          if (o.owner) prior.add(o.owner);
        }
        return send({ time, day, sessions, sales });
      }
      if (path === "/admin/upload" && writer) {
        check(
          req.method === "POST" &&
            req.headers.origin === origin &&
            req.headers["content-type"] === "image/webp",
          "Invalid upload",
        );
        let total = 0;
        const chunks = [];
        for await (const chunk of req) {
          total += chunk.length;
          check(total <= 4 * 1024 * 1024, "Compressed image exceeds 4 MB");
          chunks.push(chunk);
        }
        const raw = Buffer.concat(chunks);
        check(
          total >= 32 &&
            raw.toString("latin1", 0, 4) === "RIFF" &&
            raw.readUInt32LE(4) === total - 8 &&
            raw.toString("latin1", 8, 12) === "WEBP",
          "Invalid WebP image",
        );
        let data;
        for (let pos = 12; pos + 8 <= total; ) {
          const length = raw.readUInt32LE(pos + 4),
            end = pos + 8 + length;
          check(end <= total, "Invalid WebP chunk");
          if (raw.toString("latin1", pos, pos + 4) === "VP8 ") {
            check(
              length >= 10 &&
                raw.toString("hex", pos + 11, pos + 14) === "9d012a",
              "Invalid WebP frame",
            );
            data = Buffer.alloc(20 + length + (length % 2));
            raw.copy(data, 0, 0, 12);
            raw.copy(data, 12, pos, end);
            data.writeUInt32LE(data.length - 8, 4);
            break;
          }
          pos = end + (length % 2);
        }
        check(data, "Use a still image in a WebP-compatible browser");
        const width = data.readUInt16LE(26) & 16383,
          height = data.readUInt16LE(28) & 16383;
        check(
          width && height && width <= 3000 && height <= 3000,
          "Image dimensions exceed the limit",
        );
        const digest = crypto.createHash("sha256").update(data).digest("hex");
        const old = sql("select name from uploads where digest=?").get(digest);
        if (old) return send(old);
        const slug = (req.headers["x-file-name"] || "image")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 55);
        const name = "upload-" + slug + "-" + digest.slice(0, 10);
        tx(() => {
          sql("insert into uploads values(?,?,?,?)").run(
            name,
            digest,
            data,
            now(),
          );
          audit(actor, "Upload image", name, width + " × " + height);
        });
        uploads.add(name);
        images.unshift(name);
        return send({ name });
      }
      if (path.startsWith("/admin/images/") && images.includes(path.slice(14)))
        return photo(path.slice(14));
      if (path === "/admin/invoice" && req.method === "POST") {
        const b = await body();
        const o = get("order:" + b.id);
        check(o);
        return send(commerce.receipt(o));
      }
      if (path === "/admin/app.js") return file("admin.js");
      if (path === "/admin/data") {
        if (req.headers["x-admin-open"] === "1")
          audit(
            actor,
            "Opened admin",
            "Staff access",
            writer ? "Administrator" : "Viewer",
          );
        const s = read();
        s.cards.forEach((r) => delete r.hash);
        return send({
          ...s,
          fields,
          images,
          uploads: [...uploads].reverse(),
          originals: aliases,
          orders: orders().map(({ signature, ...o }) => o),
          customers: sql("select id,name,email,phone from users").all(),
          events: sql(
            "select * from activity order by rowid desc limit 20000",
          ).all(),
          history: sql("select * from history order by rowid desc").all(),
          staff: [
            {
              name: actor,
              role,
              access: "Active",
            },
            ...(owner
              ? commerce
                  .accounts()
                  .map((a) => ({
                    name: a.name,
                    role: a.role,
                    access: a.disabled ? "Suspended" : "Active",
                  }))
              : []),
            ...(owner && env.VIEWER_USER && env.VIEWER_PASSWORD
              ? [
                  {
                    name: env.VIEWER_USER,
                    role: "Viewer",
                    access: get("viewerDisabled") ? "Suspended" : "Active",
                  },
                ]
              : []),
          ],
          actor,
          owner,
          preview,
          writer,
          live,
          at: now(),
        });
      }
      if (path === "/admin/change" && writer) {
        const b = await body();
        if (!owner)
          check(
            !["staff", "preferences"].includes(b.type) &&
              !["Refund", "Collect"].includes(b.action),
            "Owner permission required",
          );
        if (b.type === "staff") {
          if (b.name !== env.VIEWER_USER || !env.VIEWER_USER) {
            await commerce.staff(b, actor, audit);
            return send({ ok: true });
          }
          check(
            env.VIEWER_USER &&
              b.name === env.VIEWER_USER &&
              typeof b.disabled === "boolean",
          );
          tx(() => {
            set("viewerDisabled", b.disabled);
            audit(
              actor,
              b.disabled ? "Suspend viewer" : "Restore viewer",
              b.name,
            );
          });
          return send({ ok: true });
        }
        if (b.type === "bulk") {
          check(
            ["pages", "products"].includes(b.target) &&
              Array.isArray(b.ids) &&
              b.ids.length > 0 &&
              b.ids.length <= 50 &&
              typeof b.publish === "boolean",
          );
          tx(() => {
            const s = read();
            for (const id of b.ids) {
              const item = find(s[b.target], id);
              if (b.target === "products") item.hidden = !b.publish;
              else item.published = b.publish;
              audit(
                actor,
                b.target + (b.publish ? " published" : " unpublished"),
                id,
              );
            }
            save(s);
          });
          return send({ ok: true });
        }
        if (b.type === "orders" && b.action === "Refund") {
          const o = get("order:" + b.id);
          if (o?.rid && !o.refunded) {
            check(o.state === "paid" && o.payment && !o.cancelled);
            const url =
              "https://api.razorpay.com/v1/payments/" +
              encodeURIComponent(o.payment) +
              "/refund";
            const headers = {
              Authorization:
                "Basic " +
                Buffer.from(
                  env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET,
                ).toString("base64"),
              "Content-Type": "application/json",
              "X-Refund-Idempotency": "hm-refund-" + o.id,
            };
            const response = await fetch(
              o.refundId ? url + "s/" + encodeURIComponent(o.refundId) : url,
              {
                headers,
                signal: AbortSignal.timeout(12000),
                ...(!o.refundId
                  ? {
                      method: "POST",
                      body: JSON.stringify({
                        amount: o.total * 100,
                        receipt: "hm-" + o.id,
                      }),
                    }
                  : {}),
              },
            );
            check(response.ok, "Check refund in Razorpay before retrying");
            const r = await response.json();
            check(r.payment_id === o.payment && r.amount === o.total * 100);
            const current = get("order:" + o.id);
            current.refundStatus = r.status;
            current.refundId = r.id;
            set("order:" + o.id, current);
            audit(actor, "Refund " + r.status, o.id);
            check(
              r.status === "processed",
              "Refund " + r.status + ". Use Refund again to check status.",
            );
          }
        }
        return send(tx(() => change(b, actor)));
      }
      if (
        /^\/admin\/\d+\.webp$/.test(path) &&
        read().products.some((p) => p.id === Number(path.slice(7, -5)))
      )
        return photo(
          read()
            .products.find((p) => p.id === Number(path.slice(7, -5)))
            ?.image.slice(7, -5) || resolveImage(path.slice(7, -5)),
        );
      res.statusCode = 403;
      return send({ error: "Forbidden" });
    }
    if (path === "/delivery-route.png" && req.method === "GET")
      return send(fs.readFileSync("delivery-route.png"), "image/png");
    if (path === "/health") return send({ ok: !!read() });
    if (path === "/event") {
      const b = await body();
      check(["visit", "cart", "checkout", "pulse"].includes(b.kind));
      const time = Date.now(),
        sid =
          req.headers.cookie?.match(
            /(?:^|; )hm_visit=([0-9a-f]{48})(?:;|$)/,
          )?.[1] || token();
      res.setHeader(
        "Set-Cookie",
        "hm_visit=" +
          sid +
          "; Path=/; Max-Age=1800; SameSite=Lax; HttpOnly" +
          (live ? "; Secure" : ""),
      );
      const city = env.TRUSTED_CITY_HEADER
        ? cityOf(req.headers[env.TRUSTED_CITY_HEADER.toLowerCase()])
        : "";
      sql("delete from visits where seen<?").run(time - 90000000);
      sql(
        "insert into visits values(?,?,?,?,?,?) on conflict(sid) do update set seen=excluded.seen,cart=coalesce(excluded.cart,cart),checkout=coalesce(excluded.checkout,checkout),city=excluded.city",
      ).run(
        sid,
        time,
        time,
        b.kind === "cart" ? time : null,
        b.kind === "checkout" ? time : null,
        city,
      );
      if (b.kind === "pulse") return send({});
      event(b.kind, /^[\w-]{1,60}$/.test(b.source || "") ? b.source : "");
      return send({});
    }
    if (req.method !== "GET") return false;
    if (
      ["quote", "request-quote"].includes(params.get("topic")) ||
      /quote/i.test(path + params.get("page"))
    )
      return redirect();
    if (
      [
        "/experience.js",
        "/style.css",
        "/base.css",
        "/store.js",
        "/slides.js",
      ].includes(path)
    )
      return file(path.slice(1));
    const s = read(),
      allowed = (id) =>
        !id || s.products.some((p) => !p.hidden && String(p.id) === String(id));
    const imageAllowed = (name) =>
      images.includes(name) &&
      allowed(imageOwner.get(name)) &&
      (!uploads.has(name) ||
        s.products.some((p) => !p.hidden && p.photos?.includes(name)) ||
        s.slides.some(
          (x) => x.image === name && !x.disabled && allowed(x.product),
        ) ||
        s.preferences.some((x) => x.image === name));
    if (
      path.startsWith("/media/") &&
      path.endsWith(".webp") &&
      imageAllowed(resolveImage(path.slice(7, -5)))
    )
      return photo(resolveImage(path.slice(7, -5)));
    const esc = (x) =>
      String(x)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll('"', "&quot;");
    if (path.startsWith("/pages/")) {
      const p = s.pages.find((p) => p.published && p.slug === path.slice(7));
      if (p)
        return send(
          `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><main style="max-width:720px;margin:8vh auto;padding:24px;font:18px/1.65 system-ui;white-space:pre-wrap"><a href="/" style="color:#c00">HIND MACHINES</a><h1>${esc(p.title)}</h1>${esc(p.body)}</main>`,
          "text/html",
        );
    }
    if (path !== "/" && path !== "/index.html") {
      res.statusCode = 404;
      return send({ error: "Not found" });
    }
    if (!allowed(params.get("item"))) return redirect();
    const products = s.products
      .filter((p) => !p.hidden)
      .map(({ stockBySite, hidden, ...p }) => {
        if (!p.price) {
          p.stock = p.availability = "Unavailable";
          p.dispatch = "Price unavailable";
        }
        if (p.price) {
          if (!p.dispatch || p.dispatch.includes("on request"))
            p.dispatch = "Available";
          p.limit = stockBySite.Main || 0;
          p.availability = p.stock = p.limit ? "In Stock" : "Out of Stock";
          if (!p.limit) {
            p.dispatch = "Out of stock";
            p.price = null;
          }
        }
        if (p.oldPrice && p.price) {
          if (p.oldPrice <= p.price) {
            p.oldPrice = null;
            p.discount = "";
          } else
            p.discount = Math.round(100 * (1 - p.price / p.oldPrice)) + "% off";
        }
        if (p.variant) p.name += " · " + p.variant;
        return p;
      });
    const slides = s.slides
      .filter((x) => !x.disabled && allowed(x.product) && imageAllowed(x.image))
      .sort((a, b) => a.position - b.position);
    const pref = s.preferences[0];
    return send(
      html
        .replaceAll(
          "support@hindmachines.com",
          () => pref.supportEmail || "support@hindmachines.com",
        )
        .replaceAll("https://wa.me/919876543210", () =>
          pref.whatsapp
            ? "https://wa.me/" + pref.whatsapp
            : "?page=help#contact",
        )
        .replaceAll(
          "WhatsApp, prototype contact",
          pref.whatsapp ? "WhatsApp" : "Contact support",
        )
        .replaceAll(
          "Prototype contact. Confirm the business number before sharing details.",
          pref.whatsapp ? "WhatsApp" : "WhatsApp is not configured",
        )
        .replaceAll(
          "<small>(prototype contact)</small>",
          pref.whatsapp ? "" : "<small>(unavailable)</small>",
        )
        .replaceAll(
          "<p>The WhatsApp number, sales email and address below are prototype details pending confirmation.</p>",
          "",
        )
        .replaceAll("<p>Prototype details, pending confirmation</p>", "")
        .replaceAll(
          "+91 98765 43210<br>sales@hindmachines.in<br>123 GS Road, Guwahati, Assam 781005",
          () =>
            [
              pref.whatsapp ? "+" + pref.whatsapp : "",
              pref.salesEmail,
              pref.businessAddress,
            ]
              .filter(Boolean)
              .map(esc)
              .join("<br>") ||
            "Contact support for sales and delivery enquiries.",
        )
        .replace(
          /<title>.*?<\/title>/,
          () =>
            `<title>${esc(pref.title)}</title><meta name="description" content="${esc(pref.description)}"><meta property="og:image" content="${origin}/media/${imageAllowed(pref.image) ? pref.image : "hind-tractor-sunrise"}.webp">`,
        )
        .replace("__CATALOG__", () =>
          JSON.stringify({
            products,
            supportEmail: pref.supportEmail || "support@hindmachines.com",
            slides,
            pages: s.pages
              .filter((x) => x.published)
              .map(({ slug, title }) => ({ slug, title })),
          }).replaceAll("<", "\\u003c"),
        ),
      "text/html",
    );
  }
  return {
    commit,
    route: (req, res) => context.run(device(req), () => route(req, res)),
    inventory,
    discount,
  };
};
