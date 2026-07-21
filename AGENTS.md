# Agents.md

## Lyricslop Studio contract

- This fork is the artist-facing authoring layer for Lyricslop templates.
- Keep artist media, browser project databases, downloaded manifests, render
  outputs, credentials and caches untracked.
- `apps/web/src/lyricslop/template/` owns the Lyricslop-specific manifest and
  footage-slot boundary. Keep it independent from upstream editor internals
  wherever practical.
- A locked manifest is immutable input for the future Remotion compiler. Do not
  claim arbitrary OpenCut effects have renderer parity until a compatibility
  check exists.
- The designated footage slot is the only timeline element that batch
  production may replace. Song audio, lyric text, styling, cuts and all other
  clips remain fixed by the artist.
- Preserve MIT attribution and the upstream license when changing this fork.

## Architecture

An ongoing migration is moving all business logic into `rust/`. Each app under `apps/` is a UI shell — it owns rendering, interaction, and platform-specific concerns, but never owns logic. The UI framework for any given app is a replaceable detail.

### `rust/`

The single source of truth for all non-UI code. Everything platform-agnostic belongs here: no components, no hooks, no framework imports.

### `apps/`

Each app is a frontend that calls into Rust. Logic is never duplicated between apps — only UI is, because each platform may use an entirely different framework and language to build it.

- `web/` — Next.js
- `desktop/` — GPUI

## Web

### React

- Read components before using them. They may already apply classes, which affects what you need to pass and how to override them.
