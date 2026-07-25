# Lyricslop lyric timeline editor

## Design authority

[`../design.md`](../design.md) is the locally copied Vercel design guidance and
is mandatory design input for this feature. It governs hierarchy, typography,
colour restraint, interaction, motion, accessibility and responsive behaviour.
This document defines the Lyricslop-specific product and technical decisions.

## Decision

Lyricslop Studio gets a focused lyric-review step before the artist enters the
existing OpenCut template editor. ElevenLabs Scribe creates the first
transcript and word cues. The artist reviews them in a compact, keyboard-first
timeline editor, then approves the result for template authoring.

The artist never has to prepare or paste a final lyric sheet before starting.
The generated transcript is the starting point. Artist corrections are the
source of truth once saved.

## Scope for the first release

The first release includes:

- local song upload and a processing state;
- ElevenLabs Scribe v2 transcription with word-level `start` and `end` times;
- a dark lyric editor with a karaoke preview and a scrollable, zoomable
  timeline;
- direct text correction of generated lyrics;
- manual word-boundary correction in either the preview or the timeline;
- a whole-transcript ElevenLabs Forced Alignment pass after text changes;
- undo and redo for local text, grouping and timing edits;
- an explicit **Approve lyrics** action that makes the approved transcript
  available to the existing OpenCut template workflow.

The first release deliberately excludes AI-derived song sections, automatic
hook or verse naming, a multi-track video timeline, collaborative editing,
rendering, and a custom transcription model. The existing OpenCut editor
remains the full creative editor for footage, typography, visual treatment and
the locked footage-slot manifest.

## Artist flow

1. The artist creates a song project and selects an MP3, WAV or vocal stem.
2. Lyricslop sends the file to ElevenLabs Scribe v2 and shows a processing
   state. The API key stays in the macOS Keychain and is never sent to the
   browser.
3. The review editor opens at the first generated word. Playback follows the
   audio clock and highlights the active word in both preview and timeline.
4. The artist clicks any visible word in the preview. Lyricslop selects its
   cue, scrolls it into the timeline view and starts audio at that word's
   detected start time.
5. The artist corrects wording when necessary. A single **Re-align lyrics**
   action runs ElevenLabs Forced Alignment against the corrected full text.
6. The artist zooms into fast passages and drags timing boundaries only where
   the result sounds wrong. **Approve lyrics** makes the transcript immutable
   for the template-creation step.
7. The artist moves to OpenCut, creates the full visual template and locks the
   existing Lyricslop manifest. Later batch renders replace only its footage
   slot.

## Interaction model

### Karaoke preview

The preview is a direct inspection surface, not a second editor.

- The current lyric group is centred in the frame.
- The active word has a restrained blue left-to-right karaoke sweep. The sweep
  progress is `(audioTime - startMs) / (endMs - startMs)` and is clamped to
  zero through one.
- Clicking a word seeks to its `startMs`, begins playback and selects the same
  word cue in the timeline.
- Hovering a word exposes small left and right trim handles. Dragging either
  handle updates the exact same boundary as its timeline block. There is no
  duplicate timing state.

### Timeline

The bottom half of the screen is the timing source of truth.

- It has a time ruler, waveform lane, lyric lane, horizontal scrolling and
  continuous zoom.
- Every lyric cue is a labelled word block whose width encodes its actual
  duration.
- A playhead follows playback and can be positioned by clicking the ruler,
  waveform or lyric lane.
- Dragging an internal boundary changes the end of the left word and the
  start of the right word together. This preserves monotonic, non-overlapping
  word cues. The first and final boundaries are constrained to the containing
  audio range.
- Mouse wheel or trackpad pinch over the ruler/timeline zooms around the
  pointer. The zoom control provides an accessible non-gesture alternative.
- `Space` toggles playback, `S` creates a caption-group cut at the nearest word
  boundary, and `Cmd/Ctrl+Z` plus `Cmd/Ctrl+Shift+Z` undo or redo a local edit.
- A caption group contains at most eight words. `S` never splits a spoken word;
  it creates a presentation break between word cues. Automatically created
  groups also split at a sensible punctuation mark or pause before the eighth
  word when possible.

### Text correction and re-alignment

The selected caption group has one compact text field. Editing it changes the
display text but does not guess replacement timings locally.

- Before saving, the editor shows the change as needing alignment.
- **Re-align lyrics** sends the corrected complete transcript and original
  audio to ElevenLabs Forced Alignment.
- A successful response replaces generated word cues and rebuilds caption
  groups. It intentionally supersedes prior manual timing adjustments because
  the lyric sequence may have changed.
- After a manual timing edit, modifying text requires an explicit confirmation
  before re-alignment, so no hand correction is silently overwritten.

## Data and service boundaries

The web UI owns rendering and interaction. A Lyricslop-specific service layer
owns remote transcription and persistence mapping; it does not alter upstream
OpenCut timeline internals.

```ts
type LyricCue = {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  source: "scribe" | "forced-alignment" | "artist";
  confidence?: number;
};

type CaptionGroup = {
  id: string;
  cueIds: string[]; // 1–8 ordered words
};

type LyricTranscript = {
  audioAssetId: string;
  cues: LyricCue[];
  groups: CaptionGroup[];
  status: "processing" | "review" | "needs-alignment" | "approved" | "failed";
};
```

`ElevenLabsProvider` has two operations:

- `transcribe(audio)` calls `POST /v1/speech-to-text` with `model_id=scribe_v2`
  and maps the returned word timestamps into `LyricCue`.
- `align(audio, transcriptText)` calls `POST /v1/forced-alignment` and maps
  returned `start`, `end` and `loss` values into refreshed cues.

The local Next.js server boundary reads only the exact Keychain item named
`lyricslop.elevenlabs` for account `nico`. It passes the key to ElevenLabs
server-side. It never serializes the key to the client, stores it in project
state, writes it to a repository file or logs it. Local artist media and API
responses remain untracked.

## Visual design

The screen follows the restraint and clarity principles in
[`../design.md`](../design.md), adapted to the existing local OpenCut Studio
rather than copying Vercel branding.

- Use the existing Geist foundation and one clean dark theme.
- Use a continuous near-black canvas, clear type hierarchy and intentional
  space rather than nested cards or decorative panels.
- Blue is reserved for active playback, selection, focus and the karaoke
  progress sweep. It is never decoration.
- Use Geist Mono only for timestamps, shortcut keys and technical states.
- Keep controls native or existing project controls, keyboard accessible and
  visibly focused. Do not introduce gradients, glows, glass effects, fake
  waveforms, decorative icons or animation unrelated to playback.
- Motion is functional only: playhead movement, word sweep and direct visual
  response to a trim drag. Reduced-motion mode leaves the active cue selected
  without animated progression.
- On narrow screens, the preview sits above the timeline; the inspector becomes
  a compact detail row. Timeline controls remain usable via buttons and
  keyboard, not gesture alone.

## Failure states

- No local Keychain credential: explain how to add the named item; do not show
  a secret field in the browser.
- Transcription failure: preserve the selected audio and offer retry.
- Forced-alignment failure: preserve the artist's text and current manually
  saved cues; offer retry without discarding work.
- Invalid cue data: reject zero-length, reversed or overlapping intervals at
  the state boundary and retain the last valid transcript.
- Leaving the review screen with unsaved edits: show a local confirmation.

## Verification

### Automated

- Provider mapping tests cover Scribe and Forced Alignment response formats,
  milliseconds conversion, confidence/loss mapping and API error handling.
- Timeline state tests cover zoom anchoring, grouped-word limits, trim boundary
  propagation, non-overlap invariants, undo/redo and caption-group cuts.
- Preview tests prove clicking a word seeks to its `startMs`, selects the same
  cue and starts playback.
- Accessibility tests cover keyboard playback, `S`, undo/redo, focus order,
  labelled controls, visible focus and reduced motion.

### Manual acceptance

- With `punani-old.mp3`, Scribe produces a usable transcript and the artist can
  identify a cue by clicking its karaoke word.
- A drag in the preview immediately changes the corresponding timeline block;
  a drag in the timeline immediately changes preview sweep duration.
- A corrected line can be re-aligned without the artist re-entering the entire
  lyric sheet.
- Approved lyrics survive the handoff to the existing OpenCut template project
  and do not change the one-footage-slot manifest contract.

## Development order

1. Add the secure local ElevenLabs provider and a fixture-backed transcript
   adapter for development.
2. Add transcript persistence, cue invariants, grouping and re-alignment state.
3. Build the review shell, audio playback clock, karaoke preview and transcript
   loading/error states.
4. Build the timeline viewport, zoom, scroll, cue selection and trim model.
5. Add direct preview trimming, keyboard shortcuts, undo/redo and re-alignment
   confirmation.
6. Connect approval to the existing OpenCut project/template handoff.
7. Run automated checks and verify the complete artist flow on the local song.
