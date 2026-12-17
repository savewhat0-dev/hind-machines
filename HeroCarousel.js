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
  let index = 0,
    generation = 0,
    timer,
    visible = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function schedule() {
    clearTimeout(timer);
    if (
      visible &&
      !document.hidden &&
      !motion.matches &&
      !hero.matches(":focus-within") &&
      slides.length > 1
    )
      timer = setTimeout(() => show(index + 1), 5500);
  }
  document.addEventListener("visibilitychange", schedule);
  hero.addEventListener("focusin", schedule);
  hero.addEventListener("focusout", () => queueMicrotask(schedule));
  motion.addEventListener("change", schedule);
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.25;
      schedule();
    },
    { threshold: 0.25 },
  ).observe(hero);

  function show(n) {
    schedule();

    index = slideIndex(n, slides.length);
    const s = slides[index],
      id = ++generation;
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
  show(0);
}
