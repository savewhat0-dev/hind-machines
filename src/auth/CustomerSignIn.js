function installCustomerSignIn() {
  const box = find("#member"),
    trigger = find(".client-actions a"),
    form = find("#member-form"),
    { mobile, mail, otp, full } = form.elements,
    info = find("#member-info"),
    error = find("#member-error"),
    go = find("#member-go"),
    links = find("#member-links");
  let mode, timer, googleReady, initialized;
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
    if (!config.client) {
      if(mode==="login"){
        const notice=document.createElement("span");
        notice.className="google-unavailable";
        notice.textContent="Google sign-in unavailable";
        links.append(notice);
      }
      return;
    }
    const holder = document.createElement("div");
    holder.className = "google-option";
    if (mode === "login" && (config.sms || config.emailOTP)) {
      const divider = document.createElement("span");
      divider.className="orRule"; divider.textContent = "or";
      links.append(divider);
    }
    holder.setAttribute('role','group'); holder.setAttribute('aria-label','Continue with Google'); holder.textContent='Loading Google sign-in…'; links.append(holder);
    try {
      await (googleReady ??= loadScript(
        "https://accounts.google.com/gsi/client",
      ));
      if (!holder.isConnected) return;
      holder.replaceChildren(); if (!initialized) google.accounts.id.initialize({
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
      initialized=true; google.accounts.id.renderButton(holder, {
        type:"standard",theme:"outline",size:"large",shape:"pill",
        text: "continue_with",
        width: Math.min(340, Math.max(200,Math.floor(links.clientWidth)-4)),
      });
    } catch {
      googleReady=null;
      if(!holder.isConnected)return;
      holder.remove();
      error.textContent="Google sign-in couldn't load.";
      action("Retry Google sign-in",()=>show(mode,channel));
    }
  }
  let channel;
  function show(m, chosen) {
    if (m === "login")
      channel = chosen || (config.sms || !config.emailOTP ? "sms" : "email");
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
                ? [mobile]
                : []
            : m === "otp"
              ? [otp]
              : []
      ).includes(f);
    find("#member-title").textContent =
      m === "otp" ? "Enter OTP" : m === "profile" ? "Your account" : "Sign in";
    info.textContent =
      m === "profile"
        ? (account.email || "Mobile account") +
          " · " +
          (account.google ? "Google linked" : "Signed in") +
          (account.phone
            ? " · Mobile ending in " + account.phone.slice(-4)
            : "")
        : m === "login"
          ? channel === "email"
            ? "Get a code by email."
            : config.sms
              ? account
                ? "Link your mobile number to this account."
                : "Get a six-digit code by SMS."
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
      if (!account) {
        if (config.sms && config.emailOTP)
          action(channel === "email" ? "Use mobile OTP" : "Use email OTP", () =>
            show("login", channel === "email" ? "sms" : "email"),
          );
        googleButton();
      } else
        action("Sign out", async () => {
          await api("logout");
          await finish();
        });
    }
    if (m === "profile") {
      action("Edit name", () => show("edit"));
      if (!account.phone && config.sms)
        action("Verify mobile", () => show("login", "sms"));
      if (!account.google && account.email) googleButton();
      action("Sign out", async () => {
        await api("logout");
        await finish();
      });
    }
    if (m === "login") {
      go.hidden = !config.sms && !config.emailOTP;
    }
    if (m === "login" && account)
      find("#member-title").textContent = "Verify mobile";
    if(m==="login" && !account && !config.sms){
      mobile.parentElement.hidden=false;mobile.disabled=true;mobile.placeholder="SMS temporarily unavailable";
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
          : account
            ? "Check your mobile for the code."
            : "Check your SMS for the six-digit code.";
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
  if (location.pathname === "/login") {
    history.replaceState(
      history.state,
      "",
      "/" + location.search + location.hash,
    );
    trigger.click();
  }
  if (page === "hub") {
    const b = document.createElement("button");
    b.className = "primary";
    b.textContent = "Manage account";
    b.onclick = () => trigger.click();
    find(".hub-page .service-heading").append(b);
  }
}
