import { artworkMigrations } from '../artwork/index.ts';
import { conceptMigrations } from '../concepts/index.ts';
import { jobMigrations } from '../jobs/index.ts';
import { projectMigrations } from '../projects/index.ts';
import { queueMigrations } from '../queue/index.ts';
import { revisionMigrations } from '../revisions/schema.ts';

export const appMigrations = [
  ...projectMigrations, ...artworkMigrations, ...queueMigrations, ...revisionMigrations, ...jobMigrations,
  ...conceptMigrations,
] as const;
