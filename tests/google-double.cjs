const crypto = require("node:crypto");
// Test double for Sign in with Google: a local key pair and ID tokens signed with it. No network.
function makeGoogle(clientId = "local") {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const sign = (email, sub = email) => {
    const body =
      encode({ kid: "test", alg: "RS256" }) +
      "." +
      encode({
        iss: "accounts.google.com",
        aud: clientId,
        sub,
        email,
        email_verified: true,
        exp: Math.floor(Date.now() / 1000) + 60,
      });
    return (
      body +
      "." +
      crypto.sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")
    );
  };
  return { jwk, sign };
}
// When preloaded into a test server (node --require), answer Google's key endpoint locally.
if (process.env.TEST_GOOGLE_JWK) {
  const jwk = JSON.parse(process.env.TEST_GOOGLE_JWK),
    real = global.fetch;
  global.fetch = (url, opt) =>
    String(url) === "https://www.googleapis.com/oauth2/v3/certs"
      ? Promise.resolve(Response.json({ keys: [jwk] }))
      : real(url, opt);
}
module.exports = makeGoogle;
