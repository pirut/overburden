# Overburden

A first-person shooter and factory game in the browser, built with Three.js. You are Asset 11, sent to overthrow the government of Tarvania. The budget committee approved the invasion but not the ammunition, so you were issued a factory.

Play it at [overburden.jrbussard.com](https://overburden.jrbussard.com). Best on a desktop with a mouse and keyboard.

## How you win

1. Mine, smelt and make your own ammunition. Hold the assaults that come down the roads.
2. Wear down the president's grip on the country by holding assaults and clearing enemy camps. Camps also give intel, which cannot be made.
3. Research along the marked road in the tech tree (T) until you can build a transmitter.
4. Beat the three assaults he plans himself: the crackdown, the night raid and the Presidential Guard.
5. Supply the transmitter in three stages, give it 400 kW, and go on the air. Hold it until his grip reaches 0%.

After that you can stop, or stay on and deal with whoever takes over. There are four difficulty levels.

## Defending the base

Attackers walk round to a gap if there is one, so walls decide where the fight happens. Gates open for you and not for them. Razor wire slows them down, sandbags are low enough to shoot over, and a firing step lets you shoot over a full wall. Mines go off once. Hold the left button and drag to lay a line. H puts back everything lost in an assault.

## Talking in co-op

Voice is off until you turn your microphone on, in the lobby, in Settings, or with U in a match. People nearby hear you, more quietly with distance and muffled through walls.

Hold Y for the radio. It works within 80 m of the core, and everywhere your radio towers cover. A tower covers 190 m and passes the signal on to towers up to 380 m away. The first one has to stand within 140 m of the core. Lose a tower in the chain and everybody beyond it is cut off. The map shows the cover.

Voices go directly from player to player and are not recorded.

## Run it locally

There is no build step. Serve the folder with any static server and open it:

```
python3 -m http.server 8000
```

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Shift | Sprint. Tap twice for a tactical sprint |
| C | Crouch. Slide while sprinting, press again to cancel |
| Space | Jump, or vault |
| Mouse | Left fires, right aims |
| B | Build |
| E | Use, load, repair |
| T | Tech tree |
| H | Rebuild what was lost |
| N | Start the next assault early |
| Y | Hold to talk on the radio in co-op |
| U | Mute, or hold to talk nearby |
| Tab | Overhead view |

The full list is in the game under Controls.

## How it is put together

- `js/main.js` starts everything. Each system is one module that attaches to a shared `G` object and talks over an event bus (`js/bus.js`).
- `js/config.js` holds the numbers: weapons, enemies, machines, recipes, assaults.
- `js/research.js`, `js/waves.js` and `js/finale.js` are the campaign: the tech tree, the assaults and the broadcast.
- `js/net.js` and `js/transport.js` run co-op for up to four players. One player hosts, and the rest connect directly over WebRTC. The public PeerJS server only introduces them to each other.
- `js/voice.js` runs voice chat and `js/radio.js` works out where the radio reaches.
- `js/story.js` holds the briefing, the radio lines and the regimes.
- `data/people.bin` holds the character models.

## Credits

- [Three.js](https://threejs.org), MIT
- [PeerJS](https://peerjs.com), MIT
- Character bodies derived from the [MakeHuman](http://www.makehumancommunity.org) base mesh, CC0
