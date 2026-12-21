const { backup, DatabaseSync } = require("node:sqlite"),
  path = require("node:path"),
  fs = require("node:fs");
async function snapshot(db, dest) {
  fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
  const filename = path.join(
    dest,
    "hind-" + new Date().toISOString().replaceAll(":", "-") + ".sqlite",
  );
  await backup(db, filename + ".part");
  const check = new DatabaseSync(filename + ".part", { readOnly: true });
  try {
    if (check.prepare("pragma integrity_check").get().integrity_check !== "ok")
      throw Error("Backup failed integrity check");
  } finally {
    check.close();
  }
  fs.chmodSync(filename + ".part", 0o600);
  fs.renameSync(filename + ".part", filename);
  return filename;
}
module.exports = snapshot;
if (require.main === module) {
  const source = path.resolve(process.env.DATA_DIR || __dirname, "store.db");
  const db = new DatabaseSync(source, { readOnly: true });
  snapshot(
    db,
    process.env.BACKUP_DIR || path.join(path.dirname(source), "backups"),
  )
    .then((f) => console.log("Verified snapshot", f))
    .catch(() => {
      console.error("Backup failed");
      process.exitCode = 1;
    })
    .finally(() => db.close());
}
