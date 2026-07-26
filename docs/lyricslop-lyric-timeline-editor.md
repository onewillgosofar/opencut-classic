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
3. Use **Re-align timings** after artist corrections. ElevenLabs receives the
   original audio and final full-song text; the artist's lines and sections are
   retained, and a provider word-count mismatch leaves existing timing intact.
4. Insert the complete song into the timeline. Section ranges are colour-coded
   in a rail above the word cues and outlined around the matching lyrics lane.
   Dragging an attached range moves the full linked song block. **Detach**
   splits its audio at the section boundaries and makes only that audio/cue
   bundle independently movable.
5. Use **Cut Hook 1** (or another section) to retain that exact region. It
   trims song audio, removes outside lyric cues and rebases retained media to
   `0:00` in one undoable operation.
6. Adjust individual cue timing through normal Studio trim handles when needed.
   The cue and audio lanes stay visibly linked but remain independently
   editable.
7. Set lyric typography and display once from the Lyrics settings: preset,
   font, size, outline, word/line grouping, letter case and punctuation.
8. Create the visual edit, then either declare a timeline footage clip or
   reserve an empty footage slot in Template mode. **Lock template & create
   video** saves the locked local snapshot and opens the in-app render screen.
   The empty slot accepts an uploaded or Yoinks-downloaded stock-video source
   at render time.

## Guarantees

- Artist text and individual cue timing are stored in native timeline elements.
- The Section rail is a visual and cutting aid. After a cut, the trimmed
  timeline is the template truth.
- Undo/redo treats a Section cut as one history operation (`Cmd/Ctrl+Z`, then
  `Cmd/Ctrl+Shift+Z`).
- New projects use a vertical 1080×1920 canvas. The TikTok default is TikTok
  Sans, white with a black outline, no effects and font size `2`.
- Lyrics display formatting never changes stored artist wording or timing.
- Song library/project data and media stay browser-local; no artist media or
  credentials belongs in Git.

## Template boundary

Locking writes a local `LyricslopTemplateManifest` snapshot that serializes the
cut timeline, lyrics metadata, visual styling and one explicit footage slot.
The constrained local Remotion compiler consumes that snapshot, renders the
lyric cues and swaps only the declared footage slot. A virtual slot gets its
source from the render request rather than a Studio timeline element. Unsupported
OpenCut primitives block the render instead of producing an approximate MP4.

## Verification

- Import a song, correct lines and create repeated Hook/Verse ranges.
- Confirm each range has an obvious distinct colour in the editor and timeline.
- Cut one section, verify cue/audio synchrony at `0:00`, then undo and redo.
- Change letter case and punctuation in Lyrics settings; verify the preview
  changes while the cue labels and timings remain unchanged.
- Lock a template with one footage slot, open the in-app render screen and
  verify a short source loops while a long source is cut to the template end.
