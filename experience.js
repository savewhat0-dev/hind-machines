function staffChoice(links, config) {
  const option = document.createElement("div");
  option.className = "staffChoice";
  option.innerHTML = `<div class="orRule">or</div>${config.staff ? '<a href="/admin">Open staff dashboard ›</a>' : '<details><summary>Staff sign in · User ID and password</summary><form><label>User ID<input name="name" required autocomplete="username"></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Open dashboard</button><p role="alert"></p></form></details>'}`;
  links.append(option);
  const form = option.querySelector("form");
  if (form)
    form.onsubmit = async (e) => {
      e.preventDefault();
      const b = form.querySelector("button");
      b.disabled = true;
      b.textContent = "Signing in…";
      try {
        await api("staff-login", Object.fromEntries(new FormData(form)));
        if (!(await api("session")).staff)
          throw Error("Your staff session could not be saved. Allow cookies for this site and try again.");
        location.assign("/admin");
      } catch (e) {
        option.querySelector("p").textContent = e.message;
        b.disabled = false;
        b.textContent = "Open dashboard";
      }
    };
}
let syncing = false,
  profileKey = "",
  queue = Promise.resolve();
function saveRemote(key, data) {
  const field =
    key === "hind-machines-cart-v1"
      ? "cart"
      : key === "hind-machines-saved-v1"
        ? "saved"
        : key === "hm-addresses-" + profileKey
          ? "addresses"
          : "";
  if (!profileKey || !field || syncing) return;
  const email = profileKey,
    copy = structuredClone(data);
  queue = queue
    .then(() => api("profile", { email, update: { field, data: copy } }))
    .catch(() => announce("Saved locally. Account sync unavailable."));
}
async function syncCustomer(user, merge = false) {
  const prev = profileKey;
  profileKey = "";
  if (!user) {
    if (prev) {
      localStorage.removeItem("hind-machines-cart-v1");
      localStorage.removeItem("hind-machines-saved-v1");
      localStorage.removeItem("hm-addresses-" + prev);
      location.replace("/");
    }
    return;
  }
  const p = await api("profile", { email: user.email });
  profileKey = user.email;
  syncing = true;
  try {
    for (const [field, state] of [
      ["cart", cart],
      ["saved", saved],
    ]) {
      const source = merge
        ? {
            ...p[field],
            ...Object.fromEntries(Object.entries(state).filter(([, v]) => v)),
          }
        : p[field] || state;
      for (const product of catalog) {
        const v = source[product.id];
        if (field === "cart")
          state[product.id] = product.price
            ? Math.min(product.limit || 99, Number(v) || 0)
            : 0;
        else state[product.id] = !!v;
      }
      save("hind-machines-" + field + "-v1", state);
    }
    if (p.addresses) save("hm-addresses-" + profileKey, p.addresses);
    updateCart();
    renderProducts();
  } finally {
    syncing = false;
  }
  if (merge) {
    saveRemote("hind-machines-cart-v1", cart);
    saveRemote("hind-machines-saved-v1", saved);
  }
  const hub = document.querySelector("#accountOrders");
  if (hub) {
    hub.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Your orders · " + p.orders.length;
    hub.append(heading);
    for (const o of p.orders) {
      const row = document.createElement("button");
      row.className = "accountOrder";
      row.textContent =
        "HM-" +
        o.id +
        "   ·   " +
        money.format(o.total) +
        "   ·   " +
        o.fulfilment +
        "  ›";
      row.onclick = () => orderPanel(o);
      hub.append(row);
    }
  }
}
function orderPanel(o) {
  const d = document.createElement("dialog");
  d.className = "orderPanel";
  d.innerHTML =
    '<button class="exitPanel">Close</button><h2>Track order</h2><p></p><div class="journey"></div><div class="lineItems"></div>';
  d.querySelector("p").textContent =
    "HM-" + o.id + " · " + o.fulfilment + " · " + money.format(o.total);
  for (const l of o.lines) {
    const line = document.createElement("p");
    line.textContent =
      l.q + " × " + l.name + " · " + money.format(l.price * l.q);
    d.querySelector(".lineItems").append(line);
  }
  document.body.append(d);
  d.querySelector("button").onclick = () => d.close();
  d.onclose = () => d.remove();
  d.showModal();
  showRoute(d.querySelector(".journey"), o);
  invoiceButton(d, o.id);
}
function showRoute(host, o) {
  if (!host) return;
  if (o.cancelled || o.fulfilment === "Cancelled" || o.refunded) {
    host.textContent = o.refunded ? "Payment refunded" : "Order cancelled";
    return;
  }
  const labels = [
    "Confirmed",
    "Packed",
    "Shipped",
    "Out for delivery",
    "Delivered",
  ];
  const index =
    o.stage ??
    Math.max(
      0,
      [
        "Unfulfilled",
        "Packed",
        "Dispatched",
        "Out for delivery",
        "Delivered",
      ].indexOf(o.fulfilment),
    );
  host.classList.add("routeArt");
  const stop = [0, 0, 1, 1, 2][index],
    marker = [
      [16, 42],
      [50, 26],
      [89, 7],
    ][stop];
  host.innerHTML = `<div class="routeScene"><img src="/delivery-route.png" width="1672" height="941" alt="Delivery route from the warehouse through the sorting hub to your home"><div class="activePoint" style="left:${marker[0]}%;top:${marker[1]}%"></div>
<svg class="routeShine" viewBox="0 0 1672 941" aria-hidden="true"><path d="M412 755 C520 689 728 748 824 589" pathLength="100"/><path d="M975 560 Q1022 538 1050 533 M1216 488 Q1420 454 1443 414" pathLength="100" style="opacity:${index >= 2 ? 1 : 0}"/></svg></div>
<div class="routeProgress"><strong>${labels[index]}</strong><small>${index + 1} / 5</small></div>
<div class="routeSteps"><div aria-hidden="true" class="tinyTruck" style="--start:${Math.max(0, index - 1) * 20 + 10}%;--end:${index * 20 + 10}%"><svg viewBox="0 0 50 30"><path fill="#fff" stroke="#1460c1" stroke-width="2" d="M2 3h28v21H2Z"/><path fill="#1869ca" d="M31 8h11l7 10v6H31Z"/><path fill="#deefff" d="M34 11h6l4 6H34Z"/><path fill="#fcaa2f" d="M10 8h12v10H10Z"/><g fill="#253650" stroke="white" stroke-width="1.5"><circle cx="11" cy="24" r="5"/><circle cx="39" cy="24" r="5"/></g></svg></div>${labels.map((label, i) => '<i title="' + label + '" class="' + (i <= index ? "done" : "") + '"></i>').join("")}</div>`;
  if (o.tracking) {
    const line = document.createElement("p");
    line.textContent = "Tracking · " + o.tracking;
    host.append(line);
  }
}
function invoiceButton(host, id, admin = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "invoiceBtn";
  b.textContent = "View invoice";
  b.onclick = async () => {
    b.disabled = true;
    try {
      const r = await fetch(admin ? "/admin/invoice" : "/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      const esc = (x) =>
        String(x ?? "")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
      const price = (n) =>
        (n / 100).toLocaleString("en-IN", {
          style: "currency",
          currency: "INR",
        });
      const { invoice, seller, address: a, rows, local } = data;
      const tax = rows.reduce((n, l) => n + l.taxAmount, 0);
      const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HM-${esc(id)}</title><style>body{margin:6vw auto;padding:20px;max-width:850px;font:15px/1.6 system-ui;color:#202126}h2{color:#c40818}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:9px;border-bottom:1px solid #ddd}div{overflow:auto}button{float:right;background:#161619;color:white;border:0;padding:12px;border-radius:12px}@media print{button{display:none}}</style><button onclick="print()">Print / Save PDF</button><h2>HIND MACHINES</h2><h1>${invoice ? "Tax invoice " + esc(invoice.number) : "Order receipt · GST draft"}</h1>HM-${esc(id)} · ${esc(invoice?.date || "Not a tax invoice")}<p>${esc(seller.name)} ${esc(seller.address)}<br>GSTIN ${esc(seller.gstin || "Unconfigured")}</p><hr><b>Delivery and place of supply</b><p>${[a.name, a.house, a.street, a.area, a.city, a.state, a.pin].map(esc).join(", ")}</p><div><table><tr><th>Item / HSN</th><th>Qty</th><th>Unit price</th><th>Taxable</th><th>GST</th><th>Amount</th></tr>${rows.map((l) => "<tr><td>" + esc(l.name) + " · " + esc(l.hsn || "—") + "</td><td>" + l.q + "</td><td>" + price(l.price * 100) + "</td><td>" + (l.tax !== "" ? price(l.base) : "—") + "</td><td>" + (l.tax !== "" ? esc(l.tax) + "%" : "—") + "</td><td>" + price(l.amount) + "</td></tr>").join("")}</table></div><p>${local ? "CGST " + price(Math.floor(tax / 2)) + " · SGST " + price(Math.ceil(tax / 2)) : "IGST " + price(tax)}</p><h2>Total ${price(data.total * 100)}</h2><small>Delivery and discounts allocated proportionally. Amounts include configured GST.</small>`;
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      const aLink = document.createElement("a");
      aLink.href = url;
      aLink.target = "_blank";
      aLink.rel = "noopener";
      aLink.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      b.textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
  host.append(b);
}
