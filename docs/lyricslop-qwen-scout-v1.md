# Lyricslop Qwen Scout V1

## Status

Approved product design as of 2026-07-28. This document defines the next
Collection-scout iteration. It does not describe the current implementation
and does not authorize autonomous publishing or downloading without artist
approval.

## Objective

One Collection combines one immutable Lyricslop template with a repeatable
creative direction. An artist can run the scout more than once to build a
larger pool of suitable public social clips.

For each visible scout run, the artist chooses a target of 10 to 30 final
videos. A result may enter the Agent Shortlist only after:

1. Monid has discovered the public source;
2. the available platform and engagement data has been collected;
3. the real video has been inspected by Qwen3.7 Flash through OpenRouter; and
4. hard technical and visual exclusions have passed.

The requested target is a goal, not a request to weaken the quality bar. A run
may perform up to three internal discovery rounds. If it still has fewer than
the requested number, it pauses with its qualified results and offers a
deliberate `Continue scouting` action.

## Product flow

### Configure a run

The Collection brief stays reusable, but each run freezes its own copy of:

- target result count from 10 to 30;
- creative direction;
- two to five public reference-video URLs;
- selected platforms: TikTok, Instagram Reels and YouTube Shorts;
- ranking priority: `Visual taste`, `Balanced` or `Trend-performance`;
- hard filters such as public availability, vertical suitability, no
  burned-in text and no watermark.

Every platform remains selected by default. New runs append to the Collection
instead of replacing prior results.

### Build the taste profile

Reference videos are downloaded as temporary, muted analysis copies and
inspected by Qwen before candidate ranking begins. The output is a structured
run-level taste profile:

- subjects and settings;
- composition and framing;
- camera energy and movement;
- lighting, palette and texture;
- desired emotional tone;
- explicit positive and negative visual traits.

The creative brief remains authoritative. Reference analysis enriches it but
does not invent a conflicting direction.

### Internal round

Each internal round has fixed stages:

1. **Discover** — Monid searches the selected platforms using the current
   query set.
2. **Enrich** — Monid search output and, when required, platform detail calls
   add publication time, views, likes, comments, shares, creator and source
   metadata.
3. **Prepare** — the local worker validates the public URL, downloads the
   video and creates a bounded, muted analysis copy.
4. **Evaluate** — Qwen3.7 Flash receives the actual video, frozen brief and
   taste profile and returns validated JSON.
5. **Score** — Lyricslop combines model evidence, technical inspection and
   platform-normalized engagement.
6. **Deduplicate** — canonical source URLs and a visual fingerprint prevent
   duplicate sources and reuploads across the complete Collection.
7. **Select** — only fully evaluated candidates above the quality gates enter
   the visible shortlist.

If the run is short of its target, Lyricslop creates a new query set from the
round's rejection reasons and repeats the fixed pipeline. This is a
deterministic application loop, not an OpenRouter Agent SDK loop.

## Model boundary

Qwen3.7 Flash is a video evaluator accessed through the standard OpenRouter
API. It is not an autonomous agent in V1.

Lyricslop owns:

- Monid tool selection and execution;
- retries, budgets and the three-round stop;
- video preparation and cleanup;
- schema validation;
- score calculation;
- deduplication;
- persistence and UI progress.

Qwen owns:

- visual similarity to the brief and references;
- subject, setting, light, palette, framing and camera-motion assessment;
- burned-in text, subtitle, logo and watermark risk;
- static-image or slideshow detection;
- motion and loop suitability for lyric-footage use;
- a concise explanation with evidence and confidence.

The OpenRouter Agent SDK is deliberately deferred. It becomes relevant only
when the product should let the model decide which tools to call and when to
continue searching without a fixed application loop.

## Scores and gates

The UI must not present one ambiguous `Quality` number. Score provenance is
explicit:

- **Taste** — Qwen's brief and reference fit.
- **Trend** — platform- and age-normalized Monid engagement data.
- **Clean** — Qwen's confidence that no disallowed text, subtitles,
  watermark or distracting logo is visible.
- **Quality** — local media inspection: playable video, resolution, aspect,
  duration, motion and crop suitability.
- **Confidence** — completeness and reliability of the combined evidence.

Unknown data is displayed as `—`; it is never converted to `0%`.

Hard exclusions are limited to:

- source is not a public, downloadable video;
- video is corrupted, effectively static or an unsuitable slideshow;
- framing cannot support the locked vertical template without destructive
  cropping;
- burned-in text, subtitles or a watermark violate the run filters;
- media does not meet the configured technical floor.

Taste and trend are ranking inputs, not silent hard exclusions. The artist can
inspect rejected candidates and their reasons.

The final ranking weights depend on the chosen priority. Trend normalization
must happen within platform and account for publication age before results
from different platforms are combined.

## Run and Collection behavior

Each visible run records:

- frozen run configuration and generated search queries;
- up to three internal rounds;
- provider calls and their non-secret identifiers;
- candidate counts at every stage;
- model identifier and evaluation-schema version;
- estimated provider usage and cost when available;
- accepted, rejected, duplicate and failed candidates;
- completion, pause or failure reason.

The Collection stores qualified candidates from every run. Applying a new run
merges rather than replaces results. Artist `Approve` and `Reject` remain
separate from agent qualification and are still required before the batch
download gate.

After three rounds:

- `ready` means the requested target was reached;
- `needs_more` means the run preserved all qualified results but did not reach
  the target;
- `Continue scouting` creates another bounded continuation using prior
  rejection evidence and Collection-wide deduplication.

## UI behavior

The brief area adds a compact target-count control. The activity panel shows
real stages rather than generic loading:

- `Round 1 of 3 · discovering`;
- `42 sources found · 31 enriched`;
- `18 of 31 videos evaluated`;
- `9 rejected for text or watermark`;
- `12 of 20 qualified`.

Only qualified candidates appear in the primary four-column Agent Shortlist.
Each 9:16 card shows its run, platform, preview, Taste, Trend, Clean, Quality,
Confidence and a concise explanation. A collapsed rejected area exposes
failed gates and evaluator evidence without polluting the main shortlist.

Run history remains visible inside the Collection so the artist can compare
or continue previous runs.

## Local media and credential rules

- `OPENROUTER_API_KEY` and Monid credentials remain server-side and untracked.
- Browser responses never contain credentials or raw provider payloads.
- OpenRouter receives a bounded analysis copy, the creative brief and public
  references; it does not receive artist song audio or template media.
- Temporary candidate and reference videos are removed after their evaluation
  result and deduplication fingerprint are persisted.
- The scout accepts only public HTTP(S) sources and does not bypass login,
  private-account or platform-access controls.
- Batch download remains a later, explicit artist action behind the existing
  rights acknowledgement.

## Failure behavior

- One candidate failure does not fail the round.
- A platform failure is visible and the other selected platforms continue.
- Invalid Qwen output is rejected by schema validation and may receive one
  bounded repair retry.
- Missing engagement data lowers Confidence and leaves Trend unknown.
- Missing OpenRouter or Monid configuration blocks the run with a setup
  message; Lyricslop does not simulate scores.
- A server restart can resume from the last persisted stage without repeating
  completed paid evaluation calls.

## Acceptance criteria

- A run can request any target from 10 through 30.
- No candidate appears in the shortlist before Monid enrichment and Qwen video
  evaluation finish.
- A run performs no more than three internal rounds.
- Duplicate URLs and visual reuploads do not consume the requested target.
- Missing values display as unknown rather than zero.
- TikTok, Instagram and YouTube engagement are normalized before comparison.
- Text, watermark and slideshow exclusions are supported by inspectable
  evidence.
- A paused run can continue without losing qualified prior results.
- Artist approval and the existing rights gate remain mandatory before batch
  download and rendering.
