# Curtain Call

**A real-time photo booth for up to four friends in different places.** Everyone sees each other live, is photographed at the same moment, and decorates the photo strip together.

**[Try it live](https://curtain-call-2u2r.onrender.com)** (free hosting, so the first visit can take about a minute to wake up)

![The landing page, with photo strips of illustrated friends](docs/outside.jpg)

| Face props that follow you | Decorating the strip together |
|---|---|
| ![Choosing a flower crown in the booth](docs/props.jpg) | ![A finished strip with stickers and drawing](docs/finish.jpg) |

The people in these screenshots are drawn test cameras.

## What I learned building this

### WebSockets: keeping everyone in step
- One WebSocket per person carries joining, settings and timing. The server owns the room and sends its full state after every change, so browsers cannot drift apart.
- Real connections drop. A seat is held for 45 seconds and reclaimed with a private token, and if the host disappears the next person takes over.
- Never trust a message. Each one is checked against a schema, limited in size and rate, and rejected if it does not fit.
- Code: [`server/rooms.ts`](server/rooms.ts), [`shared/protocol.ts`](shared/protocol.ts)

### WebRTC: live video without a video server
- Browsers send video straight to each other. The WebSocket only introduces them by passing offers, answers and network addresses.
- STUN finds a direct route, and TURN relays the traffic when a network blocks one.
- Data channels carry more than video: full-resolution photos in 16 KB pieces, with back-pressure so the channel is not flooded, plus stickers and doodles.
- Code: [`src/rtc/peer.ts`](src/rtc/peer.ts), [`src/rtc/transfer.ts`](src/rtc/transfer.ts)

### Clock sync: one shutter, four computers
- Every computer's clock is slightly wrong. Each browser estimates its offset from the server using the ping with the shortest round trip.
- The server announces a shutter time in the *future*, so network delay does not matter. In tests with four browsers on one PC, the shutters usually fired within 25 ms of each other, and never more than 70 ms apart.
- Code: [`src/rtc/clock.ts`](src/rtc/clock.ts)

### Real-time video processing and on-device AI
- MediaPipe models run in the browser with WebAssembly to cut people out of their room and track faces for props. Camera frames are never sent to a server for this.
- To send a cutout live, each video frame is packed with colour in the top half and the mask in the bottom half, so friends' devices do no AI work for anyone else.
- 24 filters are WebGL2 shaders. The same renderer draws the live preview and the 600 dpi print, so they match.
- Code: [`src/camera/packed.ts`](src/camera/packed.ts), [`src/film/shaders.ts`](src/film/shaders.ts)

### Shared editing without conflicts
- Every sticker has a change number and the highest one wins, so all screens end up the same whatever order changes arrive in.
- Code: [`src/print/deco.ts`](src/print/deco.ts)

### Testing and shipping real-time software
- Playwright drives up to four real browsers with simulated cameras through joining, shooting, reloading mid-shoot and losing the host.
- Docker build deployed on Render. The same server also exists in plain Python with no packages, WebSocket protocol included.

## How it fits together

```mermaid
flowchart LR
  A[Friend A's browser] <-->|WebSocket: rooms, settings, timing| S[Server]
  B[Friend B's browser] <-->|WebSocket: rooms, settings, timing| S
  A <==>|WebRTC: live video, photos, stickers| B
```

**Built with:** TypeScript, React, Vite, Node.js, WebSockets, WebRTC, WebGL2, MediaPipe, Python, Docker, Playwright

## What's inside

24 filters, 14 props that follow your face, 12 backdrops, 10 layouts, 12 papers, 16 stickers, 48 emoji (or type your own), word stickers, doodles and live reactions.

**Not tested yet:** iPhones, and friends on strict networks that need a relay.

## Run it yourself

```
npm install
npm run dev      # http://localhost:5173, reloads as you edit
```

Or the real thing: `npm run build`, then `npm start` (http://localhost:8787).
Cameras need `https` or `localhost`, so a phone on your Wi-Fi cannot use the plain address of your computer.

## Put it online

1. Push this folder to a Git repository.
2. Create a web service from it on a host that builds Dockerfiles and supports WebSockets (Render, Fly.io, Railway). Run **one** instance: open booths live in memory. The health check is `/health`.
3. Set up a relay. Without one, friends on strict networks (offices, some mobile carriers) will not see each other. Create a Cloudflare Realtime TURN key and set `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` on the host. `.env.example` also covers your own coturn.
4. To check the relay, have both people add `?relay` to the booth link. If you still see each other, it works.

| Setting | Meaning |
|---|---|
| `PORT` | Port to listen on (8787) |
| `TRUST_PROXY` | `1` behind a host's load balancer, so rate limits apply per visitor. The Dockerfile sets it |
| `ATTEMPTS_PER_MINUTE` | Tries to enter a booth, per address (30) |

## Privacy

Video and photos travel encrypted between participants, through the relay when a direct link fails. The server passes only connection details, names and settings, and stores nothing. Cutouts and face tracking happen on each person's own device. Stickers and doodles go straight between friends too. The cutout library, MediaPipe, tries to send usage metrics to Google; the server's Content-Security-Policy blocks that. Keep `connect-src` limited to `'self'` if you edit it.

## Tests

```
npm test           # rooms, clock, transfer, layouts, shared stickers
npm run build && npm run test:e2e   # up to four real browsers with simulated cameras
```

Browser tests use Microsoft Edge. For Chrome: `BROWSER_CHANNEL=chrome`.

## One-file Python version

`booth.py` is the whole booth in one file. It needs Python 3.9 or newer and no packages:

    python booth.py

Then open http://localhost:8787. The first start downloads the 14 MB cutout and face-tracking engine and checks it is the tested version.
On a host, use `python booth.py` as the start command. It reads the host's `PORT` and the same relay settings as above.

`booth.py` is generated. After changing the app or `python/server.py`, run `npm run single-file`.
To test it: `BOOTH=python npx playwright test`.
