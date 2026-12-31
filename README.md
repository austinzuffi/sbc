Hi, you are cool and life is pretty tight.

# Soft Boys Club Radio

[softboys.club](https://softboys.club) is a small internet radio station run by friends. The page is a radio and a shelf of cassette tapes. Each tape is a station that is on the air right now. Put a tape in the radio, press play, and you're listening live.

It has been on the air since February 2020. It was built by Warlock and Bird, has carried live DJ sets and a fundraiser, and runs on its own stream server rather than someone else's platform. It's a hobby project: no ads, nothing to install, and no account needed to listen.

## Contents

- [The radio](#the-radio)
- [Pioneer, the archive](#pioneer-the-archive)
- [Being a member](#being-a-member)
- [How it works](#how-it-works)
- [For reference](#for-reference): running, deploying and version history

## The radio

**Tapes are stations.** The shelf shows one cassette for every station that is broadcasting. When a DJ goes live a new tape appears, and when a station stops its tape goes away. The list refreshes every 10 seconds, so there's no need to reload the page.

**Loading a tape.** Drag a tape into the slot on the radio, or tap it. Enter or Space works from the keyboard. Eject hands the tape back.

**It's always live.** Play opens a fresh connection each time, so after a pause you hear what is on now and not where you left off.

**It reconnects by itself.** If the stream drops because the DJ's connection hiccuped, the server restarted or your phone lost signal, the radio keeps retrying until it's back. If a station goes off the air while its tape is loaded, the tape stays in and the radio keeps trying to tune back in.

**The tape in a knot.** While the radio is loading, has run out of sound or is looking for a lost station, the cassette in it coughs up its tape, gets tangled and slurps it back in. It's drawn by code (`src/Components/Cassette/tangle.js`), a frame a row. With reduced motion turned on it's a single drawing.

**Recently played.** The button in the corner of the radio's screen lists what the station played before this song.

**The plus.** `+` finds the song on Spotify. For a member it also keeps the song on their list.

**Casting.** With a Chromecast (or, in Safari, an AirPlay speaker) nearby, a cast button appears on the screen. While casting, it says where the music is and has the button to stop.

**Now playing.** The radio shows the song title the station sends. The title and play/pause also appear on your phone's lock screen and work from headphone buttons.

**The shelf.** The tapes and the jukebox stand on one shelf, and one player plays whatever is picked from either: a tape goes in its slot, and so does the jukebox's record. Picking a song puts the jukebox on.

**On a phone** there is room for one of them at a time: the tabs at the top change it, and so does a swipe. It opens on the one you used last. The arrows turn the jukebox's titles.

**Volume.** The wheel on the right side of the radio goes from 0 to 11. Push its edge up or down, scroll over it, or use the arrow keys once it's selected. It's remembered for next time. (iPhones and iPads use their own volume buttons instead.)

**The disco ball.** It comes down when a tape is loaded and spins while the music plays.

**The TV.** On wide screens there's a television beside the radio, and stations that send video show up on it as channels. Power turns it on, the CH knob changes channel, and it starts muted so it doesn't talk over the radio. Double-click the picture for full screen.

**Colors.** Seven themes: pirate, classic, walnut, shore, jelly (clear plastic), ansi and oil (a liquid light show). On a computer, pick one with the crayons under the badge in the corner. On a phone, tap `theme:` in the footer. Your pick is remembered.

**The way to Pioneer.** The small tilted window in the top corner is a doorway to the archive.

**The portal.** A full page of what's on, for the oil theme: every station with its song, the loaded station as a page of its own, and what every station just played. It opens at `/?portal`, and picking another color goes back to the shelf. The music carries on.

## Pioneer, the archive

[pioneer.softboys.club](https://pioneer.softboys.club) is the club's music archive: a library of albums with a player that looks like a terminal. It needs a login, so it's for members. This is what's behind the door.

### Browsing and playing

- Albums are listed newest first. `[>]` next to an album plays it without leaving the page.
- Open an album to see its tracks and click one to play it. An album split into `CD 1`, `CD 2` and so on plays as one album.
- Music keeps playing while you browse. If you reload or come back later, it picks up at the same track and position.
- If your connection drops mid-song, the song resumes where it stopped instead of skipping ahead.
- `[dl]` downloads a song. `[like]` keeps it on your list.
- Losing the connection never stops what's playing: a folder you've opened shows as it was, and a new one says it couldn't load.

### What plays next

- An album's own tracks always play in order.
- When an album ends, a random album follows. An album isn't picked again until the others have had a turn.
- `[ shuffle albums ]` starts a random album when nothing is playing. If music is already playing, it opens a random album's page and leaves the music alone, so you can look before you commit.
- `[ queue ]` on an album's page lines that album up after the current one. Press it again to take it back out.
- Narrow the list with a genre tag or a search before you start an album, and the random albums that follow come only from that narrowed list.

### Genre tags

Every album gets a genre tag, and a row of tags at the top filters the list. Tags come from the music files. When a file's tag is missing or vague ("Electronic", "Pop"), Discogs is asked for a better one.

### Sharing a song

`[url]` next to a song copies a short link to it (on a phone it opens the share sheet). Pasted into a chat, the link shows a preview with the song title, artist, album, year and cover. Opening it shows the album and plays that song, after the login.

### Even volume

Every song's loudness is measured ahead of time, and the player turns loud songs down to match. Going from a quiet 1970s record to a loud new one doesn't make you jump. An album played in order is turned down as a whole, so its quiet songs stay quieter than its loud ones. `[lvl]` turns this off. iPhones and iPads don't let a web page set the volume, so they play everything as it is.

### Colors

Three themes (green, walnut and shore), each with a dark version. `[inv]` flips to it.

### Keys

| Key | Does |
|---|---|
| `space` | play / pause |
| `←` `→` | back / forward 10 seconds |
| `shift` + `←` `→` | previous / next track |
| `/` | search |
| `t` | next theme |
| `i` | invert colors |
| `n` | volume leveling on / off |
| `l` | like / unlike the song |

## Being a member

Anyone can [join](https://softboys.club/join/) with a username and a password; a mobile number is optional. One login covers everything below.

| Who | Can |
|---|---|
| Anyone | listen, skip a song, see what was played, cast, find a song on Spotify, text JOIN to the club number |
| Members | open pioneer, like songs on the radio and in pioneer, get club texts, and run their account from their folio ([vip.softboys.club](https://vip.softboys.club)): liked songs, number, texts, password, leaving for good |
| Admins | also grab a radio song's album onto pioneer, delete albums there, and text the club from the dispatch desk |

## How it works

- **This repo is the front page**: a React app built with Vite and served as static files from Cloudflare Workers. The Worker in front of it (`worker/`) does the accounts.
- **The Worker** (`worker/index.js` lists every address it answers) keeps members, liked songs and logins in a D1 database, sends texts through Twilio, lets members into pioneer, checks every 5 minutes that the stations are on, and mails the admin when one isn't. On Mondays it mails a summary of the week.
- **The stations come from [Icecast](https://icecast.org)**, an open-source stream server the club runs itself. The page asks Icecast which stations are live (`/status-json.xsl`) and makes a tape for each one. Playing a tape points an ordinary `<audio>` element at that station's stream.
- **Live DJs** connect to Icecast from their own computers with any broadcasting software.
- **The auto DJ** fills the air between live sets. It's a shell script around `ffmpeg` that shuffles a folder of music into a station around the clock. Songs play back to back with no gap, quiet and loud records are evened out, and each song's title is sent along so the radio can show it.
- **Pioneer** is a plain nginx folder listing with a theme on top: one stylesheet and one script turn the file table into the player. A few scripts run on the server each night to convert new albums to MP3, find covers, look up genres, make the short links and measure loudness. With JavaScript off, the plain file listing still works.

The original project is [joelkperkins/Soft-Boys-Club-Radio](https://github.com/joelkperkins/Soft-Boys-Club-Radio).

with <3 Warlock and Bird

---

## For reference

Notes for whoever is working on the site.

### Where things are

| | |
|---|---|
| `src/` | the front page. `Components/Radio/`: `useStream.js` plays, reconnects and casts; the other hooks each do one thing (skip, volume, grab...); `parts.js` is how it looks |
| `src/jukebox.js`, `Components/Jukebox/`, `themes/jukebox.css` | the jukebox, the main thing on the page: one live tape that members fill, with Crate Brain inside. It is "get on aux" in ansi and "pirate radio" in pirate. Try it without the real station: `npm run try-jukebox` |
| `Components/Shelf/`, `themes/shelf.css` | the front page: the shelf, its labels and tabs, and the log in corner |
| `src/layout.js`, `Components/Portal/`, `themes/portal.css` | the portal: when it opens, what it shows, how it looks |
| `src/member.js` | who's logged in, and their liked songs |
| `worker/` | one file per job: `accounts`, `texts`, `dispatch`, `likes`, `grab`, `jukebox`, `pioneer`, `vip`, `watch`, `alerts`, `tidy` |
| `public/` | the plain pages (join, folio, dispatch desk, privacy, terms); `club.js` is what they share |
| `cast/` | the page a Chromecast shows |
| `migrations/` | the database, step by step |
| `test/` | the Worker run against an in-memory club: no network, about a second |

### Scripts

| | |
|---|---|
| `npm start` | the front page while you edit it |
| `npm test` | the tests (Node 22.15 or newer) |
| `npm run build` | builds to `dist`; then `npx wrangler dev` runs the whole site, Worker included |
| `npm run backup` | saves the live database to `backups/` (never committed) |
| `npm run migrate` | a backup, then any new migrations on the live database |

### Deploying

**Whatever lands on `master` is live** on Cloudflare about a minute later. Two ways to get it there:

**Small change** (wording, colors, one obvious fix): run `npm test`, then push to `master`.

**Big change** (sign-in, the database, the player, casting, anything you'd want to undo in one go): use a pull request. It's a branch with a page on GitHub showing what changed and whether the tests passed. Nothing is live until it's merged, and you can merge your own.

1. `git switch -c my-change`, commit, `git push -u origin my-change`.
2. Open the link git prints and press **Create pull request**. Check that the base is `austinzuffi/sbc`: this repo is a fork, so GitHub may suggest the original.
3. Wait for the green check. A red one says what broke; push the fix to the same branch.
4. A new file in `migrations/`? `npm run migrate` now, **before** merging: the new code needs its tables the moment it's live. (Pushing straight to `master`? Same rule: migrate first.)
5. Press **Merge pull request**. Then `git switch master && git pull`.

The tests don't hold back Cloudflare: a push or merge to `master` goes live even when they fail.

**Undo:** press **Revert** on the merged pull request and merge the one it makes, or `git revert <commit>` and push. Fastest: the Cloudflare dashboard (Workers, softboys-club, Deployments) goes back to the previous version; revert the code too, or the next push brings it back. A migration isn't undone by any of these.
