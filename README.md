# Overburden

A first-person shooter and factory game in the browser, built with Three.js. You are Asset 11, sent to overthrow the government of Tarvania. The budget committee approved the invasion but not the ammunition, so you were issued a factory.

Play it at [overburden.jrbussard.com](https://overburden.jrbussard.com). Best on a desktop with a mouse and keyboard.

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
| Tab | Overhead view |

The full list is in the game under Controls.

## How it is put together

- `js/main.js` starts everything. Each system is one module that attaches to a shared `G` object and talks over an event bus (`js/bus.js`).
- `js/config.js` holds the numbers: weapons, enemies, machines, recipes, assaults.
- `js/net.js` and `js/transport.js` run co-op for up to four players. One player hosts, and the rest connect directly over WebRTC. The public PeerJS server only introduces them to each other.
- `js/story.js` holds the briefing, the radio lines and the regimes.
- `data/people.bin` holds the character models.

## Credits

- [Three.js](https://threejs.org), MIT
- [PeerJS](https://peerjs.com), MIT
- Character bodies derived from the [MakeHuman](http://www.makehumancommunity.org) base mesh, CC0
