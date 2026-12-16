const test = require("node:test"),
  assert = require("node:assert/strict");
const { slideIndex, swipeDirection } = require("../src/core");
test("carousel wraps in both directions", () => {
  assert.equal(slideIndex(-1, 3), 2);
  assert.equal(slideIndex(3, 3), 0);
});
test("swipes ignore taps and vertical scroll", () => {
  assert.equal(swipeDirection(42, 0), 0);
  assert.equal(swipeDirection(75, 100), 0);
  assert.equal(swipeDirection(-90, 5), -1);
});
