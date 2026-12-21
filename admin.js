const el = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;"),
  money = (n) =>
    "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 }),
  date = (t) =>
    new Date(t).toLocaleDateString("sv-SE", {
      timeZone: db?.timezone || "Asia/Kolkata",
    });
window.invoiceEndpoint = "/admin/invoice";
const groups = {
  Overview: "live notifications dashboard",
  Sales: "orders drafts cod returns exchanges refunds",
  Catalogue:
    "products categories hidden collections inventory variants purchases transfers cards",
  Customers: "customers segments support",
  Business: "reports finance expenses profit taxes",
  Marketing: "campaigns discounts slides pages",
  Logistics: "shipments deliveries couriers exceptions rto pins",
  Administration: "staff sessions history integrations preferences",
};
const names = {
  overview: "Home",
  returns: "Returns",
  rto: "Return to origin",
  profit: "Profit and loss",
  taxes: "Tax reports",
  exceptions: "Delivery exceptions",
  support: "Customer support",
  cod: "COD management",
  finance: "Financial overview",
  deliveries: "Delivery tracking",
  pins: "Serviceable PIN codes",
  sessions: "Active sessions",
  dashboard: "Business overview",
  sku: "SKU",
  delta: "Adjustment",
  site: "Location",
  ref: "Reference",
  reviewStatus: "Review",
  paymentStatus: "Payment status",
  committed: "Backordered",
  shortage: "Shortfall",
  quantity: "Quantity",
  at: "Date and time",
  alt: "Alternative text",
  position: "Display order",
  phone: "Phone number",
  hiddenStatus: "Status",
  staff: "Staff & roles",
  preferences: "Preferences",
  orders: "All orders",
  drafts: "Drafts",
  products: "All products",
  hidden: "Hidden machines",
  purchases: "Purchase orders",
  cards: "Gift cards",
  customers: "All customers",
  live: "Live View",
  slides: "Homepage ticker",
  history: "Activity history",
};
const label = (k) =>
  names[k] ||
  k
    .replace(/[A-Z]/g, (x) => " " + x.toLowerCase())
    .replace(/^./, (x) => x.toUpperCase());
const arrow =
  '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const btn = (title, attr = "", primary = false) =>
  `<button type="button" ${attr} class="${primary ? "primary" : ""}">${title}</button>`;
const go = (k, title = label(k)) => btn(title, 'data-go="' + k + '"');
installSidebar();
let db,
  page,
  rows,
  columns,
  type,
  report = "Sales",
  start = "",
  end = "",
  search = "",
  filter = "",
  pending = false;
const dialog = el("#editor"),
  sum = (arr, fn) => arr.reduce((v, x) => v + fn(x), 0);
// The toolbar belongs to the permanent shell, never to replaceable page content.
const toolbar = el("#tools");
let loadSequence = 0;
async function load() {
  const request = ++loadSequence;
  try {
    const res = await fetch("/admin/data", {
      headers: {
        "X-Device-Name": deviceName(),
        "X-Admin-Open": db ? "0" : "1",
      },
    });
    if (res.status === 401) return location.replace("/admin/login");
    if (!res.ok) throw Error("Could not load operations.");
    const snapshot = await res.json();
    if (request !== loadSequence) return;
    db = snapshot;
    el("#actor").textContent = (db.actor || "Staff") + " · " + (db.role || "Staff");
    db.pricedSkus = new Set(db.products.filter(product => product.price).map(product => product.sku));
    const demand = new Map(Object.entries(db.backorderUnits || {}));
    db.inventory = db.products.flatMap((p) =>
      Object.entries(p.stockBySite ?? {}).map(([site, stock]) => ({
        sku: p.sku,
        committed: site === "Main" ? demand.get(p.sku) || 0 : 0,
        shortage: Math.max(0, (site === "Main" ? demand.get(p.sku) || 0 : 0) - stock),
        status: !stock ? "Out of stock" : stock < 6 ? "Low stock" : "In stock",
        site,
        stock,
        name: p.name,
      })),
    );
    db.hidden = db.products.filter((p) => p.hidden);
    db.orders.forEach((o) => {
      o.customer = o.address?.name || o.customer || "—";
      o.date = date(o.created);
      o.reviewStatus = o.cancelled && o.review !== "Denied" ? "Cancelled" : o.review || "Existing";
      o.paymentStatus = o.cancelled
        ? "Cancelled"
        : o.refunded
          ? "Refunded"
          : o.state === "cod"
            ? "Pending collection"
            : o.settledAt
              ? "Settled"
              : o.collectedAt
                ? "Collected"
                : o.state;
    });
    db.customers.forEach((c) => {
      const list = db.orders.filter(
        (o) => o.owner === c.id && o.reserved && !o.cancelled,
      );
      Object.assign(c, {
        orderCount: list.length,
        city: list[0]?.address?.city,
        lastOrder: list[0]?.date,
        spend: sum(list, (o) => (o.refunded ? 0 : o.total)),
        orders: list.map((o) => o.id),
      });
    });
    db.segments.forEach((r) => {
      r.members = db.customers
        .filter(
          (c) =>
            (!r.city || c.city?.toLowerCase() === r.city.toLowerCase()) &&
            c.spend >= +r.minimumSpend &&
            c.orderCount >= +r.minimumOrders &&
            (!r.since || c.lastOrder >= r.since),
        )
        .map((c) => c.email);
      r.count = r.members.length;
    });
    db.campaigns.forEach(
      (r) =>
        (r.visits = db.events.filter(
          (e) => e.kind === "visit" && e.source === r.source,
        ).length),
    );
    prepareWorkspace();
    navigate();
  } catch (e) {
    if (request !== loadSequence) return;
    toolbar.hidden = true;
    window.stopEarth?.();
    document.body.classList.remove("earth");
    el("#out").innerHTML =
      "<article>" +
      esc(e.message) +
      btn("Retry", 'id="refresh"') +
      "</article>";
  }
}
function navigate() {
  el("main").scrollTop = 0;
  page = location.hash.slice(1) || "overview";
  if (!el('aside button[data-go="' + CSS.escape(page) + '"]')) page = "overview";
  if (db?.allowedModules && !db.allowedModules.includes(page))
    page = db.allowedModules[0];
  type = [
    "returns",
    "exchanges",
    "exceptions",
    "rto",
    "cod",
    "refunds",
    "shipments",
    "deliveries",
    "finance",
  ].includes(page)
    ? "orders"
    : ["hidden", "variants"].includes(page)
      ? "products"
      : page;
  filter = "";
  search = localStorage.getItem("filter:" + page) || "";
  filter = localStorage.getItem("facet:" + page) || "";
  if (small()) document.body.classList.add("fold");
  document
    .querySelectorAll("aside button")
    .forEach((b) => b.classList.toggle("active", b.dataset.go === page));
  document
    .querySelectorAll("aside details")
    .forEach((d) => (d.open = !!d.querySelector(".active")));
  if (db) render();
}
window.onhashchange = navigate;
navigate();
load();
setInterval(() => {
  if (page === "live" && !document.hidden) window.refreshEarth?.();
}, 10000);
const cols = {
  expenses: "name category incurred amount",
  couriers: "name contact",
  support: "name reference status",
  staff: "name role department email access inviteExpires",
  variants: "sku name variant price",
  orders: "id date customer reviewStatus paymentStatus fulfilment total",
  drafts: "name sku quantity order",
  products: "name sku brand category price hidden",
  hidden: "name sku category",
  inventory: "sku name site stock committed shortage status",
  collections: "name description",
  customers: "name email phone city orderCount spend",
  segments: "name count",
  campaigns: "name source visits",
  cards: "code amount balance disabled",
  purchases: "supplier sku site quantity received",
  transfers: "sku site destination quantity sent received",
  discounts: "code amount start end limit disabled",
  slides: "position title image product disabled",
  pages: "title slug published",
  preferences: "title description",
  history: "at actor device action ref detail",
  live: "at kind source",
};
const within = (t) => (!start || date(t) >= start) && (!end || date(t) <= end);
const tile = (title, value, k) =>
  `<button class="tile" data-go="${k}">${title}<strong>${esc(value)}</strong></button>`;
function render() {
  toolbar.hidden = page === "live";
  document.body.classList.toggle("earth", page === "live");
  if (page === "live") {
    updateHeader();
    window.liveEarth();
    return;
  }
  window.stopEarth?.();
  updateHeader();
  if (specialPage()) return;
  const analytics = ["overview", "dashboard", "reports"].includes(page);
  const add =
    db.writer &&
    !(
      ["Marketing Manager", "Order Manager"].includes(db.role) &&
      type === "products"
    ) &&
    ((db.fields[type] && type !== "preferences") ||
      page === "inventory" ||
      (page === "staff" && db.owner));
  el("#head").innerHTML =
    "<h1>" +
    label(page) +
    "</h1>" +
    btn("Refresh", 'id="refresh"') +
    (add ? btn(createText(page), 'id="create"', true) : "");
  const currentNav = el("aside button.active");
  const mark = (currentNav.closest("details") || currentNav).querySelector(
    "svg",
  );
  if (mark) el("#head h1").prepend(mark.cloneNode(true));
  const refresh = el("#refresh");
  refresh.title = "Refresh";
  refresh.setAttribute("aria-label", "Refresh");
  refresh.innerHTML = svg("M20 11a8 8 0 1 0-2 6M20 4v7h-7");
  if (page === "shipments" && db.owner) el("#head").insertAdjacentHTML("beforeend", go("pins"));
  if (page === "overview")
    el("#head h1").insertAdjacentHTML(
      "afterend",
      '<a href="/" target="_blank" rel="noopener">View store ↗</a>',
    );
  if (
    page === "orders" &&
    db.writer &&
    !["Customer Support", "Delivery Manager", "Finance Manager"].includes(
      db.role,
    )
  )
    el("#head").insertAdjacentHTML(
      "beforeend",
      btn("Create order", 'data-draft="1"', true),
    );
  const all = db.orders.filter(
      (o) =>
        o.reserved &&
        !o.cancelled &&
        !o.refunded &&
        (o.state === "paid" || o.state === "cod"),
    ),
    list = all.filter((o) => !analytics || within(o.created)),
    total = sum(list, (o) => o.total);
  const low = db.inventory.filter(i => i.stock < 6 && db.pricedSkus.has(i.sku));
  let top = page === "history" ? historySummary() : "";
  rows = db[page] || [];
  columns = (cols[page] || cols.orders).split(" ");
  if (["overview", "dashboard"].includes(page)) {
    const days =
      start && end ? Date.parse(end) - Date.parse(start) + 86400000 : 0;
    const prior =
      days > 0
        ? sum(
            all.filter(
              (o) =>
                o.created < Date.parse(start) &&
                o.created >= Date.parse(start) - days,
            ),
            (o) => o.total,
          )
        : null;
    top = `<div class="tiles">${tile("Order value", money(total), "reports")}${tile("Orders", list.length, "orders")}${tile("Average order", money(total / (list.length || 1)), "reports")}${tile("Low stock · under 6", low.length, "inventory")}</div><article class="row">${go("orders", db.orders.filter((o) => o.fulfilment === "Unfulfilled").length + " to fulfil " + arrow)}${go("purchases", db.purchases.filter((p) => p.received < p.quantity).length + (db.purchases.filter((p) => p.received < p.quantity).length === 1 ? " open receipt " : " open receipts ") + arrow)}${low
      .slice(0, 3)
      .map((p) =>
        btn(
          esc(p.sku) + " · " + p.stock + " in stock " + arrow,
          'data-stock="' + esc(p.sku) + '"',
        ),
      )
      .join("")}</article><h3>Recent orders</h3>`;
    rows = db.orders
      .filter((o) => !analytics || within(o.created))
      .slice(0, 10);
  }
  if (page === "reports") {
    rows = list;
    if (report === "Inventory") {
      rows = db.inventory;
      columns = cols.inventory.split(" ");
      top = "<p>Current inventory snapshot</p>";
    } else if (report !== "Sales") {
      const map = new Map();
      function record(key, n, v) {
        const r = map.get(key) || { group: key, units: 0, value: 0 };
        r.units += n;
        r.value += v;
        map.set(key, r);
      }
      for (const o of list) {
        if (report === "Products")
          o.lines.forEach((l) => record(l.sku || l.id, l.q, l.q * l.price));
        else if (report === "Customers")
          record(o.owner || o.address?.name || "Guest", 1, o.total);
        else if (o.coupon) record(o.coupon, 1, o.saving);
      }
      rows = [...map.values()];
      columns = ["group", "units", "value"];
    }
  }
  if (page === "live") {
    rows = db.events.slice(0, 100);
    top =
      "<p>Latest events • Refreshed " +
      new Date(db.at).toLocaleTimeString() +
      "</p>";
  }
  const filters = {
    history: "actor",
    cod: "paymentStatus",
    deliveries: "fulfilment",
    products: "category",
    hidden: "category",
    orders: "paymentStatus",
    inventory: "status",
    staff: "access",
  }[page];
  el("#tools").innerHTML =
    (analytics
      ? `<label>From<input id="start" type="date" value="${start}"></label><label>To<input id="end" type="date" value="${end}"></label>`
      : "") +
    (page === "reports"
      ? '<select aria-label="Report" id="report">' +
        ["Sales", "Products", "Inventory", "Customers", "Discounts"]
          .map(
            (k) =>
              "<option " +
              (k === report ? "selected" : "") +
              ">" +
              k +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    '<input type="search" aria-label="Search records" placeholder="Search and filter" id="search" value="' +
    esc(search) +
    '">' +
    (filters
      ? '<select id="filter" aria-label="Filter"><option value="">All</option>' +
        [...new Set(rows.map((r) => r[filters]))]
          .map(
            (x) =>
              "<option " +
              (x === filter ? "selected" : "") +
              ">" +
              esc(x) +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    btn("Save view", 'id="save"') +
    (db.writer && analytics ? btn("Export CSV", 'id="csv"') : "");
  el("#out").innerHTML =
    (page === "staff"
      ? "<article><b>Owner</b> · Staff, settings and financial actions. <b>Editor</b> · Store operations and customer records. <b>Viewer</b> · Read only.</article>"
      : "") +
    top +
    '<div id="table"></div>';

  if (page === "overview") {
    el("#head").insertAdjacentHTML(
      "beforeend",
      btn("Create order", 'data-draft="1"', true),
    );
  }
  if (page === "overview" || page === "dashboard") {
    const container = el("#out .tiles");
    const dayEnd = end ? Date.parse(end) : Date.now();
    const buckets = Array.from({ length: 7 }, (_, i) =>
      list.filter((o) => o.date === date(dayEnd - (6 - i) * 86400000)),
    );
    const values = buckets.map((items) => sum(items, (o) => o.total));
    function chart(nums, cls) {
      const peak = Math.max(...nums, 1);
      const points = nums.map((v, i) => [i * 80, 94 - (v / peak) * 84]);
      const path = points
        .map(([x, y], i) =>
          i
            ? "C" +
              (x - 40) +
              " " +
              points[i - 1][1] +
              " " +
              (x - 40) +
              " " +
              y +
              " " +
              x +
              " " +
              y
            : "M0 " + y,
        )
        .join(" ");
      return (
        '<svg class="' +
        cls +
        '" viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden="true">' +
        (cls
          ? '<path d="M0 10H480M0 52H480M0 94H480" stroke="#dee3eb" stroke-dasharray="3 4" fill="none"/>'
          : "") +
        '<path d="' +
        path +
        ' V100 H0 Z" fill="#e6f6ff"/><path d="' +
        path +
        '" stroke="#039bea" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/></svg>'
      );
    }
    container.querySelectorAll(".tile").forEach((b, i) => {
      if (i < 3)
        b.insertAdjacentHTML(
          "beforeend",
          chart(
            [
              values,
              buckets.map((a) => a.length),
              values.map((n, j) => n / (buckets[j].length || 1)),
            ][i],
            "",
          ),
        );
    });
    if (page === "overview") {
      const tasks = container.nextElementSibling;
      tasks.classList.remove("row");
      tasks.insertAdjacentHTML("afterbegin", "<h3>Needs attention</h3>");
      tasks.insertAdjacentHTML("beforeend", go("live", "Live View " + arrow));
      const grid = document.createElement("div");
      grid.className = "homegrid";
      container.after(grid);
      grid.innerHTML =
        "<article><h3>Order value · last 7 days</h3><strong>" +
        money(sum(values, (n) => n)) +
        "</strong>" +
        chart(values, "trend") +
        '<div class="trendlabels">' +
        values
          .map(
            (v, i) =>
              '<span title="' +
              money(v) +
              '">' +
              new Date(dayEnd - (6 - i) * 86400000).toLocaleDateString(
                "en-IN",
                { weekday: "short", timeZone: "UTC" },
              ) +
              "</span>",
          )
          .join("") +
        "</div></article>";
      grid.append(tasks);
    }
  }
  if (page === "dashboard") {
    const until = end ? Date.parse(end) : Date.now();
    const series = Array.from({ length: 7 }, (_, i) => {
      const day = date(until - (6 - i) * 86400000);
      return [
        day,
        sum(
          list.filter((o) => o.date === day),
          (o) => o.total,
        ),
      ];
    }).filter(([day]) => !start || day >= start);
    const peak = Math.max(1, ...series.map((x) => x[1]));
    el("#out")
      .querySelector(".tiles")
      .insertAdjacentHTML(
        "afterend",
        "<article><b>Daily sales · latest seven days in range</b>" +
          series
            .map(
              ([day, n]) =>
                '<div class="row" style="margin-top:10px"><small>' +
                day +
                '</small><div style="flex:1;background:#f4f4f6;border-radius:6px"><div style="height:10px;background:#c40718;border-radius:6px;width:' +
                (n / peak) * 100 +
                '%"></div></div>' +
                money(n) +
                "</div>",
            )
            .join("") +
          "</article>",
      );
  }
  enhanceWorkspace(list, total, all);
  let reviewFilter = "";
  if (page === "orders") {
    const tabs = document.createElement("div");
    tabs.className = "priceTabs";
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Order review");
    for (const status of ["", "Pending", "Accepted", "Denied"]) {
      const tab = document.createElement("button");
      const count = rows.filter(order => !status || order.reviewStatus === status).length;
      tab.textContent = (status || "All") + " · " + count;
      tab.setAttribute("aria-pressed", String(!status));
      tab.onclick = () => {
        reviewFilter = status;
        offset = 0;
        for (const other of tabs.children) other.setAttribute("aria-pressed", String(other === tab));
        draw();
      };
      tabs.append(tab);
    }
    el("#tools").prepend(tabs);
  }
  let pricing = "all";
  if (page === "products") {
    const priced=rows.filter(r=>r.price>0).length;
    const tabs=document.createElement("div");
    tabs.className="priceTabs";
    tabs.setAttribute("role","group");
    tabs.setAttribute("aria-label","Product pricing");
    for(const [key,title,count] of [["all","All products",rows.length],["priced","Priced",priced],["missing","Needs price",rows.length-priced]]){
      const button=document.createElement("button");
      button.textContent=title+" · "+count;
      button.setAttribute("aria-pressed",String(key===pricing));
      button.onclick=()=>{pricing=key;offset=0;for(const item of tabs.children)item.setAttribute("aria-pressed",String(item===button));draw();};
      tabs.append(button);
    }
    el("#tools").prepend(tabs);
  }
  function filtered() {
    return rows.filter(
      (r) =>
        (!reviewFilter || r.reviewStatus === reviewFilter) &&
        (pricing==="all" || (pricing==="priced" ? r.price>0 : !r.price)) && (!filter || r[filters] === filter) &&
        JSON.stringify(r).toLowerCase().includes(search.toLowerCase()),
    );
  }
  let offset = 0,
    sortBy = "",
    direction = 1;
  function draw() {
    const allRows = filtered();
    if (page === "reports" || page === "inventory" || page === "orders") {
      const headline = reportSummary(allRows);
      el("#summary")?.remove();
      el("#table").before(headline);
    }
    if (sortBy)
      allRows.sort(
        (a, b) =>
          direction *
          String(a[sortBy] ?? "").localeCompare(String(b[sortBy] ?? ""), "en", {
            numeric: true,
          }),
      );
    offset = Math.min(
      offset,
      Math.max(0, Math.floor((allRows.length - 1) / 15) * 15),
    );
    const records = allRows.slice(offset, offset + 15);
    const picture = (r) =>
      '<img loading="lazy" src="/admin/' + r.id + '.webp" alt="">';
    const open = (r) =>
      btn(
        (db.writer &&
        [
          "products",
          "hidden",
          "pages",
          "preferences",
          "slides",
          "collections",
          "segments",
          "campaigns",
          "discounts",
        ].includes(page)
          ? "Edit "
          : "Open ") + arrow,
        'data-open="' + rows.indexOf(r) + '"',
      );
    const empty =
      search || filter || reviewFilter || pricing!=="all"
        ? "No matching records. " + btn("Clear filters", 'id="clear"')
        : ["orders","drafts","cod"].includes(page)?orderBlank(page,add): `<svg width="92" height="72" viewBox="0 0 90 72" fill="none" stroke="#969ba3" stroke-width="2"><path d="${page === "reports" ? "M14 57H78M24 50V31M44 50V12M64 50V23" : type === "products" ? "M12 22L45 8L78 22V51L45 65L12 51ZM12 22L45 36L78 22M45 36V65" : "M24 9H66V63L56 56L45 63L34 56L24 63ZM34 22H56M34 32H50"}"/><circle cx="68" cy="49" r="7" fill="#c40718" stroke="white"/></svg><h2>${emptyCopy(page)[0]}</h2><p>${emptyCopy(page)[1]}</p>${add ? btn(createText(page), 'id="new"') : go(["orders", "overview", "dashboard"].includes(page) ? "drafts" : "products")}`;
    el("#table").innerHTML = !records.length
      ? '<article class="empty">' + empty + "</article>"
      : page === "hidden"
        ? '<div class="tiles">' +
          records
            .map(
              (r) =>
                "<article>" +
                picture(r) +
                "<h3>" +
                esc(r.name) +
                "</h3><p>" +
                esc(r.category) +
                " · " +
                r.sku +
                "</p>" +
                open(r) +
                "</article>",
            )
            .join("") +
          "</div>"
        : "<section><table><thead><tr>" +
          columns.map((k) => "<th>" + label(k) + "</th>").join("") +
          "<th></th></tr></thead><tbody>" +
          records
            .map(
              (r) =>
                "<tr>" +
                columns
                  .map(
                    (k) =>
                      "<td>" +
                      (page === "products" && k === "name" ? picture(r) : "") +
                      cell(r, k) +
                      "</td>",
                  )
                  .join("") +
                "<td>" +
                open(r) +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table></section>";
    el("#table")
      .querySelectorAll("tbody tr")
      .forEach(
        (tr) =>
          (tr.onclick = (e) => {
            if (!e.target.closest("button,input,a"))
              tr.querySelector("[data-open]")?.click();
          }),
      );
    decorate(
      records,
      allRows,
      offset,
      (v) => {
        offset = v;
        draw();
      },
      (k) => {
        direction = k === sortBy ? -direction : 1;
        sortBy = k;
        draw();
      },
      sortBy,
      direction,
    );
  }
  draw();
  el("#search").oninput = (e) => {
    offset = 0;
    search = e.target.value;
    draw();
  };
  if (filters)
    el("#filter").onchange = (e) => {
      filter = e.target.value;
      draw();
    };
  el("#save").onclick = (e) => {
    localStorage.setItem("filter:" + page, search);
    localStorage.setItem("facet:" + page, filter);
    e.target.textContent = "Saved";
  };
  if (analytics) {
    el("#start").onchange = (e) => {
      start = e.target.value;
      if (end && start > end) end = start;
      render();
    };
    el("#end").onchange = (e) => {
      end = e.target.value;
      if (end && start > end) start = end;
      render();
    };
    if (el("#report"))
      el("#report").onchange = (e) => {
        report = e.target.value;
        render();
      };
    if (db.writer)
      el("#csv").onclick = async () => {
        await postAccess("export", { page });
        const a = document.createElement("a");
        a.download = (page === "reports" ? report : page) + "-" + date(Date.now()) + ".csv";
        a.href = URL.createObjectURL(
          new Blob([
            [columns, ...filtered().map((r) => columns.map((k) => r[k]))]
              .map((row) =>
                row
                  .map(
                    (v) =>
                      '"' +
                      String(v ?? "")
                        .replace(/^\s*[=+@-]/, "'$&")
                        .replaceAll('"', '""') +
                      '"',
                  )
                  .join(","),
              )
              .join("\r\n"),
          ]),
        );
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      };
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.stock) {
    openRow(
      db.inventory.find((x) => x.sku === b.dataset.stock),
      "inventory",
    );
    return;
  }
  if (b.dataset.tool) {
    document.body.classList.add("fold");
    el("#" + b.dataset.tool).click();
    return;
  }
  if (b.dataset.draft) {
    if (db.writer) openRow({}, "drafts");
    else location.hash = "drafts";
    return;
  }
  if (b.dataset.go) {
    location.hash = b.dataset.go;
    if (small()) document.body.classList.add("fold");
  }
  if (b.id === "refresh") {
    b.disabled = true;
    b.textContent = "Loading…";
    load().finally(() => {
      b.disabled = false;
      b.textContent = "Refresh";
    });
  }
  if (b.id === "clear") {
    filter = search = "";
    localStorage.removeItem("filter:" + page);
    localStorage.removeItem("facet:" + page);
    render();
  }
  if (b.id === "close") dialog.close();
  if (["new", "create"].includes(b.id)) openRow({});
  if (b.dataset.open !== undefined) openRow(rows[+b.dataset.open]);
});
function openRow(r, override) {
  const t =
    override || (["dashboard", "overview"].includes(page) ? "orders" : type);
  el("#title").textContent =
    r.name ||
    r.title ||
    r.sku ||
    (r.id ? label(t) + " · " + r.id : "New · " + label(t));
  if (!r.id && t === "drafts") el("#title").textContent = "Create order";
  let input = "",
    commands = [];
  const field = (k, v = "") => {
    const bool = ["hidden", "disabled", "published","backorder"].includes(k);
    const options = {
      image: db.images,
      collection: db.collections.map((x) => x.name),
      sku: db.products.map((x) => x.sku),
      product: db.products.map((x) => String(x.id)),
    }[k];
    return (
      "<label>" +
      ({
        hsn: "HSN code",
        tax: "GST rate (%)",
        gstin: "Business GSTIN",
        sellerState: "Seller state",
        legalName: "Registered business name",
        openingStock: "Opening stock · Main",
        defaultFreight:"Default logistics per order (₹)",
        backorder:"Allow backorders when stock reaches zero",
        unitCost:"Purchase cost per unit (₹)",
        goodsCost:"Total product cost (₹)",
        logisticsCost:"Actual logistics (₹)",
        otherCost:"Other order costs (₹)",
        oldPrice: "List price (₹)",
        price: "Selling price (₹)",
        dispatch: "Dispatch estimate",
        fuel: "Fuel type",
        sku: "SKU",
        whatsapp: "WhatsApp with country code",
        supportEmail: "Support email",
        salesEmail: "Sales email",
        businessAddress: "Business address",
        hidden: "Hide from storefront",
        product: "Linked product",
        image: "Image",
        disabled: "Disabled",
        title: "Title",
        name: "Name",
        collection: "Collection",
      }[k] || label(k)) +
      (options
        ? '<select name="' +
          k +
          '"><option value="">—</option>' +
          options
            .map(
              (x) =>
                "<option value='" +
                esc(x).replaceAll("'", "&#39;") +
                "' " +
                (String(v) === x ? "selected" : "") +
                ">" +
                esc(optionLabel(k, x)) +
                "</option>",
            )
            .join("") +
          "</select>"
        : k === "body"
          ? '<textarea name="body">' + esc(v) + "</textarea>"
          : `<input name="${k}" type="${bool ? "checkbox" : ["since", "start", "end"].includes(k) ? "date" : "text"}" ${bool && v ? "checked" : ""} value="${esc(v)}">`) +
      "</label>"
    );
  };
  if (
    db.writer &&
    (t !== "preferences" || db.owner) &&
    !(
      t === "products" &&
      ["Marketing Manager", "Order Manager"].includes(db.role)
    )
  ) {
    if (
      db.fields[t] &&
      !(r.id && ["purchases", "transfers", "cards"].includes(t)) &&
      !r.order
    ) {
      input = db.fields[t]
        .split(" ")
        .map((k) => field(k, r[k] ?? ""))
        .join("");
      if (t === "products")
        input +=
          '<label>Key features · one per line<textarea name="features" maxlength="2000">' +
          esc((r.specs || []).join("\n")) +
          "</textarea></label>";
      if (t === "products" && !r.id) input += field("openingStock", 0);
      commands.push("Save");
      if (t === "collections" && r.id)
        input +=
          '<a href="/?page=products&collection=' +
          encodeURIComponent(r.name) +
          '#catalog" target="_blank" rel="noopener">Open collection</a>';
      if (t === "drafts" && r.id) commands.push("Convert");
      if (t === "pages")
        input +=
          btn("Preview", 'id="preview"') + '<pre id="previewText"></pre>';
      if (t === "slides")
        input += '<img id="previewImage" alt="Slide preview">';
    } else if (t === "inventory") {
      input =
        field("sku", r.sku) +
        field("site", r.site || "Main") +
        field("delta") +
        field("reason");
      commands.push("Adjust");
    } else if (t === "orders" && r.reserved && !r.cancelled) {
      if (r.review === "Pending") {
        if (db.owner || ["Administrator","Store Manager","Order Manager"].includes(db.role)) {
          commands.push("Accept", "Deny");
          input = '<label>Reason for denial · visible to the customer<textarea name="denialReason" maxlength="250" placeholder="Required only when denying this order"></textarea></label>';
        }
      } else {
        if (r.method === "manual" && r.state === "unpaid")
          commands.push("Collect");
        input = field("tracking", r.tracking);
        if (!r.refunded) {
          if (["paid", "cod"].includes(r.state))
            commands.push(
              ...(r.fulfilment === "Unfulfilled"
                ? ["Dispatch"]
                : r.fulfilment === "Dispatched"
                  ? ["Tracking", "Deliver"]
                  : []),
            );
          if (r.state === "paid" && (!r.reverse || r.receivedAt))
            commands.push("Refund");
        }
        if (r.fulfilment === "Unfulfilled" && (!r.rid || r.refunded) && (r.state !== "paid" || r.refunded)) commands.push("Cancel");
        if (
          !r.refunded &&
          r.method === "cod" &&
          !r.reverse &&
          ["Dispatched", "Delivered"].includes(r.fulfilment)
        ) {
          input += field("reason");
          if (r.fulfilment === "Dispatched") {
            commands.push(r.exception ? "Resolve" : "Exception");
            if (r.state === "cod") commands.push("RTO");
          } else if (r.state === "paid") commands.push("Return", "Exchange");
        }
        if (r.reverse && !r.receivedAt)
          commands.push(
            r.reverse === "RTO"
              ? "Receive RTO"
              : "Receive " + r.reverse.toLowerCase(),
          );
        if (db.role === "Customer Support") {
          commands = [];
          input = "";
        }
        if (db.role === "Delivery Manager")
          commands = commands.filter((c) =>
            ["Dispatch", "Tracking", "Deliver"].includes(c),
          );
        if (!db.owner)
          commands = commands.filter((c) => !["Refund", "Collect"].includes(c));
        if (db.role === "Finance Manager") {
          commands = [];
          input = "";
        }
        if (
          (db.owner || db.role === "Finance Manager") &&
          r.method === "cod" &&
          (r.fulfilment === "Delivered" || r.collectedAt) &&
          !r.refunded &&
          !r.settledAt &&
          (r.state === "cod" || r.collectedAt)
        ) {
          input += field("reference");
          commands.push(r.collectedAt ? "Settle COD" : "Collect COD");
        }
      }
      if(db.owner||db.role==="Finance Manager"){
         if(r.awaitingStock)input+='<p>Backorder · Receive stock before dispatch.</p>';
         input+=field("goodsCost",r.goodsCost??"")+field("logisticsCost",r.logisticsCost??"")+field("otherCost",r.otherCost??"");
         commands.push("Save costs");
      }
    } else if (t === "cards" && !r.disabled) {
      input = field("code") + field("amount");
      commands.push("Redeem", "Deactivate");
    } else if (
      ["purchases", "transfers"].includes(t) &&
      r.quantity > r.received
    ) {
      if (t === "transfers" && !r.sent) commands.push("Dispatch");
      else {
        input = field("quantity", r.quantity - r.received);
        commands.push("Receive");
      }
    }
  }
  const info = detailsFor;
  if (t === "staff" && db.owner && r.name !== db.actor) {
    const roles = [
      "Viewer",
      "Editor",
      "Order Manager",
      "Inventory Manager",
      "Delivery Manager",
      "Finance Manager",
      "Marketing Manager",
      "Customer Support",
      "Analyst",
      "Store Manager",
      "Administrator",
    ];
    input =
      (r.name ? "" : field("staffName")) +
      ["fullName", "email", "department", "designation"]
        .map((k) => field(k, r[k]))
        .join("") +
      '<label>Role<select name="role">' +
      roles
        .map(
          (role) =>
            "<option " +
            (role === r.role ? "selected" : "") +
            ">" +
            role +
            "</option>",
        )
        .join("") +
      "</select></label>";
    commands = r.name ? ["Update profile", "Reset access"] : ["Invite"];
    if (r.name && ["Suspended","Active"].includes(r.access))
      input += btn(
        r.access === "Active" ? "Suspend access" : "Restore access",
        'id="access"',
      );
  }
  if (t === "customers")
    input += r.orders
      .map((id) => btn("Order " + esc(id), 'data-order="' + esc(id) + '"'))
      .join("");
  if (t === "drafts")
    input =
      "<h3>Contact details</h3>" +
      input.replace("<label>Sku", "<h3>Products</h3><label>Sku");
  const timeline = db.history
    .filter(
      (h) => h.ref === String(r.id || r.sku) || h.detail.endsWith(" · " + r.id),
    )
    .map(
      (h) =>
        h.at +
        " · " +
        h.actor +
        " · " +
        h.device +
        " · " +
        h.action +
        " " +
        h.detail,
    )
    .join("\n");
  const reviewing = t === "orders" && r.review === "Pending";
  const orderSummary = reviewing
    ? '<section class="reviewSummary"><strong>Awaiting approval · ' + money(r.total) +
      '</strong><p>' + (r.lines || []).map(line => esc(line.q) + " × " + esc(line.name || line.sku)).join("<br>") +
      '</p><small>' + (r.awaitingStock ? "Backorder · stock required" : "Stock reserved") + '</small></section>'
    : "";
  el("#content").innerHTML = orderSummary +
    (!db.writer && r.id && t === "products"
      ? '<img src="/admin/' + r.id + '.webp" alt="">'
      : "") +
    (Object.keys(r).length
      ? "<details " +
        (!reviewing && (!db.fields[t] || !commands.includes("Save")) ? "open" : "") +
        "><summary>Record details</summary><pre>" +
        info(r) +
        "</pre></details>"
      : "") +
    input +
    (timeline
      ? "<details><summary>Activity</summary><pre>" +
        esc(timeline) +
        "</pre></details>"
      : "");
  if (t === "orders" && r.reserved && !r.refunded && !r.cancelled)
    if (db.owner && r.review !== "Pending") invoiceButton(el("#content"), r.id, true);
  groupFields(t);
  if (db.writer && ["products", "slides", "preferences"].includes(t))
    mediaEditor(t, r);
  if (el("#access"))
    el("#access").onclick = () =>
      mutation({
        type: "staff",
        name: r.name,
        disabled: r.access === "Active",
      });
  if (el("#preview"))
    el("#preview").onclick = () =>
      (el("#previewText").textContent =
        el("[name=title]").value + "\n\n" + el("[name=body]").value);
  if (el("#previewImage")) {
    const i = el("[name=image]");
    i.onchange = () =>
      (el("#previewImage").src = "/media/" + i.value + ".webp");
    if (i.value) i.onchange();
  }
  if (!db.owner)
    commands = commands.filter((x) => !["Refund", "Collect"].includes(x));
  el("#actions").innerHTML = commands
    .map((x, i) =>
      btn(
        x === "Save" && r.id ? "Save changes" : ["Accept","Deny"].includes(x) ? x + " order" : x,
        'data-action="' + x + '"',
        !i,
      ),
    )
    .join("");
  el("#err").textContent = "";
  const key = crypto.randomUUID();
  el("form").onsubmit = (e) => e.preventDefault();
  el("#actions").onclick = async (e) => {
    const action = e.target.dataset.action;
    if (!action || pending) return;
    if (action === "Deny") {
      const reason = el("#editor [name=denialReason]");
      if (reason.value.trim().length < 3 || /[<>]/.test(reason.value)) {
        el("#err").textContent = "Enter a reason for the customer before denying this order.";
        reason.focus();
        return;
      }
      if (!confirm("Deny order HM-" + r.id + " and release reserved stock? The customer will see your reason.")) return;
    }
    if (
      [
        "Refund",
        "Return",
        "Exchange",
        "Receive return",
        "Receive exchange",
        "Receive RTO",
        "RTO",
        "Convert",
        "Cancel",
        "Collect",
        "Collect COD",
        "Settle COD",
        "Deliver",
        "Redeem",
        "Deactivate",
        "Reset access",
      ].includes(action) &&
      !confirm(action + " this record?")
    )
      return;
    if (el(".mediaBox[data-busy]")) {
      el("#err").textContent = "Please wait for the upload.";
      return;
    }
    const data = Object.fromEntries(new FormData(el("form")));
    if (t === "products" && el(".mediaBox"))
      data.photos = JSON.parse(el(".mediaBox").dataset.photos);

    for (const x of document.querySelectorAll("#editor [type=checkbox]"))
      data[x.name] = x.checked;
    if (action === "Receive") data.previous = r.received;
    pending = true;
    e.target.disabled = true;
    try {
      const invite =
        t === "staff" && ["Invite", "Reset access"].includes(action)
          ? crypto.randomUUID() + crypto.randomUUID()
          : "";
      const inviteHash = invite
        ? Array.from(
            new Uint8Array(
              await crypto.subtle.digest(
                "SHA-256",
                new TextEncoder().encode(invite),
              ),
            ),
          )
            .map((x) => x.toString(16).padStart(2, "0"))
            .join("")
        : "";
      const res = await fetch("/admin/change", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Name": deviceName(),
        },
        body: JSON.stringify(
          t === "staff"
            ? {
                type: t,
                name: r.name || data.staffName,
                invite: inviteHash,
                fullName: data.fullName,
                designation: data.designation,
                role: data.role,
                password: data.password,
                department: data.department,
                email: data.email,
                action,
              }
            : { type: t, id: r.id, key, action, data },
        ),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      if (result.code)
        alert(
          "Save this gift code now. It will only appear once.\n" + result.code,
        );
      dialog.close();
      if (invite) {
        popup(
          "Private invitation",
          "<p>Share privately with the employee. Single use, valid for 24 hours.</p><textarea readonly rows=5></textarea>",
        );
        panel.querySelector("textarea").value =
          location.origin + "/admin/login#invite=" + invite;
        quick.addEventListener("close", () => panel.replaceChildren(), {
          once: true,
        });
      }
      await load();
    } catch (err) {
      el("#err").textContent = err.message;
    } finally {
      pending = false;
      e.target.disabled = false;
    }
  };
  dialog.showModal();
  dialog.scrollTop = 0;
}

function svg(path) {
  return (
    '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
    path +
    '"/></svg>'
  );
}
const symbols = [
  "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  "M4 7h16l1 14H3ZM8 8V5a4 4 0 0 1 8 0v3",
  "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10",
  "M4 21a8 7 0 0 1 16 0ZM8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0",
  "M3 18l7-8 4 4 7-10M14 4h7v7",
  "M4 20V9M12 20V4M20 20v-7",
  "M4 11v10h16V11M2 10l3-7h14l3 7ZM9 21v-6h6v6",
  "M4 7h5m4 0h7M4 17h9m4 0h3M9 4v6h4V4ZM13 14v6h4v-6Z",
];
document
  .querySelectorAll("aside>button,aside summary")
  .forEach((x, i) =>
    x.insertAdjacentHTML(
      "afterbegin",
      svg(symbols[i] || "M12 2l8 4v6q0 6-8 10-8-4-8-10V6Z"),
    ),
  );
el("#menu").innerHTML = svg("M3 6h18M3 12h18M3 18h18");
el("#bell").innerHTML = svg("M4 17h16l-2-4V9a6 6 0 0 0-12 0v4ZM10 20h4");
el("#finder").insertAdjacentHTML(
  "afterbegin",
  svg("M17 17l5 5M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0"),
);
const quick = el("#quick"),
  panel = el("#panel");
el("#shade").onclick = () => document.body.classList.add("fold");
el("#dismiss").onclick = () => quick.close();
function popup(title, html) {
  el("#caption").textContent = title;
  panel.innerHTML = html;
  quick.showModal();
}
function alerts() {
  return [
    ...db.orders
      .filter((o) => o.collectedAt && !o.settledAt && !o.refunded)
      .map((o) => ["orders", o, "COD remittance due · " + o.id]),
    ...db.orders
      .filter((x) => x.fulfilment === "Unfulfilled")
      .map((x) => ["orders", x, "Fulfil order " + x.id]),
    ...db.inventory
      .filter(
        (x) =>
          x.stock < 6 && db.pricedSkus.has(x.sku),
      )
      .map((x) => [
        "inventory",
        x,
        x.sku + " · " + x.stock + " left at " + x.site,
      ]),
  ];
}
function updateHeader() {
  el("#bell").classList.toggle("unread", alerts().length > 0);
  el("#profile").dataset.initial = (db.actor || "Staff")[0].toUpperCase();
}
function choices(items) {
  panel.querySelector(".choices").innerHTML =
    items
      .map(([key, r, name], i) =>
        btn(
          "<small>" + label(key) + "</small>" + esc(name),
          'data-hit="' + i + '"',
        ),
      )
      .join("") || "<p>Nothing to show</p>";
  panel.querySelectorAll("[data-hit]").forEach(
    (b) =>
      (b.onclick = () => {
        const [k, r] = items[b.dataset.hit];
        quick.close();
        openRow(r, k);
      }),
  );
}
el("#profile").onclick = () => {
  if (db)
    popup(
      "Staff account",
      "<p>" +
        esc(db.actor) +
        " · " +
        db.staff[0].role +
        "</p>" +
        (db.allowedModules
          ? ""
          : go("staff") + go("preferences") + go("history")),
    );
  panel.insertAdjacentHTML(
    "beforeend",
    '<a href="/" class="storeReturn">← Back to storefront</a><button id="staffExit">Sign out of MIS</button>',
  );
  el("#staffExit").onclick = async () => {
    await fetch("/admin/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    location.replace("/admin/login");
  };
  accountTools(panel);
  deviceField();
};
panel.addEventListener("click", (e) => {
  if (e.target.closest("[data-go]")) quick.close();
});
el("#bell").onclick = () => {
  if (db) {
    popup("Needs attention", '<div class="choices"></div>');
    choices(alerts());
  }
};
el("#finder").onclick = () => {
  if (!db) return;
  popup(
    "Search",
    '<input type="search" placeholder="Products, orders, customers, pages…" aria-label="Search all records"><div class="choices"></div>',
  );
  const q = panel.querySelector("input");
  q.focus();
  q.oninput = () =>
    choices(
      [
        "orders",
        "drafts",
        "customers",
        "products",
        "pages",
        "purchases",
        "discounts",
        "collections",
        "segments",
        "campaigns",
        "staff",
      ]
        .filter((k) => !db.allowedModules || db.allowedModules.includes(k))
        .flatMap((k) =>
          db[k]
            .filter((r) => nearRecord(r, q.value))
            .slice(0, 5)
            .map((r) => [
              k,
              r,
              r.name || r.title || r.email || r.code || r.supplier || r.id,
            ]),
        )
        .slice(0, 18),
    );
  q.oninput();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && small()) document.body.classList.add("fold");
  if ((e.ctrlKey || e.metaKey) && e.key === "k" && !dialog.open) {
    e.preventDefault();
    el("#finder").click();
  }
});
document.addEventListener("click", (e) => {
  const id = e.target.closest("[data-order]")?.dataset.order;
  if (id) {
    dialog.close();
    openRow(
      db.orders.find((x) => x.id === id),
      "orders",
    );
  }
});
function detailsFor(o) {
  return Object.entries(o)
    .filter(([k]) => !["image", "fit", "signature"].includes(k))
    .map(
      ([k, v]) =>
        '<div class="pair"><small>' +
        esc(label(k)) +
        "</small><div>" +
        (v && typeof v === "object"
          ? Array.isArray(v)
            ? v
                .map((x) => (typeof x === "object" ? detailsFor(x) : esc(x)))
                .join("<br>")
            : detailsFor(v)
          : esc(v ?? "—")) +
        "</div></div>",
    )
    .join("");
}
function cell(r, k) {
  if (k === "image" && r.image)
    return (
      '<img loading="lazy" src="/admin/images/' +
      encodeURIComponent(r.image) +
      '" alt="">' +
      esc(optionLabel("image", r.image))
    );
  if (k === "shortage" && r.shortage > 0) return '<b class="shortfall">' + esc(r.shortage) + '</b>';
  if (k === "at") return esc(new Date(r.at).toLocaleString("en-IN"));
  const v = r[k];
  if (k === "reviewStatus") return '<span class="reviewState" data-review="' + esc(v) + '">' + esc(v) + '</span>';
  if (k === "fulfilment" && r.review === "Pending") return "Awaiting review";
  if(k==="fulfilment" && r.awaitingStock && !r.cancelled)return "Awaiting stock";
  if(k==="price" && !v && page==="products")return '<span class="needsPrice">Needs price</span>';
 if(k==="hidden" && !v && !r.price && page==="products")return "Listed · enquiry only";
  if (v == null) return "—";
  if (["price", "balance", "amount", "total", "spend", "value"].includes(k))
    return money(v);
  if (
    typeof v === "boolean" ||
    ["paymentStatus", "fulfilment", "access"].includes(k)
  ) {
    let text =
      typeof v === "boolean"
        ? {
            hidden: v ? "Hidden" : "Published",
            published: v ? "Published" : "Draft",
            disabled: v ? "Disabled" : "Active",
          }[k] || (v ? "Yes" : "No")
        : v;
    return (
      '<span class="badge ' +
      (/^(paid|Published|Active|Delivered)$/i.test(text) ? "good" : "") +
      '">' +
      esc(text) +
      "</span>"
    );
  }
  return esc(v);
}
async function mutation(body) {
  if (pending) return;
  pending = true;
  try {
    const r = await fetch("/admin/change", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Name": deviceName(),
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error((await r.json()).error);
    dialog.close();
    await load();
  } catch (e) {
    alert(e.message);
  } finally {
    pending = false;
  }
}
function decorate(records, all, offset, turn, sort, by, dir) {
  if (!records.length) return;
  const box = el("#table");
  box.classList.toggle("historyList", page === "history");
  if (page === "history")
    box
      .querySelectorAll("tbody tr")
      .forEach((row) =>
        Array.from(row.cells).forEach(
          (c, i) => (c.dataset.heading = columns[i] ? label(columns[i]) : ""),
        ),
      );
  box.querySelectorAll("th").forEach((h, i) => {
    if (columns[i]) {
      h.innerHTML = btn(
        h.textContent + (by === columns[i] ? (dir > 0 ? " ↑" : " ↓") : ""),
      );
      h.firstChild.onclick = () => sort(columns[i]);
    }
  });
  box.insertAdjacentHTML(
    "beforeend",
    '<div class="pager"><span>' +
      (offset + 1) +
      "–" +
      (offset + records.length) +
      " of " +
      all.length +
      "</span>" +
      btn(arrow, 'aria-label="Previous page" id="prev"') +
      btn(arrow, 'aria-label="Next page" id="next"') +
      "</div>",
  );
  el("#prev").disabled = !offset;
  el("#next").disabled = offset + 15 >= all.length;
  el("#prev").onclick = () => turn(offset - 15);
  el("#next").onclick = () => turn(offset + 15);
  if (db.writer && ["pages", "products"].includes(page)) {
    box
      .querySelectorAll("tr")
      .forEach((tr, i) =>
        tr.insertAdjacentHTML(
          "afterbegin",
          i
            ? '<td><input type="checkbox" aria-label="Select record"></td>'
            : '<th><input type="checkbox" aria-label="Select page"></th>',
        ),
      );
    const picks = [...box.querySelectorAll("td input")];
    box.insertAdjacentHTML(
      "afterbegin",
      '<div class="row" id="bulk" hidden>' +
        btn("Publish selected") +
        btn("Unpublish selected") +
        "</div>",
    );
    function sync() {
      el("#bulk").hidden = !picks.some((p) => p.checked);
    }
    box.querySelector("th input").onchange = (e) => {
      picks.forEach((p) => (p.checked = e.target.checked));
      sync();
    };
    picks.forEach((p) => (p.onchange = sync));
    el("#bulk")
      .querySelectorAll("button")
      .forEach(
        (b, i) =>
          (b.onclick = () => {
            const ids = records
              .filter((r, i) => picks[i].checked)
              .map((r) => r.id);
            if (confirm(b.textContent + " (" + ids.length + ")?"))
              mutation({ type: "bulk", ids, target: page, publish: !i });
          }),
      );
  }
}

function createText(t) {
  if (t === "products") return "Add product";
  if (t === "staff") return "Add staff";
  return (
    {
      drafts: "Create draft order",
      purchases: "Create purchase order",
      transfers: "Create transfer",
      inventory: "Adjust stock",
      collections: "Create collection",
      cards: "Issue gift card",
      campaigns: "Create campaign",
      discounts: "Create discount",
      segments: "Create segment",
      pages: "Add page",
      slides: "Add slide",
    }[t] || "Create"
  );
}
function emptyCopy(t) {
  if (["orders", "dashboard", "overview"].includes(t))
    return [
      "Your orders will show here",
      "Track payment, fulfilment and delivery from the first sale.",
    ];
  return (
    {
      cod:["No cash-on-delivery orders","Collections and courier settlements will appear here."],
      drafts: [
        "Manually create orders and invoices",
        "Add customer details and products, then save the order as a draft.",
      ],
      purchases: [
        "Manage your purchase orders",
        "Track supplier quantities and receive stock at the right location.",
      ],
      hidden: [
        "No hidden machines",
        "Products you hide from the storefront will appear here.",
      ],
      cards: [
        "Issue your first gift card",
        "Track balances and review redemption history.",
      ],
      pages: [
        "Add a page to your store",
        "Publish store information or create a draft to preview first.",
      ],
      transfers: [
        "Move inventory between locations",
        "Track stock from dispatch through receipt.",
      ],
      reports: [
        "No data for this date range",
        "Choose different dates or another report.",
      ],
      segments: [
        "Group your customers",
        "Create a segment using location, purchase history or total spend.",
      ],
      customers: [
        "Your customers will show here",
        "Customer profiles appear after shoppers register.",
      ],
      campaigns: [
        "Track a campaign",
        "Use a source tag to measure visits from your marketing links.",
      ],
      collections: [
        "Group your products",
        "Organise related equipment for easier browsing.",
      ],
    }[t] || [
      "No " + label(t).toLowerCase() + " yet",
      "Records will appear here as they are added.",
    ]
  );
}
function optionLabel(k, x) {
  if (k === "sku" || k === "product") {
    const p = db.products.find((p) => p.sku === x || String(p.id) === x);
    if (p) return p.sku + " · " + p.name;
  }
  return k === "image"
    ? x
        .replace(/^upload-/, "")
        .replace(/-[a-f0-9]{10}$/, "")
        .replaceAll("-", " ")
    : x;
}
function groupFields(t) {
  const content = el("#content");
  const fields = [...content.querySelectorAll(":scope > label")];
  if (!fields.length) return;
  content.querySelectorAll(":scope > h3").forEach((h) => h.remove());
  const split = {
    drafts: ["Contact details", "Products", "sku quantity"],
    products: ["Product details", "Organisation", "category collection hidden"],
    slides: ["Banner content", "Placement", "product position disabled"],
    discounts: ["Discount code", "Eligibility", "sku collection disabled"],
    pages: ["Page content", "Visibility", "slug published"],
    preferences: [
      "Search & sharing",
      "Business contact",
      "supportEmail salesEmail whatsapp businessAddress",
    ],
    segments: [
      "Customer segment",
      "Purchase history",
      "minimumSpend minimumOrders since",
    ],
    transfers: ["Products", "Locations", "site destination"],
    purchases: ["Supplier", "Inventory", "sku quantity site"],
  }[t] || [label(t), "", ""];
  const marker = document.createComment("fields");
  fields[0].before(marker);
  const blocks = split.slice(0, 2).map((title) => {
    const div = document.createElement("div");
    div.className = "form-block";
    div.innerHTML = "<h3>" + title + "</h3>";
    return div;
  });
  for (const f of fields) {
    const control = f.querySelector("[name]");
    const key = control.name;
    if (
      [
        "quantity",
        "delta",
        "price",
        "oldPrice","unitCost","goodsCost","logisticsCost","otherCost","defaultFreight",
        "amount",
        "position",
        "limit",
        "minimumSpend",
        "minimumOrders",
      ].includes(key)
    ) {
      control.type = "number";
      control.step = 1;
      if (key !== "delta") control.min = 0;
      if(t==="products" && ["price","oldPrice"].includes(key)){
        control.min=1;
        control.placeholder = key==="price"?"Enter selling price":"Optional";
        if(key==="price"){
          const hint=document.createElement("small");
          hint.textContent="Leave blank for enquiries only. Use Hidden to remove the listing.";
          f.append(hint);
        }
      }
    }
    blocks[Number(split[2].split(" ").includes(key))].append(f);
  }
  for (const block of blocks)
    if (block.children.length > 1) marker.before(block);
  if (t === "drafts") {
    const summary = document.createElement("p");
    blocks[1].append(summary);
    const recalc = () => {
      const p = db.products.find(
        (p) => p.sku === content.querySelector("[name=sku]").value,
      );
      summary.textContent = p
        ? p.price
          ? money(
              p.price * Number(content.querySelector("[name=quantity]").value),
            ) +
            " · " +
            (p.stockBySite.Main || 0) +
            " available"
          : "Price unavailable"
        : "Choose a product to calculate the total.";
    };
    content.oninput = recalc;
    recalc();
  } else content.oninput = null;
}

function deviceName() {
  return localStorage.getItem("hind-device") || "";
}
function deviceField() {
  panel.insertAdjacentHTML(
    "beforeend",
    '<label>Device nickname<input id="nickname" maxlength="40" placeholder="Warehouse laptop"></label><small>Saved in this browser. Shown alongside the browser and operating system in future activity.</small><br>' +
      btn("Save nickname", 'id="remember"', true) +
      '<p role="status" id="nickStatus"></p>',
  );
  const field = el("#nickname");
  field.value = deviceName();
  el("#remember").onclick = () => {
    const name = field.value.trim();
    if (!/^[\w .-]{0,40}$/.test(name)) {
      el("#nickStatus").textContent =
        "Use letters, numbers, spaces, periods or hyphens.";
      return;
    }
    localStorage.setItem("hind-device", name);
    el("#nickStatus").textContent = name
      ? "Device nickname saved"
      : "Device nickname cleared";
  };
}
async function uploadPhoto(file) {
  if (
    !["image/png", "image/webp", "image/jpeg"].includes(file.type) ||
    file.size > 12582912
  )
    throw Error("Choose a JPG, PNG or WebP up to 12 MB.");
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, 2800 / Math.max(bitmap.width, bitmap.height));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bitmap.width * ratio));
  cv.height = Math.max(1, Math.round(bitmap.height * ratio));
  const ctx = cv.getContext("2d", { alpha: false });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bitmap, 0, 0, cv.width, cv.height);
  bitmap.close();
  const blob = await new Promise((resolve) =>
    cv.toBlob(resolve, "image/webp", 0.92),
  );
  if (blob?.type !== "image/webp")
    throw Error("Use a browser with WebP export support.");
  const res = await fetch("/admin/upload", {
    method: "POST",
    headers: {
      "Content-Type": "image/webp",
      "X-Device-Name": deviceName(),
      "X-File-Name": file.name
        .replace(/\.[^.]*$/, "")
        .replace(/[^\w-]/g, "-")
        .slice(0, 55),
    },
    body: blob,
  });
  const r = await res.json();
  if (!res.ok) throw Error(r.error);
  if (!db.images.includes(r.name)) {
    db.images.unshift(r.name);
    db.uploads.unshift(r.name);
  }
  return r.name;
}
function mediaEditor(t, r) {
  const product = t === "products",
    host = el("#content"),
    input = host.querySelector("[name=image]");
  const photos = product
    ? [...(r.photos || [db.originals[r.id]].filter(Boolean))]
    : [];
  const block = document.createElement("section");
  block.className = "mediaBox";
  block.innerHTML =
    '<div class="row"><h3>' +
    (product ? "Product images" : "Change image") +
    '</h3><small>JPG, PNG or WebP · up to 12 MB</small></div><label class="drop">Upload or drop ' +
    (product ? "images" : "an image") +
    '<input type="file" accept="image/jpeg,image/png,image/webp" ' +
    (product ? "multiple" : "") +
    '></label><div class="library"></div><small role="status"></small><div class="shots"></div>';
  host.prepend(block);
  const lib = block.querySelector(".library"),
    status = block.querySelector("[role=status]"),
    shots = block.querySelector(".shots"),
    file = block.querySelector("input");
  const select = product ? document.createElement("select") : input;
  if (product) {
    select.setAttribute("aria-label", "Image library");
    lib.append(select);
  } else {
    lib.append(input.parentElement);
    el("#previewImage")?.remove();
  }
  function draw() {
    if (product) {
      select.replaceChildren(new Option("Add from library…", ""));
      for (const n of [db.originals[r.id], ...db.uploads])
        if (n && !photos.includes(n))
          select.add(new Option(optionLabel("image", n), n));
    }
    const names = product ? photos : [select.value].filter(Boolean);
    shots.replaceChildren();
    names.forEach((name, i) => {
      const box = document.createElement("div");
      box.innerHTML =
        '<img alt="Image ' +
        (i + 1) +
        '" src="/admin/images/' +
        encodeURIComponent(name) +
        '">';
      if (product) {
        const primary = document.createElement("button");
        primary.type = "button";
        primary.textContent = i ? "Make primary" : "Primary";
        primary.disabled = !i;
        primary.onclick = () => {
          photos.unshift(...photos.splice(i, 1));
          draw();
        };
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remove";
        remove.disabled = photos.length === 1;
        remove.onclick = () => {
          photos.splice(i, 1);
          draw();
        };
        box.append(primary, remove);
      }
      shots.append(box);
    });
    if (product) block.dataset.photos = JSON.stringify(photos);
  }
  function add(name) {
    if (product) {
      if (photos.length >= 8) throw Error("Use up to eight images.");
      if (!photos.includes(name)) photos.push(name);
    } else {
      if (![...select.options].some((o) => o.value === name))
        select.add(new Option(optionLabel("image", name), name), 0);
      select.value = name;
    }
    draw();
  }
  select.onchange = () => {
    try {
      if (product && select.value) add(select.value);
      else draw();
    } catch (e) {
      status.textContent = e.message;
    }
  };
  async function receive(files) {
    if (file.disabled || !files.length) return;
    if (files.length > (product ? 8 - photos.length : 1)) {
      status.textContent = product
        ? "Choose up to " + (8 - photos.length) + " more images."
        : "Choose one image.";
      return;
    }
    file.disabled = true;
    select.disabled = true;
    block.dataset.busy = "yes";
    status.textContent = "Optimising and uploading…";
    try {
      for (const f of files) add(await uploadPhoto(f));
      status.textContent =
        "Uploaded to library. Save changes to publish your selection.";
    } catch (e) {
      status.textContent = e.message;
    } finally {
      file.disabled = false;
      select.disabled = false;
      file.value = "";
      delete block.dataset.busy;
    }
  }
  file.onchange = () => receive([...file.files]);
  block.ondragover = (e) => e.preventDefault();
  block.ondrop = (e) => {
    e.preventDefault();
    receive([...e.dataTransfer.files]);
  };
  draw();
}
function historySummary() {
  const counts = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86400000);
    return [
      day.toLocaleDateString("en-IN", { weekday: "short" }),
      db.history.filter(
        (h) => new Date(h.at).toDateString() === day.toDateString(),
      ).length,
    ];
  });
  const peak = Math.max(1, ...counts.map((c) => c[1]));
  return (
    '<article class="activityStats"><div><small>Recorded actions · 7 days</small><strong>' +
    sum(counts, (c) => c[1]) +
    "</strong><small>Today · " +
    counts[6][1] +
    '</small></div><div class="activityBars">' +
    counts
      .map(
        ([day, n]) =>
          "<div><b>" +
          n +
          '</b><i style="height:' +
          Math.max(2, (62 * n) / peak) +
          'px"></i>' +
          day +
          "</div>",
      )
      .join("") +
    "</div></article>"
  );
}

function orderBlank(kind,add){
 const path={orders:"M18 35 50 18 82 35 50 52Z M18 35V69L50 86 82 69V35M50 52V86M34 27 66 44V57",drafts:"M26 16H65L76 27V80H26Z M39 33H60M39 45H59M39 57H48 M51 70 56 58 79 35 86 42 63 65Z",cod:"M10 29H61V69H10ZM61 42H77L89 56V69H61ZM22 70a8 8 0 1 0 16 0a8 8 0 1 0-16 0M66 70a8 8 0 1 0 16 0a8 8 0 1 0-16 0M27 39H46M27 45H46M32 39Q48 50 30 52L40 61"}[kind];
 return '<div class="orderBlank"><svg aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#fff0f1"/><path fill="white" stroke="#bd0a1b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="'+path+'"/></svg><h2>'+emptyCopy(kind)[0]+'</h2><p>'+emptyCopy(kind)[1]+'</p>'+(kind==="drafts"&&add?btn("Create draft",'id="new"',true):kind==="cod"?go("orders"):db.owner?go("drafts"):go("overview"))+'</div>';
}
