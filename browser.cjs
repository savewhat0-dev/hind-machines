const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core"),
  fs = require("fs"),
  crypto = require("crypto"),
  assert = require("assert");
const errors = [];
const slug = crypto.randomBytes(24).toString("hex"),
  portal = "/workspace-" + slug;
const password = crypto.randomUUID(),
  base = "http://127.0.0.1:38193";
const dir = fs.mkdtempSync(
  require("path").join(require("os").tmpdir(), "hmis-"),
);
Object.assign(process.env, {
  STAFF_PORTAL_SLUG: slug,
  OWNER_ACCESS_KEY_HASH: crypto.randomBytes(32).toString("hex"),
  PORT: "38193",
  PUBLIC_ORIGIN: base,
  RENDER: "",
  MODE: "",
  GOOGLE_CLIENT_ID: "test-client",
  GMAIL_CLIENT_ID: "test",
  GMAIL_CLIENT_SECRET: "test",
  GMAIL_REFRESH_TOKEN: "test",
  GMAIL_SENDER: "sender@example.org",
  DATA_DIR: dir,
  ADMIN_USER: "Store",
  ADMIN_PASSWORD_HASH:
    "a".repeat(48) +
    ":" +
    crypto.scryptSync(password, "a".repeat(48), 64).toString("hex"),

  MSG91_AUTH_KEY:"test-only",MSG91_TEMPLATE_ID:"test-template",COD_ENABLED: "true",
  SERVICE_PINS: "",
  NOTIFY_URL: "",
  SHIPPING_URL: "",
});
const codes = new Map();
global.fetch = async (url, opt) => {
  if(url.startsWith("https://control.msg91.com/api/v5/otp?")){
   const q=new URL(url).searchParams;codes.set(q.get("mobile"),q.get("otp"));return Response.json({type:"success"});
  }
  if (url === "https://oauth2.googleapis.com/token")
    return Response.json({ access_token: "test-access", expires_in: 3600 });
  assert(url.includes("gmail.googleapis.com"));
  const message = Buffer.from(JSON.parse(opt.body).raw, "base64url").toString();
  codes.set(
    message.match(/^To: (.+)$/m)[1].trim(),
    message.match(/code is (\d{6})/)[1],
  );
  return Response.json({ id: "test-mail" });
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
    await context.route("https://accounts.google.com/gsi/client", (r) =>
      r.fulfill({
        contentType: "application/javascript",
        body: 'window.google={accounts:{id:{initialize(o){if(o.client_id!=="test-client")throw Error("Wrong client")},renderButton(h,o){if(o.text==="continue_with")h.textContent="Continue with Google"}}}}',
      }),
    );
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal((await context.request.get(base + "/admin")).status(), 404);
    await page.goto(base + portal);
    assert.equal(await page.locator("form input").count(), 2);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.fill("[name=name]", "Store");
    assert.equal(await page.locator("form input").count(), 2);
    await page.fill("[name=password]", password);
    await page.click("button");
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
      for (const route of ["overview","live","history","dashboard","live","history"]) {
        await page.evaluate(route => location.hash = route, route);
        if (route === "live") await page.locator(".lvtime").waitFor();
        else if (route === "history") {
          await page.locator("#head h1").filter({hasText:"Activity history"}).waitFor();
          await page.locator("#tools #search").waitFor();
          assert.equal(await page.locator("#tools").count(),1);
          assert(!/nullnull|Cannot set properties/.test(await page.locator("main").innerText()));
        } else await page.locator("main > #tools").waitFor();
      }
      console.log("PASS Live View to Activity history",width);
      const routes = await page.evaluate(() => [...document.querySelectorAll("aside button[data-go]")].map(b=>b.dataset.go));
      assert(routes.length >= 40);
      for (const name of routes) {
        await page.evaluate(name => document.querySelector('aside button[data-go="'+name+'"]').click(),name);
        await page.waitForFunction(name => location.hash === "#"+name &&
          (name==="live" ? document.querySelector("#world") :
            document.querySelector("#head h1")?.textContent.trim()===label(name) &&
            !document.querySelector("#world")),name);
        await page.locator("#out").waitFor();
        const content=await page.locator("main").innerText();
        assert(!/nullnull|Cannot (set|read) properties|undefined|NaN|Could not load/.test(content),name+" invalid content");
        assert.equal(await page.locator("main > #tools").count(),1);
        assert((await page.locator("#out").innerText()).trim().length>0,name+" blank");
        console.log(
          name,
          width,
          await page.evaluate(() => [
            document.body.scrollWidth,
            document.querySelector("#head")?.innerText.slice(0, 30),
            document.querySelector(".lvtime")?.textContent,
          ]),
        );
        if(width===1440 && ["orders","drafts","cod"].includes(name))await page.locator(".orderBlank").waitFor();
        if (name === "pins") {
          await page.fill(".pinManager input[type=search]", "781001");
          await page.locator(".pinLine").getByText("Edit").click();
          await page.locator(".pinManager form button.primary").click();
          await page.getByText("Changes saved.", {exact:true}).waitFor();
          console.log("PASS delivery editor", width);
        }
        if(name==="profit")await page.locator(".costBars").waitFor();
        if (name === "products") {
          await page
            .locator(".priceTabs button")
            .last()
            .click({ timeout: 4000 });
          assert.equal(await page.locator("#table .needsPrice").count(),0);
          await page.locator(".priceTabs button").nth(1).click();
          assert.equal(await page.locator("#table .needsPrice").count(), 0);
          assert((await page.locator("#table [data-open]").count()) > 0);
          assert(
            await page.evaluate(() => document.body.scrollWidth <= innerWidth),
          );
        }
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
      console.log("PASS all sidebar routes",routes.length,width);
      const direct = await context.newPage();
      await direct.setViewportSize({ width, height: 900 });
      await direct.goto(base + "/login");
      await direct.waitForSelector("#member[open]", { timeout: 5000 });
      await direct.getByText("Continue with Google", { exact: true }).waitFor();
      await direct.close();
      const demo=await context.newPage();
      await demo.setViewportSize({width,height:900});
      await demo.emulateMedia({reducedMotion:"no-preference"});
      await demo.goto(base,{waitUntil:"domcontentloaded"});
      await demo.locator("dialog.opening").waitFor({state:"visible",timeout:1500});
      await demo.locator("dialog.opening").waitFor({state:"detached",timeout:3000});
      assert.equal(await demo.evaluate(()=>JSON.parse(document.querySelector("#catalog-data").textContent).products.length),246);
      await demo.goto(base+"/?page=products&item=9");
      await demo.locator("#item-buy").waitFor();
      assert.equal(await demo.locator("#item-buy").count(),1);await demo.click("#item-add");
      assert.equal(await demo.locator(".opening").count(),0);
      await demo.goto(base+"/?page=products&item="+require("./seed.json").find(p=>p.price>50000).id);
      await demo.click("#item-buy");
      await demo.locator("dialog[open]").filter({hasText:"Above the ₹50,000 COD limit"}).waitFor();
      await demo.close();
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
      assert.equal(await store.locator(".opening").count(),0);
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

      const hero = store.locator(".hero");
      const initial = await hero.boundingBox();
      await hero.hover();
      assert.deepEqual(await hero.boundingBox(), initial);
      assert.equal(await hero.locator(".ticker").count(), 0);
      if (width === 1440) {
        await store.emulateMedia({ reducedMotion: "no-preference" });
        const title = await hero.locator("h1").textContent();
        await store.waitForFunction(
          (previous) =>
            document.querySelector(".hero h1").textContent !== previous,
          title,
          { timeout: 7500 },
        );
        await store.emulateMedia({ reducedMotion: "reduce" });
      }
      console.log("PASS carousel", width);
      await store.fill("#query", "brsh cutter");
      await store.waitForSelector("#products .product");
      await store.goto(base + "/?page=products&item="+(width===390?9:1));
      await store.click("#item-add");
      await store.waitForTimeout(820);
      const ready = context.waitForEvent("page");
      await store.click("#item-buy");
      const pay = await ready;
      await pay.setViewportSize({ width, height: 900 });
      if (width === 1440) {
        await pay.click("#flow-body button");
        await pay.getByText("Use email OTP",{exact:true}).click();
        await pay.fill("[name=mail]", "test@example.org");
        await pay.click("#member-go");
        await pay.locator("[name=otp]").waitFor();
        await pay.fill("[name=otp]", codes.get("test@example.org"));
        await pay.click("#member-go");
      }
      await pay.waitForSelector("#shipping-form");
      for (const [k, v] of Object.entries({
        name: "Buyer",
        phone: "9876543210",
        house: "A",
        pin: "781001",
        street: "Road",
        area: "Block",
        district: "Central",
        city: "Guwahati",
        state: "Assam",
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
      const reference = new URL(pay.url()).searchParams.get("checkout");
      await page.goto(base + portal + "#orders");
      await page.reload();
      const orderRow = page.locator("#table tbody tr").filter({hasText:reference});
      await orderRow.locator("[data-open]").click();
      if (width === 390) {
        await page.fill("[name=denialReason]", "Supplier discontinued this item");
        page.once("dialog", dialog => dialog.accept());
        await page.click('[data-action="Deny"]');
        await orderRow.getByText("Denied").first().waitFor();
      } else {
        await page.click('[data-action="Accept"]');
        await orderRow.getByText("Accepted").waitFor();
      }
      await pay.reload();
      await pay.locator(width === 390 ? ".orderDecision" : ".routeArt").waitFor();
      console.log("PASS COD", width);
      await pay.goto(base + "/?page=hub");
      await pay.locator("#accountOrders .accountOrder").first().click();
      await pay.waitForSelector(width === 390 ? ".orderPanel .orderDecision" : ".orderPanel .routeArt");
      await pay.goto(base+"/?page=help");
      await pay.fill("#coverage input","781001");
      await pay.click("#coverage button");
      await pay.getByText(/Covered · ASSAM/).waitFor();
      if(width===1440){
        await pay.fill("#help-message","Check order");
        await pay.click("#help-form button");
        await pay.getByText(/received. Track it/).waitFor();
        await pay.goto(base+"/?page=hub");
        await pay.locator(".ticketList strong").waitFor();
      }
      await pay.close();
      await store.close();
    }
    await context.clearCookies();
    const smsPage=await context.newPage();
    await smsPage.setViewportSize({width:390,height:900});
    await smsPage.goto(base+"/login");
    await smsPage.fill("#member-form [name=mobile]","9876512345");
    await smsPage.click("#member-go");
    await smsPage.locator("#member-form [name=otp]").waitFor();
    await smsPage.fill("#member-form [name=otp]",codes.get("919876512345"));
    await smsPage.click("#member-go");
    await smsPage.waitForSelector("#member[open]",{state:"detached"});
    await smsPage.goto(base+"/?page=hub");await smsPage.locator(".hubBlank").waitFor();
    await smsPage.close();
    console.log("PASS mobile OTP and account hub");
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
