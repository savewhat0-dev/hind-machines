const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  fs = require("node:fs");
test("provider contracts with local doubles, no external calls", async (t) => {
  const slug = crypto.randomBytes(24).toString("hex"),
    portal = "/workspace-" + slug,
    password = crypto.randomUUID(),
    salt = crypto.randomBytes(24).toString("hex");
  const port = 42000 + Math.floor(Math.random() * 5000),
    origin = "http://localhost:" + port;
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  Object.assign(process.env, {
    STAFF_PORTAL_SLUG: slug,
    OWNER_ACCESS_KEY_HASH: crypto.randomBytes(32).toString("hex"),
    PORT: port,
    COD_ENABLED: "true",
    SERVICE_PINS: "110001",
    ADMIN_USER: "owner",
    ADMIN_EMAIL: "Owner@Example.org",
    ADMIN_PASSWORD: "",

    ADMIN_PASSWORD_HASH:
      salt + ":" + crypto.scryptSync(password, salt, 64).toString("hex"),
    SHIPPING_URL: "",
    NOTIFY_URL: "",
    PUBLIC_ORIGIN: origin,
    RENDER: "",
    MODE: "test",
    GOOGLE_CLIENT_ID: "local",
    RAZORPAY_KEY_ID: "rzp_test_mock",
    RAZORPAY_KEY_SECRET: "fake",
    RAZORPAY_WEBHOOK_SECRET: "webhook",
    MSG91_AUTH_KEY: "mock",
    MSG91_TEMPLATE_ID: "mock-template",
    GMAIL_CLIENT_ID: "test",
    GMAIL_CLIENT_SECRET: "test",
    GMAIL_REFRESH_TOKEN: "test",
    GMAIL_SENDER: "sender@example.org",
    DATA_DIR: fs.mkdtempSync(
      require("node:path").join(require("node:os").tmpdir(), "hm-provider-"),
    ),
  });
  const fetchLocal = global.fetch;
  let state = "failed",
    requests = 0;
  const codes = new Map();
  global.fetch = async (url, opt) => {
    if (url.startsWith("https://control.msg91.com/api/v5/otp?")) {
      const q = new URL(url).searchParams;
      codes.set(q.get("mobile"), q.get("otp"));
      return Response.json({ type: "success" });
    }
    if (url === "https://oauth2.googleapis.com/token")
      return Response.json({ access_token: "test-access", expires_in: 3600 });
    if (url.includes("gmail.googleapis.com")) {
      const message = Buffer.from(
        JSON.parse(opt.body).raw,
        "base64url",
      ).toString();
      codes.set(
        message.match(/^To: (.+)$/m)[1].trim(),
        message.match(/code is (\d{6})/)[1],
      );
      return Response.json({ id: "test-mail" });
    }
    if (url.includes("googleapis"))
      return Response.json({
        keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test" }],
      });
    if (url.endsWith("/orders")) {
      requests++;
      return Response.json({ id: "order_mock" });
    }
    if (url.endsWith("/payments"))
      return Response.json({
        items: [
          {
            id: "pay_mock",
            status: state,
            order_id: "order_mock",
            currency: "INR",
            amount: 849900,
          },
        ],
      });
    throw Error("Unexpected endpoint");
  };
  const server = require("./server.cjs");
  t.after(() => server.close());
  let cookie = "";
  async function api(path, data, expected = 200) {
    const body = JSON.stringify(data),
      headers = { cookie, origin, "content-type": "application/json" };
    if (path === "webhook")
      headers["x-razorpay-signature"] = crypto
        .createHmac("sha256", "webhook")
        .update(body)
        .digest("hex");
    const response = await fetchLocal(
      origin + "/" + path.replace(/^admin\//, portal.slice(1) + "/"),
      {
        method: "POST",
        headers,
        body,
      },
    );
    cookie = response.headers.get("set-cookie")?.split(";")[0] || cookie;
    const r = await response.json();
    assert.equal(response.status, expected, JSON.stringify(r));
    return r;
  }
  const user = { phone: "9876543210", email: "tester@example.org" };
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const googleToken = (email, sub) => {
    const payload =
      encode({ kid: "test", alg: "RS256" }) +
      "." +
      encode({
        iss: "accounts.google.com",
        aud: "local",
        sub,
        email,
        email_verified: true,
        exp: Math.floor(Date.now() / 1000) + 60,
      });
    return (
      payload +
      "." +
      crypto
        .sign("RSA-SHA256", Buffer.from(payload), privateKey)
        .toString("base64url")
    );
  };
  const credential = googleToken(user.email, "sample");
  await api("google", { credential: credential + ".extra" }, 400);
  await api(
    "google",
    { credential: credential.slice(0, -10) + "AAAAAAAAAA" },
    400,
  );
  await api("google", { credential });
  assert.equal((await api("session", {})).user.phone, null);
  const hub = (await api("session", {})).hub;
  assert.match(hub, /^\/my-hub\/[0-9a-f]{48}$/);
  assert.equal(
    (await fetchLocal(origin + hub, { headers: { cookie } })).status,
    200,
  );
  assert.equal((await fetchLocal(origin + hub)).status, 404);
  assert.equal((await api("session", {})).sms, true);
  await api("send", user, 400);
  const order = {
    id: "AA12DE34",
    address: {
      ...user,
      name: "Buyer",
      street: "Road",
      house: "1",
      city: "Town",
      state: "State",
      area: "Area",
      pin: "110001",
      district: "Central",
      type: "Home",
      country: "India",
    },
    lines: [{ id: 1, q: 1 }],
    amount: 8499,
    prices: [8499],
    method: "upi",
  };

  const customer = cookie;
  assert.equal(
    (await fetchLocal(origin + portal + "/data", { headers: { cookie } }))
      .status,
    401,
  );
  // Password alone never opens a staff session: the Google step must follow.
  await api("admin/google", { credential: googleToken("owner@example.org", "o") }, 400);
  assert.deepEqual(await api("admin/sign-in", { name: "owner", password }), {
    google: "local",
  });
  assert.match(cookie, /^hmstaffstep=/);
  const step = cookie;
  assert.equal(
    (await fetchLocal(origin + portal + "/data", { headers: { cookie } })).status,
    401,
  );
  await api("admin/google", { credential }, 400); // a different Google account
  cookie = step;
  await api("admin/google", { credential: googleToken("owner@example.org", "o") }, 400); // step is single use
  await api("admin/sign-in", { name: "owner", password });
  await api("admin/google", { credential: googleToken("owner@example.org", "o") });
  assert.match(cookie, /^hmstaff=/);
  assert.equal(codes.size, 0);
  const staff = cookie,
    change = (action, data = {}, status = 200) =>
      api(
        "admin/change",
        {
          key: crypto.randomUUID(),
          type: "orders",
          id: order.id,
          action,
          data,
        },
        status,
      );
  await api("admin/change", {
    key: crypto.randomUUID(),
    type: "inventory",
    data: { sku: "HM-1", site: "Main", delta: 2, reason: "QA" },
  });
  cookie = customer;
  await api("pay", order, 400);
  order.method = "cod";
  await api(
    "validate",
    { ...order, address: { ...order.address, pin: "110002" } },
    400,
  );
  assert.equal((await api("pay", { ...order, amount: 1 })).state, "changed");
  for (let i = 0; i < 2; i++)
    assert.equal((await api("pay", order)).state, "cod");
  assert.equal((await api("receipt", order)).total, 8499);
  const post = {
    item: 1,
    post: { stars: 5, author: "Shopper", body: "Test", photos: [] },
  };
  await api("reviews", post, 400);
  await api("pay", { ...order, id: "FAABCDEF" });
  await api("pay", { ...order, id: "BEABCDEF" }, 400);
  await api("cancel", { id: "FAABCDEF" });
  await api("cancel", { id: "FAABCDEF" }, 400);
  await api("profile", {
    email: user.email,
    update: { field: "cart", data: { 1: 1 } },
  });
  assert.equal((await api("profile", { email: user.email })).cart[1], 1);
  cookie = staff;
  await change("Collect COD", { reference: "123" }, 400);
  await change("Dispatch", { tracking: "QA-123" });
  await change("Deliver");
  cookie = customer;
  assert.equal((await api("status", order)).state, "cod");
  await api("reviews", post);
  assert.equal((await api("reviews", { item: 1 }))[0].mine, 1);
  await api("reviews", { item: 1, remove: true });
  cookie = staff;
  await change("Collect COD", { reference: "123" });
  await change("Settle COD", { reference: "456" });
  await change("Settle COD", { reference: "456" }, 400);
  cookie = customer;
  assert.equal((await api("status", order)).state, "paid");
  assert.equal(requests, 0);
  cookie = staff;
  await change("Return", { reason: "QA" });
  await change("Receive return");
  await change("Receive return", {}, 400);
  cookie = customer;
  await api("logout", {});
  await api("status", order, 400);
  await api("google", { credential });
  assert.equal((await api("session", {})).user.phone, null);
  assert.equal((await api("profile", { email: user.email })).cart[1], 1);
  assert.equal((await api("status", order)).state, "paid");
  await api("logout", {});
  assert.equal((await fetchLocal(origin + "/admin/login")).status, 404);
  assert.equal((await fetchLocal(origin + portal + "/data")).status, 401);
  assert.equal(
    (
      await fetchLocal(
        origin +
          "/workspace-" +
          crypto.randomBytes(24).toString("hex") +
          "/login",
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await fetchLocal(origin + portal + "/change", {
        method: "POST",
        headers: {
          origin: "https://untrusted.invalid",
          "content-type": "application/json",
          cookie: staff,
        },
        body: "{}",
      })
    ).ok,
    false,
  );
  const loginPage = await fetchLocal(origin + portal + "/login");
  assert.equal(loginPage.status, 200);
  assert.match(loginPage.headers.get("x-robots-tag"), /noindex/);
  assert.equal(loginPage.headers.get("referrer-policy"), "strict-origin");
  assert.match(
    loginPage.headers.get("content-security-policy"),
    /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/,
  );
  assert.equal(
    (await fetchLocal(origin + portal + "/data")).headers.get("referrer-policy"),
    "no-referrer",
  );
  assert((await loginPage.text()).includes(portal + "/login.js"));
  const credentials = {
    name: "owner",
    password,
  };
  for (let i = 0; i < 3; i++)
    await api("admin/sign-in", { ...credentials, password: "wrong" }, 400);
  await api("admin/sign-in", credentials, 400);
  cookie = staff;
  const history = await (
    await fetchLocal(origin + portal + "/feed", { headers: { cookie } })
  ).json();
  assert(
    history.some(
      (event) =>
        event.action === "Staff login locked for 24 hours" &&
        event.device &&
        event.detail.includes("location"),
    ),
  );
  cookie = "";
  const mail = { email: "email@example.org", channel: "email" };
  assert.equal((await api("send", mail)).code, undefined);
  await api("verify", { ...mail, code: "000000" }, 400);
  await api("verify", { ...mail, code: codes.get(mail.email) });
  await api("google", { credential }, 400);
  assert.equal((await api("session", {})).user.email, mail.email);
  await api("profile", { email: user.email }, 400);
  await api("status", order, 400);
  await api("receipt", { id: order.id }, 400);
  const mobile = { phone: user.phone, channel: "sms" };
  await api("send", mobile);
  await api("send", mobile, 400);
  await api("verify", { ...mobile, code: "000000" }, 400);
  const otp = codes.get("91" + user.phone);
  await api("verify", { ...mobile, code: otp });
  assert.equal((await api("session", {})).user.phone, user.phone);
  await api("logout", {});
  await api("verify", { ...mobile, code: otp }, 400);
  const time = Date.now;
  try {
    Date.now = () => time() + 32000;
    await api("send", mobile);
    const proof = { ...mobile, code: codes.get("91" + user.phone) };
    await api("verify", proof);
    assert.equal((await api("session", {})).user.email, mail.email);
    await api("logout", {});
    await api("verify", proof, 400);
  } finally {
    Date.now = time;
  }
});

test("private staff sessions are revoked on owner key rotation",async(t)=>{
 const salt=crypto.randomBytes(24).toString("hex"),password=crypto.randomUUID();
 const keys=["ADMIN_USER","ADMIN_EMAIL","GOOGLE_CLIENT_ID","ADMIN_PASSWORD_HASH","OWNER_ACCESS_KEY_HASH","STAFF_PORTAL_SLUG"];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));process.env.STAFF_PORTAL_SLUG=crypto.randomBytes(24).toString("hex");
 t.after(()=>{for(const k of keys)if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];});
 const g=require("./tests/google-double.cjs")("rotation"),realFetch=global.fetch;
 global.fetch=async()=>Response.json({keys:[g.jwk]});t.after(()=>{global.fetch=realFetch});
 Object.assign(process.env,{ADMIN_USER:"rotation-test",ADMIN_EMAIL:"rotation@example.org",GOOGLE_CLIENT_ID:"rotation",ADMIN_PASSWORD_HASH:salt+":"+crypto.scryptSync(password,salt,64).toString("hex"),OWNER_ACCESS_KEY_HASH:crypto.randomBytes(32).toString("hex")});
 const kv=new Map();
 const loadAccess=()=>require("./access.cjs")({get:k=>kv.get(k),set:(k,v)=>kv.set(k,v),sql:()=>({run(){}}),check:assert.ok,token:()=>crypto.randomBytes(24).toString("hex"),live:true});
 const first=loadAccess(),req={headers:{}};
 const res={setHeader(k,v){assert.match(v,/; Secure/);req.headers.cookie=v.split(";")[0]}};
 await first.login(req,res,{name:"rotation-test",password},"test","test");
 assert.equal(first.current(req),null);
 await first.google(req,res,{credential:g.sign("rotation@example.org")},"test","test");
 assert.equal(first.current(req),"rotation-test");
 process.env.OWNER_ACCESS_KEY_HASH=crypto.randomBytes(32).toString("hex");
 assert.equal(loadAccess().current(req),null);
});
