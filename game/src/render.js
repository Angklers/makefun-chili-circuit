// Canvas rendering for Chili Circuit Grand Prix: the circuit, karts, HUD,
// minimap and menu screens. All art is drawn with paths — no image assets.

export const RACERS = [
  { name: 'You', color: '#e33f36', accent: '#ffd23f', helmet: '#fff3d6' },
  { name: 'Mango', color: '#ff9f1c', accent: '#7c3f00', helmet: '#ffe8c2' },
  { name: 'Pandan', color: '#2fb457', accent: '#eaffea', helmet: '#d9ffd9' },
  { name: 'Lagoon', color: '#1c9fd8', accent: '#e8fbff', helmet: '#d6f4ff' },
  { name: 'Orchid', color: '#9b5de5', accent: '#ffe5ff', helmet: '#f3e2ff' },
  { name: 'Cocoa', color: '#8a5a33', accent: '#ffe9c9', helmet: '#f7e3c3' },
  { name: 'Pepper', color: '#33383f', accent: '#ff5964', helmet: '#e8e8e8' },
  { name: 'Lime', color: '#b8d93a', accent: '#37500a', helmet: '#f4ffd6' },
];

export const ITEM_INFO = {
  chili: { label: 'Turbo Chili', icon: '🌶', color: '#e33f36' },
  shield: { label: 'Bubble Shield', icon: '◎', color: '#57c7e3' },
  peel: { label: 'Slippery Peel', icon: '◐', color: '#ffd23f' },
  coconut: { label: 'Homing Coconut', icon: '●', color: '#8a5a33' },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function pathFromSamples(ctx, samples, offset) {
  ctx.beginPath();
  samples.forEach((s, i) => {
    const x = s.x + s.nx * offset, y = s.y + s.ny * offset;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

export function drawWorld(ctx, game, view) {
  const { track, decor } = game;
  const theme = track.def.theme;
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2);
  ctx.scale(view.zoom, view.zoom);
  ctx.translate(-view.camX, -view.camY);

  // Ground: grass with mowing stripes and a sandy apron around the circuit.
  ctx.fillStyle = theme.grass;
  ctx.fillRect(view.camX - view.w / view.zoom, view.camY - view.h / view.zoom,
    view.w / view.zoom * 2, view.h / view.zoom * 2);
  ctx.fillStyle = theme.grassDark;
  const stripe = 180;
  const x0 = Math.floor((view.camX - view.w / view.zoom) / stripe) * stripe;
  for (let x = x0; x < view.camX + view.w / view.zoom; x += stripe * 2) {
    ctx.fillRect(x, view.camY - view.h / view.zoom, stripe, view.h / view.zoom * 2);
  }
  // Water / lava pond in the middle distance, ringed with sand.
  ctx.fillStyle = theme.sand;
  ctx.beginPath(); ctx.ellipse(180, -180, 430, 330, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = theme.water;
  ctx.beginPath(); ctx.ellipse(180, -180, 390, 292, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = theme.waterLight; ctx.lineWidth = 7; ctx.globalAlpha = 0.65;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(180, -180, 90 + i * 62, 62 + i * 46, 0.4, 0.4 + i, 2.4 + i);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Scenery under the asphalt edge but over the grass.
  for (const d of decor) drawDecor(ctx, d, theme);

  // Kerbs: alternating segments just outside the asphalt.
  for (const side of [-1, 1]) {
    for (let i = 0; i < track.count; i += 6) {
      ctx.strokeStyle = (i / 6) % 2 === 0 ? theme.kerbA : theme.kerbB;
      ctx.lineWidth = 15;
      ctx.beginPath();
      for (let j = 0; j <= 6; j++) {
        const s = track.samples[(i + j) % track.count];
        const x = s.x + s.nx * side * (track.half + 6);
        const y = s.y + s.ny * side * (track.half + 6);
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  // Asphalt, edge lines and a dashed centre line.
  pathFromSamples(ctx, track.samples, 0);
  ctx.strokeStyle = theme.asphaltEdge; ctx.lineWidth = track.def.width + 10; ctx.stroke();
  pathFromSamples(ctx, track.samples, 0);
  ctx.strokeStyle = theme.asphalt; ctx.lineWidth = track.def.width; ctx.stroke();
  ctx.setLineDash([26, 34]);
  pathFromSamples(ctx, track.samples, 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.setLineDash([]);

  drawStartLine(ctx, track);
  drawGrandstand(ctx, track, theme);
  for (const pad of game.boostPads) drawBoostPad(ctx, track, pad);
  for (const box of game.itemBoxes) if (box.active) drawItemBox(ctx, box, game.time);
  for (const peel of game.peels) drawPeel(ctx, peel);
  for (const mark of game.skidMarks) {
    ctx.fillStyle = `rgba(20,20,25,${mark.alpha})`;
    ctx.beginPath(); ctx.arc(mark.x, mark.y, 5, 0, Math.PI * 2); ctx.fill();
  }
  for (const p of game.particles) {
    ctx.fillStyle = p.color; ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Karts sorted so lower ones overlap naturally.
  const sorted = [...game.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, game.time);
  for (const nut of game.coconuts) drawCoconut(ctx, nut);
  ctx.restore();
}

function drawDecor(ctx, d, theme) {
  if (d.kind === 'tree') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(d.x + 8, d.y + 10, d.r, d.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.trunk;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.treeDark;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.tree;
    ctx.beginPath(); ctx.arc(d.x - d.r * 0.25, d.y - d.r * 0.25, d.r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.arc(d.x - d.r * 0.38, d.y - d.r * 0.4, d.r * 0.34, 0, Math.PI * 2); ctx.fill();
  } else if (d.kind === 'rock') {
    ctx.fillStyle = '#9aa0a8';
    ctx.beginPath();
    ctx.moveTo(d.x - d.r, d.y + d.r * 0.5);
    ctx.lineTo(d.x - d.r * 0.4, d.y - d.r * 0.7);
    ctx.lineTo(d.x + d.r * 0.6, d.y - d.r * 0.4);
    ctx.lineTo(d.x + d.r, d.y + d.r * 0.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(d.x - d.r * 0.2, d.y - d.r * 0.35, d.r * 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (d.kind === 'flower') {
    const colors = ['#ff8fab', '#ffd23f', '#ffffff', '#ff9f1c'];
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = colors[(i + Math.floor(d.hue * 4)) % 4];
      const a = i * 2.4 + d.hue * 6;
      ctx.beginPath();
      ctx.arc(d.x + Math.cos(a) * d.r * 0.7, d.y + Math.sin(a) * d.r * 0.7, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = d.hue > 0.5 ? '#ff5964' : '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(d.x - d.r, d.y + d.r * 0.7);
    ctx.lineTo(d.x, d.y - d.r);
    ctx.lineTo(d.x + d.r, d.y + d.r * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(d.x - d.r * 0.35, d.y + d.r * 0.7);
    ctx.lineTo(d.x, d.y - d.r * 0.25);
    ctx.lineTo(d.x + d.r * 0.35, d.y + d.r * 0.7);
    ctx.closePath(); ctx.fill();
  }
}

function drawStartLine(ctx, track) {
  const s = track.samples[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cols = 8, rows = 3, cw = track.def.width / cols, ch = 15;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#15161a' : '#f7f3e8';
      ctx.fillRect(-ch * rows / 2 + r * ch, -track.half + c * cw, ch, cw);
    }
  }
  // Start gantry posts and banner.
  ctx.fillStyle = '#33383f';
  ctx.fillRect(-7, -track.half - 34, 14, 26);
  ctx.fillRect(-7, track.half + 8, 14, 26);
  ctx.fillStyle = '#e33f36';
  roundRect(ctx, -17, -track.half - 6, 34, track.def.width + 12, 8); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.save(); ctx.rotate(Math.PI / 2);
  ctx.fillText('CHILI CIRCUIT', 0, 1);
  ctx.restore();
  ctx.restore();
}

function drawGrandstand(ctx, track, theme) {
  const s = track.samples[24];
  const x = s.x + s.nx * (track.half + 95);
  const y = s.y + s.ny * (track.half + 95);
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(s.ty, s.tx));
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  roundRect(ctx, -118, -34, 246, 82, 10); ctx.fill();
  ctx.fillStyle = '#f7f3e8';
  roundRect(ctx, -124, -42, 246, 82, 10); ctx.fill();
  const crowd = ['#e33f36', '#ffd23f', '#1c9fd8', '#2fb457', '#ff9f1c', '#9b5de5'];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = crowd[(i * 7 + row * 3) % crowd.length];
      ctx.beginPath();
      ctx.arc(-108 + i * 8.6, -26 + row * 17, 4.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = theme.kerbA;
  roundRect(ctx, -130, -58, 258, 20, 8); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('GRAND PRIX', 0, -47);
  ctx.restore();
}

function drawBoostPad(ctx, track, index) {
  const s = track.samples[index];
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.ty, s.tx));
  ctx.fillStyle = 'rgba(255,170,0,0.9)';
  for (let i = 0; i < 3; i++) {
    const x = -38 + i * 32;
    ctx.beginPath();
    ctx.moveTo(x, -44); ctx.lineTo(x + 26, 0); ctx.lineTo(x, 44);
    ctx.lineTo(x + 13, 0); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawItemBox(ctx, box, time) {
  const bob = Math.sin(time * 3 + box.phase) * 4;
  ctx.save(); ctx.translate(box.x, box.y + bob); ctx.rotate(Math.sin(time * 2 + box.phase) * 0.25);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundRect(ctx, -19, -13 - bob, 40, 40, 9); ctx.fill();
  const grad = ctx.createLinearGradient(-20, -20, 20, 20);
  grad.addColorStop(0, '#7ce7ff'); grad.addColorStop(0.55, '#3fa9f5'); grad.addColorStop(1, '#9b5de5');
  ctx.fillStyle = grad;
  roundRect(ctx, -20, -20, 40, 40, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
  roundRect(ctx, -20, -20, 40, 40, 9); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 27px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2);
  ctx.restore();
}

function drawPeel(ctx, peel) {
  ctx.save(); ctx.translate(peel.x, peel.y); ctx.rotate(peel.angle);
  ctx.fillStyle = '#ffd23f';
  for (const a of [-0.7, 0, 0.7]) {
    ctx.save(); ctx.rotate(a);
    ctx.beginPath(); ctx.ellipse(0, -13, 6, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#e0a800';
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCoconut(ctx, nut) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(nut.x + 4, nut.y + 7, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6e4525';
  ctx.beginPath(); ctx.arc(nut.x, nut.y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath(); ctx.arc(nut.x - 4, nut.y - 4, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a2d15';
  for (const [dx, dy] of [[-4, -3], [4, -3], [0, 4]]) {
    ctx.beginPath(); ctx.arc(nut.x + dx, nut.y + dy, 2.4, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawKart(ctx, kart, time) {
  const spec = RACERS[kart.index];
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow stays axis-aligned-ish under the kart.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(4, 9, 30, 20, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle + (kart.spin > 0 ? kart.spinAngle : 0));
  // Boost flames.
  if (kart.boost > 0) {
    const flicker = 16 + Math.sin(time * 42 + kart.index) * 7;
    for (const side of [-11, 11]) {
      const grad = ctx.createLinearGradient(-26, side, -26 - flicker - 22, side);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.45, '#ff9f1c');
      grad.addColorStop(1, 'rgba(227,63,54,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-25, side - 6); ctx.lineTo(-30 - flicker - 18, side);
      ctx.lineTo(-25, side + 6); ctx.closePath(); ctx.fill();
    }
  }
  // Wheels.
  ctx.fillStyle = '#1b1d21';
  for (const [wx, wy, w, h] of [[17, -21, 15, 10], [17, 12, 15, 10], [-20, -23, 17, 12], [-20, 12, 17, 12]]) {
    roundRect(ctx, wx, wy, w, h, 4); ctx.fill();
    ctx.fillStyle = '#454b54';
    roundRect(ctx, wx + 3, wy + 3, w - 6, h - 6, 3); ctx.fill();
    ctx.fillStyle = '#1b1d21';
  }
  // Chassis and nose.
  ctx.fillStyle = spec.color;
  roundRect(ctx, -27, -18, 52, 36, 13); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(18, -13); ctx.lineTo(40, -6); ctx.lineTo(40, 6); ctx.lineTo(18, 13);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = spec.accent;
  roundRect(ctx, -27, -6, 58, 12, 6); ctx.fill();
  // Rear wing and exhausts.
  ctx.fillStyle = '#26292f';
  roundRect(ctx, -34, -20, 9, 40, 4); ctx.fill();
  ctx.fillStyle = '#9aa0a8';
  ctx.beginPath(); ctx.arc(-28, -11, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-28, 11, 4, 0, Math.PI * 2); ctx.fill();
  // Seat, driver body, arms and helmet.
  ctx.fillStyle = '#26292f';
  roundRect(ctx, -16, -12, 24, 24, 8); ctx.fill();
  ctx.fillStyle = spec.accent;
  ctx.beginPath(); ctx.ellipse(-2, 0, 13, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = spec.color; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(15, -8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, 8); ctx.lineTo(15, 8); ctx.stroke();
  ctx.strokeStyle = '#26292f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(17, 0, 8, -1.2, 1.2); ctx.stroke();
  ctx.fillStyle = spec.helmet;
  ctx.beginPath(); ctx.arc(-4, 0, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = spec.color;
  ctx.beginPath(); ctx.arc(-4, 0, 11, -0.9, 0.9); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.arc(-8, -4, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  if (kart.shield > 0) {
    ctx.save(); ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = 'rgba(124,231,255,0.95)'; ctx.lineWidth = 4;
    ctx.fillStyle = 'rgba(124,231,255,0.16)';
    ctx.beginPath(); ctx.arc(0, 0, 42 + Math.sin(time * 6) * 2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 36, -2.4, -1.4); ctx.stroke();
    ctx.restore();
  }
  // Name tag for rivals (the player gets a marker instead).
  ctx.save(); ctx.translate(kart.x, kart.y - 46);
  if (kart.isPlayer) {
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(-9, -12); ctx.lineTo(9, -12); ctx.lineTo(0, 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  } else {
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(spec.name).width + 14;
    ctx.fillStyle = 'rgba(18,20,28,0.62)';
    roundRect(ctx, -w / 2, -11, w, 20, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(spec.name, 0, 0);
  }
  ctx.restore();
}

export function formatTime(seconds) {
  if (!isFinite(seconds) || seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function drawHud(ctx, game, view) {
  const player = game.karts[0];
  ctx.save();
  ctx.textBaseline = 'middle';
  // Position + lap, top left.
  panel(ctx, 18, 16, 196, 86);
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 44px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${ordinal(player.place)}`, 34, 48);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(`/ ${game.karts.length}`, 112, 54);
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, game.totalLaps)} / ${game.totalLaps}`, 34, 84);
  // Times, top centre.
  panel(ctx, view.w / 2 - 130, 16, 260, 62);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = '900 27px ui-monospace, monospace';
  ctx.fillText(formatTime(game.raceTime), view.w / 2, 38);
  ctx.font = 'bold 14px system-ui, sans-serif'; ctx.fillStyle = '#cfe8ff';
  ctx.fillText(`BEST LAP  ${formatTime(player.bestLap)}`, view.w / 2, 64);
  // Item slot, top right.
  panel(ctx, view.w - 150, 16, 132, 86);
  ctx.fillStyle = '#cfe8ff'; ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('ITEM  [SPACE]', view.w - 84, 32);
  if (player.item) {
    const info = ITEM_INFO[player.item];
    ctx.fillStyle = info.color;
    roundRect(ctx, view.w - 112, 42, 56, 48, 12); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '30px system-ui, sans-serif';
    ctx.fillText(info.icon, view.w - 84, 67);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(info.label, view.w - 84, 97 - 2);
  } else if (player.itemRoll > 0) {
    ctx.fillStyle = '#fff'; ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('?', view.w - 84, 68);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
    roundRect(ctx, view.w - 112, 42, 56, 48, 12); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('grab a ?', view.w - 84, 67);
  }
  // Standings, left under the lap panel.
  const order = [...game.karts].sort((a, b) => a.place - b.place);
  panel(ctx, 18, 114, 168, 24 + order.length * 24);
  ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui, sans-serif';
  order.forEach((kart, i) => {
    const y = 132 + i * 24;
    ctx.fillStyle = RACERS[kart.index].color;
    ctx.beginPath(); ctx.arc(38, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#ffd23f' : '#fff';
    ctx.fillText(`${kart.place}. ${RACERS[kart.index].name}`, 52, y);
    if (kart.finished) { ctx.fillStyle = '#8dff9a'; ctx.fillText('FIN', 140, y); }
  });
  drawMinimap(ctx, game, view);
  // Speedometer, bottom right.
  const kmh = Math.round(Math.abs(player.speed) * 0.32);
  panel(ctx, view.w - 178, view.h - 96, 160, 78);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(String(kmh), view.w - 112, view.h - 62);
  ctx.font = 'bold 14px system-ui, sans-serif'; ctx.fillStyle = '#cfe8ff';
  ctx.fillText('km/h', view.w - 58, view.h - 50);
  ctx.fillStyle = player.boost > 0 ? '#ff9f1c' : 'rgba(255,255,255,0.25)';
  roundRect(ctx, view.w - 160, view.h - 34, 124 * Math.min(1, Math.abs(player.speed) / 620), 8, 4);
  ctx.fill();
  // Controls hint, bottom left.
  ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(10,14,22,0.55)';
  roundRect(ctx, 16, view.h - 44, 560, 30, 9); ctx.fill();
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText('WASD / arrows drive · SHIFT drift · SPACE item · P pause · M mute', 28, view.h - 28);
  // Toast message.
  if (game.toast && game.toastTime > 0) {
    ctx.textAlign = 'center';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(18,20,28,0.75)';
    ctx.strokeText(game.toast, view.w / 2, 138);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(game.toast, view.w / 2, 138);
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(14,18,28,0.72)';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 14); ctx.stroke();
}

export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

function drawMinimap(ctx, game, view) {
  const w = 196, h = 168, x = view.w - w - 18, y = 114;
  panel(ctx, x, y, w, h);
  const samples = game.track.samples;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min((w - 28) / (maxX - minX), (h - 28) / (maxY - minY));
  const ox = x + w / 2 - (minX + maxX) / 2 * scale;
  const oy = y + h / 2 - (minY + maxY) / 2 * scale;
  ctx.beginPath();
  samples.forEach((s, i) => {
    const px = ox + s.x * scale, py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 7; ctx.stroke();
  ctx.strokeStyle = '#4b4f57'; ctx.lineWidth = 4; ctx.stroke();
  for (const kart of game.karts) {
    ctx.fillStyle = RACERS[kart.index].color;
    ctx.strokeStyle = kart.isPlayer ? '#ffd23f' : '#fff';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(ox + kart.x * scale, oy + kart.y * scale, kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

export function drawCountdown(ctx, game, view) {
  const t = game.countdown;
  const label = t > 0.6 ? String(Math.ceil(t - 0.6)) : 'GO!';
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // Traffic lights.
  panel(ctx, view.w / 2 - 96, 104, 192, 64);
  for (let i = 0; i < 3; i++) {
    const lit = t <= 0.6 ? true : (3 - Math.ceil(t - 0.6)) >= i;
    ctx.fillStyle = t <= 0.6 ? '#35d95f' : lit ? '#e33f36' : '#3a3f47';
    ctx.beginPath(); ctx.arc(view.w / 2 - 56 + i * 56, 136, 21, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(view.w / 2 - 63 + i * 56, 129, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = '900 110px system-ui, sans-serif';
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(18,20,28,0.8)';
  ctx.strokeText(label, view.w / 2, view.h / 2 - 60);
  ctx.fillStyle = t <= 0.6 ? '#35d95f' : '#ffd23f';
  ctx.fillText(label, view.w / 2, view.h / 2 - 60);
  ctx.restore();
}

export function button(ctx, x, y, w, h, label, active, hover) {
  ctx.save();
  ctx.fillStyle = active ? '#e33f36' : hover ? 'rgba(255,255,255,0.28)' : 'rgba(14,18,28,0.78)';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.45)';
  ctx.lineWidth = active ? 3 : 2;
  roundRect(ctx, x, y, w, h, 14); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '900 21px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  return { x, y, w, h };
}
