import { openDatabase, appendEvent } from "../src/index.ts";
import { migrations } from "./fixture.ts";

const path = process.argv[2];
if (!path || !process.send) throw new Error("Run via the persistence test");

process.once("message", () => {
  const db = openDatabase(path);
  db.migrate(migrations);
  process.once("message", () => {
    const worker = String(process.pid);
    const won = db.write((tx) => {
      const claim = tx.run(
        "UPDATE jobs SET worker = ? WHERE id = 'render' AND worker IS NULL",
        worker,
      );
      if (!claim.changes) return false;
      appendEvent(tx, "p", worker);
      return true;
    });
    db.close();
    process.send?.(won);
    process.disconnect();
  });
  process.send?.("migrated");
});
process.send("ready");
