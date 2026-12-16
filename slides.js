(() => {
  let consent = false;
  const signals =
    navigator.doNotTrack === "1" || navigator.globalPrivacyControl;
  try {
    consent = !signals && localStorage.getItem("hm-analytics") === "yes";
  } catch {}
  const control = document.createElement("button");
  control.className = "analyticsChoice";
  control.type = "button";
  document.querySelector("footer")?.append(control);
  function describe() {
    control.textContent = consent
      ? "Usage analytics · On"
      : "Usage analytics · Off";
    control.setAttribute("aria-pressed", consent);
    control.disabled = !!signals;
  }
  describe();
  control.onclick = () => {
    if (
      !consent &&
      !confirm(
        "Allow anonymous session analytics, including approximate city when available, to help improve this store?",
      )
    )
      return;
    consent = !consent;
    try {
      localStorage.setItem("hm-analytics", consent ? "yes" : "no");
    } catch {}
    describe();
    send(consent ? "visit" : "forget");
  };
  const send = (kind) =>
    (consent || kind === "forget") &&
    fetch("/event", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        consent,
        screen: params.has("checkout")
          ? "Checkout"
          : params.has("item")
            ? "Product"
            : params.has("category")
              ? "Category"
              : "Shop",
        source: new URLSearchParams(location.search).get("utm_source"),
      }),
    }).catch(() => {});
  send(document.body.classList.contains("in-flow") ? "checkout" : "visit");
  setInterval(() => {
    if (!document.hidden) send("pulse");
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) send("pulse");
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("#item-add,.add")) send("cart");
  });
  for (const p of store.pages) {
    const a = document.createElement("a");
    a.textContent = p.title;
    a.href = "/pages/" + p.slug;
    document.querySelector(".nav").append(a);
  }
  const hero = document.querySelector(".hero"),
    slides = store.slides;
  if (
    !document.body.classList.contains("in-flow") &&
    "IntersectionObserver" in window
  ) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const watch = new IntersectionObserver(
      (entries) => {
        let i = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          watch.unobserve(entry.target);
          if (!reduce.matches)
            entry.target.animate(
              [
                { opacity: 0.68, translate: "0 12px" },
                { opacity: 1, translate: "0 0" },
              ],
              {
                duration: 380,
                delay: Math.min(i++, 5) * 36,
                easing: "cubic-bezier(.2,.8,.2,1)",
                fill: "backwards",
              },
            );
        }
      },
      { threshold: 0.03 },
    );
    const grid = document.querySelector("#products");
    const scan = () =>
      document
        .querySelectorAll(
          "#products .product:not([data-revealed]),#categories .category:not([data-revealed])",
        )
        .forEach((card) => {
          card.dataset.revealed = "1";
          watch.observe(card);
        });
    scan();
    if (grid) new MutationObserver(scan).observe(grid, { childList: true });
  }
  if (!hero) return;
  if (!slides.length) {
    hero.hidden = true;
    hero.style.setProperty("display", "none", "important");
    return;
  }
  const get = (s) => hero.querySelector(s),
    image = get(".banner-photo"),
    title = get("h1"),
    link = get(".hero-actions a");
  hero.tabIndex = 0;
  hero.setAttribute("aria-roledescription", "carousel");
  const controls = document.createElement("div");
  controls.className = "ticker";
  hero.append(controls);
  function button(label, fn, dir) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", label);
    if (dir)
      b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${dir < 0 ? 180 : 0}deg)"><path d="m9 5 7 7-7 7" stroke="currentColor" fill="none" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
    else b.className = "tick";
    b.onclick = fn;
    controls.append(b);
    return b;
  }
  let index = 0,
    start;
  button("Previous slide", () => show(index - 1), -1);
  const dots = slides.map((s, i) => button("Slide " + (i + 1), () => show(i)));
  button("Next slide", () => show(index + 1), 1);
  let generation = 0;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let timer,
    paused = motion.matches,
    hovering = false,
    visible = false;
  const toggle = button("Pause slideshow", () => {
    paused = !paused;
    update();
  });
  toggle.className = "rotation";
  controls.prepend(toggle);
  controls.hidden = slides.length < 2;
  function schedule() {
    clearTimeout(timer);
    if (
      paused ||
      hovering ||
      !visible ||
      document.hidden ||
      hero.matches(":focus-within") ||
      slides.length < 2
    )
      return;
    timer = setTimeout(() => show(index + 1), 5500);
  }
  function update() {
    toggle.setAttribute(
      "aria-label",
      paused ? "Play slideshow" : "Pause slideshow",
    );
    toggle.innerHTML =
      '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="' +
      (paused ? "M6 3 21 12 6 21Z" : "M5 4h5v16H5zM14 4h5v16h-5z") +
      '"/></svg>';
    schedule();
  }
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.25;
      schedule();
    },
    { threshold: 0.25 },
  ).observe(hero);
  hero.addEventListener("pointerenter", (e) => {
    hovering = e.pointerType === "mouse";
    schedule();
  });
  hero.addEventListener("pointerleave", () => {
    hovering = false;
    schedule();
  });
  hero.addEventListener("focusin", schedule);
  hero.addEventListener("focusout", () => queueMicrotask(schedule));
  document.addEventListener("visibilitychange", schedule);
  motion.addEventListener("change", () => {
    paused = motion.matches;
    update();
  });
  update();
  function show(n) {
    schedule();
    const dir = n < index ? -1 : 1;
    index = (n + slides.length) % slides.length;
    const s = slides[index],
      id = ++generation;
    dots.forEach((d, i) => d.setAttribute("aria-current", String(i === index)));
    const next = new Image();
    next.onload = () => {
      if (id !== generation) return;
      if (id > 1 && !motion.matches) {
        const old = image.cloneNode();
        old.alt = "";
        old.removeAttribute("id");
        old.setAttribute("aria-hidden", "true");
        old.style.cssText =
          "position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;animation:none!important";
        image.after(old);
        const fade = old.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 440,
          easing: "ease-out",
        });
        fade.onfinish = () => old.remove();
      }
      image.src = next.src;
      image.alt = s.alt;
      const end = document.createElement("span");
      end.textContent = ".";
      title.replaceChildren(s.title, document.createElement("br"), s.line, end);
      get(".hero-sub").textContent = s.caption;
      link.href = s.product
        ? "/?page=products&item=" + s.product
        : "/?page=home#catalog";
      link.firstChild.textContent = s.product
        ? "View product "
        : "Shop all equipment ";
      if (id > 1 && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
        for (const [el, x] of [
          [image, 12],
          [get(".hero-copy"), 14],
        ])
          el.animate(
            [
              { opacity: 0.35, transform: "translateX(" + dir * x + "px)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 410, easing: "cubic-bezier(.16,.8,.25,1)" },
          );
      }
    };
    next.src = "/media/" + s.image + ".webp";
  }
  hero.addEventListener("keydown", (e) => {
    if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
      e.preventDefault();
      show(index + (e.key === "ArrowRight" ? 1 : -1));
    }
  });
  hero.addEventListener("touchstart", (e) => (start = e.touches[0]), {
    passive: true,
  });
  hero.addEventListener("touchend", (e) => {
    const end = e.changedTouches[0],
      dx = start.clientX - end.clientX;
    if (Math.abs(dx) > Math.max(45, Math.abs(start.clientY - end.clientY)))
      show(index + Math.sign(dx));
  });
  if (
    matchMedia("(hover:hover) and (prefers-reduced-motion:no-preference)")
      .matches
  ) {
    hero.onpointermove = (e) => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty(
        "--x",
        ((e.clientX - r.left) / r.width - 0.5) * 7 + "px",
      );
      hero.style.setProperty(
        "--y",
        ((e.clientY - r.top) / r.height - 0.5) * 5 + "px",
      );
    };
    hero.onpointerleave = () => {
      hero.style.removeProperty("--x");
      hero.style.removeProperty("--y");
    };
  }
  show(0);
})();
