const crypto = require("node:crypto");
// Verifies a Sign in with Google ID token on the server and returns its claims.
// Used by customer sign-in (server.cjs) and the staff Google step (access.cjs).
module.exports = async function verifyGoogle(jwt, clientId, check) {
  const fail = "Invalid Google identity";
  check(
    clientId &&
      typeof jwt === "string" &&
      jwt.length <= 8192 &&
      /^[\w-]+\.[\w-]+\.[\w-]+$/.test(jwt),
    fail,
  );
  const [h, p, s] = jwt.split("."),
    decode = (x) => JSON.parse(Buffer.from(x, "base64url")),
    header = decode(h),
    claims = decode(p);
  check(
    header?.alg === "RS256" &&
      typeof header.kid === "string" &&
      typeof claims?.sub === "string" &&
      claims.sub.length > 0 &&
      claims.sub.length <= 255 &&
      typeof claims.email === "string" &&
      claims.email.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email) &&
      Number.isSafeInteger(claims.exp),
    fail,
  );
  // shortcut: Google's keys are fetched on every sign-in; cache them by Cache-Control if sign-ins get frequent.
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
    signal: AbortSignal.timeout(12000),
  });
  check(r.ok, "Google sign-in is unavailable. Retry.");
  const key = (await r.json()).keys?.find((k) => k.kid === header.kid);
  check(
    key &&
      crypto.verify(
        "RSA-SHA256",
        Buffer.from(h + "." + p),
        crypto.createPublicKey({ key, format: "jwk" }),
        Buffer.from(s, "base64url"),
      ) &&
      claims.exp > Date.now() / 1000 &&
      claims.aud === clientId &&
      ["accounts.google.com", "https://accounts.google.com"].includes(
        claims.iss,
      ) &&
      claims.email_verified === true,
    fail,
  );
  return claims;
};
