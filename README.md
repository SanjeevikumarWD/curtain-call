# Curtain Call

An online photo booth for up to four friends in different places. Everyone is photographed at the same moment, in their own frames or cut out together in front of one backdrop. Then they decorate the print together, live.

Inside: 24 filters, 14 props that follow your face, 12 backdrops, 10 layouts, 12 papers, 16 stickers, 48 emoji (or type your own), word stickers, doodles and live reactions.

## Run it here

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
