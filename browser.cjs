const fs = require("fs"),
  dir = fs.mkdtempSync(require("path").join(require("os").tmpdir(), "hind-"));
const server = require("child_process").fork(__dirname + "/server.cjs", [], {
  env: {
    PATH: process.env.PATH,
    PORT: 3218,
    DATA_DIR: dir,
    ADMIN_USER: "staff",
    ADMIN_PASSWORD: "check",
    VIEWER_USER: "view",
    VIEWER_PASSWORD: "test",
  },
});
setTimeout(() => {
  const test = require("child_process").fork(
    __dirname +
      "/" +
      (process.argv[2] === "admin" ? "visual-hind" : "check-connected") +
      ".cjs",
  );
  test.on("exit", (code) => {
    server.kill();
    process.exitCode = code;
  });
}, 900);
