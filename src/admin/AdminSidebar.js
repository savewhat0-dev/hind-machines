const small = () => innerWidth <= 820;
function installSidebar() {
  const panel = el("aside"),
    menu = el("#menu");
  panel.id = "mis-navigation";
  menu.setAttribute("aria-controls", panel.id);
  function item(key) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.go = key;
    b.textContent = label(key);
    b.setAttribute("aria-label", label(key));
    return b;
  }
  panel.replaceChildren(item("overview"));
  for (const [group, keys] of Object.entries(groups)) {
    const detail = document.createElement("details"),
      summary = document.createElement("summary");
    summary.textContent = group;
    summary.setAttribute("aria-label", group);
    detail.open = true;
    detail.append(summary, ...keys.split(" ").map(item));
    panel.append(detail);
    summary.addEventListener("click", (e) => {
      if (!small() && document.body.classList.contains("fold")) {
        e.preventDefault();
        document.body.classList.remove("fold");
        detail.open = true;
      }
    });
  }
  const sync = () => {
    const closed = document.body.classList.contains("fold");
    menu.setAttribute("aria-expanded", String(!closed));
    panel.inert = small() && closed;
  };
  if (small()) document.body.classList.add("fold");
  menu.onclick = () => document.body.classList.toggle("fold");
  new MutationObserver(sync).observe(document.body, {
    attributeFilter: ["class"],
  });
  window.addEventListener("resize", sync);
  sync();
}
