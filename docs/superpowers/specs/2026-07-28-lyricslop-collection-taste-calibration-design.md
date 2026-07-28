# Lyricslop Collection Taste Calibration

Date: 2026-07-28
Status: Approved design
Scope: Lyricslop Collections scout v1

## Summary

Each Lyricslop Collection owns its own creative taste. An artist may therefore
keep multiple Collections for different visual directions without one
Collection silently influencing another.

Instead of asking a model to infer taste from one prompt and immediately
ranking search results, a new Collection begins with a short calibration loop:

1. the artist provides a rough creative direction and optional public
   references;
2. Lyricslop discovers a deliberately varied set of ten usable TikTok seeds;
3. the artist marks seeds as `This fits`, leaves them neutral, or explicitly
   marks them as `Not my taste`;
4. Qwen creates a structured Taste Profile from the positive and negative
   examples;
5. the artist confirms the profile;
6. the confirmed profile drives query generation, candidate evaluation and
   ranking for normal scout runs.

The active profile is frozen for normal scouting. Approvals and rejections do
not modify it silently. A deliberate `Refine taste` action creates a new,
versioned profile while prior runs retain the version they used.

## Product principles

1. The artist's visual selections are stronger evidence than a text prompt.
2. A Collection has exactly one active Taste Profile and may retain older
   profile versions.
3. Taste never transfers between Collections automatically.
4. No profile learns silently from ordinary shortlist actions.
5. Seed discovery emphasizes visual diversity rather than engagement rank.
6. Technical usability and aesthetic imperfection are separate concepts.
7. A requested result count never lowers the visual quality threshold.
8. The system explains which profile, provider evidence and gates produced
   every shortlisted clip.

## Collection ownership and versioning

A Taste Profile belongs to one Collection. The Collection stores:

- an active Taste Profile identifier;
- an ordered history of profile versions;
- the seed run and artist decisions that produced each version;
- normal scout runs with a frozen reference to their profile version.

Example:

- Collection A: `VHS Nightlife` -> active `Taste Profile v2`;
- Collection B: `Clean Fashion` -> active `Taste Profile v1`;
- Collection C: `Summer Camcorder` -> still awaiting calibration.

Normal runs in Collection A never use evidence from B or C. V1 deliberately
does not offer a global profile library, profile inheritance or automatic
cross-Collection learning. Those can be added later as explicit copy or
template actions.

Updating a profile creates a new immutable version. Old runs continue to show
the profile version that evaluated them, preserving reproducibility.

## Collection states

A Collection moves through these states:

`needs_calibration -> calibrating -> profile_review -> ready`

- `needs_calibration`: the Collection has a brief but no confirmed profile.
- `calibrating`: seed discovery is running or seed decisions are incomplete.
- `profile_review`: Qwen has generated a draft Taste Profile.
- `ready`: a confirmed profile can power normal scout runs.

Provider or media failures do not destroy seed decisions or the last confirmed
profile. A Collection with an older active profile may refine a draft while
remaining usable for normal runs.

## Phase 1: rough creative direction

The calibration form asks for:

- a short creative direction;
- zero to five optional public reference links;
- a seed platform.

TikTok is the v1 default and the only default-selected seed platform because it
has produced the strongest source pool for this workflow. Instagram Reels and
YouTube Shorts remain opt-in for later normal scout runs.

The rough direction is not called a Taste Profile. It is only the starting
brief used to produce a varied calibration pool.

## Phase 2: diverse seed discovery

Monid discovers a larger raw pool than the ten clips shown to the artist.
Lyricslop applies only source-integrity and configured clean-canvas gates
before seed selection:

- source is public and can be analyzed;
- media is a real, playable video;
- source is not corrupt or effectively static;
- prohibited burned-in captions or creator watermarks are absent;
- canonical URL and visual fingerprint are not already present.

The seed selector then chooses ten visually varied candidates. Engagement may
break ties but must not dominate selection. The selector should avoid showing
ten near-identical clips from one creator, motif, query or visual cluster.

The seed cards expose three states:

- `This fits`: positive evidence for the profile;
- neutral: ignored by profile generation;
- `Not my taste`: explicit negative evidence.

Unselected seeds remain neutral. They are never interpreted as rejection. A
profile draft requires at least three positive seeds. Negative seeds are
optional but improve exclusion rules.

If source failures leave fewer than ten usable seeds after the bounded search,
the run preserves its results and offers `Find more seeds`. It does not fill
the grid with known low-quality material.

## Phase 3: structured Taste Profile

Qwen receives:

- the rough creative direction;
- optional artist-supplied reference videos;
- the selected positive seed videos;
- explicit negative seed videos.

It returns schema-validated Taste DNA rather than an unrestricted essay:

- subjects and recurring motifs;
- settings and situations;
- emotional tone and energy;
- composition and subject scale;
- camera movement and edit rhythm;
- lighting and palette;
- texture, era and capture medium;
- framing treatment inside the social canvas;
- desired imperfections;
- disallowed visual elements;
- positive search concepts;
- negative search concepts;
- a short artist-readable summary.

Positive and negative evidence remain separate. Negative examples teach what
to avoid; they do not define the positive direction by inversion.

The artist reviews the summary before activation. V1 permits editing the
artist-readable traits and exclusions, but the original model output and seed
provenance remain attached for auditability.

## Canvas, source framing and aesthetic traits

The evaluator must not confuse the published social canvas with the framing of
the image inside it.

Lyricslop records separately:

- `canvas`: the actual source video dimensions, normally 9:16;
- `content frame`: the meaningful picture region inside that canvas, such as
  centered 4:3 footage;
- `framing treatment`: letterbox, pillarbox, border, collage or full bleed;
- `aesthetic traits`: VHS noise, grain, blur, low resolution, overexposure,
  handheld shake and similar intentional qualities.

A 9:16 TikTok containing a 4:3 camcorder image is therefore still a valid
vertical source. Letterboxing, low resolution or VHS texture do not reduce
Source Integrity merely because they are imperfect. They improve Taste Fit
when they match the confirmed profile.

Burned-in subtitles, meme headlines, creator watermarks and unrelated logos
remain separate clean-canvas risks. Environmental text naturally present in a
scene may be reported without automatically failing the clip.

## Phase 4: profile-driven query planning

The confirmed Taste Profile becomes an input to discovery, not merely a
post-search scoring prompt.

A deterministic Query Planner produces several platform-specific search
directions from the profile:

- subject and setting queries;
- camera and capture-medium queries;
- mood and lighting queries;
- era and texture queries;
- related creator, caption and hashtag concepts where provider data supports
  them.

Each internal search round uses different directions and records them in run
history. Generic suffixes such as `clean vertical no watermark` are filters,
not substitutes for profile-derived queries.

Rejection statistics may change the next round's query mix, but they do not
mutate the active Taste Profile.

## Phase 5: layered candidate evaluation

Normal scouting uses independent stages:

### 1. Source Integrity

Local inspection verifies that the source is public, downloadable for
analysis, playable, long enough and technically usable. Aspect ratio alone
does not reject internal 4:3 content inside a 9:16 source.

### 2. Clean-canvas inspection

A dedicated visual pass checks representative higher-resolution frames across
the complete clip for:

- burned-in captions and title cards;
- creator or platform watermarks;
- distracting overlays and logos;
- slideshow or near-static content.

This pass is separate from taste judgment so a strong aesthetic match cannot
hide an overlay failure.

### 3. Taste evaluation

Qwen evaluates the complete bounded video against the exact active profile
version. It scores visual fit and reports matched and conflicting traits with
evidence.

### 4. Trend enrichment

Monid supplies available platform engagement metadata. Trend is normalized by
platform and publication age. Missing engagement remains unknown rather than
becoming `0%`.

### 5. Qualification and ranking

V1 defaults:

- Clean score must be at least 90;
- Taste score must be at least 70;
- combined evaluator Confidence must be at least 70;
- all hard Source Integrity gates must pass.

Trend can reorder qualified results but can never rescue a Taste or Clean
failure. The requested target count remains a goal, not permission to relax
thresholds.

Uncertain or contradictory clean-canvas results receive one stricter review
pass. Persisting uncertainty rejects the candidate from the primary shortlist
while retaining the evidence in the rejected area.

## Phase 6: controlled refinement

Normal shortlist actions continue to mean:

- `Approve`: use this candidate for the Collection;
- `Reject`: do not use this candidate.

These actions are recorded as potential future profile evidence but do not
change the active profile.

When enough new explicit signals exist, Lyricslop may show:

`New taste signals available · Refine profile`

Starting refinement lets the artist choose which approved and rejected clips
become training evidence. Qwen creates a new draft, the artist reviews it and
activation creates the next immutable profile version.

There is no background retraining, automatic drift or destructive replacement
of historical profiles in v1.

## User experience

The Collection workspace shows one primary phase at a time:

1. **Calibrate taste**
   - rough direction and references;
   - seed-search progress;
   - ten seed cards with the three artist decisions.
2. **Review Taste DNA**
   - compact structured summary;
   - positive traits, negative traits and framing preferences;
   - confirm or return to seed selection.
3. **Scout content**
   - target count and optional platform selection;
   - profile version used by the run;
   - four 9:16 cards per desktop row;
   - Taste, Trend, Clean, Source Integrity and Confidence provenance.

The active profile is always visible by name and version. `Edit taste` begins
an explicit refinement flow rather than editing an active profile in place.

## Persistence and interfaces

The local contracts add:

- `TasteProfileVersion`;
- `TasteProfileTraits`;
- `TasteCalibrationRun`;
- `SeedCandidate`;
- `SeedDecision`;
- `ProfileQueryPlan`;
- `profileVersionId` on normal scout runs and evaluated candidates.

The Collection adds:

- `activeTasteProfileId`;
- `tasteProfiles`;
- `tasteCalibrationRuns`;
- a lifecycle state compatible with existing Collections.

Provider boundaries remain explicit:

- Monid discovers and enriches public candidates;
- the local worker downloads and inspects bounded media;
- OpenRouter/Qwen produces structured visual analysis;
- Lyricslop owns orchestration, thresholds, versioning, ranking and
  persistence.

The OpenRouter Agent SDK remains unnecessary for v1 because the application
owns the bounded loop and tool order.

## Existing Collection migration

Existing Collections, candidates, approvals, rejections and batch history are
preserved.

An existing Collection without a versioned profile becomes
`needs_calibration`. Its current brief and reference links prefill the
calibration form. Existing candidate cards may be offered as optional seed
material, but Lyricslop does not automatically treat old qualification as
artist taste approval.

Existing runs remain viewable as legacy runs with unknown profile version.

## Failure and cost behavior

- Seed and normal scout progress survives browser reload.
- One candidate failure does not fail a run.
- Provider setup failures show a concrete local configuration message.
- Invalid model JSON receives one bounded repair attempt.
- Downloaded analysis media is temporary and removed after persisted evidence.
- Canonical URLs and visual fingerprints prevent repeated paid evaluation.
- Qwen deeply analyzes only candidates that survive local and clean-canvas
  preparation.
- A server restart resumes from the last persisted stage without repeating
  completed paid calls where evidence already exists.

## Testing

### Unit tests

- Collection ownership prevents cross-Collection profile leakage.
- Profile activation creates immutable, sequential versions.
- Neutral seeds contribute no positive or negative evidence.
- Profile generation requires at least three positive seeds.
- Query plans use structured profile traits rather than only the raw brief.
- Internal 4:3 content inside a 9:16 canvas is not a technical failure.
- Trend cannot qualify a candidate below Taste or Clean thresholds.
- Unknown scores remain unknown rather than becoming zero.

### Integration tests

- Monid seed discovery produces a deduplicated, diverse ten-card set.
- Qwen maps positive and negative seed fixtures to the validated profile
  schema.
- Layered inspection rejects captioned and watermarked fixtures while
  preserving intentional letterboxing and VHS texture.
- Refinement creates `v2` without changing runs frozen to `v1`.
- Existing Collections migrate without losing artist decisions or batches.

### End-to-end test

`Create Collection -> enter direction -> find seeds -> select positive and
negative examples -> confirm Taste Profile v1 -> run TikTok scout -> review
qualified shortlist -> refine to v2`

The test verifies profile provenance, quality gates, four-column 9:16 cards,
reload recovery and isolation between two Collections with different tastes.

## Acceptance criteria

- Every ready Collection has exactly one active Taste Profile version.
- Multiple Collections can hold unrelated active profiles.
- Seed discovery shows ten visually varied, technically usable TikTok clips.
- Unselected seeds remain neutral; only explicit rejection becomes negative
  evidence.
- No normal scout run starts without a confirmed profile.
- Normal queries demonstrably derive from the active profile.
- The evaluator distinguishes outer 9:16 canvas from internal 4:3 content.
- Intentional low-resolution and letterboxing can be positive taste traits.
- Captioned, watermarked or technically broken candidates do not enter the
  primary shortlist.
- Normal approvals and rejections never mutate the profile silently.
- Historical runs retain their exact profile version.

## Deferred

- Global artist-level Taste Profile library;
- copying or sharing profiles between Collections;
- automatic cross-Collection learning;
- background profile mutation;
- provider/model comparison UI;
- online training or fine-tuning;
- automatic publishing.
