const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath:
      process.env.BROWSER_PATH ||
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    args: ["--disable-gpu"],
  });
  try {
    for (const width of [390, 1440]) {
      const p = await b.newPage({
        viewport: { width, height: 900 },
        httpCredentials: { username: "staff", password: "check" },
        isMobile: width === 390,
        hasTouch: true,
      });
      p.setDefaultTimeout(4000);
      p.on("pageerror", (e) => console.log("error", e.message));
      const shot = async (n) => {
        await p.screenshot({
          path: require("node:os").tmpdir() + "/hm" + width + n + ".png",
        });
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          n,
        );
      };
      await p.goto("http://localhost:3218/");
      await p.waitForTimeout(940);
      await shot("start");
      await p.waitForTimeout(1100);
      await shot("home");
      await p.click('[aria-label="Next slide"]');
      await p.waitForTimeout(520);
      await shot("next");
      await p.keyboard.press("ArrowRight");
      await p.waitForSelector(
        '[src$="/media/brush-cutter-carburetor-detail.webp"]',
      );
      await p.click('[aria-label="Previous slide"]');
      await p.waitForSelector(
        '[src$="/media/duramax-power-tiller-field.webp"]',
      );
      await p.goto("http://localhost:3218/admin");
      await p.waitForSelector("#search");
      await shot("admin");
      for (const k of [
        "orders",
        "drafts",
        "products",
        "inventory",
        "purchases",
        "pages",
        "staff",
        "hidden",
        "segments",
        "dashboard",
        "cards",
        "reports",
        "live",
        "slides",
        "preferences",
      ]) {
        await p.goto("http://localhost:3218/admin#" + k);
        await p.waitForTimeout(150);

        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          k,
        );
        if (k === "pages" || k === "purchases") {
          await p.click("#create");
          if (k === "pages") {
            await p.fill("[name=title]", "Preview");
            await p.fill("[name=slug]", "preview-" + width);
            await p.fill("[name=body]", "Test publication");
            await p.check("[name=published]");
          } else {
            await p.fill("[name=supplier]", "Supplier");
            await p.selectOption("[name=sku]", "HM-1");
            await p.fill("[name=quantity]", "5");
            await p.fill("[name=site]", "Main");
          }
          await p.click("[data-action=Save]");
          await p.waitForSelector("#editor", { state: "hidden" });
          await p.waitForSelector("td");
          if (k === "pages")
            assert(
              (
                await (
                  await p.request.get(
                    "http://localhost:3218/pages/preview-" + width,
                  )
                ).text()
              ).includes("Test publication"),
            );
          else {
            await p.locator("[data-open]").last().click();
            await p.fill("[name=quantity]", "2");
            await p.click("[data-action=Receive]");
            await p.waitForSelector("#editor", { state: "hidden" });
            await p.waitForFunction(() =>
              [...document.querySelectorAll("td")].some(
                (t) => t.textContent === "2",
              ),
            );
          }
        }
        if (k === "products") {
          await p.click("#next");
          await p.click("#prev");
          if (width === 390) {
            await p.click("#menu");
            await p.click("[data-tool=finder]");
          } else await p.click("#finder");
          await p.fill("#panel input", "DuraMax");
          await p.waitForSelector("[data-hit]");
          await p.click("#dismiss");

          await p.fill("#search", "DuraMax");
          await shot("products");
          await p.locator("[data-open]").first().click();
          await p.click("#close");
        }
        if (k === "reports") {
          await p.selectOption("#report", "Inventory");
          await p.waitForSelector("td");
          await p.fill("#search", "HM-1");
          await Promise.all([p.waitForEvent("download"), p.click("#csv")]);
        }
        if (k === "drafts") {
          await p.click("#create");
          await p.fill("[name=name]", "Test");
          await p.selectOption("[name=sku]", "HM-1");
          await p.fill("[name=quantity]", "1");
          await p.click("[data-action=Save]");
          await p.waitForSelector("td");
        }
      }

      await p.goto("http://localhost:3218/admin#products");
      if (width === 390) {
        await p.click("#menu");
        await p.click("[data-tool=profile]");
      } else await p.click("#profile");
      await p.fill("#nickname", "Test device " + width);
      await p.click("#remember");
      await p.click("#dismiss");
      await p.fill("#search", "FieldPro X350");
      await p.locator("[data-open]").first().click();
      const upload = require("path").join(
        __dirname,
        "media",
        "fieldpro-x350-petrol-brush-cutter.webp",
      );
      if ((await p.locator(".shots>div").count()) === 1) {
        await p.setInputFiles(".drop input", upload);
        await p.waitForSelector(".shots>div:nth-child(2)");
        await p.getByText("Make primary", { exact: true }).click();
      }
      await p.click("[data-action=Save]");
      await p.waitForSelector("#editor", { state: "hidden" });
      await p.goto("http://localhost:3218/admin#history");
      await p.waitForSelector(".activityBars");
      await p.waitForFunction(
        (n) => document.querySelector("#table").innerText.includes(n),
        "Test device " + width,
      );
      await shot("activity");
      await p.goto("http://localhost:3218/?page=products&item=1");
      await p.waitForSelector('#enlarge img[src*="upload-"]');
      await p.click(".photo-tray button:nth-child(2)");
      await p.waitForSelector(
        '#enlarge img[src*="fieldpro-x350-petrol-brush-cutter.webp"]',
      );
      await p.goto("http://localhost:3218/admin#slides");
      await p.locator("[data-open]").first().click();
      await p.setInputFiles(
        ".drop input",
        require("path").join(__dirname, "media", "hind-tractor-sunrise.webp"),
      );
      await p.waitForSelector('.shots img[src*="upload-"]');
      await shot("edit");
      await p.click("[data-action=Save]");
      await p.waitForSelector("#editor", { state: "hidden" });
      await p.goto("http://localhost:3218/");
      await p.waitForSelector('.banner-photo[src*="upload-"]');

      const fresh = await b.newPage({ viewport: { width, height: 900 } });
      fresh.setDefaultTimeout(5500);
      fresh.on("pageerror", (e) => console.log(e.message));
      await fresh.goto("http://localhost:3218/?page=products");
      await fresh.click(".client-actions a");
      await fresh.click(".staffChoice summary");
      await fresh.fill(".staffChoice [name=name]", "staff");
      await fresh.fill(".staffChoice [name=password]", "check");
      await fresh.click(".staffChoice button");
      await fresh.waitForSelector("#search");
      await fresh.goto("http://localhost:3218/admin#staff");
      await fresh.click("#create");
      await fresh.fill("[name=staffName]", "Team" + width);
      await fresh.fill("[name=password]", "SampleForTestsOnly" + width);
      await fresh.click("[data-action=Create]");
      await fresh.getByText("Team" + width, { exact: true }).waitFor();
      await fresh.goto("http://localhost:3218/admin#products");
      await fresh.click("#create");
      await fresh.fill("#editor [name=name]", "Pump Test " + width);
      await fresh.fill("#editor [name=brand]", "Example");
      await fresh.fill("#editor [name=category]", "Water Pumps");
      await fresh.fill("#editor [name=price]", "1200");
      await fresh.fill("#editor [name=openingStock]", "10");
      await fresh.locator(".library select").selectOption({ index: 1 });
      await fresh.click("[data-action=Save]");
      await fresh.waitForSelector("#editor", { state: "hidden" });
      await fresh.fill("#search", "Pump Test " + width);
      await fresh.getByText("Pump Test " + width, { exact: true }).waitFor();
      const state = await (
        await fresh.request.get("http://localhost:3218/admin/data")
      ).json();
      const created = state.products.find(
        (x) => x.name === "Pump Test " + width,
      );
      assert.equal(created.stockBySite.Main, 10);
      await fresh.goto(
        "http://localhost:3218/?page=products&item=" + created.id,
      );
      await fresh.waitForSelector("#item-buy");
      await fresh.close();

      console.log(width, "passed");
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
