# Lyricslop Studio Lyric Song Assets

Date: 2026-07-26
Status: Approved design
Scope: Lyricslop Studio v1

## Summary

Lyricslop moves lyric creation into the existing OpenCut Studio instead of
preparing timed sections in a separate review application.

An artist imports a song once, reviews the ElevenLabs transcript, defines
karaoke lines and labels song sections, and then inserts the complete song into
the normal editor. The timeline contains one persistent compound Lyric Song
instance with:

- a child lane of editable lyric cues;
- a child lane containing the source audio and waveform;
- shared source-time metadata;
- visible section labels and colors.

The artist creates the promotional excerpt through ordinary timeline editing.
There is no separate template range:

> Timeline = Render = Template

Locking a template freezes the complete current scene. Batch production may
still replace only the designated footage slot.

## Product principles

1. The artist is the authority for lyric text, lines, sections, timing
   corrections, style, and final template duration.
2. ElevenLabs supplies the initial transcript and word timings, not the final
   creative structure.
3. Audio and lyrics remain linked by default while still allowing precise
   child-level edits.
4. Ordinary audio import remains unchanged and never causes an ElevenLabs
   request without an explicit choice.
5. A song is analyzed once and can be reused across local Studio projects.
6. Existing OpenCut rendering primitives remain the output layer for v1.
7. The locked Lyricslop manifest remains the immutable bridge to the future
   Remotion compiler.

## Entry point and import choice

The existing Studio is the only primary entry point.

When an MP3 or other supported audio file is dropped or chosen, Studio opens a
small import-choice dialog before processing it:

1. **Import as audio**
   - Uses the existing OpenCut media flow.
   - Creates a normal audio asset.
   - Makes no transcription request.
2. **Import with lyric captions**
   - Creates the normal underlying media asset.
   - Creates a persistent Lyric Song master.
   - Starts an ElevenLabs transcription.
   - Opens the Lyric Song context panel.
3. **Cancel**
   - Creates nothing.

Non-audio media continues through the existing upload path without this dialog.
Multi-file drops must resolve each audio file deliberately rather than silently
transcribing all files.

## Lyric Songs asset class

The left asset panel gains a `Lyric Songs` class alongside Media, Sounds, Text,
Captions, and the other Studio asset classes.

Each Lyric Song card shows:

- song name and duration;
- processing state;
- analyzed/corrected master version;
- section count;
- whether a newer master version is available to the active project.

The lifecycle is explicit:

`transcribing -> reviewNeeded -> ready`

Failures retain a local draft and surface a retry action. Completed results are
associated with an audio fingerprint so re-importing the same source can reuse
the existing master rather than causing another request.

Duplicate import offers:

- reuse the existing Lyric Song master;
- create a new analysis version;
- import the file as ordinary audio.

## Persistent local song library

Lyric Song masters live in a local, project-independent library rather than in
temporary browser cache or one project.

The library stores:

- the source audio blob or stable local media reference;
- an audio fingerprint;
- duration and media metadata;
- raw provider result for diagnostics;
- canonical artist-edited lyric data;
- master versions and timestamps.

A project stores a versioned reference or snapshot, never a mutable pointer
that can silently change a finished template.

When a global master changes, an existing project displays `Master update
available`. The artist may compare and apply the update. No update is applied
automatically.

Artist media, provider results, caches, credentials, browser project databases,
and render outputs remain untracked.

## Canonical Lyric Song master

The domain model is platform-independent and belongs in the Rust lyrics crate.
The web app owns only persistence adapters, API calls, and interaction.

Conceptual model:

```text
LyricSongMaster
  id
  fingerprint
  mediaId
  name
  durationMs
  provider
  providerModel
  version
  status
  words[]
  lines[]
  sections[]
  createdAt
  updatedAt

LyricWord
  id
  text
  startMs
  endMs
  confidence?
  timingSource

LyricLine
  id
  orderedWordIds[]

LyricSection
  id
  kind
  name
  startLineId
  endLineId
  color
```

`kind` supports `intro`, `hook`, `verse`, `bridge`, `outro`, and `custom`.
Names are artist-editable.

Default naming:

- repeated verses become `Verse 1`, `Verse 2`, and so on;
- repeated hooks remain `Hook` by default;
- custom sections require an artist-provided name.

Sections contain complete, contiguous lines and do not overlap in v1.

There is no artificial maximum number of words in a line.

## Lyrics context editor

The Lyric Song editor is a lightweight structured text editor in the existing
Studio context panel. TipTap is deliberately excluded from v1.

Interaction:

- `Enter` creates a new karaoke line.
- Backspace at the beginning of a line joins it with the previous line.
- Lines can be reordered.
- Selecting a contiguous range of complete lines opens a mini-menu at the
  cursor.
- The menu contains Hook, Verse, Intro, Outro, Bridge, and Custom.
- Choosing Custom immediately opens a name field.
- Existing section labels remain editable.

Stable word, line, and section IDs are preserved independently of the rendered
text controls.

Editing rules:

- changing one word's spelling retains its current timing;
- changing line breaks only changes grouping;
- adding or renaming a section never triggers another API request;
- deleting a word removes only the lyric cue and never cuts audio;
- inserting a word creates a local timing suggestion and marks it for review;
- the artist may realign only the affected line;
- reanalysis creates a new master version and never overwrites artist edits
  without confirmation.

The context panel uses the existing Studio design language and never navigates
the artist to a separate review route.

## From master to timeline

After review, v1 always inserts the complete song.

The artist does not choose Whole Song, Section, or Custom Range at insertion.
Hook, Verse, and other section definitions are semantic orientation, not
template boundaries.

The artist creates the desired promotional excerpt by cutting, trimming, and
deleting material in the normal timeline.

## Compound Lyric Song instance

V1 introduces a persistent compound relationship over existing OpenCut native
elements rather than adding a completely new renderer primitive.

Conceptual model:

```text
LyricSongInstance
  id
  masterId
  masterVersion
  sourceStartMs
  sourceEndMs
  timelineStartMs
  linked
  displayMode
  style
  cueOverrides[]
  audioElementIds[]
  textElementIds[]
```

The compound is the source of truth for the relationship. Native OpenCut audio
and text elements remain its editable rendering projection.

The timeline renders:

1. an outer compound container;
2. a child lyric-cue lane;
3. a child audio waveform lane;
4. section bands spanning both lanes.

The compound is expanded by default and can be collapsed.

### Selection hierarchy

- Clicking a lyric cue selects the lyric child.
- Clicking the waveform selects the audio child.
- Clicking the parent header or outer frame selects the compound.
- Escape moves one selection level upward.

### Edit rules

Lyric child:

- trim changes only visual display duration;
- split produces two consecutive cues with identical text initially;
- the right result is selected for immediate editing;
- delete removes only the caption;
- text and style edits are local instance overrides by default.

Audio child:

- split creates an audio edit boundary;
- fades, effects, gain changes, and mute remain available;
- moving, time-stretching, or ripple-deleting audio requires explicit unlink.

Compound parent:

- move keeps all children aligned;
- trim clips audio and visible cues together;
- split produces two linked instances referencing the same master;
- delete removes the instance from the scene, not the global master.

Unlinked instances are visibly marked. An explicit `Apply to song master`
action may promote a valid local text or timing correction. Creative
instance-only changes never modify the global master automatically.

## Section color system

Song structure must remain legible at timeline scale.

Default section colors:

- Hook: green
- Verse: red
- Intro: violet
- Bridge: amber
- Outro: blue
- Custom: deterministic unused palette color, editable by the artist

The same section color appears in three places:

1. a labeled section band;
2. the lyric cues inside that section;
3. a subtle tint behind the corresponding waveform range.

Repeated sections of the same kind keep the same color after splits and across
projects. Colors communicate structure only and do not change the rendered
lyric style.

## Display and style

The Song master contains semantic text, timing, lines, and sections. Visual
style belongs to each timeline instance/template.

Parent-level display modes:

- word by word;
- line by line;
- karaoke line with left-to-right word highlighting.

Changing modes reprojects the same canonical word and line data. It does not
duplicate or rewrite the master transcript.

The Lyric inspector provides:

- font family;
- size and weight;
- fill and outline;
- horizontal and vertical positioning;
- alignment;
- a minimal animation choice.

An instance has one default display mode and style. Individual cues may override
them and can be reset to the instance default.

## Timeline is the template truth

There is no template-range selector, active-segment selector, or separate
project In/Out marker in v1.

The artist removes everything before and after the desired promotional edit.
The complete remaining scene determines:

- playback;
- render duration;
- exported template duration;
- song range;
- lyric cues;
- visual cuts.

`Lock template` validates and freezes that exact scene.

## Manifest and batch-production boundary

Locking a template freezes:

- the referenced Lyric Song master version;
- fixed audio and lyric children;
- section metadata;
- all local timing/text/style overrides;
- cuts, effects, and scene duration;
- one explicit replaceable footage slot.

The locked manifest remains immutable. Batch production may replace only the
footage slot. Song audio, lyrics, timing, styling, and all other timeline
elements remain fixed.

The Remotion compiler must validate every used primitive. Unsupported effects
or controls fail visibly instead of rendering a different result.

## Reliability and recovery

- The ElevenLabs API key continues to be read server-side from macOS Keychain.
- The browser never receives or stores the key.
- A completed transcription is reused by fingerprint and model version.
- An in-progress or failed draft remains recoverable.
- A retry must clearly warn when provider billing may occur again.
- Audio blobs and decoded waveform data persist locally where storage allows.
- Broken compound references surface a repair state and are never silently
  deleted.
- Master updates and instance overrides are versioned and undoable.
- Standard audio imports remain independent from Lyric Song persistence.

## Migration from the current review prototype

The existing `/lyrics-review` route and template-draft handoff remain available
during implementation so current uncommitted work is not destroyed.

The Studio-first Lyric Songs flow becomes primary only after it supports:

- full-song import and persistence;
- master review and section labeling;
- full-song compound insertion;
- safe child/parent editing;
- template lock and reload.

After acceptance and migration tests, the old route can be hidden and later
removed in a separate cleanup.

The existing automatic eight-word grouping and section-by-section forced
alignment are legacy behavior and must not constrain the new master editor.

## MVP exclusions

- automatic Hook/Verse recognition;
- cloud library or multi-user collaboration;
- multiple transcription providers in the UI;
- social posting;
- content research or scraping;
- advanced linked time-warp editing;
- automatic template-range selection;
- destructive master updates without review.

## Acceptance criteria

1. Dropping an MP3 asks whether it is ordinary audio or a Lyric Song.
2. Ordinary audio import makes no ElevenLabs request.
3. Lyric import persists a recoverable full-song master.
4. The artist can correct lyrics, create lines, and label contiguous sections
   from a cursor-local menu.
5. Applying the ready asset inserts the entire song as one compound instance.
6. Hook, Verse, Intro, Bridge, Outro, and Custom are visually distinguishable
   across section band, cues, and waveform.
7. Lyric edits never cut or move audio.
8. Parent edits keep children synchronized.
9. Structural audio-only edits require explicit unlink.
10. Reload preserves the global master, project snapshot, relationships,
    colors, and local overrides.
11. The whole remaining scene is the only render/template range.
12. Locking preserves one replaceable footage slot and rejects unsupported
    renderer primitives visibly.
