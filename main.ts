// Lantern Vale, our open-world entry: you are the lantern-keeper of a valley
// whose five beacons went cold in the first frost. The whole map is open
// from the first second — Ember Village, a river with one stone bridge,
// pine forest, Mirror Lake, a windmill, a stone circle, crystal hollow,
// harbor and ruins — crossed on foot or on Bramble the horse, with a quest
// tracker, a full map with a dashed route, villagers to talk to, deer that
// bolt, slimes that nip, twelve star shards to gather, a turning day,
// passing rain, fireflies after dark, and music synthesized in WebAudio.
// The game is plain static files under game/; this program hands it in by
// copying game/ and screenshots/ to /output and writing the dossier through
// the vendored make.fun library. It refuses early, in plain words, when a
// piece of the entry is missing from beside it, because a clear refusal now
// beats a mysterious one inside a grader we never see.
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The entry is whole only when the page, both game modules and the cover
// screenshot sit beside this file; check before copying anything.
const requiredPieces = [
  'game/index.html',
  'game/src/main.js',
  'game/src/audio.js',
  'screenshots/1-vale.jpg',
  'screenshots/2-title.jpg',
  'screenshots/3-map.jpg',
  'screenshots/4-night.jpg',
];
const missingPieces = requiredPieces.filter((piece) => !existsSync(join(here, piece)));
if (missingPieces.length > 0) {
  console.error(`Lantern Vale is incomplete beside main.ts, missing: ${missingPieces.join(', ')}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps, mirrored so a local run refuses exactly what the
// grader would: dossier text budget, at most four screenshots of 256 KiB,
// and the game tree's file count, byte total and path length limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Lantern Vale dossier written (${dossier.length} bytes) to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Lantern Vale dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
