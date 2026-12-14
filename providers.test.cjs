const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  fs = require("node:fs");
test("provider contracts with local doubles, no external calls", async (t) => {
  const port = 42000 + Math.floor(Math.random() * 5000),
    origin = "http://localhost:" + port;
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  Object.assign(process.env, {
    PORT: port,
    PUBLIC_ORIGIN: origin,
    RENDER: "",
    MODE: "test",
    GOOGLE_CLIENT_ID: "local",
    TWILIO_ACCOUNT_SID: "a",
    TWILIO_AUTH_TOKEN: "b",
    TWILIO_VERIFY_SID: "c",
    RAZORPAY_KEY_ID: "rzp_test_mock",
    RAZORPAY_KEY_SECRET: "fake",
    RAZORPAY_WEBHOOK_SECRET: "webhook",
    DATA_DIR: fs.mkdtempSync(
      require("node:path").join(require("node:os").tmpdir(), "hm-provider-"),
    ),
  });
  const fetchLocal = global.fetch;
  let state = "failed",
    requests = 0;
  global.fetch = async (url, opt) => {
    if (url.includes("googleapis"))
      return Response.json({
        keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test" }],
      });
    if (url.includes("twilio"))
      return Response.json({
        status: opt.body.get("Code") === "123456" ? "approved" : "pending",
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
    const response = await fetchLocal(origin + "/" + path, {
      method: "POST",
      headers,
      body,
    });
    cookie = response.headers.get("set-cookie")?.split(";")[0] || cookie;
    const r = await response.json();
    assert.equal(response.status, expected, JSON.stringify(r));
    return r;
  }
  const user = { phone: "9876543210", email: "tester@example.org" };
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const payload =
    encode({ kid: "test", alg: "RS256" }) +
    "." +
    encode({
      iss: "accounts.google.com",
      aud: "local",
      sub: "sample",
      email: user.email,
      email_verified: true,
      exp: Date.now() / 1000 + 60,
    });
  const credential =
    payload +
    "." +
    crypto
      .sign("RSA-SHA256", Buffer.from(payload), privateKey)
      .toString("base64url");
  await api("google", { credential });
  assert.equal((await api("session", {})).user.phone, null);
  await api("send", user);
  await api("send", user, 400);
  await api("verify", { ...user, code: "123456" });
  assert.equal((await api("session", {})).user.phone, user.phone);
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
    },
    lines: [{ id: 1, q: 1 }],
    amount: 8499,
    prices: [8499],
    method: "upi",
  };
  assert.equal((await api("pay", order)).state, "ready");
  assert.equal((await api("pay", order)).state, "failed");
  state = "authorized";
  assert.equal((await api("status", order)).state, "pending");
  state = "captured";
  for (let i = 0; i < 2; i++)
    await api("webhook", {
      payload: { payment: { entity: { order_id: "order_mock" } } },
    });
  assert.equal((await api("status", order)).state, "paid");
  assert.equal(requests, 1);
  await api("logout", {});
  await api("status", order, 400);
});
