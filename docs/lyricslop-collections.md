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
workspace shows a three-column 9:16 candidate review grid. Only clips the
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

## Codex + Monid scout bridge

The V1 scout is deliberately local-first and agent-operated:

1. The artist saves a brief in the Collection workspace with `Ask Codex to
   scout`.
2. Lyricslop writes a local request under
   `~/Library/Application Support/Lyricslop/scout-bridge` — only the brief,
   references, platform selection and collection ID are stored there.
3. Codex uses Monid to discover and run an appropriate public-social data
   provider, reviews the returned public candidates against the brief and
   reference links, then writes normalized recommendations back to that local
   request.
4. The browser polls only the local Loopback route. The artist must click
   `Apply recommendations for review` before cards are added to the
   browser-local collection, and must still approve each download candidate.

This removes Gemini from V1. No song audio, template media or browser project
database is sent to Monid during the scout. Monid receives only the public
search request needed to discover candidates. `ScoutProvider` and the
candidate/evidence schema stay available as a future direct provider path, but
the normal product flow is Codex-operated visual review.

### Local agent protocol

When the artist asks Codex to scout, Codex reads pending work from the local
Loopback endpoint, uses the existing Monid adapter to find public candidates,
then posts its selected, reasoned results back to the same request:

```text
GET  /api/lyricslop/scout/requests
POST /api/lyricslop/scout                 # Monid discovery only
POST /api/lyricslop/scout/requests/:id/results
```

The result endpoint normalizes URLs and metadata again before persisting the
recommendations. It accepts Loopback requests only. Codex never triggers the
download or batch routes; those remain explicit artist actions in the browser.

## Required local configuration for the live scout

These stay in `apps/web/.env.local` or another local server environment, never
in committed files:

```bash
MONID_API_KEY=
MONID_SCOUT_PROVIDER=
MONID_SCOUT_ENDPOINT=
```

`MONID_SCOUT_PROVIDER` and `MONID_SCOUT_ENDPOINT` are chosen after inspecting
a compatible Monid tool. The configured tool must accept the collection query,
selected platforms and a result limit, and return public source URLs plus any
available metadata/preview URLs.

## Practical next test

1. Open `/collections`, create a collection from a locked template and save a
   brief.
2. Configure one real Monid public-social endpoint and test its normalised
   output with a small shortlist.
3. Ask Codex in this local task to process the saved request through Monid;
   inspect the returned reasons before applying the shortlist.
4. Approve a few sources, accept the rights acknowledgement and verify the
   serial local MP4 queue end to end.
