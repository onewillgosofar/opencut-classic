# Lyricslop Template Mode

## Purpose

Lyricslop Studio gives an artist the full OpenCut editing surface to author one
promo-video template. The artist, not an ASR model, is the authority for lyric
text, timing, style, cuts and song selection.

The reusable unit is a locked local template snapshot. It contains the
serializable OpenCut project state plus one explicit main-footage slot. A local
Remotion worker may replace only that slot with new stock footage.

## Current flow

1. Import a song as **Song with lyric captions**, correct its artist lines and
   sections, then use **Re-align timings** before inserting the full linked
   lyric-song asset into the timeline.
2. Use a section rail action such as **Cut Hook 1** to retain exactly the audio
   and word-cue range that should become the promo template. The result starts
   at `0:00`; other lyric cues are removed while unrelated footage remains.
3. Build the exact vertical lyric edit in the normal Studio timeline. The
   attached Song block can move as one unit; detach a marked Hook/Verse only
   when it needs to become an independently movable audio/lyric bundle. Lyrics
   settings apply typography, display grouping, letter case and punctuation to
   all retained word cues.
4. Open **Template mode** and either select one timeline video as the main
   footage slot, or use **Create empty footage slot**. The empty-slot path is
   for lyric-first templates: the stock video is supplied later to the Remotion
   render job, without adding a dummy clip to Studio.
5. Name the template and use **Lock template & create video**. Lyricslop saves
   an immutable local snapshot and opens its in-app render screen.
6. Choose **Upload video** or paste a public Yoinks-supported URL. The local
   worker removes the footage source audio, then renders a single MP4: short
   clips loop from their first frame; long clips are cut at the exact template
   duration.

## Manifest boundary

The schema is defined in `apps/web/src/lyricslop/template/contracts.ts`.
`createTemplateManifest()` deliberately serializes project data without live
audio buffers. The manifest records only stable project data and element IDs;
it does not embed artist media or absolute local file paths.

This includes the isolated audio trim, all individual lyric cues and their
`lyricslop` display/style metadata. The snapshot is the exact input for the
local Remotion composition; it is not itself a rendered video.

## Renderer compatibility rule

Locking does not make an arbitrary OpenCut project renderable by Remotion. The
current local compiler therefore:

- supports the linked Lyricslop song audio, word-cue lyrics and their text
  style, normal timeline cuts and one footage slot;
- rejects unsupported effects, masks, graphics, animation and extra overlays
  before a job starts, with an explicit compatibility report;
- replaces only `template.footageSlot` during a render job. A `virtual` slot
  requires an uploaded video or a public Yoinks source.

This prevents the old failure mode where a template looked correct in the
editor but rendered differently in the final export.

## Local development

```bash
bun install
bun run dev:studio
```

The development server uses port `43128` so it can run beside the earlier
Lyricslop prototype on `43127`.

The render service is a Node route on that same loopback-only development
server. It stores each job in a temporary local folder and uses Yoinks'
bundled `yt-dlp` engine directly, so link downloads never touch `~/Downloads`
or require an interactive terminal. It never uploads artist audio, footage or
rendered MP4s to a cloud service.
