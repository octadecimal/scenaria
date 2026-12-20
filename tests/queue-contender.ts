import { runTurn } from '../apps/worker/runner.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { appMigrations } from '../libs/migrations/index.ts';
import { approval } from '../libs/testing/index.ts';
import { fakeOperations } from '../libs/testing/operations.ts';

const db = openDatabase(process.argv[2]!);
db.migrate(appMigrations);
process.once('message', async () => {
  try {
    await runTurn(db, fakeOperations, {
      input: () => ({
        workflow: { id: 'garden', version: 'v1' },
        operation: { kind: 'concept', dimensions: approval.source, references: [], prompt: 'garden' },
      }),
      async prepare() { return { kind: 'advance', progress: 1, checkpoint: 'done' }; },
      canPublish: () => true,
      publish(tx, job) { tx.run('INSERT INTO published VALUES (?)', job.requestId); },
    });
  } finally {
    db.close();
    process.disconnect();
  }
});
process.send?.('ready');
