# Lyricslop Studio Lyric Song Assets — Implementation Plan

Date: 2026-07-26
Source spec:
`docs/superpowers/specs/2026-07-26-lyricslop-studio-lyric-song-assets-design.md`

## Goal

Replace the separate lyric-review-to-template handoff with a Studio-first
workflow:

1. choose ordinary audio or Lyric Song at import;
2. transcribe and review a persistent full-song master in Studio;
3. define lines and labeled sections;
4. insert the complete song as a compound lyric/audio timeline relationship;
5. edit child lyrics, child audio, or the linked parent safely;
6. lock the complete remaining timeline as the template.

The old `/lyrics-review` route remains intact until the new flow reaches
acceptance parity.

## Delivery strategy

Implement in vertical slices. Each phase must preserve reload and undo behavior
before the next phase begins.

Do not mix the existing uncommitted lyric-review work into these commits.
Stage only files belonging to the phase being completed.

Suggested commit sequence:

1. `feat(lyrics): add Lyric Song domain model`
2. `feat(storage): persist local Lyric Song library`
3. `feat(studio): add lyric-aware audio import`
4. `feat(studio): add Lyric Song review editor`
5. `feat(timeline): insert linked Lyric Song compounds`
6. `feat(timeline): add compound editing and section colors`
7. `feat(template): freeze Lyric Song data in manifests`
8. `test(lyricslop): cover Studio-first template workflow`

## Phase 0 — Protect the current baseline

### Files

- Existing dirty worktree only; do not edit.
- Add focused test fixtures under new Lyric Song test folders later.

### Steps

1. Record the current `git status --short`.
2. Confirm `bun run dev:studio` still opens the existing project.
3. Confirm the current template manifest can still be exported.
4. Preserve `/lyrics-review`, template drafts, and the current Rust lyrics
   functions during the migration.
5. Do not delete or rename persisted fields in any migration.

### Exit criteria

- Current Studio and old review flow remain loadable.
- The new work can be reviewed as narrow commits.

## Phase 1 — Replace legacy caption grouping with the Lyric Song domain

### Rust files

- Modify `rust/crates/lyrics/src/lyrics.rs`
- Add `rust/crates/lyrics/src/model.rs`
- Add `rust/crates/lyrics/src/validation.rs`
- Add `rust/crates/lyrics/src/operations.rs`
- Add tests beside each Rust module
- Modify `rust/wasm/src/wasm.rs` only if exports need reorganization

### Domain types

Add serializable, WASM-compatible types:

- `LyricSongMaster`
- `LyricSongStatus`
- `LyricProviderInfo`
- `LyricWord`
- `LyricLine`
- `LyricSection`
- `LyricSectionKind`
- `LyricSectionColor`
- `LyricMasterVersion`
- `LyricSongInstance`
- `LyricCueOverride`
- `LyricDisplayMode`
- `LyricCompoundRole`

Use integer milliseconds in the domain model. Convert to OpenCut `MediaTime`
only at the timeline projection boundary.

### Domain operations

Implement and test:

- validate strictly ordered, non-overlapping word timings;
- preserve stable IDs when text spelling changes;
- split and join lines without changing word timing;
- create a section from a contiguous line range;
- reject overlapping sections;
- automatically number repeated verses;
- keep repeated hooks unnumbered by default;
- assign deterministic default colors;
- split a cue into two equal-text visual cues;
- split one instance source range into two linked instance ranges;
- apply local cue overrides without mutating the master;
- promote an eligible local correction into a new master version;
- validate linked versus unlinked structural edits.

Remove the legacy eight-word cap from the new model. Keep legacy exports only
while `/lyrics-review` still depends on them; mark them deprecated rather than
deleting them during this phase.

### Verification

```bash
cargo test --manifest-path rust/crates/lyrics/Cargo.toml
bun run build:wasm
```

Add explicit tests for:

- no word limit;
- section numbering and repeated Hook names;
- section non-overlap;
- text correction preserving time;
- inserted/deleted lyric cues not changing audio ranges;
- linked parent split preserving master/version references.

## Phase 2 — Add a persistent project-independent Lyric Song library

### Web files

- Add `apps/web/src/lyricslop/song-library/contracts.ts`
- Add `apps/web/src/lyricslop/song-library/storage.ts`
- Add `apps/web/src/lyricslop/song-library/audio-storage.ts`
- Add `apps/web/src/lyricslop/song-library/fingerprint.ts`
- Add `apps/web/src/lyricslop/song-library/provider-mapping.ts`
- Add tests under `apps/web/src/lyricslop/song-library/`
- Modify `apps/web/src/services/storage/types.ts`
- Modify `apps/web/src/services/storage/service.ts`

### Persistence shape

Create a separate global IndexedDB/OPFS namespace:

- metadata/master versions in IndexedDB;
- source audio blobs in OPFS where available;
- a recoverable IndexedDB fallback where necessary;
- decoded waveform cache derived from the source and safe to rebuild.

Do not store the ElevenLabs API key or absolute user paths.

Use a SHA-256 audio fingerprint plus provider/model version for completed
transcription reuse. Fingerprinting is a platform adapter concern; all duplicate
policy decisions stay in Rust or plain domain functions.

### Project snapshot

Modify:

- `apps/web/src/project/types.ts`
- `apps/web/src/services/storage/types.ts`
- `apps/web/src/services/storage/service.ts`

Add an optional Lyricslop project field containing:

- referenced master IDs and versions;
- compound instances;
- local cue/style/timing overrides;
- linked/unlinked state.

The optional shape keeps old OpenCut projects valid.

### Additive migration

Create:

- `apps/web/src/services/storage/migrations/v31-to-v32.ts`
- `apps/web/src/services/storage/migrations/transformers/v31-to-v32.ts`
- `apps/web/src/services/storage/migrations/__tests__/v31-to-v32.test.ts`
- update migration indices and version constants

The migration may add an empty optional Lyricslop project state but must not
delete, rename, or replace old fields.

### Verification

Test:

- save/reload a master containing audio, words, lines, and sections;
- deduplicate the same audio fingerprint;
- retain separate analysis versions;
- show update availability without changing project snapshots;
- migrate an old project without data loss;
- surface missing source audio as repairable rather than deleting metadata.

## Phase 3 — Add explicit audio import choice and Lyric Songs asset class

### Import files

- Modify `apps/web/src/components/editor/panels/assets/views/assets.tsx`
- Modify `apps/web/src/media/use-file-upload.ts` only if needed to preserve the
  pending drop before user choice
- Add `apps/web/src/lyricslop/import/audio-import-choice-dialog.tsx`
- Add `apps/web/src/lyricslop/import/import-controller.ts`
- Add tests for file classification and choices

### Behavior

For every supported audio file, show:

- Import as audio
- Import with lyric captions
- Cancel

Ordinary audio must call the existing `processMediaAssets()` path unchanged.
Lyric import must first create the underlying media asset, then create the Lyric
Song draft and transcription job.

Non-audio files bypass the dialog.

For multi-file drops:

- import non-audio files normally;
- group audio files into one deliberate choice UI;
- never issue multiple hidden transcription requests.

### Asset panel files

- Modify
  `apps/web/src/components/editor/panels/assets/assets-panel-store.tsx`
- Modify `apps/web/src/components/editor/panels/assets/index.tsx`
- Add `apps/web/src/lyricslop/song-library/components/assets-view.tsx`
- Add `apps/web/src/lyricslop/song-library/components/song-card.tsx`

Add the `Lyric Songs` tab and render processing, review, ready, failure, and
update-available states.

Double-click or the add action inserts only a ready master. V1 always inserts
the full song.

### Verification

- ordinary MP3 import causes zero `/api/lyrics/transcribe` calls;
- Lyric Song import causes exactly one call;
- cancel creates no media or draft;
- duplicate import offers reuse/reanalyse/ordinary-audio;
- refresh preserves visible job state.

## Phase 4 — Move review and structure editing into Studio

### Provider files

- Keep `apps/web/src/lib/elevenlabs.ts`
- Keep `apps/web/src/app/api/lyrics/transcribe/route.ts`
- Keep `apps/web/src/app/api/lyrics/align/route.ts`
- Refactor provider response parsing into
  `apps/web/src/lyricslop/song-library/provider-mapping.ts`

Provider adapters map ElevenLabs responses into the Rust domain contract.
Provider-specific field names must not leak into timeline or editor state.

### UI files

- Add `apps/web/src/lyricslop/song-editor/song-context-panel.tsx`
- Add `apps/web/src/lyricslop/song-editor/lyrics-structure-editor.tsx`
- Add `apps/web/src/lyricslop/song-editor/section-floating-menu.tsx`
- Add `apps/web/src/lyricslop/song-editor/use-line-selection.ts`
- Add `apps/web/src/lyricslop/song-editor/song-editor-store.ts`
- Integrate with the existing right-side properties/context panel

Do not add TipTap.

### Interaction

- controlled line rows backed by stable IDs;
- Enter splits at the cursor into a new line;
- Backspace at line start joins with the previous line;
- drag selection snaps to complete contiguous lines;
- release opens a cursor-local section menu;
- menu items: Hook, Verse, Intro, Outro, Bridge, Custom;
- Custom opens an inline name input;
- repeated verses receive automatic numbering;
- existing labels and colors remain editable;
- autosave every accepted domain operation.

### Corrections

- one-to-one word spelling changes preserve timings;
- line regrouping preserves timings;
- deleting a word removes the lyric only;
- inserting a word splits an adjacent interval into a suggested timing and adds
  a `needsTimingReview` marker;
- targeted line alignment is optional and explicit;
- reanalysis creates a new version and diff, never an overwrite.

### Verification

Add component and domain integration tests for keyboard editing, contiguous
selection, menu placement, custom naming, autosave, and reload.

## Phase 5 — Add persistent compound relationships and full-song insertion

### Timeline metadata

Modify:

- `apps/web/src/timeline/types.ts`
- `apps/web/src/project/types.ts`

Add optional Lyricslop relationship metadata to native elements:

```text
instanceId
role: audio | lyricCue
cueId?
masterId
masterVersion
```

Keep native element types as `audio` and `text`.

### Projection files

- Add `apps/web/src/lyricslop/timeline/project-master.ts`
- Add `apps/web/src/lyricslop/timeline/project-cues.ts`
- Add `apps/web/src/lyricslop/timeline/insert-instance.ts`
- Add `apps/web/src/lyricslop/timeline/reconcile-instance.ts`
- Add `apps/web/src/lyricslop/timeline/repair.ts`

`insert-instance.ts` must:

1. create an audio track/element spanning the complete source song;
2. create the lyric text track and projected cues;
3. store one compound instance relationship;
4. use one atomic undoable command;
5. select the parent relationship after insertion.

`reconcile-instance.ts` updates native children after master/display changes and
preserves local overrides.

### Display projection

Support:

- word by word;
- artist-defined line by line;
- karaoke line.

Word and line modes materialize ordinary text elements.

For karaoke line, first implement a verified native projection using layered
text elements and an animated clipping/highlight primitive already supported by
the renderer. If renderer parity cannot be proven, block karaoke mode with a
visible compatibility message rather than exporting an incorrect result.

### Verification

- insertion creates one full-song audio child and correct lyric children;
- all child source/timeline times derive from one source offset;
- reload reconciles the same IDs without duplicating children;
- applying a master update preserves project-local overrides;
- missing children surface repair UI.

## Phase 6 — Render the compound timeline UI and section colors

### Timeline files

- Modify `apps/web/src/timeline/components/index.tsx`
- Modify `apps/web/src/timeline/components/timeline-element.tsx`
- Add `apps/web/src/lyricslop/timeline/components/compound-overlay.tsx`
- Add `apps/web/src/lyricslop/timeline/components/compound-header.tsx`
- Add `apps/web/src/lyricslop/timeline/components/section-band.tsx`
- Add `apps/web/src/lyricslop/timeline/components/section-waveform-tint.tsx`
- Add `apps/web/src/lyricslop/timeline/components/selection-store.ts`

Render an outer compound frame across the lyric and audio child tracks.

The expanded layout contains:

- labeled section band;
- lyric-cue lane;
- audio waveform lane.

Section color defaults:

- Hook green
- Verse red
- Intro violet
- Bridge amber
- Outro blue
- Custom deterministic free palette color

Apply color to:

- section label/band;
- lyric cue;
- subtle waveform background.

Keep text labels because color must not be the only structural signal.

### Selection

- cue click selects only the text child;
- waveform click selects only the audio child;
- frame/header click selects the parent;
- Escape moves selection one level up;
- collapsed state affects only UI and is not required in the locked manifest.

### Verification

Test selection scope at multiple zoom levels and after horizontal scrolling.
Verify section colors survive parent splits and reload.

## Phase 7 — Add safe compound editing commands

### Command files

- Add `apps/web/src/commands/lyricslop/insert-lyric-instance.ts`
- Add `apps/web/src/commands/lyricslop/split-lyric-instance.ts`
- Add `apps/web/src/commands/lyricslop/resize-lyric-instance.ts`
- Add `apps/web/src/commands/lyricslop/delete-lyric-cue.ts`
- Add `apps/web/src/commands/lyricslop/split-lyric-cue.ts`
- Add `apps/web/src/commands/lyricslop/unlink-lyric-instance.ts`
- Add `apps/web/src/commands/lyricslop/apply-override-to-master.ts`

Reuse:

- `apps/web/src/commands/timeline/element/split-elements.ts`
- `apps/web/src/timeline/group-move/`
- `apps/web/src/timeline/group-resize/`

Wrap those primitives in atomic Lyricslop commands so relationship metadata and
native children always change together.

### Rules

Lyric child:

- trim changes cue override only;
- split duplicates text and selects the right cue;
- delete never touches audio.

Audio child:

- split/fade/gain/mute allowed while linked;
- move/time-stretch/ripple-delete blocked with an Unlink prompt.

Parent:

- move/trim operates on all members;
- split creates two linked instance records and child sets;
- delete removes the project instance only.

All commands must support undo/redo and project reload.

### Verification

Add tests for:

- exact source-time conservation after parent split;
- cue trim not changing audio;
- cue delete not changing project duration;
- audio move blocked while linked;
- unlink enabling structural audio edits;
- undo/redo restoring relationship IDs and section ranges.

## Phase 8 — Add Lyric instance style and display inspector

### Files

- Add `apps/web/src/lyricslop/inspector/lyric-instance-inspector.tsx`
- Add `apps/web/src/lyricslop/inspector/display-mode-control.tsx`
- Add `apps/web/src/lyricslop/inspector/style-controls.tsx`
- Modify the existing properties-panel registry

### Controls

- word/line/karaoke display mode;
- font family, size, and weight;
- fill and outline;
- alignment;
- X/Y placement;
- minimal verified animation;
- reset selected cue to instance defaults;
- apply eligible correction to master.

Master state must not contain visual style.

### Verification

- parent changes reproject all non-overridden cues;
- cue overrides survive parent changes;
- reset removes only the local override;
- preview and timeline use the same native elements.

## Phase 9 — Extend template manifest validation and lock

### Files

- Modify `apps/web/src/lyricslop/template/contracts.ts`
- Modify `apps/web/src/lyricslop/template/manifest.ts`
- Modify `apps/web/src/lyricslop/template/template-mode-sheet.tsx`
- Add `apps/web/src/lyricslop/template/validate-lyric-instances.ts`
- Add manifest compatibility tests

### Schema

Introduce a backward-readable schema version containing:

- frozen Lyric Song master snapshots used by the scene;
- compound instance records;
- local overrides;
- native child references;
- linked/unlinked state;
- section metadata and colors.

Continue stripping live `AudioBuffer` values.

Do not embed Keychain credentials or absolute local paths.

### Lock behavior

There is no song range chooser.

Lock:

1. uses the complete current scene duration;
2. validates exactly one replaceable footage slot;
3. verifies every Lyricslop compound relationship;
4. verifies renderer compatibility for all native projections;
5. freezes the scene and Lyric Song snapshots;
6. rejects unsupported primitives visibly.

Remove the old template-draft auto-insert behavior only after the Studio-first
flow passes acceptance. Preserve v1 manifest loading.

### Verification

- complete remaining timeline equals exported duration;
- no hidden or selected segment influences export range;
- locked manifest includes no live buffers or secrets;
- unsupported karaoke/effects prevent lock with actionable output;
- footage replacement remains the only batch mutation.

## Phase 10 — End-to-end verification and migration

### Automated checks

```bash
cargo test --manifest-path rust/crates/lyrics/Cargo.toml
bun run build:wasm
bun test
bun run lint:web
bun run build:web
```

If existing unrelated failures occur, record them separately and still run the
focused Lyric Song tests.

### Browser acceptance

Use a clean local project:

1. Drop an MP3 and choose ordinary audio; verify no transcription request.
2. Drop it again and choose Lyric Song.
3. Reload during transcription and verify recovery.
4. Correct Denglish/slang without losing timings.
5. Create lines with Enter.
6. Select lines and label Intro, Hook, Verse, Bridge, Outro, and Custom.
7. Confirm Verse numbering and repeated Hook naming.
8. Insert the ready asset and verify the entire song appears.
9. Verify section band, cue colors, and waveform tints.
10. Trim and split one lyric without changing audio.
11. Split and move the parent while preserving sync.
12. Attempt an audio-only move and verify Unlink is required.
13. Cut/delete everything outside the desired promotional edit.
14. Assign one footage slot.
15. Lock and export.
16. Reload the project and verify identical timeline, duration, relationships,
    colors, and overrides.

Use local artist media only for manual verification. Do not add it to Git.

### Migration completion

After acceptance:

- make Lyric Songs the documented primary workflow;
- hide the `/lyrics-review` entry point;
- retain old persisted drafts and manifest v1 readers;
- schedule deletion of legacy review code as a separate explicit cleanup.

## Risks and mitigations

### Persistent group versus native element drift

Mitigation: all edits pass through atomic Lyricslop commands; reconcile and
repair on load; never silently delete orphaned records.

### Provider response differs from canonical artist words

Mitigation: provider mapping creates only the initial draft. Artist edits and
stable IDs remain canonical. Local line alignment never overwrites unrelated
words.

### Karaoke highlight lacks renderer parity

Mitigation: use only verified native primitives. Block the mode at lock time if
preview and final compiler parity is not guaranteed.

### Large audio persistence exceeds quota

Mitigation: run storage-capacity checks before storing, request persistent
storage, surface repair/relink UI, and never claim the master is durable when
the audio blob was not saved.

### Existing dirty worktree

Mitigation: phase-specific staging, no resets, no broad formatting, no legacy
cleanup in the feature commits.

## Definition of done

- The artist never leaves Studio for the primary lyric workflow.
- A full song is transcribed once and reusable across projects.
- The artist controls lyrics, lines, sections, and colors.
- The whole song is inserted by default.
- The compound timeline makes lyrics, audio, and parent scopes explicit.
- Lyrics can be edited without cutting audio.
- Parent editing preserves synchronization.
- Section structure is visually readable at timeline scale.
- The remaining timeline is the sole render and template truth.
- The locked manifest preserves fixed audio/lyrics and one replaceable footage
  slot.
