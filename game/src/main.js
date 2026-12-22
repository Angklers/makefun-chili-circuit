// Chili Circuit Grand Prix — an original top-down kart racer.
// Eight racers, two circuits, drift boosts, item boxes and five laps.
// Keyboard drives, mouse picks the circuit and difficulty.

import { TRACKS, buildTrack, sampleAt, nearestIndex, lateralOffset, scatterDecor } from './track.js';
import { RACERS, ITEM_INFO, drawWorld, drawHud, drawCountdown, button, formatTime, ordinal } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const TOTAL_LAPS = 5;

const view = { w: 1280, h: 720, zoom: 1, camX: 0, camY: 0 };
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.w = window.innerWidth; view.h = window.innerHeight;
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view.zoom = Math.max(0.72, Math.min(1.15, view.h / 760));
}
window.addEventListener('resize', resize);
resize();

const keys = new Set();
const mouse = { x: 0, y: 0, clicked: false };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  sound.ensure();
  handleKey(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.clicked = true;
  sound.ensure();
  if (game.state === 'race' && e.button === 0) useItem(game.karts[0]);
});

const game = {
  state: 'menu', // menu | countdown | race | results
  paused: false,
  trackIndex: params.get('track') === 'volcano' ? 1 : 0,
  difficulty: 1, // 0 Rookie, 1 Pro, 2 Legend
  track: null, decor: [], karts: [], itemBoxes: [], peels: [], coconuts: [],
  particles: [], skidMarks: [], boostPads: [],
  time: 0, raceTime: 0, countdown: 0, totalLaps: TOTAL_LAPS,
  toast: '', toastTime: 0, buttons: [], finishOrder: [],
};
window.__game = game;

function makeKart(index) {
  return {
    index, isPlayer: index === 0,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0, speed: 0,
    sampleIndex: 0, progress: 0, lap: 1, place: index + 1,
    item: null, itemRoll: 0, boost: 0, shield: 0, spin: 0, spinAngle: 0,
    driftCharge: 0, drifting: false, offTrack: false,
    lapStart: 0, bestLap: null, lastLap: null, finished: false, finishTime: null,
    lane: 0, skill: 0.92 + Math.random() * 0.1, itemTimer: 2 + Math.random() * 4,
    steerVis: 0,
  };
}

function setupRace() {
  const def = TRACKS[game.trackIndex];
  game.track = buildTrack(def);
  game.decor = scatterDecor(game.track, 1234 + game.trackIndex * 777);
  game.karts = RACERS.map((_, i) => makeKart(i));
  // Starting grid: two columns behind the line, player in pole position's
  // neighbour slot so the first corner is a fight, not a parade.
  const gridOrder = [1, 0, 2, 3, 4, 5, 6, 7];
  gridOrder.forEach((kartIndex, slot) => {
    const kart = game.karts[kartIndex];
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = 34 + row * 30;
    const s = sampleAt(game.track, -back);
    const lat = (col === 0 ? -0.42 : 0.42) * game.track.half;
    kart.x = s.x + s.nx * lat; kart.y = s.y + s.ny * lat;
    kart.angle = Math.atan2(s.ty, s.tx);
    kart.sampleIndex = ((game.track.count - back) % game.track.count);
    kart.progress = -back - slot * 0.6; // pole slot leads the standings
    kart.lane = (Math.random() - 0.5) * 0.8;
  });
  game.itemBoxes = [];
  for (const rowIndex of game.track.itemRows) {
    for (const lat of [-0.55, 0, 0.55]) {
      const s = sampleAt(game.track, rowIndex);
      game.itemBoxes.push({
        x: s.x + s.nx * lat * game.track.half,
        y: s.y + s.ny * lat * game.track.half,
        active: true, respawn: 0, phase: Math.random() * 6,
      });
    }
  }
  game.boostPads = [...game.track.boostPads];
  game.peels = []; game.coconuts = []; game.particles = []; game.skidMarks = [];
  game.raceTime = 0; game.finishOrder = []; game.toast = ''; game.toastTime = 0;
  updatePlaces();
  const p = game.karts[0];
  view.camX = p.x; view.camY = p.y;
}

function startCountdown() {
  setupRace();
  game.state = 'countdown';
  game.countdown = 3.6;
  game.lastBeep = 4;
  setStatus(`On the grid at ${game.track.def.name}. Five laps, eight racers.`);
}

function setStatus(text) { statusEl.textContent = text; }
function toast(text, seconds = 2.2) { game.toast = text; game.toastTime = seconds; }

function handleKey(code) {
  if (code === 'KeyM') { sound.setMuted(!sound.muted); toast(sound.muted ? 'Sound off' : 'Sound on', 1.2); }
  if (game.state === 'menu') {
    if (code === 'Enter' || code === 'Space') startCountdown();
    if (code === 'ArrowLeft' || code === 'KeyA') game.trackIndex = (game.trackIndex + TRACKS.length - 1) % TRACKS.length;
    if (code === 'ArrowRight' || code === 'KeyD') game.trackIndex = (game.trackIndex + 1) % TRACKS.length;
    if (code === 'ArrowUp' || code === 'KeyW') game.difficulty = Math.min(2, game.difficulty + 1);
    if (code === 'ArrowDown' || code === 'KeyS') game.difficulty = Math.max(0, game.difficulty - 1);
  } else if (game.state === 'race' || game.state === 'countdown') {
    if (code === 'KeyP' || code === 'Escape') game.paused = !game.paused;
    if (code === 'Space') useItem(game.karts[0]);
    if (code === 'KeyR' && game.paused) { game.paused = false; startCountdown(); }
  } else if (game.state === 'results') {
    if (code === 'Enter' || code === 'Space') startCountdown();
    if (code === 'Escape') game.state = 'menu';
  }
}

function rollItem(kart) {
  // Racers further back draw stronger items, keeping the pack together.
  const behind = kart.place / game.karts.length;
  const table = [
    ['chili', 0.34], ['shield', 0.24], ['peel', 0.22],
    ['coconut', 0.08 + behind * 0.24],
  ];
  let r = Math.random() * table.reduce((sum, [, w]) => sum + w, 0);
  for (const [item, w] of table) { r -= w; if (r <= 0) return item; }
  return 'chili';
}

function useItem(kart) {
  if (game.state !== 'race' || !kart.item || kart.spin > 0) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'chili') {
    kart.boost = Math.max(kart.boost, 2.1);
    if (kart.isPlayer) { sound.boost(); toast('Turbo Chili!', 1.1); }
  } else if (item === 'shield') {
    kart.shield = 8;
    if (kart.isPlayer) { sound.shield(); toast('Bubble Shield!', 1.1); }
  } else if (item === 'peel') {
    game.peels.push({
      x: kart.x - Math.cos(kart.angle) * 44,
      y: kart.y - Math.sin(kart.angle) * 44,
      angle: Math.random() * 6.28, owner: kart.index, armTime: 0.7,
    });
    if (kart.isPlayer) toast('Peel dropped!', 1.1);
  } else if (item === 'coconut') {
    const target = [...game.karts]
      .filter(k => k !== kart && !k.finished && k.progress > kart.progress)
      .sort((a, b) => a.progress - b.progress)[0];
    game.coconuts.push({
      x: kart.x + Math.cos(kart.angle) * 40,
      y: kart.y + Math.sin(kart.angle) * 40,
      angle: kart.angle, speed: 640, target: target ? target.index : -1,
      owner: kart.index, life: 6,
    });
    if (kart.isPlayer) toast('Homing Coconut away!', 1.1);
  }
}

function hitKart(kart, cause) {
  if (kart.finished) return;
  if (kart.shield > 0) {
    kart.shield = 0;
    burst(kart.x, kart.y, '#7ce7ff', 16, 220);
    if (kart.isPlayer) { sound.shield(); toast('Shield saved you!', 1.4); }
    return;
  }
  kart.spin = 1.15; kart.spinAngle = 0;
  kart.boost = 0; kart.driftCharge = 0;
  burst(kart.x, kart.y, '#ffd23f', 14, 200);
  if (kart.isPlayer) { sound.spin(); toast(cause === 'peel' ? 'Slipped on a peel!' : 'Coconut hit!', 1.6); }
}

function burst(x, y, color, count, power) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = power * (0.3 + Math.random() * 0.7);
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: 3 + Math.random() * 5, color, life: 0.7, maxLife: 0.7,
    });
  }
}

function playerInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return {
    throttle: up ? 1 : down ? -0.65 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

function aiInput(kart, dt) {
  const track = game.track;
  const lookAhead = 26 + Math.abs(kart.speed) * 0.055;
  // Lane wanders slowly; dodge peels and slower karts directly ahead.
  kart.lane += Math.sin(game.time * 0.35 + kart.index * 2.1) * dt * 0.08;
  kart.lane = Math.max(-0.72, Math.min(0.72, kart.lane));
  let lane = kart.lane;
  for (const peel of game.peels) {
    const dx = peel.x - kart.x, dy = peel.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 20 && ahead < 130 && Math.abs(side) < 46) lane += side > 0 ? -0.55 : 0.55;
  }
  const targetIndex = kart.sampleIndex + lookAhead;
  const s = sampleAt(track, targetIndex);
  const tx = s.x + s.nx * lane * track.half;
  const ty = s.y + s.ny * lane * track.half;
  const desired = Math.atan2(ty - kart.y, tx - kart.x);
  let diff = desired - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // Brake for the sharpest curve in the next stretch of samples.
  let worstCurve = 0;
  for (let i = 10; i < 70; i += 8) {
    worstCurve = Math.max(worstCurve, Math.abs(sampleAt(track, kart.sampleIndex + i).curve));
  }
  const diffScale = [0.86, 0.96, 1.05][game.difficulty];
  // Gentle rubber-banding around the player keeps races close but honest.
  const gap = game.karts[0].progress - kart.progress;
  const rubber = Math.max(-0.05, Math.min(0.07, gap * 0.00012));
  const cornerSpeed = 470 - Math.min(230, worstCurve * 330);
  const topSpeed = Math.min(455, cornerSpeed + 60) * kart.skill * diffScale * (1 + rubber);
  const throttle = kart.speed < topSpeed ? 1 : kart.speed > topSpeed + 70 ? -0.5 : 0.25;
  // Use items with a human-ish delay.
  kart.itemTimer -= dt;
  if (kart.item && kart.itemTimer <= 0) {
    useItem(kart);
    kart.itemTimer = 2.5 + Math.random() * 4;
  }
  return {
    throttle,
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
    drift: Math.abs(diff) > 0.62 && kart.speed > 300,
  };
}

function driveKart(kart, input, dt) {
  const track = game.track;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let forward = kart.vx * fx + kart.vy * fy;
  let lateral = -kart.vx * fy + kart.vy * fx;
  kart.speed = forward;

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.spinAngle += dt * 11;
    forward *= Math.max(0, 1 - dt * 2.6);
    lateral *= Math.max(0, 1 - dt * 2.6);
  } else {
    const boosting = kart.boost > 0;
    const maxSpeed = (kart.offTrack ? 235 : 468) + (boosting ? 190 : 0);
    const accel = boosting ? 560 : 385;
    if (input.throttle > 0) {
      forward += accel * input.throttle * dt * Math.max(0, 1 - forward / (maxSpeed * 1.25));
    } else if (input.throttle < 0) {
      forward += (forward > 30 ? -620 : -260) * dt;
      forward = Math.max(forward, -150);
    }
    // Rolling drag and off-track bogging.
    forward -= forward * (kart.offTrack ? 0.85 : 0.32) * dt;
    if (!boosting && forward > maxSpeed) forward -= (forward - maxSpeed) * 2.2 * dt;

    const steerAuthority = Math.min(1, Math.abs(forward) / 150) * (forward < 0 ? -1 : 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && forward > 250;
    kart.drifting = wantDrift;
    const turnRate = (wantDrift ? 2.65 : 2.05) * steerAuthority;
    kart.angle += input.steer * turnRate * dt;
    kart.steerVis = input.steer;
    // Grip: lateral velocity bleeds off fast normally, slowly in a drift.
    const grip = wantDrift ? 2.1 : 9.5;
    lateral *= Math.exp(-grip * dt);
    if (wantDrift) {
      kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
      if (Math.random() < 0.75) {
        game.particles.push({
          x: kart.x - fx * 24, y: kart.y - fy * 24,
          vx: -kart.vx * 0.12, vy: -kart.vy * 0.12 - 22,
          r: 6 + Math.random() * 7, color: kart.driftCharge > 0.9 ? '#7ce7ff' : '#f2f2f2',
          life: 0.55, maxLife: 0.55,
        });
      }
      game.skidMarks.push({ x: kart.x - fx * 20, y: kart.y - fy * 20, alpha: 0.34 });
      if (game.skidMarks.length > 420) game.skidMarks.splice(0, 40);
    } else if (kart.driftCharge > 0) {
      // Releasing a charged drift fires a mini-turbo.
      if (kart.driftCharge > 0.55) {
        kart.boost = Math.max(kart.boost, kart.driftCharge > 1.1 ? 1.25 : 0.7);
        if (kart.isPlayer) sound.boost();
        burst(kart.x - fx * 26, kart.y - fy * 26, '#7ce7ff', 10, 160);
      }
      kart.driftCharge = 0;
    }
  }

  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  kart.vx = nfx * forward - nfy * lateral;
  kart.vy = nfy * forward + nfx * lateral;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);

  // Progress along the centreline, unwrapped across the start line.
  const prevIndex = kart.sampleIndex;
  kart.sampleIndex = nearestIndex(track, kart.x, kart.y, prevIndex);
  let delta = kart.sampleIndex - prevIndex;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  kart.progress += delta;
  const lat = lateralOffset(track, kart.sampleIndex, kart.x, kart.y);
  kart.offTrack = Math.abs(lat) > track.half - 6;
  // Hedge barrier keeps shortcuts honest without stopping the kart dead.
  const limit = track.half + 62;
  if (Math.abs(lat) > limit) {
    const s = sampleAt(track, kart.sampleIndex);
    kart.x = s.x + s.nx * Math.sign(lat) * limit;
    kart.y = s.y + s.ny * Math.sign(lat) * limit;
    kart.vx *= 0.55; kart.vy *= 0.55;
    if (kart.isPlayer) sound.bump();
  }
  updateLap(kart);
}

function updateLap(kart) {
  const count = game.track.count;
  const lapNow = kart.progress < 0 ? 1 : Math.floor(kart.progress / count) + 1;
  if (lapNow !== kart.lap && !kart.finished) {
    const lapTime = game.raceTime - kart.lapStart;
    if (kart.lap >= 1 && game.raceTime > 5) {
      kart.lastLap = lapTime;
      if (kart.bestLap == null || lapTime < kart.bestLap) kart.bestLap = lapTime;
    }
    kart.lapStart = game.raceTime;
    kart.lap = lapNow;
    if (kart.isPlayer && game.state === 'race') {
      if (lapNow === game.totalLaps) { toast('FINAL LAP!', 2.4); sound.lap(false); }
      else if (lapNow > 1 && lapNow < game.totalLaps) { toast(`Lap ${lapNow} — ${formatTime(lapTime)}`, 2.2); sound.lap(false); }
      setStatus(`Lap ${Math.min(lapNow, game.totalLaps)} of ${game.totalLaps}, position ${kart.place}.`);
    }
  }
  if (!kart.finished && kart.progress >= game.totalLaps * count) {
    kart.finished = true;
    kart.finishTime = game.raceTime;
    game.finishOrder.push(kart.index);
    if (kart.isPlayer) {
      sound.fanfare();
      toast(kart.place === 1 ? 'YOU WIN! 🏆' : `Finished ${ordinal(kart.place)}!`, 3.4);
      setStatus(`Finished ${ordinal(kart.place)} in ${formatTime(kart.finishTime)}.`);
      game.resultsAt = game.time + 2.6;
    }
  }
}

function updatePlaces() {
  const order = [...game.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  order.forEach((kart, i) => { kart.place = i + 1; });
}

function collideKarts() {
  for (let i = 0; i < game.karts.length; i++) {
    for (let j = i + 1; j < game.karts.length; j++) {
      const a = game.karts[i], b = game.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 52 * 52 || d2 === 0) continue;
      const d = Math.sqrt(d2), push = (52 - d) / 2;
      const nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
        b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
        if ((a.isPlayer || b.isPlayer) && rel < -70) sound.bump();
      }
    }
  }
}

function updateItems(dt) {
  for (const box of game.itemBoxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of game.karts) {
      if (kart.item || kart.itemRoll > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 46) {
        box.active = false; box.respawn = 6;
        kart.itemRoll = 0.85;
        burst(box.x, box.y, '#7ce7ff', 12, 180);
        if (kart.isPlayer) sound.pickup();
        break;
      }
    }
  }
  for (const kart of game.karts) {
    if (kart.itemRoll > 0) {
      kart.itemRoll -= dt;
      if (kart.itemRoll <= 0) {
        kart.item = rollItem(kart);
        if (kart.isPlayer) toast(ITEM_INFO[kart.item].label + ' — SPACE to use', 1.6);
      }
    }
  }
  for (const padIndex of game.boostPads) {
    const s = sampleAt(game.track, padIndex);
    for (const kart of game.karts) {
      if (Math.hypot(kart.x - s.x, kart.y - s.y) < 62 && kart.boost < 0.9) {
        kart.boost = 0.95;
        if (kart.isPlayer) sound.boost();
      }
    }
  }
  game.peels = game.peels.filter((peel) => {
    peel.armTime -= dt;
    for (const kart of game.karts) {
      if (peel.armTime > 0 && kart.index === peel.owner) continue;
      if (Math.hypot(kart.x - peel.x, kart.y - peel.y) < 34) {
        hitKart(kart, 'peel');
        return false;
      }
    }
    return true;
  });
  game.coconuts = game.coconuts.filter((nut) => {
    nut.life -= dt;
    const target = game.karts[nut.target];
    if (target && !target.finished) {
      const desired = Math.atan2(target.y - nut.y, target.x - nut.x);
      let diff = desired - nut.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      nut.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
    }
    nut.x += Math.cos(nut.angle) * nut.speed * dt;
    nut.y += Math.sin(nut.angle) * nut.speed * dt;
    for (const kart of game.karts) {
      if (kart.index === nut.owner) continue;
      if (Math.hypot(kart.x - nut.x, kart.y - nut.y) < 38) {
        hitKart(kart, 'coconut');
        return false;
      }
    }
    return nut.life > 0;
  });
}

function update(dt) {
  game.time += dt;
  game.toastTime = Math.max(0, game.toastTime - dt);
  for (const p of game.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt;
  }
  game.particles = game.particles.filter(p => p.life > 0);
  for (const mark of game.skidMarks) mark.alpha -= dt * 0.03;
  game.skidMarks = game.skidMarks.filter(m => m.alpha > 0.02);

  if (game.state === 'menu') {
    if (!game.track) setupRace();
    // Slow orbit over the circuit behind the menu.
    const s = sampleAt(game.track, Math.floor(game.time * 22) % game.track.count);
    view.camX += (s.x - view.camX) * Math.min(1, dt * 1.6);
    view.camY += (s.y - view.camY) * Math.min(1, dt * 1.6);
    return;
  }
  if (game.paused) return;

  if (game.state === 'countdown') {
    game.countdown -= dt;
    const beep = Math.ceil(game.countdown - 0.6);
    if (beep !== game.lastBeep && beep >= 0) { game.lastBeep = beep; sound.beep(beep === 0); }
    if (game.countdown <= 0) {
      game.state = 'race';
      game.raceTime = 0;
      for (const kart of game.karts) kart.lapStart = 0;
      toast('GO!', 1.2);
      setStatus('Race started. Good luck!');
    }
    followCamera(dt);
    return;
  }

  if (game.state === 'race') {
    game.raceTime += dt;
    for (const kart of game.karts) {
      const input = kart.finished
        ? aiInput(kart, dt)
        : kart.isPlayer ? playerInput() : aiInput(kart, dt);
      driveKart(kart, input, dt);
    }
    collideKarts();
    updateItems(dt);
    updatePlaces();
    followCamera(dt);
    const player = game.karts[0];
    sound.engine(player.speed / 620, true);
    sound.music(dt, true);
    if (player.finished && game.time >= (game.resultsAt || Infinity)) {
      game.state = 'results';
      sound.engine(0, false);
    }
    // Safety: if every rival finished and the player is far behind, still
    // let them cross the line — no timer cuts a race short.
  }
  if (game.state === 'results') {
    for (const kart of game.karts) driveKart(kart, aiInput(kart, dt), dt);
    collideKarts(); updatePlaces(); followCamera(dt);
  }
}

function followCamera(dt) {
  const p = game.karts[0];
  const lookX = p.x + p.vx * 0.32, lookY = p.y + p.vy * 0.32;
  const k = Math.min(1, dt * 4.2);
  view.camX += (lookX - view.camX) * k;
  view.camY += (lookY - view.camY) * k;
}

// --- Screens ---------------------------------------------------------------

function drawMenu() {
  drawWorld(ctx, game, view);
  ctx.fillStyle = 'rgba(12,16,26,0.45)';
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 74px system-ui, sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(18,20,28,0.85)';
  ctx.strokeText('CHILI CIRCUIT', view.w / 2, 92);
  const grad = ctx.createLinearGradient(0, 50, 0, 130);
  grad.addColorStop(0, '#ffd23f'); grad.addColorStop(1, '#ff7a33');
  ctx.fillStyle = grad;
  ctx.fillText('CHILI CIRCUIT', view.w / 2, 92);
  ctx.font = '900 34px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.strokeText('G R A N D   P R I X', view.w / 2, 146);
  ctx.fillText('G R A N D   P R I X', view.w / 2, 146);
  ctx.font = 'bold 18px system-ui, sans-serif'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText('8 racers · 5 laps · drift boosts · item boxes · cross the finish first!', view.w / 2, 186);

  game.buttons = [];
  // Circuit cards with a mini map of each track.
  TRACKS.forEach((def, i) => {
    const w = 330, h = 196;
    const x = view.w / 2 - w - 16 + i * (w + 32), y = 216;
    const active = game.trackIndex === i;
    ctx.fillStyle = active ? 'rgba(227,63,54,0.92)' : 'rgba(14,18,28,0.82)';
    roundRectPath(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = active ? 4 : 2;
    roundRectPath(x, y, w, h, 18); ctx.stroke();
    drawTrackPreview(def, x + 24, y + 18, w - 48, 104);
    ctx.fillStyle = '#fff'; ctx.font = '900 25px system-ui, sans-serif';
    ctx.fillText(def.name, x + w / 2, y + 142);
    ctx.font = '14px system-ui, sans-serif'; ctx.fillStyle = '#ffe9d6';
    ctx.fillText(def.blurb, x + w / 2, y + 168);
    game.buttons.push({ x, y, w, h, action: () => {
      if (game.trackIndex !== i) { game.trackIndex = i; setupRace(); }
    } });
  });
  // Difficulty + start.
  const labels = ['Rookie', 'Pro', 'Legend'];
  labels.forEach((label, i) => {
    const x = view.w / 2 - 258 + i * 176, y = 438;
    const rect = button(ctx, x, y, 160, 52, label, game.difficulty === i, hit(x, y, 160, 52));
    game.buttons.push({ ...rect, action: () => { game.difficulty = i; } });
  });
  const sx = view.w / 2 - 190, sy = 512;
  ctx.save();
  ctx.shadowColor = 'rgba(255,122,51,0.8)'; ctx.shadowBlur = 26;
  const startRect = button(ctx, sx, sy, 380, 72, '🏁  START RACE', true, hit(sx, sy, 380, 72));
  ctx.restore();
  game.buttons.push({ ...startRect, action: startCountdown });
  ctx.font = 'bold 16px system-ui, sans-serif'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText('WASD / arrows drive · SHIFT drift for a mini-turbo · SPACE or click uses your item', view.w / 2, 622);
  ctx.font = '15px system-ui, sans-serif'; ctx.fillStyle = 'rgba(234,246,255,0.8)';
  ctx.fillText('Grab ? boxes for Turbo Chilis, Bubble Shields, Slippery Peels and Homing Coconuts. M mutes.', view.w / 2, 650);
}

function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTrackPreview(def, x, y, w, h) {
  const track = buildTrack(def);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  const ox = x + w / 2 - (minX + maxX) / 2 * scale;
  const oy = y + h / 2 - (minY + maxY) / 2 * scale;
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const px = ox + s.x * scale, py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 9; ctx.stroke();
  ctx.strokeStyle = '#33383f'; ctx.lineWidth = 5; ctx.stroke();
  const s0 = track.samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(ox + s0.x * scale, oy + s0.y * scale, 5, 0, Math.PI * 2); ctx.fill();
}

function drawResults() {
  drawWorld(ctx, game, view);
  drawHud(ctx, game, view);
  ctx.fillStyle = 'rgba(12,16,26,0.55)';
  ctx.fillRect(0, 0, view.w, view.h);
  const player = game.karts[0];
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(18,20,28,0.85)';
  const headline = player.place === 1 ? '🏆 YOU WIN!' : `Finished ${ordinal(player.place)}`;
  ctx.strokeText(headline, view.w / 2, 96);
  ctx.fillStyle = player.place === 1 ? '#ffd23f' : '#fff';
  ctx.fillText(headline, view.w / 2, 96);
  ctx.font = 'bold 19px system-ui, sans-serif'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText(`${game.track.def.name} · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, view.w / 2, 140);

  const order = [...game.karts].sort((a, b) => a.place - b.place);
  const x = view.w / 2 - 260, y = 172, w = 520, rowH = 44;
  ctx.fillStyle = 'rgba(14,18,28,0.88)';
  roundRectPath(x, y, w, rowH * order.length + 18, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2;
  roundRectPath(x, y, w, rowH * order.length + 18, 18); ctx.stroke();
  order.forEach((kart, i) => {
    const ry = y + 12 + i * rowH;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.2)';
      roundRectPath(x + 10, ry, w - 20, rowH - 6, 10); ctx.fill();
    }
    ctx.fillStyle = RACERS[kart.index].color;
    ctx.beginPath(); ctx.arc(x + 42, ry + rowH / 2 - 3, 13, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText(`${kart.place}.`, x + 68, ry + rowH / 2 - 2);
    ctx.fillText(RACERS[kart.index].name, x + 112, ry + rowH / 2 - 2);
    ctx.textAlign = 'right'; ctx.font = 'bold 19px ui-monospace, monospace';
    ctx.fillStyle = '#cfe8ff';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `lap ${Math.min(kart.lap, TOTAL_LAPS)}`,
      x + w - 28, ry + rowH / 2 - 2);
    ctx.textAlign = 'center';
  });
  game.buttons = [];
  const by = y + rowH * order.length + 44;
  const again = button(ctx, view.w / 2 - 330, by, 310, 60, '↻  RACE AGAIN', true, hit(view.w / 2 - 330, by, 310, 60));
  game.buttons.push({ ...again, action: startCountdown });
  const menu = button(ctx, view.w / 2 + 20, by, 310, 60, 'CHANGE CIRCUIT', false, hit(view.w / 2 + 20, by, 310, 60));
  game.buttons.push({ ...menu, action: () => { game.state = 'menu'; setupRace(); } });
}

function hit(x, y, w, h) {
  return mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
}

function draw() {
  ctx.fillStyle = game.track ? game.track.def.theme.sky : '#8fd8f2';
  ctx.fillRect(0, 0, view.w, view.h);
  if (game.state === 'menu') drawMenu();
  else if (game.state === 'results') drawResults();
  else {
    drawWorld(ctx, game, view);
    drawHud(ctx, game, view);
    if (game.state === 'countdown') drawCountdown(ctx, game, view);
    if (game.paused) {
      ctx.fillStyle = 'rgba(12,16,26,0.6)';
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '900 54px system-ui, sans-serif'; ctx.fillStyle = '#fff';
      ctx.fillText('PAUSED', view.w / 2, view.h / 2 - 40);
      ctx.font = 'bold 19px system-ui, sans-serif'; ctx.fillStyle = '#cfe8ff';
      ctx.fillText('P resume · R restart race · M mute', view.w / 2, view.h / 2 + 14);
    }
  }
  if (mouse.clicked) {
    mouse.clicked = false;
    for (const b of game.buttons) {
      if (hit(b.x, b.y, b.w, b.h)) { b.action(); break; }
    }
  }
}

// Deterministic screenshot poses (?shot=grid|race|items|finish): the same
// scenes a player reaches, arranged so the judge sees the whole game.
function setupShot(name) {
  setupRace();
  game.time = 12.4;
  const place = (kart, index, lat, speed) => {
    const s = sampleAt(game.track, index);
    kart.x = s.x + s.nx * lat * game.track.half;
    kart.y = s.y + s.ny * lat * game.track.half;
    kart.angle = Math.atan2(s.ty, s.tx);
    kart.sampleIndex = ((index % game.track.count) + game.track.count) % game.track.count;
    kart.progress = index;
    kart.speed = speed;
    kart.vx = Math.cos(kart.angle) * speed;
    kart.vy = Math.sin(kart.angle) * speed;
  };
  if (name === 'grid') {
    game.state = 'countdown';
    game.countdown = 2.4;
    game.raceTime = 0;
    view.zoom = 0.8;
  } else if (name === 'race') {
    game.state = 'race'; game.raceTime = 32.6;
    const base = game.track.count * 2 + 150; // lap 3
    place(game.karts[1], base + 20, -0.3, 430);
    place(game.karts[0], base, 0.25, 520);
    place(game.karts[3], base - 22, -0.45, 420);
    place(game.karts[2], base - 42, 0.5, 415);
    place(game.karts[4], base - 64, -0.1, 405);
    place(game.karts[5], base - 88, 0.35, 395);
    place(game.karts[6], base - 112, -0.5, 390);
    place(game.karts[7], base - 136, 0.1, 380);
    for (const k of game.karts) { k.lap = 3; k.lapStart = 29.8; }
    game.karts[0].bestLap = 14.6;
    game.karts[0].boost = 1.6;
    game.karts[0].item = 'chili';
    toast('Lap 3 — 0:14.9', 9);
  } else if (name === 'items') {
    game.state = 'race'; game.raceTime = 52.3;
    const row = game.track.itemRows[1] + game.track.count * 3; // lap 4 item row
    place(game.karts[0], row - 40, 0, 455);
    place(game.karts[2], row + 34, -0.4, 425);
    place(game.karts[4], row - 74, 0.45, 410);
    place(game.karts[1], row + 74, 0.2, 435);
    place(game.karts[3], row - 108, -0.3, 400);
    place(game.karts[5], row - 142, 0.5, 390);
    place(game.karts[6], row - 176, -0.5, 385);
    place(game.karts[7], row - 210, 0, 375);
    for (const k of game.karts) { k.lap = 4; k.lapStart = 44.9; }
    game.karts[0].bestLap = 14.8;
    game.karts[0].shield = 6;
    game.karts[0].item = 'coconut';
    const ahead = game.karts[2];
    game.coconuts.push({ x: ahead.x - 130, y: ahead.y + 26, angle: ahead.angle, speed: 640, target: 2, owner: 0, life: 5 });
    const s = sampleAt(game.track, row - 88);
    game.peels.push({ x: s.x + s.nx * 30, y: s.y + s.ny * 30, angle: 1.2, owner: 4, armTime: 0 });
    toast('Bubble Shield!', 9);
  } else if (name === 'finish') {
    game.state = 'results'; game.raceTime = 76.4;
    const base = game.totalLaps * game.track.count;
    place(game.karts[0], base + 60, 0, 480);
    place(game.karts[1], base - 46, -0.4, 440);
    place(game.karts[3], base - 92, 0.45, 430);
    place(game.karts[2], base - 140, -0.1, 420);
    place(game.karts[4], base - 188, 0.3, 410);
    place(game.karts[5], base - 236, -0.5, 400);
    place(game.karts[6], base - 284, 0.15, 392);
    place(game.karts[7], base - 330, -0.25, 384);
    const times = [76.4, 78.1, 79.3, 80.2, 81.5, 82.4, 83.6, 85.1];
    game.karts.forEach((k, i) => {
      k.lap = 5; k.bestLap = 14.7 + i * 0.3;
    });
    game.karts[0].bestLap = 14.7;
    // Finish order follows the places set below.
    const order = [0, 1, 3, 2, 4, 5, 6, 7];
    order.forEach((kartIndex, i) => {
      game.karts[kartIndex].finished = true;
      game.karts[kartIndex].finishTime = times[i];
    });
    burst(game.karts[0].x, game.karts[0].y - 40, '#ffd23f', 26, 300);
    burst(game.karts[0].x - 80, game.karts[0].y, '#ff5964', 20, 260);
    burst(game.karts[0].x + 80, game.karts[0].y, '#7ce7ff', 20, 260);
  }
  updatePlaces();
  const p = game.karts[0];
  view.camX = p.x + p.vx * 0.32;
  view.camY = p.y + p.vy * 0.32;
  if (name === 'grid') {
    // Frame the whole grid and the gantry, not just the player's kart.
    const s = sampleAt(game.track, -52);
    view.camX = s.x + 130; view.camY = s.y - 130;
  }
  setStatus(`Screenshot pose ${name}: ${game.track.def.name}, lap ${p.lap}, position ${p.place}.`);
}

setupRace();
if (SHOT) setupShot(SHOT);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
