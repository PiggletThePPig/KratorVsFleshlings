# Krator vs Fleshlings

A 3D first-person asymmetrical voice-driven hide-and-seek multiplayer game built with Three.js, PeerJS, and Web Audio.

Play live on itch.io: https://pigglettheppig.itch.io/krator-vs-fleshlings

## Features
- **Voice-Driven Gameplay**: Proximity voice chat and live microphone volume drive Krator's Calm, Grumble, and all-4s Rage states (plus keyboard/scroll fallback controls).
- **3 Maps & Gamemodes**:
  - **Krator's Realm** — Two floating islands with classic 1vN hunt, sprint noise rings, and destructible boulders.
  - **The Meadow** — Wooded flower glade with silent Fleshling sprinting, destructible trees, and hat-colored flower patches.
  - **The Koloss Realm** — Barren basalt plain supporting any split of Koloss and Fleshlings (1+ each) with fast Grumble pursuit.
- **4 Fleshling Loadouts**: Invisiling, Morphling (Prop Hunt), Launchling (aim-steered rocket launch), and Litterling (drop destructible cover).
- **Void Shards & Mystery Realm Crates**: Earn Void Shards from winning rounds (scaled by human/AI matchup, role ratio, and round length) to open Mystery Realm Crates and unlock 36 Common, Uncommon, and Rare skins & bling with a live 3D character viewer.
- **Multiplayer & Mobile Support**: Public and private lobbies, transferable lobby leader, text chat, spectator mode, AI backfill, and mobile touch controls.

## Running Locally
Serve the folder with any static HTTP server and open `index.html`:

```bash
npx serve .
```
