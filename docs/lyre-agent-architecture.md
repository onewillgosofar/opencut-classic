# Lyre: Agent-Operated Lyric Video System

## Overview

Lyre is the agent-operated rebuild of Lyricslop, designed for the workflow where:
- **Kirly** (manager agent) orchestrates the entire pipeline
- **Lyre agents** build templates programmatically
- **Nico (SWIN)** only interacts with a single GUI: the **Lyric Look Editor**

OpenCut timeline, Template mode, and Remotion Studio are **no longer** part of the artist's workflow.

## Architecture Decision

The core architectural change is moving from **OpenCut project state** to a **LyricDocument** as the single source of truth.

### Old (OpenCut-based):
```
OpenCut Editor → Template Mode → Lock Manifest → Remotion Render
```
**Problem**: Artist had to click through the full OpenCut timeline UI.

### New (Agent-operated):
```
Agent API → LyricDocument → Look Editor (human) → Remotion Render
```
**Solution**: Agent handles transcription, alignment, and rendering. Human only edits the look.

## Core Concepts

### 1. LyricDocument

The immutable input for Remotion rendering. Replaces the OpenCut project + template manifest.

**Schema** (`apps/web/src/lyricslop/lyre/contracts.ts`):
```typescript
interface LyricDocument {
  version: number;
  id: string;
  song: SongMetadata;       // Name, duration, audio reference
  words: TimedWord[];       // Transcribed/aligned words with timings
  look: LyricLook;          // How lyrics appear (font, size, outline, etc.)
  dimensions: { width, height };
  fps: number;
  createdAt: string;
  updatedAt: string;
}
```

### 2. LyricLook

The **only** human-facing settings. Nico controls:
- Font family (TikTok Sans, Arial, Inter, Georgia)
- Font size (1-30)
- Outline width (black outline only)
- Display mode: words at once (1-12) or full line
- Text case: normal, lowercase, uppercase
- Show/hide punctuation

**Default preset**: TikTok Sans, white text, black outline (1px), 1 word at a time.

### 3. Agent Workflow

```
1. POST /api/lyre/documents
   - Upload MP3
   - ElevenLabs transcribes → returns LyricDocument with timed words

2. (Optional) Correct lyrics via agent
   - Agent edits the `words` array with corrected text

3. POST /api/lyre/documents/:id/align
   - Force-align corrected lyrics
   - ElevenLabs re-times but NEVER rewrites artist text

4. (Optional) Nico opens Look Editor
   - Browser: /lyre/:id/look
   - Adjusts font, size, outline, display mode
   - Changes saved to IndexedDB

5. POST /api/lyre/render
   - Agent sends LyricDocument + audio file + footage
   - Remotion renders vertical promo (1080x1920, 30fps)
   - Returns job ID for polling

6. GET /api/lyre/render/:jobId
   - Poll render status

7. GET /api/lyre/render/:jobId/output
   - Download finished MP4
```

## File Structure

```
apps/web/src/lyricslop/lyre/
├── contracts.ts              # Core schemas (LyricDocument, LyricLook, etc.)
├── storage.ts                # IndexedDB storage for documents
├── look-editor.tsx           # Human GUI: Look Editor component
├── render-server.ts          # Server-side render logic
├── remotion-composition.tsx  # Remotion composition for rendering
├── remotion-root.tsx         # Remotion entry root
└── remotion-index.ts         # Remotion registration

apps/web/src/app/
├── lyre/
│   ├── page.tsx              # Document list (human UI)
│   └── [id]/look/page.tsx    # Look Editor page (human UI)
└── api/lyre/
    ├── documents/route.ts             # POST: Create document
    ├── documents/[id]/route.ts        # PATCH: Update document
    ├── documents/[id]/align/route.ts  # POST: Force-align lyrics
    └── render/
        ├── route.ts                           # POST: Create render job
        ├── [jobId]/route.ts                   # GET: Job status
        ├── [jobId]/output/route.ts            # GET: Download output
        └── [jobId]/asset/[asset]/route.ts     # GET: Serve assets
```

## Operator vs Agent Responsibilities

### Operator (Nico) — Human Tasks
- **Look Editor ONLY**: Adjust font, size, outline, display grouping
- Optional: Review transcribed lyrics (chat with agent to correct)
- Optional: Approve final render

### Agent (Kirly/Lyre) — Automated Tasks
- Import MP3 and transcribe via ElevenLabs
- Correct lyric text if needed (ASR errors, slang)
- Force-align timings after corrections
- Select footage (from Yoinks, collections, or brief)
- Submit render jobs
- Deliver final MP4

## Key Preservation Decisions

### Kept from Old System
- ✅ ElevenLabs transcription/alignment API routes (`/api/lyrics/transcribe`, `/api/lyrics/align`)
- ✅ Force-alignment contract: corrected text is never clobbered
- ✅ Remotion as the real renderer (1080x1920 vertical, 30fps)
- ✅ Local-first: IndexedDB storage, no artist media in git
- ✅ Footage slot concept: one replaceable video, locked lyrics/audio/look

### Removed/Replaced
- ❌ OpenCut timeline editor (agent-operated API replaces it)
- ❌ Template mode sheet (LyricDocument replaces template manifest)
- ❌ Song library IndexedDB (replaced by Lyre document storage)
- ❌ Lyrics style panel inside OpenCut (extracted to standalone Look Editor)

### Security & Secrets
- ElevenLabs API key stays server-side (already in macOS Keychain for local dev: `lyricslop.elevenlabs` / account `nico`)
- No secrets in git
- Song/library data stays client-side (IndexedDB)

## Agent API Reference

### Create Document
```bash
POST /api/lyre/documents
Content-Type: multipart/form-data

file: <audio.mp3>
name: "Song Name" (optional)

Response:
{
  "document": { /* LyricDocument */ },
  "transcription": { words, text, provider: "elevenlabs" }
}
```

### Align Corrected Lyrics
```bash
POST /api/lyre/documents/:id/align
Content-Type: multipart/form-data

file: <audio.mp3>
text: "corrected lyrics as space-separated words"

Response:
{
  "id": "...",
  "alignment": { words: [/* TimedWord[] */] },
  "updatedAt": "..."
}
```

### Render Video
```bash
POST /api/lyre/render
Content-Type: multipart/form-data

document: '{"version":1,"id":"...","song":{...},"words":[...],"look":{...}}'
audio: <audio.mp3>
footage: <video.mp4> OR footageUrl: "https://..."

Response:
{
  "job": {
    "id": "...",
    "status": "queued",
    "progress": 0,
    "message": "..."
  }
}
```

### Poll Render Status
```bash
GET /api/lyre/render/:jobId

Response:
{
  "job": {
    "id": "...",
    "status": "completed",
    "progress": 1,
    "message": "Your video is ready",
    "outputUrl": "/api/lyre/render/:jobId/output"
  }
}
```

### Download Output
```bash
GET /api/lyre/render/:jobId/output

Response: video/mp4 binary
```

## Migration Path

This PR is a **vertical slice**, not a full rewrite. It adds the Lyre path alongside OpenCut:

1. **Lyre path** (`/lyre`, `/api/lyre/*`): Agent-operated, human edits look only
2. **OpenCut path** (`/editor`, `/projects`): Old Studio UI, still functional

Agents should use the Lyre path. Nico can use Look Editor or chat with agents to correct lyrics.

### Future Removal
Once the Lyre workflow is validated:
- The OpenCut timeline editor (`/editor/*`) can be archived
- Song library IndexedDB can be migrated to Lyre documents
- Template mode and Quick Create can be removed

For now, they coexist to reduce risk.

## Testing the Workflow

### Local Setup
```bash
bun install
bun run dev:web
```

### As an Agent
```bash
# 1. Create document
curl -X POST http://localhost:3000/api/lyre/documents \
  -F "file=@song.mp3" \
  -F "name=My Song"

# Response: { document: {...}, transcription: {...} }

# 2. (Optional) Align corrected lyrics
curl -X POST http://localhost:3000/api/lyre/documents/DOC_ID/align \
  -F "file=@song.mp3" \
  -F "text=corrected lyric words here"

# 3. Render
curl -X POST http://localhost:3000/api/lyre/render \
  -F 'document={"version":1,..."look":{...}}' \
  -F "audio=@song.mp3" \
  -F "footage=@video.mp4"

# Response: { job: { id: "...", status: "queued" } }

# 4. Poll status
curl http://localhost:3000/api/lyre/render/JOB_ID

# 5. Download
curl -O http://localhost:3000/api/lyre/render/JOB_ID/output
```

### As Nico (Human)
1. Open http://localhost:3000/lyre
2. Click "Edit Look" on a document
3. Adjust font, size, outline, display mode
4. Changes auto-save to IndexedDB
5. Agent can now render with the updated look

## Compatibility Note

The Remotion composition supports:
- Song audio + timed lyrics
- Font, size, color, outline
- Display grouping (words or lines)
- One looped footage slot
- Text case transformation
- Show/hide punctuation

**Not supported** (same as old system):
- Arbitrary OpenCut effects (masks, animations, extra overlays)
- Multiple footage clips
- Advanced timeline cuts (agents must trim audio before creating document)

The compatibility boundary is the **LyricDocument schema**. If a document validates, it's renderable.

## License

This fork preserves MIT attribution from OpenCut Classic. See [LICENSE](../LICENSE).
