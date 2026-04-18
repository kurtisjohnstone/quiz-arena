# Quiz Arena

A live multiplayer party quiz — think Kahoot, but built in one sitting with Claude Code.
Host a room on your laptop, players scan a QR code or type a 6-character room code on
their phones, everyone answers on their own device, and scores sync across in real time
over Redis.

Built live as a demonstration of what's possible with Claude Code.

---

## Features

- **Multiplayer rooms** — 6-character code + QR code join, no sign-up, no install
- **Server-authoritative gameplay** — Redis-backed state, polling API, scoring you
  can't fudge from the client
- **10-second timer per question** with shared countdown and correct-answer reveal
- **Live leaderboard** — top 5, medal treatment for the podium, self-row highlighted
- **Neo-brutalist design system** — cream paper, ink borders, hard offset shadows,
  Bricolage Grotesque display, Figtree body, JetBrains Mono for codes & timers
- **Sound design** — lobby loop, question tension loop, success / fail one-shots,
  game-over jingle, confetti on the winner screen, mute toggle
- **Host controls** — start, advance between questions, return to lobby, play again
- **2-hour room TTL** — abandoned games self-clean
- **Works locally with zero config** — in-memory fallback when `REDIS_URL` isn't set

## Tech stack

- **Next.js 15.5** (App Router, route handlers)
- **React 19**
- **TypeScript**
- **Tailwind CSS v4** (CSS-first `@theme` tokens)
- **ioredis** → Redis Cloud / Upstash / any TCP-reachable Redis
- **qrcode.react** for the lobby QR
- **next/font** loading Bricolage Grotesque, Figtree, JetBrains Mono

## Run it locally

```bash
npm install
cp .env.example .env.local   # paste your REDIS_URL (or leave blank for memory fallback)
npm run dev
```

Then on your laptop open the **network URL** Next prints (not `localhost`) so the QR code
encodes an address your phone can actually reach.

## Deploy to Vercel

1. Push to GitHub, import the repo into Vercel
2. Add Redis to the project (Vercel Marketplace → Redis Cloud / Upstash / similar)
3. Confirm `REDIS_URL` is in the project's env vars
4. Deploy — `/api/host` automatically uses the public hostname on Vercel

---

## The 3-prompt recreation guide

This project was built live in a demo using three prompts, with audience participation
between each. If you want to recreate it from an empty directory:

### Before you start

- Empty directory, terminal, Claude Code running
- Redis URL handy (Redis Cloud / Upstash both work) — needed for prompt 2/3
- Vercel account + empty GitHub repo — needed for prompt 3
- Five `.mp3` files ready at `./sounds/` (`lobby`, `question`, `success`, `fail`,
  `game_complete`) — royalty-free game SFX work fine

### Prompt 1 — *"Make it playable"*

```
Build me a live party quiz game like Kahoot called "Quiz Arena" using Next.js 15,
TypeScript, and Tailwind CSS.

Start with the single-device experience so we can see something working fast:
- Landing page with a big "Start Game" button
- Show one question at a time with 4 color-coded answer choices
  (red / blue / yellow / green, Kahoot-style)
- 10-second countdown timer per question, displayed clearly, and disable answers
  when it hits zero
- Reveal the correct answer after each question — highlight the right one in
  green, dim the wrong picks
- Track and display the player's score in the header
- Top-5 leaderboard that updates after each question; seed it with 5 placeholder
  bot players with different "skill" levels so it feels alive
- Final screen with score, leaderboard, and Play Again
- Seed 5 fun trivia questions to start — mix of pop-culture, science, and weird
  facts
- Mobile-first layout

Get it running with `npm run dev` and tell me the URL when it's up.
```

**Audience moment:** vote on the aesthetic direction for the redesign —
*Brutalist party*, *80s arcade neon*, *Cyberpunk / vaporwave*, or *Editorial magazine*.

### Prompt 2 — *"Make it real"*

```
Now turn this into a real multiplayer game that the audience can join from their
phones.

Drop the fake bots. Real players only:
- Host creates a room and gets a 6-character code (like "ABC123") plus a QR code
  that encodes the join URL
- Players scan the QR or type the code on their phone, enter a nickname, and
  they're in
- Shared lobby — everyone sees the same player list across devices
- Host clicks Start and every player answers on their own phone
- Server-authoritative state: timer, correct answers, scoring
- Use polling (~800ms) — keep it simple, no WebSockets

Persist rooms in Redis via ioredis (connection URL in REDIS_URL). Plumb it through
a RoomStorage interface with a MemoryStorage fallback so local dev works even
without Redis. Cache the Redis client on globalThis so HMR and warm serverless
invocations don't leak connections. Set a 2h TTL on room keys.

Then do a full design overhaul using the claude frontend skill — make it feel
like a polished modern party game. The audience picked **[AESTHETIC]**. Pick
fonts, colors, motion, and decorative detail to match — commit fully to the
aesthetic, don't play it safe. Replace the generic layout entirely.
```

**Audience moment:** crowdsource 8–12 trivia questions with their own 4 answers
and the correct option. Optionally collect 2–3 feature requests
(confetti, emoji reactions, suspense SFX…).

### Prompt 3 — *"Ship it"*

```
Final polish and ship it.

1. Replace the trivia bank with these audience-submitted questions (keep any
   original ones you like; aim for 12–15 total):

[PASTE AUDIENCE QUESTIONS HERE, format:
 Q: <prompt> | A) <opt> B) <opt> C) <opt> D) <opt> | correct: <letter>]

2. Wire up sound effects from /public/sounds/ (move them there if needed):
   - lobby.mp3 — loops on the lobby screen
   - question.mp3 — loops during a live question, stops when it locks
   - success.mp3 — one-shot when this player's answer was correct
   - fail.mp3 — one-shot when they were wrong or timed out
   - game_complete.mp3 — one-shot on the game-over screen
   Persist a mute toggle in localStorage; add a speaker icon in the header.

3. Add any of these audience features that feel right: [PASTE REQUESTS]

4. Add confetti falling on the winner screen. Tasteful, not overwhelming.

5. Ship it:
   - .gitignore for node_modules / .next / .env*.local
   - git init, initial commit, push to https://github.com/[USERNAME]/quiz-arena
   - Make sure /api/host uses x-forwarded-proto on Vercel (not LAN detection)
   - Confirm the Vercel deploy picks up REDIS_URL from the env var already set

Give me the live URL at the end. Then we're playing.
```

### Presenter tips

- Between P1 and P2 you'll want to paste `REDIS_URL` into `.env.local` so the
  multiplayer part actually persists locally before the deploy
- Create the GitHub repo (empty is fine) before the demo so P3's `git push` just
  works without a detour
- Claude Code will follow audience questions verbatim — if one is off, drop it
  quietly when pasting. Garbage in, garbage out
- Have the Vercel URL + a QR of it on a slide ready for the finale

---

## Project structure

```
app/
  api/
    game/route.ts     # GET state, POST create|join|leave|start|answer|next|lobby
    host/route.ts     # resolves QR base URL (LAN IP in dev, public host on Vercel)
  lib/
    game-store.ts     # async room mutations: create / join / start / answer / next / lobby
    storage.ts        # RoomStorage interface + Redis & Memory implementations
    questions.ts      # trivia bank
    sounds.ts         # SoundManager singleton
  globals.css         # @theme tokens, brutalist primitives, keyframes
  layout.tsx          # next/font wiring
  page.tsx            # all screens: landing, join, lobby, playing, finished
public/
  sounds/             # mp3 files
```

## License

MIT — use it, remix it, run your own quiz night.
