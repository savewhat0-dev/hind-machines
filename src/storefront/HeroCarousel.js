function installCarousel(hero, slides) {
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
  function button(label, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.className = "tick";
    b.onclick = fn;
    controls.append(b);
    return b;
  }
  let index = 0,
    start;
  const dots = slides.map((s, i) => button("Slide " + (i + 1), () => show(i)));
  let generation = 0;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let timer,
    paused = motion.matches,
    visible = false;
  try {
    paused ||= sessionStorage.getItem("hm-pause") === "true";
  } catch {}
  const toggle = button("Pause slideshow", () => {
    paused = !paused;
    try {
      sessionStorage.setItem("hm-pause", String(paused));
    } catch {}
    update();
  });
  toggle.className = "rotation";
  const transport = document.createElement("div");
  transport.className = "transport";
  const arrows = document.createElement("div");
  arrows.className = "directions";
  const prev = button("Previous slide", () => show(index - 1)),
    nextSlide = button("Next slide", () => show(index + 1));
  prev.className = nextSlide.className = "step";
  drawControl(prev, "M15 4 7 12 15 20 17 18 11 12 17 6Z");
  drawControl(nextSlide, "M9 4 17 12 9 20 7 18 13 12 7 6Z");
  arrows.append(prev, nextSlide);
  transport.append(toggle, arrows);
  controls.append(transport);
  watchControls(controls, schedule);

  controls.hidden = slides.length < 2;
  function schedule() {
    clearTimeout(timer);
    if (
      paused ||
      controls.matches(":focus-within") ||
      (matchMedia("(hover:hover)").matches && controls.matches(":hover")) ||
      !visible ||
      document.hidden ||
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
    drawControl(
      toggle,
      paused ? "M6 3 21 12 6 21Z" : "M5 4h5v16H5zM14 4h5v16h-5z",
    );
    schedule();
  }
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.25;
      schedule();
    },
    { threshold: 0.25 },
  ).observe(hero);

  motion.addEventListener("change", () => {
    paused = motion.matches;
    update();
  });
  update();
  function show(n) {
    schedule();

    index = slideIndex(n, slides.length);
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
      if (id > 1 && !motion.matches)
        get(".hero-copy").animate([{ opacity: 0.1 }, { opacity: 1 }], {
          duration: 460,
          easing: "ease-in-out",
        });
    };
    next.onerror = () => {
      if (id === generation) schedule();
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
    if (!start) return;
    const end = e.changedTouches[0],
      dx = start.clientX - end.clientX,
      dy = start.clientY - end.clientY;
    start = null;
    const direction = swipeDirection(dx, dy);
    if (direction) show(index + direction);
  });
  show(0);
}
