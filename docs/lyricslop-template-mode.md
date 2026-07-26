# Lyricslop Template Mode

## Purpose

Lyricslop Studio gives an artist the full OpenCut editing surface to author one
promo-video template. The artist, not an ASR model, is the authority for lyric
text, timing, style, cuts and song selection.

The reusable unit is a locked template manifest. It contains the serializable
OpenCut project state plus one explicit main-footage slot. Batch production may
replace only that slot with new stock footage.

## Current flow

1. Import a song as **Song with lyric captions**, review its artist lines and
   sections, then insert the full linked lyric-song asset into the timeline.
2. Use a section rail action such as **Cut Hook 1** to retain exactly the audio
   and word-cue range that should become the promo template. The result starts
   at `0:00`; other lyric cues are removed while unrelated footage remains.
3. Build the exact vertical lyric edit in the normal Studio timeline. Lyrics
   settings apply typography, display grouping, letter case and punctuation to
   all retained word cues.
4. Select one video clip, open **Template mode**, and assign it as the main
   footage slot.
5. Name the template and use **Lock & export manifest**.
6. Keep the downloaded `*.lyricslop.json` beside the artist's local media. It
   is an immutable version for the upcoming compiler.

## Manifest boundary

The schema is defined in `apps/web/src/lyricslop/template/contracts.ts`.
`createTemplateManifest()` deliberately serializes project data without live
audio buffers. The manifest records only stable project data and element IDs;
it does not embed artist media or absolute local file paths.

This includes the isolated audio trim, all individual lyric cues and their
`lyricslop` display/style metadata. The manifest is therefore the exact input
for a future Remotion composition; it is not itself a rendered video.

## Renderer compatibility rule

The manifest export does not yet make an arbitrary OpenCut project renderable
by Remotion. Before a manifest can enter batch production, a compiler must:

- map each used primitive to a verified Remotion equivalent;
- reject unsupported effects, masks, graphics or animations with a visible
  compatibility report;
- use the same normalized manifest for preview and final rendering;
- replace only `template.footageSlot` during a render job.

This prevents the old failure mode where a template looked correct in the
editor but rendered differently in the final export.

## Local development

```bash
bun install
bun run dev:studio
```

The development server uses port `43128` so it can run beside the earlier
Lyricslop prototype on `43127`.
