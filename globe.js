/* Spherical projection of hex cells sampled from Natural Earth land polygons. */
window.liveEarth = async function () {
  if (document.querySelector("#world")) return;
  const root = document.querySelector("#out");
  const icon = (id, label, path) =>
    '<button id="' +
    id +
    '" title="' +
    label +
    '" aria-label="' +
    label +
    '">' +
    svg(path) +
    "</button>";
  root.innerHTML = `<div id="world">
<canvas id="earthCanvas" tabindex="0" aria-label="Interactive Earth. Drag or use arrow keys to rotate."></canvas>
<div class="lvbar"><div class="lvtitle">${svg("M2 12h20M12 2a10 10 0 1 0 .01 0M12 2a5 10 0 1 0 .01 0")}Live View <small class="lvtime">Loading…</small></div>
<div class="lvtools"><input type="search" list="places" placeholder="Search location" aria-label="Search location"><datalist id="places"></datalist>
${icon("stream", "Streamer mode", "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0")}
${icon("mapmode", "Switch to map view", "M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17")}
${icon("full", "Full screen", "M4 10V4h6m4 16h6v-6M4 4l6 6m4 4 6 6")}</div></div>
<div class="lvstats"></div><div class="lvlegend"><span>Orders</span><span>Visitors right now</span></div>
<div class="lvzoom">${icon("zin", "Zoom in", "M5 12h14M12 5v14")}${icon("zout", "Zoom out", "M5 12h14")}</div></div>`;
  const world = el("#world"),
    canvas = el("#earthCanvas"),
    ctx = canvas.getContext("2d"),
    stats = el(".lvstats"),
    time = el(".lvtime"),
    input = world.querySelector("input");
  const rad = Math.PI / 180,
    clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
    motion = matchMedia("(prefers-reduced-motion: reduce)");
  let lng = -9,
    lat = 9,
    zoom = 1,
    map = false,
    drag,
    playing = true,
    frame,
    previous = 0,
    w,
    h,
    R,
    cx,
    cy,
    markers = [],
    pin,
    loaded = false,
    cache = [],
    cities = [],
    last;
  const observer = new ResizeObserver(size);
  function size() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const d = Math.min(devicePixelRatio, 2);
    canvas.width = w * d;
    canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    draw();
  }
  function draw() {
    if (!w || !h) return;
    const mobile = w < 810;
    R =
      (map
        ? Math.min(w / 6.3, h / 3.2)
        : mobile
          ? Math.min(w * 0.61, h * 0.27)
          : Math.min(w * 0.49, h * 0.69)) * zoom;
    cx = w * (mobile ? 0.5 : 0.67);
    cy = h * (mobile ? 0.295 : 0.45);
    ctx.clearRect(0, 0, w, h);
    const gradient = (a, b) => {
      const g = ctx.createLinearGradient(0, cy - R, 0, cy + R);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      return g;
    };
    ctx.save();
    if (!map) {
      ctx.shadowColor = "#56c2ad45";
      ctx.shadowBlur = 42;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = gradient("#e0f1ef", "#c2dff6");
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.clip();
    } else {
      ctx.fillStyle = gradient("#e4f3f2", "#c8e3f8");
      ctx.fillRect(0, 0, w, h);
    }
    const L = lng * rad,
      B = lat * rad,
      sl = Math.sin(L),
      cl = Math.cos(L),
      sb = Math.sin(B),
      cb = Math.cos(B);
    const radius = R * rad * 0.487;
    ctx.fillStyle = gradient("#54ceba", "#70aaf1");
    ctx.beginPath();
    for (const [lon, phi, s, c, a, b] of cache) {
      const u = a * cl - b * sl,
        v = b * cl + a * sl;
      if (!map && c * v * cb + s * sb < 0.012) continue;
      const x =
        cx +
        R * (map ? ((lon - L + Math.PI * 5) % (2 * Math.PI)) - Math.PI : c * u);
      const y = cy - R * (map ? phi - B : s * cb - c * v * sb);
      if (x < -radius || x > w + radius || y < -radius || y > h + radius)
        continue;
      const dx = radius * (map ? 1 : v),
        dy = radius * (map ? 0 : -u * sb),
        nx = radius * (map ? 0 : s * u),
        ny = radius * (map ? 1 : c * cb + s * v * sb);
      ctx.moveTo(x + nx, y + ny);
      ctx.lineTo(x + 0.866 * dx + 0.5 * nx, y + 0.866 * dy + 0.5 * ny);
      ctx.lineTo(x + 0.866 * dx - 0.5 * nx, y + 0.866 * dy - 0.5 * ny);
      ctx.lineTo(x - nx, y - ny);
      ctx.lineTo(x - 0.866 * dx - 0.5 * nx, y - 0.866 * dy - 0.5 * ny);
      ctx.lineTo(x - 0.866 * dx + 0.5 * nx, y - 0.866 * dy + 0.5 * ny);
      ctx.closePath();
    }
    ctx.fill();
    for (const [lon, phi, color] of pin ? [...markers, pin] : markers) {
      const a = lon * rad - L,
        b = phi * rad;
      if (!map && Math.cos(b) * Math.cos(a) * cb + Math.sin(b) * sb < 0)
        continue;
      const x =
          cx +
          R *
            (map
              ? ((a + Math.PI * 5) % (Math.PI * 2)) - Math.PI
              : Math.cos(b) * Math.sin(a)),
        y =
          cy -
          R * (map ? b - B : Math.sin(b) * cb - Math.cos(b) * Math.cos(a) * sb);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 7);
      ctx.fill();
      ctx.strokeStyle = "white";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  function loop(t) {
    if (
      playing &&
      !map &&
      !motion.matches &&
      !document.hidden &&
      !drag &&
      t - previous >= 40
    ) {
      lng = ((lng + Math.min(t - previous, 80) * 0.0015 + 540) % 360) - 180;
      previous = t;
      draw();
    }
    if (playing && !motion.matches && world.isConnected)
      frame = requestAnimationFrame(loop);
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(frame);
  }
  window.stopEarth = () => {
    stop();
    observer.disconnect();
    window.refreshEarth = null;
    root.innerHTML = "";
    window.stopEarth = null;
  };
  observer.observe(canvas);
  function scale(n) {
    zoom = clamp(zoom * n, 0.42, 5);
    draw();
  }
  el("#zin").onclick = () => scale(1.22);
  el("#zout").onclick = () => scale(1 / 1.22);
  canvas.onwheel = (e) => {
    e.preventDefault();
    scale(Math.exp(-e.deltaY * 0.001));
  };
  canvas.onpointerdown = (e) => {
    stop();
    drag = [e.clientX, e.clientY, lng, lat];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onlostpointercapture = () => (drag = null);
  canvas.onpointermove = (e) => {
    if (!drag) return;
    lng =
      ((((drag[2] - (e.clientX - drag[0]) / R / rad) % 360) + 540) % 360) - 180;
    lat = clamp(drag[3] + (e.clientY - drag[1]) / R / rad, -85, 85);
    draw();
  };
  canvas.onkeydown = (e) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    stop();
    lng =
      ((lng +
        (e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0) +
        540) %
        360) -
      180;
    lat = clamp(
      lat + (e.key === "ArrowUp" ? 5 : e.key === "ArrowDown" ? -5 : 0),
      -85,
      85,
    );
    draw();
  };
  el("#mapmode").onclick = (e) => {
    stop();
    map = !map;
    zoom = 1;
    if (map && !pin) {
      lng = 0;
      lat = 0;
    }
    e.currentTarget.setAttribute("aria-pressed", map);
    e.currentTarget.title = "Switch to " + (map ? "globe" : "map") + " view";
    e.currentTarget.setAttribute("aria-label", e.currentTarget.title);
    draw();
  };
  el("#stream").onclick = (e) =>
    e.currentTarget.setAttribute(
      "aria-pressed",
      world.classList.toggle("stream"),
    );
  el("#full").onclick = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : world.requestFullscreen();
  function focusCity() {
    const q = input.value.toLowerCase().trim();
    const found =
      cities.find(
        (c) =>
          c[0].toLowerCase() === q || (c[0] + ", " + c[1]).toLowerCase() === q,
      ) || cities.find((c) => c[1]?.toLowerCase() === q);
    if (!found) {
      input.setCustomValidity("Choose a city or country from the list");
      input.reportValidity();
      return;
    }
    stop();
    lng = found[2];
    lat = found[3];
    pin = [lng, lat, "#273347"];
    zoom = 1.35;
    draw();
  }
  input.oninput = () => {
    input.setCustomValidity("");
    const q = input.value.trim().toLowerCase();
    if (!q) {
      pin = null;
      draw();
      return;
    }
    el("#places").innerHTML = cities
      .filter(
        (c) =>
          c[0].toLowerCase().startsWith(q) || c[1]?.toLowerCase().startsWith(q),
      )
      .slice(0, 18)
      .map((c) => '<option value="' + esc(c[0] + ", " + c[1]) + '"></option>')
      .join("");
    if (q.includes(", ")) focusCity();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") focusCity();
  };
  const get = async (path) => {
    const r = await fetch("/admin/" + path);
    if (!r.ok) throw Error();
    return r.json();
  };
  const group = (arr, key, value = () => 1) => {
    const counts = new Map();
    for (const x of arr) {
      const k = key(x);
      if (k) counts.set(k, (counts.get(k) || 0) + value(x));
    }
    return [...counts].sort((a, b) => b[1] - a[1]);
  };
  function update({ sessions, sales, time: now, day }) {
    const active = sessions.filter((s) => s.seen >= now - 300000),
      today = sessions.filter((s) => s.started >= day),
      recent = sales.filter((s) => s.at >= now - 600000);
    const total = sum(sales, (s) => s.total),
      bins = (arr, key, f = () => 1) =>
        Array.from({ length: 24 }, (_, i) =>
          sum(
            arr.filter((s) => Math.floor((s[key] - day) / 3600000) === i),
            f,
          ),
        );
    const line = (a) =>
      '<svg viewBox="0 0 115 26" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="#67cce5" stroke-width="1.5" points="' +
      a
        .map((v, i) => i * 5 + "," + (24 - (v * 22) / Math.max(1, ...a)))
        .join(" ") +
      '"/></svg>';
    const card = (name, text) =>
      '<div class="lvcard"><h2>' + name + "</h2>" + text + "</div>";
    const metric = (name, v, a) =>
      card(name, (a ? line(a) : "") + "<strong>" + v + "</strong>");
    const list = (a) =>
      a.length
        ? a
            .slice(0, 8)
            .map(
              ([k, v]) =>
                '<div class="lvitem"><span>' +
                esc(k) +
                "</span><b>" +
                esc(v) +
                "</b></div>",
            )
            .join("")
        : "<p>No data for this date range</p>";
    const bars = Array.from(
      { length: 20 },
      (_, i) =>
        sessions.filter((s) => Math.floor((now - s.seen) / 30000) === 19 - i)
          .length,
    );
    const html =
      metric("Visitors right now", active.length) +
      metric(
        "Total sales",
        money(total),
        bins(sales, "at", (s) => s.total),
      ) +
      metric("Sessions", today.length, bins(today, "started")) +
      metric("Orders", sales.length, bins(sales, "at")) +
      card(
        "Customer behavior",
        '<div class="lvgrid">' +
          ["Active carts", "Checking out", "Purchased"]
            .map(
              (k, i) =>
                "<div><small>" +
                k +
                "</small><b>" +
                [
                  sessions.filter((s) => s.cart >= now - 600000).length,
                  sessions.filter((s) => s.checkout >= now - 600000).length,
                  recent.length,
                ][i] +
                "</b></div>",
            )
            .join("") +
          '</div><div class="hist" title="Session activity over the last ten minutes">' +
          bars
            .map(
              (n) =>
                '<i style="height:' +
                (n * 100) / Math.max(...bars, 1) +
                '%"></i>',
            )
            .join("") +
          "</div>",
      ) +
      card(
        "Sessions by location",
        list(group(today, (s) => s.city || "Unknown")),
      ) +
      card(
        "New vs returning customers",
        list(
          group(sales, (o) =>
            o.returning ? "Returning orders" : "First orders",
          ),
        ),
      ) +
      card(
        "Total sales by product",
        list(
          group(
            sales.flatMap((o) => o.items),
            (x) => x[0],
            (x) => x[1],
          ).map(([k, v]) => [k, money(v)]),
        ),
      );
    if (last !== html) {
      stats.innerHTML = html;
      last = html;
    }
    markers = [];
    for (const [arr, color] of [
      [active, "#00aef5"],
      [recent, "#9762fa"],
    ]) {
      for (const [name] of group(arr, (x) => x.city)) {
        const c = cities.find((c) => c[0].toLowerCase() === name);
        if (c) markers.push([c[2], c[3], color]);
      }
    }
    time.textContent = "Just now";
    time.title =
      "Updated " + new Date(now).toLocaleTimeString() + " · Today in India";
    draw();
  }
  window.refreshEarth = async () => {
    try {
      if (!loaded) {
        const g = await get("earth");
        cities = g.cities;
        for (let i = 0; i < g.land.length; i += 2) {
          const a = (g.land[i] * rad) / 100,
            b = (g.land[i + 1] * rad) / 100;
          cache.push([
            a,
            b,
            Math.sin(b),
            Math.cos(b),
            Math.sin(a),
            Math.cos(a),
          ]);
        }
        loaded = true;
        if (world.isConnected) loop(performance.now());
      }
      update(await get("live"));
    } catch {
      time.textContent = "Offline · retrying";
    }
  };
  await window.refreshEarth();
};
