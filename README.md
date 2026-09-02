# Lyricslop Studio / Lyre

## Lyre: Agent-Operated Workflow (NEW)

**Lyre** is the agent-operated rebuild of Lyricslop for production use.

- **Kirly** (manager agent) orchestrates the pipeline
- **Lyre agents** handle transcription, alignment, and rendering via API
- **Nico (SWIN)** only uses the **Lyric Look Editor** (font, size, outline, display mode)

**No more OpenCut timeline, Template mode, or Remotion Studio clicks.**

### Quick Start for Agents

```bash
# 1. Create document from MP3
POST /api/lyre/documents -F "file=@song.mp3"

# 2. (Optional) Align corrected lyrics
POST /api/lyre/documents/:id/align -F "file=@song.mp3" -F "text=corrected words"

# 3. Render with footage
POST /api/lyre/render -F 'document={...}' -F "audio=@song.mp3" -F "footage=@video.mp4"

# 4. Poll & download
GET /api/lyre/render/:jobId
GET /api/lyre/render/:jobId/output
```

**Human GUI**: http://localhost:3000/lyre → Edit Look

**Full docs**: [docs/lyre-agent-architecture.md](docs/lyre-agent-architecture.md)

---

## Lyricslop Studio (Legacy OpenCut-based)

Lyricslop Studio is the original local-first fork of OpenCut Classic for authoring
lyric-video templates via the full multi-track editor. **This workflow is being
replaced by Lyre** (see above).

### Current template-mode slice (Legacy)

1. Create the full edit in the editor: song, lyric text, fonts, layout, cuts
   and effects are authored by the artist.
2. Select exactly one video clip in the timeline and use **Template mode** to
   declare it the main footage slot.
3. Use **Lock template & create video** to save an immutable local template
   and open the in-app render flow.

The locked snapshot preserves the real project state and slot identity without
claiming that arbitrary OpenCut effects already have Remotion parity. The local
compiler and batch renderer support only verified rendering primitives.

## Run Lyricslop Studio locally

The first local iteration needs only Bun and a Chromium-based browser. Project
files and media are kept in browser-local storage; no artist media belongs in
this repository.

```bash
bun install
bun run dev:studio
```

Open [http://127.0.0.1:43128/projects](http://127.0.0.1:43128/projects).
Create a project, author the edit, then use **Template mode** in the editor
header to define the swap slot and download the manifest.

### Lyric Song workflow (current v1)

The Studio is the only authoring surface. Import an MP3 as **Song with lyric
captions**. ElevenLabs Scribe creates the first text draft; the artist then
corrects lines and marks whole-line sections such as Hook or Verse in the
Lyric editor.

Insert the complete song into the Studio timeline. It becomes one linked asset
with a lyrics cue lane and a song-audio lane:

1. The full song stays visible; labelled sections are colour-coded above and
   around their word clips.
2. **Cut Hook 1** (or any section) keeps only that song range, trims the linked
   audio, removes outer lyric cues and rebases the result to `0:00`.
3. Set typography, word/line display, letter case and punctuation once from
   the Lyrics settings. The visual output changes without modifying artist text
   or cue timing.
4. Build the visual edit around the isolated range, select one footage clip in
   **Template mode**, then lock and export the template manifest.

Song library data, projects and artist media are browser-local and never
committed. The ElevenLabs key stays server-side in the macOS Keychain entry
`lyricslop.elevenlabs` / account `nico`.

## Status and next boundary

The Studio-to-template-to-local-Remotion boundary is working. The primary
entry is now **Quick Create** (`/create`): import and prepare a lyric song,
choose its part and style, then create a reusable template or render a single
video.

**Collections** (`/collections`) add local batch production around one locked
template: artist brief, a **Codex + Monid** public-source scout, explicit
approval and a serial local render queue. Codex performs the visual review;
the browser only stores the brief and shows reviewable recommendations. Read
[`docs/lyricslop-collections.md`](docs/lyricslop-collections.md) before
configuring a live scout.

This fork retains OpenCut's MIT license. See [LICENSE](LICENSE) and the
upstream project attribution below.

# OpenCut Classic (upstream)

This is the original OpenCut codebase. It's archived and no longer maintained.

The rewrite is happening at [opencut-app/opencut](https://github.com/opencut-app/opencut).

## Sponsors

Thanks to [Vercel](https://vercel.com?utm_source=github-opencut&utm_campaign=oss) and [fal.ai](https://fal.ai?utm_source=github-opencut&utm_campaign=oss) for their support of open-source software.

<a href="https://vercel.com/oss">
  <img alt="Vercel OSS Program" src="https://vercel.com/oss/program-badge.svg" />
</a>

<a href="https://fal.ai">
  <img alt="Powered by fal.ai" src="https://img.shields.io/badge/Powered%20by-fal.ai-000000?style=flat&logo=data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJMMTMuMDkgOC4yNkwyMCAxMEwxMy4wOSAxNS43NEwxMiAyMkwxMC45MSAxNS43NEw0IDEwTDEwLjkxIDguMjZMMTIgMloiIGZpbGw9IndoaXRlIi8+Cjwvc3ZnPgo=" />
</a>

## Why?

- **Privacy**: Your videos stay on your device
- **Free features**: Most basic CapCut features are now paywalled
- **Simple**: People want editors that are easy to use - CapCut proved that

## Project Structure

- `apps/web/`: Next.js web application
- `apps/desktop/`: Native desktop app built with GPUI (in progress)
- `rust/`: Platform-agnostic core: GPU compositor, effects, masks, and WASM bindings. We're actively migrating business logic here from TypeScript.
- `docs/`: Architecture and subsystem documentation

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/docs/installation)
- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/)

> **Note:** Docker is optional but recommended for running the local database and Redis. If you only want to work on frontend features, you can skip it.

### Setup

1. Fork and clone the repository

2. Copy the environment file:

   ```bash
   # Unix/Linux/Mac
   cp apps/web/.env.example apps/web/.env.local

   # Windows PowerShell
   Copy-Item apps/web/.env.example apps/web/.env.local
   ```

3. Start the database and Redis:

   ```bash
   docker compose up -d db redis serverless-redis-http
   ```

4. Install dependencies and start the dev server:

   ```bash
   bun install
   bun dev:web
   ```

The application will be available at [http://localhost:3000](http://localhost:3000).

The `.env.example` has sensible defaults that match the Docker Compose config — it should work out of the box.

### Desktop setup

Desktop is opt-in. If you're only working on the web app, skip this entirely.

If you want to get ready for `apps/desktop`, see [`apps/desktop/README.md`](apps/desktop/README.md). It's a two-step setup: Rust toolchain first, then desktop native dependencies.

### Local WASM development

Only needed if you're editing `rust/wasm` and want the web app to use your local build instead of the published package.

**Prerequisites** — install these once before anything else:

```bash
# Rust toolchain
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# build the WASM package
cargo install wasm-pack

# reruns the build on file changes, used by bun dev:wasm
cargo install cargo-watch
```

1. Build the package once from the repo root:

   ```bash
   bun run build:wasm
   ```

2. Register the generated package for linking:

   ```bash
   cd rust/wasm/pkg
   bun link
   ```

3. Link `apps/web` to the local package:

   ```bash
   cd apps/web
   bun link opencut-wasm
   ```

4. Rebuild on changes while you work:

   ```bash
   bun dev:wasm
   ```

To switch `apps/web` back to the published package, run:

```bash
cd apps/web
bun add opencut-wasm
```

### Self-Hosting with Docker

To run everything (including a production build of the app) in Docker:

```bash
docker compose up -d
```

The app will be available at [http://localhost:3100](http://localhost:3100).

## Contributing

We welcome contributions! While we're actively developing and refactoring certain areas, there are plenty of opportunities to contribute effectively.

**🎯 Focus areas:** Timeline functionality, project management, performance, bug fixes, and UI improvements outside the preview panel.

**⚠️ Avoid for now:** Preview panel enhancements (fonts, stickers, effects) and export functionality - we're refactoring these with a new binary rendering approach.

See our [Contributing Guide](.github/CONTRIBUTING.md) for detailed setup instructions, development guidelines, and complete focus area guidance.

**Quick start for contributors:**

- Fork the repo and clone locally
- Follow the setup instructions in CONTRIBUTING.md
- Working on `apps/desktop`? See [`apps/desktop/README.md`](apps/desktop/README.md) for setup
- Create a feature branch and submit a PR

## License

[MIT LICENSE](LICENSE)

---

![Star History Chart](https://api.star-history.com/svg?repos=opencut-app/opencut&type=Date)
