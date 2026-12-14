# Purrfect Pile

A cosy cat-merging puzzle for phones and desktops. Drop cats into the room, match two of the same breed to make the next one up, and keep the pile below the dashed line.

<img src="docs/screenshot.png" alt="Purrfect Pile on a phone: a pile of cartoon cats in a pastel room, with the score, next cat and cat collection" width="320" />

## How to play

- **Aim:** drag across the board (or move the mouse). **Drop:** let go.
- Two cats of the same breed that touch merge into the next breed:
  Kitten → Tabby → Calico → Tuxedo → Ragdoll → Maine Coon → Chonky → Cloud Cat → Cosmic Cat.
- Two Cosmic Cats make a **supernova**: 1,000 points and a shockwave that clears space.
- Merging again within about 1.7 seconds builds **Zoomies**, up to 5x points.
- If a cat stays above the dashed line, the line fills up red. When it is full, the game is over.
- Every breed you make is saved to your **cat collection**.

### Keyboard

| Key | Action |
| --- | --- |
| `←` `→` or `A` `D` | Aim |
| `Space`, `Enter` or `↓` | Drop |
| `P` or `Esc` | Pause |
| `M` | Sound on or off |
| `R` | Restart (press twice during a game) |

The game pauses itself when you switch tabs or apps.

## Run it locally

There is no build step and nothing to install. Serve the folder with any static server, for example:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. (Opening `index.html` straight from disk also works, but the bundled fonts and offline mode need a server.)

## Install on a phone

The game is a Progressive Web App. Open it in Safari or Chrome and choose **Add to Home Screen**. After the first visit it works offline.

## How it's built

Plain HTML, CSS and JavaScript, with no libraries.

- **`game.js`**: physics, drawing, sound and input.
  - The board is a fixed 400 × 494 world scaled to the screen, so the game plays the same on every device.
  - Physics runs at a fixed 60 steps a second, so a 120 Hz phone plays at the same speed as a 60 Hz laptop.
  - Every cat is drawn with canvas paths. There are no image files, and the same drawing is reused for the board, the next-cat preview, the collection and the app icons.
  - Sounds, including the little "mew" on each merge, are made with the Web Audio API, so there are no audio files either.
- **`style.css`**: layout and theme. It respects `prefers-reduced-motion`.
- **`service-worker.js`**: offline support. It fetches from the network first, so players always get the newest version when online.
- **`assets/`**: self-hosted fonts ([Baloo 2](https://github.com/EkType/Baloo2) and [Nunito](https://github.com/googlefonts/nunito), both SIL Open Font License) and app icons.

Scores, the collection and the sound setting are stored in `localStorage` on the player's device.

## Deploy

GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**. When you change files that the service worker caches, bump `CACHE` in `service-worker.js`.
