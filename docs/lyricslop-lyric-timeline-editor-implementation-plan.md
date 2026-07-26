# Superseded implementation plan: lyric timeline editor

> Superseded by the artist-authored two-step flow in
> [`lyricslop-lyric-timeline-editor.md`](./lyricslop-lyric-timeline-editor.md).
> This historical plan describes the discarded AI-first whole-song review UI,
> including caption grouping and preview trimming, and must not guide new work.

## Scope and design authority

Implement the approved ElevenLabs-backed lyric review step described in
[`lyricslop-lyric-timeline-editor.md`](./lyricslop-lyric-timeline-editor.md).
Every visual decision must follow the local
[`../design.md`](../design.md) copy of Vercel's design guidance. The review
step is a focused pre-editor screen; it does not replace the existing OpenCut
template editor or change the locked footage-slot manifest contract.

## Existing integration points

- `apps/web/src/app/editor/[project_id]/page.tsx` already owns the artist
  workspace shell and uses the existing vertical split between preview and
  timeline.
- `apps/web/src/timeline/components/`, `apps/web/src/timeline/components/audio-waveform.tsx`
  and `apps/web/src/services/waveform-cache/service.ts` already provide the
  timing ruler, scroll/zoom conventions and waveform infrastructure to reuse.
- `apps/web/src/subtitles/` owns the current local Whisper-style caption flow.
  It remains intact for upstream behaviour and is not repurposed as the
  ElevenLabs provider.
- `apps/web/src/lyricslop/template/` owns the existing manifest boundary. The
  lyric review handoff must use a new, narrowly-scoped adapter there rather
  than edit the manifest semantics directly.
- `rust/` is the home for platform-neutral business logic. The web app owns
  React interaction and the macOS/Next.js transport boundary only.

## Phase 1 — lyric domain core

### Files

- Add `rust/crates/lyrics/` with `Cargo.toml` and `src/lyrics.rs`.
- Add the crate to `rust/wasm/Cargo.toml` and export only serializable,
  UI-agnostic helpers from `rust/wasm/src/wasm.rs`.
- Add `apps/web/src/lyricslop/lyrics/contracts.ts` for generated TypeScript
  bindings or narrow API-facing types.
- Add `apps/web/src/lyricslop/lyrics/transcript-store.ts` as the browser
  adapter around the existing project-local storage pattern.

### Work

1. Define `LyricCue`, `CaptionGroup`, `LyricTranscript`, provenance and review
   status exactly once in the Rust core.
2. Implement invariant functions: sorted cues, positive duration, no overlap,
   bounded trim, immutable approved state, and one-to-eight-word caption
   grouping.
3. Implement `trim_boundary(leftCueId, boundaryMs)` so an internal drag changes
   both neighbouring cues at one boundary and cannot create crossings.
4. Implement `cut_caption_group(playheadMs)` to create a presentation break at
   the nearest valid word boundary; it must never split one spoken word.
5. Keep a deterministic caption-group builder: first use punctuation or a
   pause, otherwise break before word nine.
6. Expose a history-friendly state operation surface so the UI can record
   undo/redo actions without duplicating timing rules.

### Acceptance

- Invalid externally supplied timestamps are rejected at the domain boundary.
- A trim cannot produce reversed or overlapping cues.
- Grouping always preserves cue order and produces one to eight words per
  group.

## Phase 2 — secure ElevenLabs transport

### Files

- Add `apps/web/src/app/api/lyrics/transcribe/route.ts`.
- Add `apps/web/src/app/api/lyrics/align/route.ts`.
- Add `apps/web/src/lyricslop/elevenlabs/keychain.ts`.
- Add `apps/web/src/lyricslop/elevenlabs/provider.ts`.
- Add `apps/web/src/lyricslop/elevenlabs/contracts.ts`.
- Add fixture responses under
  `apps/web/src/lyricslop/elevenlabs/__fixtures__/`.

### Work

1. Implement a Node.js-only local route boundary. It reads the single named
   macOS Keychain item `lyricslop.elevenlabs` for the current local user.
   The route never returns, persists or logs the secret.
2. Send local audio as multipart form data to ElevenLabs Scribe v2 with word
   timestamps enabled. Map returned seconds to integer milliseconds, retain
   `logprob` where present and preserve the detected language.
3. Implement Forced Alignment for the artist-corrected complete transcript.
   Map returned word `start`, `end` and `loss` to refreshed cues.
4. Limit both routes to same-origin local Studio requests; set explicit file
   size and supported-media validation before forwarding audio.
5. Normalize provider failures into stable UI-safe errors: credential missing,
   unsupported audio, remote unavailable, malformed response and alignment
   mismatch.
6. Use dependency injection in `provider.ts` so test fixtures exercise the
   complete mapper without a live API call. A real smoke test is opt-in and
   uses the Keychain key only after the implementation is ready.

### Acceptance

- A browser network trace contains no ElevenLabs credential.
- `punani-old.mp3` receives word cues from Scribe in one local Studio request.
- An alignment request accepts artist-corrected full text and returns an
  ordered replacement cue list.

## Phase 3 — transcript lifecycle and project handoff

### Files

- Add `apps/web/src/lyricslop/lyrics/review-service.ts`.
- Add `apps/web/src/lyricslop/lyrics/use-lyric-review.ts`.
- Add `apps/web/src/lyricslop/lyrics/storage.ts`.
- Extend `apps/web/src/lyricslop/template/contracts.ts` only with a reference
  to an approved lyric-review record; do not embed master audio buffers or
  alter `footageSlot`.
- Extend `apps/web/src/lyricslop/template/manifest.ts` to carry that reference
  only when approved.

### Work

1. Persist review state locally per project using a separate `lyricslop:lyrics:`
   namespace, keeping it isolated from template-mode state.
2. Implement states: `idle`, `processing`, `review`, `needs-alignment`,
   `aligning`, `approved` and `failed`.
3. Save local text and timing edits immediately; retain the last valid timing
   state when an ElevenLabs request fails.
4. Require confirmation before re-alignment supersedes manually trimmed cues.
5. On **Approve lyrics**, create a stable transcript version id and hand it to
   the template step. Locked manifests reference that version but preserve the
   existing single-footage-slot rule.

### Acceptance

- Reloading the local project restores active review state and the last valid
  cues.
- Re-alignment never silently erases manual trims.
- An approved transcript can be attached to a template without changing other
  manifest semantics.

## Phase 4 — review workspace shell

### Files

- Add `apps/web/src/app/editor/[project_id]/lyrics/page.tsx`.
- Add `apps/web/src/lyricslop/review/lyric-review-shell.tsx`.
- Add `apps/web/src/lyricslop/review/review-header.tsx`.
- Add `apps/web/src/lyricslop/review/review-empty-state.tsx`.
- Add `apps/web/src/lyricslop/review/review-processing-state.tsx`.
- Add `apps/web/src/lyricslop/review/review-error-state.tsx`.
- Add `apps/web/src/lyricslop/review/lyric-review.css` for page geometry only.

### Work

1. Add a dedicated review route before the full editor rather than modifying
   the upstream OpenCut editor shell first.
2. Provide a minimal song import/start screen, processing view, review view and
   a clear **Open template editor** action after approval.
3. Follow `design.md`: one near-black canvas, Geist hierarchy, blue only for
   selection/playback/focus, visible focus rings, no card stacks, no gradients
   or decorative motion.
4. Make wide desktop the primary composition. On narrow screens, preview,
   compact inspector and timeline stack vertically without hiding controls.
5. Keep the right inspector concise: active word, timestamp, duration and
   keyboard hints. It must not duplicate timeline controls.

### Acceptance

- The initial screen explains one clear next action: choose audio and create a
  transcript.
- Processing, credential and provider failures are understandable without
  exposing technical secrets.
- The review route has correct heading structure, keyboard focus and no
  horizontal page overflow.

## Phase 5 — audio clock, karaoke preview and word audition

### Files

- Add `apps/web/src/lyricslop/review/audio/use-lyric-playback.ts`.
- Add `apps/web/src/lyricslop/review/audio/lyric-audio-player.tsx`.
- Add `apps/web/src/lyricslop/review/preview/karaoke-preview.tsx`.
- Add `apps/web/src/lyricslop/review/preview/karaoke-word.tsx`.

### Work

1. Reuse the existing local audio asset and browser audio clock; do not create a
   second remote media copy.
2. Render the active caption group centred in the preview. Active-word progress
   uses the cue's real start and end milliseconds.
3. Clicking a preview word seeks to `startMs`, begins playback and updates the
   shared selected cue. Do not play an artificial isolated token; the artist
   hears the natural song context starting at the detected location.
4. Hovering a preview word reveals accessible start/end trim handles. Dragging
   them calls the same core `trim_boundary` operation as the timeline.
5. Respect `prefers-reduced-motion`: retain selected-word state but disable
   non-essential sweep interpolation.

### Acceptance

- Preview click, playhead and timeline selection always refer to one cue id.
- The karaoke sweep reaches zero at word start and one at word end.
- Preview dragging and timeline dragging produce byte-identical cue updates.

## Phase 6 — lyric timeline

### Files

- Add `apps/web/src/lyricslop/review/timeline/lyric-timeline.tsx`.
- Add `apps/web/src/lyricslop/review/timeline/lyric-ruler.tsx`.
- Add `apps/web/src/lyricslop/review/timeline/lyric-waveform.tsx`.
- Add `apps/web/src/lyricslop/review/timeline/lyric-cue-block.tsx`.
- Add `apps/web/src/lyricslop/review/timeline/use-lyric-viewport.ts`.
- Add `apps/web/src/lyricslop/review/timeline/use-lyric-shortcuts.ts`.

### Work

1. Reuse waveform-cache data and the established OpenCut time conversion logic
   where possible. The lyric timeline owns its compact layout, not the full
   multi-track editor's DOM.
2. Implement one horizontal viewport state: scroll position, pixels-per-second,
   min/max zoom and pointer-anchored zoom.
3. Render the time ruler, waveform and word blocks on the same time scale. Word
   width always encodes `(endMs - startMs)`.
4. Add cue selection, playhead seek, drag boundaries, auto-scroll during drag
   and scroll-to-selected-cue behaviour.
5. Add `Space`, `S`, undo and redo shortcuts through the existing action/scope
   conventions without shadowing a text input shortcut.
6. Keep an accessible zoom slider/buttons and keyboard operations alongside
   pointer gestures.

### Acceptance

- Dense rap passages remain editable after zooming in; the complete song is
  reachable through horizontal scroll and zooming out.
- Cue labels remain legible and never imply a duration different from their
  block width.
- `S` changes caption grouping only and never divides a word's text or time.

## Phase 7 — text editing, re-alignment and approval

### Files

- Add `apps/web/src/lyricslop/review/inspector/lyric-group-editor.tsx`.
- Add `apps/web/src/lyricslop/review/inspector/realign-dialog.tsx`.
- Add `apps/web/src/lyricslop/review/review-actions.tsx`.
- Add `apps/web/src/lyricslop/review/approval-dialog.tsx`.

### Work

1. Allow editing only the selected caption group's visible text. Derive the
   complete ordered transcript from groups before Forced Alignment.
2. Surface a clear local dirty state after any text edit, and disable approval
   until the artist either re-aligns or explicitly discards the text change.
3. Before forced re-alignment, show the overwrite confirmation only if manual
   timing edits exist.
4. On a successful response, rebuild cues/groups atomically, reset selection
   safely and retain text history for undo.
5. On approval, freeze the transcript version and link it to the project
   handoff. Do not allow accidental mutation from the template screen.

### Acceptance

- An artist can correct a Scribe mistake without supplying a full lyric sheet.
- Re-alignment provides one intentional, recoverable transition from text edit
  to new timing.
- Approval is explicit and reversible only by returning to review and creating
  a new transcript version.

## Phase 8 — tests and delivery checks

### Automated tests

- Rust unit tests for cue invariants, trim operations, group cut behaviour and
  eight-word grouping.
- TypeScript provider tests using Scribe and Forced Alignment fixture JSON.
- React tests for active-word playback, preview/timeline synchronisation, text
  dirty state and re-alignment confirmation.
- Browser tests for keyboard shortcuts, zoom buttons, focus order and
  reduced-motion behaviour.
- Storage migration/round-trip tests for project-local lyric review records.

### Manual check

1. Run `bun run dev:studio` and open a local project.
2. Import `punani-old.mp3`, generate Scribe cues and listen to several chorus,
   fast verse and Denglish words.
3. Correct one word, run Forced Alignment and verify updated timing.
4. Trim one boundary from preview and one from timeline; verify both surfaces
   stay in sync after reload.
5. Approve the result, enter OpenCut and lock a template manifest; verify the
   single footage slot remains the only replaceable element.
6. Run `bun test`, `bun run lint:web` and `bun run build:web`; report existing
   upstream failures separately from changes in this feature.

## Delivery slices

1. **Foundation:** phases 1–3, fixture provider and persistence. No visual
   change required yet.
2. **First usable review:** phases 4–5. Artist can transcribe, play and inspect
   the automatic result.
3. **Precise control:** phase 6. Timeline zoom, scroll, trims and shortcuts.
4. **Trust and handoff:** phases 7–8. Text correction, re-alignment, approval,
   manifest link and verification.

Each slice lands as a focused commit and is locally tested before the next one
starts. The first live ElevenLabs call happens only after the fixture-backed
flow is functional and the local Keychain read has been verified without
printing the credential.
