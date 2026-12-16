const store = JSON.parse(document.querySelector("#catalog-data").textContent);
const catalog = store.products;
const find = (selector) => document.querySelector(selector);
const results = find("#products");
const categoryList = find("#categories");
const search = find("#query");
const cartDialog = find("#cart-dialog");
const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    saveRemote(key, value);
  } catch {
    /* The storefront still works when storage is unavailable. */
  }
};
const cart = read("hind-machines-cart-v1");
const saved = read("hind-machines-saved-v1");
for (const product of catalog) {
  const quantity = Number(cart[product.id]);
  cart[product.id] =
    product.price !== null && Number.isSafeInteger(quantity) && quantity > 0
      ? Math.min(quantity, product.limit || 99)
      : 0;
}
const params = new URLSearchParams(location.search);
const selectedCategories = new Set(params.getAll("category"));
let department = "";
let savedOnly = params.get("saved") === "1";
let toastTimer;
let chosenPin = "";

const pageSize = 20;
let listingPage = 1;
const page = ["products", "help", "hub"].includes(params.get("page"))
  ? params.get("page")
  : "home";
document.body.dataset.page = page;
search.value = params.get("q") || "";
find('[data-nav="' + page + '"]').setAttribute("aria-current", "page");
if (page === "products") document.title = "Equipment Catalog | Hind Machines";
else if (page === "hub") document.title = "My Hub | Hind Machines";
else if (page === "help") document.title = "Customer Service | Hind Machines";
if (matchMedia("(max-width:760px)").matches) find(".filters").open = false;
const brands = [
  ...new Set(catalog.map((product) => product.brand).filter(Boolean)),
].sort();
const catalogCategories = [
  ...new Set(catalog.map((product) => product.category)),
];
function fillFilter(selector, values, counts) {
  find(selector).innerHTML = values
    .map(
      (value) =>
        '<label><input type="checkbox" value="' +
        value +
        '">' +
        value +
        (counts ? "<small>" + counts(value) + "</small>" : "") +
        "</label>",
    )
    .join("");
}
fillFilter("#brands", brands);
for (const option of document.querySelectorAll("#brands input"))
  option.checked = option.value === params.get("brand");
fillFilter(
  "#filter-categories",
  catalogCategories,
  (category) =>
    catalog.filter((product) => product.category === category).length,
);
fillFilter("#fuels", ["Petrol", "Diesel", "Battery / Electric", "Manual"]);
fillFilter("#availability", ["In Stock", "Out of Stock", "Unavailable"]);
categoryList.innerHTML = catalogCategories
  .map((category, index) => {
    const product = catalog.find((item) => item.category === category);
    return (
      '<button class="category" data-category="' +
      product.category +
      '" style="--i:' +
      index +
      '" aria-pressed="false">' +
      '<img src="' +
      product.image +
      '" alt="" width="125" height="59">' +
      product.category +
      "</button>"
    );
  })
  .join("");

const checked = (selector) =>
  [...document.querySelectorAll(selector + " :checked")].map(
    (input) => input.value,
  );
const relatedCategories = {
  "Angle Grinders": [6],
  "Carburetor Kits": [8],
  "Knapsack Sprayers": [5],
  "Cultivators & Tillers": [2, 7],
};
const categoryTerms = {
  "Angle Grinders": "angle grinder",
  "Power Drills": "drill",
  "Tool Kits": "tool kit",
  "Hand Tools": "hand tool",
  "Knapsack Sprayers": "knapsack",
  "Battery Sprayers": "battery knapsack",
  "Welding Equipment": "welding",
  "Carburetor Kits": "carburetor",
  "Blades & Discs": "blade",
  "Filters & Belts": /filter|belt/,
  "Diesel Engines": /^diesel engine$/,
  "Electric Motors": /^electric motor$/,
};
const matchesCategory = (product, category) => {
  if (
    category === product.category ||
    relatedCategories[category]?.includes(product.id)
  )
    return true;
  if (category === "Cultivators & Tillers")
    return ["Cultivators", "Power Tillers"].includes(product.category);
  const type = (product.type || "").toLowerCase();
  const term = categoryTerms[category];
  return Boolean(
    term && (typeof term === "string" ? type.includes(term) : term.test(type)),
  );
};

const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const index = catalog.map((p) => {
  const name = norm(p.name),
    text = norm(
      [p.name, p.category, p.brand, p.type, p.fuel, ...p.specs].join(" "),
    );
  return { p, name, text, words: text.split(" ") };
});
const vocab = [...new Set(index.flatMap((i) => i.words))];
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = row;
  }
  return prev[b.length];
}
let literal = false;
function rankQuery() {
  const q = norm(search.value).slice(0, 120),
    tokens = q.split(" "),
    scores = new Map(),
    corrected = [];
  const choices = tokens.map((t) => {
    if (!t || literal || vocab.includes(t) || t.length < 4) {
      corrected.push(t);
      return [];
    }
    const near = vocab
      .filter((w) => Math.abs(w.length - t.length) <= 2)
      .map((w) => [w, distance(t, w)])
      .filter((x) => x[1] <= (t.length >= 6 ? 2 : 1))
      .sort((a, b) => a[1] - b[1]);
    corrected.push(
      near.length &&
        near[0][1] !== near[1]?.[1] &&
        !vocab.some((w) => w.includes(t))
        ? near[0][0]
        : t,
    );
    return near.map((x) => x[0]);
  });
  for (const { p, name, text, words } of index) {
    let score = 0;
    if (!q || name === q) score = 0;
    else if (name.includes(q) || norm(p.brand) === q || norm(p.category) === q)
      score = 1;
    else if (text.replaceAll(" ", "").includes(q.replaceAll(" ", "")))
      score = 2;
    else
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (words.includes(t)) score = Math.max(score, 2);
        else if (text.includes(t)) score = Math.max(score, 3);
        else if (choices[i].some((w) => words.includes(w))) score = 4;
        else {
          score = 99;
          break;
        }
      }
    if (score < 99) scores.set(p.id, score);
  }
  return { scores, q, fix: corrected.join(" ") };
}
const corrections = document.createElement("div");
find("#catalog-title").parentElement.append(corrections);
function ranked() {
  const { scores, q, fix } = rankQuery();
  corrections.replaceChildren();
  if (q !== fix && scores.size) {
    corrections.textContent = "Showing results for " + fix + " · ";
    const btn = document.createElement("button");
    btn.className = "clear";
    btn.textContent = "Search instead for " + search.value;
    btn.onclick = () => {
      literal = true;
      renderProducts();
    };
    corrections.append(btn);
  }
  return scores;
}
(() => {
  const menu = document.createElement("div");
  menu.id = "suggest-list";
  menu.hidden = true;
  menu.role = "listbox";
  document.body.append(menu);
  search.setAttribute("role", "combobox");
  search.setAttribute("aria-controls", menu.id);
  search.setAttribute("aria-autocomplete", "list");
  let pos = -1;
  function hide() {
    menu.hidden = true;
    pos = -1;
    search.setAttribute("aria-expanded", "false");
    search.removeAttribute("aria-activedescendant");
  }
  function suggest() {
    hide();
    if (!search.value.trim()) return;
    const { scores } = rankQuery(),
      rect = search.closest("form").getBoundingClientRect();
    menu.style.cssText =
      "top:" +
      (rect.bottom + 4) +
      "px;left:" +
      rect.left +
      "px;width:" +
      rect.width +
      "px";
    menu.replaceChildren();
    menu.hidden = false;
    search.setAttribute("aria-expanded", "true");
    const hits = catalog
      .filter((p) => scores.has(p.id))
      .sort((a, b) => scores.get(a.id) - scores.get(b.id))
      .slice(0, 5);
    if (!hits.length)
      menu.textContent = "No matches. Try another product or brand.";
    hits.forEach((p, i) => {
      const b = document.createElement("button");
      b.role = "option";
      b.id = "hit-" + i;
      const img = new Image();
      img.src = p.image;
      img.alt = "";
      b.append(img, p.name);
      b.onclick = () => showProduct(p);
      menu.append(b);
    });
  }
  search.addEventListener(
    "input",
    () => {
      literal = false;
      suggest();
    },
    true,
  );
  search.addEventListener("focus", suggest);
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      hide();
      return;
    }
    if (menu.hidden || !menu.children.length) return;
    if (e.key === "Enter" && pos >= 0) {
      e.preventDefault();
      menu.children[pos].click();
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const n = menu.children.length;
      pos =
        pos < 0 && e.key === "ArrowUp"
          ? n - 1
          : (pos + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      [...menu.children].forEach((b, i) =>
        b.setAttribute("aria-selected", i === pos),
      );
      search.setAttribute("aria-activedescendant", "hit-" + pos);
    }
  });
  search.form.addEventListener("submit", hide, true);
  document.addEventListener("pointerdown", (e) => {
    if (!menu.contains(e.target) && e.target !== search) hide();
  });
  addEventListener("scroll", hide);
  addEventListener("resize", hide);
  hide();
})();

function filteredProducts() {
  const ranking = ranked();
  const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const selectedBrands = checked("#brands");
  const fuels = checked("#fuels");
  const availability = checked("#availability");
  const rating = Number(find("input[name=rating]:checked").value);
  const min = find("#min").valueAsNumber;
  const max = find("#max").valueAsNumber;
  const matches = catalog.filter((product) => {
    const searchable = [
      product.name,
      product.brand,
      product.category,
      product.fuel,
      ...product.specs,
    ]
      .join(" ")
      .toLowerCase();
    return (
      (!params.get("collection") ||
        params.get("collection") === product.collection) &&
      (!selectedCategories.size ||
        [...selectedCategories].some((category) =>
          matchesCategory(product, category),
        )) &&
      (!savedOnly || saved[product.id]) &&
      (!selectedBrands.length || selectedBrands.includes(product.brand)) &&
      (!fuels.length || fuels.includes(product.fuel)) &&
      (!availability.length || availability.includes(product.availability)) &&
      (!rating || product.rating >= rating) &&
      (Number.isNaN(min) || (product.price !== null && product.price >= min)) &&
      (Number.isNaN(max) || (product.price !== null && product.price <= max)) &&
      ranking.has(product.id)
    );
  });
  matches.sort((a, b) => ranking.get(a.id) - ranking.get(b.id));
  const sort = find("#sort").value;
  if (sort === "low")
    matches.sort(
      (first, second) => (first.price ?? Infinity) - (second.price ?? Infinity),
    );
  if (sort === "high")
    matches.sort(
      (first, second) =>
        (second.price ?? -Infinity) - (first.price ?? -Infinity),
    );
  if (sort === "rating")
    matches.sort((first, second) => second.rating - first.rating);
  if (sort === "popular")
    matches.sort((first, second) => second.reviews - first.reviews);
  return matches;
}

function renderProducts(animate = false, keepPage = false) {
  const matches = filteredProducts();
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  listingPage = keepPage ? Math.min(listingPage, pages) : 1;
  const offset = (listingPage - 1) * pageSize;
  const visible = matches.slice(offset, offset + pageSize);
  find("#results").textContent =
    matches.length > pageSize
      ? offset +
        1 +
        "–" +
        (offset + visible.length) +
        " of " +
        matches.length +
        " results"
      : matches.length + (matches.length === 1 ? " product" : " products");
  const activeCategory = [...selectedCategories];
  find("#selection").textContent = [
    savedOnly && "Saved items",
    department ||
      (activeCategory.length > 1
        ? activeCategory.length + " categories"
        : activeCategory[0]) ||
      "All categories",
  ]
    .filter(Boolean)
    .join(" · ");
  find("#saved").setAttribute("aria-pressed", String(savedOnly));
  categoryList.querySelectorAll("button").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(selectedCategories.has(button.dataset.category)),
    );
  });
  document.querySelectorAll("#filter-categories input").forEach((input) => {
    input.checked = selectedCategories.has(input.value);
  });
  renderFilterTags();
  results.innerHTML = visible.length
    ? visible
        .map(
          (product) =>
            '<article class="product" data-id="' +
            product.id +
            '">' +
            '<div class="product-visual"><button type="button" class="open-product" data-product-action="detail" aria-label="View ' +
            product.category.toLowerCase() +
            ' details"><img style="' +
            product.fit +
            '" src="' +
            product.image +
            '" alt="" width="480" height="380" loading="lazy" decoding="async"></button>' +
            '<span class="stock' +
            (product.stock === "Sale"
              ? " sale"
              : product.price === null
                ? " request"
                : "") +
            '">' +
            product.stock +
            "</span>" +
            '<button class="wish" aria-label="Save ' +
            product.category.toLowerCase() +
            '" aria-pressed="' +
            Boolean(saved[product.id]) +
            '">' +
            (saved[product.id] ? "♥" : "♡") +
            "</button></div>" +
            '<div class="product-body"><p class="brand">' +
            (product.brand || product.category) +
            '</p><h3><button class="title-link" data-product-action="detail">' +
            product.name +
            "</button></h3>" +
            (product.rating === null
              ? ""
              : '<div class="rating"><span aria-hidden="true">★</span> ' +
                product.rating.toFixed(1) +
                " (" +
                product.reviews +
                ")</div>") +
            '<div class="specs">' +
            product.specs.map((spec) => "<span>" + spec + "</span>").join("") +
            "</div>" +
            '<div class="price' +
            (product.price === null ? " no-price" : "") +
            '">' +
            (product.price === null
              ? "Price unavailable"
              : money.format(product.price)) +
            (product.oldPrice
              ? "<del>" + money.format(product.oldPrice) + "</del>"
              : "") +
            "</div>" +
            '<p class="stock-line">' +
            product.dispatch +
            "</p>" +
            (product.price === null
              ? ""
              : '<div class="product-actions"><button class="add" data-product-action="add">Add to cart</button><button class="buy-small" data-product-action="buy">Buy now</button></div>') +
            "</div></article>",
        )
        .join("")
    : '<div class="empty"><p>' +
      (savedOnly
        ? "No saved items match these filters."
        : "No equipment matches these filters in the current catalog.") +
      '</p><a href="/?page=home#catalog">Clear filters</a></div>';
  if (animate && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
    [...results.children].forEach((card, index) =>
      card.animate(
        [
          { opacity: 0.15, translate: "0 8px" },
          { opacity: 1, translate: "0 0" },
        ],
        {
          duration: 280,
          delay: Math.min(index, 11) * 26,
          easing: "cubic-bezier(.2,.68,.25,1)",
          fill: "backwards",
        },
      ),
    );
  }
  renderPagination(pages);
}

function renderPagination(total) {
  const nav = find("#pagination");
  nav.hidden = total <= 1;
  const pages = [
    ...new Set([1, listingPage - 1, listingPage, listingPage + 1, total]),
  ]
    .filter((number) => number > 0 && number <= total)
    .sort((a, b) => a - b);
  const button = (number, label, text, disabled = false) =>
    '<button type="button" data-list-page="' +
    number +
    '" aria-label="' +
    label +
    '"' +
    (disabled ? " disabled" : "") +
    (number === listingPage && /^Page /.test(label)
      ? ' aria-current="page"'
      : "") +
    ">" +
    text +
    "</button>";
  nav.innerHTML =
    total <= 1
      ? ""
      : button(listingPage - 1, "Previous page", "‹", listingPage <= 1) +
        pages
          .map(
            (number, index) =>
              (index && number > pages[index - 1] + 1
                ? '<span aria-hidden="true">…</span>'
                : "") + button(number, "Page " + number, number),
          )
          .join("") +
        button(listingPage + 1, "Next page", "›", listingPage >= total);
}
find("#pagination").addEventListener("click", (event) => {
  const button = event.target.closest("[data-list-page]");
  if (!button || button.disabled) return;
  listingPage = Number(button.dataset.listPage);
  renderProducts(true, true);
  const heading = find("#catalog-title");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  showCatalog();
});

function resetFilters() {
  selectedCategories.clear();
  department = "";
  savedOnly = false;
  search.value = "";
  find("#min").value = "";
  find("#max").value = "";
  document
    .querySelectorAll(".filters input[type=checkbox]")
    .forEach((input) => {
      input.checked = false;
    });
  find('input[name=rating][value="0"]').checked = true;
  validatePriceRange();
  renderProducts(true);
}

function validatePriceRange() {
  const low = find("#min");
  const high = find("#max");
  const rangeError =
    Number.isFinite(low.valueAsNumber) &&
    Number.isFinite(high.valueAsNumber) &&
    low.valueAsNumber > high.valueAsNumber;
  const formatError = !low.validity.valid || !high.validity.valid;
  const valid = !rangeError && !formatError;
  low.setAttribute("aria-invalid", String(rangeError || !low.validity.valid));
  high.setAttribute("aria-invalid", String(rangeError || !high.validity.valid));
  const message = find("#price-error");
  message.textContent = rangeError
    ? "Minimum must be lower than or equal to maximum."
    : "Enter a whole amount of ₹0 or more.";
  message.hidden = valid;
  return valid;
}

function showCatalog() {
  find("#catalog").scrollIntoView({ block: "start" });
}

function announce(message) {
  const toast = find(".toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1900);
}

function updateCart() {
  const entries = catalog.filter((product) => cart[product.id] > 0);
  const count = entries.reduce((sum, product) => sum + cart[product.id], 0);
  find("#cart-count").textContent = count;
  find("#cart").setAttribute(
    "aria-label",
    "Cart, " + count + (count === 1 ? " item" : " items"),
  );
  const total = entries.reduce(
    (sum, product) => sum + product.price * cart[product.id],
    0,
  );
  find("#cart-lines").innerHTML = entries.length
    ? entries
        .map(
          (product) =>
            '<div class="cart-row" data-id="' +
            product.id +
            '"><img src="' +
            product.image +
            '" alt="">' +
            "<div><strong>" +
            product.name +
            "</strong><small>" +
            money.format(product.price) +
            " × " +
            cart[product.id] +
            "</small></div>" +
            '<button data-step="-1" aria-label="Remove one">−</button><button data-step="1" aria-label="Add one"' +
            (cart[product.id] >= (product.limit || 99) ? " disabled" : "") +
            ">+</button></div>",
        )
        .join("")
    : '<p class="empty">Your cart is empty.</p>';
  find("#cart-total").textContent = entries.length
    ? "Subtotal " + money.format(total)
    : "";
  find("#checkout").disabled = !entries.length;
}

function changeCart(product, step) {
  const current = cart[product.id] || 0;
  if (step > 0 && current >= (product.limit || 99)) return false;
  cart[product.id] = Math.max(0, current + step);
  save("hind-machines-cart-v1", cart);
  updateCart();
  return true;
}

const screens = {
  product: "Product details",
  cart: "Your cart",
  compare: "Compare machines",
};
function showScreen(screen) {
  const title = find("#cart-title");
  title.textContent = screens[screen];
  title.tabIndex = -1;
  cartDialog.querySelectorAll("[data-screen]").forEach((section) => {
    section.hidden = section.dataset.screen !== screen;
  });
  if (!cartDialog.open) cartDialog.showModal();
  cartDialog.scrollTop = 0;
  title.focus({ preventScroll: true });
}

function showProduct(product) {
  rememberProduct(product);
  location.href = "?page=products&item=" + product.id;
}

function cartItems() {
  return catalog
    .filter((product) => cart[product.id] > 0)
    .map((product) => ({ product, quantity: cart[product.id] }));
}

categoryList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  if (page !== "products" && page !== "home") {
    location.href = browseUrl({ category: button.dataset.category });
    return;
  }
  const category = button.dataset.category;
  const wasSelected =
    selectedCategories.size === 1 && selectedCategories.has(category);
  selectedCategories.clear();
  if (!wasSelected) selectedCategories.add(category);
  department = "";
  savedOnly = false;
  renderProducts(true);
  showCatalog();
});
find("#view-all").addEventListener("click", resetFilters);
find("#clear").addEventListener("click", resetFilters);
find(".search").addEventListener("submit", (event) => {
  event.preventDefault();
  if (page !== "products" && page !== "home") {
    location.href = browseUrl({ q: search.value });
    return;
  }
  renderProducts();
  showCatalog();
});
search.addEventListener("input", () => {
  if (page === "products" || page === "home") renderProducts();
});
find(".filters").addEventListener("input", (event) => {
  if (event.target.closest("#filter-categories")) {
    const value = event.target.value;
    if (event.target.checked) selectedCategories.add(value);
    else selectedCategories.delete(value);
    department = "";
  }
  if (validatePriceRange()) renderProducts(true);
});
find("#apply-filters").addEventListener("click", () => {
  if (!validatePriceRange()) {
    find('.prices input[aria-invalid="true"]').focus();
    return;
  }
  if (matchMedia("(max-width:760px)").matches) find(".filters").open = false;
  renderProducts(true);
  showCatalog();
});
find("#sort").addEventListener("change", () => renderProducts(true));
find("#cart").addEventListener("click", () => showScreen("cart"));
find("#checkout").addEventListener("click", () =>
  startCheckout(selectedCart(), "cart"),
);
cartDialog.addEventListener("click", (event) => {
  const action = event.target.closest("[data-shop-action]")?.dataset.shopAction;
  switch (action) {
    case "close":
      cartDialog.close();
      break;
  }
});
find("#cart-lines").addEventListener("click", (event) => {
  const button = event.target.closest("[data-step]");
  if (!button) return;
  const id = Number(button.closest(".cart-row").dataset.id);
  changeCart(
    catalog.find((product) => product.id === id),
    Number(button.dataset.step),
  );
  const row = find('.cart-row[data-id="' + id + '"]');
  (
    row?.querySelector('[data-step="' + button.dataset.step + '"]:enabled') ||
    row?.querySelector("button") ||
    find(".dialog-head button")
  ).focus();
});
results.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const id = Number(button.closest(".product").dataset.id);
  const product = catalog.find((entry) => entry.id === id);
  if (button.classList.contains("wish")) {
    saved[id] = !saved[id];
    save("hind-machines-saved-v1", saved);
    updateHubCounts();
    if (savedOnly) {
      renderProducts(true, true);
      (find(".wish") || find("#saved")).focus({ preventScroll: true });
    } else {
      button.textContent = saved[id] ? "♥" : "♡";
      button.setAttribute("aria-pressed", String(saved[id]));
    }
    announce(
      saved[id] ? "Saved to your list." : "Removed from your saved list.",
    );
  } else if (button.dataset.productAction === "detail") {
    showProduct(product);
  } else if (button.dataset.productAction === "buy") {
    startCheckout([{ product, quantity: 1 }], "catalog");
  } else if (button.dataset.productAction === "add") {
    addSelection(product, 1);
  }
});

const departments = {
  "Farm & Garden": [
    "Brush Cutters",
    "Power Tillers",
    "Cultivators",
    "Cultivators & Tillers",
    "Sprayers",
    "Water Pumps",
    "Irrigation Tools",
    "Landscaping Tools",
    "Special Farm Tools",
    "Garden Tools",
    "Solar Products",
  ],
  Landscaping: ["Chainsaws", "Lawn Mowers", "Hedge Trimmers"],
  Sprayers: ["Knapsack Sprayers", "Battery Sprayers", "Sprayer Parts"],
  "Pumps & Motors": [
    "Water Pumps",
    "Diesel Engines",
    "Electric Motors",
    "Irrigation Systems",
  ],
  "Power Tools": ["Angle Grinders", "Power Drills", "Chainsaws", "Tool Kits"],
  "Workshop, DIY & MRO": [
    "Power Tools",
    "Power Drills",
    "Angle Grinders",
    "Chainsaws",
    "Hand Tools",
    "Tool Kits",
    "Welding Equipment",
    "Safety Gear",
    "Spare Parts",
  ],
  "Spare Parts": ["Carburetor Kits", "Blades & Discs", "Filters & Belts"],
};

function browseUrl(values) {
  return (
    "?" +
    new URLSearchParams({ page: "home", ...values }).toString() +
    "#catalog"
  );
}

const makeLink = (label, href) => {
  const anchor = document.createElement("a");
  anchor.textContent = label;
  anchor.href = href;
  return anchor;
};

const departmentNav = find("#departments");
for (const [name, children] of Object.entries(departments)) {
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  const menu = document.createElement("div");
  summary.textContent = name;
  const headline = makeLink(
    "View all " + name,
    browseUrl({ department: name }),
  );
  headline.className = "department-all";
  menu.append(headline);
  const items = document.createElement("div");
  items.className = "department-items";
  children.forEach((child, index) => {
    const link = makeLink(child, browseUrl({ category: child }));
    link.style.setProperty("--index", index);
    items.append(link);
  });
  menu.append(items);
  details.append(summary, menu);
  departmentNav.append(details);
}
departmentNav.addEventListener(
  "toggle",
  (event) => {
    if (!event.target.open) return;
    departmentNav.querySelectorAll("details[open]").forEach((details) => {
      if (details !== event.target) details.open = false;
    });
  },
  true,
);
document.addEventListener("click", (event) => {
  if (!departmentNav.contains(event.target))
    departmentNav.querySelectorAll("[open]").forEach((details) => {
      details.open = false;
    });
});
departmentNav.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const details = event.target.closest("details");
  if (!details) return;
  details.open = false;
  details.querySelector("summary").focus();
});

const initialDepartment = params.get("department");
if (Object.hasOwn(departments, initialDepartment)) {
  department = initialDepartment;
  for (const category of departments[department])
    selectedCategories.add(category);
}

const tagBox = find("#filter-tags");
function renderFilterTags() {
  const tags = [];
  const add = (text, remove) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text + " ×";
    button.setAttribute("aria-label", "Remove filter " + text);
    button.addEventListener("click", () => {
      remove();
      renderProducts();
      (tagBox.querySelector("button") || find("#clear")).focus({
        preventScroll: true,
      });
    });
    tags.push(button);
  };
  if (department)
    add(department, () => {
      department = "";
      selectedCategories.clear();
    });
  else
    for (const category of selectedCategories)
      add(category, () => selectedCategories.delete(category));
  for (const selector of ["#brands", "#fuels", "#availability"]) {
    document.querySelectorAll(selector + " input:checked").forEach((input) =>
      add(input.value, () => {
        input.checked = false;
      }),
    );
  }
  const rating = find("input[name=rating]:checked");
  if (rating.value !== "0")
    add(rating.value + " stars & up", () => {
      find('input[name=rating][value="0"]').checked = true;
    });
  for (const [id, prefix] of [
    ["#min", "From "],
    ["#max", "Up to "],
  ]) {
    const input = find(id);
    if (input.value)
      add(prefix + money.format(input.valueAsNumber), () => {
        input.value = "";
      });
  }
  if (search.value.trim())
    add("Search: " + search.value.trim(), () => {
      search.value = "";
    });
  tagBox.replaceChildren(...tags);
  tagBox.hidden = tags.length === 0;
  const counter = find("#filter-count");
  counter.textContent = tags.length;
  counter.hidden = !tags.length;
}

function storedList(key) {
  const value = read(key);
  return Array.isArray(value) ? value : [];
}
const compareKey = "hind-machines-comparison-v1";
const compareSet = new Set(
  storedList(compareKey)
    .filter((id) => catalog.some((product) => product.id === id))
    .slice(0, 3),
);
function updateCompareLabel() {
  find("#compare").textContent = "Compare (" + compareSet.size + ")";
  updateHubCounts();
}
function updateHubCounts() {
  find("#hub-saved").textContent = catalog.filter(
    (product) => saved[product.id],
  ).length;
  find("#hub-compare-count").textContent = compareSet.size;
}
function toggleCompare(id) {
  if (compareSet.has(id)) compareSet.delete(id);
  else if (compareSet.size < 3) compareSet.add(id);
  else return;
  save(compareKey, [...compareSet]);
  updateCompareLabel();
}
function showCompare() {
  const items = [...compareSet].map((id) =>
    catalog.find((product) => product.id === id),
  );
  find("#compare-content").innerHTML = items.length
    ? '<div class="compare-grid">' +
      items
        .map(
          (product) =>
            '<article class="order-summary"><img src="' +
            product.image +
            '" alt=""><h3>' +
            product.name +
            "</h3><strong>" +
            (product.price === null
              ? "Price unavailable"
              : money.format(product.price)) +
            "</strong><p>" +
            (product.fuel || "Fuel type not specified") +
            "</p><p>" +
            (product.rating === null
              ? "No ratings"
              : product.rating.toFixed(1) +
                " / 5 (" +
                product.reviews +
                " reviews)") +
            "</p><p>" +
            product.specs.join(" · ") +
            '</p><button type="button" class="clear" data-remove-compare="' +
            product.id +
            '">Remove</button></article>',
        )
        .join("") +
      "</div>"
    : '<p class="empty">Open a product’s details to add up to three machines to your comparison.</p>';
  showScreen("compare");
}
find("#compare").addEventListener("click", showCompare);
find("#hub-compare").addEventListener("click", showCompare);
find("#compare-content").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-compare]");
  if (!button) return;
  toggleCompare(Number(button.dataset.removeCompare));
  showCompare();
});

const recentKey = "hind-machines-recent-v1";
function renderRecent() {
  const list = storedList(recentKey)
    .map((id) => catalog.find((product) => product.id === id))
    .filter(Boolean);
  find("#recent-section").hidden = !list.length;
  find("#recent-products").innerHTML = list
    .map(
      (product) =>
        '<button type="button" data-recent="' +
        product.id +
        '"><img src="' +
        product.image +
        '" alt=""><span>' +
        product.name +
        "</span><strong>" +
        (product.price === null
          ? "Price unavailable"
          : money.format(product.price)) +
        "</strong></button>",
    )
    .join("");
}
function rememberProduct(product) {
  save(
    recentKey,
    [
      product.id,
      ...storedList(recentKey).filter((id) => id !== product.id),
    ].slice(0, 4),
  );
  renderRecent();
}
find("#recent-products").addEventListener("click", (event) => {
  const button = event.target.closest("[data-recent]");
  if (button)
    showProduct(
      catalog.find((product) => product.id === Number(button.dataset.recent)),
    );
});

const helpTopic = find("#help-topic");
if (
  [...helpTopic.options].some((option) => option.value === params.get("topic"))
)
  helpTopic.value = params.get("topic");
find("#help-reference").value = (params.get("model") || "").slice(0, 100);
const topicContent = {
  contact: [
    "Send an enquiry",
    "Include the product model or order reference if you have one.",
  ],
  track: [
    "Track an order",
    "Enter your order reference to prepare a status enquiry for the seller.",
    "Order reference",
  ],

  parts: [
    "Parts & service",
    "Share the machine model, part number or service issue.",
  ],
  seller: [
    "Become a seller",
    "Tell us where you operate and which products you want to list.",
    "Business name",
  ],
  account: ["Account support", "Tell us what you need help with in My Hub."],
};
function updateEnquiryTopic() {
  const [title, description, label = "Order reference or model"] =
    topicContent[helpTopic.value];
  find("#enquiry-heading").textContent = title;
  find("#enquiry-description").textContent = description;
  find("#help-reference-label").textContent = label;
  find("#help-reference").required = ["track", "seller"].includes(
    helpTopic.value,
  );
}
updateEnquiryTopic();
const helpEmail = find("#help-email");
helpTopic.addEventListener("change", updateEnquiryTopic);
find("#help-form").addEventListener("input", () => {
  helpEmail.hidden = true;
});
find("#help-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const topic = helpTopic.selectedOptions[0].textContent.trim();
  const message = find("#help-message");
  message.value = message.value.trim();
  if (!event.currentTarget.reportValidity()) return;
  const referenceInput = find("#help-reference");
  referenceInput.value = referenceInput.value.trim();
  if (!referenceInput.reportValidity()) return;
  const content =
    (referenceInput.value
      ? find("#help-reference-label").textContent +
        ": " +
        referenceInput.value +
        "\r\n\r\n"
      : "") + message.value;
  helpEmail.href =
    "mailto:" +
    store.supportEmail +
    "?subject=" +
    encodeURIComponent("Hind Machines: " + topic) +
    "&body=" +
    encodeURIComponent(content);
  helpEmail.hidden = false;
  helpEmail.focus();
});

renderProducts(page === "products");
updateCart();
renderRecent();

updateCompareLabel();
if ("ResizeObserver" in window) {
  const header = find(".header");
  const measureHeader = () =>
    document.documentElement.style.setProperty(
      "--header-offset",
      header.offsetHeight + 13 + "px",
    );
  new ResizeObserver(measureHeader).observe(header);
  measureHeader();
}
if (location.hash && ["home", "products", "help", "hub"].includes(page)) {
  requestAnimationFrame(() =>
    document.getElementById(location.hash.slice(1))?.scrollIntoView(),
  );
}

const motionReduced = matchMedia("(prefers-reduced-motion: reduce)");
if (page === "home" || page === "products") {
  const guide = find(".equipment-guide");
  const guideGrid = guide.querySelector(".equipment-guide-grid");
  const groups = [
    ["Prepare the ground", "Power Tillers", "Power tillers"],
    ["Move water", "Water Pumps", "Water pumps"],
    ["Equip the workshop", "Power Tools", "Power tools"],
  ];
  groups.forEach(([title, category, label]) => {
    const machine = catalog.find((product) => product.category === category);
    if (!machine) return;
    const link = document.createElement("a");
    link.className = "equipment-guide-item";
    link.href = browseUrl({ category });
    const image = document.createElement("img");
    image.src = machine.image;
    image.alt = "";
    image.loading = "lazy";
    const heading = document.createElement("strong");
    heading.textContent = title;
    const caption = document.createElement("span");
    caption.textContent = label;
    link.append(image, heading, caption);
    guideGrid.append(link);
  });

  let pending = false;
  function updateGuide() {
    pending = false;
    const rect = guide.getBoundingClientRect();
    if (rect.top > innerHeight || rect.bottom < 0) return;
    const progress = Math.max(
      0,
      Math.min(1, (innerHeight * 0.92 - rect.top) / (innerHeight * 0.6)),
    );
    guide.style.setProperty(
      "--guide-progress",
      motionReduced.matches ? "1" : progress.toFixed(3),
    );
  }
  function requestGuideUpdate() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(updateGuide);
  }
  addEventListener("scroll", requestGuideUpdate, { passive: true });
  addEventListener("resize", requestGuideUpdate);
  motionReduced.addEventListener("change", requestGuideUpdate);
  requestGuideUpdate();
}
function decorateArrows(root) {
  root.querySelectorAll("a, button").forEach((element) => {
    if (element.matches(".glass-arrow") || element.querySelector(".arrow-chip"))
      return;
    const last = element.lastChild;
    if (
      last?.nodeType === Node.ELEMENT_NODE &&
      last.matches("span") &&
      /^[↗↘→←]$/.test(last.textContent.trim())
    ) {
      last.dataset.direction = arrowDirections[last.textContent.trim()];
      last.textContent = "";
      last.classList.add("arrow-chip");
      element.classList.add("directional-control");
      return;
    }
    if (last?.nodeType !== Node.TEXT_NODE) return;
    const arrow = last.textContent.match(/\s([↗↘→←])\s*$/);
    if (!arrow) return;
    last.textContent = last.textContent.slice(0, arrow.index);
    const chip = document.createElement("span");
    chip.className = "arrow-chip";
    chip.setAttribute("aria-hidden", "true");
    chip.dataset.direction = arrowDirections[arrow[1]];
    element.classList.add("directional-control");
    element.append(chip);
  });
}
const arrowDirections = {
  "→": "next",
  "←": "previous",
  "↗": "up",
  "↘": "down",
};
decorateArrows(document);
new MutationObserver((records) => {
  if (
    records.some((record) =>
      [...record.addedNodes].some(
        (node) =>
          node.nodeType === Node.ELEMENT_NODE && !node.matches(".arrow-chip"),
      ),
    )
  )
    decorateArrows(document);
}).observe(find("#products"), { subtree: true, childList: true });

document.addEventListener("click", (event) => {
  if (motionReduced.matches) return;
  const control = event.target.closest(
    ".primary,.secondary,.glass-arrow,.category,.wish,.add,.buy-small,.pagination button,.department-nav summary,.filter-group summary",
  );
  if (control && !control.disabled)
    control.animate([{ scale: 0.96 }, { scale: 1 }], {
      duration: 230,
      easing: "cubic-bezier(.2,.75,.24,1)",
    });
});
if (
  page === "home" &&
  !motionReduced.matches &&
  "IntersectionObserver" in window
) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!motionReduced.matches)
          entry.target.animate(
            [
              { opacity: 0.66, translate: "0 10px" },
              { opacity: 1, translate: "0 0" },
            ],
            { duration: 430, easing: "cubic-bezier(.2,.68,.25,1)" },
          );
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.12 },
  );
  document
    .querySelectorAll(".category-section, .shelf, footer")
    .forEach((element) => observer.observe(element));
}

let config = {},
  account;
async function api(path, data = {}) {
  const result = await fetch("/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const value = await result.json();
  if (!result.ok) throw Error(value.error);
  return value;
}
const loadScript = (url) =>
  new Promise((ok, no) => {
    const s = document.createElement("script");
    s.onload = ok;
    s.onerror = () => no(Error("Provider could not load. Retry."));
    s.src = url;
    document.head.append(s);
  });
const authReady = api("session").then((c) => {
  config = c;
  account = c.user;
  if (account)
    return syncCustomer(account).catch(() =>
      announce("Account sync unavailable"),
    );
});
function buyer() {
  return account;
}
(() => {
  const box = find("#member"),
    trigger = find(".client-actions a"),
    form = find("#member-form"),
    { mobile, mail, otp, full } = form.elements,
    info = find("#member-info"),
    error = find("#member-error"),
    go = find("#member-go"),
    links = find("#member-links");
  let mode, timer, googleReady;
  function action(label, fn) {
    let b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    links.append(b);
    return b;
  }
  function sync() {
    trigger.lastElementChild.textContent = account ? "Profile" : "Account";
    document.dispatchEvent(new Event("buyer-change"));
  }
  async function finish() {
    config = await api("session");
    account = config.user;
    await syncCustomer(account, true).catch(() =>
      announce("Account sync unavailable"),
    );
    box.close();
    sync();
    announce(account ? "Signed in" : "Signed out");
  }
  async function googleButton() {
    if (!config.client) return;
    const holder = document.createElement("div");
    holder.className = "google-option";
    if (mode === "login" && (config.sms || config.emailOTP)) {
      const divider = document.createElement("span");
      divider.textContent = "or";
      links.append(divider);
    }
    links.append(holder);
    try {
      await (googleReady ??= loadScript(
        "https://accounts.google.com/gsi/client",
      ));
      if (!holder.isConnected) return;
      google.accounts.id.initialize({
        client_id: config.client,
        callback: async ({ credential }) => {
          try {
            await api("google", { credential });
            await finish();
          } catch (e) {
            error.textContent = e.message;
          }
        },
      });
      google.accounts.id.renderButton(holder, {
        text: "continue_with",
        width: 245,
      });
    } catch (e) {
      error.textContent = e.message;
    }
  }
  let channel;
  function show(m, chosen) {
    if (m === "login")
      channel = chosen || (config.emailOTP && !account ? "email" : "sms");
    go.hidden = false;
    go.disabled = false;
    mode = m;
    clearInterval(timer);
    links.replaceChildren();
    error.textContent = "";
    for (const f of [full, mobile, mail, otp])
      f.disabled = f.parentElement.hidden = !(
        m === "edit"
          ? [full]
          : m === "login"
            ? channel === "email"
              ? [mail]
              : config.sms
                ? [mobile, mail]
                : []
            : m === "otp"
              ? [otp]
              : []
      ).includes(f);
    find("#member-title").textContent =
      m === "otp" ? "Enter OTP" : m === "profile" ? "Your account" : "Sign in";
    info.textContent =
      m === "profile"
        ? account.email +
          " · " +
          (account.google ? "Google linked" : "Signed in")
        : m === "login"
          ? channel === "email"
            ? "Get a code by email."
            : config.sms
              ? "Enter your mobile number and email."
              : config.client
                ? "Use your Google account."
                : "Sign-in is currently unavailable."
          : "";
    go.textContent =
      m === "otp" ? "Verify OTP" : m === "login" ? "Send OTP" : "Open My Hub";
    if (m === "edit") {
      full.value = account.name || "";
      find("#member-title").textContent = "Edit profile";
      go.textContent = "Save name";
      action("Back", () => show("profile"));
    }
    if (m === "login") {
      mail.value = account?.email || mail.value;
      mail.readOnly = !!account;
      if (!account) googleButton();
      else
        action("Sign out", async () => {
          await api("logout");
          await finish();
        });
    }
    if (m === "profile") {
      action("Edit name", () => show("edit"));
      if (!account.phone && config.sms)
        action("Verify mobile", () => show("login", "sms"));
      if (!account.google) googleButton();
      action("Sign out", async () => {
        await api("logout");
        await finish();
      });
    }
    if (m === "login") {
      go.hidden = !config.sms && !config.emailOTP;
      if (config.sms && config.emailOTP && !account)
        action(channel === "email" ? "Use mobile OTP" : "Use email OTP", () =>
          show("login", channel === "email" ? "sms" : "email"),
        );
    }
    if (!box.open) box.showModal();
  }
  async function send() {
    go.disabled = true;
    error.textContent = "";
    try {
      await api("send", details());
      show("otp");
      otp.value = "";
      otp.focus();
      info.textContent =
        channel === "email"
          ? "Check your email for a code."
          : "Check your SMS ending in " + details().phone.slice(-4);
      action("Edit contact", () => show("login", channel));
      const resend = action("Resend OTP", () => {
        resend.disabled = true;
        send().then(() => (resend.disabled = false));
      });
      let n = 30;
      function tick() {
        resend.textContent = n ? "Resend OTP (" + n + "s)" : "Resend OTP";
        resend.disabled = !!n;
        if (!n) clearInterval(timer);
        n--;
      }
      timer = setInterval(tick, 1000);
      tick();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      go.disabled = false;
    }
  }
  function details() {
    return {
      phone: mobile.value.replace(/[ ()-]/g, "").replace(/^\+91/, ""),
      email: mail.value.trim().toLowerCase(),
      code: otp.value,
      channel,
    };
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (mode === "edit") {
      try {
        await api("account", { name: full.value.trim() });
        account.name = full.value.trim();
        show("profile");
        sync();
      } catch (e) {
        error.textContent = e.message;
      }
      return;
    }
    if (mode === "profile") {
      location.href = "?page=hub";
      return;
    }
    if (mode === "login") return send();
    go.disabled = true;
    try {
      await api("verify", details());
      await finish();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      go.disabled = false;
    }
  };
  box.querySelector(".dismiss").onclick = () => box.close();
  box.onclose = () => clearInterval(timer);
  trigger.onclick = async (e) => {
    e.preventDefault();
    await authReady;
    config = await api("session");
    account = config.user;
    show(account ? "profile" : "login");
  };
  find("#member small").textContent = "";
  authReady.then(sync);
  if (page === "hub") {
    const b = document.createElement("button");
    b.className = "primary";
    b.textContent = "Manage account";
    b.onclick = () => trigger.click();
    find(".hub-page .service-heading").append(b);
  }
})();
async function payServer(d, rows, total) {
  const current = await api("session");
  if (current.user?.email !== d.owner) {
    find(".client-actions a").click();
    throw Error("Sign in with the account that started this order.");
  }
  const r = await api("pay", {
    id: d.id,
    address: d.address,
    lines: d.lines,
    coupon: d.coupon,
    method: "cod",
    amount: total,
    variants: rows.map((l) => l.p.variant || ""),
    prices: rows.map((l) => l.p.price),
  });
  return r;
}

(() => {
  const icon = (paths, size = 23) =>
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">' +
    paths +
    "</svg>";
  const heart =
    '<path d="M12 21 3.8 12.8C-2 6.7 6-1 12 5.6 18-1 26 6.7 20.2 12.8Z"/>';
  const trolley =
    '<path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="20" r="1.2"/><circle cx="18" cy="20" r="1.2"/>';
  const person = '<circle cx="12" cy="7" r="4"/><path d="M4 21a8 8 0 0116 0"/>';
  const arrow = icon('<path d="M3 12h17m-7-7 7 7-7 7"/>', 19);
  document
    .querySelectorAll(".client-actions .header-action")
    .forEach(
      (el, i) =>
        (el.firstElementChild.outerHTML = icon([person, heart, trolley][i])),
    );
  find(".hero-actions a").innerHTML = "Shop all equipment " + arrow;
  find("#hero-title").innerHTML = "From field<br>to workshop<span>.</span>";
  find(".hero .eyebrow").innerHTML = "<i></i> Machinery & tools";
  find(".hero-sub").textContent =
    "Farm machinery, power tools and spare parts.";
  find(".hero-inner").insertAdjacentHTML(
    "beforeend",
    '<a class="pin-link" href="' +
      browseUrl({ department: "Farm & Garden" }) +
      '"><i></i>Farm &amp; Garden ' +
      arrow +
      "</a>",
  );
  const browse = find(".browse");
  document.addEventListener("click", (e) => {
    if (!browse.contains(e.target)) browse.open = false;
  });
  browse.onkeydown = (e) => {
    if (e.key === "Escape") {
      browse.open = false;
      browse.firstChild.focus();
    }
  };

  if (page === "home" || page === "products") {
    find(".category-section").hidden = false;
    [...categoryList.children].slice(8).forEach((b) => (b.hidden = true));
  }
  const logo = find(".wordmark img").src;
  function vacant(wish) {
    return (
      '<div class="vacant"><svg viewBox="0 0 240 162" width="220" aria-hidden="true"><circle cx="120" cy="81" r="74" fill="#f5f5f6"/><ellipse cx="120" cy="147" rx="77" ry="5" fill="#e6e6e9"/><g stroke="#df0014" stroke-width="3" stroke-linecap="round"><path d="M26 67h12m-6-6v12m164-36h12m-6-6v12M187 112h8"/><circle cx="53" cy="26" r="3" fill="none"/></g><g stroke="#19191b" stroke-width="4" fill="white" stroke-linejoin="round">' +
      (wish
        ? '<path d="M68 65H172L180 144H60Z"/><path fill="none" d="M95 76V53a25 25 0 0 1 50 0v23"/>'
        : '<circle cx="98" cy="135" r="10"/><circle cx="157" cy="135" r="10"/><path d="M35 42h24l22 76h94M66 65h121l-14 40H77Z"/>') +
      '</g><image href="' +
      logo +
      '" x="105" y="' +
      (wish ? 89 : 70) +
      '" width="30" height="30"/><g class="float-mark"><g transform="translate(137 11) scale(2.2)" fill="#e00012" stroke="white" stroke-width="1.4">' +
      (wish
        ? heart
        : '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 12h10M12 7v10"/>') +
      "</g></g></svg><h3>Your " +
      (wish ? "wishlist" : "cart") +
      " is empty</h3><p>" +
      (wish
        ? "Tap the heart on a machine to save it here."
        : "Add equipment to your cart to review it here.") +
      '</p><a class="primary" href="?page=home#catalog">Browse equipment ' +
      arrow +
      "</a></div>"
    );
  }
  const collection = document.createElement("section");
  collection.dataset.screen = "wishlist";
  collection.hidden = true;
  collection.className = "shop-screen";
  cartDialog.append(collection);
  screens.wishlist = "Your wishlist";
  function badge() {
    const n = catalog.filter((p) => saved[p.id]).length;
    find("#saved").dataset.count = n || "";
    find("#saved").setAttribute("aria-label", "Wishlist, " + n + " saved");
  }
  function wishlist() {
    const items = catalog.filter((p) => saved[p.id]);
    collection.innerHTML = items.length
      ? items
          .map(
            (p) =>
              '<article class="favorite" data-key="' +
              p.id +
              '"><button class="inspect"><img alt="" src="' +
              p.image +
              '"><strong>' +
              p.name +
              '</strong></button><button class="forget" aria-label="Remove from wishlist">' +
              icon(heart) +
              "</button><span>" +
              (p.price === null ? "Price unavailable" : money.format(p.price)) +
              "</span>" +
              (p.price === null
                ? ""
                : '<button class="primary">Add to cart</button>') +
              "</article>",
          )
          .join("") +
        '<button class="secondary" data-shop-action="close">Keep shopping</button>'
      : vacant(true);
    showScreen("wishlist");
  }
  collection.onclick = (e) => {
    const b = e.target.closest("button"),
      row = b?.closest("article");
    if (!row) return;
    const p = catalog.find((p) => p.id === Number(row.dataset.key));
    if (b.matches(".inspect")) showProduct(p);
    else if (b.matches(".forget")) {
      saved[p.id] = false;
      save("hind-machines-saved-v1", saved);
      updateHubCounts();
      renderProducts();
      badge();
      wishlist();
    } else {
      cartDialog.close();
      addSelection(p, 1);
    }
  };
  find("#saved").onclick = wishlist;
  badge();
  results.addEventListener("click", badge);
  document.addEventListener("wishlist-change", badge);
  function emptyCart() {
    const empty = find("#cart-lines .empty");
    if (empty) empty.outerHTML = vacant(false);
  }
  emptyCart();
  new MutationObserver(emptyCart).observe(find("#cart-lines"), {
    childList: true,
  });
  cartDialog.addEventListener("click", (e) => {
    if (e.target.closest(".vacant a")) cartDialog.close();
  });
  const counter = find("#cart-count");
  new MutationObserver(() => {
    if (!motionReduced.matches)
      counter.animate([{ scale: 1 }, { scale: 1.45 }, { scale: 1 }], {
        duration: 380,
      });
  }).observe(counter, { childList: true });
})();
document
  .querySelectorAll('a.whatsapp[href="?page=help#contact"]')
  .forEach((a) => {
    a.style.setProperty("display", "none", "important");
  });
document.querySelectorAll('a[href*="wa.me/"]').forEach((link) => {
  link.querySelector(".chat-icon")?.remove();
  link.insertAdjacentHTML(
    "afterbegin",
    '<svg class="wa-symbol" aria-hidden="true" viewBox="0 0 32 32" width="23" height="23"><path fill="#128c4a" fill-rule="evenodd" d="M16 1A14.6 14.6 0 0 0 3.2 22.7L1 31l8.5-2.2A14.6 14.6 0 1 0 16 1Z"/><path fill="white" d="M10 7.8c-.6 0-2.7 1.7-2.7 4.1 0 2.1 1.5 4.5 3.8 6.9s6 4.6 8.9 4.6c1.8 0 4-1.3 4.3-3.1.1-.9.1-1.3-.5-1.6l-3.6-1.8c-.5-.2-.8-.2-1.2.3l-1.5 1.9c-.3.3-.6.3-1.1.1a13 13 0 0 1-5-4.6c-.3-.5-.2-.8.1-1.1l1.3-1.7c.2-.3.2-.6.1-.9l-1.2-2.8c-.2-.4-1.2-.3-1.7-.3Z"/></svg>',
  );
});

(() => {
  const brand = params.get("brand");
  if (brands.includes(brand)) {
    find("#catalog-title").textContent = brand + " store";
    document.title = brand + " | Hind Machines";
    find("#clear").addEventListener(
      "click",
      () => (location.href = "?page=home#catalog"),
    );
    find("#brands").onchange = () => {
      find("#catalog-title").textContent = "All equipment";
    };
  }
  const p = catalog.find((item) => item.id === Number(params.get("item")));
  if (!p) return;
  document.body.classList.add("item-mode");
  document.title = p.name + " | Hind Machines";
  rememberProduct(p);
  find(".search").addEventListener(
    "submit",
    (e) => {
      e.stopImmediatePropagation();
      e.preventDefault();
      location.href = browseUrl({ q: search.value });
    },
    true,
  );
  const root = document.createElement("article");
  root.className = "item-page shell";
  find("#main").prepend(root);
  const icon = (path) =>
    '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' +
    path +
    "</svg>";
  const heart = icon(
    '<path d="M12 21 3.8 12.8C-2 6.7 6-1 12 5.6 18-1 26 6.7 20.2 12.8Z"/>',
  );
  const truck = icon(
    '<path d="M2 17V5h13v12H9m6-9h4l3 5v4h-1m-6 0h2M2 17h3"/><circle cx="7" cy="17" r="2"/><circle cx="19" cy="17" r="2"/>',
  );
  const shield = icon(
    '<path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z M8 11l3 3 5-5"/>',
  );
  const zoom = icon(
    '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
  );
  const cartIcon = icon(
    '<path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  );
  const cat = browseUrl({ category: p.category });
  const rated = p.rating !== null;
  const score = (n) =>
    '<span class="item-stars" aria-label="' +
    n +
    ' out of 5 stars" style="--score:' +
    n * 20 +
    '%">★★★★★</span>';
  const price = p.price !== null;
  const similar = catalog
    .filter((i) => i.category === p.category && i.id !== p.id)
    .sort((a, b) => Number(b.fuel === p.fuel) - Number(a.fuel === p.fuel))
    .slice(0, 4);
  root.innerHTML = `
 <nav class="item-path" aria-label="Breadcrumb"><a href="?page=home">Home</a> / <a href="?page=home#catalog">All equipment</a> / <a href="${cat}">${p.category}</a></nav>
 <div class="item-top">
 <div class="item-gallery">
 <div class="item-stage"><button id="enlarge" aria-label="Enlarge product image"><img alt="" src="${p.image}"><span>${zoom}</span></button>
 <button id="keep" aria-label="Save to wishlist">${heart}</button></div>
 <div class="item-under"><small>AI illustration · Confirm the exact model with the seller.</small><button id="item-compare"></button></div>
 </div>
 <section class="item-info">
 <a class="store-link" href="${p.brand ? "?page=products&brand=" + encodeURIComponent(p.brand) + "#catalog" : cat}">${p.brand ? "Visit the " + p.brand + " store" : "Explore " + p.category} ${icon('<path d="M9 6l6 6-6 6"/>')}</a>
 <h1>${p.name}</h1>
 <a href="#feedback" id="item-rating"></a>
 <div class="item-price"><b>${price ? money.format(p.price) : "Price unavailable"}</b> ${p.oldPrice ? "<del>" + money.format(p.oldPrice) + "</del> <strong>" + p.discount + "</strong>" : ""}</div>
 <div class="item-availability">${p.dispatch}</div>
 <h2>Key features</h2><ul class="item-specs">${[...new Set([...p.specs, p.fuel].filter(Boolean))].map((s) => "<li>" + s + "</li>").join("")}</ul>
 <div class="item-actions">${price ? `<button id="item-add">${cartIcon} Add to cart</button><button id="item-buy">Buy now ${icon('<path d="M3 12h17m-6-6 6 6-6 6"/>')}</button>` : ""}</div>
 <div class="item-delivery"><h2>${truck} Delivery details</h2>
 <form id="item-pin"><input aria-label="Delivery PIN code" inputmode="numeric" pattern="[1-9][0-9]{5}" required maxlength="6" placeholder="6-digit PIN code" title="Enter a valid six-digit Indian PIN code"><button>Use PIN</button></form>
 <p id="pin-note" role="status">The seller confirms delivery dates and charges for your PIN code.</p></div>
 </section></div>
 <section class="assurance"><h2>${shield} Shop with peace of mind</h2>
 <div><strong>Confirm the details</strong><p>Review the model, price and delivery terms with the seller before payment.</p></div>
 <div><strong>Need a spare part?</strong><p><a href="?page=help&topic=parts&model=${encodeURIComponent(p.name)}#enquire">Ask about compatibility</a> before ordering.</p></div>
 <div><strong>Order support</strong><p><a href="?page=help&topic=track#enquire">Track an order</a> using your seller reference.</p></div></section>
 <section class="similar"><div class="item-heading"><h2>Similar products</h2><a href="${cat}">View all</a></div>
 <div class="other-items">${similar.map((i) => `<a href="?page=products&item=${i.id}"><img loading="lazy" alt="" src="${i.image}"><strong>${i.name}</strong><span>${i.price ? money.format(i.price) : "Price unavailable"}</span></a>`).join("")}</div></section>
 <section id="feedback"><div class="item-heading"><h2>Ratings &amp; reviews</h2><button id="write">Write a review</button></div>
 <div class="feedback-grid"><div id="review-score"></div><div id="comments"></div></div></section>`;
  root.querySelector("#enlarge img").alt = p.name;
  const keep = find("#keep"),
    compare = find("#item-compare");
  function sync() {
    keep.setAttribute("aria-pressed", !!saved[p.id]);
    keep.setAttribute(
      "aria-label",
      saved[p.id] ? "Remove from wishlist" : "Save to wishlist",
    );
    compare.textContent = compareSet.has(p.id)
      ? "Remove from comparison"
      : "+ Compare";
  }
  sync();
  cartDialog.addEventListener("close", sync);
  keep.onclick = () => {
    saved[p.id] = !saved[p.id];
    save("hind-machines-saved-v1", saved);
    updateHubCounts();
    document.dispatchEvent(new Event("wishlist-change"));
    sync();
    announce(saved[p.id] ? "Saved to wishlist" : "Removed from wishlist");
  };
  compare.onclick = () => {
    if (!compareSet.has(p.id) && compareSet.size === 3) {
      showCompare();
      return;
    }
    toggleCompare(p.id);
    sync();
    if (compareSet.has(p.id)) showCompare();
  };
  if (price) {
    find(".item-actions").insertAdjacentHTML(
      "beforebegin",
      '<label class="pickqty">Quantity <select id="pickqty">' +
        Array.from(
          { length: p.limit || 99 },
          (_, i) => "<option>" + (i + 1) + "</option>",
        ).join("") +
        "</select></label>",
    );
    find("#item-add").onclick = () => addSelection(p, +find("#pickqty").value);
    find("#item-buy").onclick = () =>
      startCheckout(
        [{ product: p, quantity: +find("#pickqty").value }],
        "catalog",
      );
  }
  const pin = find("#item-pin input");
  find("#item-pin").onsubmit = (e) => {
    e.preventDefault();
    chosenPin = pin.value;
    const note = find("#pin-note");
    note.textContent = "Checking…";
    api("pin", { pin: pin.value })
      .then(
        (r) =>
          (note.textContent = r.served
            ? "Delivery available"
            : "Outside delivery area"),
      )
      .catch((e) => (note.textContent = e.message));
  };
  const viewer = document.createElement("dialog");
  viewer.className = "photo-view";
  viewer.setAttribute("aria-label", "Image viewer");
  viewer.innerHTML = '<button aria-label="Close photo">×</button><img alt="">';
  document.body.append(viewer);
  viewer.onclick = () => viewer.close();
  function view(src, alt) {
    viewer.lastChild.src = src;
    viewer.lastChild.alt = alt;
    viewer.showModal();
  }
  const mainPhoto = find("#enlarge img");
  mainPhoto.alt = p.name;
  find("#enlarge").onclick = () => view(mainPhoto.src, p.name);
  if (p.photos?.length > 1) {
    const tray = document.createElement("div");
    tray.className = "photo-tray";
    p.photos.forEach((name, i) => {
      const button = document.createElement("button"),
        thumb = new Image();
      thumb.src = "/media/" + name + ".webp";
      thumb.alt = p.name + " · Photo " + (i + 1);
      button.append(thumb);
      button.setAttribute("aria-pressed", String(!i));
      button.onclick = () => {
        for (const b of tray.children)
          b.setAttribute("aria-pressed", String(b === button));
        mainPhoto.src = thumb.src;
        if (!matchMedia("(prefers-reduced-motion:reduce)").matches)
          mainPhoto.animate(
            [
              { opacity: 0.4, scale: 0.95 },
              { opacity: 1, scale: 1 },
            ],
            { duration: 250 },
          );
      };
      tray.append(button);
    });
    find(".item-stage").after(tray);
  }
  if (p.image.startsWith("/media/upload-"))
    find(".item-under small").textContent = "Select the image to enlarge";

  const writer = document.createElement("dialog");
  writer.id = "review-box";
  writer.setAttribute("aria-labelledby", "write-title");
  writer.innerHTML = `<button aria-label="Close review" class="rv-close">×</button><h2 id="write-title">Write a review</h2><p>${p.name}</p>
 <form><fieldset><legend>Your rating</legend>${[1, 2, 3, 4, 5].map((n) => '<label><input type="radio" name="stars" required value="' + n + '" aria-label="' + n + ' stars"><span>★</span></label>').join("")}</fieldset>
 <label>Display name<input name="author" required maxlength="48" pattern=".*\\S.*"></label>
 <label>Your review<textarea name="body" rows="4" required maxlength="1200" placeholder="How did the equipment perform?"></textarea></label>
 <label>Add photos (optional)<input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp"></label>
 <small>Up to 3 JPG, PNG or WebP images, 5 MB each. Only verified buyers can publish a review.</small>
 <div id="rv-preview"></div><p role="alert"></p><button type="submit">Save review</button></form>`;
  document.body.append(writer);
  const form = writer.querySelector("form"),
    file = form.elements.photos,
    err = form.querySelector("[role=alert]"),
    preview = find("#rv-preview"),
    send = form.querySelector("button");
  const list = find("#comments"),
    summary = find("#review-score"),
    rating = find("#item-rating");
  let photos = [],
    reviews = [],
    db,
    urls = [];
  find("#write").onclick = () => writer.showModal();
  writer.firstChild.onclick = () => writer.close();
  function draw() {
    const avg = reviews.length
      ? (reviews.reduce((sum, r) => sum + r.stars, 0) / reviews.length).toFixed(
          1,
        )
      : null;
    const value = avg;
    rating.innerHTML = value
      ? "<strong>" +
        value +
        "</strong>" +
        score(value) +
        (reviews.length + " reviews")
      : "Be the first to review";
    summary.innerHTML = value
      ? "<b>" +
        value +
        " <small>/ 5</small></b>" +
        score(value) +
        "<p>" +
        "Verified reviews" +
        "</p>"
      : "No ratings yet";
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
    list.replaceChildren();
    if (!reviews.length)
      list.textContent =
        "No written reviews here yet. Share your experience with this machine.";
    for (const r of reviews) {
      const card = document.createElement("article");
      card.innerHTML =
        "<strong></strong> " +
        score(r.stars) +
        '<small></small><p></p><div></div><button class="rv-remove">Delete review</button>';
      card.firstChild.textContent = r.author;
      card.querySelector("small").textContent =
        "Verified purchase · " +
        new Date(r.time).toLocaleDateString("en-IN", { dateStyle: "medium" });
      card.querySelector("p").textContent = r.body;
      for (const blob of r.photos) {
        const src = blob;
        urls.push(src);
        const b = document.createElement("button"),
          img = new Image();
        img.alt = "View review photo";
        img.src = src;
        b.append(img);
        b.onclick = () => view(src, "Review photo");
        card.querySelector("div").append(b);
      }
      if (!r.mine) card.lastChild.remove();
      else
        card.lastChild.onclick = async () => {
          if (!confirm("Delete this review?")) return;
          try {
            await api("reviews", { item: p.id, remove: true });
            await loadReviews();
          } catch (e) {
            announce(e.message);
          }
        };
      list.append(card);
    }
  }
  draw();
  async function loadReviews() {
    reviews = await api("reviews", { item: p.id });
    draw();
  }
  loadReviews().catch(() => (list.textContent = "Reviews unavailable."));
  document.addEventListener("buyer-change", () =>
    loadReviews().catch(() => {}),
  );
  function thumbnails() {
    preview.querySelectorAll("img").forEach((i) => URL.revokeObjectURL(i.src));
    preview.replaceChildren();
    photos.forEach((blob, i) => {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove photo " + (i + 1));
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      img.alt = "";
      remove.append(img, "×");
      remove.onclick = () => {
        photos.splice(i, 1);
        thumbnails();
        err.textContent = "";
      };
      preview.append(remove);
    });
  }
  file.onchange = async () => {
    const files = [...file.files];
    file.value = "";
    err.textContent = "";
    if (files.length + photos.length > 3) {
      err.textContent = "Choose up to three photos.";
      return;
    }
    send.disabled = file.disabled = true;
    try {
      for (const blob of files) {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(blob.type) ||
          blob.size > 5 * 1024 * 1024
        )
          throw Error();
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        try {
          await img.decode();
        } finally {
          URL.revokeObjectURL(img.src);
        }
      }
      photos.push(...files);
      thumbnails();
    } catch {
      err.textContent = "Choose valid JPG, PNG or WebP images up to 5 MB each.";
    } finally {
      send.disabled = file.disabled = false;
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const post = {
      item: p.id,
      stars: Number(data.get("stars")),
      author: data.get("author").trim(),
      body: data.get("body").trim(),
      time: Date.now(),
      photos,
    };
    if (!post.body) {
      err.textContent = "Please write a review.";
      return;
    }
    send.disabled = true;
    try {
      post.photos = await Promise.all(
        photos.map(async (file) => {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement("canvas");
          const scale = Math.min(
            1,
            900 / Math.max(bitmap.width, bitmap.height),
          );
          canvas.width = bitmap.width * scale;
          canvas.height = bitmap.height * scale;
          canvas
            .getContext("2d")
            .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          return canvas.toDataURL("image/webp", 0.78);
        }),
      );
      await api("reviews", { item: p.id, post });
      await loadReviews();
      writer.close();
      form.reset();
      photos = [];
      thumbnails();
      err.textContent = "";
      send.disabled = false;
      find("#feedback").scrollIntoView();
      announce("Review published.");
    } catch (e) {
      err.textContent = e.message;
    } finally {
      send.disabled = false;
    }
  };
})();

const flowCart = "hind-machines-cart-v1",
  unpicked = new Set();
const validLine = (p, q) =>
  p &&
  p.price !== null &&
  p.availability === "In Stock" &&
  Number.isInteger(q) &&
  q > 0 &&
  q <= (p.limit || 99);
const uniqueID = () =>
  crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();

function selectedCart() {
  return cartItems().filter((i) => !unpicked.has(i.product.id));
}
function updateSelection() {
  const items = selectedCart();
  find("#checkout").disabled = !items.length;
  find("#cart-total").textContent = items.length
    ? "Subtotal " +
      money.format(
        items.reduce((sum, i) => sum + i.product.price * i.quantity, 0),
      )
    : cartItems().length
      ? "Select an item to continue"
      : "";
}
function checkRows() {
  for (const row of document.querySelectorAll("#cart-lines .cart-row")) {
    const id = Number(row.dataset.id);
    if (row.querySelector("input")) continue;
    const pick = document.createElement("input");
    pick.type = "checkbox";
    pick.checked = !unpicked.has(id);
    pick.setAttribute(
      "aria-label",
      "Select " + row.querySelector("strong").textContent,
    );
    pick.onchange = () => {
      if (pick.checked) unpicked.delete(id);
      else unpicked.add(id);
      updateSelection();
    };
    row.prepend(pick);
  }
  updateSelection();
}
new MutationObserver(checkRows).observe(find("#cart-lines"), {
  childList: true,
});
checkRows();
addEventListener("storage", (e) => {
  if (e.key === flowCart) {
    Object.assign(cart, read(flowCart));
    updateCart();
  }
  if (e.key === "hm-purchases" && page === "hub") location.reload();
});
const added = document.createElement("aside");
added.id = "added";
added.hidden = true;
added.setAttribute("role", "status");
added.innerHTML = "✓ Added to cart <button>View Cart</button>";
document.body.append(added);
added.firstElementChild.onclick = () => {
  added.hidden = true;
  showScreen("cart");
};
let lastAdded,
  addTime = 0,
  addTimer,
  launchTime = 0;
function addSelection(p, q) {
  if (lastAdded === p.id && Date.now() - addTime < 550) return;
  lastAdded = p.id;
  addTime = Date.now();
  if (!validLine(p, (cart[p.id] || 0) + q)) {
    announce("Quantity unavailable. Check the stock or your cart.");
    return;
  }
  unpicked.delete(p.id);
  changeCart(p, q);
  added.hidden = false;
  clearTimeout(addTimer);
  addTimer = setTimeout(() => (added.hidden = true), 4500);
}
function startCheckout(items, origin) {
  if (config && !config.ordering) {
    announce("Ordering is currently unavailable.");
    return;
  }
  if (!items.length || !items.every((i) => validLine(i.product, i.quantity))) {
    announce("Check your selection and available quantity.");
    return;
  }
  if (Date.now() - launchTime < 750) return;
  launchTime = Date.now();
  const id = uniqueID(),
    draft = {
      id,
      origin,
      lines: items.map(({ product, quantity }) => ({
        id: product.id,
        q: quantity,
      })),
      pin: chosenPin,
      step: 1,
    };
  save("hm-flow-" + id, draft);
  if (!read("hm-flow-" + id).id) {
    announce("Allow browser storage to start checkout.");
    return;
  }
  if (cartDialog.open) cartDialog.close();
  const path = "?page=products&checkout=" + id + "#address";
  try {
    if (!window.open(path, "_blank")) location.href = path;
  } catch {
    location.href = path;
  }
}
(() => {
  const ref = params.get("checkout"),
    link = (id) => "?page=products&checkout=" + id + "#tracking";
  const orders = () => storedList("hm-purchases");
  if (page === "hub" || (page === "help" && params.get("topic") === "track")) {
    const historyPanel = document.createElement("div");
    historyPanel.className = "customer-orders";
    historyPanel.id = "accountOrders";
    historyPanel.innerHTML =
      "<h3>My orders</h3><button class='accountOrder'>Sign in to see your orders</button>";
    historyPanel.querySelector("button").onclick = () =>
      find(".client-actions a").click();
    find(page === "hub" ? "#hub-orders" : "#enquire").prepend(historyPanel);
  }
  if (!ref) return;
  const key = "hm-flow-" + ref,
    d = read(key);
  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const persist = () => save(key, d);
  const root = document.createElement("section");
  root.className = "flow shell";
  document.body.classList.add("in-flow");
  find("#main").prepend(root);
  document.title = "Checkout | Hind Machines";
  if (!d.id || !d.lines?.length) {
    root.innerHTML =
      '<h1>Checkout unavailable</h1><p>Open this order in the browser where it was created.</p><a href="?page=hub">My Hub</a>';
    return;
  }
  if (d.lines.some((l) => !catalog.some((p) => p.id === l.id))) {
    root.textContent = "Equipment unavailable. Return to the catalog.";
    return;
  }
  const rows = d.lines.map((l) => ({
    ...l,
    p: catalog.find((i) => i.id === l.id),
  }));
  const routes = [
    "",
    "address",
    "summary",
    "payment",
    "confirmation",
    "tracking",
  ];
  const icon = (path) =>
    '<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    path +
    '"/></svg>';
  const next = icon("M4 12h16m-7-7 7 7-7 7"),
    back = icon("M20 12H4m7-7-7 7 7 7"),
    tick = icon("M4 12l5 5L20 6");
  const steps = ["Delivery Address", "Order Summary", "Payment"];
  const addressKey = () => "hm-addresses-" + (buyer()?.email || "guest");
  const book = () => storedList(addressKey());
  const str = (a) =>
    [
      a.house,
      a.building,
      a.street,
      a.area,
      a.landmark,
      a.city,
      a.district,
      a.state,
      a.country,
    ]
      .filter(Boolean)
      .map(esc)
      .join(", ") +
    " – " +
    esc(a.pin);
  const address = (a) =>
    `<strong>${esc(a.name)} · ${esc(a.type)}</strong><p>${str(a)}</p><p>+91 ${esc(a.phone)}</p>`;
  const methods = {
    cod: "Cash on delivery",
  };
  const subtotalAt = (fn) => rows.reduce((s, l) => s + fn(l.p) * l.q, 0);
  let listPrice = subtotalAt((p) => p.oldPrice || p.price),
    sale = subtotalAt((p) => p.price);
  function applyPrices() {
    for (const line of d.updated || []) {
      const row = rows.find((r) => r.id === line.id);
      row.p = {
        ...row.p,
        name:
          row.p.variant !== line.variant && line.variant
            ? row.p.name.split(" · ")[0] + " · " + line.variant
            : row.p.name,
        variant: line.variant,
        price: line.price,
        oldPrice: Math.max(row.p.oldPrice || 0, line.price),
        discount: "",
      };
    }
    listPrice = subtotalAt((p) => p.oldPrice || p.price);
    sale = subtotalAt((p) => p.price);
  }
  applyPrices();
  const fee = () => (sale >= 5000 ? 0 : 99);
  const total = () => sale + fee() + (config?.fee || 0) - (d.saving || 0);
  const fmt = (n) => money.format(n);
  const eta = () => {
    const dispatch = rows.map((l) =>
      Number(l.p.dispatch?.match(/ships in (\d+)/i)?.[1] || 0),
    );
    if (!config?.transit || dispatch.some((n) => !n))
      return "Confirmed at dispatch";
    const days = Math.max(...dispatch) + config.transit;
    return [days, days + 2]
      .map((n) =>
        new Date((d.done || Date.now()) + n * 86400000).toLocaleDateString(
          "en-IN",
          { day: "numeric", month: "short" },
        ),
      )
      .join(" – ");
  };
  const button = (label) =>
    `<button class="go" id="forward">${label} ${next}</button>`;
  let step,
    busy = false;
  function go(s) {
    if (busy) return;
    if (s === 1) {
      delete d.edit;
      delete d.draft;
    }
    history.pushState(null, "", "#" + routes[s]);
    render();
  }
  function render() {
    const requested = routes.indexOf(location.hash.slice(1));
    step = d.done
      ? requested === 5
        ? 5
        : 4
      : requested >= 1 && requested <= 3 && d.address
        ? requested
        : 1;
    const user = buyer();
    root.innerHTML = `<div class="flow-bar"><button id="previous">${back} ${step === 1 ? "Back to shop" : step === 4 ? "My Hub" : "Back"}</button>
   <span><span id="mode-note">Checking session…</span></span>
   <button id="signin">${esc(user?.name || user?.email || "Sign in")}</button></div>
   ${step <= 3 ? '<nav aria-label="Checkout steps">' + steps.map((title, i) => `<button data-stepno="${i + 1}" ${i + 1 >= step ? "disabled" : ""} class="${i + 1 === step ? "now" : i + 1 < step ? "past" : ""}"><b>${i + 1 < step ? tick : i + 1}</b>${title}</button>`).join("") + "</nav>" : ""}
   <div id="flow-body"></div>`;
    find(".flow-bar").prepend(find(".header .wordmark").cloneNode(true));
    find("#previous").onclick = () => {
      if (step === 1)
        location.href =
          d.origin === "cart"
            ? "?page=home#catalog"
            : "?page=products&item=" + rows[0].id;
      else if (step === 4) location.href = "?page=hub";
      else go(step - 1);
    };
    find("#signin").onclick = () => find(".client-actions a").click();
    root
      .querySelectorAll("[data-stepno]")
      .forEach((b) => (b.onclick = () => go(+b.dataset.stepno)));
    find("#mode-note").textContent = "Hind Machines";
    const area = find("#flow-body");
    if (!user) {
      area.innerHTML =
        '<section class="box"><h1>Sign in to continue</h1><button class="go">Sign in</button></section>';
      area.querySelector("button").onclick = find("#signin").onclick;
      return;
    }
    if (d.owner && d.owner !== user.email) {
      area.textContent = "Sign in with the account that started checkout.";
      return;
    }
    d.owner = user.email;
    persist();
    if (step === 1) delivery(area);
    else if (step === 2) summary(area);
    else if (step === 3) payment(area);
    else complete(area);
    scrollTo({ top: 0, behavior: "instant" });
  }
  function delivery(area) {
    const savedList = book(),
      u = buyer();
    const a = d.draft || d.address || savedList[0] || {};
    const fields = [
      ["name", "Full name", a.name ?? u?.name],
      ["phone", "Mobile number (+91)", a.phone ?? u?.phone],
      ["pin", "PIN code", a.pin ?? d.pin],
      ["house", "House or flat number"],
      ["building", "Building (optional)"],
      ["street", "Street"],
      ["email", "Email address", a.email || u?.email],
      ["alternate", "Alternate mobile (optional)"],
      ["area", "Area or locality"],
      ["city", "City"],
      ["district", "District"],
      ["country", "Country", "India"],
      ["state", "State"],
      ["landmark", "Landmark (optional)"],
    ];
    area.innerHTML = `<div class="flow-grid"><section class="box"><div class="fhead"><h1>Delivery address</h1><button id="new-address">+ Add new</button></div>
   ${savedList.length ? '<div class="saved-list">' + savedList.map((s, i) => `<button data-address="${i}" aria-pressed="${a.id === s.id}">${address(s)}<em>Select & edit</em></button>`).join("") + "</div>" : ""}
   <form id="shipping-form" novalidate><div class="form-grid">
   ${fields.map(([k, label, v]) => `<label>${label}<input name="${k}" maxlength="${k === "pin" ? 6 : k === "phone" ? 10 : 90}" ${["pin", "phone"].includes(k) ? 'inputmode="numeric"' : ""} value="${esc(v ?? a[k])}" ${k === "country" ? "readonly" : ["landmark", "building", "alternate"].includes(k) ? "" : "required"}><small role="alert"></small></label>`).join("")}
   <label>Address type<select name="type"><option>Home</option><option ${a.type === "Work" ? "selected" : ""}>Work</option></select></label></div>
   <p id="delivery-state" role="status"></p>${button("Deliver to this address")}</form></section>
   <aside class="box"><h2>In this order</h2>${products(false)}<div class="sum"><strong>Item subtotal</strong><strong>${fmt(sale)}</strong></div></aside></div>`;
    const f = find("#shipping-form");
    if (a.id) {
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "Delete saved address";
      del.onclick = () => {
        if (confirm("Delete saved address?")) {
          save(
            addressKey(),
            savedList.filter((s) => s.id !== a.id),
          );
          delete d.draft;
          delete d.address;
          persist();
          delivery(area);
        }
      };
      f.append(del);
    }
    const def = document.createElement("label");
    def.innerHTML =
      '<input type="checkbox" id="makeDefault"> Set as default address';
    f.querySelector(".form-grid").after(def);
    f.elements.pin.onblur = async () => {
      const pin = f.elements.pin.value;
      if (pinCheck(pin)) return;
      try {
        const r = await api("pin", { pin });
        if (f.elements.pin.value === pin)
          find("#delivery-state").textContent = r.served
            ? "Delivery available"
            : "Outside delivery area";
      } catch {}
    };
    function draft() {
      d.draft = {
        id: a.id,
        ...Object.fromEntries(
          [...new FormData(f)].map(([k, v]) => [k, v.trim()]),
        ),
      };
      persist();
    }
    function pinCheck(v) {
      if (!/^[1-9]\d{5}$/.test(v)) return "Enter a valid six-digit PIN code.";

      return "";
    }
    function feedback() {
      const v = f.elements.pin.value;
      find("#delivery-state").textContent =
        v.length === 6
          ? pinCheck(v) ||
            "PIN format valid. Availability checked on submission."
          : "";
    }
    feedback();
    f.oninput = (e) => {
      draft();
      if (e.target.nextElementSibling)
        e.target.nextElementSibling.textContent = "";
      feedback();
    };
    find("#new-address").onclick = () => {
      d.draft = { pin: "", name: u?.name || "", phone: u?.phone || "" };
      persist();
      delivery(area);
      find("#shipping-form input").focus();
    };
    root.querySelectorAll("[data-address]").forEach(
      (el) =>
        (el.onclick = () => {
          d.draft = savedList[el.dataset.address];
          persist();
          delivery(area);
        }),
    );
    f.onsubmit = async (e) => {
      e.preventDefault();
      draft();
      let first;
      for (const [k] of fields) {
        const v = d.draft[k],
          input = f.elements.namedItem(k);
        const problem =
          k === "pin"
            ? pinCheck(v)
            : k === "phone" && !/^[6-9]\d{9}$/.test(v)
              ? "Enter a 10-digit Indian mobile number."
              : !v && !["landmark", "building", "alternate"].includes(k)
                ? "This field is required."
                : "";
        input.nextElementSibling.textContent = problem;
        if (problem && !first) first = input;
      }
      if (first) {
        first.focus();
        return;
      }
      try {
        await api("validate", { ...d, address: d.draft });
      } catch (error) {
        find("#delivery-state").textContent = error.message;
        return;
      }
      d.address = { ...d.draft, id: d.draft.id || uniqueID() };
      delete d.draft;
      const list = savedList.filter((s) => s.id !== d.address.id);
      if (find("#makeDefault").checked || savedList[0]?.id === d.address.id)
        list.unshift(d.address);
      else list.push(d.address);
      save(addressKey(), list);
      persist();
      go(2);
    };
  }
  function products(detail = true) {
    return rows
      .map(
        ({
          p,
          q,
        }) => `<div class="line-item"><img alt="" src="${p.image}"><div><strong>${esc(p.name)}</strong><p>${esc(p.fuel || p.specs[0])} · Qty ${q}</p>
   ${detail ? "<p>Est. delivery " + eta() + "</p>" : ""}</div><div><b>${fmt(p.price * q)}</b>${p.oldPrice ? "<del>" + fmt(p.oldPrice * q) + "</del><em>" + esc(p.discount) + "</em>" : ""}</div></div>`,
      )
      .join("");
  }
  function prices(action) {
    return `<aside class="box cost"><h2>Price details</h2>
   ${[
     ["Item subtotal", fmt(listPrice)],
     ["Sale discount", "− " + fmt(listPrice - sale)],
     ["Coupon discount", d.coupon ? "− " + fmt(d.saving) : "₹0"],
     ["Delivery", fee() ? fmt(fee()) : "Free"],
     ["COD charge", fmt(config.fee)],
     ["Applicable tax", "Included in price"],
   ]
     .map(
       ([k, v]) =>
         '<div class="sum"><span>' + k + "</span><span>" + v + "</span></div>",
     )
     .join("")}
   <div class="sum total"><b>Total payable</b><b>${fmt(total())}</b></div><em>You save ${fmt(listPrice - sale + (d.saving || 0))}</em>
   <div class="pay-dock"><div><small>Total payable</small><b>${fmt(total())}</b></div>${action}</div></aside>`;
  }
  function summary(area) {
    area.innerHTML = `<div class="flow-grid"><div><section class="box"><div class="fhead"><h2>Deliver to</h2><button id="change">Change</button></div>${address(d.address)}</section>
   <section class="box"><h1>Order summary</h1>${products()}<form id="coupon"><input aria-label="Coupon code" placeholder="Coupon code" value="${d.coupon ? String(d.coupon).replace(/[^A-Z0-9_-]/g, "") : ""}" ${d.coupon ? "disabled" : ""}><button>${d.coupon ? "Remove" : "Apply"}</button></form><p role="status" id="discount">${d.coupon ? "Applied · " + fmt(d.saving) + " off" : "Delivery is free from ₹5,000."}</p></section></div>${prices(button("Continue to Payment"))}</div>`;
    find("#change").onclick = () => go(1);
    find("#coupon").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const coupon = d.coupon
          ? ""
          : find("#coupon input").value.trim().toUpperCase();
        const r = await api("validate", { ...d, coupon });
        d.coupon = coupon;
        config.fee = r.fee;
        d.saving = r.saving;
        persist();
        summary(area);
      } catch (err) {
        find("#discount").textContent = err.message;
      }
    };
    find("#forward").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const r = await api("validate", d);
        if (
          r.total !== total() ||
          r.lines.some(
            (l, i) =>
              rows[i].p.price !== l.price ||
              (rows[i].p.variant || "") !== l.variant,
          )
        ) {
          config.fee = r.fee;
          d.saving = r.saving;
          d.updated = r.lines;
          persist();
          applyPrices();
          summary(area);
          find("#discount").textContent =
            "Prices changed. Review your new total.";
          return;
        }
        go(3);
      } catch (error) {
        find("#discount").textContent = error.message;
        btn.disabled = false;
      }
    };
  }

  function payment(area) {
    d.method = "cod";
    persist();
    area.innerHTML =
      '<div class="flow-grid"><section class="box"><h1>Cash on delivery</h1><p>Pay when your order arrives.</p>' +
      address(d.address) +
      "</section>" +
      prices('<p id="pay-msg" role="alert"></p>' + button("Place Order")) +
      "</div>";
    const act = find("#forward"),
      msg = find("#pay-msg");
    act.onclick = async () => {
      if (busy) return;
      if (read(key).done) {
        location.reload();
        return;
      }
      if (
        !d.pending &&
        d.origin === "cart" &&
        rows.some((i) => (read(flowCart)[i.id] || 0) < i.q)
      ) {
        msg.textContent = "Your cart changed. Restart checkout from the cart.";
        return;
      }
      if (!rows.every((i) => validLine(i.p, i.q))) {
        msg.textContent = "Item unavailable. Return to your cart.";
        return;
      }
      busy = true;
      act.disabled = true;
      act.textContent = "Processing…";
      area
        .querySelectorAll("input,select")
        .forEach((el) => (el.disabled = true));
      let result;
      try {
        const r = await payServer(d, rows, total());
        busy = false;
        if (r.state === "changed") {
          config.fee = r.fee;
          d.saving = r.saving;
          d.updated = r.lines;
          persist();
          applyPrices();
          go(2);
          find("#discount").textContent =
            "Prices changed. Please review your updated total.";
          return;
        }
        d.pending = r.state === "pending";
        persist();
        if (d.pending) {
          payment(area);
          find("#pay-msg").textContent =
            "Payment pending. Check again before retrying.";
          return;
        }
        if (r.method) d.method = r.method;
        result = ["paid", "cod"].includes(r.state) ? "Success" : r.state;
      } catch (e) {
        busy = false;
        payment(area);
        find("#pay-msg").textContent = e.message;
        return;
      }
      if (result !== "Success") {
        payment(area);
        find("#pay-msg").textContent =
          "Payment " +
          result.toLowerCase() +
          ". Check your payment status before retrying.";
        find("#forward").textContent = "Retry · " + fmt(total());
        return;
      }
      if (read(key).done) {
        location.reload();
        return;
      }
      const current = read(flowCart);

      d.done = Date.now();
      d.total = total();
      d.stage = 0;
      persist();
      if (!read(key).done) {
        delete d.done;
        payment(area);
        find("#pay-msg").textContent = "Could not save. Check browser storage.";
        return;
      }
      save("hm-purchases", [ref, ...orders().filter((id) => id !== ref)]);
      if (d.origin === "cart") {
        for (const i of rows)
          current[i.id] = Math.max(0, (current[i.id] || 0) - i.q);
        save(flowCart, current);
        Object.assign(cart, current);
        updateCart();
      }
      go(4);
    };
  }
  function complete(area) {
    const tracking = step === 5;
    area.innerHTML = `<div class="flow-grid"><div><section class="box"><div class="success-icon">${tick}</div><h1>${tracking ? "Track order" : "Checking order…"}</h1><p>Order ID · HM-${esc(ref)}</p>
   ${tracking ? '<div class="journey"></div>' : "<p>Payment pending collection</p>"}
   </section><section class="box"><h2>Order details</h2>${products()}<h2>Deliver to</h2>${address(d.address)}</section></div>
   <aside class="box"><h2>HM-${esc(ref)}</h2><p>Estimated delivery</p><strong>${eta()}</strong><p>${methods[d.method]}</p><em>${d.method === "cod" ? "Pay on Delivery" : "Payment confirmed"}</em>
   <div class="sum total"><strong>Total</strong><b>${fmt(d.total)}</b></div>${button(tracking ? "Order confirmation" : "Track order")}<a class="more" href="?page=hub">My orders</a><a class="more" href="?page=home#catalog">Continue shopping</a></aside></div>`;
    if (tracking) {
      const grid = area.querySelector(".flow-grid");
      grid.classList.add("routeGrid");
      grid.querySelector(".success-icon").remove();
      grid.querySelector("h1").textContent = "Your delivery";
      grid.querySelector("aside h2").remove();
      const more = grid.querySelector("section.box+.box");
      const details = document.createElement("details");
      details.className = "orderMore";
      details.innerHTML = "<summary>Items and delivery address</summary>";
      more.before(details);
      details.append(more);
    }
    find("#forward").onclick = () => go(tracking ? 4 : 5);
    invoiceButton(area.querySelector("aside"), d.id);
    const box = area.querySelector(".journey");
    if (box) box.textContent = "Checking shipment…";
    api("status", { id: d.id })
      .then((o) => {
        if (box) showRoute(box, o);
        area.querySelector("h1").textContent =
          o.fulfilment === "Cancelled"
            ? "Order cancelled"
            : tracking
              ? "Your delivery"
              : "Order confirmed";
        area.querySelector("aside em").textContent =
          o.fulfilment === "Cancelled"
            ? "Cancelled"
            : o.state === "paid"
              ? "Collected"
              : "Pending collection";
      })
      .catch((e) => {
        area.querySelector("h1").textContent = e.message;
      });
  }
  addEventListener("popstate", () => {
    if (busy) {
      history.replaceState(null, "", "#payment");
      return;
    }
    render();
  });
  document.addEventListener("buyer-change", () => {
    const u = buyer();
    if (busy) return;
    if (d.draft && u) {
      d.draft.name ||= u.name;
      d.draft.phone ||= u.phone;
      persist();
    }
    render();
  });
  authReady.then(render);
})();
