# Lyricslop Template Mode

## Purpose

Lyricslop Studio gives an artist the full OpenCut editing surface to author one
promo-video template. The artist, not an ASR model, is the authority for lyric
text, timing, style, cuts and song selection.

The reusable unit is a locked template manifest. It contains the serializable
OpenCut project state plus one explicit main-footage slot. Batch production may
replace only that slot with new stock footage.

## Current flow

1. Create a local project and import the chosen song, footage and visual assets.
2. Build the exact vertical lyric edit in the normal OpenCut timeline.
3. Select one video clip, open **Template mode**, and assign it as the main
   footage slot.
4. Name the template and use **Lock & export manifest**.
5. Keep the downloaded `*.lyricslop.json` beside the artist's local media. It
   is an immutable version for the upcoming compiler.

## Manifest boundary

The schema is defined in `apps/web/src/lyricslop/template/contracts.ts`.
`createTemplateManifest()` deliberately serializes project data without live
audio buffers. The manifest records only stable project data and element IDs;
it does not embed artist media or absolute local file paths.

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
