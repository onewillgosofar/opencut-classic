# Lyricslop Collections and Batch Rendering

## Current implementation — 2026-07-27

Collections are the next layer above one locked Lyricslop template. They are
local-first: collection metadata is stored in IndexedDB, while batch inputs,
status files and finished MP4s live under:

```text
~/Library/Application Support/Lyricslop/batches
```

The artist creates a collection with exactly one immutable template, a
creative brief, two to five reference links and selected public platforms. The
workspace shows a four-column 9:16 candidate review grid on wide desktop
screens. Only clips the
artist explicitly approves can enter a batch.

Before a batch starts, the artist must accept the source-rights confirmation.
This is an acknowledgement, not a license or automated rights assessment.

## Local rendering behavior

- One approved candidate creates one job.
- Jobs run strictly one at a time.
- A failed job does not stop later jobs and can be retried independently.
- The worker rehydrates unfinished jobs from `job.json` after a local server
  restart.
- The existing Remotion path is reused: source audio is removed, short
  footage loops from frame zero, and the locked template duration wins.

The batch worker only accepts loopback requests and public HTTP(S) candidate
URLs. It invokes the local `yt-dlp` binary directly rather than the interactive
Yoinks CLI.

## Current Codex + Monid scout bridge

The currently implemented scout is local-first but does not yet perform a real
visual model evaluation:

1. The artist saves a brief in the Collection workspace with `Ask Codex to
   scout`.
2. Lyricslop writes a local request under
   `~/Library/Application Support/Lyricslop/scout-bridge` — only the brief,
   references, platform selection and collection ID are stored there.
3. The local worker uses fixed Monid public-social search endpoints and writes
   normalized candidates back to that local request.
4. The browser polls only the local Loopback route. The artist must click
   `Apply recommendations for review` before cards are added to the
   browser-local collection, and must still approve each download candidate.

No song audio, template media or browser project database is sent to Monid
during the scout. Monid receives only the public search request needed to
discover candidates.

The current UI name is misleading: Codex does not inspect the candidate video.
Taste and Trend are not populated, and the existing Quality value is only a
rough vertical-metadata fallback. This must not be treated as a completed
visual-evaluation pipeline.

The approved replacement is documented in
[`lyricslop-qwen-scout-v1.md`](./lyricslop-qwen-scout-v1.md), with the
date-specific implementation sequence in
[`lyricslop-qwen-scout-v1-implementation-plan.md`](./lyricslop-qwen-scout-v1-implementation-plan.md).
It uses Monid for discovery and engagement, Qwen3.7 Flash through the standard
OpenRouter API for actual video inspection, and a deterministic maximum of
three internal search rounds.

### Local agent protocol

The current local worker reads pending work from the Loopback endpoint, uses
the existing Monid adapter to find public candidates, then posts normalized
results back to the same request:

```text
GET  /api/lyricslop/scout/requests
POST /api/lyricslop/scout                 # Monid discovery only
POST /api/lyricslop/scout/requests/:id/results
```

The result endpoint normalizes URLs and metadata again before persisting the
recommendations. It accepts Loopback requests only. Codex never triggers the
download or batch routes; those remain explicit artist actions in the browser.

## Required local configuration for the current scout

The current worker calls the installed `monid` CLI and uses its local
credential store. Configure it outside the repository and verify the CLI
before starting Lyricslop:

```bash
monid balance
```

The approved Qwen replacement additionally requires
`OPENROUTER_API_KEY` in `apps/web/.env.local` or another local server
environment. It is not used by the current discovery-only implementation and
must never be committed.

## Practical next test

1. Open `/collections`, create a collection from a locked template and save a
   brief.
2. Verify the local Monid CLI and test its normalised output with a small
   shortlist.
3. Start the local request and confirm that the current output is treated as
   discovery-only rather than visual evaluation.
4. Approve a few sources, accept the rights acknowledgement and verify the
   serial local MP4 queue end to end.
