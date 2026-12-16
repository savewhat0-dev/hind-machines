const production = !!process.env.RENDER || process.env.MODE === "production";
const slug = process.env.STAFF_PORTAL_SLUG || "";
const valid = /^[a-f0-9]{48}$/.test(slug);
const portal = valid
  ? "/workspace-" + slug
  : production || slug
    ? null
    : "/admin";
module.exports = { portal };
