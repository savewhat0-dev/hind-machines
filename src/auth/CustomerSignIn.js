function installCustomerSignIn() {
  const box = find("#member"),
    trigger = find(".client-actions a"),
    form = find("#member-form"),
    { mobile, mail, otp, full } = form.elements,
    info = find("#member-info"),
    error = find("#member-error"),
    go = find("#member-go"),
    links = find("#member-links");
  let mode, timer, googleReady;
  function action(label, fn) {
    let b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    links.append(b);
    return b;
  }
  function sync() {
    trigger.lastElementChild.textContent = account ? "Profile" : "Account";
    document
      .querySelectorAll('a[href="?page=hub"],a[href^="/my-hub/"]')
      .forEach((a) => (a.href = config.hub || "/?page=hub"));
    document.dispatchEvent(new Event("buyer-change"));
  }
  async function finish() {
    config = await api("session");
    account = config.user;
    await syncCustomer(account, true).catch(() =>
      announce("Account sync unavailable"),
    );
    box.close();
    sync();
    announce(account ? "Signed in" : "Signed out");
  }
  async function googleButton() {
    if (!config.client) return;
    const holder = document.createElement("div");
    holder.className = "google-option";
    if (mode === "login" && (config.sms || config.emailOTP)) {
      const divider = document.createElement("span");
      divider.textContent = "or";
      links.append(divider);
    }
    links.append(holder);
    try {
      await (googleReady ??= loadScript(
        "https://accounts.google.com/gsi/client",
      ));
      if (!holder.isConnected) return;
      google.accounts.id.initialize({
        client_id: config.client,
        auto_select: false,
        callback: async ({ credential }) => {
          try {
            await api("google", { credential });
            await finish();
          } catch (e) {
            error.textContent = e.message;
          }
        },
      });
      google.accounts.id.renderButton(holder, {
        text: "continue_with",
        width: 245,
      });
    } catch (e) {
      error.textContent = e.message;
    }
  }
  let channel;
  function show(m, chosen) {
    if (m === "login")
      channel = chosen || (config.emailOTP && !account ? "email" : "sms");
    go.hidden = false;
    go.disabled = false;
    mode = m;
    otp.parentElement.firstChild.textContent =
      channel === "email" ? "Email verification code" : "SMS verification code";
    clearInterval(timer);
    links.replaceChildren();
    error.textContent = "";
    for (const f of [full, mobile, mail, otp])
      f.disabled = f.parentElement.hidden = !(
        m === "edit"
          ? [full]
          : m === "login"
            ? channel === "email"
              ? [mail]
              : config.sms
                ? [mobile, mail]
                : []
            : m === "otp"
              ? [otp]
              : []
      ).includes(f);
    find("#member-title").textContent =
      m === "otp" ? "Enter OTP" : m === "profile" ? "Your account" : "Sign in";
    info.textContent =
      m === "profile"
        ? account.email +
          " · " +
          (account.google ? "Google linked" : "Signed in")
        : m === "login"
          ? channel === "email"
            ? "Get a code by email."
            : config.sms
              ? "Enter your mobile number and email."
              : config.client
                ? "Use your Google account."
                : "Sign-in is currently unavailable."
          : "";
    go.textContent =
      m === "otp" ? "Verify OTP" : m === "login" ? "Send OTP" : "Open My Hub";
    if (m === "edit") {
      full.value = account.name || "";
      find("#member-title").textContent = "Edit profile";
      go.textContent = "Save name";
      action("Back", () => show("profile"));
    }
    if (m === "login") {
      mail.value = account?.email || mail.value;
      mail.readOnly = !!account;
      if (!account) googleButton();
      else
        action("Sign out", async () => {
          await api("logout");
          await finish();
        });
    }
    if (m === "profile") {
      action("Edit name", () => show("edit"));
      if (!account.phone && config.sms)
        action("Verify mobile", () => show("login", "sms"));
      if (!account.google) googleButton();
      action("Sign out", async () => {
        await api("logout");
        await finish();
      });
    }
    if (m === "login") {
      go.hidden = !config.sms && !config.emailOTP;
      if (config.sms && config.emailOTP && !account)
        action(channel === "email" ? "Use mobile OTP" : "Use email OTP", () =>
          show("login", channel === "email" ? "sms" : "email"),
        );
    }
    if (!box.open) box.showModal();
  }
  async function send() {
    go.disabled = true;
    error.textContent = "";
    try {
      await api("send", details());
      show("otp");
      otp.value = "";
      otp.focus();
      info.textContent =
        channel === "email"
          ? "Check your email for a code."
          : "Check your SMS ending in " + details().phone.slice(-4);
      action("Edit contact", () => show("login", channel));
      const resend = action("Resend OTP", () => {
        resend.disabled = true;
        send().then(() => (resend.disabled = false));
      });
      let n = 30;
      function tick() {
        resend.textContent = n ? "Resend OTP (" + n + "s)" : "Resend OTP";
        resend.disabled = !!n;
        if (!n) clearInterval(timer);
        n--;
      }
      timer = setInterval(tick, 1000);
      tick();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      go.disabled = false;
    }
  }
  function details() {
    return {
      phone: mobile.value.replace(/[ ()-]/g, "").replace(/^\+91/, ""),
      email: mail.value.trim().toLowerCase(),
      code: otp.value,
      channel,
    };
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (mode === "edit") {
      try {
        await api("account", { name: full.value.trim() });
        account.name = full.value.trim();
        show("profile");
        sync();
      } catch (e) {
        error.textContent = e.message;
      }
      return;
    }
    if (mode === "profile") {
      location.href = config.hub || "/?page=hub";
      return;
    }
    if (mode === "login") return send();
    go.disabled = true;
    try {
      await api("verify", details());
      await finish();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      go.disabled = false;
    }
  };
  box.querySelector(".dismiss").onclick = () => box.close();
  box.onclose = () => clearInterval(timer);
  trigger.onclick = async (e) => {
    e.preventDefault();
    try {
      await authReady;
      config = await api("session");
      account = config.user;
      show(account ? "profile" : "login");
    } catch {
      announce("Could not load your account. Please try again.");
    }
  };
  find("#member small").textContent = "";
  authReady.then(sync);
  if (page === "hub") {
    const b = document.createElement("button");
    b.className = "primary";
    b.textContent = "Manage account";
    b.onclick = () => trigger.click();
    find(".hub-page .service-heading").append(b);
  }
}
