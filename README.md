# Lantern VTT

A small, self-hosted virtual tabletop in the spirit of Fantasy Grounds. It has a shared map with tokens and fog of war, a dice roller, character sheets, a **combat tracker**, **story notes**, built-in **rules for each game system**, a **searchable PDF library** you share with your players, **video calls**, and **GoDice** smart-dice support. It runs on Windows, macOS and Linux, and players can join from an **Android tablet app**.

![The GM's view of a Call of Cthulhu game: a generated 1920s house with walls, doors and tokens, and skill rolls in the chat](docs/screenshots/table-gm.jpg)

<table><tr>
<td width="50%"><img src="docs/screenshots/table-player.jpg" alt="The same scene as a player sees it: only what their investigators can see, plus the rooms they've already been through"></td>
<td width="50%"><img src="docs/screenshots/campaign-page.jpg" alt="The campaign page: next game, who's played and session write-ups"></td>
</tr><tr>
<td><sub>What a player sees: line of sight, and the rooms they've already explored. The hidden thing in the cellar stays hidden.</sub></td>
<td><sub>The campaign page: next game, the players, session write-ups.</sub></td>
</tr></table>

- **Map** – upload any image, line up a grid, drag tokens around (they snap), measure distances, ping spots. The GM gets reveal/cover fog tools and hidden tokens, and map layers: **Floor**, **Room** (a building's insides), **Tokens**, **Roof** and **GM**. Drag over a building on the Roof layer to put a roof on it; players see the roof until the GM takes it off (double-click) or one of their tokens goes inside.
- **Dice** – server-side secure rolls, with exploding dice, keep-highest/lowest, Cyberpunk RED crits/fumbles and Savage Worlds wild dice. Rolls can go to everyone or to the GM only.
- **Rulesets** – pick the game per campaign: **D&D 5e**, **Traveller**, **Call of Cthulhu 7e**, **Tales from the Loop**, **Cyberpunk RED**, **Savage Worlds**, **Fate**, **Year Zero**, **2d20**, **Forged in the Dark** (Blades in the Dark) or **Generic**, plus three small fun ones: **Lasers & Feelings**, **Honey Heist** and **Risus**. Some have **settings** on top: Deadlands and Achtung! Cthulhu (Savage Worlds), Achtung! Cthulhu (2d20), Vaesen and Tales from the Loop (Year Zero), Dresden Files (Fate). The ruleset sets the character sheets, how initiative works, the dice shortcuts and the built-in rules.
- **Character sheets** – one for each ruleset. Every stat, skill and weapon has a roll button. Sheets can be linked to tokens, which then show a health bar.
- **Combat tracker** – turn order using each game's own initiative, rounds, hit points, conditions that count down, and hidden NPCs. Players see only what they should, and the active token glows on the map.
- **Story notes** – the GM's adventure prep with read-aloud boxes, tables and links to other notes, PDF pages and rules. Notes stay private until you share or reveal them. Players can keep their own notes too.
- **Built-in rules** – the full **D&D 5e SRD** (monsters with rollable stat blocks, spells, conditions, magic items, equipment, rules). Monsters can be dropped straight into combat. The other rulesets have quick-reference pages.
- **PDF library** – upload rulebooks, adventures and handouts, choose who can read each one, and search them all at once. Players read them in a built-in viewer. The GM can show a page, or just part of one, to the whole table, or turn it into the battle map.
- **Video calls** – everyone at the table can join with camera and microphone. You get mute and camera buttons, device choice, a speaking indicator, and a dock beside or below the map.
- **GoDice** – connect your dice over Bluetooth. Every roll button then waits for your physical dice. Explosions and crits ask for the extra die. You can also just roll loose dice and they appear in chat.
- **3D dice** – digital rolls tumble across everyone's screen, the same dice for everyone. Turn on *On the table* for a scene and they land on the map, bounce off walls and knock tokens over.

No database and no build step. State is saved as JSON files in `data/`.

There are two ways to run it: the **desktop app** for Windows, Mac and Linux (Host / Join, like Fantasy Grounds), or a **plain Node server** that people open in a browser.

## Download

Installers are on the [Releases page](../../releases):

| | |
|---|---|
| Windows | `Lantern-VTT-Setup-x.y.z.exe` |
| Mac with Apple silicon (M1 and later) | `Lantern-VTT-x.y.z-mac-arm64.dmg` |
| Intel Mac (also runs on Apple silicon) | `Lantern-VTT-x.y.z-mac-x64.dmg` |
| Linux | `Lantern-VTT-x.y.z-linux-x86_64.AppImage` |
| Chromebook, Debian, Ubuntu, Mint | `Lantern-VTT-x.y.z-linux-amd64.deb`, or `-arm64.deb` on an ARM Chromebook |
| Android tablet (joins games) | `Lantern-VTT-x.y.z-android.apk` |

They're built automatically by GitHub Actions (`.github/workflows/build.yml`) whenever a version tag such as `v0.7.0` is pushed. *Actions → Build installers → Run workflow* builds them too, without making a release. The files appear under *Artifacts* at the bottom of the run.

The apps aren't signed with a paid certificate, so the first launch needs one extra step:
- **Windows:** SmartScreen warns. Choose *More info → Run anyway*.
- **Mac:** open the app once and macOS blocks it. Go to *System Settings → Privacy & Security* and press **Open Anyway**. If macOS instead says the app "is damaged", run `xattr -dr com.apple.quarantine "/Applications/Lantern VTT.app"` in Terminal once.
- **Mac, when hosting:** allow incoming connections when macOS asks, so players can reach you.
- **Linux:** make the AppImage executable (`chmod +x`) and run it, or install the `.deb` (`sudo apt install ./Lantern-VTT-*.deb`) for a proper menu entry.
- **ChromeOS:** see below — the `.deb` is the one to use.
- **Android:** open the `.apk` on the tablet and allow installing apps from your browser or file manager when asked.


---

## Desktop app

**Windows:** `Lantern-VTT-Setup-x.y.z.exe` installs per-user, so no admin rights are needed, and adds Start-menu and desktop shortcuts. **Mac:** open the `.dmg` and drag Lantern VTT to Applications. Everything below works the same on both.

### Hosting (GM)

1. Enter your name, a campaign name and a GM password, then press **Start hosting**. Next time, just click the campaign: the launcher lists **Your campaigns** as cards with a picture of where you left off, the ruleset, the scenes and when you last played, newest first. The picture is the GM's view of the map, saved every few minutes while you play. **New campaign** starts a fresh one, and a search box appears once you have more than six.
2. Lantern runs the server inside the app and opens the table, with you joined as GM.
3. The launcher shows the addresses players on your network can use (e.g. `192.168.1.20:3000`). *Game → Hosting info* shows them again.
4. For players over the internet:
   - Forward the TCP port (3000 by default) on your router to your PC.
   - Give them your public IP followed by the port. The launcher's *find it* link looks up your public IP.
   - When Windows asks about the firewall the first time, allow Lantern.
5. Campaigns and the PDF library are saved in `%APPDATA%\Lantern VTT\campaigns` on Windows, or `~/Library/Application Support/Lantern VTT/campaigns` on a Mac. Back up that folder.

### Joining (players)

1. Enter your name, the campaign name and the GM's address, then press **Join**.
2. The first time you use a new address, Lantern restarts once. That marks the address as trusted so GoDice can connect without HTTPS.

Players without the app can still join from Chrome or Edge at `http://<address>/?room=<campaign>`, but browser players need HTTPS for GoDice.

### GoDice in the app

d6 GoDice work straight away: at the table, **Connect a die** opens Lantern's own Bluetooth picker. Roll the die to wake it, then pick it from the list.

For other shells (d4, d8, d10, d12, d20), press **Download** under *Extra shells* in the launcher, then pick **Particula · all shells** at the table under Dice → GoDice.

### Building the installer yourself

```bash
npm install
npm run desktop     # run the app from source
npm run dist        # Windows installer  (dist/Lantern-VTT-Setup-<version>.exe)
npm run dist:mac    # Mac .dmg files      (must be run on a Mac)
npm run dist:linux  # Linux AppImage
```

The simplest way to get all three is to push a version tag and let GitHub Actions build them. Building the Windows installer on Linux works, but needs Wine with 32-bit support.

---

## Quick start (Node server)

You need **Node.js 18 or newer**.

```bash
npm install
npm run get-godice      # optional — downloads the official GoDice library (see below)
npm start
```

Open http://localhost:3000. Choose a room name (e.g. `thaw`) and your name, then enter.

**GM password.** On first start, Lantern generates one, prints it in the console and saves it to `data/gm-password.txt`. To choose your own, set `GM_PASSWORD`:

```powershell
# Windows PowerShell
$env:GM_PASSWORD = "something-long"; npm start
```
```bash
# Linux / macOS
GM_PASSWORD=something-long npm start
```

Players join with just a room name and their own name. Send them a link like `https://your-host/?room=thaw`.

| Setting | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `HOST` | `0.0.0.0` | Use `127.0.0.1` when running behind a reverse proxy |
| `GM_PASSWORD` | generated | |
| `DATA_DIR` | `./data` | Rooms (`rooms/*.json`), uploaded images (`uploads/`) and the PDF library (`library/`) |
| `LIBRARY_MAX_MB` | `1024` | Largest PDF the GM can upload |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | — | Optional TURN relay for video calls on awkward networks |

---

## GoDice

Lantern's default GoDice driver is the Web Bluetooth client from Flick's *GoDice for Roll20* extension (`public/js/lib/godice-ble.js`). It's bundled, reads standard **d6** GoDice, and needs nothing installed. The same extension also supplies the Traveller rules (`traveller.js`: characteristic DMs, specialities, Jack-of-all-Trades, effect tiers) and the attack flavour lines (`flavour.js` — edit or add lines freely).

Particula's official library is only needed for the **other shells** (d4, d8, d10, d12, d20, d%). Choose the driver under Dice → GoDice.

### 1. Install the Particula library (other shells only)

```bash
npm run get-godice
```

This downloads Particula's official [GoDice JavaScript API](https://github.com/ParticulaCode/GoDiceJavaScriptAPI) into `public/vendor/godice.js`. It isn't bundled with Lantern because its licence doesn't allow redistribution. By downloading it you accept Particula's licence, which covers **personal, non-commercial use**. That's fine for your own group, but it rules out running Lantern as a public or commercial service with GoDice enabled.

### 2. Browser requirements

GoDice connects through **Web Bluetooth**. That means:

- **Chrome or Edge** on Windows, macOS, Linux, Android or ChromeOS. Firefox and Safari don't support it, and iPhones/iPads can't connect at all.
- A **secure page**. `http://localhost` counts. Anyone connecting from another machine needs Lantern served over **HTTPS** (see *Hosting* below).

Only the person whose dice are connected needs this. Everyone else can use any browser.

### 3. Connect and set shells

1. In the **Dice** tab, click **Connect a die**. Roll the die once first to wake it up.
2. Pick it in the browser's Bluetooth dialog. It flashes blue when connected.
3. With the Particula driver, set each die's **shell** (D6, D20, D10, D10X, D4, D8 or D12) to match the one fitted. Lantern remembers this per die. The built-in driver always reads d6.
4. Click a die's coloured dot to flash it, which helps you tell identical dice apart.

### 4. Roll

Switch **Roll with** to **GoDice**. Every roll button and quick roll then opens a tray showing the dice it needs:

- Roll the matching dice. Each die flashes green when its result is accepted. Dice rolled together can land in any order.
- **Explosions** (Savage Worlds aces, `!`) and **Cyberpunk RED crits/fumbles** ask for one more die.
- **d%** is a D10X (tens) plus a D10 (units).
- If a die is missing or misbehaving, type its value into the tray, press **Roll rest digitally**, or **Cancel**.
- Rolls are tagged *GoDice* in chat, or *GoDice + other* if some values were typed or rolled digitally.

Dice rolled when no check is waiting are posted as a loose roll, grouped if they land together. You can turn this off in the Dice tab. A d10 normally reads 0 as 10, and there's a checkbox if your game wants 0.

A die that lands tilted asks you to roll it again. Shaking a die without rolling it, or nudging it to another face, is ignored.

### If dice keep dropping out

Lantern keeps trying to reconnect a die for as long as the table is open, so a die that drops usually comes back on its own. Pick it up and roll it to wake it. Its row says *Reconnecting…* while that happens, and **Dice → Connection log** shows every connect, drop and retry, with the battery level at the time.

The usual causes:

- **Low battery.** Lantern warns at 15%. A die with a low battery often survives the connection, then drops on the first rolls, because rolling and flashing its lights draw the most power. Charge it fully and try again.
- **Still connected elsewhere.** Close the GoDice phone app, and any other browser tab or computer the die was connected to.
- **Range and interference.** Keep the dice within a couple of metres of the computer, with a clear path. Some laptops' built-in Bluetooth is weak; a cheap USB Bluetooth 5 adapter helps.
- **Windows power saving.** In Device Manager → Bluetooth → your adapter → Power Management, untick *Allow the computer to turn off this device to save power*.

> Physical rolls are reported to the server by the player's browser, so unlike digital rolls they rely on trust. That's the same as rolling real dice at a real table.

---

## Chromebook

Lantern runs on ChromeOS through its built-in Linux, and a Chromebook can host as well as play.

**Playing only.** Nothing to install: open `http://<the GM's address>/?room=<campaign>` in Chrome. The one thing that doesn't work over a plain `http://` address is GoDice, because Bluetooth in a browser needs a secure page — join over the online share link instead and the dice work.

**Installing the app.** Turn on Linux: *Settings → About ChromeOS → Linux (Developers) → Turn on*. Then download the `.deb` (the `-arm64` one if your Chromebook has an ARM chip, `-amd64` if it's Intel or AMD), open it in the Files app and press *Install*. Lantern appears in your launcher like any other app. The AppImage is no use here — ChromeOS can't run it.

**Hosting from a Chromebook.** Linux apps sit on their own private network inside ChromeOS, so one extra step is needed before anyone can reach you:

1. *Settings → Linux (Developers) → Port forwarding*.
2. Add port **3000**, protocol **TCP**. Leave it on while you play.
3. *Settings → Network → your Wi-Fi → IP address* is the address players type, with `:3000` after it.

Lantern notices it's on a Chromebook and shows these steps on the Host screen and under *Game → Hosting info*, so you don't have to remember them. **Share online** works too and needs no port forwarding at all — easiest if your players aren't in the room.

GoDice can't reach the Chromebook's Bluetooth from inside Linux. Pair them in a Chrome tab on the same Chromebook, or let another player roll.

## Hosting for remote players

Players on your home network can always join with the address shown in the launcher. For players anywhere else, pick one of these.

### Share online (easiest)

Tick **Share online** in the launcher before **Start hosting**, or press **Scene → Players outside your network → Share online** at the table. A moment later you get a link like `https://brave-otter-lantern.trycloudflare.com/?room=thaw`. Press **Copy** and send it to your group.

- Players open the link in **Chrome or Edge**, or paste it into **Join** in the desktop app or the Android app, which also fills in the room.
- The link is **https**, so players' GoDice work in the browser too.
- Nothing to set up. No router port forwarding, no account.
- The first time, Lantern downloads Cloudflare's small open-source tunnel program, `cloudflared` (Apache-2.0), from Cloudflare's GitHub releases. The tunnel stops when you stop hosting or close Lantern.
- **The link changes every time you share.** Send the new one each session.
- **Anyone with the link can join as a player.** Only send it to your group. The GM password still protects GM powers.
- It runs on Cloudflare's free [quick tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). They have no uptime guarantee and Cloudflare describes them as for testing. If one stops, Lantern tells you; share again for a new link.

Running the plain Node server instead of the app? Use `npm start -- --share`, or set `SHARE=1`. It prints the link.

### Tailscale (a private network for your group)

[Tailscale](https://tailscale.com/) is a free VPN that joins your group's devices into one private network. Nothing is open to the internet, and the address stays the same between sessions. It takes a little more setup, because every player installs it once.

1. You and each player install Tailscale (Windows, Mac, Linux, Android and iPhone) and sign in.
2. Add the players to your tailnet. In the Tailscale admin console, go to **Users → Invite users**. Or, for a lighter touch, **share** just your PC with each player from **Machines → Share**.
3. Host as normal. The launcher shows your **Tailscale address** (it starts `100.`) next to your home-network address.
4. Players join with that address, for example `100.101.2.3:3000`.

GoDice work over Tailscale in the desktop and Android apps. In a plain browser, Web Bluetooth needs https: run `tailscale serve 3000` on the host and give players the `https://….ts.net` address it prints.

### Your own domain

To serve Lantern from your own address, put it behind HTTPS. Any reverse proxy works as long as it passes WebSocket upgrades through.

**Caddy** is the easiest, because it gets a Let's Encrypt certificate automatically. Forward ports 80 and 443 to the host, point a DNS name at your IP, then use this `Caddyfile`:

```
vtt.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

On **IIS**, that means ARR plus the WebSocket Protocol feature. For a permanent address on Cloudflare, set up a [named tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps) instead of a quick one.

### Keeping it running

- **Windows service**: [NSSM](https://nssm.cc/) works well. Run `nssm install LanternVTT "C:\Program Files\nodejs\node.exe" "C:\lantern-vtt\server.js"`, set the app directory, then add `GM_PASSWORD` and `HOST` under *Environment*.
- **Docker**: `docker build -t lantern-vtt .` then `docker run -d -p 3000:3000 -v lantern-data:/app/data -e GM_PASSWORD=... lantern-vtt`. Run `npm run get-godice` before building if you want GoDice included in the image.
- **Linux**: a systemd unit running `node server.js`.

**Backups.** Everything lives in `data/`. Copy that folder and you have the lot.

---

## Android app

The Android app lets players join a game from a tablet. It's a **companion**: the game is still hosted by the GM's desktop app or server. It's laid out for tablets. It runs on phones too, but the table is cramped there.

**Games on lanternrpg.party.** Press **Log in to lanternrpg.party** on the app's first screen, or paste your invite link into the address box. The site opens inside the app: log in once, then open a game from *Your games*. GoDice and the camera work there too. The Back button takes you back to the app's first screen. Other servers with logins open in the tablet's browser instead.

**Joining a game someone hosts themselves.** Enter the GM's address (the one their launcher shows, e.g. `192.168.1.20:3000`), the campaign name and your name. The app remembers the address. Everything works as on a computer:
- the map: drag to pan, pinch with two fingers to zoom, and long-press a token for its sheet
- sheets, dice and chat
- the combat tracker, notes, rules and PDFs
- video calls with the tablet's camera
- **GoDice** over the tablet's own Bluetooth, d6 dice only (see below)

**Why an app rather than the browser?**
- Android's Chrome only allows cameras and GoDice on secure (HTTPS) pages, and a home game is usually plain `http://`.
- The app carries Lantern's interface inside it, where the camera is allowed, and talks to the GM's server over the home network.
- It reaches GoDice through Android's own Bluetooth, which needs Android 7 or later and Bluetooth turned on.

**GoDice** in the app use the built-in driver, so they read standard d6 dice. Particula's library for other shells only works in desktop browsers and the desktop app.

**Versions.** For a game someone hosts themselves, the app and the GM's Lantern should be the same version. The app warns when they aren't. Games on lanternrpg.party are always the site's own version.

**Updates and signing.** The APK from GitHub is *debug-signed* unless you give the build your own key. Each build is then signed differently, so to update you uninstall the old app first. You lose only the remembered address. To have updates install over the top instead:
1. Create a key once (Java's `keytool` comes with any JDK):
   `keytool -genkeypair -v -keystore lantern.keystore -alias lantern -keyalg RSA -keysize 2048 -validity 10000`
2. In the GitHub repository, go to *Settings → Secrets and variables → Actions* and add `ANDROID_KEYSTORE_BASE64` (the output of `base64 -w0 lantern.keystore`), `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` (`lantern`).
3. Keep `lantern.keystore` and its password safe. Every future version must be signed with it.

**Building it yourself.**
- `npm run mobile:sync` copies Lantern's interface into the Android project (`mobile/android`).
- `npm run android` does that and opens the project in Android Studio.
- The native GoDice driver is `mobile/native-ble.js`, and the app start-up code is `mobile/app-shell.js`.

---

## Video calls

Press **Join video**, top right. Your browser or the app asks for the camera and microphone the first time. A dock of video tiles appears over the map:

| Control | Does |
|---|---|
| 🎤 | mute / unmute (**Ctrl/Cmd+D**) |
| 📷 | camera on / off (**Ctrl/Cmd+E**) |
| ⚙ | choose which camera and microphone |
| ⤢ | small / medium / large tiles |
| ⇆ | dock beside the map or along the bottom |
| ▾ | tuck the videos away (you stay in the call) |
| Click a tile | enlarge it |

The tile of whoever's talking lights up green. With no camera you join with sound only. A ● next to someone's name means they're in the call.

**How it works.** Audio and video go **directly between players** (WebRTC). The Lantern server only introduces them, so the host's upload isn't carrying everyone's video. Each person sends their video to every other person, which works well for a typical table of up to about six.

**Requirements.**
- Like GoDice, browsers only allow cameras on secure pages. The desktop app, `http://localhost`, or an HTTPS address all work. Plain `http://` addresses in a browser don't.
- Most home connections link up directly.

**Video relay.** Mobile data, hotspots and some home broadband block direct connections, so a player can see the table but their video stays on "connecting", then "can't connect". A relay passes their video along instead (still encrypted end to end). Choose one in **Scene → Video calls**:

- **Free relay** (the default): [Open Relay](https://metered.ca/tools/openrelay/), a free public relay. No sign-up; Lantern makes the logins itself. It's shared by everyone who uses it (about 20 GB a month), so for heavy use get your own.
- **My own relay**: a free account with [Metered](https://www.metered.ca/) or [Cloudflare](https://developers.cloudflare.com/realtime/), or your own coturn server. Enter its `turn:` address, username and password.
- **Off**: direct connections only.

The relay is only used when a direct link fails. After changing the setting, everyone in the call presses **Leave**, then **Join video**. Servers started with `TURN_URL=… TURN_USERNAME=… TURN_CREDENTIAL=… npm start` use that relay, and the setting can't be changed in the app.

---

## Music, ambience and sound effects

The **Audio** tab is the GM's soundboard. Everyone at the table hears it, in sync: someone joining halfway through a song starts at the same point as everyone else.

- **Add audio:** choose *as music*, *as ambience* or *as sound effects*, then **Choose files…**, or drop files onto the panel. MP3, OGG, M4A/AAC, WAV, FLAC, Opus and WebM work, up to 300 MB each (set `AUDIO_MAX_MB` to change). Files are stored with the campaign and sent to players' devices as they play, through the share link too.
- **Music** plays one track at a time as a playlist: ▶ on a track plays it, and the controls give pause, previous/next, stop, a position slider, shuffle, and a music volume for everyone. 🔁 repeats the playlist, 🔂 repeats one track, ➡️ plays the list once.
- **Ambience** tracks loop forever. Turn on as many as you like at once (rain, a fire and a distant crowd) and set each one's volume.
- **Sound effects** play once for everyone when you press 💥.
- Rename a track by editing its name, move it between music, ambience and effects with its menu, or delete it with ✕. **Stop all audio** silences everything.

Players see what's playing at the top of the Audio tab, with **their own volume and mute**, which only affects them. A ♪ on the tab shows that something is playing. If a browser won't play sound until the page has been clicked, players get a *click to listen* button.

Only use audio you have the rights to play to your group.

**Free music:** **Audio ▸ 🎵 Free music…** browses Kevin MacLeod's library at incompetech.com, which is free under Creative Commons Attribution 4.0. Pick a mood (tavern, battle, horror, mystery, calm, wonder, sci-fi, jazz) or search, press ▶ to listen, and **Add** to put it in the campaign. The hosting computer downloads it once (it needs to be online) and the track keeps its credit line, marked **CC**. **Credits** lists them all, ready to paste wherever you share a recording.

### Shortcuts, cues and Hue lights

A **cue** is one key combo that changes several things at once: play a particular track, switch ambience on or off, fire a sound effect, set the room's lights to a colour and effect, and give everyone's map a matching glow. Open **Audio ▸ ⌨ Shortcuts & lights…** (GM only).

- **+ New cue**, give it a name, **Record key…** and press the combo, then add what it does, in order. **▶ Try** runs it without saving. **Add starter cues** makes a set to change (Calm, Combat!, Dread, Lightning, Silence…) on Ctrl+Alt+number keys.
- The same cues show as buttons at the top of the Audio tab, handy on a touch screen.
- **Macro pads and stream controllers** (an Elgato Stream Deck, FIFINE's AmpliGame D6 and the like): set each button in the pad's own app to send a key combo, then record that combo in Lantern. F13–F24 are ideal, as they never type anything; combos with F13–F24, Ctrl, Alt or ⌘ also work while you're typing in chat. Keys only reach Lantern while its window is the active one.
- **Lights** have a colour, brightness, fade time and an effect: steady, candle flicker, slow pulse, storm (random lightning), alarm, or colour loop. **Flash** is a single burst (lightning, a gunshot). Tick *glow on screens too* and every player's map gets the same colour and effect.
- **Philips Hue:** in the **Hue lights** tab, **Look for bridges** (or type the bridge's address from the Hue app: Settings ▸ Hue Bridges ▸ ⓘ), press the round button on the bridge, then **Pair** within 30 seconds. Tick which lights Lantern may change. No Hue account is needed: Lantern talks to the bridge on your network, so the computer running Lantern (your desktop app when hosting, or the server) must be on the same network as the bridge. Pairing is kept for every game on that computer; cues are saved with each game.

### Logic: things that happen by themselves

**Library ▸ Logic ▸ Open the logic editor** (GM only) lets you wire up "when this happens, do that" with boxes and lines, a bit like Node-RED. No code: you drag nodes in from the left and join their dots.

- **Triggers** start a flow: dice rolled (any roll, or one with a label), a door opened, closed or tried while locked, a timer, the session beginning (the first person in after 3 hours), the scene changing, a chat command (a player types `/break seal`), or a button only you see.
- **Checks** send the message down one path or another: a roll's total, crit or fumble; a variable; a random chance; whether something has happened before (this session or ever); who did it.
- **Actions**: play music or a sound, Hue lights and screen glow, post to chat (to everyone, the GM, or a whisper to whoever set it off), show a handout, move everyone to a scene, unlock, lock, open, close or reveal a door, set a variable (for the campaign, for each player, or just for this run), mark an event, run one of your cues.
- **Flow**: wait a few seconds or minutes, pick a random path, **Ask the GM** (a Go / Skip card pops up for you), a gate you can open and shut, and **Debug** notes.
- Changes are a draft until you press **Deploy**, so nothing fires half-built mid-session. Each tab is a flow you can turn off on its own, or set to *Ask me first*. The switch on the Logic tab: **On**, **Paused** (triggers wait until you switch back) or **Off**. **Stop everything** cancels every wait and silences the audio.
- The **Debug** panel at the bottom shows what ran and why; nodes show a count and their last result. **Variables and events** lets you see and change what's saved. **Export / Import** copies a flow as text.
- **Templates**: *Cursed door*, *Session opener* and *Haunted room* to start from. Pick a door or a track where a node says *needs:*.

Since 0.65.0:

- **Areas**: the map's **Areas** tool (GM) draws named areas. The **Token enters or leaves an area** trigger fires when a token walks in or out ({zone} and {token} are filled in).
- **Ask for a roll**: a card that asks a player (or everyone) to roll something, e.g. Sanity 1d100 under their Sanity. They press **Roll** on the card (GoDice work too, or just roll with the same label) and the card ticks off who has rolled. You can send one by hand from the Dice tab (**🎲 Ask for a roll…**), or from a flow with the **Ask for a roll** node, which goes on with the result once they've rolled (or the *no roll* way out if they don't in time).
- **Characters**: check a value on a sheet (Sanity under 30, HP 0), check whether someone carries an item, change a value (−1d6 Sanity) or give and take items, and a **Character goes down** trigger (HP reaches 0, or the Hall of Heroes marks them fallen on lanternrpg.party).
- **More actions**: spawn NPCs from Library ▸ NPCs into an area, show, hide, move or remove a token, map effects (explosion, fire, a magic circle), fill or empty a progress clock, roll on a random table. **Wait for** pauses until something happens (a roll, an event, a token in an area).
- **Props and gadgets**: a prop can call `lantern.signal('name', {text, code})` and the **Signal** trigger picks it up; **Password** checks a code and **Answer the prop** sends words back (and can open a keypad, so the code is never in the prop's page). The prop maker has a Signal block and a keypad option for it. The device API takes `{action: 'signal'}` too.
- **Subflows, links and catch**, as in Node-RED: **＋ Subflow** makes a reusable group of nodes with its own settings, dropped onto any flow as one box; **Link out** / **Link in** jump between tabs; **Catch** starts when something on its tab goes wrong. The **Waiting** panel lists everything a flow is waiting on, with Cancel.

Limits keep a broken flow from running away: 500 steps per trigger, 20 actions a second, 50 waits at once. Players never see your flows.

## Rulesets

The GM chooses the game when they first open a campaign. The desktop launcher can set it in advance. Change it at any time in the **Scene** tab. It decides:

| | D&D 5e | Traveller | Call of Cthulhu 7e | Tales from the Loop | Cyberpunk RED | Savage Worlds |
|---|---|---|---|---|---|---|
| Rolls | d20 with advantage/disadvantage, crits | 2D vs difficulty, Effect, boon/bane | d100 with success levels, bonus/penalty dice, pushing | d6 pool, 6s succeed, pushing | d10 + STAT + skill, crits/fumbles | Trait + Wild Die, aces, raises |
| Initiative | d20 + DEX | 2D + DEX/INT DM | DEX order | Cards 1–10, lowest first | d10 + REF | Action deck |
| Built-in rules | Full SRD 5.1 | Quick reference | Quick reference | Quick reference | Quick reference | Quick reference |

| | Fate | Year Zero | 2d20 | Lasers & Feelings | Honey Heist | Risus |
|---|---|---|---|---|---|---|
| Rolls | 4dF + skill, the ladder, shifts vs opposition | d6 pool, 6s succeed, pushing | d20s under attribute + skill, focus, complications | d6s under/over your number | d6 at or under Bear or Criminal | Cliché dice, added up |
| Initiative | Notice (or Quick) order | Cards 1–10, lowest first | Agility order | d6 | d6 | d6 |
| Built-in rules | Quick reference | Quick reference | Quick reference | Quick reference | Quick reference | Quick reference |

**Forged in the Dark** (the *Blades in the Dark* rules) has a scoundrel sheet and a **crew** sheet. Pick position, effect and bonus dice on the sheet, then roll an action: the card says full success, partial, bad outcome or critical (zero dice rolls two and keeps the lowest). **Resist** buttons roll the attribute and say how much stress to take. The crew sheet tracks tier, rep, heat, wanted level, factions and the engagement roll.

Any sheet type can still be used in any campaign. New sheets just default to the campaign's ruleset.

### The in-game calendar

The date and time in the game's world sit at the bottom right of the map, with the moon's phase and a ★ when something is on today. Click them for the **Calendar**: a month you can page through, events on each day, and what's coming up. Call of Cthulhu games start on Thursday 15 January 1925 on the real calendar (real weekdays, leap years and moon phases); D&D games use the Lantern Reckoning, our own fantasy calendar of twelve 30-day months. Other games can turn it on from **Scene tab ▸ Calendar…**.

The GM moves time on (+10 min, +1 hour, +8 hours, +1 day, +1 week, or any amount, backwards too), and the chat tells the table the new date and any events passed on the way. Click a day to add an event (a colour, notes in Markdown, every year, or **secret** so only the GM sees it), or to make it today. ⚙ picks the calendar, sets the date and time, hides the date from the map, or drops the time of day; **Your own calendar** takes your own months, weekdays, moon and year label.

### Investigation board

For mysteries (Call of Cthulhu and the rest): **🕵 Board** next to Campaign opens a cork board. Pin photos, documents, maps, newspaper clippings, handwritten notes and suspect cards (name, who they are, motive, alibi, last seen, and a stamp for what you think: Suspect, Cleared, Missing, Dead, Culprit?). Drag things about, press 🧵 on one thing and click another to tie a string, pick its colour, and click a string to label or cut it. Lantern never says whether a theory is right.

Anyone can start a board and pin things to it. The GM can also keep a **GM only** board (grey, stamped) for the real solution, pin evidence **hidden** (it's on the board for the GM only, dashed blue) and press **👁 Reveal** when the investigators find it, which tells the chat. **🗂 Evidence…** pins one of your handouts, and **⧉** copies anything to another board. Players can move anything and change a suspect's stamp; only whoever pinned something (or the GM) can change its words or take it down.

### Progress clocks

Any game can use clocks: **Scene tab ▸ Add a progress clock**, or **+** on the clocks panel at the top right of the map. Click a clock to fill a segment, right-click to clear one, and hover for rename, size (4–12), secret and remove. Players see every clock that isn't secret, and the chat says when one fills up.

### Settings

A **setting** sits on top of a game system: pick one in the first-run chooser or under the ruleset in the **Scene** tab. It keeps the system's sheet and dice and adds:

- a few extra fields on the sheet (Deadlands: Grit, fate chips, arcane background; Vaesen: archetype, trauma, dark secret…),
- its own theme (unless you've picked another),
- a quick-reference page in **Library ▸ Rules**,
- its own random tables and NPCs in **Library ▸ Tables / NPCs**, alongside the system's,
- conditions for the combat tracker.

Vaesen uses a Year Zero sheet with Physique, Precision, Logic and Empathy, and conditions that take dice away. Tales from the Loop keeps its own sheet: picking it under Year Zero switches the campaign to it. **2d20** games show the **Momentum** and **Threat** pools at the top of the map: anyone can change Momentum, only the GM changes Threat.

### What's built in, and why some systems only get a quick reference

Lantern only bundles rules text whose licence allows it:

- **D&D 5e:** the System Reference Document 5.1 is released by Wizards of the Coast under Creative Commons (CC-BY-4.0). It's all here, with attribution, in `public/rules/dnd5e/`, and you can regenerate it with `scripts/build-srd.js`.
- **Traveller, Call of Cthulhu and Tales from the Loop:** their books aren't openly licensed. Their publishers have released open *engines*: the Cepheus Engine SRD (OGL), Chaosium's Basic Roleplaying under ORC, and Free League's Year Zero Engine SRD. These come as PDFs. Download them from the publishers and drop them into the **Library**, where they become searchable alongside your own rulebooks.
- **Fate:** Fate Core and Fate Accelerated are CC-BY, so their skill and approach names are used as they are. The quick reference is still Lantern's own summary.
- **Year Zero and 2d20:** mechanics and our own words. Vaesen, Deadlands, Achtung! Cthulhu and Dresden Files aren't openly licensed: their names only say which game a campaign is for, and their tables, NPCs and pages are Lantern's own, with no setting text.
- **Forged in the Dark:** the Blades in the Dark SRD is CC-BY 3.0 (One Seven Design), so its terms (actions, playbooks, entanglements) are used with credit; the quick reference is Lantern's own summary.
- **Lasers & Feelings, Honey Heist and Risus:** tiny games by John Harper, Grant Howitt and S. John Ross. Lantern implements the mechanics in its own words and credits them.
- **Cyberpunk RED and Savage Worlds:** there's no openly licensed rules text (Pinnacle's fan licence covers fan-made material, not the rules), so these also get mechanics and a quick reference, and your PDFs go in the Library.
- **The quick-reference pages:** Lantern's own short summaries of how each game's mechanics work at the table. Mechanics aren't copyrightable, so the dice, sheets and initiative are all implemented for every system.

---

## Combat tracker

Open the **Combat** tab.

**Adding combatants (GM):**
- *+ Selected token* adds the token you last clicked, and *+ All tokens* adds everything on the map.
- Type a name to add someone without a token.
- In the D&D rules, a monster's stat block has *Add to combat* (optionally rolling hit points, several at once) and *Add with tokens*, which also places tokens on the map.
- Tokens linked to a sheet bring their initiative modifier along.

**Initiative** follows the ruleset:
- **Rolled** games: players roll their own with the **Roll** button, which works with GoDice, or from the sheet's initiative button. *Start combat* rolls for any NPCs still waiting.
- **Call of Cthulhu:** uses DEX. **Fate** uses Notice (or Quick), and **2d20** uses Agility, both typed into the modifier.
- **Tales from the Loop, Year Zero and Savage Worlds:** cards are dealt every round. For Savage Worlds, a Joker is announced and the deck is reshuffled after that round.

**Running it:**
- *Next turn* moves on, and a new round is announced in chat. Players can end their own turn.
- Hit points: type a number and press **−** (damage) or **+** (heal). Temporary HP soaks damage first. An NPC's token health bar follows its tracker HP.
- Conditions: hover a row to add one, with an optional number of rounds. Timed conditions count down each round and are reported when they end.
- **●/◌** hides a combatant from players, and **PC/NPC** switches sides.

**What players see:** hidden combatants never appear, and NPC hit points show only as *Healthy / Hurt / Bloodied / Critical / Down*.

---

## Story notes

In the **Library** tab, choose **Notes**, then *+ New note*. Notes use simple formatting:

| You type | You get |
|---|---|
| `# Heading` | a heading |
| `**bold**`, `*italic*` | **bold**, *italic* |
| `> The door creaks open…` | a boxed read-aloud passage |
| `- item` / `1. item` | lists |
| `\| a \| b \|` + `\|---\|---\|` | a table |
| `[[The Old Mill]]` | a link to another note |
| `[[pdf:Core Rulebook#112]]` | a link to page 112 of a library PDF |
| `[[monster:Goblin]]`, `[[spell:Fireball]]`, `[[condition:Prone]]`, `[[item:Bag of Holding]]` | links into the D&D rules |
| `[[ref:Pushing]]` | a link to the campaign ruleset's quick reference |

**Folders, as deep as you like.** *+ Folder* makes one; each folder's bar has ＋ (a note in it), 📁 (a folder inside it), ✎ (rename) and ✕ (delete: what's inside moves up a level, nothing is deleted). Drag notes and folders onto a folder to move them, or onto the heading to put them back at the top. In a note's editor, *Folder* takes a path with `/` between folders (*Chapter 1/Arkham/Clues*). Empty folders stay until you delete them. Players have their own folders under **My notes**, and never see the GM's folder names. Handouts, random tables and NPCs take paths with `/` too, so their folders nest the same way; handouts have 📁 to move one, and can be dragged onto folders.

**GM notes** are private until you choose otherwise. *Share…* picks players. *Reveal to players* shares a note with everyone and posts it in chat.

**Players' notes** are private to them unless they share them with others.

The search box at the top of the Library tab searches **notes, rules and PDFs** at once.

---

## PDF library

Open the **Library** tab and choose **PDFs**.

**Adding PDFs (GM).** Press *Add PDFs…* or drop files onto the tab. Lantern reads the text of every page so it can be searched; a 400-page book takes a few seconds. The library belongs to your server, not to one campaign, so each book only needs uploading once.

**Sharing.** Press ⚙ next to a PDF and choose who can read it in *this* campaign:
- Only me (GM) — the default.
- Everyone.
- Particular players, by name.

Players can only see, search and open the PDFs shared with them. Sharing is set separately for each campaign. The ⚙ dialog is also where you rename, re-index or delete a PDF.

**Searching.** Type in the box at the top of the Library tab to search every PDF you can see. Results show the book, page and a snippet with your words highlighted. Click one to open the book at that page with the words highlighted.
- All words must be on the same page.
- Use quotes for an exact phrase: `"jump drive"`.
- Case and accents don't matter.

**Reading.** The viewer is a floating window:
- ‹ › or the arrow keys turn pages; you can also type a page number.
- −, Fit and + set the zoom.
- *Contents* lists the PDF's bookmarks.
- *Search this PDF* lists matching pages down the side. Press Enter to jump to the next one.

**Showing things to the table (GM).**
- *Show page* sends the current page to every player. It pops up on their screens and stays in the chat log.
- *Select area* lets you drag a box around part of a page — an illustration, a ship plan, a single paragraph — then *Show to players* or *Use as map*.

Shown pages are sent as pictures, so players see only what you picked, not the rest of the book.

**Scanned PDFs.** These are flagged *No searchable text*. They can still be read and shown, but not searched. Run them through an OCR tool (for example Adobe Acrobat's *Recognize Text*, or `ocrmypdf`), then upload them again.

The upload limit is 1 GB per file. Change it with the `LIBRARY_MAX_MB` setting.

---

### Scenario prep

Press **Prep** next to a scenario or campaign PDF in **Library → PDFs** (GM only). Lantern reads the book and offers:

- **Notes**: the book split into one note per part, chapter or section; you choose how fine. It uses the PDF's bookmarks if it has them, or its headings (bigger or bold text) if not. Tick the sections you want and click any of them to preview its note. Smaller sections fold into the note above them. Each note links back to its page, read-aloud text becomes a quote, and mentions of a handout ("Handout 3", "Carlyle Papers America #3") link to the handout's page. A **contents note** links everything: sections, handouts, maps and read-aloud passages. A big campaign book gets **a folder with a folder inside for each chapter** (*Masks of Nyarlathotep › America*, *› England*), and a section every chapter repeats is named after its chapter (*Cult in Residence (America)*). The cover, copyright page, contents and index aren't ticked to begin with. Notes stay GM-only until you share them.
- **Read-aloud**: italic passages and paragraphs that start "Read aloud…", each with *Post to chat*.
- **Handouts**: headings like "Handout 1" or "Player Handout"; captions beside a picture that end in a number, like "Carlyle Papers America #3" or "Clue #2"; and pictures on "Papers & Clues" pages. **Show to players** pops one up on everyone's screen. **Add all to Handouts** keeps every one in *Library → Handouts*, sorted by chapter, ready to show when the players find it.
- **Maps**: big pictures with a map caption ("Map of the Ruins", "Above: Map of Cairo") or on pages about a map or floor plan, and full-page pictures marked "maybe". **Make scene** turns one into a new scene, ready for its grid and walls.

Page decoration (the parchment behind every page, borders down the side) is recognised and left out. A 670-page campaign book takes about half a minute.

Nothing is sent anywhere: it all happens on the computer running Lantern. Results are saved, so opening Prep again is instant; use *Analyse again* after re-uploading. Publishers lay books out very differently, so check what it found. Well-made PDFs with bookmarks and italic boxed text work best. Scanned PDFs with no text can't be read.

### The campaign page

Every campaign has its own page, like a Roll20 game's page. Press **Campaign** next to the campaign's name, top right.

- **The picture and title** across the top: where you left off, until you choose a picture of your own.
- **Next game will be…**, with a calendar date, *in 3 days*, and **Add to my calendar** (a calendar file for Apple Calendar, Outlook or Google).
- **A description**: what the campaign's about, house rules, where you meet. Markdown works.
- **Players**: everyone who's played, with how many sessions each has been to and when they last played. A day counts as a session for everyone there once at least two of you are in the game together, so the GM prepping on their own doesn't count.
- **Session write-ups**: anyone can **Write up a session** after a game, and everyone can reply. The writer or the GM can edit or delete one.

The GM's **Edit page** sets the title, picture, next game, description and a *Looking for players* badge.

In the desktop app, clicking a campaign in **Your campaigns** opens its page first: the picture, next game, description, players and the latest write-up, with **▶ Start game**. On a Lantern Plus server, **Campaign page** on each game in Your games shows the whole page without going in.

**Previously…** is the page's second tab: a recap of the last session. The GM presses **Draft a recap** and Lantern writes a first draft from what happened that day: who came, the scenes they were moved through, the handouts they were shown, the critical hits and fumbles, and a few things people said (whispers and secret rolls are left out). Turn it into the story, then **Publish**: everyone can read it, and the Campaign tab shows its first lines. **▶ Play the intro** shows it to everyone at the table like the start of a TV episode: the campaign's picture, *Previously on…*, and the recap rolling up the screen (anyone can skip it).

**Deleting a campaign:** the GM's **Edit page** has *Delete this campaign…*, the desktop app's campaign page has **🗑 Delete…**, and on a Lantern Plus server the GM (or an admin) has 🗑 on the game in Your games. You type the campaign's short name to confirm. Everyone at its table is sent away, and its files are moved into a **deleted** folder in Lantern's data folder, so a mistake can be undone by moving them back into **rooms**.

### Table display (a TV on the table)

Lay a TV flat on the table, put your minis on it, and Lantern shows the map at true size: **one square is one inch**, so 25 mm minis stand in the squares. It shows what the players see (fog, line of sight and hidden tokens all apply) and nothing else: no buttons, menus or chat. It works on a second monitor or a projector too.

1. **Scene tab ▸ Table display ▸ 📺 Open table display.** In the desktop app it opens full screen on your other screen (the TV); in a browser, drag the window to the TV and press F11. For a TV with its own computer or browser, **Copy its link** and open it there.
2. **Calibrate it once:** the first time, the TV asks you to hold a bank card against the screen and slide until the outline matches it (or type the screen's size in inches). Press **C** on the TV to do it again.
3. **Choose what it shows:** your map gets a dashed frame the size of the TV. **✥ Move the frame** and drag it, or **⌖ Show what I'm looking at**. **⟳ Turn 90°** turns the picture to face the players; the bar on the frame marks the TV's bottom edge.

Handouts you show come up big on the TV, and the 3D dice, the screen glow from cues and the *Previously on…* intro all show there. The link carries its own key: **New link** makes a new one and sends any old display away. The TV doesn't count as a player.

### Devices and the device API

Gadgets on your network can follow a game and, with the control key, run it: a Cardputer as a GM remote, ESP32 e-ink name tents, a dice tower with a button, Bitfocus Companion (so a Stream Deck gets buttons), Home Assistant or Node-RED. Open **Scene tab ▸ 🔌 Devices and the device API…** (GM). They only ever get what every player can see: no secret rolls, hidden tokens or whispers.

- **Two keys per game.** *Listen* gets events and the state of play; *Control* can also run commands. **New keys** cuts off every gadget using the old ones.
- **Live events:** `GET /api/device/<game>/events?key=…` is a stream (Server-Sent Events): each event is a line `data: {json}`. Types: `roll` (who, label, total, crit, fumble, natural), `combat` (active, round, whose turn, order), `party` (each player's token and its health), `players` (who's at the table), `scene`, `handout`, `cue`, `mood`, `flash`, `clocks`, and `hello` when you connect.
- **What's going on now:** `GET /api/device/<game>/state?key=…` answers with all of that in one go, for gadgets that would rather check every few seconds.
- **Commands:** `POST /api/device/<game>?key=<control key>` with JSON: `{"action":"cue","name":"Combat!"}`, `{"action":"next"}` / `"prev"` (combat turns), `{"action":"roll","expr":"1d20","label":"Dice tower","from":"Tower"}`, `{"action":"say","text":"The radio crackles","from":"Radio"}`, `{"action":"handout","name":"The diary"}`, `{"action":"mood","color":"#d81e1e","bri":80,"fx":"pulse"}`, `{"action":"flash"}`, `{"action":"clear"}`, `{"action":"ping"}`. The key can also go in an `x-lantern-key` header. 30 commands per 10 seconds at most.
- **Webhooks:** add up to five addresses and Lantern POSTs every event to them as JSON. **Send a test event** checks they work.

Try it from a terminal:

```
curl -N "http://192.168.1.20:3000/api/device/my-game/events?key=LISTENKEY"
curl -X POST "http://192.168.1.20:3000/api/device/my-game?key=CONTROLKEY" -H "content-type: application/json" -d '{"action":"cue","name":"Combat!"}'
```

**Home Assistant:** make an automation with a *Webhook* trigger, paste its address into Lantern's webhooks, and test the event in a condition, e.g. turn the smoke machine's plug on for 10 seconds when combat starts:

```yaml
trigger: { platform: webhook, webhook_id: lantern, local_only: true }
condition: "{{ trigger.json.type == 'combat' and trigger.json.combat.active and trigger.json.combat.round == 1 }}"
action:
  - service: switch.turn_on
    target: { entity_id: switch.smoke_machine }
  - delay: 10
  - service: switch.turn_off
    target: { entity_id: switch.smoke_machine }
```

**Stream Deck (Bitfocus Companion):** add the *Generic HTTP* connection, and give each button a POST to the commands address with a body like `{"action":"next"}`.

**An ESP32 or Cardputer:** read `/state` every couple of seconds with `HTTPClient` and ArduinoJson, or keep `/events` open and handle each `data:` line; send commands with an HTTP POST. Use the computer's address on your network (the window shows it), not `localhost`.

### Lantern Connect (Home Assistant, MQTT and web addresses)

**Scene tab ▸ 🔗 Connect…** links your game to things outside it, with no code:

- **Connections:** your Home Assistant (its address and a long-lived access token from your HA profile page), any web address that takes JSON (Node-RED, a Discord webhook), or an **MQTT broker** (`mqtts://`, `mqtt://`, `wss://` or `ws://`, a user name and password, and up to five topics to listen to; a 🟢 shows it's connected). Keys and passwords are kept on the server, locked, and never shown again.
- **Sending:** a request goes out when something happens at the table (a public roll, maybe only a critical; a scene change; combat starting), from a cue, or with **Send test**. The JSON body has blanks like `{{roll.total}}` and `{{scene.name}}`. Ready-made ones: every roll as a `lantern_roll` event in Home Assistant, HA scenes following the map, crits flashing a light, combat turning a light red, rolls posted to Discord. For Home Assistant, **Pick a service…** and **Pick a light or scene…** list your house's own.
- **Listening:** incoming webhooks are secret addresses that Home Assistant (a RESTful Command), a doorbell button or Node-RED can call with JSON to post to chat, run a cue, show a handout or move the players to a scene.
- **MQTT:** a request on an MQTT connection publishes to a topic (blanks work there too, e.g. `lantern/{{game}}/roll`), as JSON or plain text like `ON`, retained if you like. Messages on the topics a connection listens to arrive as events: requests can pass them on, and the logic editor's **Webhook or MQTT** trigger can act on them.
- **Lantern's own MQTT** (Listening tab): tick it and your Home Assistant or Node-RED signs in to Lantern instead (websockets at `/mqtt` on the game's address, user = the game's short name, its own password), so nothing at home has to be reachable. Lantern publishes each event to `lantern/<game>/<type>` (scene and combat retained), and anything published to `lantern/<game>/in/…` comes into the game. A game only ever sees its own topics. Home Assistant can use one MQTT broker, so this suits an HA that doesn't have one yet.
- **Logic editor:** **Send a request** sends any of your requests from a flow (and can keep a part of the answer in a variable); **Webhook or MQTT** starts a flow when one of your webhooks is called or an MQTT message arrives.
- **Files and templates:** **⤓ Save everything as a file** (or ⤓ on one request) makes a `.lantern-connect` file to keep or share, and **Open a Connect file…** adds one after showing what it holds and where it talks to. Files never carry keys, passwords or webhook addresses. A `.lantern` module can carry a Connect setup too. On Lantern Plus, Connect templates can be published to the marketplace.
- **Log:** the last 200 sends and arrivals, with the answers.

Only what every player can see is sent. Home Assistant's lock and alarm services are hidden unless you allow them. Lantern makes the requests from the computer hosting the game, so that computer has to reach your Home Assistant; on a shared server (Lantern Plus), addresses on the server's own network are refused for everyone but its admins (for MQTT brokers too), so your HA needs an address on the internet (Home Assistant Link, or a tunnel of your own), or it signs in to Lantern's own MQTT.

### Handouts

**Library → Handouts** (GM only) keeps the pictures you'll show your players: letters, photographs, newspaper cuttings, telegrams.

- **Add handouts…** takes pictures, or **a .zip of them** (a handout pack, say). File names are tidied up: the product name they all start with is dropped, and a place in brackets becomes the group, so *"…Companion - Bloody Botany (Shanghai) - Handout #2.jpg"* is filed as *Bloody Botany - Handout #2* under **Shanghai**. Folders inside the zip become groups too.
- Scenario prep's **Add all to Handouts** puts a book's own handouts here, grouped by chapter.
- **Show** pops a handout up on everyone's screen and keeps it in the chat. A ✓ marks the ones you've already shown. ✎ renames, ✕ (twice) deletes. With a lot of them, type in **Find a handout…**.

Players never see this list, only the handouts you show.

### Random tables

**Library → Tables** (GM only) has ready-made random tables for each game, plus any you make yourself: encounters, loot, names, rumours, newspaper headlines, starport patrons, gig complications, an NPC's personality or what they want, a yes/no oracle, and more.

- **🎲 Roll** puts the result in the chat. Only you see it, unless **Show rolls to players** is ticked.
- Click a table's name to see every result. **Try** rolls it there without posting anything.
- **+ New table**, or **Copy and edit** on a built-in one, makes your own. Write one result per line. Start a line with a number or range (`1-3`) to make it more likely, and set **Dice** (`2d6`, `d100`) if you want, or leave it blank to roll one of each line.
- `{2d6}` in a result rolls dice (*"{1d4+1} bandits"*), and `{@Table name}` rolls on another table, yours or a built-in one, so *"The {@Tavern word} and {@Tavern thing}"* makes tavern names.
- The menu at the top lists another game's tables. Your own tables are saved with the campaign.

### NPCs

**Library → NPCs** (GM only) has townsfolk and general baddies for every game: police, doctors and cultists (plus a few horrors) for Call of Cthulhu, pirates and corporate security for Traveller, gangers and cyberpsychos for Cyberpunk RED, guards and kids and rogue robots for Tales from the Loop, thugs and monsters for Savage Worlds and generic sheets. For D&D they're the SRD's stat blocks (bandits, cultists, goblins, ogres…), and searching finds any SRD creature.

- **+ Add** makes a ready-to-use character sheet in **Sheets**, owned by you and hidden from players. Drag it onto the map for a token. In an NPC's window you can add several at once (*Cultist 1, 2, 3*), and for D&D roll each one's hit points.
- **+ New NPC** keeps your own: a name, group, description and picture, with stats from a blank sheet or copied **from a sheet** you've already filled in. **Copy to your NPCs** starts from a built-in one.
- Your NPCs are saved with the campaign.

All the built-in tables and NPCs are Lantern's own words; the D&D ones use the SRD 5.1 (CC-BY-4.0).

## Using it

### GM

- **Scenes** (the bar along the top of the map)
  - Make as many scenes as you like: **drop map images anywhere on the table** and each becomes a new scene named after its file. A **.zip of maps** works too: every picture in it becomes a scene. Or use *＋ Add maps*, or *Blank scene*.
  - Click a scene to look at it on your own; the players stay where they are. A banner says so, with **Move players here**. Double-clicking a scene also moves everyone there.
  - The green dot marks the players' scene. Hover a scene to rename (✎), duplicate (⧉) or delete (✕) it, and drag scenes to reorder them. *Scenes* on the left folds the bar away.
  - Each scene has its own map, grid, tokens, drawings, walls and fog.
- **Scene tab** (for the scene you're looking at)
  - Upload or replace its map, then use *Grid px* and the offsets until the grid lines up with the map's own grid.
  - Set what a square is worth: 1.5 m for Traveller, 2 m for Cyberpunk RED, 1″ = 2 yd for Savage Worlds.
  - Add tokens with a name, colour, image, size and owner.
- **Fog of war**: choose it per scene, in the toolbar's *Fog* menu or the Scene tab. You can switch it at any moment.
  - *Off*: players see the whole map.
  - *By hand*: the map starts covered. Drag with **Reveal** (R) or **Cover** (H); *Undo fog* steps back. You see fog at half strength; players see it solid.
  - *Line of sight*: players see only what their tokens can see (see below).
- **Tokens**
  - **Drag a character sheet from the Sheets tab onto the map** to place its token, or press its 📍. The token takes the sheet's name and portrait, is linked to the sheet (health bar included), and belongs to the sheet's player. Your own sheets become NPC tokens only you control.
  - Right-click or double-click a token to edit it: link a sheet, set who can move it, hide or lock it, change layer order.
  - Delete removes the selected token.
- **Tokens**
  - Right-click or double-click a token to edit it: link a sheet, set who can move it, hide or lock it, change layer order.
  - Delete removes the selected token.
- **Sheets**: you can see and edit every sheet, and choose its owner.
- `/gr 1d20` rolls to the GM only. The *Rolls to GM only* checkbox does the same for every roll you make.

### Line of sight, walls and doors

1. Set the scene's *Fog* to **Line of sight**.
2. Pick the **Walls** tool (W) and trace the map's walls. Click from point to point, or drag; each wall carries on from the end of the last one. Double-click, right-click or Esc stops. Ends snap to other walls and to grid corners and half-squares; hold Shift for no snapping.
3. Switch to **Door** for doorways. A door is a wall that opens. Clicking a door's marker with the Door tool goes round: **locked** (🔒) → **secret** (a purple **?** only you see) → ordinary again. **Delete** removes a wall or door you click. *Undo* removes the last one.
4. Give each player a token they own (token menu → owner).

What players see:
- Everything their party's tokens can see, out to the walls. Areas they've seen before stay dimly visible; the rest is dark. Enemy tokens out of sight aren't shown.
- Anyone can open or close a door by clicking its marker, unless the GM has locked it (🔒).
- Players' tokens can't be dragged through walls or closed doors.
- A **secret door** is plain wall to the players: no marker, no name, nothing on their screen. When you open it (they've searched the bookcase, made the Spot Hidden roll), it becomes an ordinary door for good, and they can open and shut it themselves.
- **Sight range** (Scene tab) limits how far they see, in squares, for dark places and torchlight. 0 means as far as the walls allow.
- Untick **Party shares vision** if each player should only see through their own tokens.
- **Forget explored areas** wipes what the party remembers of the scene.

You see the whole map with the walls faintly drawn on top. **Player view** in the toolbar shows you what the players see.

### Generating a battlemap

In the scene bar, press **Generate…** (under *Add maps*). Pick a style, a place and a size, press **↻ Another one** until you like it, then **Make the scene**. There are two styles. Call of Cthulhu campaigns open on **1920s**, everything else on **Cyberpunk**, and you can switch at the top of the window:

<table><tr>
<td width="40%"><img src="docs/screenshots/generator-1920s.jpg" alt="The battlemap generator window with the 1920s style picked"></td>
<td width="60%"><img src="docs/screenshots/map-cyberpunk-security.jpg" alt="A generated cyberpunk office with cameras, locked doors and an alarm"></td>
</tr><tr><td><sub>The generator, 1920s style.</sub></td><td><sub>A cyberpunk office: cameras (with their view cones), locked doors and an alarm, all ready to hack.</sub></td></tr></table>

| Style | Inside | Outside |
|---|---|---|
| **1920s** | Manor house, Speakeasy, Asylum, Library & museum, Church | Town street, Graveyard, The woods, Docks |
| **Cyberpunk** | Office, Bar, Café, Server room, Jail | Street, Badlands, Hot zone |

**The 1920s maps** are drawn in period style: parquet and flagstones, Persian rugs, bookcases, chesterfields, gas lamps, tram lines, vintage motor cars, headstones and tombs, a stone circle in the woods, rowing boats tied up at the piers. They come with **secret doors**:

- A manor, a library or a church always has a **hidden room** (a ritual chamber, with candles and a chalk circle) behind a secret door: a bookcase in the library, panelling in the study, the larder shelves, a flagstone in the chancel.
- A speakeasy hides behind its front shop: players walk into a **barber's**, and the club is through a hidden door.
- The asylum has patients' rooms (locked) along a ward; the graveyard has locked family tombs; the docks have warehouses you can walk into, full of crates.

On the preview, purple dashes show you where the secret doors are. On the table, players see plain wall there until you open one.

Each map is drawn fresh: rooms, furniture, cover, neon. It comes with real **walls and doors** already placed, so line-of-sight fog works straight away (it's switched on for interiors; untick it if you'd rather not). Outdoors, rocks, buildings and rubble block sight too. Sizes are small (20×15 squares), medium (28×20) and large (36×26).

Cyberpunk maps also come with **security**, which only you see on the table: cameras (with their field of view), door locks (outside doors and the sensitive rooms start locked), an alarm panel, and turrets in server rooms and jails. Leave **Wire it up for netrunning** ticked and the Thaw **Security** console becomes this building, with each system linked to the map:

- **Unlock** a door in the console and it unlocks on the map, so players can open it. **Lock** it again and it slams shut.
- **Loop** a camera and the crew **see through it**: its view cone lifts the fog for everyone, walls still in the way.
- **Slave** a turret and its token becomes the players' to move, marked *(yours)*. **Safe** stands it down.
- **Trigger** the alarm and everyone on that scene gets a red flash and a siren.

The console's devices have NETDECK control nodes called **DOORS**, **CAMERAS**, **DEFENCES** and **ALARM**. Put Control nodes with those names in a NETDECK run, and seizing one flips every system of that kind, on the console and on the map. Or let the netrunner work the console directly after a successful roll.

### Traveller subsectors

In a Traveller campaign the scene bar also has **Subsector…**. It makes the star map Traveller games are played on: an 8 × 10 hex grid of star systems, each world with its **UWP** (starport, size, atmosphere, water, population, government, law and tech level), bases, gas giants, trade codes, amber and red travel zones, and trade routes between the good starports. Pick how crowded space is (**Rift**, **Sparse**, **Standard** or **Dense**), press **↻ Another one** until you like it, click any hex to read its world in plain words, name it and **Make the scene**.

You also get GM notes in **Notes ▸ Subsectors**: an overview table of every world, and a note per world with its UWP spelled out, now and then something odd about it, and the worlds within two jumps (all linked). Pirate havens only show on your preview and notes unless you tick the box. On the scene one grid square is about a parsec, so the ruler reads in parsecs. The worlds and their names are rolled fresh by Lantern; the rules page **Worlds and the UWP** explains the codes for players.

#### Starship deck plans

Traveller games also get **Deck plan…** in the scene bar, and a **🛠 Deck plan** button on every Starship sheet. It draws the inside of a ship, deck by deck: bridge and sensor nose, staterooms with their bunks and freshers, lounge and galley, low berths with a pod for each, airlocks, turrets, cargo holds, vehicle bays, fuel tanks and the engine room with its jump drive, power plant and thrusters. Pick one of the usual kinds of ship (free trader, far trader, scout, yacht, patrol corvette, mercenary cruiser) or start from a sheet, and change the tons, jump, thrust, staterooms, low berths, cargo, fuel and turrets to suit; the plan follows the numbers, about two squares of deck to a ton. **Hull** picks the shape (wedge, lifting body, needle, blunt) and **↻ Another layout** shuffles the rooms.

**Make the scenes** makes one scene per deck, with the walls and sliding doors in place and line-of-sight fog if you want it. One square is 1.5 m, the bow points up, and the stairs are in the same place on every deck so tokens can change deck without getting lost. Outer airlock, cargo and bay doors start locked, so nobody wanders out into vacuum until you open them. A GM note in **Notes ▸ Ships** lists every space aboard, its tonnage and its deck. Anyone can **Save the pictures** as PNGs, and a plan made from a sheet is remembered on it. The layouts and art are Lantern's own.

<table><tr>
<td width="30%"><img src="docs/screenshots/traveller-deckplan-window.jpg" alt="The deck plan window showing a free trader's two decks"></td>
<td width="70%"><img src="docs/screenshots/traveller-deckplans.jpg" alt="The four decks of a mercenary cruiser"></td>
</tr><tr><td><sub>The deck plan window.</sub></td><td><sub>A mercenary cruiser's four decks: crew, then lounge, turrets and the cutter bay, then the holds, then the drives.</sub></td></tr></table>

#### Space stations and pirate bases

**Station…** in the scene bar (Traveller games) draws a station or a pirate base the same way, level by level. Pick the kind and size:

- **Highport**: a docking level (customs, freight office, warehouse, passenger lounge, airlocks with ships tied up, a small-craft bay), a concourse (bar, hotel, shops, clinic, broker's strongroom) and operations (station control, fusion plant, life support and hydroponics, security and cells).
- **Orbital station**, **naval base** (fighter bays, magazine, barracks, the admiral's quarters, brig) and **scout base** (survey hangar, laboratory, data archive, mail relay).
- **Pirate base**: caverns dug into an asteroid and joined by rough tunnels with pressure hatches: a hangar whose doors look like bare rock, a locked loot vault, a grog shop, bunkhouses, cells, a fighting pit, and the captain's bolt hole behind a **secret door** with an escape pod.

Stations are an octagon round a central core with a ring corridor; the lift is in the same place on every level. Each level becomes its own scene with walls, sliding doors and fog; airlock, bay, cargo and hangar doors start locked. The GM note (**Notes ▸ Stations** or **Pirate bases**) lists every room by level, and for a pirate base its crew, captain, ships, what's in the vault, how it's hidden and the ways in. In the **Subsector…** window, a world's panel has a button for its station (a highport at an A or B starport, its naval or scout base if it has one) and, on a pirate haven, its pirate base: the same world always gets the same plan.

<table><tr>
<td width="50%"><img src="docs/screenshots/traveller-highport.jpg" alt="The docking level of a highport"></td>
<td width="50%"><img src="docs/screenshots/traveller-pirate-base.jpg" alt="A pirate base dug into an asteroid"></td>
</tr><tr><td><sub>A highport's docking level: four arms, three ships tied up, a small-craft bay.</sub></td><td><sub>A pirate base: the hidden hangar at the top, the bolt hole at the bottom right.</sub></td></tr></table>

**A real subsector instead:** type a sector (the list fills in as you type, e.g. *Spinward Marches*), pick its subsector letter (A–P) and press **Load from Traveller Map**. Your browser asks [Traveller Map](https://travellermap.com), the fan-run atlas of the official Traveller setting, for that subsector's worlds there and then; nothing from it comes with Lantern. They're drawn in Lantern's own style, with the same world viewer and notes (plus each world's allegiance and the map's remarks), and the trade routes are Lantern's own guess. Traveller Map is a free, non-commercial fan site: please don't hammer it.

### Traveller NPCs and encounters

In a Traveller campaign, **Library ▸ NPCs** has an **NPC generator…** button (and **Library ▸ Tables** has **Encounters…**), GM only.

- **NPCs**: pick a career (pirate, soldier, marine, naval crew, pilot, trader, scout, engineer, enforcer, agent, criminal, noble, scientist, medic, drifter, entertainer or official, or *Any career*), how seasoned they are (**Green**, **Regular**, **Veteran** or **Elite**) and how many, then **Make**. Each career puts the best rolls in the characteristics it needs and spends its skill points on its own skills, so a pirate has Gun Combat, Vacc Suit and Gunner, a trader Broker, Persuade and Admin. Each one comes with a rank, weapons, armour, kit, credits, a motive and a quirk. **+ Add** makes a sheet (yours, hidden from players), **Save** keeps them in *Your NPCs ▸ Generated*, ↻ makes another.
- **Encounters**: pick where the crew are (starport, downport bar, city streets, wilderness, in space, aboard ship) and a DM for how busy or lawless it is (a class A starport, a red zone…), then **Roll 2D**. Low rolls are the rough end, high rolls the orderly end. You get what happens, how the people react and who they are; **Make these NPCs** makes them all at once (a pirate crew and its captain, say), and **Post to chat** puts it in chat (only for you unless *Show rolls to players* is ticked in Tables). The same tables are in **Library ▸ Tables ▸ Encounters**, to roll straight into chat.

- **Life path, step by step** (for players too): **Sheets ▸ Quick character**, pick Traveller, then **Build step by step instead…**. It walks you through it one roll at a time: characteristics, homeworld and background skills, then term after term in a career (qualify, or the draft if you fail; a skill roll; survival, with a mishap if you fail; an event; advancement), ageing after the fourth term, then mustering out for cash and benefits. With *Roll in chat* ticked every roll goes to chat, and GoDice work. It remembers where you got to, so you can close it and carry on later. At the end, give a name and **Create sheet**; the life story goes in the sheet's notes.

### Drawing

The **Draw** tool (D), for everyone:
- Pen, line, arrow, rectangle, circle/ellipse and text, in any colour and size. Rectangles and circles can be filled.
- The eraser (⌫) removes drawings you click or drag over. Players can erase their own; the GM can erase anything.
- *Clear mine* removes your own drawings; the GM also has *Clear all*.

GM only:
- Tick **GM only** for private notes on the map that the players never see. They're marked with a small *GM* tag.
- Untick **Players can draw** to stop the players drawing on that scene.

### Players

- Place your own character: drag your sheet from the Sheets tab onto the map (or press 📍). One token per character per scene.
- Move the tokens you own.
- Double-click your token to open its sheet.
- Make your own sheets in the **Sheets** tab. Tick *Visible to everyone* to share one.

### On a phone

On a phone, Lantern opens as **your character sheet**, filling the screen, with a bar along the bottom: **Sheet**, **Dice**, **Chat**, **Map** and **More** (everything else). Roll straight from the sheet: your result pops up over it for a few seconds (tap to close), so you don't need to go to the chat. If you have more than one character, pick between them at the top. No character yet? **+ New sheet** or **🎲 Quick character**. **More ▸ 🖥 Full table on this device** switches back to the normal layout (and **📱 Phone view** turns it on, on a tablet or computer). Adding `?phone=1` to the address does the same.

### Effects on the map (FX)

The toolbar's **FX** tool (or F):

- **Fire, Water, Smoke, Magic circle** (GM): click the map to leave one there. They animate for everyone and stay with the scene. Pick the size (in squares) and, for the magic circle, a colour. On the GM layer they're only shown to you. **Remove** takes one away (click it); **Clear all** empties the scene.
- **Explosion, Spell, Splash**: a one-off burst where you click, seen by everyone on that scene. Players can cast them too (unless the scene has drawing for players turned off). Spells take any colour.

Effects sit under the fog, so players only see the ones their characters could see. They're drawn by Lantern itself: no pictures to download or license.

### Map layers (GM)

The toolbar's **Layer** buttons work like Roll20's. You can only pick up things on the layer you're on:

- **Map**: scenery under everything, such as furniture, trees and map pieces. Players see it but can't move it. Drop pictures onto the map while on this layer and they keep their shape, sized from the picture. Their corners snap to the grid.
- **Tokens**: characters and monsters, as before. Dropping pictures here still makes new scenes.
- **GM**: only you see it. Hide the ambush, traps and notes here (drawings made on this layer are GM-only too), then move a token to the token layer when it's time (the token's window has *Layer*). It shows faintly while you're on another layer.
- **Walls**: the Walls tool, for line of sight.

### Map controls

| | |
|---|---|
| Drag empty space, middle-drag, or Space + drag | Pan |
| Scroll wheel | Zoom |
| Shift while dropping a token | Don't snap to the grid |
| V / M / P / D | Move, Measure, Ping, Draw |
| W, R, H (GM) | Walls, Reveal, Cover |
| 1 / 2 / 3 / 4 (GM) | Map, Tokens, GM and Walls layers |
| Click a door marker | Open or close it |
| Alt + click | Ping |

### Chat

| | |
|---|---|
| `/r 2d6+1 Pilot` | Roll, with an optional label |
| `/gr 1d20` | Roll to the GM only |
| `/w Name message` | Whisper (the GM also sees whispers) |

Chat has table sounds: dice clattering when anyone rolls, and a pen scratching on paper for messages. They're made in the browser, so there are no sound files. The speaker button under the chat log mutes them, and the slider sets the volume. Both are saved per player. Your own GoDice rolls stay quiet on your machine, because the real dice already made the noise; everyone else still hears them.

**Playing in person?** Five laptops round one table all playing the same dice rattle a beat apart sounds a mess. In the **Scene** tab, set **Sound** to **Only the GM's device (in person)**. Then only the GM's laptop (or a speaker plugged into it) plays dice, chat sounds, the alarm and your music. The setting is saved with the campaign. A player joining from somewhere else clicks 🔈 under their chat to hear it anyway.

### 3D dice

Every digital roll throws real-looking 3D dice: d4, d6, d8, d10, d12, d20 and percentile dice. The server rolls the numbers as before, then throws the dice with a physics engine and sends everyone the same recording, so the whole table watches the same tumble land on the same result. The chat card appears when the dice stop, and the total pops up over them. Dice that don't count (the lower of an advantage roll, unused bonus dice) go see-through. Each die is painted in the roller's own dice style (below), or their player colour if they haven't picked one.

![3D dice thrown on the table: they bounce off the walls and one has knocked a token over](docs/screenshots/dice-on-table.jpg)

The GM picks how dice behave on each scene in **Scene → 3D dice**:

| | |
|---|---|
| Over the screen | Dice tumble across the map area of everyone's screen (the default) |
| On the table | Dice land on the map where the roller is looking. They bounce off walls and closed doors, and they shove tokens and sometimes knock them over. A knocked-over token lies on its side until someone moves it. Locked tokens don't budge. |
| Off | No 3D dice on this scene |

- Secret rolls (to the GM only) never move anything, and only the people who can see the roll see its dice.
- After a messy throw, **Scene → Put back tokens the dice moved** undoes the last one. The GM also gets a reminder when it happens.
- Anyone can switch 3D dice off on their own screen with the **3D dice** tick under the chat log, for example on a slow tablet.
- GoDice rolls don't throw 3D dice, because you've just rolled real ones. Odd dice like d3 or d30 aren't shown.

### Your own dice

**Dice → Your dice** lets everyone choose how their dice look, and the whole table sees your rolls in them:

- **Colours:** the dice, a second colour for the pattern, and the numbers.
- **Pattern:** plain, marble, speckled or two-tone.
- **Finish:** gloss, matte, metal, glass (see-through) or pearl, and fifteen materials: Iron, Oak, Copper (with green patina), Bone, Garnet (a see-through gem), Jade, Silver (engraved), Obsidian (glowing red veins and numbers), Arcane (a purple nebula), Dragonbone (scales), Celestial (a starry blue gem), Eldritch, Royal (red enamel with gold rims), Void (glowing numbers in the dark) and The First Dice (glowing gold). Each starts in its own colours, and you can recolour it: the second colour is the veins, grain, patina, nebula, rims or scrollwork. There are also seven creator materials (Wood, Stone, Gold leaf, Ivory, Galaxy, Molten and Runes), three game master materials (Lantern, amber glass with a flame inside; Ink and quill; Keeper’s seal, tooled leather and gilt) and four seasonal ones (Frost, Blossom, Sunburst and Harvest, a pumpkin with glowing numbers). In the desktop app they're all yours. On a Lantern Plus server you earn them: the fifteen by playing, the creator seven by publishing modules, updating them and getting reviews, the game master three by running sessions, and each seasonal one by playing during its season.
- **Picture on the top face:** any picture you choose goes where the highest number would be: the 20 on a d20, the 6 on a d6, the 00 on a percentile die. Square pictures with a simple shape read best.
- **See-through:** from solid to clear as glass, for any dice. The numbers and rims stay solid, and you can see the far faces' numbers through the die. Glass and the gems start see-through.
- A row of ready-made sets to start from, and a preview that turns as you change things.
- **🔍 Inspect in 3D** shows one die big: drag to turn it, scroll or pinch to zoom, double-click to reset, and pick the light (studio, candlelight, on the table, a torch in the dark). It follows your changes as you make them, here and in the dice designer.

The dice have rounded edges and engraved numbers, and soft shadows on the table.

Your dice are saved with the campaign under your name, so they follow you onto another device in the same game. A new campaign in the same browser starts with your last dice.

**🎨 Dice designer…** (under Your dice) opens a bigger window with your whole set turning: d4, d6, d8, d10, d100, d12 and d20.

- **A look for each die:** pick a die and tick *Give the d20 a look of its own*, so you can have a garnet d20, an oak d6 and obsidian for the rest. Dice with their own look are marked with a dot.
- **Mix materials:** any material can be **painted over** another, in a colour you choose (Galaxy stars on Obsidian, Runes on Jade). You can also give the faces a **rim** from a third material (Royal's gold, Silver, Copper), and choose plain or old-style numbers. Only materials you've unlocked can be mixed in.
- **A picture on the highest face** of any die, or of the whole set.
- **Your sets:** name a set and save it, then **Use** it in any game. In the desktop app the sets are kept on that computer. On a Lantern Plus server they're kept with your login, so they follow you to any device.

### Game themes and matching dice

The GM can give a game a **theme** in the Scene tab: Fantasy, 1920s, Sci-fi, Eldritch altar, Cyberpunk, Second World War and 1980s countryside are drawn artwork, gently animated; Dark academia, Wild West, Nautical, Mythological, Dieselpunk, Gothic horror, Post-apocalyptic and Japanese folklore are paintings (a different one each side, drifting very slowly). They show round the map and behind the campaign page, for everyone at the table. Anyone who has asked their device for less motion gets it standing still.

Every theme has **dice to match**. When the game has a theme, the Dice tab offers *Dice to match the game*, and the dice designer has a row of theme icons to dress the whole set, or one die, in any theme's dice. They use the everyday finishes, so nothing needs unlocking.

### Character cards

**Sheets → 🃏 Character card** makes a trading card of one of your characters (the GM can make one for anyone):

- Their picture (the sheet's portrait, or another one), their name on a ribbon, what they are, and the numbers that matter in their game: the eight characteristics plus HP, Sanity and Luck for Call of Cthulhu, the six abilities and AC for D&D, and so on.
- Any **theme**'s artwork and colours, in three layouts: classic, full picture or framed portrait. You can also change the frame and lettering colours, and add a line about them.
- **Show in chat** puts it in front of everyone. **Keep with the character** saves it on the sheet. **Download** saves the picture.

### The token designer

**Sheets → 🎨 Token designer** (or *Add token* in the Scene tab) makes a round token from any picture:

- **Picture:** choose one, then drag it to move it and scroll (or use the slider) to zoom.
- **Rim:** any finish or dice material, in its own colours or yours, at whatever thickness you like. Metal rims shine, and Obsidian's veins glow. On a Lantern Plus server only the materials you've unlocked are there.
- **Trim:** a double line, studs or notches. You can also add a **glow** inside the rim (for a ghost, a boss, something magic), and a **name plate** across the bottom.
- Small previews show how the token reads on a map at different sizes. **Download** saves the picture to your computer.
- **Look:** one click for a whole genre look: 🌆 **Cyberpunk** (a neon circuit ring and a glowing data tag), 🐉 **Fantasy** (gilded laurel leaves with gems and a ribbon), 🐙 **Cosmic horror** (feelers creeping over the picture, a ring of sigils, an eye, torn paper) or 🤠 **Weird west** (tooled brass, rope, a star badge and a wooden board). Then change anything you like. The frames are Lantern's own, drawn in code.
- **Name banner:** a plate, ribbon, data tag, torn paper or wooden board. A **status pip** (a coloured gem with up to two letters, such as *1*, *B* or *!*) can go in any corner, for telling three ghouls apart or marking the boss.
- **Size on the map:** 1×1, 2×2 or 3×3. *Put on the map* places the token at that size.
- **Your tokens:** save as many as 40, then click one to change it. The GM can press **Put on the map**. When the campaign has more than one scene, **Put in** sends it straight to another scene, in the middle of its map. Anyone can choose **Use for my character**: that character's tokens change on every map, and new ones use it too. On a Lantern Plus server your tokens are kept with your login. Otherwise they're kept in this browser.
- **🖨 Print standees:** paper fold-over miniatures of your saved tokens. Pick how many of each, A4 or US Letter, and how big a square is (25, 28 or 32 mm). Each one prints at its size on the map as a strip with a base tab, the front, the back and another tab. Cut round the solid line, fold on the dashed lines, glue front to back and fold the tabs out. Print at 100% (actual size).

**The token library.** **Token library…** lets you pick a picture from art on your server, sorted into Fantasy, Cyberpunk, Cosmic horror and Weird west, with search. Lantern doesn't come with any token art. A server's GM (on Lantern Plus, its admins) adds their own packs as a .zip with a name, credit and link. The pictures are sorted by their folder and file names: *Undead* and *Cultists* also go in cosmic horror, *Bandits* and *Mounts* in weird west, *Constructs* in cyberpunk. A zip already sorted into folders called *Fantasy*, *Cyberpunk*, *Cosmic horror* and *Weird west* keeps its own sorting. Words like *Large* and *Huge* in a file name set the token's size. The art stays on that server (`DATA_DIR/token-art/`) and is never part of Lantern. Only add art whose licence lets you use it at your table.

**Make from parts…** builds a top-down token from pieces instead of a picture: pick a base, a jacket, a head and hair, a hat or helmet, and a left and right arm (some hold a pistol, a lantern, a medkit or a map) or a two-handed pair (rifles, tablets, laptops), from four part sheets that fit together (a period pack, two cyberpunk sheets and a sci-fi sheet; 450 parts). **🎲 Roll** makes a random NPC dressed for a type: pirate, soldier, marine, naval crew, pilot, trader, scout, engineer, enforcer, agent, criminal, noble, scientist, medic or drifter. Soldiers get armour, helmets and rifles; traders get coats, hats and cases; scientists get lab coats. Roll again for another, then **Add to my tokens**. The finished picture is the whole token (no rim), so it goes on the map like any token in your library. The parts are in `public/tokenparts/` with a `manifest.json` that names each one and says which sheet it was cut from.

### Quick characters for one-shots

**Sheets → 🎲 Quick character** rolls up a ready-to-play character for any ruleset. Reroll until you like it, rename them, then **Create sheet**. With *Show the rolls in chat* ticked, the table sees what was rolled.

| Ruleset | How it's rolled |
|---|---|
| D&D 5e | 4d6 drop lowest ×6, with the best scores in the class's key abilities. Random SRD race, class and background, with level-1 HP, AC, saves, skills, attacks, spells and slots filled in. |
| Call of Cthulhu | 3d6×5 and (2d6+6)×5 characteristics, Luck, one EDU improvement check. A random occupation with EDU×4 occupation points and INT×2 interest points spread over its skills, plus a backstory. |
| Traveller | 2d6 characteristics (UPP), a career of 1–4 terms with matching age, skills, weapon and credits. |
| Starship (Traveller) | One of six kinds of ship (free trader, far trader, scout, yacht, patrol corvette, mercenary cruiser) with its hull, fuel, cargo, weapons, a mortgage and upkeep, and a name. |
| Tales from the Loop | Age 10–15, attribute points equal to age, Luck = 15 − age, 10 skill points weighted to the Type's key skills, plus an iconic item, Drive, Problem, Pride and Anchor. |
| Cyberpunk RED | 62 stat points (each 2–8) leaning on the role's stats, a role and role ability, extra skill levels, HP, Humanity and a weapon. |
| Savage Worlds | 5 attribute steps and 12 skill points (2 per step above the linked attribute), a concept, two Edges and one Major plus two Minor Hindrances. |
| Generic | 3d6 Body, Mind and Spirit with matching check rolls, plus a concept, trait and flaw. |

Occupations, careers, names and hooks come from short lists written for Lantern, so edit anything you like on the sheet afterwards.

### Dice notation

| | |
|---|---|
| `2d6+1`, `d%` | Plain dice and modifiers |
| `4d6kh3`, `2d20kl1` | Keep highest / keep lowest (Traveller boon = `3d6kh2`) |
| `1d6!` | Exploding (aces) |
| `1d10cp` | Cyberpunk RED d10: on a 10 roll again and add, on a 1 roll again and subtract |
| `sw8` | Savage Worlds trait die d8 plus a d6 wild die, both acing, keep the higher |
| `2d20kh1`, `2d20kl1` | D&D advantage / disadvantage (natural 20s and 1s are flagged) |
| `d100b1`, `d100p2` | Percentile with 1 bonus die / 2 penalty dice (extra tens dice; Call of Cthulhu) |
| `5d6s6` | Dice pool: count the dice showing 6 or more (Year Zero / Tales from the Loop) |
| `4df`, `4df+2` | Fate dice: each shows −, blank or + |
| `2d20u12f3`, `3d20u11c19` | 2d20: each die at or under 12 is a success, at or under 3 (the focus) two; complications on 20 (or 19–20 with `c19`) |
| `5cd` | 2d20 challenge dice: 1, 2, 0, 0, then 1 and an Effect on 5 and 6 |

### What the sheets do for you

<img src="docs/screenshots/sheet-coc.jpg" alt="A Call of Cthulhu investigator sheet" width="380" align="right">

- **Traveller**
  - Characteristic DMs come from the current values, so damage lowers them.
  - Difficulty is shown as Effect on every roll.
  - Boon and Bane options.
  - Attacks use the linked skill (−3 if unskilled, less Jack-of-all-Trades) and are always against 8+.
  - **Take it** applies a hit: armour's Protection first, then END, then STR or DEX; the header shows Wounded, Seriously wounded, Unconscious or Dead. **Healed** resets them. Rads are tracked too.
  - An optional **PSI** score: talents set to PSI roll with it, and stop at 0 points.
  - Token health bar shows STR + DEX + END.
  - A **Starship** sheet for the crew's ship: hull, armour, fuel (with a warning when there isn't enough to jump), cargo, staterooms, funds, mortgage and upkeep, and weapons that fire at 8+ with the gunner's DM, plus sensors and ship initiative.
- **Cyberpunk RED**
  - Skill base is shown as STAT + level.
  - Rolls use crit/fumble d10s.
  - −2 is applied automatically when seriously wounded.
  - *Spend luck* adds Luck to the next check and deducts it from your pool.
  - Optional DV shows beat or fail.
  - Damage rolls flag a Critical Injury on two or more 6s.
- **Savage Worlds**
  - Wild Card trait rolls with success and raise counts, and snake eyes.
  - Unskilled rolls are d4−2.
  - Wound and Fatigue penalties are applied automatically.
  - Parry and Toughness are calculated.
  - `Str+d6` damage is converted to dice, with every damage die acing, plus a raise button.
- **D&D 5e**
  - Ability checks, saves and skills, with proficiency and expertise worked out from your level.
  - A Normal / Advantage / Disadvantage switch.
  - Attacks with proficiency, to-hit and damage, plus a *Crit* button that doubles the dice.
  - Spell slots, spell save DC and spell attack. *Info* opens a spell in the SRD.
  - Death saves and hit dice.
- **Call of Cthulhu 7e**
  - Every characteristic and skill rolls d100 against its value, showing the success level and the ½ and ⅕ values.
  - Bonus/penalty dice, and a *Needs* setting for Hard or Extreme rolls.
  - **Push roll** appears on failed skill rolls. The first click asks you to tell the Keeper how you're pushing it and hear what failing will cost; the second click rolls. A pushed roll that fails is marked **Pushed and failed**.
  - **Improvement ticks**: a successful skill roll made from the sheet (weapon attacks count for their skill) ticks that skill's box, and the roll card says *✓ Spot Hidden ticked*. Cthulhu Mythos and Credit Rating never tick. You can tick or untick a box by hand too.
  - **Development phase**: between adventures, press it on the sheet. It rolls for every ticked skill: roll over the skill's value (or over 95) and it goes up 1d10. A skill reaching 90 for the first time gives back 2d6 Sanity. The rolls go in the chat for everyone to see, and the ticks are cleared.
  - Hit points, magic points, move, build and damage bonus are worked out for you. Write `DB` in weapon damage, e.g. `1d6+DB`.
  - Sanity and Luck rolls.
- **Tales from the Loop**
  - Attributes and skills build a d6 pool. Each Condition removes a die, and help, items or the Iconic Item add dice.
  - Choose how many successes the Trouble needs.
  - **Push roll** re-rolls everything that isn't a 6 and reminds you to mark a Condition.
- **Generic**: free-form fields and named roll buttons.

---

## Opening a Lantern module (.lantern file)

A `.lantern` file is a prepared campaign or scenario: its maps, notes, handouts, characters, music and PDFs in one file. Lantern Server's marketplace exports them, and anyone can open one.

- **In the desktop app:** double-click the file (or press **Start from a .lantern file…** in the launcher). The campaign name is filled in from the module's title; press **Start hosting** and it opens as a new campaign, ready to play.
- **In any game:** as the GM, go to **Library → Import** and choose (or drop) the file. Everything in it is added to the game you're in. A brand-new game also takes the module's title, description and game system.

Nothing is shown to players until you share it. Older zip-style `.lantern` files work too, even one a Mac unpacked and you zipped up again.

## Bringing a campaign over from Roll20

Roll20 has no export of its own — the Vault and the Transmogrifier only move things between Roll20 games — so Lantern comes with a small browser add-on that reads a campaign you already have open. Nothing is uploaded anywhere: the add-on writes a file, and you give that file to Lantern.

1. In Lantern, open **Library → Import** and press **Download the add-on**. Unzip it somewhere you'll keep it.
2. In Chrome, go to `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose the unzipped folder.
3. Open your Roll20 game. A small **Lantern export** panel appears in the corner; press **Save campaign for Lantern**. A big campaign takes a minute.
4. Back in Lantern, drop the saved `.lantern.json` file onto **Library → Import**.

Lantern fetches the pictures from Roll20 and builds:

| From Roll20 | Becomes |
|---|---|
| Pages | Scenes, with the background, the grid and its scale |
| Tokens (object and GM layers) | Tokens, keeping size, position and bar 1 as hit points; GM-layer tokens stay hidden |
| Dynamic lighting walls and doors | Walls and doors, so line of sight works straight away |
| Characters | Sheets for your ruleset — abilities, HP, AC and the rest for D&D 5e and Call of Cthulhu; anything unmapped is listed in the sheet's notes so nothing is lost |
| Handouts | Notes in a "Roll20" folder, shared only if they were shared in Roll20 |

What doesn't come over: freehand drawings, macros, the jukebox, see-through barriers (a Lantern wall either blocks sight or isn't there), and who controlled which token — Roll20 stores player IDs rather than names, so hand those out again here. Nothing is shared with players until you share it, and your Roll20 game is never touched.

## Props: interactive screens

Props are in-world screens your players use: a hacker's deck, a corporate login, a news feed, a ship's console. They're ordinary HTML pages. In **Library → Props**:

![The Night Market prop open on a player's screen in a Cyberpunk RED game](docs/screenshots/prop-night-market.jpg)

- **Open** any page yourself, or press **Show…** to show it to **everyone** or to **chosen players**. It pops up on their screens and stays in chat as a card they can reopen.
- **Players only see what you've shown them.** Their Props list holds just the pages you've shared, page by page, so nothing gives away what's coming. Your list shows who can see each page (👁), with **unshare** to take one back, or **Unshare all**. Pages launched from inside a shared page still work (DECK/OS opening its apps), they just aren't listed.
- **Shared storage, live.** Whatever a prop saves (the crew's purse, your edits to the news, hacking progress) is saved to the campaign and is the same for everyone. If Portia buys a cyberarm at the Night Market, Ben's ripperdoc shows the new balance a moment later. Props that were written for one computer work unchanged: Lantern quietly gives them the table's storage in place of the browser's own. Props written with Lantern in mind can also use `lantern.update(key, changes)` to change a number by an amount on the server, so when two players spend at the same moment both purchases count (the Night Market, ripperdoc and gig board do this for the purse).
- **Shopping goes on the character sheet.** When a player buys something in a shop prop, it lands on *their* sheet: guns become weapon rows, chrome goes under Cyberware, everything else under Gear, and the price comes off their money. The GM gets a quiet line in chat saying who bought what. It works the same in a popped-out tab, and a player who hasn't made a character yet falls back to the shop's own balance.
- **Pop out ↗** opens a screen in its own browser tab: a second monitor, a phone or a tablet propped up at the table. It stays in sync.
- **Add props…** uploads a `.zip` of pages (a folder is fine) or single `.html` files. **Reset** puts a prop's saved state back to the start; **Unshare** takes it away from players.
- Props run sealed off from Lantern, so a prop page can't read the campaign, your notes or anyone's access key. Each person's prop links carry their own key, which only works for props.

**Built in: Thaw (Cyberpunk RED)** (only in Cyberpunk RED campaigns; other games don't see it) — DECK/OS (with the gig board, Night Market, ripperdoc, contacts and Dead Channel ready in `~/apps`), the Lindqvist Cryonics portal, NETDECK, Dead Channel, the braindance editor, the Night Market, the gig board, contacts, Chrome & Comfort and building security. Most have a GM drawer: type `gmgm` on the page. The portal's locked tiers are really encrypted; the password the players find opens them. The Night Market charges the shopper's own sheet by default; its GM drawer can switch that back to one shared crew balance. Sources, builds and tests are in `props/thaw/` (see its README).

**Writing your own.** Any page works. Props written with Lantern in mind can also use `window.lantern`:

| | |
|---|---|
| `lantern.me` | `{ name, isGM }` — who's looking |
| `lantern.roll('1d10+6', 'Interface')` | rolls on the server and posts to chat; resolves to `{ total, result }` |
| `lantern.chat('text')` | posts to chat as that player |
| `lantern.sheet()` | that player's character sheet `{ system, data }` |
| `lantern.buy([{ name, qty, price, kind }])` | sells it to them: the kit goes on their own sheet and the price comes off their money. `kind` is `weapon`, `cyberware` or `gear`. Resolves to `{ ok, name, money, currency, short }`, or `{ ok: false, reason: 'nosheet' }` if they haven't got a character |
| `addEventListener('storage', …)` | live changes from other people; pages without it reload instead when something they read changes |

---

## Game plugins

A plugin brings a game Lantern doesn't know: its own character sheet, dice rules, rules pages, map stamps and panels, without changing Lantern itself. In **Library → Plugins** the GM can **Add a plugin…** (a `.zip`, or drop it on the section), turn plugins on and off for the campaign, and press **Play this game** to make a plugin's game the campaign's ruleset. Players see which plugins are on.

A plugin is a folder with a `plugin.json` in it, zipped. It *describes* a game, and Lantern does the rest, so a plugin can't run code on the server or in Lantern's page, and can't reach anyone's computer. **Get the example** downloads *Hearth & Hazard*, a small game made for Lantern (CC0) that uses everything below; the quickest start is to change it and zip it again.

| In `plugin.json` | What it adds |
|---|---|
| `system` | A character sheet and a ruleset to pick in the Scene tab: `sections` of `fields` (`text`, `number`, `textarea`, `select`, `check`, and `track`, a row of boxes), lists of rows (`list`), roll buttons, a health bar for tokens and combat (`hp`), initiative dice (`init`), the map's scale (`grid`), and what goes on a character card (`card`) |
| `rolls` | Dice mechanics in Lantern's notation. `{value}` is the number in the field the 🎲 sits by, `{path}` any other field, and `fallback` is rolled when that comes to no dice (`"{value}d6kh1"`, or `"2d6kl1"` at 0). An `outcome` names the result: bands by total (*It works · It works, at a cost · Trouble*) and a `crit` when enough dice show the same face |
| `quickRolls` | Buttons in the Dice tab |
| `rules` | Pages for the Rules tab: a list of `{ name, text }` in Markdown, or a `.md` file split at its headings |
| `stamps` | Map stamps for the Draw tool: `circle`, `square`, `cone` and `line`, sized in squares. Click to put one down; drag to aim a cone or a line |
| `panels` | Your own HTML pages, in Library → Props, sealed off like props, with the campaign's shared storage and `window.lantern` (the example's *Progress clocks* uses them) |

Each version of a plugin stays as it was installed, so changing one never breaks a campaign mid-game. A new version installs alongside the old: turn it on and press **Play this game**, and the campaign's sheets move over. Only put in what you have the right to share — your own words, or openly licensed rules (say which in `licence`).
