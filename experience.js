let syncing = false,
  profileKey = "",
  queue = Promise.resolve();
function saveRemote(key, data, previous) {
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
  const patch = field !== "addresses" && !!previous;
  if (patch) {
    for (const id of Object.keys(copy))
      if (copy[id] === previous[id]) delete copy[id];
    if (!Object.keys(copy).length) return;
  }
  queue = queue
    .then(() => api("profile", { email, update: { field, data: copy, patch } }))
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
      for (const key of Object.keys(localStorage))
        if (key.startsWith("hm-flow-") || key === "hm-purchases")
          localStorage.removeItem(key);
      location.replace("/");
    }
    return;
  }
  const p = await api("profile", { email: user.profileKey });
  profileKey = user.profileKey;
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
    document.dispatchEvent(new Event("wishlist-change"));
    renderProducts();
  } finally {
    syncing = false;
  }
  if (merge) {
    saveRemote("hind-machines-cart-v1", cart, p.cart || {});
    saveRemote("hind-machines-saved-v1", saved, p.saved || {});
  }
  const hub = document.querySelector("#accountOrders");
  if (hub) {
    hub.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Your orders · " + p.orders.length;
    hub.append(heading);
    if(document.querySelector("#hub-orders #accountOrders")){
      const panel=document.createElement("div");panel.className="ticketList";
      document.querySelector("#account .ticketList")?.remove();
      document.querySelector("#account").append(panel);
      api("support",{}).then(items=>{
        if(!items.length)return;
        panel.innerHTML="<h3>Support requests</h3>";
        for(const item of items){
          const title=document.createElement("strong"),summary=document.createElement("p");
          title.textContent=item.id+" · "+item.status;summary.textContent=item.body;
          panel.append(title,summary)
        }
      }).catch(()=>panel.textContent="Could not load support requests.");
    }
    if(!p.orders.length)hub.insertAdjacentHTML("beforeend",'<div class="hubBlank"><img width="80" height="80" alt="" src="/hind-machines-logo.png"><strong>No orders yet</strong><a class="primary" href="/?page=home#catalog">Shop equipment</a></div>');
    for (const o of p.orders) {
      const row = document.createElement("button");
      row.className = "accountOrder";
      row.textContent =
        "HM-" +
        o.id +
        "   ·   " +
        money.format(o.total) +
        "   ·   " +
        (o.review === "Pending" ? "Awaiting approval" : o.fulfilment) +
        "  ›";
      const text=row.textContent;
      row.replaceChildren();
      const info=document.createElement("span"),status=document.createElement("small");
      info.textContent=o.lines[0]?.name||"Order";
      status.textContent=text;
      const product=catalog.find(x=>x.id===o.lines[0]?.id);
      if(product){const image=new Image();image.src=product.image;image.alt="";row.append(image)}
      info.append(status);row.append(info);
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
  if(o.fulfilment==="Unfulfilled"&&o.lines.some(l=>l.backorder))d.querySelector("p").textContent+=" · Awaiting stock";
  for (const l of o.lines) {
    const line = document.createElement("p");
    line.textContent =
      l.q + " × " + l.name + " · " + money.format(l.price * l.q);
    d.querySelector(".lineItems").append(line);
  }
  if (o.fulfilment === "Delivered" || o.cancelled || o.refunded) {
    const reorder = document.createElement("button");
    reorder.textContent = "Add available items again";
    reorder.onclick = () => {
      let added = 0;
      let requested = 0;
      for (const line of o.lines) {
        requested += line.q;
        const product = catalog.find(item => item.id === line.id);
        if (!product?.price || !product.limit) continue;
        const quantity = Math.min(line.q, product.limit - (cart[line.id] || 0));
        if (quantity <= 0) continue;
        cart[line.id] = (cart[line.id] || 0) + quantity;
        added += quantity;
      }
      if (!added) {
        reorder.textContent = "No more units available";
        return;
      }
      save("hind-machines-cart-v1", cart);
      updateCart();
      d.close();
      showScreen("cart");
      announce(added + " of " + requested + " units added at current prices.");
    };
    d.append(reorder);
  }
  document.body.append(d);
  d.querySelector("button").onclick = () => d.close();
  d.onclose = () => d.remove();
  d.showModal();
  showRoute(d.querySelector(".journey"), o);
  if (!o.cancelled && !o.refunded) {
    if (o.review !== "Pending") invoiceButton(d, o.id);
    if (o.method === "cod" && o.fulfilment === "Unfulfilled" && !o.tracking) {
      const cancel = document.createElement("button");
      cancel.textContent = "Cancel order";
      cancel.onclick = async () => {
        if (!confirm("Cancel this order?")) return;
        cancel.disabled = true;
        try {
          await api("cancel", { id: o.id });
          d.close();
          await syncCustomer(buyer());
        } catch (e) {
          cancel.disabled = false;
          d.querySelector("p").textContent = e.message;
        }
      };
      d.append(cancel);
    }
  }
}
function showRoute(host, o) {
  if (!host) return;
  if (o.review === "Denied") {
    host.classList.add("orderDecision");
    host.textContent = "Order denied · " + o.denialReason + " · No payment due.";
    return;
  }
  if (o.cancelled || o.fulfilment === "Cancelled" || o.refunded) {
    host.textContent = o.refunded ? "Payment refunded" : "Order cancelled";
    return;
  }
  const labels = [
    o.review === "Pending" ? "Awaiting approval" : o.awaitingStock ? "Awaiting stock" : "Confirmed",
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
function invoiceButton(host, id, internal = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "invoiceBtn";
  b.textContent = "View invoice";
  b.onclick = async () => {
    b.disabled = true;
    try {
      const r = await fetch(internal ? window.invoiceEndpoint : "/receipt", {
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
