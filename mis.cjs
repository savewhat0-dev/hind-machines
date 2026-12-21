const { portal } = require("./staff-config.cjs");
const interfaceAssets = require("./src");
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
  delivery,
  commerce,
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
    save = (s) => {
      set("operations", s);
      publicSnapshot = null;
    };
  let publicSnapshot;
  for (const p of seed) {
    p.stockBySite.Main = 0;
    p.rating = null;
    p.reviews = 0;
    p.dispatch = "";
  }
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
      discounts: [],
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
  // One-time import for original SKUs only. Preserve merchant overrides and later edits.
  if(!get("catalog-pricing-v1")){
    for(const p of initial.products){
      const original=seed.find(x=>x.id===p.id && x.sku===p.sku);
      if(!original)continue;
      if(!p.price && p.name===original.name)p.price=original.price;
      p.backorder??=true;
    }
    save(initial);set("catalog-pricing-v1",true);
  }
  for (const key of ["expenses", "support", "couriers"]) initial[key] ??= [];
  for (const p of initial.products)
    p.image = "/media/" + resolveImage(p.image.slice(7, -5)) + ".webp";
  for (const record of [...initial.slides, ...initial.preferences])
    record.image = resolveImage(record.image);
  save(initial);
  const orders = () =>
    sql("select v from kv where k glob 'order:*'")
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
  function staffCity(req) {
    const value =
      env.TRUSTED_CITY_HEADER &&
      req.headers[env.TRUSTED_CITY_HEADER.toLowerCase()];
    return (typeof value === "string" && cityOf(value)) || "Unavailable";
  }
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
      portal &&
      req.url.startsWith(portal + "/") &&
      /^[a-zA-Z0-9 ._-]{1,40}$/.test(label)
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
  const listed = (p) => !p.hidden;
  const priced = (p) => listed(p) && Number.isSafeInteger(p.price) && p.price > 0;
  const inventory = () =>
    Object.fromEntries(
      read()
        .products.filter(priced)
        .map((p) => [
          p.id,
          {
            price: p.price,
            variant: p.variant,
            backorder:p.backorder===true,stock: p.stockBySite.Main || 0,
          },
        ]),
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
  db.exec(
    "create table if not exists visitor_context(sid text primary key,screen text,device text,source text,ordered integer); create index if not exists visits_seen on visits(seen)",
  );
  const geography = require("./earth.json");
  const stateNames = new Map(
    require("./regions.json")
      .slice(0, 36)
      .map(([label]) => [label.slice(0, -7).toLowerCase(), label.slice(0, -7)]),
  );
  const stateName = (s) => stateNames.get(String(s).trim().toLowerCase()) || "";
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
      let costsKnown=true, goodsCost=0;
      for (const l of o.lines) {
        const p = find(s.products, l.id);
        check(priced(p) && p.price === l.price, "Product changed");
        Object.assign(l, {
          sku: p.sku,
          name: p.name,
          variant: p.variant || "",
          hsn: p.hsn || "",
          tax: p.tax ?? "",
        });
        if(p.unitCost==null || p.unitCost==="")costsKnown=false;else goodsCost+=p.unitCost*l.q;
        if(l.backorder){
          check(p.backorder===true && !p.stockBySite.Main,"Stock changed. Review your cart.");
          o.awaitingStock=true;
        }else move(s,p.sku,"Main",-l.q,actor,o.id);
      }
      o.goodsCost=costsKnown?goodsCost:null;
      o.logisticsCost=s.preferences[0].defaultFreight??null;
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
  const notify = require("./notifications.cjs")(sql);
  const commit = (o, visitor) =>
    tx(() => {
      const s = read();
      if (o.method === "cod")
        check(!get("order:" + o.id), "Already ordered. Check My Hub.");
      writeOrder(s, o, "Checkout");
      if (o.method === "cod") {
        notify(o, o.review === "Pending" ? "Received" : "Confirmed");
        if (visitor)
          sql("update visitor_context set ordered=? where sid=?").run(
            Date.now(),
            visitor,
          );
      }
      save(s);
    });
  const fields = {
    products:
      "name brand price oldPrice unitCost backorder variant category collection hidden fuel dispatch hsn tax",
    collections: "name description",
    drafts: "name phone address sku quantity",
    purchases: "supplier sku quantity site",
    transfers: "sku quantity site destination",
    cards: "amount",
    segments: "name city minimumOrders minimumSpend since",
    expenses: "name amount incurred category",
    support: "name reference body status",
    couriers: "name contact",
    campaigns: "name source",
    discounts: "code amount start end limit sku collection disabled",
    pages: "title slug body published",
    preferences:
      "title description image supportEmail salesEmail whatsapp businessAddress legalName gstin sellerState defaultFreight",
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
      if (o.review === "Pending") {
        check(["Accept", "Deny", "Cancel", "Save costs"].includes(action), "Accept the order before dispatch.");
      }
      if (action === "Accept" || action === "Deny") {
        check(o.method === "cod" && o.state === "cod" && o.review === "Pending" &&
          o.fulfilment === "Unfulfilled" && !o.tracking && !o.automated && !o.refunded,
          "This order is no longer pending review.");
        o.reviewedAt = Date.now();
        o.reviewedBy = actor;
        if (action === "Accept") {
          o.review = "Accepted";
        } else {
          const reason = typeof a.denialReason === "string" ? a.denialReason.trim() : "";
          check(reason.length >= 3 && reason.length <= 250 && !/[<>]/.test(reason),
            "Enter a customer-facing reason of 3 to 250 characters.");
          o.review = "Denied";
          o.denialReason = reason;
          o.fulfilment = "Denied";
          o.cancelled = true;
          o.awaitingStock = false;
          for (const line of o.lines) {
            if (!line.backorder) move(s, line.sku, "Main", line.q, actor, id);
          }
        }
      } else if(action==="Save costs"){
        for(const k of ["goodsCost","logisticsCost","otherCost"])o[k]=a[k]===""||a[k]==null?null:int(a[k],0);
      }else if (
        [
          "Return",
          "Exchange",
          "Receive return",
          "Receive exchange",
          "RTO",
          "Receive RTO",
          "Exception",
          "Resolve",
        ].includes(action)
      ) {
        check(!o.refunded);
        if (action === "Exception") {
          check(o.fulfilment === "Dispatched" && a.reason);
          o.exception = String(a.reason).slice(0, 200);
        } else if (action === "Resolve") {
          check(o.exception);
          delete o.exception;
        } else if (action.startsWith("Receive")) {
          check(
            o.reverse &&
              action.toLowerCase() === "receive " + o.reverse.toLowerCase() &&
              !o.receivedAt,
          );
          for (const l of o.lines) move(s, l.sku, "Main", l.q, actor, id);
          o.receivedAt = Date.now();
          o.fulfilment = o.reverse + " received";
          if (o.reverse === "RTO") o.cancelled = true;
        } else {
          check(
            !o.reverse &&
              a.reason &&
              (action === "RTO"
                ? o.fulfilment === "Dispatched" && o.state === "cod"
                : o.fulfilment === "Delivered" && o.state === "paid"),
            "Provide a reason and verify delivery and payment.",
          );
          o.reverse = action;
          o.reason = String(a.reason).slice(0, 200);
          o.fulfilment = action + " in transit";
          delete o.exception;
        }
      } else if (action === "Collect COD" || action === "Settle COD") {
        check(
          o.method === "cod" &&
            (o.fulfilment === "Delivered" || o.collectedAt) &&
            !o.refunded &&
            typeof a.reference === "string" &&
            a.reference.trim().length >= 3 &&
            a.reference.length < 100,
          "Delivery and a collection or remittance reference are required.",
        );
        if (action === "Collect COD") {
          check(o.state === "cod" && !o.collectedAt);
          o.state = "paid";
          o.collectedAt = Date.now();
          o.collectedBy = actor;
          o.collectionRef = a.reference;
        } else {
          check(o.collectedAt && !o.settledAt);
          o.settledAt = Date.now();
          o.settledBy = actor;
          o.settlementRef = a.reference;
        }
      } else if (action === "Collect") {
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
        o.awaitingStock = false;
        if (o.review === "Pending") o.review = "Cancelled";
        for (const l of o.lines) if(!l.backorder)move(s, l.sku, "Main", l.q, actor, id);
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
          !o.reverse &&
            !o.refundId &&
            !o.refunded &&
            ["cod", "paid"].includes(o.state) &&
            ["Dispatch", "Deliver", "Tracking"].includes(action),
        );
        if (action === "Deliver") {
          check(o.fulfilment === "Dispatched");
          o.deliveredAt = Date.now();
          o.fulfilment = "Delivered";
        } else {
          check(
            typeof a.tracking === "string" &&
              a.tracking.trim() &&
              o.fulfilment !== "Delivered",
          );
          check(a.tracking.trim().length <= 150, "Tracking reference is too long.");
          o.tracking = a.tracking.trim();
          if(action==="Dispatch"){
            if(o.awaitingStock){
              for(const l of o.lines)if(l.backorder)move(s,l.sku,"Main",-l.q,actor,id);
              o.awaitingStock=false;
            }
            check(o.fulfilment === "Unfulfilled", "This order has already shipped.");
            o.dispatchedAt = Date.now();
            o.fulfilment = "Dispatched";
          }
        }
      }
      set("order:" + id, o);
      audit(actor, action, id, o.fulfilment);
      if (!["Save costs", "Settle COD", "Exception", "Resolve"].includes(action)) notify(o, action);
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
          check([true,false,""].includes(r.backorder),"Check backorder setting.");
          r.backorder=r.backorder===true;
          r.unitCost=r.unitCost===""?null:int(r.unitCost,0);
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
        if (type === "expenses")
          check(
            r.name && /^\d{4}-\d\d-\d\d$/.test(r.incurred),
            "Provide a description and date (YYYY-MM-DD)",
          );
        if (type === "support" || type === "couriers") check(r.name);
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
          r.defaultFreight=r.defaultFreight===""?null:int(r.defaultFreight,0);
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
  const publicAssets = new Map();
  for (const name of ["experience.js", "glass.css", "style.css", "base.css", "store.js", "slides.js"]) {
    const bytes = interfaceAssets.get(name) ?? fs.readFileSync(name);
    publicAssets.set("/" + name, {
      bytes,
      gzip: require("node:zlib").gzipSync(bytes),
      tag: 'W/"' + hash(bytes).toString("hex") + '"',
      mime: name.endsWith(".css") ? "text/css" : "text/javascript"
    });
  }

  async function route(req, res) {
    const url = new URL(req.url, origin),
      privatePath =
        !!portal &&
        (url.pathname === portal || url.pathname.startsWith(portal + "/")),
      path = privatePath
        ? "/admin" + url.pathname.slice(portal.length)
        : url.pathname,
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
    if (
      !privatePath &&
      (/^\/admin(?:\/|$)/.test(url.pathname) ||
        url.pathname.startsWith("/workspace-"))
    ) {
      res.statusCode = 404;
      return send({ error: "Not found" });
    }
    const file = (name) =>
      send(
        privatePath && /\.(?:html|js)$/.test(name)
          ? (interfaceAssets.get(name) ?? fs.readFileSync(name))
              .toString("utf8")
              .replaceAll("/admin", portal)
          : (interfaceAssets.get(name) ?? fs.readFileSync(name)),
        name.endsWith(".css")
          ? "text/css"
          : name.endsWith(".js")
            ? "text/javascript"
            : name.endsWith(".webp")
              ? "image/webp"
              : "text/html",
      );
    function photo(name) {
      res.setHeader("Cache-Control", "private, max-age=1800");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (!uploads.has(name)) {
        const filename = "media/" + name + ".webp";
        const stat = fs.statSync(filename);
        const tag = 'W/"' + stat.size + '-' + Math.trunc(stat.mtimeMs) + '"';
        res.setHeader("ETag", tag);
        res.setHeader("Cache-Control", "private, no-cache");
        if (req.headers["if-none-match"] === tag) {
          res.writeHead(304);
          res.end();
          return true;
        }
        res.setHeader("Content-Type", "image/webp");
        res.setHeader("Content-Length", stat.size);
        const stream = fs.createReadStream(filename);
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        stream.pipe(res);
        return true;
      }
      return send(
        Buffer.from(
          sql("select bytes from uploads where name=?").get(name).bytes,
        ),
        "image/webp",
      );
    }
    async function body() {
      check(req.method === "POST");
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
    if (privatePath) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      res.setHeader("X-Frame-Options", "DENY");
      if (path === "/admin/login" && req.method === "GET")
        return file("login.html");
      if (path === "/admin/login.js") return file("login.js");
      if (path === "/admin/accept") {
        await commerce.accept(await body(), audit);
        return send({ ok: true });
      }
      if (path === "/admin/sign-in")
        return send(
          await commerce.login(
            req,
            res,
            await body(),
            device(req),
            staffCity(req),
          ),
        );
      const actor = commerce.current(req),
        role = commerce.role(actor),
        owner = role === "Owner",
        writer =
          owner ||
          [
            "Administrator",
            "Store Manager",
            "Editor",
            "Delivery Manager",
            "Customer Support",
          ].includes(role) ||
          [
            "Inventory Manager",
            "Order Manager",
            "Marketing Manager",
            "Finance Manager",
          ].includes(role);
      if (!role) {
        if (path === "/admin" || path === "/admin/") {
          res.writeHead(302, { Location: portal + "/login" });
          res.end();
          return true;
        }
        res.statusCode = 401;
        return send({ error: "Staff access required" });
      }
      if (path === "/admin/logout") {
        const b = await body();
        commerce.logout(req, res, b.all === true);
        return send({ ok: true });
      }
      if (path === "/admin/delivery-settings") {
        check(owner, "Only the owner can edit delivery settings.");
        const request = await body();
        check(commerce.current(req) === actor && commerce.role(actor) === "Owner");
        delivery.change(request, saveSettings => tx(() => {
          saveSettings();
          audit(actor, "Delivery " + request.action, request.original || request.pin || "COD",
            request.action === "toggle" ? (request.enabled ? "Enabled" : "Paused") :
            request.action === "save" ? request.pin + " · " + request.states.join(", ") : "Removed");
        }));
        return send(delivery.details());
      }
      if (path === "/admin/retry-notifications") {
        check(owner);
        await body();
        check(commerce.current(req) === actor && commerce.role(actor) === "Owner");
        check(env.NOTIFY_URL?.startsWith("https://") && env.NOTIFY_TOKEN);
        const count = tx(() => {
          const result = sql("UPDATE outbox SET attempts=0 WHERE attempts>=8").run();
          audit(actor, "Retried notifications", String(result.changes));
          return result.changes;
        });
        return send({ count });
      }
      if (path === "/admin/feed") {
        check(owner);
        return send(
          sql(
            "select rowid as eventId,* from history order by rowid desc limit 2000",
          ).all(),
        );
      }
      if (path === "/admin/presence")
        return send(commerce.presence(req, await body()));
      const allowedModules = {
        Analyst: ["dashboard", "reports", "live"],
        "Delivery Manager": ["orders", "shipments", "deliveries"],
        "Store Manager": [
          "orders",
          "drafts",
          "products",
          "customers",
          "collections",
          "inventory",
          "purchases",
          "transfers",
          "hidden",
          "variants",
        ],
        "Inventory Manager": [
          "products",
          "hidden",
          "inventory",
          "purchases",
          "transfers",
          "collections",
        ],
        "Order Manager": ["orders", "drafts", "products"],
        "Marketing Manager": [
          "slides",
          "pages",
          "campaigns",
          "discounts",
          "products",
        ],
        "Customer Support": ["customers", "orders", "support"],
        "Finance Manager": [
          "orders",
          "reports",
          "dashboard",
          "cod",
          "finance",
          "expenses",
          "profit",
          "taxes",
        ],
      }[role];
      const canSee = (t) =>
        (owner ||
          ![
            "customers",
            "drafts",
            "support",
            "returns",
            "shipments",
            "deliveries",
            "history",
          ].includes(t)) &&
        (!allowedModules || allowedModules.includes(t));
      const canWrite = (t) =>
        writer &&
        canSee(t) &&
        (!(role === "Marketing Manager" || role === "Order Manager") ||
          t !== "products");
      if (path === "/admin/export") {
        const report = await body();
        check(writer && canSee(report.page) && /^[a-z]+$/.test(report.page));
        audit(actor, "Exported report", report.page);
        return send({ ok: true });
      }
      if (path === "/admin/geography.js") return file("geography.js");
      if (path === "/admin/regions") {
        check(canSee("live"));
        res.setHeader("Cache-Control", "private, max-age=86400");
        return send(require("./regions.json"));
      }
      if (path === "/admin/operations.js") return file("operations.js");
      if (path === "/admin" || path === "/admin/") return file("admin.html");
      if (path === "/admin/globe.js") return file("globe.js");
      if (path === "/admin/earth") {
        check(canSee("live"));
        res.setHeader("Cache-Control", "private, max-age=86400");
        return send(geography);
      }
      if (path === "/admin/live") {
        check(canSee("live"));
        const time = Date.now(),
          day = Math.floor((time + 19800000) / 86400000) * 86400000 - 19800000;
        const sessions = sql(
          "select started,seen,cart,checkout,city,screen,device,source,ordered from visits left join visitor_context using(sid) where started>=? or seen>=?",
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
              state: stateName(o.address?.state),
              cod: o.method === "cod",
              pending: o.fulfilment !== "Delivered",
              returning: prior.has(o.owner),
              items: o.lines.map((l) => [l.name || l.sku, l.price * l.q]),
            });
          if (o.owner) prior.add(o.owner);
        }
        return send({ time, day, sessions, sales });
      }
      if (
        path === "/admin/upload" &&
        (canWrite("products") || canWrite("slides"))
      ) {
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
        for (let pos = 12; pos + 8 <= total;) {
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
        check(owner && canSee("orders"));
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
        const orderRows = owner || canSee("orders") || canSee("inventory") || role === "Analyst" ? orders() : [];
        const committed = new Map();
        if (canSee("inventory")) {
          for (const order of orderRows) {
            if (order.cancelled || order.refunded || !order.awaitingStock) continue;
            for (const line of order.lines || []) {
              if (line.backorder) committed.set(line.sku, (committed.get(line.sku) || 0) + Number(line.q));
            }
          }
        }
        for (const k of Object.keys(s)) if (!canSee(k)) s[k] = [];
        s.cards.forEach((r) => delete r.hash);
        return send({
          ...s,
          fields,
          backorderUnits: Object.fromEntries(committed),
          images,
          uploads: [...uploads].reverse(),
          originals: aliases,
          timezone: env.REPORT_TIMEZONE || "Asia/Kolkata",
          delivery: owner ? delivery.details() : null,
          maintenance: owner ? {
            lastBackup: get("backup:last"),
            backupFailed: get("backup:failed"),
            ...sql("SELECT count(*) FILTER (WHERE attempts < 8) AS queued, count(*) FILTER (WHERE attempts >= 8) AS failed FROM outbox").get()
          } : null,
          integrations: owner
            ? {
                Google: !!env.GOOGLE_CLIENT_ID,
                "Mobile OTP":require("./phone-login.cjs").ready,
                "Email codes": require("./email-codes.cjs").configured,
                Notifications: !!(env.NOTIFY_URL && env.NOTIFY_TOKEN),
                Shipping: !!(env.SHIPPING_URL && env.SHIPPING_TOKEN),
                "COD checkout": delivery.status().ordering,
              }
            : {},
          active: canSee("live")
            ? sql("select count(*) n from visits where seen>?").get(
                Date.now() - 300000,
              ).n
            : null,
          financials: (owner||role==="Finance Manager") ? require("./financials.cjs")(orderRows, s.expenses):null,
          allowedModules,
          role,
          sessions: owner ? commerce.sessions() : [],
          orders: (!owner && (canSee("orders") || role === "Analyst")
            ? orderRows.map(
                ({
                  goodsCost, logisticsCost, otherCost, awaitingStock, collectedAt, settledAt, review, denialReason,
                  created,
                  total,
                  state,
                  method,
                  reserved,
                  cancelled,
                  refunded,
                  fulfilment,
                  lines,
                  id,
                }) => ({
                  created,
                  total,
                  state,
                  method,
                  reserved,
                  cancelled,
                  refunded,
                  fulfilment,
                  lines,
                  id,
                  awaitingStock, collectedAt, settledAt, review, denialReason,
                  ...(role === "Finance Manager" ? { goodsCost, logisticsCost, otherCost } : {}),
                  address: {},
                }),
              )
            : canSee("orders")
              ? orderRows
              : []
          ).map(({ signature, ...o }) => o),
          customers:
            owner && canSee("customers")
              ? sql("select id,name,email,phone from users").all()
              : [],
          events: !canSee("dashboard")
            ? []
            : sql(
                "select * from activity order by rowid desc limit 20000",
              ).all(),
          history: !canSee("history")
            ? []
            : sql(
                "select rowid as eventId,* from history order by rowid desc limit 2000",
              ).all(),
          staff: [
            {
              name: actor,
              role,
              access: "Active",
            },
            ...(owner
              ? commerce.accounts().map((a) => ({
                  name: a.name,
                  employee: a.employee,
                  fullName: a.fullName,
                  designation: a.designation,
                  email: a.email,
                  department: a.department,
                  joined: a.joined,
                  role: a.role,
                  inviteExpires: a.invite ? new Date(a.expires).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : undefined,
                  access: a.invite
                    ? (a.expires <= Date.now() ? "Expired" : "Invited")
                    : a.disabled
                      ? "Suspended"
                      : "Active",
                }))
              : []),
          ],
          actor,
          owner,
          writer,
          live,
          at: now(),
        });
      }
      if (path === "/admin/change" && writer) {
        const b = await body();
        check(commerce.current(req) === actor && commerce.role(actor) === role, "Session changed. Sign in again.");
        check(
          canWrite(b.type === "bulk" ? b.target : b.type),
          "Permission denied",
        );
        if (["Accept", "Deny"].includes(b.action))
          check(b.type === "orders" && (owner || ["Administrator", "Store Manager", "Order Manager"].includes(role)),
            "Order approval permission required.");
        if (role === "Customer Support") check(b.type === "support");
        if (role === "Delivery Manager")
          check(
            b.type === "orders" &&
              ["Tracking", "Dispatch", "Deliver"].includes(b.action),
          );
        if (role === "Finance Manager")
          check(
            b.type === "expenses" ||
              (b.type === "orders" &&
                ["Save costs","Collect COD", "Settle COD"].includes(b.action)),
          );
        if (["Save costs","Collect COD", "Settle COD"].includes(b.action))
          check(owner || role === "Finance Manager");
        if (!owner)
          check(
            !["staff", "preferences"].includes(b.type) &&
              !["Refund", "Collect"].includes(b.action),
            "Owner permission required",
          );
        if (b.type === "staff") {
          await commerce.staff(b, actor, audit);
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
    if (path === "/hind-machines-logo.png") {
      res.setHeader("Cache-Control", "public, max-age=86400");
      return send(fs.readFileSync("hind-machines-logo.png"), "image/png");
    }
    if (path === "/delivery-route.png" && req.method === "GET")
      return send(fs.readFileSync("delivery-route.png"), "image/png");
    if (path === "/health") return send({ ok: !!sql("SELECT 1 FROM kv WHERE k='operations'").get() });
    if (path === "/event") {
      if (req.headers.dnt === "1" || req.headers["sec-gpc"] === "1")
        return send({});
      const b = await body();
      check(["visit", "cart", "checkout", "pulse", "forget"].includes(b.kind));
      const time = Date.now(),
        sid =
          req.headers.cookie?.match(
            /(?:^|; )hm_visit=([0-9a-f]{48})(?:;|$)/,
          )?.[1] || token();
      if (b.kind === "forget") {
        sql("delete from visits where sid=?").run(sid);
        sql("delete from visitor_context where sid=?").run(sid);
        res.setHeader("Set-Cookie", "hm_visit=; Path=/; HttpOnly; Max-Age=0");
        return send({});
      }
      if (b.consent !== true) return send({});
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
      const screen = ["Product", "Checkout", "Category", "Shop"].includes(
        b.screen,
      )
        ? b.screen
        : "Shop";
      const source = /^[a-zA-Z0-9_-]{1,50}$/.test(b.source || "")
        ? b.source
        : "Direct";
      sql(
        "insert into visitor_context(sid,screen,device,source) values(?,?,?,?) on conflict(sid) do update set screen=excluded.screen",
      ).run(sid, screen, device(req), source);
      sql(
        "delete from visitor_context where sid not in (select sid from visits)",
      ).run();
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
    const asset = publicAssets.get(path);
    if (asset) {
      res.setHeader("Cache-Control", "public, no-cache");
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("ETag", asset.tag);
      if (req.headers["if-none-match"] === asset.tag) {
        res.writeHead(304);
        res.end();
        return true;
      }
      const gzip = req.headers["accept-encoding"]?.split(",").some(value => value.trim() === "gzip");
      if (gzip) res.setHeader("Content-Encoding", "gzip");
      return send(gzip ? asset.gzip : asset.bytes, asset.mime);
    }
    const s = (publicSnapshot ??= read()),
      allowed = (id) =>
        !id || s.products.some((p) => listed(p) && String(p.id) === String(id));
    const imageAllowed = (name) =>
      images.includes(name) &&
      allowed(imageOwner.get(name)) &&
      (!uploads.has(name) ||
        s.products.some((p) => listed(p) && p.photos?.includes(name)) ||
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
    if (path === "/robots.txt")
      return send("User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n", "text/plain");
    if (path === "/sitemap.xml") {
      const links = ["/", "/?page=products", "/?page=help",
        ...s.products.filter(listed).map(item => "/?page=products&item=" + item.id),
        ...s.pages.filter(item => item.published).map(item => "/pages/" + item.slug)];
      return send('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        links.map(link => "<url><loc>" + esc(origin + link) + "</loc></url>").join("") + "</urlset>", "application/xml");
    }
    if (path.startsWith("/pages/")) {
      const p = s.pages.find((p) => p.published && p.slug === path.slice(7));
      if (p)
        return send(
          `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><main style="max-width:720px;margin:8vh auto;padding:24px;font:18px/1.65 system-ui;white-space:pre-wrap"><a href="/" style="color:#c00">HIND MACHINES</a><h1>${esc(p.title)}</h1>${esc(p.body)}</main>`,
          "text/html",
        );
    }
    if (path !== "/" && path !== "/login" && path !== "/index.html") {
      res.statusCode = 404;
      return send({ error: "Not found" });
    }
    if (!allowed(params.get("item"))) return redirect();
    const ratings = new Map(
      sql(
        "select item,round(avg(stars),1) as rating,count(*) as reviews from reviews group by item",
      )
        .all()
        .map((r) => [r.item, r]),
    );
    const products = s.products
      .filter(listed)
      .map(({ stockBySite, hidden, unitCost, ...p }) => {
        const stats = ratings.get(p.id);
        p.rating = stats?.rating ?? null;
        p.reviews = stats?.reviews || 0;
        if (!p.price) {
          p.stock = p.availability = "Unavailable";
          p.dispatch = "Contact us for availability";
        }
        if (p.price) {
          if (!p.dispatch || p.dispatch.includes("on request"))
            p.dispatch = "Available";
          p.limit = stockBySite.Main || 0;
          p.availability = p.stock = p.limit ? "In Stock" : "Out of Stock";
          if (!p.limit && p.backorder){p.stock=p.availability="Backorder";p.dispatch="Backorder · Ships after restock";p.limit=99;} else if (!p.limit) {
            p.dispatch = "Out of stock";
            p.displayPrice = p.price; p.price = null;
          }
        }
        if (!p.price) { p.oldPrice=null; p.discount=""; } if (p.oldPrice && p.price) {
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
    const item = products.find(p => String(p.id) === params.get("item"));
    const section = params.get("page");
    const canonical = origin + (item ? "/?page=products&item=" + item.id :
      ["products", "help"].includes(section) ? "/?page=" + section : "/");
    const title = item ? item.name + " | Hind Machines" :
      section === "products" ? "All equipment | Hind Machines" :
      section === "help" ? "Support | Hind Machines" : pref.title;
    const description = item ? [item.name, item.category, item.availability, item.dispatch].filter(Boolean).join(" · ") : pref.description;
    const image = item ? item.image : "/media/" + (imageAllowed(pref.image) ? pref.image : "hind-tractor-sunrise") + ".webp";
    const privatePage = req.url.startsWith("/my-hub/") || path === "/login" || section === "hub" || params.has("checkout") || params.has("flow");
    if (privatePage) res.setHeader("X-Robots-Tag", "noindex, nofollow");
    const metadata = '<title>' + esc(title) + '</title><meta name="description" content="' + esc(description) +
      '"><meta property="og:title" content="' + esc(title) + '"><meta property="og:image" content="' +
      esc(origin + image) + '">' + (privatePage ? "" : '<link rel="canonical" href="' + esc(canonical) + '">');

    const intro = path === "/" && !params.size ? '<dialog open class="opening" aria-hidden="true" inert><div class="ignite"><img src="/hind-machines-logo.png" alt="" width="92" height="92" fetchpriority="high"><b>HIND <span>MACHINES</span></b></div></dialog>' : "";
    return send(
      html.replace('<a class="skip"',intro+'<a class="skip"')
        .replace(
          '<body data-page="home">',
          '<body data-page="' +
            (["products", "help", "hub"].includes(params.get("page"))
              ? params.get("page")
              : "home") +
            '">',
        )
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
            metadata,
        )
        .replace('src="/media/hind-tractor-sunrise.webp"', () =>
          slides.length
            ? 'fetchpriority="high" src="/media/' +
              esc(slides[0].image) +
              '.webp"'
            : "",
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
    cancel: (id, owner) =>
      tx(() =>
        change(
          { type: "orders", action: "Cancel", key: token(), id },
          "Customer " + owner,
        ),
      ),
    route: (req, res) => context.run(device(req), () => route(req, res)),
    support(user,b){
      const key="ticket-rate:"+user.id;
      const state=read();
      if(b.message!==undefined){
        const msg=String(b.message).trim(), ref=String(b.reference||"").trim(), topic=String(b.topic||"General");
        check(msg && msg.length<=1000 && ref.length<=100 && topic.length<=50 && !/[<>]/.test(msg+ref+topic),"Check your request.");
        check(!get(key)||Date.now()-get(key)>15000,"Wait 15 seconds before sending another request.");
        state.support.unshift({id:uid(),owner:user.id,name:user.email||user.phone,reference:ref,body:topic+" · "+msg,status:"Open",created:Date.now()});
        save(state);set(key,Date.now());
      }
      return state.support.filter(t=>t.owner===user.id).slice(0,20).map(({id,status,reference,body})=>({id,status,reference,body}));
    },
    inventory,
    discount,
  };
};
