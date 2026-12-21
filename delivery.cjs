const directory = require("./northeast.json");
const states = [...new Set(Object.values(directory).flat())].sort();
const validPin = pin => typeof pin === "string" && /^[1-9]\d{5}$/.test(pin);

module.exports = function deliverySettings({ get, set, check, live, loginReady }) {
  const env = process.env;
  const local = !live && env.SERVICE_PINS;
  const defaults = local ? local.split(",").map(x => x.trim()).filter(validPin) : Object.keys(directory);
  const setting = (env.COD_ENABLED || "").trim().toLowerCase();
  const locked = setting !== "" && setting !== "true";
  let settings = get("delivery:settings") || {
    version: 0,
    areas: Object.fromEntries(defaults.map(pin => [pin, [...new Set(directory[pin] || [])]]))
  };

  function status() {
    const enabled = !locked && (settings.enabled ?? (setting === "true"));
    const issues = [];
    if (locked) issues.push("Set COD_ENABLED=true in Render and redeploy.");
    if (live && !env.DATA_DIR) issues.push("Mount a persistent disk and set DATA_DIR to its mount path in Render.");
    if (!loginReady) issues.push("Configure email OTP, Google sign-in or mobile OTP.");
    if (!Object.keys(settings.areas).length) issues.push("Add a serviceable PIN code.");
    return { enabled, issues, ordering: enabled && !issues.length };
  }

  function lookup(pin) {
    const covered = validPin(pin) && Object.hasOwn(settings.areas, pin);
    return { served: covered, states: covered ? settings.areas[pin] : [] };
  }

  function change(request, commit) {
    check(request.version === settings.version, "Settings changed. Refresh before editing.");
    const next = { ...settings, version: settings.version + 1, areas: { ...settings.areas } };
    const { action, pin, original } = request;
    if (action === "toggle") {
      check(typeof request.enabled === "boolean" && (!request.enabled || !status().issues.length),
        "Resolve checkout settings before enabling COD.");
      next.enabled = request.enabled;
    } else {
      check(["save", "remove"].includes(action), "Unknown delivery action.");
      if (original || action === "remove") {
        check(lookup(original).served, "Select a configured PIN.");
        delete next.areas[original];
      }
      if (action === "save") {
        check(validPin(pin), "Use a six-digit Indian PIN.");
        check(!Object.hasOwn(next.areas, pin), "PIN already exists. Edit its row instead.");
        check(Array.isArray(request.states) && request.states.length && request.states.every(s => states.includes(s)),
          "Choose a Northeast state.");
        next.areas[pin] = [...new Set(request.states)].sort();
      }
    }
    commit(() => set("delivery:settings", next));
    settings = next;
  }

  return {
    status, lookup, change,
    details: () => ({ ...settings, ...status(), states }),
    validate(pin, state) {
      const area = lookup(pin);
      check(area.served, "PIN not served");
      check(!area.states.length || area.states.includes(state.trim().toUpperCase()), "State and PIN do not match.");
    }
  };
};
