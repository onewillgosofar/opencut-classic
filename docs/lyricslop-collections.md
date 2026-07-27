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

## Scout integration status

The app now has a server-only `ScoutProvider` boundary and a Monid adapter.
It discovers a live tool catalog, then invokes the explicitly configured
public-social endpoint. Gemini evaluates only public image previews supplied
by that tool; it never receives song media or artist projects.

The exact vision provider is deliberately **not a product decision yet**.
Gemini is the current adapter for local testing, not a locked V1 dependency.
The next session should compare:

1. the built-in Codex/agent visual review path;
2. Gemini vision cost and practical preview quality;
3. a lower-cost alternative such as Kimi K3, provided it supports the needed
   image-input and structured-output workflow.

Keep `ScoutProvider` and the candidate/evidence schema stable while swapping
the evaluator. The artist approval gate remains mandatory for all options.

## Required local configuration for the live scout

These stay in `apps/web/.env.local` or another local server environment, never
in committed files:

```bash
MONID_API_KEY=
GEMINI_API_KEY=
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
3. Compare candidate ranking and explanations from Gemini against an
   alternative evaluator before committing to a paid visual model.
4. Approve a few sources, accept the rights acknowledgement and verify the
   serial local MP4 queue end to end.
