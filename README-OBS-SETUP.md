# EHB.KR — Kick OBS Broadcast Suite

## Quick Start (Recommended)
Double-click [START-EHB-STUDIO.bat](file:///c:/Users/fraja/OneDrive/Desktop/nfc%20stream/ehb-broadcast/START-EHB-STUDIO.bat):
- On first launch, it detects that OBS setup hasn't run yet and prompts you `[Y/N]` to auto-install the **EHB.KR Kick Studio** OBS Scene Collection + Stinger transition.
- On future launches, it auto-starts the server + opens `http://localhost:3850` (and gives a 3-second `[2] Re-run OBS Auto-Setup` option anytime).

## Live Kick Integration (`kick.com/ehbkr`)
The Node server connects directly to:
- **Kick API v2** (`https://kick.com/api/v2/channels/ehbkr`) every 20s for real **Follower Count**, live status, and channel/chatroom IDs.
- **Kick Pusher WebSocket** for real-time **Follow**, **Sub**, **Gifted Sub**, **Host/Raid** alerts and live **Kick Chat** messages.

## OBS Scene Collection (`EHB.KR Kick Studio`)
Auto-setup installs `%APPDATA%\obs-studio\basic\scenes\EHB_KR_Kick_Studio.json` (your existing `NDI_main` and `Untitled` collections stay untouched):

| OBS Scene | Browser Source URL | Type |
|---|---|---|
| `EHB - Starting Soon` | `http://localhost:3850/overlays/starting-soon.html` | Full 16:9 |
| `EHB - In-Game` | `http://localhost:3850/overlays/ingame.html` + `alerts.html` | Transparent HUD |
| `EHB - Just Chatting` | `http://localhost:3850/overlays/just-chatting.html` + `alerts.html` | 16:9 Cam Aperture + Live Kick Chat |
| `EHB - Be Right Back` | `http://localhost:3850/overlays/brb.html` | Intermission + Optional Cam Window |
| `EHB - Stream Ending` | `http://localhost:3850/overlays/ending.html` | Full 16:9 Outro |
| Stinger Transition | `obs-assets/ehbkr-stinger.webm` | `450 ms` transition cut point |
