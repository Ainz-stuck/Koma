# Koma — Real-Time Online Photobooth Studio

**Koma** is a web photobooth studio for solo sessions and real-time synchronized long-distance Duo rooms, built with an analog photo-automat and Korean Life4Cuts aesthetic.

## Features

- **Solo, Upload & Live Duo Rooms**: Zero-login 5-letter room codes, invite links, and QR codes with live WebRTC preview (mic muted by default, 1-click toggle), floating reactions, and mini chat.
- **Clock-Synchronized HD Capture**: NTP-style server clock offset sync fires both cameras at the exact same millisecond, pairing native local HD frames and pre-shutter motion bursts without WebRTC compression loss.
- **Booth Styles, AR Props & AI Split Scenes**: 5 studio presets (*Classic*, *1930s Velvet Automat*, *Korean Trend*, *Meme & Pose*, *Upload & Craft*), 7 in-browser AR face props, viewfinder pose guides, and 6 panoramic split-scene backdrops with optional `@mediapipe/tasks-vision` selfie segmentation.
- **6-Pick-4 Contact Sheet & Live Co-Editor**: Collaborative shot selection, 8 color grades, 11 procedural frame packs, 35 vector SVG stickers + custom photo stickers (pointer & keyboard controls), Ink/Neon doodles + eraser, editorial press copy, Undo/Redo, and 30Hz live partner cursors.
- **Exports, Film Roll & Sharing**: `1×4`, `2×2`, `1×3`, `1×1` Polaroid, Broadsheet Newspaper, and Magazine Cover layouts exported as HD PNG, Phone Lockscreen (`1170×2532`), 4×6" 300-DPI dual-strip print sheets, Animated Live GIF, and WebM video—plus browser-local IndexedDB Film Roll and SSR `/share/[id]` QR showcase pages with OpenGraph previews.

## Tech Stack

- **App & UI**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, `@phosphor-icons/react`
- **Realtime**: Unified Node HTTP + Next.js + Socket.io custom server (`server.ts`), WebRTC (`RTCPeerConnection`)
- **Media & Storage**: HTML5 Canvas 2D renderer, `@mediapipe/tasks-vision`, `gifenc`, `qrcode`, IndexedDB (`idb`)

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. To test Duo sync locally on one machine, click **Start Duo Room** and then **Test Duo in 2nd Tab**.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start unified Next.js + Socket.io dev server (`http://localhost:3000`) |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Run unified production server (`server.ts`) |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & integration test suite |

## Environment Variables

All environment variables are optional—copy `.env.example` to `.env.local` if you need custom settings:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP + Socket.io server port |
| `KOMA_HOST` | `0.0.0.0` | Server bind address (ignores container `HOSTNAME` env var) |
| `KOMA_SHARES_DIR` | `./.koma-shares` | Disk directory for `/share/[id]` uploads (10 MB max, 7-day TTL cleanup) |
| `KOMA_MAX_SHARES_BYTES` | `262144000` | Total disk byte cap for stored shares (~250 MB) |
| `KOMA_MAX_ROOM_SHOT_BYTES` | `209715200` | Total in-memory Duo shot byte cap across all rooms (~200 MB) |
| `ALLOWED_ORIGIN` | *(same-origin)* | Optional comma-separated cross-origin URLs allowed for Socket.IO |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Public site URL used to build absolute OpenGraph / Twitter image URLs |
| `TRUST_PROXY` | *(auto on Railway, else off)* | Set to `1` behind any reverse proxy (Render/Fly/Nginx) to read real client IPs from `X-Forwarded-For`; set `0` to force off |
| `NEXT_PUBLIC_TURN_URL` | *(STUN only)* | Optional comma-separated TURN server URL(s) for strict NAT/firewall networks |
| `NEXT_PUBLIC_TURN_USERNAME` | — | Optional TURN username |
| `NEXT_PUBLIC_TURN_CREDENTIAL` | — | Optional TURN credential |

## Deployment Notes

Because Koma runs a persistent Socket.io server (`server.ts`) alongside Next.js, deploy to any Node host that supports WebSockets (e.g., Railway, Render, Fly.io, or a VPS) using `npm run build` and `npm run start`. Active rooms live in server memory; share links persist to `KOMA_SHARES_DIR`.
