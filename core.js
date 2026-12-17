function slideIndex(value, count) {
  return ((value % count) + count) % count;
}
function swipeDirection(dx, dy) {
  return Math.abs(dx) > Math.max(45, Math.abs(dy)) ? Math.sign(dx) : 0;
}
if (typeof module !== "undefined")
  module.exports = { slideIndex, swipeDirection };
