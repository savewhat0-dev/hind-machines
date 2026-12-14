const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { test } = require("node:test");
const dir = fs.mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "hm-test-"),
);
const port = 32000 + Math.floor(Math.random() * 9000),
  origin = "http://localhost:" + port;
const staff = "staff:test",
  viewer = "viewer:test";
test("store and staff integration", async (t) => {
  const child = require("child_process").fork(__dirname + "/server.cjs", [], {
    silent: true,
    env: {
      PATH: process.env.PATH,
      PORT: port,
      DATA_DIR: dir,
      ADMIN_USER: "staff",
      ADMIN_PASSWORD: "test",
      VIEWER_USER: "viewer",
      VIEWER_PASSWORD: "test",
    },
  });
  t.after(() => child.kill());
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("exit", () => reject(Error("server stopped")));
  });
  let cookie = "";
  async function req(path, data, user = "", status = 200) {
    const r = await fetch(origin + path, {
      method: data ? "POST" : "GET",
      redirect: "manual",
      headers: {
        origin,
        cookie,
        "Content-Type": "application/json",
        Authorization: "Basic " + Buffer.from(user).toString("base64"),
      },
      body: JSON.stringify(data),
    });
    cookie = r.headers.get("set-cookie")?.split(";")[0] || cookie;
    const body = await r.text();
    assert.equal(r.status, status, path + " " + body.slice(0, 120));
    return r.headers.get("content-type")?.includes("json")
      ? JSON.parse(body)
      : body;
  }
  const db = () => req("/admin/data", undefined, staff),
    change = (
      type,
      action,
      data = {},
      id,
      status = 200,
      key = crypto.randomUUID(),
    ) => req("/admin/change", { type, action, data, id, key }, staff, status);
  await req("/admin/data", undefined, "", 401);
  await req("/admin/change", {}, viewer, 403);
  await req("/admin/upload", {}, viewer, 403);
  await req("/admin/upload", {}, staff, 400);
  let s = await db();
  assert.equal(s.products.length, 246);
  const p = s.products[0];
  await change("products", "Save", { ...p, hidden: true }, 1);
  assert(!(await req("/")).includes(p.name));
  await req(
    "/media/fieldpro-x350-petrol-brush-cutter.webp",
    undefined,
    "",
    404,
  );
  await req("/?page=products&item=1", undefined, "", 302);
  await req("/?topic=quote", undefined, "", 302);
  await change("products", "Save", p, 1);
  await change(
    "products",
    "Save",
    { ...p, photos: ["not-a-real-file"] },
    1,
    400,
  );
  await change(
    "preferences",
    "Save",
    {
      ...s.preferences[0],
      supportEmail: "help@example.org",
      businessAddress: "Sample address",
      whatsapp: "919123456789",
    },
    "site",
  );
  const shop = await req("/");
  assert(
    shop.includes("help@example.org") &&
      shop.includes("Sample address") &&
      shop.includes("wa.me/919123456789"),
  );
  const sku = p.sku,
    stock = async () => (await db()).products[0].stockBySite;
  await change("purchases", "Save", {
    sku,
    site: "Main",
    supplier: "A",
    quantity: 5,
  });
  const id = (await db()).purchases[0].id;
  await change("purchases", "Receive", { quantity: 2, previous: 0 }, id);
  await change("purchases", "Receive", { quantity: 2, previous: 0 }, id, 400);
  await change("purchases", "Receive", { quantity: 3, previous: 2 }, id);
  await change("transfers", "Save", {
    sku,
    site: "Main",
    destination: "Depot",
    quantity: 5,
  });
  const transfer = (await db()).transfers[0].id;
  await change("transfers", "Dispatch", {}, transfer);
  await change("transfers", "Receive", { quantity: 5, previous: 0 }, transfer);
  await change(
    "transfers",
    "Receive",
    { quantity: 5, previous: 0 },
    transfer,
    400,
  );
  assert.equal((await stock()).Depot, 5);
  await change("drafts", "Save", { sku, quantity: 1, name: "Buyer" });
  const draft = (await db()).drafts[0].id;
  await change("drafts", "Convert", {}, draft);
  await change("drafts", "Convert", {}, draft, 400);
  assert.equal((await db()).orders.length, 1);
  const card = await change("cards", "Save", { amount: 500 }),
    cid = (await db()).cards[0].id;
  await change("cards", "Redeem", { amount: 300, code: card.code }, cid);
  assert.equal((await db()).cards[0].balance, 200);
  const u = { email: "example@example.org", phone: "9876543210" };
  const { code } = await req("/send", u);
  await req("/verify", { ...u, code: "wrong" }, "", 400);
  await req("/verify", { ...u, code });
  const payload = {
    id: "ABCDEF12",
    address: {
      name: "User",
      street: "A",
      house: "1",
      city: "Test",
      state: "State",
      area: "area",
      pin: "110001",
      phone: u.phone,
    },
    lines: [{ id: 1, q: 1 }],
    method: "upi",
    prices: [p.price],
    amount: p.price,
  };
  const pay = (data) => req("/pay", { ...payload, ...data });
  assert.equal((await pay({ amount: 1 })).state, "changed");
  assert.equal((await pay({ result: "Failed" })).state, "failed");
  const before = (await stock()).Main;
  for (let i = 0; i < 2; i++)
    assert.equal((await pay({ result: "Success" })).state, "paid");
  assert.equal((await stock()).Main, before - 1);
  await change("orders", "Refund", {}, payload.id);
  await change("orders", "Cancel", {}, payload.id);
  assert.equal((await stock()).Main, before);
  await req("/google", { credential: "invalid" }, "", 400);
});
