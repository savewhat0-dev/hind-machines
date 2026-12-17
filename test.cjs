const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { test } = require("node:test");
const dir = fs.mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "hm-test-"),
);
const slug = require("node:crypto").randomBytes(24).toString("hex");
const password = crypto.randomUUID(),
  mfa = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const port = 32000 + Math.floor(Math.random() * 9000),
  origin = "http://localhost:" + port;
const staff = "",
  viewer = "";
test("store and staff integration", async (t) => {
  const child = require("child_process").fork(__dirname + "/server.cjs", [], {
    silent: true,
    env: {
      PATH: process.env.PATH,
      PORT: port,
      DATA_DIR: dir,
      ADMIN_USER: "staff",
      STAFF_PORTAL_SLUG: slug,
      OWNER_ACCESS_KEY_HASH: "c".repeat(64),
      ADMIN_PASSWORD_HASH:
        "b".repeat(48) +
        ":" +
        require("node:crypto")
          .scryptSync(password, "b".repeat(48), 64)
          .toString("hex"),
      ADMIN_TOTP_SECRET: mfa,
    },
  });
  t.after(() => child.kill());
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("exit", () => reject(Error("server stopped")));
  });
  let cookie = "";
  async function req(path, data, user = "", status = 200) {
    const r = await fetch(
      origin + path.replace(/^\/admin/, "/workspace-" + slug),
      {
        method: data ? "POST" : "GET",
        redirect: "manual",
        headers: {
          origin,
          cookie,
          "Content-Type": "application/json",
          Authorization: "Basic " + Buffer.from(user).toString("base64"),
        },
        body: JSON.stringify(data),
      },
    );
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
  const home = await fetch(origin);
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.match(home.headers.get("permissions-policy"), /camera=()/);
  assert.match(
    home.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  assert.equal((await fetch(origin + "/.env")).ok, false);
  await req("/admin/data", undefined, "", 401);
  await req("/admin", undefined, "", 302);
  const login = {
    name: " Staff ",
    password,
  };
  await req("/admin/sign-in", { ...login, password: "bad" }, "", 400);
  await req("/admin/sign-in", login);
  assert(!(await req("/")).includes("Staff sign"));
  assert.equal((await req("/session", {})).staff, undefined);
  await req("/send", {}, "", 400);
  await req("/admin/upload", {}, staff, 400);
  await req("/admin/export", { page: "reports" }, staff);
  let s = await db();
  assert.equal(s.products.length, 246);
  const listed = async () =>
    JSON.parse((await req("/")).match(/id="catalog-data">([^<]+)</)[1])
      .products;
  assert.equal((await listed()).length, 246);
  const unpriced = s.products[8];
  await req("/?page=products&item=9", undefined, "", 200);
  for(const product of await listed()){
  const response=await fetch(origin+product.image);
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/image\/webp/);
  assert((await response.arrayBuffer()).byteLength>0);
}
  assert.equal((await listed()).filter(p=>p.price??p.displayPrice).length,246);
  await change("products", "Save", { ...unpriced, price: 1234 }, 9);
  assert.equal((await listed()).find((x) => x.id === 9).price, 1234);
  await change("products", "Save", { ...unpriced, price: "" }, 9);
  assert.equal((await listed()).length, 246);
  assert.equal((await db()).products.length, 246);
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
  await change("inventory", "Adjust", {
    sku,
    site: "Main",
    delta: 2,
    reason: "Initial",
  });
  await change("drafts", "Save", { sku, quantity: 1, name: "Buyer" });
  const draft = (await db()).drafts[0].id;
  await change("drafts", "Convert", {}, draft);
  await change("drafts", "Convert", {}, draft, 400);
  assert.equal((await db()).orders.length, 1);
  const card = await change("cards", "Save", { amount: 500 }),
    cid = (await db()).cards[0].id;
  await change("cards", "Redeem", { amount: 300, code: card.code }, cid);
  assert.equal((await db()).cards[0].balance, 200);

  const invite = crypto.randomUUID() + crypto.randomUUID();
  const staffInvite = {
    type: "staff",
    action: "Invite",
    role: "Customer Support",
    name: "Support",
    email: "support@example.org",
    invite: require("node:crypto")
      .createHash("sha256")
      .update(invite)
      .digest("hex"),
  };
  await req("/admin/change", staffInvite);
  const accept = {
    invite,
    name: "Support",
    password: crypto.randomUUID(),
    mfa,
  };
  await req("/admin/accept", accept);
  await req("/admin/accept", accept, "", 400);
  assert(!JSON.stringify(await db()).includes(mfa));
  const adminCookie = cookie;
  await req("/event", { kind: "visit", screen: "Product", consent: true });
  const anonCookie = cookie;
  cookie = adminCookie;
  const visitors = await req("/admin/live");
  assert.equal(visitors.sessions.length, 1);
  assert.equal(visitors.sessions[0].screen, "Product");
  assert.equal(visitors.sessions[0].sid, undefined);
  cookie = anonCookie;
  await req("/event", { kind: "forget" });
  cookie = adminCookie;
  assert.equal((await req("/admin/live")).sessions.length, 0);
  const original = cookie,
    other = crypto.randomUUID(),
    secret = mfa.split("").reverse().join("");
  await req("/admin/change", {
    type: "staff",
    action: "Create",
    role: "Finance Manager",
    password: other,
    name: "Stock",
    mfa: secret,
  });
  cookie = "";
  await req("/admin/sign-in", {
    name: "Stock",
    password: other,
  });
  const limited = await db();
  assert.equal(limited.customers.length, 0);
  assert(
    limited.orders.every(
      (o) => Object.keys(o.address).length === 0 && !("owner" in o),
    ),
  );
  await req("/admin/invoice", { id: "unknown" }, "", 400);
  await req("/admin/change", { type: "orders", action: "Cancel" }, "", 400);
  const second = cookie;
  cookie = original;
  const sessions = (await req("/admin/presence", { active: true })).sessions;
  assert.equal(sessions.length, 2);
  await req("/admin/presence", {
    revoke: sessions.find((a) => a.name === "Stock").id,
  });
  cookie = second;
  await req("/admin/data", undefined, "", 401);
  cookie = original;
  await req("/admin/logout", { all: true });
  await req("/admin/data", undefined, "", 401);
});
test("geographic lookup and Antarctica", () => {
  const data = require("./regions.json"),
    g = require("./geography.js")(data);
  assert.equal(data.filter(([name]) => name.endsWith(", India")).length, 36);
  for (const [x, y, expected] of [
    [77.2, 28.6, "Delhi, India"],
    [77.58, 34.15, "Ladakh, India"],
    [0, -85, "Antarctica"],
    [0, 0, ""],
    [-100, 40, "United States"],
    [139.69, 35.7, "Japan"],
  ])
    assert.equal(g.at(x, y), expected);
});
test("snapshot opens independently and preserves committed data", async () => {
  const { DatabaseSync } = require("node:sqlite"),
    db = new DatabaseSync(":memory:");
  db.exec(
    "create table records(x text);insert into records values('verified')",
  );
  const file = await require("./backup.cjs")(db, dir);
  db.close();
  const copy = new DatabaseSync(file, { readOnly: true });
  assert.equal(copy.prepare("select x from records").get().x, "verified");
  copy.close();
});

test("net balance separates sales, logistics, refunds, operating costs and pending COD",()=>{
 const report=require("./financials.cjs");
 const received={reserved:true,state:"paid",total:5000,goodsCost:2100,logisticsCost:260,otherCost:30,collectedAt:1};
 const unpaid={reserved:true,state:"cod",total:2500};
 const f=report([received,unpaid],[{amount:500}]);
 assert.equal(f.net,2110);assert.equal(f.pending,2500);assert.equal(f.settling,5000);
 assert.equal(report([{...received,refunded:5000,receivedAt:1}],[]).net,-290);
 assert.equal(report([{...received,goodsCost:null}],[]).missing,1);
});
