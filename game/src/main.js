// Lantern Vale — an original open-world game in one canvas.
// You are the valley's lantern-keeper. Roam freely on foot or horseback
// through a living valley: a village, a river with a bridge, pine forest,
// meadows, a lake, ruins and five cold beacons. Relight every beacon,
// gather the star shards that fell last winter, keep the slimes off the
// road, and bring the light back before the long night. There is no level
// order: the whole map is open from the first second, the quest tracker and
// the map (Tab) point the way, and the day keeps turning whether you hurry
// or wander. Everything is drawn with canvas shapes and synthesized sound;
// no assets, no network, plays offline.

import { startAudio, updateAudio, toggleMute, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

// ---------- deterministic randomness, so the valley is the same every visit
function mulberry(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry(20261224);
const rand = (a, b) => a + rng() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (x1, y1, x2, y2) => (x1 - x2) ** 2 + (y1 - y2) ** 2;

// ---------- the world
const WORLD = { w: 3600, h: 2600 };
// A river runs north to south with one stone bridge; a lake sits south-east.
const RIVER = [{ x: 2050, y: -100 }, { x: 1980, y: 500 }, { x: 2120, y: 1050 },
  { x: 2030, y: 1500 }, { x: 2150, y: 2050 }, { x: 2080, y: 2700 }];
const LAKE = { x: 2850, y: 2050, rx: 430, ry: 300 };
const BRIDGE = { x: 2075, y: 1275, w: 260, h: 92 };
// Dirt routes: village to bridge to harbor, and spurs to the landmarks.
const ROUTES = [
  [{ x: 760, y: 1350 }, { x: 1200, y: 1300 }, { x: 1650, y: 1290 }, { x: 2075, y: 1275 },
   { x: 2450, y: 1240 }, { x: 2850, y: 1180 }, { x: 3180, y: 1120 }],
  [{ x: 900, y: 1280 }, { x: 980, y: 900 }, { x: 1080, y: 560 }, { x: 1180, y: 330 }],
  [{ x: 760, y: 1420 }, { x: 820, y: 1800 }, { x: 900, y: 2150 }, { x: 1050, y: 2380 }],
  [{ x: 2500, y: 1220 }, { x: 2620, y: 850 }, { x: 2750, y: 520 }],
  [{ x: 1300, y: 1310 }, { x: 1420, y: 1700 }, { x: 1500, y: 2050 }],
];
const LANDMARKS = [
  { name: 'Ember Village', x: 820, y: 1330, kind: 'village' },
  { name: 'Sunspire Tower', x: 1180, y: 300, kind: 'tower' },
  { name: 'Old Mill', x: 1500, y: 2080, kind: 'mill' },
  { name: 'Stone Circle', x: 1050, y: 2400, kind: 'stones' },
  { name: 'Gull Harbor', x: 3200, y: 1100, kind: 'harbor' },
  { name: 'Crystal Hollow', x: 2780, y: 480, kind: 'cave' },
  { name: 'Pinewatch Ruins', x: 420, y: 520, kind: 'ruins' },
  { name: 'Mirror Lake', x: 2850, y: 2050, kind: 'lake' },
];
const BEACONS = [
  { name: 'Village Beacon', x: 820, y: 1180, lit: false },
  { name: 'Sunspire Beacon', x: 1260, y: 380, lit: false },
  { name: 'Mill Beacon', x: 1580, y: 2000, lit: false },
  { name: 'Harbor Beacon', x: 3120, y: 980, lit: false },
  { name: 'Hollow Beacon', x: 2700, y: 600, lit: false },
];
const HOUSES = [];
for (let i = 0; i < 9; i++) {
  HOUSES.push({ x: 640 + (i % 3) * 190 + rand(-25, 25), y: 1240 + Math.floor(i / 3) * 165 + rand(-20, 20),
    w: rand(86, 112), h: rand(70, 88), hue: [18, 32, 8, 44][i % 4], roof: ['#a24b38', '#7d5a3c', '#93503a', '#6e6f7a'][i % 4] });
}
HOUSES.push({ x: 3160, y: 1180, w: 100, h: 80, hue: 200, roof: '#4d6b7a' });
HOUSES.push({ x: 3050, y: 1300, w: 88, h: 72, hue: 210, roof: '#5d7a68' });

function distToSeg(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}
function riverDist(x, y) {
  let d = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) d = Math.min(d, distToSeg(x, y, RIVER[i], RIVER[i + 1]));
  return d;
}
function inLake(x, y) {
  return ((x - LAKE.x) / LAKE.rx) ** 2 + ((y - LAKE.y) / LAKE.ry) ** 2 < 1;
}
function onBridge(x, y) {
  return Math.abs(x - BRIDGE.x) < BRIDGE.w / 2 && Math.abs(y - BRIDGE.y) < BRIDGE.h / 2;
}
function inWater(x, y) {
  if (onBridge(x, y)) return false;
  return riverDist(x, y) < 62 || inLake(x, y);
}
function nearRoute(x, y, pad) {
  for (const route of ROUTES) {
    for (let i = 0; i < route.length - 1; i++) {
      if (distToSeg(x, y, route[i], route[i + 1]) < pad) return true;
    }
  }
  return false;
}

// Scenery scattered once: pines in the north-west, round trees elsewhere,
// rocks near the mountains, flowers in the meadows, reeds by the water.
const TREES = [], ROCKS = [], FLOWERS = [], GRASS = [], REEDS = [], FENCES = [];
for (let i = 0; i < 900 && TREES.length < 340; i++) {
  const x = rand(60, WORLD.w - 60), y = rand(60, WORLD.h - 60);
  const forest = x < 1500 && y < 1050;
  if (inWater(x, y) || nearRoute(x, y, 74)) continue;
  if (HOUSES.some(h => Math.abs(h.x - x) < 110 && Math.abs(h.y - y) < 100)) continue;
  if (LANDMARKS.some(l => dist2(l.x, l.y, x, y) < 130 ** 2)) continue;
  if (!forest && rng() < 0.62) continue;
  TREES.push({ x, y, s: rand(0.75, 1.45), pine: forest || rng() < 0.3, tint: rng() });
}
for (let i = 0; i < 130; i++) {
  const north = rng() < 0.7;
  const x = rand(40, WORLD.w - 40), y = north ? rand(30, 420) : rand(300, WORLD.h - 60);
  if (inWater(x, y) || nearRoute(x, y, 60)) continue;
  ROCKS.push({ x, y, s: rand(0.5, 1.9), a: rand(0, 6.28) });
}
for (let i = 0; i < 700; i++) {
  const x = rand(40, WORLD.w - 40), y = rand(40, WORLD.h - 40);
  if (inWater(x, y)) continue;
  if (rng() < 0.45) FLOWERS.push({ x, y, c: ['#f2c14e', '#e88ca0', '#ffffff', '#b49ae0'][i % 4], p: rng() * 6.28 });
  else GRASS.push({ x, y, p: rng() * 6.28, s: rand(0.7, 1.3) });
}
for (let i = 0; i < 220; i++) {
  const a = rng() * 6.28, r = rand(0.92, 1.05);
  const x = LAKE.x + Math.cos(a) * LAKE.rx * r, y = LAKE.y + Math.sin(a) * LAKE.ry * r;
  REEDS.push({ x, y, p: rng() * 6.28 });
}
for (let i = 0; i < 26; i++) FENCES.push({ x: 560 + i * 42, y: 1620 + Math.sin(i * 0.6) * 14 });

// Star shards: the collectible trail that pulls you off the road.
const SHARD_SPOTS = [[420, 620], [1180, 470], [640, 2050], [1050, 2280], [1500, 1880],
  [1900, 700], [2380, 1600], [2780, 640], [3200, 900], [2980, 1760], [1750, 2350], [900, 900]];
const shards = SHARD_SPOTS.map(([x, y], i) => ({ x, y, got: false, p: i * 1.7 }));

// ---------- people, creatures, and the horse
const NPCS = [
  { name: 'Elder Mira', x: 850, y: 1290, home: [850, 1290], color: '#7a4a8c', hat: '#e8dcc0', elder: true,
    lines: ['The beacons went cold in the first frost, keeper.', 'Relight all five and the valley can sleep easy again.',
      'Your horse, Bramble, waits by the fence. Press E beside her to ride.'] },
  { name: 'Tomas the Miller', x: 1460, y: 2010, home: [1460, 2010], color: '#8c6a3c', hat: '#d9c9a3',
    lines: ['Mill wheel turns, but the nights are too dark for deliveries.', 'Light the Mill Beacon and I will bake you a hero loaf.'] },
  { name: 'Sella', x: 760, y: 1450, home: [760, 1450], color: '#3c7a8c', hat: '#f0e2c8',
    lines: ['Star shards fell all over the vale last winter. Twelve of them!', 'I saw one glinting by the Stone Circle, south-west of here.'] },
  { name: 'Old Fenwick', x: 3130, y: 1130, home: [3130, 1130], color: '#4a5d7a', hat: '#c8d4dc',
    lines: ['Harbor light out, boats feeling their way in by bell.', 'Mind the slimes on the east road, they bite ankles.'] },
  { name: 'Pip', x: 980, y: 1330, home: [980, 1330], color: '#b0543c', hat: '#f2c14e',
    lines: ['I raced a deer yesterday. The deer won.', 'Press Tab for the big map. I drew it myself, mostly.'] },
].map(n => ({ ...n, tx: n.x, ty: n.y, wait: rand(0, 3), dir: 1, walk: 0, line: 0 }));

const DEER = Array.from({ length: 9 }, (_, i) => ({
  x: rand(300, 3200), y: rand(300, 2300), tx: 0, ty: 0, wait: rand(0, 4), dir: 1, walk: 0, flee: 0, p: i,
}));
const SLIMES = [[2350, 1300], [2600, 1100], [520, 700], [1700, 2100], [2900, 700], [1250, 1750]]
  .map(([x, y], i) => ({ x, y, home: [x, y], hp: 3, hop: i * 1.3, vx: 0, vy: 0, hurt: 0, dead: 0 }));
const BIRDS = Array.from({ length: 14 }, (_, i) => ({ x: rand(0, WORLD.w), y: rand(0, 900), vx: rand(24, 48), p: i * 2.1 }));
const horse = { x: 620, y: 1580, dir: 1, walk: 0, graze: 0 };

// ---------- game state
const player = { x: 820, y: 1400, vx: 0, vy: 0, dir: 1, walk: 0, hp: 6, maxHp: 6,
  stamina: 1, riding: false, swing: 0, hurt: 0, face: 0 };
const game = {
  mode: 'title', time: 0, dayT: 0.34, weather: 0, weatherT: 26, rain: 0,
  beaconsLit: 0, shardsGot: 0, slimesDown: 0, talkedElder: false, won: false,
  toast: '', toastT: 0, dialogue: null, mapOpen: false, paused: false,
  discovered: new Set(['Ember Village']), camX: 820, camY: 1350, shake: 0,
};
const keys = {};
let mouse = { x: 0, y: 0, down: false };
const particles = [], floaters = [], fireflies = Array.from({ length: 70 }, () => ({
  x: rand(0, WORLD.w), y: rand(0, WORLD.h), p: rng() * 6.28,
}));

function toast(text, secs = 4) { game.toast = text; game.toastT = secs; statusEl.textContent = text; }
function objective() {
  if (!game.talkedElder) return 'Speak with Elder Mira in Ember Village';
  if (game.beaconsLit < 5) {
    const next = BEACONS.find(b => !b.lit);
    return `Relight the beacons (${game.beaconsLit}/5) — next: ${next.name}`;
  }
  return 'Return to Elder Mira — the valley is lit again';
}
function targetPoint() {
  if (!game.talkedElder || game.beaconsLit >= 5) return { x: 850, y: 1290, label: 'Elder Mira' };
  const b = BEACONS.find(v => !v.lit);
  return { x: b.x, y: b.y, label: b.name };
}

// ---------- input
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  startAudio();
  if (game.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) begin();
  else if (e.code === 'KeyP' || e.code === 'Escape') { game.paused = !game.paused; game.mapOpen = false; }
  else if (e.code === 'Tab' || e.code === 'KeyM') game.mapOpen = !game.mapOpen;
  else if (e.code === 'KeyN') toast(toggleMute() ? 'Sound off' : 'Sound on', 1.6);
  else if (e.code === 'KeyR' && game.mode === 'play') restart();
  else if (e.code === 'KeyE') interact();
  else if (e.code === 'Space' || e.code === 'KeyJ') swing();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('pointerdown', (e) => {
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; startAudio();
  if (game.mode === 'title') begin();
  else if (!game.mapOpen && !game.paused) swing();
});
window.addEventListener('pointerup', () => { mouse.down = false; });

function begin() {
  game.mode = 'play';
  toast('Relight the five beacons, keeper. Tab opens the map.', 5);
}
function restart() {
  player.x = 820; player.y = 1400; player.hp = player.maxHp; player.riding = false;
  horse.x = 620; horse.y = 1580;
  BEACONS.forEach(b => { b.lit = false; });
  shards.forEach(s => { s.got = false; });
  Object.assign(game, { beaconsLit: 0, shardsGot: 0, slimesDown: 0, talkedElder: false, won: false, dayT: 0.34 });
  toast('A new morning in Lantern Vale.', 3);
}

function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = speed * (0.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rand(0.4, 0.95), color, r: rand(2, 4.5) });
  }
}
function floater(x, y, text, color = '#ffe9a8') {
  floaters.push({ x, y, text, color, life: 1.6 });
}

function swing() {
  if (game.mode !== 'play' || player.swing > 0 || player.riding) return;
  player.swing = 0.28;
  sfx.swing();
  for (const s of SLIMES) {
    if (s.dead > 0 || s.hp <= 0) continue;
    if (dist2(player.x, player.y, s.x, s.y) < 92 ** 2) {
      s.hp--; s.hurt = 0.25;
      const a = Math.atan2(s.y - player.y, s.x - player.x);
      s.vx += Math.cos(a) * 260; s.vy += Math.sin(a) * 260;
      burst(s.x, s.y - 14, '#8fe388', 10, 110);
      sfx.hit();
      if (s.hp <= 0) {
        s.dead = 14; game.slimesDown++;
        burst(s.x, s.y - 10, '#b8f0a0', 26, 170);
        floater(s.x, s.y - 44, 'Slime splatted!');
        if (player.hp < player.maxHp && Math.random() < 0.65) {
          player.hp = Math.min(player.maxHp, player.hp + 1);
          floater(player.x, player.y - 58, '+1 heart', '#ff9db0');
        }
      }
    }
  }
}

function interact() {
  if (game.mode !== 'play' || game.paused || game.mapOpen) return;
  if (game.dialogue) { advanceDialogue(); return; }
  // Horse first: mount and dismount with the same key.
  if (!player.riding && dist2(player.x, player.y, horse.x, horse.y) < 78 ** 2) {
    player.riding = true; sfx.mount();
    toast('You mount Bramble. Shift to gallop, E to dismount.', 3.4);
    return;
  }
  if (player.riding) {
    player.riding = false;
    horse.x = player.x + player.dir * 34; horse.y = player.y + 8;
    toast('Bramble waits here, cropping the grass.', 2.4);
    return;
  }
  for (const b of BEACONS) {
    if (!b.lit && dist2(player.x, player.y, b.x, b.y) < 92 ** 2) {
      b.lit = true; game.beaconsLit++;
      burst(b.x, b.y - 90, '#ffc14e', 46, 220);
      burst(b.x, b.y - 90, '#fff3c8', 24, 140);
      sfx.beacon(); game.shake = 0.25;
      floater(b.x, b.y - 150, `${b.name} lit! (${game.beaconsLit}/5)`, '#ffd76e');
      toast(game.beaconsLit >= 5
        ? 'All five beacons burn again. Return to Elder Mira!'
        : `${b.name} relit — ${5 - game.beaconsLit} to go.`, 4.5);
      return;
    }
  }
  for (const n of NPCS) {
    if (dist2(player.x, player.y, n.x, n.y) < 84 ** 2) {
      game.dialogue = { npc: n, index: 0 };
      sfx.talk();
      if (n.elder && !game.talkedElder) {
        game.talkedElder = true;
        if (game.beaconsLit >= 5 && !game.won) winGame();
      } else if (n.elder && game.beaconsLit >= 5 && !game.won) winGame();
      return;
    }
  }
}
function advanceDialogue() {
  const d = game.dialogue;
  d.index++;
  sfx.talk();
  if (d.index >= d.npc.lines.length) game.dialogue = null;
}
function winGame() {
  game.won = true;
  sfx.quest();
  burst(player.x, player.y - 60, '#ffd76e', 70, 260);
  toast(`The valley is lit again. Beacons 5/5 · shards ${game.shardsGot}/12 · slimes ${game.slimesDown}. Roam on, keeper!`, 8);
}

function blocked(x, y) {
  if (x < 46 || y < 46 || x > WORLD.w - 46 || y > WORLD.h - 46) return true;
  if (inWater(x, y)) return true;
  for (const h of HOUSES) if (Math.abs(x - h.x) < h.w / 2 + 12 && Math.abs(y - h.y) < h.h / 2 + 8) return true;
  for (const t of TREES) if (dist2(x, y, t.x, t.y) < (15 * t.s) ** 2) return true;
  for (const b of BEACONS) if (dist2(x, y, b.x, b.y) < 30 ** 2) return true;
  return false;
}
function moveEntity(e, dx, dy) {
  if (!blocked(e.x + dx, e.y)) e.x += dx;
  if (!blocked(e.x, e.y + dy)) e.y += dy;
}

// ---------- simulation
let stepTimer = 0;
function update(dt) {
  game.time += dt;
  game.dayT = (game.dayT + dt / 240) % 1; // a full day every four minutes
  game.weatherT -= dt;
  if (game.weatherT <= 0) {
    game.weather = game.weather === 1 ? 0 : (Math.random() < 0.4 ? 1 : 0);
    game.weatherT = rand(24, 48);
    if (game.weather === 1) toast('A shower rolls over the vale…', 3);
  }
  game.rain = lerp(game.rain, game.weather, dt * 0.5);
  if (game.toastT > 0) game.toastT -= dt;
  game.shake = Math.max(0, game.shake - dt);
  updateAudio(game.dayT, game.rain);

  // Ambient life keeps moving behind the title screen too.
  for (const b of BIRDS) {
    b.x += b.vx * dt; b.y += Math.sin(game.time * 1.4 + b.p) * 14 * dt;
    if (b.x > WORLD.w + 80) { b.x = -80; b.y = rand(80, 1000); }
  }
  for (const n of NPCS) wander(n, dt, 46, 130);
  for (const d of DEER) updateDeer(d, dt);
  for (const p of particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt;
  }
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
  for (const f of floaters) { f.life -= dt; f.y -= 34 * dt; }
  for (let i = floaters.length - 1; i >= 0; i--) if (floaters[i].life <= 0) floaters.splice(i, 1);

  if (game.mode !== 'play' || game.paused || game.mapOpen) return;

  // --- player movement: WASD/arrows, or hold the mouse to walk toward it
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  if (mouse.down && mx === 0 && my === 0) {
    const dx = mouse.x - W / 2, dy = mouse.y - H / 2;
    if (Math.hypot(dx, dy) > 26) { mx = dx; my = dy; }
  }
  const mag = Math.hypot(mx, my) || 1;
  mx /= mag; my /= mag;
  const moving = mx !== 0 || my !== 0;
  const sprint = (keys.ShiftLeft || keys.ShiftRight) && player.stamina > 0.02;
  if (sprint && moving && !player.riding) player.stamina = Math.max(0, player.stamina - dt * 0.34);
  else player.stamina = Math.min(1, player.stamina + dt * (player.riding ? 0.3 : 0.2));
  const speed = player.riding ? (sprint ? 470 : 315) : (sprint ? 285 : 188);
  if (moving) {
    moveEntity(player, mx * speed * dt, my * speed * dt);
    player.dir = mx < -0.1 ? -1 : mx > 0.1 ? 1 : player.dir;
    player.face = Math.atan2(my, mx);
    player.walk += dt * (player.riding ? 11 : sprint ? 13 : 9.5);
    stepTimer -= dt;
    if (stepTimer <= 0) {
      stepTimer = player.riding ? 0.21 : 0.34;
      if (player.riding) sfx.gallop(); else sfx.step(!nearRoute(player.x, player.y, 40));
      if (onBridge(player.x, player.y) && Math.random() < 0.4) sfx.splash();
    }
    if (Math.random() < (player.riding ? 0.5 : 0.16)) {
      particles.push({ x: player.x + rand(-8, 8), y: player.y + 14, vx: rand(-16, 16), vy: rand(-26, -6),
        life: rand(0.3, 0.7), color: 'rgba(216,196,150,0.8)', r: rand(2, 4) });
    }
  }
  if (player.riding) { horse.x = player.x; horse.y = player.y + 4; horse.dir = player.dir; horse.walk = player.walk; }
  else horse.graze += dt;
  player.swing = Math.max(0, player.swing - dt);
  player.hurt = Math.max(0, player.hurt - dt);

  // --- pickups, discoveries, slimes
  for (const s of shards) {
    if (!s.got && dist2(player.x, player.y, s.x, s.y) < 46 ** 2) {
      s.got = true; game.shardsGot++;
      burst(s.x, s.y - 16, '#ffe9a8', 22, 150);
      floater(s.x, s.y - 44, `Star shard ${game.shardsGot}/12`);
      sfx.pickup();
      if (game.shardsGot === 12) toast('Every star shard found — the vale sparkles again!', 5);
    }
  }
  for (const l of LANDMARKS) {
    if (!game.discovered.has(l.name) && dist2(player.x, player.y, l.x, l.y) < 330 ** 2) {
      game.discovered.add(l.name);
      toast(`Discovered: ${l.name}`, 3.6);
      sfx.quest();
    }
  }
  for (const s of SLIMES) updateSlime(s, dt);

  // --- camera eases after the keeper, clamped to the valley
  const lookX = player.x + player.vx * 0.2, lookY = player.y - 30;
  game.camX = lerp(game.camX, clamp(lookX, W / 2 - 160, WORLD.w - W / 2 + 160), 1 - Math.exp(-dt * 4.2));
  game.camY = lerp(game.camY, clamp(lookY, H / 2 - 120, WORLD.h - H / 2 + 120), 1 - Math.exp(-dt * 4.2));
}

function wander(n, dt, speed, radius) {
  n.wait -= dt;
  if (n.wait <= 0) {
    n.tx = n.home[0] + rand(-radius, radius);
    n.ty = n.home[1] + rand(-radius * 0.6, radius * 0.6);
    n.wait = rand(2.5, 6);
  }
  const dx = n.tx - n.x, dy = n.ty - n.y, d = Math.hypot(dx, dy);
  if (d > 8) {
    const nx = n.x + (dx / d) * speed * dt, ny = n.y + (dy / d) * speed * dt;
    if (!inWater(nx, ny)) { n.x = nx; n.y = ny; }
    n.dir = dx < 0 ? -1 : 1; n.walk += dt * 7;
  }
}
function updateDeer(d, dt) {
  const pd = Math.hypot(player.x - d.x, player.y - d.y);
  d.flee = pd < 190 && game.mode === 'play' ? 1.4 : Math.max(0, d.flee - dt);
  if (d.flee > 0) {
    const a = Math.atan2(d.y - player.y, d.x - player.x);
    const nx = d.x + Math.cos(a) * 265 * dt, ny = d.y + Math.sin(a) * 265 * dt;
    if (!inWater(nx, ny)) { d.x = clamp(nx, 60, WORLD.w - 60); d.y = clamp(ny, 60, WORLD.h - 60); }
    d.dir = Math.cos(a) < 0 ? -1 : 1; d.walk += dt * 15;
    return;
  }
  if (!d.tx || Math.hypot(d.tx - d.x, d.ty - d.y) < 14) {
    d.tx = clamp(d.x + rand(-420, 420), 80, WORLD.w - 80);
    d.ty = clamp(d.y + rand(-300, 300), 80, WORLD.h - 80);
  }
  const dx = d.tx - d.x, dy = d.ty - d.y, len = Math.hypot(dx, dy) || 1;
  const nx = d.x + (dx / len) * 52 * dt, ny = d.y + (dy / len) * 52 * dt;
  if (!inWater(nx, ny)) { d.x = nx; d.y = ny; }
  d.dir = dx < 0 ? -1 : 1; d.walk += dt * 6;
}
function updateSlime(s, dt) {
  if (s.dead > 0) {
    s.dead -= dt;
    if (s.dead <= 0) { s.hp = 3; s.x = s.home[0]; s.y = s.home[1]; }
    return;
  }
  s.hop += dt * 5.2;
  s.hurt = Math.max(0, s.hurt - dt);
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.vx *= Math.exp(-dt * 6); s.vy *= Math.exp(-dt * 6);
  const pd = Math.hypot(player.x - s.x, player.y - s.y);
  if (pd < 330 && pd > 44) {
    const hopPulse = Math.max(0, Math.sin(s.hop)) ** 2;
    const a = Math.atan2(player.y - s.y, player.x - s.x);
    const nx = s.x + Math.cos(a) * 96 * hopPulse * dt;
    const ny = s.y + Math.sin(a) * 96 * hopPulse * dt;
    if (!inWater(nx, ny)) { s.x = nx; s.y = ny; }
  }
  if (pd < 46 && player.hurt <= 0 && !player.riding) {
    player.hp--; player.hurt = 0.9; game.shake = 0.35;
    sfx.hurt();
    burst(player.x, player.y - 26, '#ff8fa3', 14, 130);
    if (player.hp <= 0) {
      player.hp = player.maxHp; player.x = 820; player.y = 1400;
      toast('You wake by the village well, lantern still lit. The vale is kind.', 5);
    } else toast('A slime nips your ankle! Click or Space to swing.', 2.6);
  }
}

// ---------- rendering
function daylight() {
  // 0 at deep night, 1 at noon; dayT 0.25 is dawn, 0.75 is dusk.
  const s = Math.sin((game.dayT - 0.25) * Math.PI * 2);
  return clamp(0.5 + s * 0.72, 0, 1);
}
function mixColor(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',')})`;
}
function ellipse(x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.29); ctx.fill();
}
function shadow(x, y, rx) { ellipse(x, y, rx, rx * 0.34, 'rgba(24,36,24,0.28)'); }

function drawTerrain(camX, camY) {
  const day = daylight();
  const grad = ctx.createLinearGradient(0, -camY, 0, WORLD.h - camY);
  grad.addColorStop(0, mixColor('#2e4a3a', '#79b06a', day));
  grad.addColorStop(0.45, mixColor('#37543c', '#8fbf74', day));
  grad.addColorStop(1, mixColor('#2c4636', '#7cab63', day));
  ctx.fillStyle = grad;
  ctx.fillRect(-60, -60, WORLD.w + 120, WORLD.h + 120);
  // Meadow patches and tilled fields near the village.
  for (let i = 0; i < 26; i++) {
    const x = (i * 613) % WORLD.w, y = (i * 389) % WORLD.h;
    ellipse(x, y, 190 + (i % 5) * 46, 110 + (i % 3) * 34,
      i % 2 ? 'rgba(255,236,160,0.10)' : 'rgba(46,96,52,0.16)');
  }
  ctx.fillStyle = mixColor('#4a3a26', '#9a7a48', day);
  for (let r = 0; r < 4; r++) ctx.fillRect(360, 1760 + r * 46, 330, 34);
  ctx.fillStyle = 'rgba(255,220,140,0.35)';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 16; c++) ctx.fillRect(372 + c * 20, 1768 + r * 46, 3, 18);
  // Mountain rim along the north and west edges.
  for (let i = 0; i < 30; i++) {
    const x = i * 128 - 40, h = 120 + ((i * 71) % 90);
    mountain(x, 96, 150, h, day);
  }
  for (let i = 0; i < 20; i++) mountain(64, i * 140 + 60, 130, 105 + ((i * 53) % 80), day);
  // Routes: a wide pale track with a darker worn centre.
  for (const route of ROUTES) {
    for (const [width, color] of [[54, mixColor('#5c4c34', '#c9ab77', day)], [40, mixColor('#6b583c', '#dcc08d', day)]]) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      route.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.stroke();
    }
  }
  // River and lake with animated sparkle.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = mixColor('#1d3d55', '#4d94c4', day); ctx.lineWidth = 132;
  ctx.beginPath();
  RIVER.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.stroke();
  ctx.strokeStyle = mixColor('#27506e', '#6db3d9', day); ctx.lineWidth = 104;
  ctx.stroke();
  ellipse(LAKE.x, LAKE.y, LAKE.rx + 26, LAKE.ry + 22, mixColor('#8a7648', '#e3cf9d', day));
  ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, mixColor('#27506e', '#6db3d9', day));
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 46; i++) {
    const x = LAKE.x + Math.sin(i * 12.9 + game.time * 0.7) * LAKE.rx * 0.8;
    const y = LAKE.y + Math.cos(i * 7.7) * LAKE.ry * 0.78;
    const tw = 0.5 + 0.5 * Math.sin(game.time * 2.4 + i * 2.3);
    ctx.globalAlpha = tw * day;
    ctx.fillRect(x, y, 16, 2.4);
  }
  ctx.globalAlpha = 1;
  // The stone bridge.
  ctx.fillStyle = mixColor('#4c4c55', '#9a97a3', day);
  roundRect(BRIDGE.x - BRIDGE.w / 2, BRIDGE.y - BRIDGE.h / 2, BRIDGE.w, BRIDGE.h, 12); ctx.fill();
  ctx.fillStyle = mixColor('#5d5d68', '#b3b0bc', day);
  for (let i = 0; i < 7; i++) ctx.fillRect(BRIDGE.x - BRIDGE.w / 2 + 8 + i * 36, BRIDGE.y - BRIDGE.h / 2 + 8, 28, BRIDGE.h - 16);
  ctx.fillStyle = mixColor('#3e3e46', '#7e7c8a', day);
  ctx.fillRect(BRIDGE.x - BRIDGE.w / 2, BRIDGE.y - BRIDGE.h / 2 - 8, BRIDGE.w, 12);
  ctx.fillRect(BRIDGE.x - BRIDGE.w / 2, BRIDGE.y + BRIDGE.h / 2 - 4, BRIDGE.w, 12);
  // Grass tufts, flowers, reeds, fences.
  ctx.lineWidth = 2;
  for (const g of GRASS) {
    if (!onScreen(g.x, g.y, camX, camY, 30)) continue;
    const sway = Math.sin(game.time * 2 + g.p) * 2;
    ctx.strokeStyle = mixColor('#2c5a34', '#5d9c4e', day);
    ctx.beginPath();
    ctx.moveTo(g.x, g.y); ctx.lineTo(g.x - 4 + sway, g.y - 11 * g.s);
    ctx.moveTo(g.x + 4, g.y); ctx.lineTo(g.x + 7 + sway, g.y - 9 * g.s);
    ctx.stroke();
  }
  for (const f of FLOWERS) {
    if (!onScreen(f.x, f.y, camX, camY, 30)) continue;
    ctx.fillStyle = f.c;
    ctx.beginPath(); ctx.arc(f.x, f.y - 4 + Math.sin(game.time * 2 + f.p) * 1.2, 3.2, 0, 6.29); ctx.fill();
  }
  ctx.strokeStyle = mixColor('#33523a', '#6d9c5e', day);
  for (const r of REEDS) {
    if (!onScreen(r.x, r.y, camX, camY, 30)) continue;
    const sway = Math.sin(game.time * 1.7 + r.p) * 3;
    ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x + sway, r.y - 26); ctx.stroke();
  }
  ctx.fillStyle = mixColor('#4a3826', '#8a6a44', day);
  for (const f of FENCES) { ctx.fillRect(f.x, f.y - 22, 6, 26); ctx.fillRect(f.x - 2, f.y - 17, 44, 5); }
}
function mountain(x, y, w, h, day) {
  ctx.fillStyle = mixColor('#333c4c', '#7d8aa0', day);
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y - h); ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = mixColor('#5a6a80', '#aebdd2', day);
  ctx.beginPath();
  ctx.moveTo(x, y - h); ctx.lineTo(x + w / 2, y); ctx.lineTo(x + w * 0.08, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.16, y - h * 0.72); ctx.lineTo(x, y - h); ctx.lineTo(x + w * 0.16, y - h * 0.72);
  ctx.lineTo(x + w * 0.05, y - h * 0.8); ctx.lineTo(x - w * 0.05, y - h * 0.78); ctx.closePath(); ctx.fill();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function onScreen(x, y, camX, camY, pad) {
  return x > camX - W / 2 - pad && x < camX + W / 2 + pad && y > camY - H / 2 - pad && y < camY + H / 2 + pad;
}

function drawTree(t, day) {
  shadow(t.x, t.y + 4, 26 * t.s);
  ctx.fillStyle = '#5d4630';
  ctx.fillRect(t.x - 4 * t.s, t.y - 26 * t.s, 8 * t.s, 28 * t.s);
  if (t.pine) {
    const greens = ['#24513a', '#2c6247', '#37754f'];
    for (let i = 0; i < 3; i++) {
      const w = (56 - i * 13) * t.s, y = t.y - (26 + i * 30) * t.s;
      ctx.fillStyle = mixColor('#173526', greens[i], day);
      ctx.beginPath();
      ctx.moveTo(t.x - w / 2, y); ctx.lineTo(t.x, y - 52 * t.s); ctx.lineTo(t.x + w / 2, y);
      ctx.closePath(); ctx.fill();
    }
  } else {
    const sway = Math.sin(game.time * 1.3 + t.x * 0.01) * 2;
    const blobs = [[0, -64, 34], [-26, -48, 25], [26, -48, 25], [0, -42, 28]];
    for (const [ox, oy, r] of blobs) {
      ctx.fillStyle = mixColor('#24482c', t.tint > 0.75 ? '#c98a3c' : '#4e8f47', day);
      ctx.beginPath(); ctx.arc(t.x + ox * t.s + sway, t.y + oy * t.s, r * t.s, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,220,0.20)';
    ctx.beginPath(); ctx.arc(t.x - 10 * t.s + sway, t.y - 72 * t.s, 16 * t.s, 0, 6.29); ctx.fill();
  }
}
function drawHouse(h, day) {
  shadow(h.x, h.y + h.h / 2, h.w * 0.58);
  ctx.fillStyle = mixColor('#6b5a44', '#f0e2c4', day);
  ctx.fillRect(h.x - h.w / 2, h.y - h.h / 2, h.w, h.h);
  ctx.strokeStyle = 'rgba(90,64,40,0.55)'; ctx.lineWidth = 5;
  ctx.strokeRect(h.x - h.w / 2 + 3, h.y - h.h / 2 + 3, h.w - 6, h.h - 6);
  ctx.beginPath();
  ctx.moveTo(h.x - h.w / 2, h.y); ctx.lineTo(h.x + h.w / 2, h.y);
  ctx.moveTo(h.x, h.y - h.h / 2); ctx.lineTo(h.x, h.y + h.h / 2);
  ctx.stroke();
  // Roof with a warm ridge and a smoking chimney.
  ctx.fillStyle = h.roof;
  ctx.beginPath();
  ctx.moveTo(h.x - h.w / 2 - 14, h.y - h.h / 2 + 6);
  ctx.lineTo(h.x, h.y - h.h / 2 - 46);
  ctx.lineTo(h.x + h.w / 2 + 14, h.y - h.h / 2 + 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(h.x, h.y - h.h / 2 - 46);
  ctx.lineTo(h.x + h.w / 2 + 14, h.y - h.h / 2 + 6);
  ctx.lineTo(h.x + 10, h.y - h.h / 2 + 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7a7a84';
  ctx.fillRect(h.x + h.w / 4, h.y - h.h / 2 - 44, 13, 30);
  ctx.fillStyle = 'rgba(240,240,245,0.55)';
  for (let i = 0; i < 3; i++) {
    const ph = (game.time * 0.24 + i / 3 + h.x * 0.001) % 1;
    ctx.globalAlpha = (1 - ph) * 0.5;
    ctx.beginPath(); ctx.arc(h.x + h.w / 4 + 7 + ph * 22, h.y - h.h / 2 - 50 - ph * 44, 6 + ph * 11, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Door and windows that glow after dark.
  ctx.fillStyle = '#6b4a2e';
  roundRect(h.x - 11, h.y + h.h / 2 - 38, 22, 38, 8); ctx.fill();
  const glow = 1 - day;
  for (const wx of [h.x - h.w / 2 + 16, h.x + h.w / 2 - 32]) {
    ctx.fillStyle = glow > 0.35 ? '#ffd76e' : '#a8c8d8';
    ctx.fillRect(wx, h.y - 12, 16, 18);
    if (glow > 0.35) {
      const g = ctx.createRadialGradient(wx + 8, h.y - 3, 2, wx + 8, h.y - 3, 46);
      g.addColorStop(0, 'rgba(255,205,90,0.4)'); g.addColorStop(1, 'rgba(255,205,90,0)');
      ctx.fillStyle = g; ctx.fillRect(wx - 38, h.y - 49, 92, 92);
    }
  }
}
function drawBeacon(b, day) {
  shadow(b.x, b.y + 6, 34);
  ctx.fillStyle = mixColor('#3d3d46', '#8d8a96', day);
  ctx.beginPath();
  ctx.moveTo(b.x - 24, b.y); ctx.lineTo(b.x - 14, b.y - 104); ctx.lineTo(b.x + 14, b.y - 104); ctx.lineTo(b.x + 24, b.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = mixColor('#4c4c58', '#a5a2b0', day);
  for (let i = 0; i < 4; i++) ctx.fillRect(b.x - 20 + i * 2, b.y - 26 - i * 22, 40 - i * 4, 5);
  // Brazier bowl.
  ctx.fillStyle = '#3a3a42';
  ctx.beginPath(); ctx.ellipse(b.x, b.y - 108, 26, 9, 0, 0, 6.29); ctx.fill();
  if (b.lit) {
    const flick = Math.sin(game.time * 11 + b.x) * 4;
    const flame = ctx.createRadialGradient(b.x, b.y - 128, 2, b.x, b.y - 128, 52);
    flame.addColorStop(0, 'rgba(255,240,180,0.95)');
    flame.addColorStop(0.4, 'rgba(255,170,60,0.8)');
    flame.addColorStop(1, 'rgba(255,110,30,0)');
    ctx.fillStyle = flame;
    ctx.beginPath(); ctx.ellipse(b.x, b.y - 126 + flick * 0.4, 24, 38 + flick, 0, 0, 6.29); ctx.fill();
    const halo = ctx.createRadialGradient(b.x, b.y - 120, 10, b.x, b.y - 120, 240);
    halo.addColorStop(0, `rgba(255,190,80,${0.34 * (1 - day) + 0.1})`);
    halo.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(b.x, b.y - 120, 240, 0, 6.29); ctx.fill();
    if (Math.random() < 0.3) {
      particles.push({ x: b.x + rand(-10, 10), y: b.y - 130, vx: rand(-14, 14), vy: rand(-90, -50),
        life: rand(0.5, 1.1), color: '#ffcf7a', r: rand(1.6, 3) });
    }
  } else {
    // A cold beacon still calls to you: a soft pulsing ring.
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 2.6 + b.x * 0.01);
    ctx.strokeStyle = `rgba(255,215,110,${0.35 + pulse * 0.4})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, 44 + pulse * 10, 15 + pulse * 4, 0, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('E — relight', b.x, b.y - 132 + Math.sin(game.time * 2.6) * 4);
  }
}
function drawLandmark(l, day) {
  const { x, y } = l;
  if (l.kind === 'tower') {
    shadow(x, y + 8, 52);
    ctx.fillStyle = mixColor('#4a4a58', '#b8b4c4', day);
    ctx.beginPath();
    ctx.moveTo(x - 42, y); ctx.lineTo(x - 30, y - 240); ctx.lineTo(x + 30, y - 240); ctx.lineTo(x + 42, y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8c4a5e';
    ctx.beginPath(); ctx.moveTo(x - 46, y - 236); ctx.lineTo(x, y - 322); ctx.lineTo(x + 46, y - 236); ctx.closePath(); ctx.fill();
    ctx.fillStyle = day < 0.6 ? '#ffd76e' : '#a8c8d8';
    for (let i = 0; i < 4; i++) ctx.fillRect(x - 8, y - 210 + i * 46, 16, 22);
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath(); ctx.arc(x, y - 330, 8, 0, 6.29); ctx.fill();
  } else if (l.kind === 'mill') {
    shadow(x, y + 8, 56);
    ctx.fillStyle = mixColor('#5d4c36', '#e8d8b8', day);
    ctx.beginPath();
    ctx.moveTo(x - 46, y); ctx.lineTo(x - 30, y - 170); ctx.lineTo(x + 30, y - 170); ctx.lineTo(x + 46, y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7d5a3c';
    ctx.beginPath(); ctx.moveTo(x - 40, y - 166); ctx.lineTo(x, y - 216); ctx.lineTo(x + 40, y - 166); ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.translate(x, y - 168); ctx.rotate(game.time * 0.55);
    ctx.fillStyle = 'rgba(245,238,220,0.92)';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(13, -104); ctx.lineTo(-13, -104); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#5d4630'; ctx.beginPath(); ctx.arc(x, y - 168, 9, 0, 6.29); ctx.fill();
  } else if (l.kind === 'stones') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28, sx = x + Math.cos(a) * 108, sy = y + Math.sin(a) * 58;
      shadow(sx, sy + 4, 20);
      ctx.fillStyle = mixColor('#3e4652', '#98a4b4', day);
      roundRect(sx - 13, sy - 64 - (i % 3) * 10, 26, 68 + (i % 3) * 10, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(sx - 13, sy - 64 - (i % 3) * 10, 8, 60);
    }
    const glow = 0.5 + 0.5 * Math.sin(game.time * 1.8);
    ctx.strokeStyle = `rgba(150,220,255,${0.25 + glow * 0.3})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y, 108, 58, 0, 0, 6.29); ctx.stroke();
  } else if (l.kind === 'cave') {
    shadow(x, y + 10, 96);
    ctx.fillStyle = mixColor('#2e3440', '#6d7a8c', day);
    ctx.beginPath();
    ctx.moveTo(x - 120, y + 10); ctx.quadraticCurveTo(x - 90, y - 150, x, y - 168);
    ctx.quadraticCurveTo(x + 100, y - 150, x + 124, y + 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#141a24';
    ctx.beginPath(); ctx.ellipse(x, y - 34, 46, 62, 0, Math.PI, 0); ctx.lineTo(x + 46, y + 8); ctx.lineTo(x - 46, y + 8); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 7; i++) {
      const cx = x - 90 + i * 30, cy = y - 6 - (i % 3) * 8;
      ctx.fillStyle = i % 2 ? '#9adcf5' : '#c4a8f0';
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(game.time * 3 + i * 2);
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy); ctx.lineTo(cx, cy - 34 - (i % 3) * 12); ctx.lineTo(cx + 7, cy);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (l.kind === 'ruins') {
    for (let i = 0; i < 6; i++) {
      const cx = x - 110 + i * 44, h = 58 + ((i * 37) % 66);
      shadow(cx, y + 6, 20);
      ctx.fillStyle = mixColor('#45424e', '#aaa4b4', day);
      ctx.fillRect(cx - 13, y - h, 26, h);
      ctx.fillRect(cx - 18, y - h - 10, 36, 12);
    }
    ctx.fillStyle = mixColor('#3c3a44', '#948e9e', day);
    ctx.fillRect(x - 128, y - 138, 150, 14);
  } else if (l.kind === 'harbor') {
    ctx.fillStyle = mixColor('#4a3826', '#8a6a44', day);
    ctx.fillRect(x - 30, y + 40, 250, 22);
    for (let i = 0; i < 6; i++) ctx.fillRect(x - 16 + i * 46, y + 58, 9, 30);
    for (const [bx, by, c] of [[x + 70, y + 108, '#b0543c'], [x + 180, y + 96, '#3c7a8c']]) {
      const bob = Math.sin(game.time * 1.6 + bx) * 3;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(bx - 46, by + bob); ctx.lineTo(bx + 46, by + bob); ctx.lineTo(bx + 30, by + 22 + bob); ctx.lineTo(bx - 30, by + 22 + bob);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d4630'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(bx, by + bob); ctx.lineTo(bx, by - 66 + bob); ctx.stroke();
      ctx.fillStyle = 'rgba(250,246,235,0.95)';
      ctx.beginPath();
      ctx.moveTo(bx + 3, by - 62 + bob); ctx.lineTo(bx + 3, by - 6 + bob); ctx.lineTo(bx + 36, by - 8 + bob);
      ctx.closePath(); ctx.fill();
    }
  }
  if (game.discovered.has(l.name) && l.kind !== 'village' && l.kind !== 'lake') {
    ctx.font = '600 14px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,28,24,0.55)';
    const w = ctx.measureText(l.name).width + 18;
    roundRect(x - w / 2, y + 16, w, 22, 11); ctx.fill();
    ctx.fillStyle = '#f5ecd8';
    ctx.fillText(l.name, x, y + 31);
  }
}

function drawPerson(x, y, dir, walk, colors, scale = 1, lantern = false) {
  const bob = Math.abs(Math.sin(walk)) * 3;
  shadow(x, y + 4, 17 * scale);
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(dir * scale, scale);
  // Legs and boots.
  ctx.strokeStyle = '#4a3b2c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  const legSwing = Math.sin(walk) * 9;
  ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(legSwing, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(-legSwing, 0); ctx.stroke();
  // Cloak / tunic with a belt.
  ctx.fillStyle = colors.body;
  ctx.beginPath();
  ctx.moveTo(-11, -14); ctx.quadraticCurveTo(-14, -40, -8, -50);
  ctx.lineTo(9, -50); ctx.quadraticCurveTo(14, -38, 11, -14);
  ctx.quadraticCurveTo(0, -8, -11, -14); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-11, -26, 22, 5);
  ctx.fillStyle = '#f2c14e'; ctx.fillRect(-3, -26, 6, 5);
  // Arm, and the keeper's lantern swinging at the end of it.
  const armSwing = Math.sin(walk) * 6;
  ctx.strokeStyle = colors.body; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(6, -44); ctx.lineTo(13 + armSwing * 0.4, -28); ctx.stroke();
  if (lantern) {
    const lx = 15 + armSwing * 0.4, ly = -22 + Math.sin(game.time * 3.2) * 2;
    const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 66);
    glow.addColorStop(0, 'rgba(255,214,110,0.75)');
    glow.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lx, ly, 66, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3a3a42'; ctx.fillRect(lx - 5, ly - 8, 10, 14);
    ctx.fillStyle = '#ffd76e'; ctx.fillRect(lx - 3, ly - 5, 6, 8);
  }
  // Head, hair or hat, and a friendly face.
  ctx.fillStyle = colors.skin || '#eec39a';
  ctx.beginPath(); ctx.arc(1, -60, 11, 0, 6.29); ctx.fill();
  if (colors.hat) {
    ctx.fillStyle = colors.hat;
    ctx.beginPath(); ctx.ellipse(1, -67, 15, 5, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(1, -68, 9, Math.PI, 0); ctx.fill();
  } else {
    ctx.fillStyle = colors.hair || '#4a3220';
    ctx.beginPath(); ctx.arc(0, -63, 11, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.fillRect(-11, -64, 5, 16);
  }
  ctx.fillStyle = '#2c2118';
  ctx.beginPath(); ctx.arc(5, -60, 1.7, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#2c2118'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(5, -55, 3.4, 0.2, 2.2); ctx.stroke();
  ctx.restore();
}
function drawHorse(x, y, dir, walk, rider) {
  shadow(x, y + 6, 44);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  const gallop = Math.sin(walk);
  ctx.strokeStyle = '#6b4a30'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const [ox, phase] of [[-26, 0], [-18, 0.5], [24, Math.PI], [32, Math.PI + 0.5]]) {
    const swing = rider ? Math.sin(walk + phase) * 15 : Math.sin(walk * 0.4 + phase) * 4;
    ctx.beginPath(); ctx.moveTo(ox, -26); ctx.lineTo(ox + swing, 2); ctx.stroke();
  }
  // Body, neck, head, mane and tail.
  ctx.fillStyle = '#8a5f3c';
  ctx.beginPath(); ctx.ellipse(0, -38, 46, 21, 0, 0, 6.29); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(30, -48); ctx.quadraticCurveTo(52, -78, 66, -80);
  ctx.lineTo(84, -66); ctx.quadraticCurveTo(70, -54, 52, -52);
  ctx.quadraticCurveTo(44, -34, 34, -30); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d3f26';
  ctx.beginPath();
  ctx.moveTo(34, -52); ctx.quadraticCurveTo(50, -84, 62, -86);
  ctx.quadraticCurveTo(52, -64, 46, -44); ctx.closePath(); ctx.fill();
  const tailSway = Math.sin(game.time * 2.4) * 6;
  ctx.strokeStyle = '#5d3f26'; ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-44, -46);
  ctx.quadraticCurveTo(-58, -26, -52 + tailSway, -4);
  ctx.stroke();
  ctx.fillStyle = '#2c2118';
  ctx.beginPath(); ctx.arc(70, -72, 2.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(82, -63, 2, 0, 6.29); ctx.fill();
  // Saddle blanket in valley red.
  ctx.fillStyle = '#a23c34';
  roundRect(-18, -60, 38, 24, 5); ctx.fill();
  ctx.fillStyle = '#f2c14e'; ctx.fillRect(-18, -42, 38, 4);
  ctx.restore();
  if (!rider && Math.hypot(player.x - x, player.y - y) < 120) {
    ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d8';
    ctx.fillText('E — ride Bramble', x, y - 104 + Math.sin(game.time * 2.6) * 3);
  }
}
function drawDeer(d) {
  shadow(d.x, d.y + 4, 26);
  ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.dir, 1);
  const bound = d.flee > 0 ? Math.abs(Math.sin(d.walk)) * 9 : 0;
  ctx.translate(0, -bound);
  ctx.strokeStyle = '#8a6a4c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const [ox, ph] of [[-16, 0], [16, Math.PI]]) {
    const s = Math.sin(d.walk + ph) * (d.flee > 0 ? 13 : 6);
    ctx.beginPath(); ctx.moveTo(ox, -20); ctx.lineTo(ox + s, 0); ctx.stroke();
  }
  ctx.fillStyle = '#a87e56';
  ctx.beginPath(); ctx.ellipse(0, -30, 28, 15, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,244,220,0.75)';
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(-14 + i * 7, -34 + (i % 2) * 7, 2.6, 0, 6.29); ctx.fill(); }
  ctx.strokeStyle = '#a87e56'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(20, -38); ctx.lineTo(32, -56); ctx.stroke();
  ctx.fillStyle = '#b98d60';
  ctx.beginPath(); ctx.ellipse(38, -58, 11, 7, 0.4, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#7a5c3e'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(32, -64); ctx.lineTo(26, -82); ctx.moveTo(29, -74); ctx.lineTo(20, -78);
  ctx.moveTo(38, -64); ctx.lineTo(38, -84); ctx.moveTo(38, -76); ctx.lineTo(46, -82);
  ctx.stroke();
  ctx.fillStyle = '#2c2118';
  ctx.beginPath(); ctx.arc(42, -59, 2, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawSlime(s) {
  if (s.dead > 0 || s.hp <= 0) return;
  const squash = 1 + Math.sin(s.hop) * 0.22;
  shadow(s.x, s.y + 4, 24);
  ctx.save(); ctx.translate(s.x, s.y); ctx.scale(2 - squash > 1.25 ? 1.25 : 2 - squash, squash);
  const body = ctx.createRadialGradient(-8, -34, 4, 0, -18, 34);
  body.addColorStop(0, s.hurt > 0 ? '#d8ffd0' : '#a8e88a');
  body.addColorStop(1, s.hurt > 0 ? '#7ac46a' : '#4e9c46');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, -16, 27, 21, 0, Math.PI, 0); ctx.lineTo(27, 0); ctx.lineTo(-27, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-10, -28, 8, 5, -0.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#23401e';
  const look = clamp((player.x - s.x) / 60, -3, 3);
  ctx.beginPath(); ctx.arc(-8 + look, -20, 3.2, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(8 + look, -20, 3.2, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#23401e'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(look, -12, 5, 0.3, Math.PI - 0.3); ctx.stroke();
  ctx.restore();
  if (s.hp < 3) {
    ctx.fillStyle = 'rgba(20,28,24,0.6)'; ctx.fillRect(s.x - 20, s.y - 52, 40, 6);
    ctx.fillStyle = '#8fe388'; ctx.fillRect(s.x - 19, s.y - 51, 38 * (s.hp / 3), 4);
  }
}
function drawShard(s) {
  if (s.got) return;
  const bob = Math.sin(game.time * 2.6 + s.p) * 6;
  const glow = ctx.createRadialGradient(s.x, s.y - 26 + bob, 2, s.x, s.y - 26 + bob, 52);
  glow.addColorStop(0, 'rgba(255,233,168,0.8)');
  glow.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(s.x, s.y - 26 + bob, 52, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(s.x, s.y - 26 + bob);
  ctx.rotate(Math.sin(game.time * 1.8 + s.p) * 0.35);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.28 - Math.PI / 2, r = i % 2 ? 8 : 19;
    i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff8e0';
  ctx.beginPath(); ctx.arc(-4, -5, 4, 0, 6.29); ctx.fill();
  ctx.restore();
}

function drawWorld() {
  const shakeX = game.shake > 0 ? rand(-1, 1) * game.shake * 14 : 0;
  const shakeY = game.shake > 0 ? rand(-1, 1) * game.shake * 10 : 0;
  const camX = game.camX + shakeX, camY = game.camY + shakeY;
  const day = daylight();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = mixColor('#16222e', '#a8d4e8', day);
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2 - camX, H / 2 - camY);
  drawTerrain(camX, camY);
  // Y-sorted draw list so the keeper walks behind roofs and tree crowns.
  const drawables = [];
  for (const t of TREES) if (onScreen(t.x, t.y, camX, camY, 160)) drawables.push({ y: t.y, f: () => drawTree(t, day) });
  for (const r of ROCKS) if (onScreen(r.x, r.y, camX, camY, 120)) drawables.push({ y: r.y, f: () => {
    shadow(r.x, r.y + 3, 22 * r.s);
    ctx.fillStyle = mixColor('#39424e', '#8d99a8', day);
    ctx.beginPath();
    ctx.moveTo(r.x - 24 * r.s, r.y); ctx.lineTo(r.x - 10 * r.s, r.y - 26 * r.s);
    ctx.lineTo(r.x + 12 * r.s, r.y - 32 * r.s); ctx.lineTo(r.x + 25 * r.s, r.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.moveTo(r.x - 10 * r.s, r.y - 26 * r.s); ctx.lineTo(r.x + 12 * r.s, r.y - 32 * r.s); ctx.lineTo(r.x + 4 * r.s, r.y - 8 * r.s);
    ctx.closePath(); ctx.fill();
  } });
  for (const h of HOUSES) drawables.push({ y: h.y + h.h / 2, f: () => drawHouse(h, day) });
  for (const l of LANDMARKS) drawables.push({ y: l.y + 10, f: () => drawLandmark(l, day) });
  for (const b of BEACONS) drawables.push({ y: b.y, f: () => drawBeacon(b, day) });
  for (const s of shards) drawables.push({ y: s.y, f: () => drawShard(s) });
  for (const n of NPCS) drawables.push({ y: n.y, f: () => {
    drawPerson(n.x, n.y, n.dir, n.walk, { body: n.color, hat: n.hat });
    ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,28,24,0.5)';
    const w = ctx.measureText(n.name).width + 14;
    roundRect(n.x - w / 2, n.y - 104, w, 19, 9); ctx.fill();
    ctx.fillStyle = '#f5ecd8'; ctx.fillText(n.name, n.x, n.y - 90);
    if (Math.hypot(player.x - n.x, player.y - n.y) < 110 && game.mode === 'play') {
      ctx.fillStyle = '#ffe9a8'; ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText('E — talk', n.x, n.y - 114 + Math.sin(game.time * 2.6) * 3);
    }
  } });
  for (const d of DEER) drawables.push({ y: d.y, f: () => drawDeer(d) });
  for (const s of SLIMES) drawables.push({ y: s.y, f: () => drawSlime(s) });
  drawables.push({ y: horse.y, f: () => drawHorse(horse.x, horse.y, horse.dir, horse.walk, player.riding) });
  drawables.push({ y: player.y + (player.riding ? 2 : 0), f: drawPlayer });
  drawables.sort((a, b) => a.y - b.y).forEach(d => d.f());
  // Particles and floating words.
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '700 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = 'rgba(20,28,24,0.65)';
    ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  // Birds crossing the sky.
  ctx.strokeStyle = 'rgba(30,40,50,0.75)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of BIRDS) {
    if (!onScreen(b.x, b.y, camX, camY, 60)) continue;
    const flap = Math.sin(game.time * 9 + b.p) * 6;
    ctx.beginPath();
    ctx.moveTo(b.x - 11, b.y + flap);
    ctx.quadraticCurveTo(b.x - 4, b.y - 4, b.x, b.y);
    ctx.quadraticCurveTo(b.x + 4, b.y - 4, b.x + 11, b.y + flap);
    ctx.stroke();
  }
  ctx.restore();
  drawAtmosphere(day);
}
function drawPlayer() {
  const blink = player.hurt > 0 && Math.floor(game.time * 14) % 2 === 0;
  if (blink) ctx.globalAlpha = 0.45;
  const baseY = player.riding ? player.y - 34 : player.y;
  drawPerson(player.x, baseY, player.dir, player.riding ? 0 : player.walk,
    { body: '#2e6b5e', hair: '#3a2818' }, 1.06, true);
  // The keeper's short sword, swung in an arc toward the facing.
  if (player.swing > 0) {
    const t = 1 - player.swing / 0.28;
    const a = player.face + lerp(-1.5, 1.1, t);
    ctx.strokeStyle = 'rgba(230,240,250,0.9)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(player.x + Math.cos(a) * 26, baseY - 38 + Math.sin(a) * 26);
    ctx.lineTo(player.x + Math.cos(a) * 66, baseY - 38 + Math.sin(a) * 66);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.4 * (1 - t)})`; ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(player.x, baseY - 38, 52, player.face - 1.4, a);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawAtmosphere(day) {
  // Dusk and night wash, dawn blush, rain streaks, fireflies, vignette.
  const night = 1 - day;
  if (night > 0.03) {
    ctx.fillStyle = `rgba(16,24,54,${night * 0.42})`;
    ctx.fillRect(0, 0, W, H);
  }
  const dawn = Math.exp(-((game.dayT - 0.27) ** 2) / 0.0012) + Math.exp(-((game.dayT - 0.73) ** 2) / 0.0012);
  if (dawn > 0.05) {
    ctx.fillStyle = `rgba(255,150,80,${dawn * 0.13})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (night > 0.45) {
    ctx.fillStyle = '#ffeeb0';
    for (const f of fireflies) {
      const x = f.x - game.camX + W / 2 + Math.sin(game.time * 0.9 + f.p) * 26;
      const y = f.y - game.camY + H / 2 + Math.cos(game.time * 1.2 + f.p) * 18;
      if (x < -10 || x > W + 10 || y < -10 || y > H + 10) continue;
      ctx.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(game.time * 2 + f.p))) * night;
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (game.rain > 0.03) {
    ctx.strokeStyle = `rgba(190,220,245,${0.4 * game.rain})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const off = (game.time * 620) % 90;
    for (let i = 0; i < 130; i++) {
      const x = ((i * 173) % (W + 120)) - 60 + off * 0.24;
      const y = ((i * 271 + off * 3) % (H + 90)) - 45;
      ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 19);
    }
    ctx.stroke();
    ctx.fillStyle = `rgba(70,90,110,${0.16 * game.rain})`;
    ctx.fillRect(0, 0, W, H);
  }
  const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(10,16,20,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

// ---------- HUD, minimap, big map, title
function panel(x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(18,28,30,${alpha})`;
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,168,0.35)'; ctx.lineWidth = 1.6;
  roundRect(x, y, w, h, 14); ctx.stroke();
}
function heart(x, y, filled) {
  ctx.fillStyle = filled ? '#ef5d74' : 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(x, y + 7);
  ctx.bezierCurveTo(x - 11, y - 4, x - 5, y - 13, x, y - 6);
  ctx.bezierCurveTo(x + 5, y - 13, x + 11, y - 4, x, y + 7);
  ctx.fill();
}
function clockLabel() {
  const hours = (game.dayT * 24 + 6) % 24;
  const h = Math.floor(hours), m = Math.floor((hours - h) * 60);
  const name = hours < 5 ? 'Deep night' : hours < 7.5 ? 'Dawn' : hours < 12 ? 'Morning'
    : hours < 17 ? 'Afternoon' : hours < 19.5 ? 'Dusk' : 'Night';
  return `${name} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function drawHUD() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // Hearts, stamina, and the day dial.
  panel(16, 16, 238, 74);
  for (let i = 0; i < player.maxHp; i++) heart(42 + i * 27, 42, i < player.hp);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  roundRect(28, 60, 150, 9, 4); ctx.fill();
  ctx.fillStyle = '#8fe388';
  roundRect(28, 60, 150 * player.stamina, 9, 4); ctx.fill();
  const sunA = (game.dayT - 0.25) * Math.PI * 2;
  ctx.strokeStyle = 'rgba(255,233,168,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(216, 44, 17, 0, 6.29); ctx.stroke();
  ctx.fillStyle = daylight() > 0.35 ? '#ffd76e' : '#dfe8f5';
  ctx.beginPath();
  ctx.arc(216 + Math.cos(sunA) * 17, 44 - Math.sin(sunA) * 17, 5.5, 0, 6.29); ctx.fill();
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#f5ecd8';
  ctx.fillText(clockLabel(), 216, 82);
  // Quest tracker.
  const obj = objective();
  ctx.font = '700 16px system-ui, sans-serif';
  const ow = Math.min(560, ctx.measureText(obj).width + 120);
  panel(W / 2 - ow / 2, 16, ow, 64);
  ctx.fillStyle = '#ffd76e'; ctx.textAlign = 'center';
  ctx.fillText('✦ ' + obj, W / 2, 43);
  ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = '#e8dfc8';
  ctx.fillText(`Beacons ${game.beaconsLit}/5   ·   Star shards ${game.shardsGot}/12   ·   Slimes splatted ${game.slimesDown}`, W / 2, 66);
  // Controls hint, bottom left.
  ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'left';
  const hint = player.riding
    ? 'WASD ride · Shift gallop · E dismount · Tab map · P pause'
    : 'WASD / hold mouse move · Shift sprint · E talk / ride / relight · Click swing · Tab map';
  panel(16, H - 46, ctx.measureText(hint).width + 28, 32, 0.5);
  ctx.fillStyle = '#e8dfc8';
  ctx.fillText(hint, 30, H - 25);
  drawMinimap();
  // Objective arrow at the screen edge when the target is far away.
  const t = targetPoint();
  const dx = t.x - player.x, dy = t.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d > 420) {
    const a = Math.atan2(dy, dx);
    const ax = W / 2 + Math.cos(a) * (Math.min(W, H) / 2 - 64);
    const ay = Math.max(128, H / 2 + Math.sin(a) * (Math.min(W, H) / 2 - 64));
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
    ctx.fillStyle = `rgba(255,215,110,${0.7 + 0.3 * Math.sin(game.time * 4)})`;
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-9, -10); ctx.lineTo(-4, 0); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`${t.label} · ${Math.round(d / 10)}m`, ax, ay + 28);
  }
  if (game.toastT > 0) {
    ctx.font = '700 17px system-ui, sans-serif';
    const tw = ctx.measureText(game.toast).width + 44;
    ctx.globalAlpha = clamp(game.toastT, 0, 1);
    panel(W / 2 - tw / 2, H - 104, tw, 42, 0.72);
    ctx.fillStyle = '#fff3d8'; ctx.textAlign = 'center';
    ctx.fillText(game.toast, W / 2, H - 77);
    ctx.globalAlpha = 1;
  }
  if (game.dialogue) drawDialogue();
  if (game.mapOpen) drawBigMap();
  if (game.paused) {
    ctx.fillStyle = 'rgba(10,16,22,0.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff3d8'; ctx.textAlign = 'center';
    ctx.font = '800 44px Georgia, serif';
    ctx.fillText('Paused', W / 2, H / 2 - 12);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText('P resume · Tab map · R restart the day · N sound', W / 2, H / 2 + 26);
  }
  if (game.won) {
    ctx.font = '800 21px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd76e';
    ctx.fillText('✦ The valley is lit again ✦', W / 2, 112);
  }
}
function drawDialogue() {
  const { npc, index } = game.dialogue;
  const w = Math.min(680, W - 60), x = W / 2 - w / 2, y = H - 196;
  panel(x, y, w, 112, 0.82);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76e'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(npc.name, x + 24, y + 34);
  ctx.fillStyle = '#f8f1de'; ctx.font = '500 17px Georgia, serif';
  wrapText(npc.lines[index], x + 24, y + 64, w - 48, 23);
  ctx.fillStyle = '#cbbf9f'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText(index < npc.lines.length - 1 ? 'E — next' : 'E — close', x + w - 20, y + 98);
}
function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line, x, y); y += lineH; line = '';
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), x, y);
}
function mapPoint(x, y, box) {
  return [box.x + (x / WORLD.w) * box.w, box.y + (y / WORLD.h) * box.h];
}
function drawMapInto(box, labels) {
  ctx.fillStyle = '#7cab63';
  roundRect(box.x, box.y, box.w, box.h, 12); ctx.fill();
  ctx.save();
  roundRect(box.x, box.y, box.w, box.h, 12); ctx.clip();
  ctx.fillStyle = '#5d8f57';
  ctx.fillRect(box.x, box.y, box.w * 0.42, box.h * 0.42);
  ctx.strokeStyle = '#6db3d9'; ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, box.w * 0.028);
  ctx.beginPath();
  RIVER.forEach((p, i) => {
    const [x, y] = mapPoint(p.x, p.y, box);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
  const [lx, ly] = mapPoint(LAKE.x, LAKE.y, box);
  ellipse(lx, ly, LAKE.rx / WORLD.w * box.w, LAKE.ry / WORLD.h * box.h, '#6db3d9');
  ctx.strokeStyle = '#dcc08d'; ctx.lineWidth = Math.max(2, box.w * 0.011);
  for (const route of ROUTES) {
    ctx.beginPath();
    route.forEach((p, i) => {
      const [x, y] = mapPoint(p.x, p.y, box);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
  // Route line from the keeper to the current objective.
  const t = targetPoint();
  const [px, py] = mapPoint(player.x, player.y, box);
  const [tx, ty] = mapPoint(t.x, t.y, box);
  ctx.strokeStyle = 'rgba(255,215,110,0.95)';
  ctx.lineWidth = Math.max(2, box.w * 0.006);
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -game.time * 26;
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
  ctx.setLineDash([]);
  for (const b of BEACONS) {
    const [x, y] = mapPoint(b.x, b.y, box);
    ctx.fillStyle = b.lit ? '#ffb63e' : '#5a5a66';
    ctx.beginPath(); ctx.arc(x, y, Math.max(4, box.w * 0.011), 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#fff3d8'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  for (const s of shards) {
    if (s.got) continue;
    const [x, y] = mapPoint(s.x, s.y, box);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y, Math.max(2.4, box.w * 0.005), 0, 6.29); ctx.fill();
  }
  for (const l of LANDMARKS) {
    if (!game.discovered.has(l.name) && !labels) continue;
    const [x, y] = mapPoint(l.x, l.y, box);
    ctx.fillStyle = '#fff8e8';
    ctx.beginPath(); ctx.arc(x, y, Math.max(3, box.w * 0.007), 0, 6.29); ctx.fill();
    if (labels) {
      ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(24,38,28,0.85)';
      ctx.fillText(l.name, x + 1, y - 9 + 1);
      ctx.fillStyle = game.discovered.has(l.name) ? '#fff8e8' : 'rgba(255,248,232,0.55)';
      ctx.fillText(game.discovered.has(l.name) ? l.name : '?', x, y - 9);
    }
  }
  const [hx, hy] = mapPoint(horse.x, horse.y, box);
  ctx.fillStyle = '#a23c34';
  ctx.beginPath(); ctx.arc(hx, hy, Math.max(3.4, box.w * 0.008), 0, 6.29); ctx.fill();
  // The keeper, as a white arrow.
  ctx.save(); ctx.translate(px, py); ctx.rotate(player.face);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,233,168,0.6)'; ctx.lineWidth = 2;
  roundRect(box.x, box.y, box.w, box.h, 12); ctx.stroke();
}
function drawMinimap() {
  const size = 178;
  const box = { x: W - size - 16, y: 16, w: size, h: size * WORLD.h / WORLD.w };
  panel(box.x - 8, box.y - 8, box.w + 16, box.h + 34, 0.55);
  drawMapInto(box, false);
  ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#f5ecd8';
  ctx.fillText('Lantern Vale · Tab for map', box.x + box.w / 2, box.y + box.h + 20);
}
function drawBigMap() {
  ctx.fillStyle = 'rgba(10,16,22,0.66)'; ctx.fillRect(0, 0, W, H);
  const w = Math.min(W - 90, (H - 170) * WORLD.w / WORLD.h);
  const box = { x: W / 2 - w / 2, y: 84, w, h: w * WORLD.h / WORLD.w };
  panel(box.x - 16, box.y - 52, box.w + 32, box.h + 104, 0.8);
  ctx.fillStyle = '#fff3d8'; ctx.textAlign = 'center';
  ctx.font = '800 30px Georgia, serif';
  ctx.fillText('Lantern Vale', W / 2, box.y - 16);
  drawMapInto(box, true);
  ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#e8dfc8';
  ctx.fillText(`✦ ${objective()}   ·   dashed line is your route   ·   Tab / Esc to close`, W / 2, box.y + box.h + 34);
}
function drawTitle() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(14,24,38,0.18)');
  grad.addColorStop(0.55, 'rgba(14,24,38,0.05)');
  grad.addColorStop(1, 'rgba(14,24,38,0.62)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(20,30,26,0.55)';
  ctx.font = '800 84px Georgia, serif';
  ctx.fillText('Lantern Vale', W / 2 + 3, H * 0.3 + 3);
  ctx.fillStyle = '#fff3d8';
  ctx.fillText('Lantern Vale', W / 2, H * 0.3);
  ctx.font = 'italic 600 21px Georgia, serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('An open valley, five cold beacons, and one keeper with a lantern.', W / 2, H * 0.3 + 42);
  const lines = [
    'Roam anywhere — village, river, forest, lake, ruins, harbor.',
    'WASD or hold mouse to move · Shift sprint · E talk, ride, relight',
    'Click / Space swing · Tab map · P pause · N sound',
  ];
  ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#f5ecd8';
  lines.forEach((line, i) => ctx.fillText(line, W / 2, H * 0.68 + i * 26));
  const pulse = 0.72 + 0.28 * Math.sin(game.time * 3.4);
  ctx.globalAlpha = pulse;
  ctx.font = '800 24px system-ui, sans-serif'; ctx.fillStyle = '#ffd76e';
  ctx.fillText('Press Enter or click to begin', W / 2, H * 0.68 + 104);
  ctx.globalAlpha = 1;
}

// ---------- screenshot staging (?shot=world|title|map|night)
function stageShot(name) {
  if (name === 'title') {
    game.mode = 'title'; game.dayT = 0.3;
    player.x = 1050; player.y = 1330; game.camX = 1150; game.camY = 1260;
    horse.x = 960; horse.y = 1390;
  } else if (name === 'world') {
    game.mode = 'play'; game.talkedElder = true; game.dayT = 0.38;
    player.x = 1320; player.y = 1296; player.dir = 1; player.face = 0;
    player.riding = true; horse.x = player.x; horse.y = player.y + 4; horse.dir = 1;
    game.camX = 1420; game.camY = 1240;
    BEACONS[0].lit = true; game.beaconsLit = 1; game.shardsGot = 3;
    shards.slice(0, 3).forEach(s => { s.got = true; });
    toast('Village Beacon relit — 4 to go.', 99);
  } else if (name === 'map') {
    game.mode = 'play'; game.talkedElder = true; game.dayT = 0.42; game.mapOpen = true;
    player.x = 1650; player.y = 1290; player.face = 0;
    BEACONS[0].lit = true; game.beaconsLit = 1; game.shardsGot = 4;
    game.discovered = new Set(LANDMARKS.map(l => l.name));
    game.camX = 1650; game.camY = 1260;
  } else if (name === 'night') {
    game.mode = 'play'; game.talkedElder = true; game.dayT = 0.94;
    player.x = 900; player.y = 1270; player.dir = 1; player.face = -0.4;
    BEACONS[0].lit = true; BEACONS[1].lit = true; game.beaconsLit = 2; game.shardsGot = 6;
    game.camX = 920; game.camY = 1200;
    toast('Fireflies rise over Ember Village.', 99);
  }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);

// ---------- main loop
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!game.paused) update(dt);
  drawWorld();
  if (game.mode === 'title') drawTitle();
  else drawHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
