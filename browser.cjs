const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core"),
  fs = require("fs"),
  crypto = require("crypto"),
  assert = require("assert");
const errors = [];
const slug = crypto.randomBytes(24).toString("hex"),
  portal = "/workspace-" + slug,
  accessKey = crypto.randomBytes(24).toString("base64url");
const password = crypto.randomUUID(),
  base = "http://127.0.0.1:38193";
const dir = fs.mkdtempSync(
  require("path").join(require("os").tmpdir(), "hmis-"),
);
Object.assign(process.env, {
  PORT: "38193",
  STAFF_PORTAL_SLUG: slug,
  OWNER_ACCESS_KEY_HASH: crypto
    .createHash("sha256")
    .update(accessKey)
    .digest("hex"),
  PUBLIC_ORIGIN: base,
  RENDER: "",
  MODE: "",
  DATA_DIR: dir,
  ADMIN_USER: "Store",
  ADMIN_PASSWORD_HASH: "",
  ADMIN_PASSWORD: password,
  ADMIN_EMAIL: "store@example.org",
  STAFF_EMAIL_VERIFY_SID: "staff-only",
  COD_ENABLED: "true",
  SERVICE_PINS: "110001",
  NOTIFY_URL: "",
  SHIPPING_URL: "",
  EMAIL_VERIFY_SID: "e",
  TWILIO_ACCOUNT_SID: "a",
  TWILIO_AUTH_TOKEN: "t",
});
global.fetch = async (url, opt) => {
  assert(url.includes("twilio"));
  return Response.json({
    status: opt.body.get("Code") === "123456" ? "approved" : "pending",
  });
};
const server = require("./server.cjs");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      process.env.BROWSER_PATH ||
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    args: ["--disable-gpu"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    context.setDefaultTimeout(4500);
    context.on("page", (p) =>
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log("PAGEERROR", e.stack.slice(0, 320));
      }),
    );
    await context.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    const page = await context.newPage();
    await page.goto(base + portal + "");
    await page.fill("[name=name]", "Store");
    assert.equal((await context.request.get(base + "/admin")).status(), 404);
    await page.fill("[name=password]", password);
    await page.fill("[name=accessKey]", accessKey);
    await page.click("button");
    await page.fill("[name=code]", "123456");
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await page.waitForSelector(".opsStrip");
    const res = await context.request.post(base + portal + "/change", {
      headers: { Origin: base },
      data: {
        type: "inventory",
        key: crypto.randomUUID(),
        data: { sku: "HM-1", delta: 5, site: "Main", reason: "QA" },
      },
    });
    assert(res.ok());
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const name of [
        "overview",
        "inventory",
        "sessions",
        "history",
        "orders",
        "cod",
        "staff",
        "dashboard",
        "reports",
        "products",
        "deliveries",
        "pins",
        "returns",
        "categories",
        "expenses",
        "profit",
        "taxes",
        "notifications",
        "integrations",
        "live",
      ]) {
        await page.goto(base + portal + "#" + name);
        await page.waitForTimeout(name === "live" ? 700 : 200);
        console.log(
          name,
          width,
          await page.evaluate(() => [
            document.body.scrollWidth,
            document.querySelector("#head")?.innerText.slice(0, 30),
            document.querySelector(".lvtime")?.textContent,
          ]),
        );
        if (name === "live") {
          await page
            .locator(".lvtime")
            .getByText("Just now")
            .waitFor({ timeout: 2000 })
            .catch(() => {});
          const box = await page.locator("#earthCanvas").boundingBox();
          await page.mouse.move(
            box.x + box.width * (width < 810 ? 0.5 : 0.67),
            box.y + box.height * (width < 810 ? 0.295 : 0.45),
          );
          console.log("GEO", await page.locator(".geoTip").textContent());
        }
        if (["live", "overview"].includes(name))
          await page.screenshot({ path: dir + "/" + name + width + ".png" });
      }
      const store = await context.newPage();
      await store.setViewportSize({ width, height: 900 });
      await store.addInitScript(() => {
        new PerformanceObserver(
          (list) => (window.lcp = list.getEntries().at(-1).startTime),
        ).observe({ type: "largest-contentful-paint", buffered: true });
        window.cls = 0;
        window.causes = [];
        new PerformanceObserver((list) =>
          list.getEntries().forEach((e) => {
            if (!e.hadRecentInput) {
              window.cls += e.value;
              window.causes.push([
                e.value,
                e.sources.map((s) => s.node?.className || s.node?.nodeName),
              ]);
            }
          }),
        ).observe({ type: "layout-shift", buffered: true });
      });
      await store.goto(base);
      await store.waitForTimeout(450);
      await store.screenshot({ path: dir + "/shop" + width + ".png" });
      console.log(
        "PERF",
        width,
        await store.evaluate(() => [
          window.lcp,
          window.cls,
          document.body.scrollWidth,
          JSON.stringify(window.causes).slice(0, 180),
        ]),
      );

      const hero = store.locator(".hero"),
        toggle = hero.locator(".rotation"),
        arrows = hero.locator(".directions");
      assert((await hero.locator(".tick").count()) > 1);
      const initial = await hero.boundingBox();
      await hero.hover();
      assert.deepEqual(await hero.boundingBox(), initial);
      assert(await arrows.isHidden());
      await toggle.hover();
      assert(await arrows.isVisible());
      await toggle.focus();
      await store.keyboard.press("Tab");
      await store.keyboard.press("Enter");
      await hero
        .locator(".tick")
        .last()
        .evaluate((b) => {
          if (b.getAttribute("aria-current") !== "true")
            throw Error("Previous failed");
        });
      await hero.locator(".tick").first().click();
      await store.mouse.move(0, 0);
      await store.locator("#query").focus();
      await arrows.waitFor({ state: "hidden" });
      await hero.evaluate((el) => {
        for (const [type, x] of [
          ["touchstart", 250],
          ["touchend", 80],
        ]) {
          const event = new Event(type);
          Object.defineProperty(
            event,
            type === "touchstart" ? "touches" : "changedTouches",
            { value: [{ clientX: x, clientY: 300 }] },
          );
          el.dispatchEvent(event);
        }
      });
      assert.equal(
        await hero.locator(".tick").nth(1).getAttribute("aria-current"),
        "true",
      );
      if (width === 1440) {
        await toggle.click();
        assert.equal(
          await toggle.getAttribute("aria-label"),
          "Pause slideshow",
        );
        await store.mouse.move(0, 0);
        await store.locator("#query").focus();
        await store.waitForSelector('.tick:nth-child(3)[aria-current="true"]', {
          timeout: 7500,
        });
        await toggle.click();
        assert.equal(await toggle.getAttribute("aria-label"), "Play slideshow");
      }
      console.log("PASS carousel", width);
      await store.fill("#query", "brsh cutter");
      await store.waitForSelector("#products .product");
      await store.goto(base + "/?page=products&item=1");
      await store.click("#item-add");
      await store.waitForTimeout(820);
      const ready = context.waitForEvent("page");
      await store.click("#item-buy");
      const pay = await ready;
      await pay.setViewportSize({ width, height: 900 });
      if (width === 1440) {
        await pay.click("#flow-body button");
        await pay.fill("[name=mail]", "test@example.org");
        await pay.click("#member-go");
        await pay.fill("[name=otp]", "123456");
        await pay.click("#member-go");
      }
      await pay.waitForSelector("#shipping-form");
      for (const [k, v] of Object.entries({
        name: "Buyer",
        phone: "9876543210",
        house: "A",
        pin: "110001",
        street: "Road",
        area: "Block",
        district: "Central",
        city: "Delhi",
        state: "Delhi",
      }))
        await pay.fill("#shipping-form [name=" + k + "]", v);
      await pay.click("#forward");
      await pay.waitForSelector("#coupon");
      await pay.click("#change");
      await pay.fill("#shipping-form [name=house]", "B");
      await pay.click("#forward");
      await pay.waitForSelector("#coupon");
      await pay.reload();
      await pay.waitForSelector("#coupon");
      await pay.click("#forward");
      await pay.waitForSelector("#pay-msg", { state: "attached" });
      await pay.click("#forward");
      await pay.waitForSelector(".success-icon");
      await pay.click("#forward");
      await pay.waitForSelector(".routeArt");
      console.log("PASS COD", width);
      await pay.goto(base + "/?page=hub");
      await pay.locator("#accountOrders .accountOrder").first().click();
      await pay.waitForSelector(".orderPanel .routeArt");
      await pay.close();
      await store.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    server.close(() => fs.rmSync(dir, { recursive: true, force: true }));
  });
