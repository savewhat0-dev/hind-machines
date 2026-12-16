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
  installCarousel(hero,slides);
})();
