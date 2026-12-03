import { createNucleus, nucleusSvg, prepareDecay, sceneRadius } from './nucleus-toolkit.js';

const modes = { alpha: 'alpha', neutron: 'betaMinus', proton: 'betaPlus' };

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
    const highlight = index === 0 || (index === 1 && mode !== 'alpha') ? transition?.ids : undefined;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 220 208');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = nucleusSvg(model, {
      x: 110, y: 104, scale: inset ? 32 / sceneRadius(model) : scale,
    }, { highlight, excited: Boolean(figure.dataset.excited) });
    figure.prepend(svg);
  });
}
