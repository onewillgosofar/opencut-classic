# Lyre Module

Agent-operated lyric video system. This module contains:

- **contracts.ts**: Core schemas (LyricDocument, LyricLook, etc.)
- **storage.ts**: IndexedDB client-side storage
- **look-editor.tsx**: Human GUI component
- **render-server.ts**: Server-side rendering logic
- **remotion-*.tsx**: Remotion composition

## For Agents

See [docs/lyre-agent-architecture.md](../../../docs/lyre-agent-architecture.md) for the complete API reference.

### Quick API Reference

```typescript
// 1. Create document
POST /api/lyre/documents
FormData: { file: File, name?: string }
→ { document: LyricDocument, transcription: TranscriptionResult }

// 2. Align corrected lyrics
POST /api/lyre/documents/:id/align
FormData: { file: File, text: string }
→ { id, alignment: AlignmentResult, updatedAt }

// 3. Render
POST /api/lyre/render
FormData: { 
  document: string (JSON),
  audio: File,
  footage?: File,
  footageUrl?: string
}
→ { job: LyreRenderJob }

// 4. Poll status
GET /api/lyre/render/:jobId
→ { job: LyreRenderJob }

// 5. Download
GET /api/lyre/render/:jobId/output
→ video/mp4 binary
```

## For Nico (Human)

1. Go to http://localhost:3000/lyre
2. Click "Edit Look" on any document
3. Adjust font, size, outline, display mode
4. Changes auto-save

## Architecture

```
Agent → API → LyricDocument → Look Editor (human) → Remotion → MP4
```

No OpenCut timeline involved.
