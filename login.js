const form = document.querySelector("form"),
  button = form.querySelector("button"),
  error = form.querySelector("p");
const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
let mfa;
if (invite) {
  history.replaceState(null, "", "/admin/login");
  document.querySelector("h1").textContent = "Set up your account";
  mfa = Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    (v) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[v % 32],
  ).join("");
  const hint = document.createElement("p");
  hint.style.overflowWrap = "anywhere";
  hint.textContent =
    "Use the invited ID and a new password of at least 16 characters. Add this private key to your authenticator using time-based codes. " +
    mfa;
  form.prepend(hint);
  form.elements.password.autocomplete = "new-password";
  button.textContent = "Activate account";
}
form.onsubmit = async (e) => {
  e.preventDefault();
  button.disabled = true;
  error.textContent = "";
  try {
    const r = await fetch(invite ? "/admin/accept" : "/admin/sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...Object.fromEntries(new FormData(form)),
        invite,
        mfa,
      }),
    });
    if (!r.ok) throw Error((await r.json()).error);
    if (invite) {
      location.replace("/admin/login");
      return;
    }
    if (
      !(
        await fetch("/admin/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).ok
    )
      throw Error("Allow cookies to sign in.");
    location.replace("/admin");
  } catch (e) {
    error.textContent = e.message;
    form.elements.code.value = "";
    button.disabled = false;
  }
};
