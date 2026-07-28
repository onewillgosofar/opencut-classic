# Lyricslop Collections: Public Social Scout and Local Batch Rendering

## Status

Implemented initial local slice on 2026-07-27. The persisted collection
workspace, approval gate and serial local batch queue are in the app. The
normal V1 scout is now a local Codex + Monid bridge: Codex owns discovery and
visual evaluation, while the browser remains the local artist-review surface.
It needs a live Monid provider quality evaluation before it becomes routine.
See
[`docs/lyricslop-collections.md`](../../lyricslop-collections.md) for the
current implementation boundary and next test.

## Goal

Let an artist turn one locked Lyricslop template into 10–30 locally rendered
videos without losing control of taste, source choice or render state.

The flow is deliberately artist-led:

1. The artist creates a collection with one locked template.
2. The artist supplies 2–5 public reference-video links and a free-text
   creative brief.
3. An agent researches public TikTok, Instagram Reels and YouTube Shorts by
   default, ranks candidate clips, and explains its decisions.
4. The artist explicitly approves individual clips.
5. The artist accepts a rights/responsibility confirmation immediately before
   the selected clips are downloaded.
6. Each approved clip becomes one independent local render job.

## Product Principles

- A collection has exactly one locked template in V1.
- Public social clips are candidate sources only; an owned/licensed footage
  library is a future source adapter.
- The agent can recommend but never approves a clip, downloads a clip, changes
  a template, starts a batch or publishes content silently.
- The artist sees vertical 9:16 candidate previews in a three-column grid.
- Batch size equals the number of artist-approved clips. There is no automatic
  "best 20" picker in V1.
- The renderer remains local on the Mac. Stock audio is muted; short footage is
  looped; the locked template duration is authoritative.

## Collection Workspace

The collection workspace is one screen rather than separate setup and results
pages.

### Left: Collection Brief

- Collection name.
- One locked Lyricslop template.
- Platform multi-select: TikTok, Instagram Reels and YouTube Shorts, all on by
  default.
- Two to five reference-video URLs.
- Free-text creative brief, for example desired mood, subject, camera energy,
  exclusions and use case.
- Hard filters: 9:16, no on-screen text, no detected watermark, minimum usable
  resolution, public source.
- `Scout priority` selector:
  - `Visual taste` (default): rank primarily on reference and brief similarity.
  - `Balanced`: give visual fit and platform/context signals similar weight.
  - `Trend / performance`: use recency and public engagement as a stronger
    tiebreaker, never as an override of hard filters.

### Right: Agent Shortlist

- 9:16 cards in a three-column responsive grid.
- Each card includes preview material, platform, duration, hard-filter result,
  visual-fit score, trend/context score, source link and actions: Approve,
  Reject, Why.
- `Why` exposes the evidence behind the score: reference similarity, sampled
  visual characteristics, text/watermark detection, format/duration, source
  availability and duplicate detection.
- Approve/reject feedback is scoped to this collection. It refines subsequent
  scout runs for that collection but never mutates a global taste profile.

## Scout Architecture

### Provider Boundary

The app owns a stable `ScoutProvider` interface. Monid is a viable adapter
candidate because it can discover, inspect and execute public-data tools at
runtime, but no Monid endpoint shape or pricing is embedded in the collection
model. Each run records the concrete provider and endpoint used.

The provider returns research candidates, not downloaded media:

```ts
type ScoutCandidate = {
  id: string;
  collectionId: string;
  platform: "tiktok" | "instagram" | "youtube";
  sourceUrl: string;
  creatorHandle?: string;
  sourcePublishedAt?: string;
  durationMs?: number;
  width?: number;
  height?: number;
  previewUrl?: string;
  scoutRunId: string;
  status: "candidate" | "approved" | "rejected" | "unavailable";
  scores: {
    visualFit?: number;
    trendContext?: number;
    technicalQuality?: number;
  };
  evidence: CandidateEvidence[];
};

type CandidateEvidence = {
  kind: "format" | "overlay" | "watermark" | "visual_match" | "trend" | "duplicate" | "availability";
  result: "pass" | "warning" | "fail" | "informational";
  summary: string;
  confidence?: number;
};
```

### Ranking Pipeline

1. Discover public candidates across the collection's selected platforms.
2. Deduplicate source URLs and obvious visual duplicates.
3. Apply hard technical checks: vertical format, duration, resolution,
   availability, overlay-text and watermark signals.
4. Extract a compact visual representation from reference clips and candidates:
   sampled frames plus a motion summary. Compare lighting, palette, texture,
   camera energy, subject distance, composition and overlay presence.
5. Compute visible scores based on the selected priority. Hard rejects never
   re-enter through a high visual or trend score.
6. Return a ranked shortlist with evidence; no download occurs at this stage.

Scores are recommendations, not statements of fact. Detection may be wrong, so
the source link and preview always remain available to the artist.

## Rights and Source Gate

Immediately before `Download N selected clips`, the batch action remains
disabled until the artist checks:

> I confirm that I have the required rights, consents or other permissions for
> all selected clips to download, edit, combine with music and publish them. I
> use Lyricslop in accordance with applicable law and the rules of each platform.

Supporting text:

> Lyricslop does not check usage rights and does not grant a license. You are
> responsible for third-party content; Lyricslop's liability is limited only to
> the extent permitted by law.

The implementation must preserve the confirmation timestamp, collection ID and
candidate IDs with the batch record. The product should receive legal review
before an external launch; this confirmation is a user acknowledgement, not a
complete legal shield.

## Batch Queue

### Batch Record

```ts
type CollectionBatch = {
  id: string;
  collectionId: string;
  templateId: string;
  candidateIds: string[];
  rightsConfirmedAt: string;
  status: "queued" | "running" | "completed" | "completed_with_errors";
};
```

Each candidate yields one independent job:

```ts
type BatchRenderJob = {
  id: string;
  batchId: string;
  candidateId: string;
  status:
    | "queued"
    | "downloading"
    | "preparing"
    | "rendering"
    | "completed"
    | "failed"
    | "cancelled";
  progress?: number;
  sourceError?: string;
  outputPath?: string;
};
```

### V1 Execution Rules

- Runs sequentially: one download/preparation/render job at a time.
- A failure only affects the associated job. Remaining jobs continue.
- Retry uses the recorded candidate source and the same immutable template.
- The collection retains the original source URL, approval/rejection, provider
  evidence and job history.
- Successful outputs expose inline playback and individual MP4 downloads.
- Batch ZIP export, parallel rendering, a scheduler and auto-posting are out of
  scope.

## Integration With Existing Lyricslop

- Reuse locked templates and the current local Remotion worker.
- Reuse the existing public-link/upload render preparation logic where media is
  available.
- Keep the new collection/batch store separate from song, project and template
  stores. A collection references a template ID but never duplicates or edits
  its immutable snapshot.
- Use a dedicated download adapter rather than relying on the interactive
  Yoinks CLI. It must receive URLs as arguments without shell interpolation,
  report a per-job failure and only process public content the artist chose.

## Out of Scope

- Owned/licensed footage libraries.
- Automatic artist approval or automatic rights assessment.
- Autonomous publishing.
- Multiple templates in one collection.
- A free-form weight slider for scout scoring.
- Auto-selection of a target number of clips.
- Batch ZIP export, concurrent rendering, reframing or visual effects.

## Acceptance Criteria

1. An artist can create a collection with one locked template, reference links,
   prompt, selected platforms and priority mode.
2. The scout returns public candidate URLs as 9:16 cards in three columns,
   with inspectable technical, visual and context evidence.
3. A candidate must be explicitly approved to enter the source pool.
4. The download action stays disabled until the collection's rights confirmation
   is accepted and stored.
5. Creating a batch produces exactly one job per approved candidate.
6. Jobs run sequentially, are durable across a UI reload and can fail/retry
   independently.
7. Completed jobs render the immutable template with muted, looped footage and
   offer their MP4 locally.
