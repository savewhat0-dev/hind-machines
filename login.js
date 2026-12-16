const form = document.querySelector("form"),
  button = form.querySelector("button"),
  error = form.querySelector("p");
const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
if (invite) {
  form.elements.accessKey.disabled = true;
  form.elements.accessKey.closest("label").hidden = true;
  history.replaceState(null, "", "/admin/login");
  document.querySelector("h1").textContent = "Set up your account";
  const hint = document.createElement("p");
  hint.textContent =
    "Use the invited staff ID and a password of at least 16 characters.";
  form.prepend(hint);
  form.elements.password.autocomplete = "new-password";
  button.textContent = "Activate account";
}
let emailStep = false;
form.onsubmit = async (e) => {
  e.preventDefault();
  button.disabled = true;
  error.textContent = "";
  try {
    const r = await fetch(
      invite
        ? "/admin/accept"
        : emailStep
          ? "/admin/verify-email"
          : "/admin/sign-in",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(new FormData(form)),
          invite,
        }),
      },
    );
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    if (result.emailRequired) {
      emailStep = true;
      const label = document.createElement("label");
      label.textContent = "Work email verification code";
      const input = document.createElement("input");
      input.name = "code";
      input.inputMode = "numeric";
      input.autocomplete = "one-time-code";
      input.pattern = "[0-9]{6}";
      input.maxLength = 6;
      input.required = true;
      label.append(input);
      for (const field of [
        form.elements.name,
        form.elements.password,
        form.elements.accessKey,
      ]) {
        field.value = "";
        field.disabled = true;
        field.closest("label").hidden = true;
      }
      form.insertBefore(label, error);
      document.querySelector("h1").textContent = "Check your work email";
      button.textContent = "Verify and sign in";
      const restart = document.createElement("a");
      restart.href = "/admin/login";
      restart.textContent = "Start again";
      form.append(restart);
      button.disabled = false;
      input.focus();
      return;
    }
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
