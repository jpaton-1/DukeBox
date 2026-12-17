# DukeBox

A jukebox web app for the Flentrop at 50 exhibit, modelled on the Wurlitzer 3700 "Americana" (1972–73), with a wood cabinet, gold trim and Duke Royal Blue ribbed panels: the black selector plate with its light rod and a full-width row of yellow buttons, a glass title deck in large, high-contrast type, and "Record playing" in the centre. A window below the nameplate shows the record changer at work. It's a plain static website: no build step, no database, no server code. The same folder can go on the web for anyone to use, or run on the exhibit MacBook with no internet.

## Put it on the web, with the music on MEGA

1. **Upload the music.** Drag everything inside `app/audio/` (the 174 `rec….m4a` files, 1.4 GB) into the shared MEGA folder **DukeBox**. Keep the file names as they are.
2. **The link is already in `config.js`:** `megaFolder: "https://mega.nz/folder/RUVmkDrK#GVZrTJRLT-wM6_djSbDa0A"`. If you ever share a different folder, paste its link there. A *file request* link won't work, because it only accepts uploads.
3. **Publish the site.** Upload the `app` folder *without* the `audio/` subfolder to any static web host, such as Netlify (drag and drop the folder), GitHub Pages, or a Duke web space. `index.html` is the page.

How it plays: each visitor's browser downloads the chosen track from MEGA and decrypts it on the spot. This happens while the record-changer sequence runs, and the next two songs in line download in the background. Any track that isn't on MEGA plays from the local `audio/` folder if that folder is there. The MEGA client code is bundled in `js/vendor/megajs.js` (MIT license), so the site doesn't depend on anyone else's CDN.

Things to know about MEGA:
- **Transfer limits.** MEGA limits how much people without a MEGA account can download. The limit is counted per visitor's internet connection (their IP address), not against your account, so visitors don't share one allowance. MEGA doesn't publish the number and changes it with load; it's usually several gigabytes every few hours. A track averages 8.5 MB, so a visitor can normally play hundreds before hitting it. Places where many people share one connection (a campus or office network) can hit it sooner.
- **What happens at the limit.** If a download is refused or stalls for 60 seconds, the jukebox leaves MEGA alone for 10 minutes. If the site also has the `audio/` folder, it plays from there instead. If not, it stops the line and shows "The music library is busy — please try again in a few minutes", rather than skipping through every song.
- **The exhibit Mac never uses MEGA.** When it runs from `Start DukeBox.command` it plays the copies in `audio/` (setting `kioskUsesLocalAudio` in `config.js`), so the exhibit can't hit the limit and keeps working without internet.
- **For heavy public use,** host `audio/` on an ordinary file host or CDN, either alongside MEGA (upload `audio/` with the site so it's the fallback) or instead of it (set `audioBase` to that address and leave `megaFolder` empty).
- **Who can listen.** Anyone with the site can get the music. That fits wide distribution, since you hold the rights.
- **Adding audio later.** Upload new `.m4a` files into the same MEGA folder. The link doesn't change.

## Run it on the exhibit Mac (no internet needed)

Double-click **`Start DukeBox.command`**. It starts a small local server and opens the jukebox full screen in Google Chrome (kiosk mode).

- To quit, press **Cmd+Q** in Chrome, then close the Terminal window.
- The first time you start it, macOS may block the file. If it does, right-click it, choose **Open**, and confirm.
- Without Chrome it opens in Safari. Use View → Enter Full Screen.

## How visitors use it

- Tap a title strip, or press a **letter** and then a **number** on the yellow selector buttons (for example **B 7**).
- The deck shows two letters at a time, one each side of the centre column, as wide cards: title and composer on the first line, organist and occasion on the second. Pages run **A–B**, **C–D** … **S–T**; switch with the buttons at the bottom of the centre column, or swipe across the titles. Pressing a letter also jumps to its page. (`lettersPerPage` in `config.js`: 4 fits more letters on a page, in narrower cards.)
- The record playing now (code, title, composer, recording, time left) shows in the bottom panel, next to the record-changer window.
- Every pick drops a coin: a dime pops up from the chosen title, arcs over and clinks into the coin slot at the end of the buttons. Play is always free.
- Picks wait in line (up to 12). The whole line shows under "Up next" in the centre column, in order, and scrolls with a finger when it is long. Tapping a song there shows where it is on the deck. Messages such as "B7 selected · 2nd in line" appear at the top of the centre column. There's no chime when a song is added.
- When a record changes, the light rod chases and the motor whirrs while the ring of records turns until the chosen record faces the turntable; the record slides out, turns flat as it is carried across, lands on the platter and starts spinning, and the tone arm swings in. When the song ends the record goes back into its slot the same way. The record is drawn at the same size throughout (it's one 3D scene). While music plays, the rod's segments follow the music like a spectrum meter.
- **Sound starts with the tap that picks a song.** No extra "tap to start" is needed. On the exhibit Mac, the launcher runs Chrome with autoplay allowed, so sound never waits on a gesture there at all.
- **Full screen:** in a web browser the jukebox stays in the browser window; it no longer goes full screen by itself. Use the browser's own full screen or the staff panel's **Full screen** button (set `autoFullscreen: true` in `config.js` to bring back full screen on the first touch). On the exhibit Mac the launcher still opens Chrome full screen (kiosk mode). It is drawn at 1920×1080 and scales to fit, so a 4K (3840×2160) screen shows it exactly twice as large and stays sharp.
- When nobody has touched it for 45 seconds, it goes into attract mode: chasing lights, "Touch any title to play", and pages flipping on their own.

## Staff panel

**Hold the gold DukeBox nameplate (lower left) for 3 seconds.** From there you can:

- set the music and effects volume
- skip the current song
- stop the music and clear the line
- go full screen

Settings you change here are remembered on this Mac.

## US-only recordings

`usOnly` in `config.js` lists recordings (by Airtable record id) that the website offers only to visitors in the United States: at the moment R7, Vaughan Williams's Mass in G minor, which is public domain in the US but protected in the UK and EU until the end of 2028. The page asks Cloudflare (with country.is as a backup) which country the visitor is in; if the answer isn't "US", or there is no answer, the selection is an empty slot. The exhibit Mac always plays it. This is a good-faith restriction only: the file is still in the public MEGA folder, and a determined visitor with a VPN can get round it.

## Settings

Edit `config.js`. It covers the line length, a time limit for long pieces (`maxPlaySeconds`), the attract delay, hiding the mouse pointer, and so on.

## Adding recordings

Airtable records with no audio are left off the jukebox. 13 such records, from the second performance of Fenner Douglass's inaugural recital, are left off at the moment.

1. Add the audio to Airtable. Then either ask Claude to re-pull the base, or put the files in `../Audio Files/` and update `data/airtable-export.json` with each record's file name.
2. Run:
   ```
   python3 app/tools/update_library.py
   ```
   This converts any new audio into `audio/` (it needs ffmpeg: `brew install ffmpeg`) and rebuilds `data/tracks.js`.
3. If you use MEGA, upload the new `.m4a` files from `audio/` to the MEGA folder, then publish the updated `data/tracks.js`. On the website, a recording that isn't on MEGA yet shows as "Coming soon" and lights up by itself once it's uploaded; the kiosk Mac plays it straight away from `audio/`.

Selection codes go in the order of `data/airtable-export.json`, counting only records that have audio. New records go at the end, so existing codes stay put; but when audio arrives for a record that was left off, the codes after it move up by one.

## Running a kiosk Mac

- **System Settings → Lock Screen / Displays:** never turn off the display and never require a password.
- **Focus:** turn on Do Not Disturb so notifications don't pop up.
- **Login Items:** add `Start DukeBox.command` so the jukebox comes back after a restart.
- **Touchscreen:** set `hideCursor: true` in `config.js`.

## Files

| Path | What |
|---|---|
| `index.html`, `css/`, `js/` | the jukebox |
| `config.js` | settings |
| `audio/` | browser-ready AAC copies, 256 kbps, one per Airtable record (`<record id>.m4a`) |
| `data/tracks.js` | the music library (generated) |
| `data/airtable-export.json` | the Airtable data it was built from |
| `tools/` | library updater and local server (not needed on the web) |
| `js/vendor/megajs.js` | MEGA download and decrypt library (MIT) |

The original full-quality files are untouched in `../Audio Files/`.
