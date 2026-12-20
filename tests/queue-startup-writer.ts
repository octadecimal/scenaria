import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

// Keep the write lock in another process so the worker's synchronous
// SQLite busy timeout cannot delay its release.
const writer = new DatabaseSync(process.argv[2]!);
try {
  writer.exec('BEGIN IMMEDIATE');
  process.send?.('locked');
  await delay(4000);
  writer.exec('COMMIT');
} finally {
  writer.close();
}
