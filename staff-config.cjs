const slug = process.env.STAFF_PORTAL_SLUG || "";
const portal = /^[a-f0-9]{48}$/.test(slug) ? "/workspace-" + slug : null;
module.exports = { portal };
