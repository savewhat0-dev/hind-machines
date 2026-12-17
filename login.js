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

const post = async (path, data) => {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
};
// Step 2: the server opens the session only for the Google account registered to this ID.
function confirmWithGoogle(clientId) {
  const step = document.querySelector("#google-step"),
    stepError = step.querySelector("p");
  form.hidden = true;
  step.hidden = false;
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.onerror = () =>
    (stepError.textContent = "Google sign-in couldn't load. Refresh to retry.");
  script.onload = () => {
    google.accounts.id.initialize({
      client_id: clientId,
      auto_select: false,
      callback: async ({ credential }) => {
        stepError.textContent = "";
        try {
          await post("/admin/google", { credential });
          if (!(await fetch("/admin/presence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          })).ok)
            throw Error("Allow cookies to sign in.");
          location.replace("/admin");
        } catch (e) {
          // The password step is single use, so start again.
          error.textContent = e.message;
          step.hidden = true;
          form.hidden = false;
          form.reset();
          button.disabled = false;
        }
      },
    });
    google.accounts.id.renderButton(document.querySelector("#google-button"), {
      type: "standard",
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "continue_with",
      width: 300,
    });
  };
  document.head.append(script);
}

form.onsubmit = async (e) => {
  e.preventDefault();
  button.disabled = true;
  error.textContent = "";
  try {
    const result = await post(invite ? "/admin/accept" : "/admin/sign-in", {
      ...Object.fromEntries(new FormData(form)),
      invite,
    });
    if (invite) {
      location.replace("/admin/login");
      return;
    }
    confirmWithGoogle(result.google);
  } catch (e) {
    error.textContent = e.message;
    button.disabled = false;
  }
};
