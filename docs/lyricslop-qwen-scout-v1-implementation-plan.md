# Lyricslop Qwen Scout V1 — Implementation Plan

## Scope

Implement the approved design in
[`lyricslop-qwen-scout-v1.md`](./lyricslop-qwen-scout-v1.md). Replace the
misleading local `Codex scout` path with a server-orchestrated Monid → Qwen
pipeline. Keep the existing Collection, approval, rights and serial Remotion
batch behavior intact.

The implementation uses the standard OpenRouter API. Do not add
`@openrouter/agent` in V1.

## Phase 1 — contracts, compatibility and score provenance

### Files

- Update `apps/web/src/lyricslop/collections/contracts.ts`.
- Update `apps/web/src/lyricslop/collections/contracts.test.ts`.
- Update `apps/web/src/lyricslop/collections/storage.ts`.
- Add `apps/web/src/lyricslop/collections/collection-migrations.ts`.

### Work

1. Add `targetCount` to `CollectionBrief`, constrained to integer values
   10–30 and defaulting to 10 for existing Collections.
2. Replace the three optional score fields with an explicit evaluation shape:
   `taste`, `trend`, `clean`, `quality`, `confidence`, source/provenance and
   nullable values for unknown data.
3. Add `SocialMetrics`, `VisualEvaluation`, `TechnicalEvaluation`,
   `ScoutRound`, `ScoutRun`, `ScoutRunStatus` and stage-progress contracts.
4. Store multiple run summaries on a Collection instead of one
   `codexScoutRequestId`. Retain a narrow migration path for current browser
   records and legacy candidates.
5. Preserve existing artist candidate status when a later migration enriches
   a candidate.

### Acceptance

- Existing Collections load without losing approved candidates or batches.
- Missing legacy score fields become `null`, not zero.
- Invalid target counts and impossible run transitions are rejected.

## Phase 2 — provider boundaries and configuration

### Files

- Split `apps/web/src/lyricslop/collections/scout.ts`.
- Add `apps/web/src/lyricslop/collections/providers/monid-provider.ts`.
- Add `apps/web/src/lyricslop/collections/providers/openrouter-provider.ts`.
- Add `apps/web/src/lyricslop/collections/providers/contracts.ts`.
- Add `apps/web/src/lyricslop/collections/providers/__fixtures__/`.
- Update `apps/web/src/app/api/lyricslop/scout/setup/route.ts`.

### Work

1. Define separate provider interfaces for discovery, social enrichment and
   visual evaluation. The orchestrator must not depend on Monid or OpenRouter
   response shapes.
2. Keep the inspected platform-search adapters, but parse every engagement
   field already present in the search response before issuing additional
   paid detail calls.
3. Inspect and pin the required Monid detail endpoints for TikTok, Reels and
   Shorts. Add provider fixtures for every pinned response shape; never accept
   a provider or endpoint from browser input.
4. Implement a server-only OpenRouter client with `fetch` against the standard
   API. Require `OPENROUTER_API_KEY`, model
   `qwen/qwen3.7-flash`, a bounded timeout and a small retry policy.
5. Use a versioned JSON response contract validated with Zod. Request JSON
   output, validate all scores and flags, and permit one repair attempt without
   resending a successful evaluation unnecessarily.
6. Report setup independently for Monid, downloader/ffmpeg and OpenRouter so
   the UI can name the missing dependency.

### Acceptance

- Provider credentials and raw video data never reach browser responses or
  logs.
- A recorded Qwen response maps to the evaluation contract.
- A malformed or incomplete response cannot create a shortlist candidate.
- Provider fixtures cover all three platforms.

## Phase 3 — bounded analysis media pipeline

### Files

- Extract reusable download logic from
  `apps/web/src/lyricslop/render/server.ts`.
- Add `apps/web/src/lyricslop/media/public-video-downloader.ts`.
- Add `apps/web/src/lyricslop/collections/analysis-media.ts`.
- Add `apps/web/src/lyricslop/collections/visual-fingerprint.ts`.
- Update `apps/web/src/lyricslop/collections/batch-server.ts` and
  `apps/web/src/lyricslop/render/server.ts` to use the shared downloader.

### Work

1. Move the safe direct `yt-dlp` execution into one shared Node-only adapter.
   Preserve public HTTP(S) validation, no shell interpolation and no
   login/private bypass.
2. Probe each download with `ffprobe`. Produce a temporary muted MP4 suitable
   for Qwen: bounded dimensions, frame rate, duration, file size and H.264
   encoding while retaining enough motion for aesthetic analysis.
3. Base64-encode the bounded local MP4 only inside the OpenRouter request
   builder; never persist or log the encoded payload.
4. Generate a stable visual fingerprint from several normalized frames for
   Collection-wide duplicate and reupload detection.
5. Delete temporary originals and analysis copies after the persisted
   evaluation/fingerprint exists. Clean stale job directories on startup.
6. Enforce candidate-level time, byte and duration limits so a bad source
   cannot stall an entire round.

### Acceptance

- TikTok, Instagram and YouTube fixtures produce a valid muted analysis file.
- Candidate audio is absent from the analysis copy.
- Canonical URL and visual fingerprint duplicates are rejected.
- Cleanup runs on success, failure and server restart.

## Phase 4 — taste profile, scoring and gates

### Files

- Add `apps/web/src/lyricslop/collections/taste-profile.ts`.
- Add `apps/web/src/lyricslop/collections/evaluation-schema.ts`.
- Add `apps/web/src/lyricslop/collections/scoring.ts`.
- Add `apps/web/src/lyricslop/collections/query-refinement.ts`.
- Add focused tests beside each module.

### Work

1. Analyze each reference video once per run and synthesize a frozen taste
   profile covering subjects, setting, composition, motion, light, palette,
   texture and exclusions.
2. Prompt Qwen with the frozen brief, taste profile and complete candidate
   analysis video. Require evidence for text, watermark, slideshow, crop,
   motion and aesthetic judgments.
3. Calculate technical Quality locally from media inspection; do not allow
   Qwen to overwrite objective format facts.
4. Calculate Clean and Taste from validated Qwen evidence.
5. Calculate Trend from Monid metrics using per-platform, age-aware percentile
   normalization. Missing metrics return `null` and lower Confidence.
6. Apply only the approved hard gates. Keep Taste and Trend as ranking
   dimensions.
7. Implement priority-specific final ranking without hiding component scores.
8. Generate the next round's bounded query set from rejection categories and
   the taste profile through a normal, schema-validated Qwen request.

### Acceptance

- The current failure where unknown metadata becomes `0% Quality` is
  impossible.
- The same fixture receives deterministic gates and ranking.
- Cross-platform raw view totals are never compared directly.
- Query refinement cannot change platforms, filters or target count.

## Phase 5 — durable three-round run orchestrator

### Files

- Replace `apps/web/src/lyricslop/collections/codex-scout-bridge.ts` with
  `apps/web/src/lyricslop/collections/scout-run-store.ts`.
- Add `apps/web/src/lyricslop/collections/scout-runner.ts`.
- Add `apps/web/src/lyricslop/collections/scout-queue.ts`.
- Migrate routes under
  `apps/web/src/app/api/lyricslop/scout/requests/` to run-oriented handlers,
  retaining compatibility redirects or adapters where required.
- Add `apps/web/src/app/api/lyricslop/scout/runs/route.ts`.
- Add
  `apps/web/src/app/api/lyricslop/scout/runs/[run_id]/route.ts`.
- Add
  `apps/web/src/app/api/lyricslop/scout/runs/[run_id]/continue/route.ts`.

### Work

1. Persist run state outside the repo under the existing Lyricslop Application
   Support root. Save after every paid or non-repeatable stage.
2. Start runs asynchronously so the creation route returns immediately and the
   browser can poll real progress.
3. Process at most three internal rounds. Round one over-fetches relative to
   the target; later rounds search only for the remaining qualified count.
4. Continue when one candidate or platform fails. Record an inspectable reason
   without exposing secrets.
5. Deduplicate against all current and prior Collection runs before expensive
   Qwen evaluation.
6. Mark the run `ready` when the target is met or `needs_more` after round
   three. `Continue scouting` creates a bounded continuation linked to the
   preceding run.
7. Rehydrate interrupted runs from the last persisted safe stage on local
   server restart and do not repeat completed model calls.
8. Track counts, model version, schema version, Monid run identifiers and
   available usage/cost metadata in the activity trail.

### Acceptance

- A target of 10–30 is honored without lowering gates.
- No visible run exceeds three internal rounds.
- Restarting the server preserves progress and qualified candidates.
- One failed source does not block other candidates.

## Phase 6 — Collection workspace

### Files

- Update
  `apps/web/src/lyricslop/collections/collection-workspace.tsx`.
- Add `apps/web/src/lyricslop/collections/scout-run-panel.tsx`.
- Add `apps/web/src/lyricslop/collections/candidate-card.tsx`.
- Add `apps/web/src/lyricslop/collections/rejected-candidates.tsx`.
- Add `apps/web/src/lyricslop/collections/run-history.tsx`.

### Work

1. Add a compact 10–30 target-count control to the brief and freeze its value
   into each run.
2. Rename all `Codex scout` language to `Agent scout` or `Qwen scout`; do not
   imply Codex performed an evaluation.
3. Replace the synchronous start button with create-and-poll behavior. Show
   round, discovery, enrichment, download, evaluation, rejection and qualified
   counts as they change.
4. Merge completed run candidates into the Collection instead of replacing
   the existing shortlist.
5. Keep the desktop four-column 9:16 grid. Show Taste, Trend, Clean, Quality
   and Confidence with `—` for unknown values.
6. Add run and platform provenance plus concise Qwen and Monid evidence.
7. Keep rejected candidates collapsed by default with their exact hard-gate
   reason.
8. Add run history and `Continue scouting` for `needs_more`.
9. Preserve explicit artist Approve/Reject, rights confirmation and serial
   batch rendering.

### Acceptance

- A candidate cannot flash into the shortlist before evaluation completes.
- Multiple runs append without dropping artist decisions.
- The artist can see why a candidate ranked, failed or lacks a Trend score.
- Existing approved candidates still render through the unchanged batch gate.

## Phase 7 — verification and live calibration

### Automated tests

- Unit-test migrations, run transitions, URL canonicalization, visual
  fingerprinting, score nullability, platform normalization and hard gates.
- Fixture-test Monid mappings and Qwen JSON validation.
- Integration-test a three-round orchestrator with mocked providers,
  downloader and restart recovery.
- UI-test target selection, progress, four-column cards, rejected disclosure,
  run history, merge semantics and `Continue scouting`.
- E2E with mocks: configure 20 → two discovery rounds → Qwen evaluations → 20
  qualified cards → artist approval → rights gate → serial batch.

### Live calibration

1. Run one 10-result Collection against the current reference set.
2. Review TikTok, Instagram and YouTube false positives separately.
3. Record artist verdicts for text/watermark, visual fit and top-three ranking.
4. Tune prompts and thresholds against those verdicts without changing score
   definitions.
5. Repeat at 20 and 30 targets and record provider cost, latency, retry rate
   and three-round completion rate.

### Release gate

- Run focused collection tests and the production web build.
- Verify loopback APIs with HTTP checks.
- Do not use full-repo lint as the only success gate; existing unrelated lint
  debt must be reported separately.
- Do not enable the live Qwen path without a local `OPENROUTER_API_KEY`.
- Do not claim quality improvement until the live calibration shows fewer
  text/watermark false positives and the artist's preferred clips rank near
  the top.
