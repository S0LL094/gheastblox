# Plaza: play games together

Plaza is a multiplayer game hub you can deploy for free. It comes with **15 original browser games** with real-time
multiplayer, and **anyone with an account can add more games by pasting a link**. Every game is then playable by
everyone, inside the hub, with chat and (for some games) leaderboards.

- Backend: Node.js, Express, Socket.IO, PostgreSQL (`pg`), bcryptjs, JWT
- Frontend: plain HTML, CSS and ES-module JavaScript, no build step
- Free hosting: Render (web service) and Neon (PostgreSQL)

## The 15 built-in games

| Game | Players | Style |
| --- | --- | --- |
| Connect Four | 2 | Turn-based board |
| Reversi | 2 | Turn-based board |
| Gomoku | 2 | Turn-based board |
| Pong Duel | 2 | Real-time arcade |
| Snake Arena | 2 to 6 | Real-time arcade, leaderboard |
| Bumper Sumo | 2 to 6 | Real-time physics brawler |
| Orb Rush | 2 to 8 | Real-time collecting, leaderboard |
| Sketch & Guess | 2 to 8 | Drawing party game, leaderboard |
| Memory Match | 2 to 4 | Turn-based cards |
| Math Rush | 2 to 8 | Quick-fire arithmetic, leaderboard |
| Type Racer | 2 to 8 | Typing race, leaderboard (wpm) |
| Reflex Showdown | 2 to 8 | Reaction time, leaderboard (ms, lower is better) |
| Rock Paper Scissors Arena | 2 to 8 | Simultaneous picks |
| Tug of War | 2 to 10 | Team tapping |
| Simon Together | 1 to 4 | Co-op memory, solo friendly, leaderboard |

Each game has **quick match** (joins an open public room), **private rooms** with a 4-letter code, and an **invite
link** you can send to a friend.

## Features

- Dark, responsive hub: sidebar, featured carousel, Top 10 most played, new, community, recommended, categories,
  search and filters (sort, category, type, solo or multiplayer), notifications, profile menu, phone navigation.
- Accounts with username and password only (bcryptjs + JWT). Profiles with preset avatars, favourites, recently played
  and online status.
- Friends: search by username, send, accept, decline and cancel requests, online indicators, last game played.
- Socket.IO: presence, live "here now" counts per game, a live "started a game" feed, notifications, per-game chat.
- **Add a game by link**: any logged-in user can add a game that runs in a browser. It appears in the hub and is shown
  in a sandboxed frame. Players can report it, and three reports from different people hide it automatically.
- Everything persists in PostgreSQL: users, friendships, games, favourites, recently played, scores, reports.
- Play counts and leaderboards are real: the Top 10 starts empty and fills as people play. Nothing is faked.

## How multiplayer works

The server is a **relay with rooms** (`services/rooms.js`, Socket.IO namespace `/play`). One player in each room is the
host. The server decides who may start or end a game, enforces room size and validates messages. The *game* decides
who is authoritative:

- Board and card games: every client applies the same moves in the same order.
- Real-time games (Pong, Snake, Bumper Sumo, Orb Rush, Tug of War): the host runs the simulation and broadcasts
  state; other players send their input.
- Secret information (Sketch & Guess words, Rock Paper Scissors picks) is sent only to the host or the drawer.

If the host leaves mid-game, the room returns to the lobby. Because the host is a player's browser, the host could
cheat. That is fine for casual games, and the README notes it again under limitations.

## Adding games

### By link (any user)

Log in, open **Add a game**, paste an `https://` link and fill in a title, genre and icon. The server accepts only
public https addresses on other sites (no `http`, IP addresses, localhost, or your own domain). The game runs in an
`<iframe sandbox>` with no top-navigation permission, so it cannot read Plaza's page, storage or sessions.

Some websites refuse to be framed (they send `X-Frame-Options` or a CSP `frame-ancestors`). Players always get an
**Open in new tab** button as a fallback. Plaza cannot control multiplayer inside a community game; players can chat on
its page.

### As a built-in game (you, in the code)

1. Create `public/games/my-game/index.html` (copy any existing one) and `game.js`.
2. Add an entry to `games/registry.js` (slug, title, emoji, genre, min and max players, description).
3. Restart. The game is seeded into the database automatically.

`game.js` is tiny because the SDK (`public/sdk/plaza.js`) handles the menu, lobby, room codes and cleanup:

```js
Plaza.game({
  slug: 'my-game', title: 'My Game', min: 2, max: 4,
  start(room, stage) {
    const button = Plaza.h('button', { class: 'pz-btn primary', onclick: () => room.all('hit', room.me.name) }, 'Hit!');
    stage.append(button);
    room.on('hit', (who, from) => stage.append(`${from.name} hit it. `));
    if (room.isHost) room.after(10000, () => room.end('Thanks for playing!'));
  },
});
```

The `room` object offers `send`, `all`, `toHost`, `to`, `on`, `onLeave`, `every`, `after`, `raf`, `listen`, `end`, `score`
and `makeRng`. See the header comment in `public/sdk/plaza.js`.

## Project structure

```
plaza-games/
├── server.js                 Express app, security headers, routes, start-up
├── package.json  render.yaml  .env.example  .gitignore  README.md
├── config/                   env handling, genres and icons
├── database/init.js          pool, schema, seeding of built-in games
├── middleware/auth.js        JWT + requireAuth / optionalAuth
├── games/registry.js         the 15 built-in games (metadata)
├── routes/                   auth, games, users, friends, favourites, recent
├── services/                 catalog (queries + curation), rooms (multiplayer), realtime (presence), friends
├── sockets/                  index.js (hub: presence, chat, live counts), play.js (/play game rooms)
├── utils/                    errors, validation, serialisation
├── tests/                    node --test unit tests (rooms, catalog, link validation)
└── public/
    ├── index.html  css/style.css  assets/
    ├── js/                   hub app: app, util, auth, chrome, games, friends, profile, socket
    ├── sdk/                  plaza.js + plaza.css shared by every built-in game
    └── games/<slug>/         index.html + game.js for each of the 15 games
```

## Run it locally

1. Install Node.js 18 or newer and get a PostgreSQL database (a free Neon one is easiest, see below).
2. In the project folder:

```bash
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

3. Edit `.env`:

```
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
JWT_SECRET=<long random string>
PORT=3000
NODE_ENV=development
```

Generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

4. `npm run dev` (or `npm start`) and open http://localhost:3000. Tables are created and the 15 games seeded on start.
5. To try multiplayer alone, open the same game in two browser windows (use a private window for the second) and press
   Quick match in both.
6. `npm test` runs the unit tests.

Local Postgres without TLS: `DATABASE_URL=postgresql://postgres:password@localhost:5432/plaza`. TLS turns on automatically
in production or when the URL contains `sslmode=`. Override with `DATABASE_SSL=true|false`.

## Upload to GitHub

```bash
git init
git add .
git commit -m "Plaza game hub"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/plaza-games.git
git push -u origin main
```

Create the empty repository on github.com first. `.gitignore` excludes `node_modules` and `.env`. Commit the
`package-lock.json` that `npm install` creates.

## Create the free database on Neon

1. Sign up at https://neon.tech and create a project.
2. Click **Connect** and copy the connection string (it ends in `?sslmode=require`).
3. Use it as `DATABASE_URL`. Do not create tables by hand.

Neon pauses idle free databases. The first request afterwards can take a few seconds, and Plaza retries on start-up.

## Deploy to Render (free web service)

1. Push to GitHub. In Render choose **New > Web Service** and connect the repository.
2. Runtime **Node**. Build command `npm install`. Start command `npm start`. Instance type **Free**.
   Health check path `/healthz`. (Or use **New > Blueprint**, which reads `render.yaml`.)
3. Add the environment variables below and deploy.
4. Open your `https://….onrender.com` URL. WebSockets work on Render out of the box.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon connection string |
| `JWT_SECRET` | yes | 16+ random characters. Never commit it |
| `NODE_ENV` | yes | `production` |
| `PORT` | no | Render sets it |
| `PUBLIC_URL` | no | Your site URL. Blocks people from "adding" your own pages as community games (the request hostname and Render's own hostname are already blocked) |
| `DATABASE_SSL` | no | Force TLS on or off |

Render's free tier sleeps after about 15 minutes idle (the first visit then takes about a minute), and it restarts the
server from time to time. Open rooms and presence live in memory, so a restart ends any running games.

## Security notes

- Passwords: bcryptjs (cost 10). Login timing is equal for unknown usernames. JWTs are HS256, 30 days, and checked
  against the database on every protected request.
- Every SQL statement is parameterised and every user-specific query is scoped to the logged-in user.
- Inputs are validated server-side. Rate limits cover auth, adding games, reports, scores, plays and general API use;
  game sockets use a token bucket per connection and a 100 KB message cap.
- Helmet sets a CSP: scripts only from this origin. Games are separate files rather than inline scripts for that reason.
- Community games run in `sandbox` frames with no top-navigation permission, referrer removed, and no remote images or
  scripts are ever loaded by Plaza itself. Links are restricted to public https hosts. Reports auto-hide a game.
- The token is kept in `localStorage` so sessions persist and work with Socket.IO. An XSS bug would expose it, so all
  user text is HTML-escaped before display.

## Limitations (please read)

- **Cheating is possible.** Game logic runs in players' browsers (the host's, for real-time games), and leaderboard
  scores are reported by the game client. The boards are for fun. Type Racer rejects impossible speeds and blocks paste,
  but a determined player can still fake a score.
- **Moderation is light.** Reports hide a game after three different people flag it, but nobody reviews them. Before
  opening Plaza to the public, consider adding an admin review step. A hidden game's link stays blocked.
- Community games can be added by anyone with an account. Their content is on other sites.
- Presence, rooms and chat history are in memory, which is right for one instance. Several instances would need the
  Socket.IO Redis adapter and shared room state.
- Removing a community game deletes its favourites and history entries. There are no password resets, because no
  email is collected.
- If you ran an earlier version of this project against the same database, its old `favourites` and
  `recently_played` tables (which stored Roblox IDs) are dropped once and recreated on start-up.
