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
    const url = "http://localhost:3218/";
    await Promise.all(
      [1440, 390].map(async (width) => {
        const c = await b.newContext({
          viewport: { width, height: 970 },
          reducedMotion: "reduce",
        });
        c.setDefaultTimeout(10000);
        const errors = [];
        c.on("page", (p) =>
          p.on("pageerror", (e) => {
            errors.push(e.message);
            console.log(e.message);
          }),
        );
        const home = await c.newPage();
        await home.goto(url + "?page=products");
        await home.fill("#query", "tillr");
        await home.waitForSelector("#suggest-list button");
        await home.press("#query", "ArrowDown");
        await home.press("#query", "Enter");
        await home.waitForURL("**item=*");
        await home.goto(url + "?page=products&item=1");
        await home.selectOption("#pickqty", "2");
        await home.click("#item-add");
        await home.locator("#added").waitFor();
        let [p] = await Promise.all([
          home.waitForEvent("popup"),
          home.click("#item-buy"),
        ]);
        const shot = async (n) => {
          await p.waitForTimeout(150);
          await p.screenshot({
            path: require("node:os").tmpdir() + "/flow-" + n + width + ".png",
          });
          assert(
            await p.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            n,
          );
        };
        await p.waitForSelector("#shipping-form");
        await p.waitForTimeout(400);
        await shot("address");
        await p.click("#signin");
        await p.fill("[name=mobile]", "98765" + String(width).padStart(5, "0"));
        await p.fill("#member input[name=mail]", width + "@example.org");
        await p.click("#member-go");
        await p.waitForSelector("[name=otp]");

        await p.waitForSelector("[name=otp]");
        await p.fill(
          "[name=otp]",
          (await p.innerText("#member-info")).match(/\d{6}/)[0],
        );
        await p.click("#member-go");
        await p.waitForSelector("#member", { state: "hidden" });
        assert.equal(
          await p.inputValue("#shipping-form [name=phone]"),
          "98765" + String(width).padStart(5, "0"),
        );
        const fill = async (k, v) =>
          p.fill("#shipping-form [name=" + k + "]", v);
        for (const [k, v] of Object.entries({
          name: "Demo Shopper",
          pin: "781000",
          house: "42",
          street: "Market Road",
          area: "Central",
          city: "Guwahati",
          state: "Assam",
        }))
          await fill(k, v);
        await p.click("#forward");
        await p.waitForFunction(() =>
          document
            .querySelector("#delivery-state")
            .textContent.includes("not served"),
        );
        await fill("pin", "781005");
        await p.reload();
        await p.click("#forward");
        await p.click("#change");
        await fill("house", "41");
        await p.click("#forward");
        await p.fill("#coupon input", "WELCOME200");
        await p.click("#coupon button");
        await shot("summary");
        assert.match(await p.innerText(".total"), /16,798/);
        await p.click("#forward");
        await p.waitForSelector("#scenario");
        await p.reload();
        await p.waitForSelector("#scenario");
        await shot("payment");
        await p.goBack();
        await p.waitForSelector("#change");
        await p.click("#forward");
        for (const [method, status] of [
          ["card", "Failed"],
          ["bank", "Cancelled"],
        ]) {
          await p.check("[name=pay][value=" + method + "]");
          await p.selectOption("#scenario select", status);
          await p.click("#forward");
          await p.waitForSelector("#pay-msg:not(:empty)");
        }
        await p.check("[value=upi]");
        await p.click("#forward");
        await p.waitForSelector(".success-icon");
        await shot("done");
        await p.click("#forward");
        await p.click("#advance");
        await p.reload();
        await shot("track");
        await home.goto(url + "?page=products&item=3");
        await home.click("#item-add");
        await home.click("#added button");
        await home.locator(".cart-row input").first().uncheck();
        await home.screenshot({
          path: require("node:os").tmpdir() + "/flow-cart" + width + ".png",
        });
        [p] = await Promise.all([
          home.waitForEvent("popup"),
          home.click("#checkout"),
        ]);
        await p.click("#forward");
        await p.click("#forward");
        await p.check("[value=cod]");
        await p.click("#forward");
        await p.waitForSelector(".success-icon");
        assert.match(await p.innerText(".flow"), /Pay on Delivery/);
        await home.reload();
        assert.equal(await home.innerText("#cart-count"), "2");
        assert.deepEqual(errors, []);
        console.log(width, "passed");
        await c.close();
      }),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
