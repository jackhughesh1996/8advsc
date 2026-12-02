const svgNS = 'http://www.w3.org/2000/svg';
let nextId = 0;

function append(parent, tag, attributes) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent.append(node);
  return node;
}

function drawNucleus(figure) {
  const { protons, neutrons, highlight, change, excited } = figure.dataset;
  const total = Number(protons) + Number(neutrons);
  const radius = total > 64 ? 4.5 : total > 18 ? 7 : 13;
  const points = [];
  // Use the stability simulation's golden-angle layout and shaded nucleon colours.
  for (let i = 0; i < total; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const distance = i === 0 ? 0 : radius * 1.35 * Math.sqrt(i);
    points.push({
      x: 110 + distance * Math.cos(angle),
      y: 104 + distance * Math.sin(angle),
      proton: Math.round((i + 1) * Number(protons) / total) > Math.round(i * Number(protons) / total),
    });
  }
  if (change) {
    const parentProtons = Number(protons) + (change === 'to-proton' ? -1 : 1);
    for (let i = 0; i < total; i++) {
      points[i].proton = Math.round((i + 1) * parentProtons / total) > Math.round(i * parentProtons / total);
    }
  }
  const highlighted = new Set();
  const select = (proton, count) => {
    let remaining = count;
    for (let i = total - 1; i >= 0 && remaining > 0; i--) {
      if (points[i].proton === proton) {
        highlighted.add(i);
        remaining--;
      }
    }
  };
  if (highlight === 'alpha') {
    select(true, 2);
    select(false, 2);
  } else if (highlight) {
    select(highlight === 'proton', 1);
  }
  if (change) points[[...highlighted][0]].proton = change === 'to-proton';

  const id = `nucleus-${nextId++}`;
  const svg = append(figure, 'svg', { viewBox: '0 0 220 208', 'aria-hidden': 'true' });
  const defs = append(svg, 'defs', {});
  const colours = { p: ['#f87171', '#c93336', '#7f1d1d'], n: ['#94a3b8', '#475569', '#1e293b'] };
  for (const [type, stops] of Object.entries(colours)) {
    const gradient = append(defs, 'radialGradient', { id: `${id}-${type}`, cx: '36%', cy: '34%', r: '65%' });
    stops.forEach((color, i) => append(gradient, 'stop', { offset: [0, 0.55, 1][i], 'stop-color': color }));
  }
  if (excited) append(svg, 'circle', { cx: 110, cy: 104, r: 90, fill: 'none', stroke: '#b45309', 'stroke-width': 3, 'stroke-dasharray': '6 5' });
  points.forEach(({ x, y, proton }, i) => {
    const type = proton ? 'p' : 'n';
    append(svg, 'circle', { cx: x, cy: y, r: radius, fill: `url(#${id}-${type})`, 'data-nucleon': type });
    if (highlighted.has(i)) append(svg, 'circle', { cx: x, cy: y, r: radius, fill: 'none', stroke: '#fbbf24', 'stroke-width': 2 });
  });
  figure.prepend(svg);
}

document.querySelectorAll('.nucleus-model[data-protons]').forEach(drawNucleus);
