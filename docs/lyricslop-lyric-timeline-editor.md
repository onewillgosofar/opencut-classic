# Lyricslop lyric-song timeline

## Current decision

The OpenCut Studio timeline is the single source of truth for a Lyricslop
template. Lyricslop does not maintain a separate timing-review product or ask
the artist to pre-write final lyrics.

An imported **Song with lyric captions** is a linked Studio asset with two
editable lanes:

- **Lyrics**: one native text cue per recognised word;
- **Song audio**: the matching native audio clip and waveform.

ElevenLabs Scribe provides the initial lyrics and word timing. The artist
corrects the text, creates karaoke lines and marks named full-line ranges in
the Lyric editor. The Studio then holds the actual editable template timeline.

## Artist flow

1. Import an MP3 as a lyric song and let ElevenLabs create the initial draft.
2. Correct the lyrics naturally in the Lyric editor. `Enter` splits a line at
   the caret; whole contiguous lines can be labelled Intro, Hook, Verse,
   Bridge, Outro or Custom.
3. Insert the complete song into the timeline. Section ranges are colour-coded
   in a rail above the word cues and outlined around the matching lyrics lane.
4. Use **Cut Hook 1** (or another section) to retain that exact region. It
   trims song audio, removes outside lyric cues and rebases retained media to
   `0:00` in one undoable operation.
5. Adjust individual cue timing through normal Studio trim handles when needed.
   The cue and audio lanes stay visibly linked but remain independently
   editable.
6. Set lyric typography and display once from the Lyrics settings: preset,
   font, size, outline, word/line grouping, letter case and punctuation.
7. Create the visual edit, declare exactly one footage clip in Template mode
   and export the locked manifest.

## Guarantees

- Artist text and individual cue timing are stored in native timeline elements.
- The Section rail is a visual and cutting aid. After a cut, the trimmed
  timeline is the template truth.
- Undo/redo treats a Section cut as one history operation (`Cmd/Ctrl+Z`, then
  `Cmd/Ctrl+Shift+Z`).
- Lyrics display formatting never changes stored artist wording or timing.
- Song library/project data and media stay browser-local; no artist media or
  credentials belongs in Git.

## Template boundary

The current Studio export writes a `*.lyricslop.json` manifest that serializes
the cut timeline, lyrics metadata, visual styling and one explicit footage
slot. A future constrained Remotion compiler consumes that manifest, renders
the lyric cues and swaps only the declared footage slot. The compiler is not
yet part of this repository and must reject unsupported OpenCut primitives
instead of rendering an approximate result.

## Verification

- Import a song, correct lines and create repeated Hook/Verse ranges.
- Confirm each range has an obvious distinct colour in the editor and timeline.
- Cut one section, verify cue/audio synchrony at `0:00`, then undo and redo.
- Change letter case and punctuation in Lyrics settings; verify the preview
  changes while the cue labels and timings remain unchanged.
- Lock a template with one footage slot and inspect its downloaded manifest.
