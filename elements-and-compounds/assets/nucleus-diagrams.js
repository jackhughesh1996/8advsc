import { createNucleus, nucleusSvg, prepareDecay, sceneRadius } from './nucleus-toolkit.js';

const modes = { alpha: 'alpha', neutron: 'betaMinus', proton: 'betaPlus' };

function setSvgGroupMarkup(group, markup) {
  const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  host.innerHTML = markup;
  group.replaceChildren(...host.childNodes);
}

for (const reaction of document.querySelectorAll('.nucleus-reaction')) {
  const figures = [...reaction.querySelectorAll('.nucleus-model[data-protons]')];
  const models = figures.map(({ dataset }) => createNucleus(Number(dataset.protons), Number(dataset.neutrons)));
  if (!models.length) continue;

  const mode = modes[figures[0].dataset.highlight];
  const transition = mode ? prepareDecay(models[0], mode) : null;
  if (transition) models[1] = transition.daughter;
  if (mode === 'alpha') models[2] = transition.cluster;
  const scale = 88 / Math.max(...models.map(sceneRadius));

  figures.forEach((figure, index) => {
    const model = models[index];
    const inset = mode === 'alpha' && index === 2;
    const enlarged = figure.dataset.enlarged !== undefined;
    const count = Math.max(1, Number(figure.dataset.count) || 1);
    const highlight = index === 0 || (index === 1 && mode !== 'alpha') ? transition?.ids : undefined;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 220 208');
    svg.setAttribute('aria-hidden', 'true');

    if (count === 3 && model.length === 1) {
      const r = enlarged ? 24 : Math.max(20, scale);
      const positions = [
        { x: 74, y: 78, scale: r },
        { x: 146, y: 78, scale: r },
        { x: 110, y: 136, scale: r },
      ];
      svg.innerHTML = positions.map((pos) => nucleusSvg(model, pos)).join('');
    } else {
      const figScale = inset
        ? 32 / sceneRadius(model)
        : enlarged
          ? 28 / sceneRadius(model)
          : scale;
      svg.innerHTML = nucleusSvg(model, {
        x: 110, y: 104, scale: figScale,
      }, { highlight, excited: Boolean(figure.dataset.excited) });
    }
    figure.prepend(svg);
  });
}

for (const diagram of document.querySelectorAll('[data-mass-defect-diagram]')) {
  const protonsGroup = diagram.querySelector('[data-puzzle-protons]');
  const heliumGroup = diagram.querySelector('[data-puzzle-helium]');
  if (protonsGroup) {
    const proton = createNucleus(1, 0);
    const positions = [
      { x: 74, y: 70, scale: 15 },
      { x: 136, y: 70, scale: 15 },
      { x: 74, y: 108, scale: 15 },
      { x: 136, y: 108, scale: 15 },
    ];
    setSvgGroupMarkup(protonsGroup, positions.map((pos) => nucleusSvg(proton, pos)).join(''));
  }
  if (heliumGroup) {
    const helium4 = createNucleus(2, 2);
    setSvgGroupMarkup(heliumGroup, nucleusSvg(helium4, { x: 355, y: 90, scale: 17 }));
  }
}
