# Lyre Agent Example Workflow

This document shows how an orchestrating agent (like Kirly) would use the Lyre API to create a lyric video.

## Prerequisites

- Lyre server running at http://localhost:3000
- MP3 audio file
- Video footage (file or URL)
- ElevenLabs API key configured server-side

## Step-by-Step Agent Workflow

### 1. Create a LyricDocument from Audio

```bash
curl -X POST http://localhost:3000/api/lyre/documents \
  -F "file=@song.mp3" \
  -F "name=My Awesome Song"
```

**Response:**
```json
{
  "document": {
    "version": 1,
    "id": "abc123",
    "song": {
      "name": "My Awesome Song",
      "durationMs": 180000,
      "audioUrl": "",
      "originalFilename": "song.mp3"
    },
    "words": [
      { "id": "w1", "text": "Hello", "startMs": 0, "endMs": 500 },
      { "id": "w2", "text": "world", "startMs": 500, "endMs": 1000 }
      // ... more words
    ],
    "look": {
      "fontFamily": "TikTok Sans",
      "fontSize": 2,
      "color": "#ffffff",
      "outlineColor": "#000000",
      "outlineWidth": 1,
      "displayMode": "words",
      "wordsPerDisplay": 1,
      "textCase": "normal",
      "showPunctuation": true
    },
    "dimensions": { "width": 1080, "height": 1920 },
    "fps": 30,
    "createdAt": "2026-09-02T16:00:00.000Z",
    "updatedAt": "2026-09-02T16:00:00.000Z"
  },
  "transcription": {
    "words": [ /* same as document.words */ ],
    "text": "Hello world ...",
    "provider": "elevenlabs"
  }
}
```

**What happened:**
- ElevenLabs transcribed the audio
- Timed words were created with start/end timestamps
- A LyricDocument was created with default TikTok look
- Document is ready for the artist to review/correct

### 2. (Optional) Correct Lyrics

If the transcription has errors (slang, artist-specific language), the agent can:

**Option A:** Update the document directly with corrected text (client-side storage)
**Option B:** Re-align with corrected text (recommended)

```bash
curl -X POST http://localhost:3000/api/lyre/documents/abc123/align \
  -F "file=@song.mp3" \
  -F "text=Yo yo check it out this is my jam"
```

**Important:** The `text` field must be space-separated words matching the corrected lyrics exactly.

**Response:**
```json
{
  "id": "abc123",
  "alignment": {
    "words": [
      { "id": "w1", "text": "Yo", "startMs": 0, "endMs": 200 },
      { "id": "w2", "text": "yo", "startMs": 200, "endMs": 400 },
      { "id": "w3", "text": "check", "startMs": 400, "endMs": 700 }
      // ... more words with NEW timings but artist's EXACT text
    ]
  },
  "updatedAt": "2026-09-02T16:05:00.000Z"
}
```

**What happened:**
- ElevenLabs force-aligned the audio to the corrected text
- The artist's exact words are preserved
- Only the timings (startMs, endMs) were updated
- The agent must now update the client-side document with these new words

### 3. (Optional) Artist Edits Look

At this point, the agent can notify Nico to review the lyric look:

**Agent:** "Your document is ready. Edit the look at http://localhost:3000/lyre/abc123/look"

Nico opens the Look Editor and adjusts:
- Font: changes to "Inter"
- Size: increases to 3
- Outline: increases to 1.5
- Display: changes to 2 words at once

Changes are saved automatically to IndexedDB. The agent doesn't need to do anything.

### 4. Render the Video

Once the lyrics and look are finalized, the agent submits a render job:

```bash
curl -X POST http://localhost:3000/api/lyre/render \
  -F "document=$(cat document.json)" \
  -F "audio=@song.mp3" \
  -F "footage=@video.mp4"
```

**document.json** (retrieved from IndexedDB or constructed):
```json
{
  "version": 1,
  "id": "abc123",
  "song": {
    "name": "My Awesome Song",
    "durationMs": 180000,
    "audioUrl": "blob:...",
    "originalFilename": "song.mp3"
  },
  "words": [
    { "id": "w1", "text": "Yo", "startMs": 0, "endMs": 200 },
    // ... all words with corrected text and aligned timings
  ],
  "look": {
    "fontFamily": "Inter",
    "fontSize": 3,
    "color": "#ffffff",
    "outlineColor": "#000000",
    "outlineWidth": 1.5,
    "displayMode": "words",
    "wordsPerDisplay": 2,
    "textCase": "normal",
    "showPunctuation": true
  },
  "dimensions": { "width": 1080, "height": 1920 },
  "fps": 30,
  "createdAt": "2026-09-02T16:00:00.000Z",
  "updatedAt": "2026-09-02T16:10:00.000Z"
}
```

**Alternative:** Use a footage URL instead of uploading:
```bash
curl -X POST http://localhost:3000/api/lyre/render \
  -F "document=$(cat document.json)" \
  -F "audio=@song.mp3" \
  -F "footageUrl=https://example.com/footage.mp4"
```

**Response:**
```json
{
  "job": {
    "id": "job789",
    "status": "queued",
    "progress": 0,
    "message": "Queued locally"
  }
}
```

**What happened:**
- Render job created
- If footage is a URL, Yoinks downloads it
- Remotion will render the composition with:
  - Looped footage (silent)
  - Song audio
  - Timed lyrics with the artist's look settings

### 5. Poll Render Status

```bash
curl http://localhost:3000/api/lyre/render/job789
```

**Response (in progress):**
```json
{
  "job": {
    "id": "job789",
    "status": "rendering",
    "progress": 0.45,
    "message": "Rendering 45%",
    "footageDurationSeconds": 15.5,
    "loopCount": 12
  }
}
```

**Response (completed):**
```json
{
  "job": {
    "id": "job789",
    "status": "completed",
    "progress": 1,
    "message": "Your video is ready",
    "footageDurationSeconds": 15.5,
    "loopCount": 12,
    "outputUrl": "/api/lyre/render/job789/output"
  }
}
```

**What happened:**
- The agent polls every few seconds
- Once `status` is "completed", the output is ready

### 6. Download the Output

```bash
curl -o output.mp4 http://localhost:3000/api/lyre/render/job789/output
```

**What happened:**
- Final MP4 is downloaded (1080x1920, 30fps)
- The agent can now deliver it to Nico or post it

## Full Node.js Agent Example

```javascript
import fs from 'fs';
import FormData from 'form-data';
import fetch from 'node-fetch';

const API_BASE = 'http://localhost:3000';

async function createDocument(audioPath, songName) {
  const form = new FormData();
  form.append('file', fs.createReadStream(audioPath));
  form.append('name', songName);
  
  const res = await fetch(`${API_BASE}/api/lyre/documents`, {
    method: 'POST',
    body: form,
  });
  
  return res.json();
}

async function alignLyrics(docId, audioPath, correctedText) {
  const form = new FormData();
  form.append('file', fs.createReadStream(audioPath));
  form.append('text', correctedText);
  
  const res = await fetch(`${API_BASE}/api/lyre/documents/${docId}/align`, {
    method: 'POST',
    body: form,
  });
  
  return res.json();
}

async function renderVideo(document, audioPath, footagePath) {
  const form = new FormData();
  form.append('document', JSON.stringify(document));
  form.append('audio', fs.createReadStream(audioPath));
  form.append('footage', fs.createReadStream(footagePath));
  
  const res = await fetch(`${API_BASE}/api/lyre/render`, {
    method: 'POST',
    body: form,
  });
  
  return res.json();
}

async function pollJob(jobId) {
  const res = await fetch(`${API_BASE}/api/lyre/render/${jobId}`);
  return res.json();
}

async function downloadOutput(jobId, outputPath) {
  const res = await fetch(`${API_BASE}/api/lyre/render/${jobId}/output`);
  const buffer = await res.buffer();
  fs.writeFileSync(outputPath, buffer);
}

// Full workflow
async function lyreWorkflow() {
  // 1. Create document
  console.log('Creating document...');
  const { document, transcription } = await createDocument(
    './song.mp3',
    'My Awesome Song'
  );
  
  // 2. Correct lyrics (optional)
  console.log('Aligning corrected lyrics...');
  const correctedText = 'Yo yo check it out this is my jam';
  const { alignment } = await alignLyrics(
    document.id,
    './song.mp3',
    correctedText
  );
  
  // Update document with aligned words
  document.words = alignment.words;
  document.updatedAt = new Date().toISOString();
  
  // 3. (Nico edits look via GUI at this point)
  console.log('Notify artist to edit look...');
  console.log(`URL: ${API_BASE}/lyre/${document.id}/look`);
  
  // Wait for artist confirmation (in real workflow, agent would wait for signal)
  console.log('Press Enter when look is ready...');
  await new Promise(resolve => process.stdin.once('data', resolve));
  
  // 4. Render
  console.log('Starting render...');
  const { job } = await renderVideo(
    document,
    './song.mp3',
    './footage.mp4'
  );
  
  // 5. Poll status
  console.log('Polling render status...');
  let status = job.status;
  while (status !== 'completed' && status !== 'failed') {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const { job: updatedJob } = await pollJob(job.id);
    console.log(`${updatedJob.status}: ${updatedJob.message}`);
    status = updatedJob.status;
  }
  
  if (status === 'failed') {
    console.error('Render failed!');
    return;
  }
  
  // 6. Download
  console.log('Downloading output...');
  await downloadOutput(job.id, './output.mp4');
  console.log('Done! Video saved to output.mp4');
}

lyreWorkflow().catch(console.error);
```

## Common Patterns

### Pattern 1: Batch Rendering (Multiple Footage, Same Lyrics)

```javascript
const documents = [
  { document: lyricDoc, audioPath, footagePath: './footage1.mp4' },
  { document: lyricDoc, audioPath, footagePath: './footage2.mp4' },
  { document: lyricDoc, audioPath, footagePath: './footage3.mp4' },
];

const jobs = await Promise.all(
  documents.map(({ document, audioPath, footagePath }) =>
    renderVideo(document, audioPath, footagePath)
  )
);

// Poll all jobs
// Download all outputs
```

### Pattern 2: Agent Corrects Lyrics Without Human Review

```javascript
// 1. Transcribe
const { document, transcription } = await createDocument('./song.mp3', 'Song');

// 2. Agent reviews and corrects
const correctedText = aiCorrectLyrics(transcription.text); // Your AI logic

// 3. Force-align
const { alignment } = await alignLyrics(document.id, './song.mp3', correctedText);

// 4. Render immediately (using default TikTok look)
document.words = alignment.words;
const { job } = await renderVideo(document, './song.mp3', './footage.mp4');
```

### Pattern 3: Use Yoinks for Remote Footage

```javascript
const form = new FormData();
form.append('document', JSON.stringify(document));
form.append('audio', fs.createReadStream('./song.mp3'));
form.append('footageUrl', 'https://youtube.com/watch?v=...');

const { job } = await fetch(`${API_BASE}/api/lyre/render`, {
  method: 'POST',
  body: form,
}).then(r => r.json());

// Yoinks downloads the video automatically
```

## Error Handling

```javascript
// Alignment mismatch
try {
  const { alignment } = await alignLyrics(docId, audioPath, 'wrong word count');
} catch (error) {
  // Error: ElevenLabs returned 50 timed words, but your corrected lyrics contain 48
  console.error(error.message);
}

// Render failure
const { job } = await pollJob(jobId);
if (job.status === 'failed') {
  console.error(`Render failed: ${job.error}`);
}
```

## Summary

The agent workflow is:
1. **Create** document from MP3 (transcribe)
2. **Align** corrected lyrics if needed
3. **Notify** artist to edit look (optional)
4. **Render** with document + audio + footage
5. **Poll** until completed
6. **Download** the final MP4

Nico's only manual step: open `/lyre/:id/look` and adjust font/size/outline/display.
