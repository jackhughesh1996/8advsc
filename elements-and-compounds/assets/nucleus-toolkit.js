// Geometry is a schematic packed cluster, in units of one nucleon radius.
const geometryCache = new Map();
const cacheLimit = 64;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function createNucleus(Z, N) {
  if (![Z, N].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new RangeError('Expected non-negative integer nucleon counts');
  }
  const key = `${Z}:${N}`;
  if (geometryCache.has(key)) return geometryCache.get(key);
  const A = Z + N;
  const rand = mulberry32(A * 997 + Z * 37);
  const points = [];
  if (A === 1) {
    points.push({ x: 0, y: 0, z: 0 });
  } else if (A === 2) {
    points.push({ x: -0.36, y: -0.1, z: 0 }, { x: 0.36, y: 0.1, z: 0 });
  } else if (A === 4) {
    // Show all four nucleons from the default camera.
    points.push({ x: -0.34, y: -0.33, z: 0.23 }, { x: 0.34, y: 0.33, z: 0.23 },
      { x: 0.34, y: -0.33, z: -0.23 }, { x: -0.34, y: 0.33, z: -0.23 });
  } else if (A === 3) {
    points.push({ x: -0.45, y: -0.25, z: 0.25 });
    points.push({ x: 0.45, y: -0.25, z: 0.35 });
    points.push({ x: 0.0, y: 0.46, z: 0.15 });
  } else {
    let placed = 0;
    let shellIdx = 0;
    const shellCounts = [];
    while (placed < A) {
      const cap = shellIdx === 0 ? (A <= 16 ? 2 : 1) : Math.round(4 * Math.PI * Math.pow(shellIdx * 1.12, 2));
      const count = Math.min(A - placed, Math.max(1, cap));
      shellCounts.push(count);
      placed += count;
      shellIdx++;
    }

    const maxShell = Math.max(1, shellCounts.length - 1);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let s = 0; s < shellCounts.length; s++) {
      const count = shellCounts[s];
      const rBase = shellCounts.length === 1 ? 0.5 : (s === 0 && count === 1 ? 0 : (s / maxShell) * 0.92 + (A <= 16 ? 0.1 : 0.04));
      for (let k = 0; k < count; k++) {
        if (count === 1 && s === 0) {
          points.push({ x: 0, y: 0, z: 0 });
          continue;
        }
        const y = count === 1 ? 0 : 1 - (2 * (k + 0.5)) / count;
        const radialXY = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = k * goldenAngle + s * 1.15;
        const jitter = 0.04 * (rand() - 0.5);
        const r = Math.min(0.98, Math.max(0.05, rBase + jitter));
        points.push({
          x: Math.cos(theta) * radialXY * r,
          y: y * r,
          z: Math.sin(theta) * radialXY * r
        });
      }
    }

    const steps = A > 120 ? 6 : 12;
    const minDist = 1.65 / Math.cbrt(A);
    for (let iter = 0; iter < steps; iter++) {
      for (let i = 0; i < A; i++) {
        let fx = -points[i].x * 0.08;
        let fy = -points[i].y * 0.08;
        let fz = -points[i].z * 0.08;
        for (let j = 0; j < A; j++) {
          if (i === j) continue;
          const dx = points[i].x - points[j].x;
          const dy = points[i].y - points[j].y;
          const dz = points[i].z - points[j].z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 0.00001 && d2 < minDist * minDist) {
            const d = Math.sqrt(d2);
            const push = (minDist - d) * 0.18;
            fx += (dx / d) * push;
            fy += (dy / d) * push;
            fz += (dz / d) * push;
          }
        }
        points[i].x += fx;
        points[i].y += fy;
        points[i].z += fz;
        const mag = Math.hypot(points[i].x, points[i].y, points[i].z);
        if (mag > 0.96) {
          points[i].x = (points[i].x / mag) * 0.96;
          points[i].y = (points[i].y / mag) * 0.96;
          points[i].z = (points[i].z / mag) * 0.96;
        }
      }
    }
  }
  const order = points.map((_, i) => i);
  for (let i = A - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const protons = new Set(A === 4 && Z === 2 ? [0, 1] : order.slice(0, Z));
  const radius = A <= 4 ? 0.42 : 1.28 / Math.pow(A, 0.34);
  const model = Object.freeze(points.map(({ x, y, z }, id) => Object.freeze({
    id, x: x / radius, y: y / radius, z: z / radius, isProton: protons.has(id),
  })));
  if (geometryCache.size >= cacheLimit) geometryCache.delete(geometryCache.keys().next().value);
  geometryCache.set(key, model);
  return model;
}

export function sceneRadius(model) {
  return model.reduce((r, p) => Math.max(r, Math.hypot(p.x, p.y, p.z) + 1), 1);
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function prepareDecay(parent, mode) {
  let affected = [];
  let emitted;
  const front = [...parent].sort((a, b) => b.z - a.z || a.id - b.id);
  if (mode === 'alpha') {
    let best = Infinity;
    const protons = parent.filter(p => p.isProton);
    const neutrons = parent.filter(p => !p.isProton);
    if (protons.length < 2 || neutrons.length < 2) throw new RangeError('Alpha decay requires 2p and 2n');
    // Prefer particles whose outlines can actually be seen from the default camera.
    const surface = front.filter(p => {
      let visible = 0;
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const x = p.x + Math.cos(angle);
        const y = p.y + Math.sin(angle);
        if (!front.some(q => q.z > p.z && Math.hypot(x - q.x, y - q.y) < 1)) visible++;
      }
      return visible >= 4;
    });
    const visibleProtons = surface.filter(p => p.isProton);
    const visibleNeutrons = surface.filter(p => !p.isProton);
    const nearbyProtons = visibleProtons.length >= 2 ? visibleProtons : protons;
    const nearbyNeutrons = visibleNeutrons.length >= 2 ? visibleNeutrons : neutrons;
    for (const anchor of surface.length ? surface : front) {
      const nearest = group => [...group].sort((a, b) => distance(a, anchor) - distance(b, anchor) || a.id - b.id).slice(0, 2);
      const group = [...nearest(nearbyProtons), ...nearest(nearbyNeutrons)];
      const diameter = Math.max(...group.flatMap(a => group.map(b => distance(a, b))));
      const score = diameter + 0.26 * (front[0].z - anchor.z) - 0.13 * anchor.x;
      if (score < best) {
        best = score;
        affected = group;
      }
    }
    emitted = 'helium-4';
  } else if (mode === 'betaMinus' || mode === 'betaPlus') {
    const target = front.find(p => p.isProton === (mode === 'betaPlus'));
    if (!target) throw new RangeError('No eligible nucleon for beta decay');
    affected = [target];
    emitted = mode === 'betaMinus' ? 'electron' : 'positron';
  } else if (mode === 'gamma') {
    emitted = 'photon';
  } else {
    throw new RangeError(`Unknown decay mode: ${mode}`);
  }
  const ids = new Set(affected.map(p => p.id));
  const daughter = mode === 'alpha'
    ? parent.filter(p => !ids.has(p.id))
    : parent.map(p => ids.has(p.id) ? { ...p, isProton: !p.isProton } : p);
  const cluster = mode === 'alpha' ? createNucleus(2, 2).map((p, i) => ({ ...p, id: affected[i].id })) : [];
  return { daughter, ids, cluster, emitted };
}

export function projectNucleus(model, { x = 0, y = 0, scale = 1, yaw = 0 } = {}) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const depthScale = model.length < 5 ? 2 : 5;
  return model.map(p => ({
    ...p, sx: x + (p.x * cos + p.z * sin) * scale, sy: y + p.y * scale,
    sz: (p.z * cos - p.x * sin) / depthScale, r: scale,
  })).sort((a, b) => a.sz - b.sz || a.id - b.id);
}


const neutron = [[241,245,249], [148,163,184], [71,85,105]];
const proton = [[252,165,165], [201,51,54], [127,29,29]];
const stops = [0, 0.55, 1];

function particleStyle({ isProton, sz = 0, r, colorMix = Number(isProton), highlightU = 0, forceSymbol = false }) {
  const shade = 0.76 + 0.24 * Math.max(0, Math.min(1, (sz + 1) / 2));
  const colors = neutron.map((rgb, i) => `rgb(${rgb.map((c, j) => Math.round((c + (proton[i][j] - c) * colorMix) * shade)).join(',')})`);
  return { colors, line: Math.max(0.6, r * 0.11), ring: highlightU,
    plus: colorMix >= 0.5 && (r >= 7.5 || forceSymbol), mark: r * 0.34 };
}

export function paintNucleon(ctx, particle) {
  const { sx: x, sy: y, r } = particle;
  const { colors, line, ring, plus, mark } = particleStyle(particle);
  const gradient = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.08, x, y, r);
  colors.forEach((c, i) => gradient.addColorStop(stops[i], c));
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.lineWidth = line;
  ctx.strokeStyle = colors[2];
  ctx.stroke();
  if (ring) {
    ctx.strokeStyle = `rgba(217,136,0,${ring})`;
    ctx.lineWidth = Math.max(1.4, r * 0.23);
    ctx.stroke();
  }
  if (plus) {
    ctx.beginPath();
    ctx.moveTo(x - mark, y);
    ctx.lineTo(x + mark, y);
    ctx.moveTo(x, y - mark);
    ctx.lineTo(x, y + mark);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, r * 0.20);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

let nextGraphic = 0;
export function nucleusSvg(model, view, { highlight = new Set(), excited = false } = {}) {
  const key = `nucleus-style-${nextGraphic++}`;
  const particles = projectNucleus(model, view);
  const gradients = new Map();
  const dots = particles.map(p => {
    const { sx: x, sy: y, r } = p;
    const { colors, line, plus, mark } = particleStyle(p);
    const palette = colors.join('|');
    if (!gradients.has(palette)) gradients.set(palette, gradients.size);
    const gradient = `${key}-${gradients.get(palette)}`;
    const ring = highlight.has(p.id);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${gradient})" stroke="${ring ? '#d98800' : colors[2]}" stroke-width="${ring ? Math.max(1.4, r * 0.23) : line}" data-nucleon="${p.isProton ? 'p' : 'n'}" data-particle-id="${p.id}"${ring ? ' data-highlighted=""' : ''}/>` +
      (plus ? `<path d="M${x-mark},${y}h${2*mark}M${x},${y-mark}v${2*mark}" stroke="#fff" stroke-width="${Math.max(1,r*0.20)}" stroke-linecap="round"/>` : '');
  }).join('');
  const defs = [...gradients].map(([palette, id]) =>
    `<radialGradient id="${key}-${id}" cx="50%" cy="50%" r="50%" fx="34%" fy="34%" fr="4%">${palette.split('|').map((c,i) => `<stop offset="${stops[i]}" stop-color="${c}"/>`).join('')}</radialGradient>`).join('');
  const halo = excited ? `<circle cx="${view.x ?? 0}" cy="${view.y ?? 0}" r="${sceneRadius(model) * view.scale + 6}" fill="none" stroke="#b45309" stroke-width="2" stroke-dasharray="6 5"/>` : '';
  return `<defs>${defs}</defs>${halo}${dots}`;
}
