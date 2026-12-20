import { artworkMigrations } from '../artwork/index.ts';
import { conceptMigrations } from '../concepts/index.ts';
import { jobMigrations } from '../jobs/index.ts';
import { projectMigrations } from '../projects/index.ts';
import { queueMigrations } from '../queue/index.ts';
import { revisionMigrations } from '../revisions/schema.ts';

export const appMigrations = [
  ...projectMigrations, ...artworkMigrations, ...queueMigrations, ...revisionMigrations, ...jobMigrations,
  ...conceptMigrations,
  {
    id: 1900,
    sql: `
      CREATE TABLE refinements (
        job TEXT PRIMARY KEY REFERENCES worker_jobs(id),
        project TEXT NOT NULL REFERENCES projects(id),
        request TEXT NOT NULL, spec TEXT NOT NULL, candidate TEXT, original TEXT,
        UNIQUE (project, candidate), UNIQUE (project, original),
        FOREIGN KEY (project, original) REFERENCES artwork_files(project, id),
        FOREIGN KEY (project, candidate) REFERENCES artwork_variants(project, id)
      ) STRICT;
    `,
  },
] as const;
