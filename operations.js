function prepareWorkspace() {
  db.cod = db.orders.filter((o) => o.method === "cod" && !o.cancelled);
  db.returns = db.orders.filter((o) => o.reverse === "Return");
  db.exchanges = db.orders.filter((o) => o.reverse === "Exchange");
  db.exceptions = db.orders.filter((o) => o.exception);
  db.rto = db.orders.filter((o) => o.reverse === "RTO");
  db.refunds = db.orders.filter((o) => o.refundId || o.refunded);
  db.shipments = db.orders.filter(
    (o) =>
      o.reserved && !o.cancelled && !o.refunded && o.fulfilment !== "Delivered",
  );
  db.deliveries = db.orders.filter((o) => o.tracking);
  db.finance = db.orders.filter((o) => o.reserved && !o.cancelled);
  db.variants = db.products.filter((p) => p.variant);
  document
    .querySelectorAll("aside [data-go]")
    .forEach(
      (b) =>
        (b.hidden = db.allowedModules
          ? !db.allowedModules.includes(b.dataset.go)
          : !db.owner &&
            ["sessions", "integrations", "pins"].includes(b.dataset.go)),
    );
  document
    .querySelectorAll("aside details")
    .forEach((d) => (d.hidden = !d.querySelector("button:not([hidden])")));
  document.body.classList.toggle(
    "graphite",
    localStorage.getItem(db.actor + ":theme") === "graphite",
  );
}
function nearRecord(r, term) {
  const q = term.trim().toLowerCase().replace(/^hm-/, "");
  if (JSON.stringify(r).toLowerCase().includes(q)) return true;
  if (q.length < 4 || q.length > 45) return false;
  return [r.name, r.sku, r.title, r.email]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .split(/\s+/)
    .some((w) => {
      if (Math.abs(w.length - q.length) > 1) return false;
      let i = 0;
      while (i < w.length && w[i] === q[i]) i++;
      return (
        w.slice(i + 1) === q.slice(i + 1) ||
        w.slice(i + 1) === q.slice(i) ||
        w.slice(i) === q.slice(i + 1)
      );
    });
}
function accountTools(panel) {
  const theme = document.createElement("button");
  theme.textContent = "Toggle graphite navigation";
  theme.onclick = () =>
    localStorage.setItem(
      db.actor + ":theme",
      document.body.classList.toggle("graphite") ? "graphite" : "light",
    );
  const all = document.createElement("button");
  all.textContent = "Sign out on all devices";
  all.onclick = async () => {
    if (await postAccess("logout", { all: true }))
      location.replace("/admin/login");
  };
  panel.append(theme, all);
}
async function postAccess(path, data) {
  const response = await fetch("/admin/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (response.status === 401) {
    location.replace("/admin/login");
    return;
  }
  if (!response.ok) throw Error("Unable to update session");
  return response.json();
}
let touched = Date.now();
for (const type of ["pointerdown", "keydown", "wheel"])
  addEventListener(type, () => (touched = Date.now()), { passive: true });
async function presence() {
  if (typeof db === "undefined" || !db || document.hidden) return;
  try {
    const state = await postAccess("presence", {
      active: Date.now() - touched < 30000,
      module: page,
    });
    if (!state) return;
    db.sessions = state.sessions;
    if (page === "sessions") specialPage();
    if (
      page === "history" &&
      db.owner &&
      !dialog.open &&
      !el("#tools").contains(document.activeElement)
    ) {
      const feed = await (await fetch("/admin/feed")).json();
      if (feed[0]?.eventId !== db.history[0]?.eventId) {
        db.history = feed;
        render();
      }
    }
  } catch {
    if (page === "sessions")
      el("#out").textContent = "Connection lost. Retrying…";
  }
}
setInterval(presence, 15000);
function specialPage() {
  if (
    ![
      "categories",
      "profit",
      "taxes",
      "sessions",
      "pins",
      "integrations",
      "notifications",
    ].includes(page)
  )
    return false;
  el("#tools").hidden = true;
  el("#tools").replaceChildren();
  const title = document.createElement("h1");
  title.textContent = label(page);
  const refresh = document.createElement("button");
  refresh.textContent = "Refresh";
  refresh.onclick = () => load();
  el("#head").replaceChildren(title, refresh);
  const root = el("#out");
  root.replaceChildren();
  function row(title, detail, action, fn) {
    const item = document.createElement("article"),
      h = document.createElement("strong"),
      p = document.createElement("p");
    h.textContent = title;
    p.textContent = detail;
    item.append(h, p);
    if (action && fn) {
      const b = document.createElement("button");
      b.textContent = action;
      b.onclick = fn;
      item.append(b);
    }
    root.append(item);
  }
  if (page === "categories") {
    for (const category of new Set(db.products.map((p) => p.category))) {
      const items = db.products.filter((p) => p.category === category);
      row(
        category,
        items.length +
          " products · " +
          items.filter((p) => p.hidden).length +
          " hidden",
        "View products",
        () => {
          localStorage.setItem("facet:products", category);
          location.hash = "products";
        },
      );
    }
  }
  if (page === "profit" || page === "taxes") {
    const paid = db.orders.filter(
      (o) => o.reserved && o.state === "paid" && !o.cancelled && !o.refunded,
    );
    if (page === "profit") {
      const f=db.financials;
      if(!f){row("Financial report","Owner or finance access required");return true}
      row(f.missing?"Provisional balance":"Balance before tax",money(f.net));
      row("Collected sales", money(f.collected));
      row("Refunds",money(f.refunds));
      row("Cost of goods",money(f.goods));
      row("Logistics",money(f.delivery),"Review orders",()=>location.hash="orders");
      row("Other order costs",money(f.other));
      row("Operating expenses",money(f.expenses),"Expenses",()=>location.hash="expenses");
      row("Pending COD",money(f.pending),"COD management",()=>location.hash="cod");
      row("Awaiting courier settlement",money(f.settling));
      if(f.missing)row("Incomplete costs",f.missing+" orders need product or logistics costs. Enter zero for a confirmed free service.");
      const chart=document.createElement("article");chart.className="costBars";
      const items=[["Net sales",f.collected-f.refunds],["Goods",f.goods],["Logistics",f.delivery],["Other costs",f.other+f.expenses]];
      const max=Math.max(1,...items.map(i=>i[1]));
      for(const [label,value] of items){const b=document.createElement("div");b.textContent=label+" · "+money(value);const bar=document.createElement("meter");bar.max=max;bar.value=value;bar.setAttribute("aria-label",label);b.append(bar);chart.append(b)}
      root.prepend(chart);
    } else
      for (const o of paid) {
        const complete =
          o.lines.every((l) => l.tax != null && l.tax !== "") &&
          o.total === sum(o.lines, (l) => l.price * l.q);
        row(
          "HM-" + o.id,
          complete
            ? "Tax included in items · " +
                money(
                  sum(
                    o.lines,
                    (l) => (l.price * l.q * l.tax) / (100 + Number(l.tax)),
                  ),
                )
            : "Check tax rates, fees and discounts",
          "View order",
          () => openRow(o, "orders"),
        );
      }
  }
  if (page === "sessions")
    for (const s of db.sessions)
      row(
        s.name + " · " + s.status,
        s.device +
          " · " +
          s.module +
          " · Signed in " +
          new Date(s.start).toLocaleString() +
          " · Last active " +
          new Date(s.active).toLocaleTimeString(),
        "Revoke session",
        async () => {
          if (confirm("Revoke this session?")) {
            await postAccess("presence", { revoke: s.id });
            await presence();
          }
        },
      );
  if (page === "pins") deliveryEditor(root);
  if (db.maintenance && ["integrations", "notifications"].includes(page)) {
    const {lastBackup, backupFailed, queued, failed} = db.maintenance;
    if (page === "integrations" || backupFailed)
      row(backupFailed ? "Backup needs attention" : "Last verified backup",
        lastBackup ? new Date(lastBackup).toLocaleString("en-IN") : "No verified snapshot yet");
    if (page === "integrations" || failed || queued)
      row("Order notifications", queued + " queued · " + failed + " failed after retries",
        failed && db.integrations.Notifications ? "Retry failed" : "", async () => {
          try {
            await postAccess("retry-notifications", {});
            await load();
          } catch {
            row("Retry unavailable", "Check the notification service and refresh.");
          }
        });
  }
  if (page === "integrations")
    for (const [k, v] of Object.entries(db.integrations))
      row(k, v ? "Configured" : "Disabled");
  if (page === "notifications")
    for (const [k, r, title] of alerts()) {
      const key = db.actor + ":seen:" + title;
      row(
        title,
        localStorage.getItem(key) ? "Read" : "Unread",
        "View " + label(k),
        () => {
          localStorage.setItem(key, "1");
          specialPage();
          openRow(r, k);
        },
      );
    }
  if (!root.children.length) row("All clear", "No pending items");
  return true;
}
function enhanceWorkspace(list, total, all) {
  if (el("#start")) {
    const ranges = document.createElement("select");
    ranges.setAttribute("aria-label", "Date range");
    for (const title of [
      "Date range",
      "Today",
      "Yesterday",
      "Last 7 days",
      "Last 15 days",
      "Last 30 days",
      "Last 90 days",
      "This month",
      "Previous month",
      "This year",
      "All dates",
    ])
      ranges.add(new Option(title, title));
    ranges.onchange = () => {
      const n = ranges.selectedIndex;
      if (!n) return;
      let a = new Date(date(Date.now()) + "T12:00:00Z"),
        b = new Date(a);
      if (n === 2) {
        a.setUTCDate(a.getUTCDate() - 1);
        b = new Date(a);
      }
      if (n >= 3 && n <= 6)
        a.setUTCDate(a.getUTCDate() - [6, 14, 29, 89][n - 3]);
      if (n === 7 || n === 8) a.setUTCDate(1);
      if (n === 8) {
        b = new Date(+a - 86400000);
        a.setUTCMonth(a.getUTCMonth() - 1);
      }
      if (n === 9) a.setUTCMonth(0, 1);
      start = n === 10 ? "" : a.toISOString().slice(0, 10);
      end = n === 10 ? "" : b.toISOString().slice(0, 10);
      render();
    };
    el("#tools").prepend(ranges);
  }
  if (page === "history" && db.owner) {
    const b = document.createElement("button");
    b.textContent = "Export history";
    b.onclick = async () => {
      await postAccess("export", { page });
      const data = db.history.filter(
        (r) =>
          (!filter || r.actor === filter) &&
          JSON.stringify(r).toLowerCase().includes(search.toLowerCase()),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      a.download = "activity.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    el("#tools").append(b);
  }
  if (!["overview", "dashboard", "cod", "finance"].includes(page)) return;
  const net = list.filter((o) => o.state === "paid"),
    pending = list.filter((o) => o.state === "cod"),
    unsettled = list.filter((o) => o.collectedAt && !o.settledAt);
  const amount = (rows) => money(sum(rows, (o) => o.total));
  const block = document.createElement("section");
  block.className = "opsStrip";
  block.innerHTML =
    tile("Collected sales", amount(net), "finance") +
    tile("Pending COD", amount(pending), "cod") +
    tile("Awaiting settlement", amount(unsettled), "cod") +
    (db.active == null ? "" : tile("Active now", db.active, "live"));
  block
    .querySelectorAll("button")
    .forEach((b, i) =>
      b.insertAdjacentHTML("afterbegin", svg(symbols[[4, 1, 5, 3][i]])),
    );
  el("#out").prepend(block);
  const note = document.createElement("p");
  note.className = "opsStamp";
  note.textContent =
    (page === "overview" ? "Welcome, " + db.actor + "   /   " : "") +
    "Updated " +
    new Date(db.at).toLocaleString("en-IN", { timeZone: db.timezone }) +
    " · " +
    db.timezone;
  if (start && end && start <= end) {
    const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1,
      from = new Date(Date.parse(start) - days * 86400000)
        .toISOString()
        .slice(0, 10);
    const prev = all.filter((o) => o.date >= from && o.date < start);
    const base = sum(prev, (o) => o.total);
    note.textContent +=
      " · Previous " +
      days +
      " days " +
      money(base) +
      (base ? " (" + ((total / base - 1) * 100).toFixed(1) + "%)" : "");
  }
  block.before(note);
  if (page === "dashboard" || page === "overview") showFulfilmentChart(list);
}

function reportSummary(records) {
  const panel = document.createElement("section");
  panel.id = "summary";
  panel.setAttribute("aria-live", "polite");
  const inventory = page === "inventory" || (page === "reports" && report === "Inventory");
  const grouped = page === "reports" && !inventory && report !== "Sales";
  const active = records.filter(order => order.reserved && !order.cancelled && !order.refunded);
  const metrics = inventory ? [
    ["Units on hand", sum(records, row => row.stock)],
    ["Out of stock", records.filter(row => !row.stock).length],
    ["Backordered units", sum(records, row => row.committed)],
    ["Units to source", sum(records, row => row.shortage)]
  ] : grouped ? [
    ["Groups", records.length],
    [report === "Products" ? "Units" : "Orders", sum(records, row => row.units)],
    [report === "Discounts" ? "Savings" : "Order value", money(sum(records, row => row.value))]
  ] : [
    ["Awaiting review", active.filter(row => row.review === "Pending").length],
    ["Ready for dispatch", active.filter(row => row.review !== "Pending" && !row.awaitingStock && row.fulfilment === "Unfulfilled").length],
    ["Awaiting stock", active.filter(row => row.awaitingStock).length],
    ["Collected", money(sum(active, row => row.state === "paid" ? row.total : 0))],
    ["COD due", money(sum(active, row => row.state === "cod" ? row.total : 0))]
  ];
  for (const [name, value] of metrics) {
    const item = document.createElement("div");
    item.textContent = name;
    const number = document.createElement("strong");
    number.textContent = value;
    item.append(number);
    panel.append(item);
  }
  return panel;
}

function showFulfilmentChart(orders) {
  const chart = document.createElement("article");
  chart.className = "fulfilmentChart";
  const headline = document.createElement("h3");
  headline.textContent = "Fulfilment · " + orders.length + " orders";
  chart.append(headline);
  const track = document.createElement("div");
  track.className = "fulfilmentTrack";
  chart.append(track);
  const groups = new Map();
  for (const order of orders) {
    const stage = order.review === "Pending" ? "Awaiting review" : order.awaitingStock ? "Awaiting stock" : order.fulfilment || "Processing";
    groups.set(stage, (groups.get(stage) || 0) + 1);
  }
  if (!orders.length) chart.append("No orders in this period");
  const colors = ["#ba1529", "#30486b", "#148568", "#b56a12", "#795ba5"];
  let index = 0;
  for (const [stage, count] of groups) {
    const amount = count / orders.length * 100;
    const part = document.createElement("span");
    part.style.width = amount + "%";
    part.style.backgroundColor = colors[index++ % colors.length];
    track.append(part);
    const caption = document.createElement("span");
    caption.style.borderColor = part.style.backgroundColor;
    caption.textContent = stage + " · " + count + " (" + Math.round(amount) + "%)";
    chart.append(caption);
  }
  el("#out .tiles").after(chart);
}

function deliveryEditor(root) {
  if (!db.owner || !db.delivery) {
    root.textContent = "Owner access required.";
    return;
  }
  let settings = db.delivery;
  let offset = 0;
  let saving = false;
  const pageSize = 15;
  const panel = document.createElement("article");
  panel.className = "pinManager";
  root.append(panel);
  panel.innerHTML = `
    <div class="row"><strong class="checkoutState"></strong><button class="codToggle"></button></div>
    <p class="requirements"></p>
    <div class="row"><input type="search" inputmode="numeric" aria-label="Search PIN codes" placeholder="Search PIN codes">
    <select aria-label="Filter by state"><option value="">All states</option></select>
    <button class="primary addPin">Add PIN code</button></div>
    <form hidden>
      <label>PIN code <input name="pin" required inputmode="numeric" maxlength="6" pattern="[1-9][0-9]{5}"></label>
      <fieldset><legend>Delivery states</legend></fieldset>
      <div class="row"><button class="primary">Save PIN code</button><button type="button" class="cancelPin">Cancel</button></div>
    </form>
    <p role="status"></p><div class="pinRows"></div>
    <div class="row"><button class="prevPin">Previous</button><span></span><button class="nextPin">Next</button></div>`;
  const get = selector => panel.querySelector(selector);
  const form = get("form");
  const search = get("input[type=search]");
  const filter = get("select");
  const toggle = get(".codToggle");
  const note = get("[role=status]");
  for (const state of settings.states) {
    filter.add(new Option(state, state));
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "states";
    box.value = state;
    label.append(box, state);
    get("fieldset").append(label);
  }
  function open(pin = "") {
    form.hidden = false;
    form.dataset.original = pin;
    form.elements.pin.value = pin;
    for (const box of form.querySelectorAll("input[type=checkbox]"))
      box.checked = pin ? settings.areas[pin].includes(box.value) : box.value === filter.value;
    note.textContent = "";
    form.elements.pin.focus();
    form.scrollIntoView({block:"nearest"});
  }
  async function save(change) {
    if (saving) return;
    saving = true;
    panel.inert = true;
    note.textContent = "Saving…";
    try {
      const response = await fetch("/admin/delivery-settings", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({...change, version: settings.version})
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Could not save. Refresh and try again.");
      settings = db.delivery = result;
      db.integrations["COD checkout"] = settings.ordering;
      form.hidden = true;
      if (change.action === "save") {
        search.value = change.pin;
        filter.value = "";
        offset = 0;
      }
      note.textContent = change.action === "remove" ? "PIN removed." : "Changes saved.";
    } catch (error) {
      note.textContent = error.message;
    } finally {
      panel.inert = false;
      saving = false;
      draw();
    }
  }
  function draw() {
    const codes = Object.keys(settings.areas).sort();
    const matches = codes.filter(pin => pin.includes(search.value.trim()) &&
      (!filter.value || settings.areas[pin].includes(filter.value)));
    offset = Math.min(offset, Math.max(0, Math.floor((matches.length - 1) / pageSize) * pageSize));
    get(".checkoutState").textContent = (settings.ordering ? "COD active" : "Checkout paused") + " · " + codes.length + " PIN codes";
    get(".requirements").textContent = settings.issues.join(" ");
    toggle.textContent = settings.enabled ? "Pause COD" : "Enable COD";
    toggle.disabled = !settings.enabled && settings.issues.length > 0;
    const rows = get(".pinRows");
    rows.replaceChildren();
    if (!matches.length) rows.textContent = "No matching PIN codes.";
    for (const pin of matches.slice(offset, offset + pageSize)) {
      const row = document.createElement("div");
      row.className = "pinLine";
      row.innerHTML = "<strong></strong><span></span><button>Edit</button><button>Remove</button>";
      row.firstChild.textContent = pin;
      row.children[1].textContent = settings.areas[pin].join(", ");
      row.children[2].onclick = () => open(pin);
      row.lastChild.onclick = () => {
        if (confirm("Remove " + pin + " from delivery coverage?")) save({action:"remove", original:pin});
      };
      rows.append(row);
    }
    get(".prevPin").disabled = !offset;
    get(".nextPin").disabled = offset + pageSize >= matches.length;
    get(".prevPin").nextElementSibling.textContent = matches.length ?
      (offset + 1) + "–" + Math.min(matches.length, offset + pageSize) + " of " + matches.length : "0 results";
  }
  toggle.onclick = () => {
    if (confirm(toggle.textContent + " for the storefront?")) save({action:"toggle", enabled:!settings.enabled});
  };
  get(".addPin").onclick = () => open();
  get(".cancelPin").onclick = () => { form.hidden = true; note.textContent = ""; };
  form.onsubmit = event => {
    event.preventDefault();
    save({ action:"save", original:form.dataset.original, pin:form.elements.pin.value,
      states:new FormData(form).getAll("states") });
  };
  search.oninput = filter.onchange = () => { offset = 0; draw(); };
  get(".prevPin").onclick = () => { offset -= pageSize; draw(); };
  get(".nextPin").onclick = () => { offset += pageSize; draw(); };
  draw();
}
