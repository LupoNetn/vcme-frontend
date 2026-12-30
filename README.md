# VCME — Video Call Made Easy (frontend)

Group video calls for up to **8 people**, host included. Create a call
link, share it, and admit people from the waiting room as they arrive.
Inside the call you get a tile grid with names, a speaking indicator,
screen sharing, in-call chat, emoji reactions, and a people panel that
shows who is muted, on camera, or sharing.

Built with React 19, Vite, Tailwind CSS 4, Zustand, React Router, and
Lucide icons. The Go backend (separate repo) handles auth, call links,
the waiting room, and WebSocket signaling. Media never goes through the
backend — browsers talk to each other directly over WebRTC.

## How group calls work: mesh

VCME uses a **mesh** topology: every participant holds one
`RTCPeerConnection` to every other participant.

```
        A ─────── B
        │ ╲     ╱ │
        │   ╲ ╱   │
        │   ╱ ╲   │
        D ─────── C
   (4 people = 6 peer connections, 3 per browser)
```

The backend only relays signaling messages (offers, answers, ICE
candidates) over WebSocket. Audio and video flow peer to peer.

### Why the cap is 8

In a mesh, your browser uploads a separate copy of your stream to every
other person. With 8 people that is 7 uploads of your camera feed, which
is already a lot for a home connection and a laptop CPU. Past that, calls
need a media server (an SFU) that forwards one upload to everyone else.
VCME does not run one, so the room stops at 8 instead of letting quality
fall apart. The backend enforces the cap; the UI shows the count as
"N of 8".

### Who offers to whom

To avoid both sides offering at the same time (glare), the rule is:
**the person who just joined offers to everyone already in the room.**
People already in the room only answer. A newcomer asks the server who is
present (`get_initiator`), gets the list back (`initiator_res`), and
offers to each person on it. Existing participants get a
`new_participant` event and just add the tile — the offer arrives a
moment later. If an ICE restart ever makes both sides offer anyway, the
side receiving an offer while its own is outstanding rolls its offer back
and answers instead.

## Signaling contract

WebSocket messages use the envelope `{ EventType, Payload }` from the
server and `{ event_type, payload }` from the client.

A participant detail record looks like:

```json
{ "id": "...", "name": "Ada", "is_host": false, "is_muted": false,
  "is_video_off": false, "is_screen_sharing": false }
```

### Server → client

| Event | Payload highlights |
| --- | --- |
| `host_joined_room` | `call_id`, `host_id`, `participants` (ids), `participant_details`, `max_participants` |
| `accepted_into_room` | `call_id`, `participant_id`, `host_id`, `participants` (all ids, incl. you), `participant_details`, `max_participants` |
| `new_participant` | `new_participant_id`, `participant` (detail), `participants`, `participant_details` — roster update only; the newcomer offers to you |
| `participant_left` | `participant_id`, `participants`, `participant_details` |
| `call_terminated` | `call_id`, `host_id`, `message` |
| `media_state_changed` | `participant_id`, `is_muted`, `is_video_off`, `is_screen_sharing`, `participant` |
| `initiator_res` | `existing_participants` (other ids), `participant_details` |
| `waiting_room` | `call_id` — you are waiting for the host |
| `new_participant_request` | `client_id`, `client_name` — host only |
| `declined_from_room` / `left_room` | `message` |
| `offer` / `answer` / `ice_candidate` | `call_id`, `target_id`, `sender_id`, `data` |
| `chat_message_received` | `sender_id`, `sender_name`, `message`, `sent_at` |
| `emoji_received` | `sender_id`, `sender_name`, `emoji` |
| `error` | `message` (for example, the call is full) |

### Client → server

| Event | Payload |
| --- | --- |
| `join_room` | `call_id`, `call_link` |
| `leave_room` | `call_id`, `participant_id` |
| `accept_participant` / `decline_participant` | `call_id`, `participant_id` (host only) |
| `get_initiator` | `call_id`, `participant_id` |
| `offer` / `answer` / `ice_candidate` | `call_id`, `target_id`, `data` |
| `media_state` | `call_id`, `is_muted`, `is_video_off`, `is_screen_sharing` — sent on every local mute/camera/screen-share toggle |
| `send_chat_message` | `call_id`, `participant_id`, `message` |
| `send_emoji` | `call_id`, `participant_id`, `emoji` |

## TURN credentials

There are no API keys in this repo, and there must never be: anything
shipped to the browser is public. Short-lived TURN credentials come from
the backend instead:

```
GET {BASE_URL}/turn/credentials
Authorization: Bearer <accessToken>
→ 200 [ { "urls": "...", "username": "...", "credential": "..." }, ... ]
→ 503 when TURN is not configured on the backend
```

The frontend fetches these once per call and shares them across all peer
connections. If the request fails or returns 503, it falls back to Google
STUN servers plus Metered's public openrelay demo TURN entries. That
fallback keeps calls working on friendly networks; it is rate-limited and
not a substitute for real TURN in production.

> If a TURN/Metered API key was ever committed to this repo in the past,
> treat it as compromised and rotate it — removing it from the code does
> not unpublish it from git history.

## Running locally

You need the backend running first (it serves auth, calls, and the
WebSocket). By default the frontend expects it at `http://localhost:5000`
in development; see `src/config.js` for `BASE_URL` / `WS_URL`.

```bash
npm install
npm run dev      # http://localhost:5173
```

Other scripts:

```bash
npm run build    # production build into dist/
npm run lint     # eslint
npm run preview  # preview the production build
```

To try a group call locally, open the app in three separate browser
profiles (or normal + incognito windows), create a call in one, join from
the link in the other two, and admit both from the waiting-room prompts.

## Project structure

```
src/
  lib/
    webrtcManager.js      Mesh peer manager: one RTCPeerConnection per
                          participant, ICE queues, speaking detection,
                          TURN fetch with fallback
    websocketHandlers.js  One handler per server event; join flow,
                          roster updates, teardown
    axios.js              API client with token refresh
  store/
    CallStore.js          Roster, participant details, speaking peers,
                          local media state, chat, reactions, waitlist
    VideoStore.js         Local/screen streams, remote streams by peer id
    WebsocketStore.jsx    Socket connection and event routing
    AuthStore.js          Logged-in user and tokens
  components/call/
    VideoTile.jsx         One participant: video/avatar, name, badges
    ParticipantGrid.jsx   Adaptive grid; spotlight + filmstrip when
                          someone is pinned or sharing
    CallControls.jsx      Mic/camera/share/reactions/chat/people/leave
    ChatPanel.jsx         In-call chat
    ParticipantsPanel.jsx People list with media indicators
    FloatingEmoji.jsx     Floating reaction animation
  pages/
    CallRoom.jsx          Call screen orchestration
    Home.jsx              Create/join calls
    WaitingRoom.jsx       Shown while waiting for the host
```

## Notes and limits

- Screen sharing replaces the camera track on every peer connection, so
  the whole room sees the screen; someone joining mid-share gets the
  screen straight away. Click any tile to pin it to the spotlight.
- If camera/mic access is denied, you can still join, watch, listen, and
  chat — you just will not be seen or heard until you allow access and
  rejoin.
- Chat messages and reactions exist only for the length of the call.
- Speaking detection polls `getStats()` audio levels; browsers that do
  not report them simply never light up the ring.
