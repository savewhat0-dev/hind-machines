const form = document.querySelector("form"),
  button = form.querySelector("button"),
  error = form.querySelector("p");
const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
if (invite) {
  history.replaceState(null, "", "/admin/login");
  document.querySelector("h1").textContent = "Set up your account";
  const hint = document.createElement("p");
  hint.textContent =
    "Use the invited staff ID and a password of at least 16 characters.";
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
      }),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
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
    button.disabled = false;
  }
};
