function watchControls(controls, schedule) {
  controls.addEventListener("focusin", schedule);
  controls.addEventListener("focusout", () => queueMicrotask(schedule));
  controls.addEventListener("pointerenter", schedule);
  controls.addEventListener("pointerleave", schedule);
  document.addEventListener("visibilitychange", schedule);
}
