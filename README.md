# Purrfect Pile

A cosy cat-merging puzzle for phones and desktops. Drop cats into a cardboard box, match two of the same breed to make the next one up, and don't let a single cat fall out.

<img src="docs/screenshot.png" alt="Purrfect Pile on a phone: a pile of cartoon cats in a pastel room, with the score, next cat and cat collection" width="320" />

## How to play

- **Aim:** drag across the board (or move the mouse). **Drop:** let go.
- Two cats of the same breed that touch merge into the next breed:
  Kitten → Tabby → Calico → Tuxedo → Ragdoll → Maine Coon → Chonky → Cloud Cat → Cosmic Cat.
- Two Cosmic Cats make a **supernova**: 1,000 points and a shockwave that clears space.
- A freshly made cat that merges again starts a **chain**, worth up to 5x points. Lucky separate merges don't count, so it pays to set chains up.
- **Game over** if a cat goes over the side of the box, or if the pile stays above the dashed line until it fills up red.
- You drop four sizes of cat, so a random drop rarely matches anything. Plan where each one goes.
- Every breed you make is saved to your **cat collection**.

### Keyboard

| Key | Action |
| --- | --- |
| `←` `→` or `A` `D` | Aim |
| `Space`, `Enter` or `↓` | Drop |
| `P` or `Esc` | Pause |
| `M` | Sound effects on or off |
| `N` | Music on or off |
| `R` | Restart (press twice during a game) |

The game pauses itself when you switch tabs or apps.

## Run it locally

There is no build step and nothing to install. Serve the folder with any static server, for example:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. (The game uses JavaScript modules, so it needs a server: opening `index.html` straight from disk won't work.)

## Install on a phone

The game is a Progressive Web App. Open it in Safari or Chrome and choose **Add to Home Screen**. After the first visit it works offline.

## How it's built

Plain HTML, CSS and JavaScript modules. No build step.

- **`game.js`**: game rules, the physics world, drawing and input.
  - Physics is [Planck.js](https://github.com/piqnt/planck.js) (Box2D for JavaScript), so cats roll, tip over and stack like real objects. Each cat's hitbox is its round head plus both ears, the same shapes that are drawn.
  - The board is a fixed 400 × 494 world scaled to the screen, and physics runs at a fixed 60 steps a second, so the game plays the same on every device and refresh rate.
- **`assets/js/cats.js`**: the nine breeds, drawn with canvas paths. The same drawing is used for the board, the previews, the collection and the app icons.
- **`assets/js/audio.js`**: sound effects and music, made with [plinkfx](https://github.com/maximilianfeix/plinkfx). Its CC0 sound library (`assets/js/sounds.js`) is rendered in the browser from a few numbers each, so the game ships no audio files. The background tune, "Box Nap", is an original loop rendered note by note with the same synth. On iPhone, sound plays even with the silent switch on.
- **`style.css`**: layout and theme. It respects `prefers-reduced-motion`.
- **`service-worker.js`**: offline support. It fetches from the network first, so players always get the newest version when online.
- **`assets/js/vendor/`**: Planck.js 1.4.2 (MIT) and the plinkfx 0.3.0 player (MIT), with their licences.
- **`assets/`**: self-hosted fonts ([Baloo 2](https://github.com/EkType/Baloo2) and [Nunito](https://github.com/googlefonts/nunito), both SIL Open Font License) and app icons.

Scores, the collection and the sound and music settings are stored in `localStorage` on the player's device.

## Deploy

GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**. When you change files that the service worker caches, bump `CACHE` in `service-worker.js`.
