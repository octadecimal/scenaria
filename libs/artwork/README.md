# Immutable artwork

Register `artworkMigrations` (700) with the complete shared migration list
in both processes. Construct `artworkStore(db, directory)` with a private
local directory dedicated to that database. The API must authorize access
to the project before calling the store. Project IDs scope every lookup.

- `store.publish(projectId, record, files, commit?)` takes an `Artwork`
  record and an array of `{ id, bytes }` for new files. Supply the output
  under `record.variant.id`. Its source, mask, effects, derivatives and
  generation references must come from this batch or the same project.
  Only an uncropped, unscaled original can use its own ID as its source.
  The source, generation references and mask are inputs to the variant.
  The variant produces its derivatives, shadow and glow. Keep these
  outputs distinct from the variant ID and all inputs. Variants in the
  same project can share files when no output leads back to an input,
  directly or through earlier variants.
  Supply the actual workflow and settings used, and preserve the original
  prompt separately from any instructions in settings.
- The store decodes single-image PNG, JPEG and WebP inputs up to 32 MiB,
  8192 pixels on either axis and 16,777,216 pixels total. Dimensions use
  stored pixels. Supply a still image with absent or identity EXIF
  orientation so browser display agrees with those pixels. Keep source
  masks at source size or registered to the cropped output. Shadow and
  glow use output size. Original bytes are preserved without re-encoding.
- After verifying staged bytes and renaming the batch, the store inserts
  file and variant metadata and calls the optional synchronous `commit(tx)`
  inside the same SQLite write. Recheck ownership and job state there and
  write related changes using that transaction. Throw to roll back.
- Use `getArtwork(snapshot, projectId, variantId)` for the stored variant
  and provenance, and `await store.read(projectId, fileId)` for bytes,
  SHA-256, format and dimensions. Reads validate the record structure so
  older variants remain accessible. Publishing enforces the current lineage
  rules even for a copy of an older record. A missing or damaged file raises an error.
  Never fall back to a newer variant or store filesystem paths in a scene.

## Recovery

Keep the database and the whole artwork directory together when restoring.
After relocating the directory, pass the new root to the adapter. Each
failed write attempts to quarantine its batch. If that fails, the
`AggregateError` contains the publication error first and the quarantine
error second. **With all writers stopped**
run `await store.quarantineOrphans()` to quarantine interrupted staging and
publication directories. It returns the number moved and never deletes
files. Running this during publication could move a batch before its commit.

Run `node --test tests/artwork.test.ts` for a disposable restore, rollback,
isolation and corruption check.
