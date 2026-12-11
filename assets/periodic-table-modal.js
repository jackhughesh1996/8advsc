/**
 * Shared Interactive Periodic Table Dataset & Modal (All 118 IUPAC Elements)
 *
 * Side-effect-free on import; reused across unit slideshows, presenter tools,
 * Spaced Practice (Plain & Revision), and the Science Arcade Question Terminal.
 */

import { openModal, wireModalClose, escapeHtml, formatChemHtml } from '../elements-and-compounds/assets/modal.js';

const CATEGORY_LABELS = {
  'alkali-metal': 'Alkali Metal',
  'alkaline-earth': 'Alkaline Earth Metal',
  'transition-metal': 'Transition Metal',
  lanthanide: 'Lanthanide',
  actinide: 'Actinide',
  'post-transition': 'Post-Transition Metal',
  metalloid: 'Metalloid',
  nonmetal: 'Non-metal',
  halogen: 'Halogen',
  'noble-gas': 'Noble Gas',
};

const SIMPLE_CLASS_INFO = {
  metal: {
    label: 'Metal',
    summary:
      'Metals sit on the left and centre of the Periodic Table. Most are solid at room temperature, shiny (lustrous), malleable, and good conductors of heat and electricity.',
  },
  metalloid: {
    label: 'Metalloid',
    summary:
      'Metalloids sit along the diagonal staircase between metals and non-metals. They share properties of both—such as looking shiny while acting as semiconductors.',
  },
  nonmetal: {
    label: 'Non-metal',
    summary:
      'Non-metals sit on the upper right (plus Hydrogen at top left). They are generally poor conductors of heat and electricity, and many are gases or brittle solids.',
  },
};

function getSimpleClass(category) {
  if (category === 'metalloid') return 'metalloid';
  if (category === 'nonmetal' || category === 'halogen' || category === 'noble-gas') {
    return 'nonmetal';
  }
  return 'metal';
}

// Tuple format: [number, symbol, name, mass, period, group, category, state, uses, fact, fCol?]
const RAW_ELEMENTS_118 = [
  // Period 1
  [1, 'H', 'Hydrogen', '1.008', 1, 1, 'nonmetal', 'Gas', 'Rocket fuel, ammonia production', 'Lightest and most abundant element in the universe.'],
  [2, 'He', 'Helium', '4.003', 1, 18, 'noble-gas', 'Gas', 'Weather balloons, MRI cooling', 'Unreactive gas with a full outer electron shell.'],
  // Period 2
  [3, 'Li', 'Lithium', '6.94', 2, 1, 'alkali-metal', 'Solid', 'Rechargeable batteries', 'Soft enough to cut with a butter knife and floats on water.'],
  [4, 'Be', 'Beryllium', '9.012', 2, 2, 'alkaline-earth', 'Solid', 'Aerospace alloys, X-ray windows', 'Strong yet very lightweight metal.'],
  [5, 'B', 'Boron', '10.81', 2, 13, 'metalloid', 'Solid', 'Borosilicate lab glassware', 'Helps Pyrex glassware resist sudden heat changes.'],
  [6, 'C', 'Carbon', '12.01', 2, 14, 'nonmetal', 'Solid', 'Pencil graphite, diamonds, fuels', 'Forms the backbone of all organic molecules.'],
  [7, 'N', 'Nitrogen', '14.01', 2, 15, 'nonmetal', 'Gas', 'Makes up 78% of Earth’s air, fertilisers', 'Essential element in proteins and DNA.'],
  [8, 'O', 'Oxygen', '16.00', 2, 16, 'nonmetal', 'Gas', 'Respiration, combustion, water (H<sub>2</sub>O)', 'Makes up about 21% of the air we breathe.'],
  [9, 'F', 'Fluorine', '19.00', 2, 17, 'halogen', 'Gas', 'Toothpaste fluoride compounds', 'The most chemically reactive non-metal.'],
  [10, 'Ne', 'Neon', '20.18', 2, 18, 'noble-gas', 'Gas', 'Glowing glass signs, lasers', 'Glows bright reddish-orange in high-voltage tubes.'],
  // Period 3
  [11, 'Na', 'Sodium', '22.99', 3, 1, 'alkali-metal', 'Solid', 'Table salt (NaCl), street lamps', 'Symbol Na comes from the Latin word "natrium".'],
  [12, 'Mg', 'Magnesium', '24.31', 3, 2, 'alkaline-earth', 'Solid', 'Flares, lightweight alloys', 'Burns with a dazzling bright white flame in oxygen.'],
  [13, 'Al', 'Aluminium', '26.98', 3, 13, 'post-transition', 'Solid', 'Drink cans, foil, aircraft bodies', 'Most abundant metal in Earth’s crust.'],
  [14, 'Si', 'Silicon', '28.09', 3, 14, 'metalloid', 'Solid', 'Computer microchips, glass, sand', 'Semiconductor that powers modern electronics.'],
  [15, 'P', 'Phosphorus', '30.97', 3, 15, 'nonmetal', 'Solid', 'Matchboxes, plant fertilisers', 'Found in bones, teeth, and cell energy molecules.'],
  [16, 'S', 'Sulfur', '32.06', 3, 16, 'nonmetal', 'Solid', 'Vulcanising rubber, sulfuric acid', 'Bright yellow brittle solid found near volcanoes.'],
  [17, 'Cl', 'Chlorine', '35.45', 3, 17, 'halogen', 'Gas', 'Water purification, table salt (NaCl)', 'Pale green toxic gas that forms safe salt when bonded to sodium.'],
  [18, 'Ar', 'Argon', '39.95', 3, 18, 'noble-gas', 'Gas', 'Light bulbs, welding shields', 'Third most common gas in Earth’s atmosphere (~0.93%).'],
  // Period 4
  [19, 'K', 'Potassium', '39.10', 4, 1, 'alkali-metal', 'Solid', 'Fertilisers, essential nerve mineral', 'Symbol K comes from the Latin word "kalium".'],
  [20, 'Ca', 'Calcium', '40.08', 4, 2, 'alkaline-earth', 'Solid', 'Bones, shells, limestone (CaCO<sub>3</sub>)', 'Gives chalk, marble, and seashells their structure.'],
  [21, 'Sc', 'Scandium', '44.96', 4, 3, 'transition-metal', 'Solid', 'Lightweight sports frames, aerospace alloys', 'Silvery-white metal named after Scandinavia.'],
  [22, 'Ti', 'Titanium', '47.87', 4, 4, 'transition-metal', 'Solid', 'Medical implants, aircraft engines, sunscreens', 'As strong as steel yet roughly 45% lighter and corrosion-resistant.'],
  [23, 'V', 'Vanadium', '50.94', 4, 5, 'transition-metal', 'Solid', 'High-strength tool steel, springs', 'Forms brightly coloured compounds in different oxidation states.'],
  [24, 'Cr', 'Chromium', '52.00', 4, 6, 'transition-metal', 'Solid', 'Stainless steel, chrome plating', 'Gives rubies their red colour and emeralds their green colour.'],
  [25, 'Mn', 'Manganese', '54.94', 4, 7, 'transition-metal', 'Solid', 'Steelmaking, alkaline batteries', 'Essential trace nutrient for plants and animals.'],
  [26, 'Fe', 'Iron', '55.85', 4, 8, 'transition-metal', 'Solid', 'Steel bridges, magnets, haemoglobin', 'Symbol Fe comes from Latin "ferrum"; rusts in air and water.'],
  [27, 'Co', 'Cobalt', '58.93', 4, 9, 'transition-metal', 'Solid', 'Rechargeable battery cathodes, blue glass', 'Produces deep cobalt-blue pigments in ceramics and glass.'],
  [28, 'Ni', 'Nickel', '58.69', 4, 10, 'transition-metal', 'Solid', 'Coins, stainless steel, batteries', 'Magnetic silvery metal resistant to corrosion.'],
  [29, 'Cu', 'Copper', '63.55', 4, 11, 'transition-metal', 'Solid', 'Electrical wiring, plumbing pipes', 'Symbol Cu comes from Latin "cuprum"; excellent conductor.'],
  [30, 'Zn', 'Zinc', '65.38', 4, 12, 'transition-metal', 'Solid', 'Galvanising steel, brass alloy', 'Protects iron from rusting when used as a coating.'],
  [31, 'Ga', 'Gallium', '69.72', 4, 13, 'post-transition', 'Solid', 'LEDs, solar panels, thermometers', 'Solid at 20 °C, but melts in your hand at 29.8 °C.'],
  [32, 'Ge', 'Germanium', '72.63', 4, 14, 'metalloid', 'Solid', 'Fibre optics, infrared lenses, electronics', 'Key semiconductor used in early transistors.'],
  [33, 'As', 'Arsenic', '74.92', 4, 15, 'metalloid', 'Solid', 'Semiconductor wafers, wood preservatives', 'Well-known toxic metalloid found in minerals.'],
  [34, 'Se', 'Selenium', '78.97', 4, 16, 'nonmetal', 'Solid', 'Photocopiers, solar cells, glass tinting', 'Conducts electricity better when light shines on it.'],
  [35, 'Br', 'Bromine', '79.90', 4, 17, 'halogen', 'Liquid', 'Flame retardants, water treatment', 'The only non-metal element that is a liquid at room temperature.'],
  [36, 'Kr', 'Krypton', '83.80', 4, 18, 'noble-gas', 'Gas', 'High-speed photography flashes, lasers', 'Unreactive gas whose name comes from Greek "kryptos" (hidden).'],
  // Period 5
  [37, 'Rb', 'Rubidium', '85.47', 5, 1, 'alkali-metal', 'Solid', 'Atomic clocks, research vacuum tubes', 'Reacts violently with water and ignites in air.'],
  [38, 'Sr', 'Strontium', '87.62', 5, 2, 'alkaline-earth', 'Solid', 'Red fireworks and emergency flares', 'Burns with a brilliant crimson-red flame.'],
  [39, 'Y', 'Yttrium', '88.91', 5, 3, 'transition-metal', 'Solid', 'LED phosphors, camera lenses, lasers', 'Named after the Swedish village of Ytterby.'],
  [40, 'Zr', 'Zirconium', '91.22', 5, 4, 'transition-metal', 'Solid', 'Nuclear reactor cladding, ceramic knives', 'Resistant to extreme heat and chemical corrosion.'],
  [41, 'Nb', 'Niobium', '92.91', 5, 5, 'transition-metal', 'Solid', 'Superconducting MRI magnets, jet alloys', 'Strengthens steel alloys used in gas pipelines.'],
  [42, 'Mo', 'Molybdenum', '95.95', 5, 6, 'transition-metal', 'Solid', 'High-temperature steel alloys, lubricants', 'Very high melting point (2,623 °C).'],
  [43, 'Tc', 'Technetium', '[98]', 5, 7, 'transition-metal', 'Solid', 'Hospital medical imaging tracers', 'Lightest element with no stable isotopes; first artificially made element.'],
  [44, 'Ru', 'Ruthenium', '101.07', 5, 8, 'transition-metal', 'Solid', 'Electrical contacts, chemical catalysts', 'Hard silvery metal in the platinum group.'],
  [45, 'Rh', 'Rhodium', '102.91', 5, 9, 'transition-metal', 'Solid', 'Catalytic converters, white gold plating', 'Highly reflective and extremely resistant to tarnishing.'],
  [46, 'Pd', 'Palladium', '106.42', 5, 10, 'transition-metal', 'Solid', 'Catalytic converters, electronics, dentistry', 'Can absorb up to 900 times its own volume of hydrogen gas.'],
  [47, 'Ag', 'Silver', '107.87', 5, 11, 'transition-metal', 'Solid', 'Jewellery, mirrors, electronics', 'Symbol Ag comes from Latin "argentum"; highest electrical conductivity.'],
  [48, 'Cd', 'Cadmium', '112.41', 5, 12, 'transition-metal', 'Solid', 'Nickel-cadmium batteries, pigments', 'Soft bluish metal that is toxic and now strictly regulated.'],
  [49, 'In', 'Indium', '114.82', 5, 13, 'post-transition', 'Solid', 'Touchscreen transparent coatings, solders', 'Makes a high-pitched "cry" sound when a pure bar is bent.'],
  [50, 'Sn', 'Tin', '118.71', 5, 14, 'post-transition', 'Solid', 'Solder, bronze alloy, food cans', 'Symbol Sn comes from Latin "stannum".'],
  [51, 'Sb', 'Antimony', '121.76', 5, 15, 'metalloid', 'Solid', 'Flame-retardant plastics, lead batteries', 'Symbol Sb comes from Latin "stibium".'],
  [52, 'Te', 'Tellurium', '127.60', 5, 16, 'metalloid', 'Solid', 'Cadmium-telluride solar panels, alloys', 'Silvery metalloid named after Earth ("tellus").'],
  [53, 'I', 'Iodine', '126.90', 5, 17, 'halogen', 'Solid', 'Antiseptic solutions, iodised table salt', 'Dark purple-black crystals that sublime into violet vapour.'],
  [54, 'Xe', 'Xenon', '131.29', 5, 18, 'noble-gas', 'Gas', 'Ion spacecraft thrusters, bright car headlights', 'Heavy noble gas capable of forming compounds with fluorine.'],
  // Period 6 (Main + Lanthanides 57–71)
  [55, 'Cs', 'Cesium', '132.91', 6, 1, 'alkali-metal', 'Solid', 'Ultra-accurate atomic clocks', 'Soft golden metal that melts just above room temperature (28.5 °C).'],
  [56, 'Ba', 'Barium', '137.33', 6, 2, 'alkaline-earth', 'Solid', 'Medical X-ray contrast drinks, green fireworks', 'Burns with a bright apple-green flame.'],
  [57, 'La', 'Lanthanum', '138.91', 6, 3, 'lanthanide', 'Solid', 'Hybrid car batteries, camera lenses', 'First element of the lanthanide series.', 4],
  [58, 'Ce', 'Cerium', '140.12', 6, 3, 'lanthanide', 'Solid', 'Lighter flints, glass polishing powder', 'Most abundant of all rare-earth metals.', 5],
  [59, 'Pr', 'Praseodymium', '140.91', 6, 3, 'lanthanide', 'Solid', 'Welder’s goggles, strong aircraft magnets', 'Gives glass a bright yellow-green tint.', 6],
  [60, 'Nd', 'Neodymium', '144.24', 6, 3, 'lanthanide', 'Solid', 'Ultra-strong headphones and wind-turbine magnets', 'Creates the strongest permanent magnets known.', 7],
  [61, 'Pm', 'Promethium', '[145]', 6, 3, 'lanthanide', 'Solid', 'Miniature nuclear batteries, luminous paint', 'The only radioactive lanthanide element.', 8],
  [62, 'Sm', 'Samarium', '150.36', 6, 3, 'lanthanide', 'Solid', 'High-temperature magnets, guitar pickups', 'Magnets stay strong even at very high temperatures.', 9],
  [63, 'Eu', 'Europium', '151.96', 6, 3, 'lanthanide', 'Solid', 'Anti-counterfeit banknote ink, LED phosphors', 'Glows bright red or blue under ultraviolet light.', 10],
  [64, 'Gd', 'Gadolinium', '157.25', 6, 3, 'lanthanide', 'Solid', 'MRI medical scan contrast agents', 'Strongly magnetic at low temperatures.', 11],
  [65, 'Tb', 'Terbium', '158.93', 6, 3, 'lanthanide', 'Solid', 'Green screen phosphors, solid-state speakers', 'One of four elements named after Ytterby, Sweden.', 12],
  [66, 'Dy', 'Dysprosium', '162.50', 6, 3, 'lanthanide', 'Solid', 'Electric vehicle motor magnets', 'Helps neodymium magnets keep working when hot.', 13],
  [67, 'Ho', 'Holmium', '164.93', 6, 3, 'lanthanide', 'Solid', 'Medical lasers, magnetic pole concentrators', 'Has the highest magnetic strength of any natural element.', 14],
  [68, 'Er', 'Erbium', '167.26', 6, 3, 'lanthanide', 'Solid', 'Undersea fibre-optic internet amplifiers', 'Turns glass and crystals a delicate pink colour.', 15],
  [69, 'Tm', 'Thulium', '168.93', 6, 3, 'lanthanide', 'Solid', 'Portable X-ray machines, surgical lasers', 'Least abundant non-radioactive rare-earth metal.', 16],
  [70, 'Yb', 'Ytterbium', '173.05', 6, 3, 'lanthanide', 'Solid', 'Optical lattice clocks, industrial lasers', 'Used in experimental ultra-precise atomic clocks.', 17],
  [71, 'Lu', 'Lutetium', '174.97', 6, 3, 'lanthanide', 'Solid', 'PET medical scanner detectors, oil refining', 'Densest and hardest of the lanthanide elements.', 18],
  [72, 'Hf', 'Hafnium', '178.49', 6, 4, 'transition-metal', 'Solid', 'Computer microchip gates, nuclear control rods', 'Absorbs neutrons effectively without corroding.'],
  [73, 'Ta', 'Tantalum', '180.95', 6, 5, 'transition-metal', 'Solid', 'Smartphone capacitors, surgical instruments', 'Extremely resistant to acid corrosion.'],
  [74, 'W', 'Tungsten', '183.84', 6, 6, 'transition-metal', 'Solid', 'Light bulb filaments, drill bits', 'Symbol W comes from "wolfram"; highest melting point of any pure metal (3,422 °C).'],
  [75, 'Re', 'Rhenium', '186.21', 6, 7, 'transition-metal', 'Solid', 'Jet engine turbine blades, catalysts', 'One of the rarest elements in Earth’s crust.'],
  [76, 'Os', 'Osmium', '190.23', 6, 8, 'transition-metal', 'Solid', 'Fountain pen nibs, electrical contacts', 'Densest naturally occurring element on Earth.'],
  [77, 'Ir', 'Iridium', '192.22', 6, 9, 'transition-metal', 'Solid', 'Spark plugs, deep-sea cable repeaters', 'Rare in Earth’s crust, but common in meteorites from the dinosaur-extinction boundary.'],
  [78, 'Pt', 'Platinum', '195.08', 6, 10, 'transition-metal', 'Solid', 'Catalytic converters, jewellery, lab electrodes', 'Unreactive precious metal that resists corrosion.'],
  [79, 'Au', 'Gold', '196.97', 6, 11, 'transition-metal', 'Solid', 'Jewellery, circuit contacts', 'Symbol Au comes from Latin "aurum"; never tarnishes in air.'],
  [80, 'Hg', 'Mercury', '200.59', 6, 12, 'transition-metal', 'Liquid', 'Scientific barometers, older thermometers', 'Symbol Hg comes from "hydrargyrum"; the only metal that is liquid at room temperature.'],
  [81, 'Tl', 'Thallium', '204.38', 6, 13, 'post-transition', 'Solid', 'Infrared detectors, medical heart scans', 'Soft grey metal named from Greek "thallos" (green shoot) for its green flame spectrum.'],
  [82, 'Pb', 'Lead', '207.2', 6, 14, 'post-transition', 'Solid', 'Radiation shielding, car batteries', 'Symbol Pb comes from Latin "plumbum" (origin of "plumbing").'],
  [83, 'Bi', 'Bismuth', '208.98', 6, 15, 'post-transition', 'Solid', 'Stomach medicine, lead-free solder', 'Forms iridescent rainbow hopper crystals when melted and cooled.'],
  [84, 'Po', 'Polonium', '[209]', 6, 16, 'post-transition', 'Solid', 'Anti-static industrial brushes, space heaters', 'Discovered by Marie and Pierre Curie in 1898 and named after Poland.'],
  [85, 'At', 'Astatine', '[210]', 6, 17, 'metalloid', 'Solid', 'Targeted cancer radiotherapy research', 'Rarest naturally occurring element in Earth’s crust.'],
  [86, 'Rn', 'Radon', '[222]', 6, 18, 'noble-gas', 'Gas', 'Geological earthquake monitoring', 'Colourless, dense radioactive gas formed from radium decay.'],
  // Period 7 (Main + Actinides 89–103)
  [87, 'Fr', 'Francium', '[223]', 7, 1, 'alkali-metal', 'Solid', 'Atomic structure physics research', 'Extremely rare and unstable alkali metal named after France.'],
  [88, 'Ra', 'Radium', '[226]', 7, 2, 'alkaline-earth', 'Solid', 'Historical research, targeted radiation therapy', 'Glows faintly blue in the dark due to radioactivity.'],
  [89, 'Ac', 'Actinium', '[227]', 7, 3, 'actinide', 'Solid', 'Medical cancer immunotherapy research', 'First element of the actinide series.', 4],
  [90, 'Th', 'Thorium', '232.04', 7, 3, 'actinide', 'Solid', 'Gas lantern mantles, next-generation reactor research', 'Weakly radioactive metal named after Thor, Norse god of thunder.', 5],
  [91, 'Pa', 'Protactinium', '231.04', 7, 3, 'actinide', 'Solid', 'Ocean sediment dating, scientific research', 'Rare radioactive metal found in uranium ores.', 6],
  [92, 'U', 'Uranium', '238.03', 7, 3, 'actinide', 'Solid', 'Nuclear power plant fuel, geological dating', 'Heaviest naturally abundant element used to generate nuclear electricity.', 7],
  [93, 'Np', 'Neptunium', '[237]', 7, 3, 'actinide', 'Solid', 'Neutron detection instruments, plutonium production', 'First synthetic transuranium element, named after Neptune.', 8],
  [94, 'Pu', 'Plutonium', '[244]', 7, 3, 'actinide', 'Solid', 'Deep-space probe power batteries (RTGs)', 'Powers spacecraft like Voyager and the Perseverance Mars rover.', 9],
  [95, 'Am', 'Americium', '[243]', 7, 3, 'actinide', 'Solid', 'Household ionisation smoke detectors', 'Tiny safe amounts inside smoke alarms help detect smoke particles.', 10],
  [96, 'Cm', 'Curium', '[247]', 7, 3, 'actinide', 'Solid', 'Mars rover rock-analysis X-ray spectrometers', 'Named in honour of Marie and Pierre Curie.', 11],
  [97, 'Bk', 'Berkelium', '[247]', 7, 3, 'actinide', 'Solid', 'Synthesising heavier elements in labs', 'Named after Berkeley, California, where it was first made.', 12],
  [98, 'Cf', 'Californium', '[251]', 7, 3, 'actinide', 'Solid', 'Airport scanners, reactor startup neutron sources', 'Strong neutron emitter used to detect metal fatigue in aircraft.', 13],
  [99, 'Es', 'Einsteinium', '[252]', 7, 3, 'actinide', 'Solid', 'Heavy-element nuclear physics research', 'Named in honour of physicist Albert Einstein.', 14],
  [100, 'Fm', 'Fermium', '[257]', 7, 3, 'actinide', 'Solid', 'Nuclear chemistry research', 'Heaviest element that can be formed by neutron bombardment.', 15],
  [101, 'Md', 'Mendelevium', '[258]', 7, 3, 'actinide', 'Solid', 'Single-atom chemistry research', 'Named after Dmitri Mendeleev, creator of the Periodic Table.', 16],
  [102, 'No', 'Nobelium', '[259]', 7, 3, 'actinide', 'Solid', 'Nuclear physics research', 'Named after Alfred Nobel, founder of the Nobel Prizes.', 17],
  [103, 'Lr', 'Lawrencium', '[266]', 7, 3, 'actinide', 'Solid', 'Atomic physics research', 'Final member of the actinide series.', 18],
  [104, 'Rf', 'Rutherfordium', '[267]', 7, 4, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after Ernest Rutherford, discoverer of the atomic nucleus.'],
  [105, 'Db', 'Dubnium', '[268]', 7, 5, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after the Joint Institute for Nuclear Research in Dubna.'],
  [106, 'Sg', 'Seaborgium', '[269]', 7, 6, 'transition-metal', 'Solid (predicted)', 'Nuclear chemistry research', 'Named after chemist Glenn Seaborg while he was still alive.'],
  [107, 'Bh', 'Bohrium', '[270]', 7, 7, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after Danish atomic physicist Niels Bohr.'],
  [108, 'Hs', 'Hassium', '[277]', 7, 8, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after the German state of Hesse, where it was synthesised.'],
  [109, 'Mt', 'Meitnerium', '[278]', 7, 9, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Honours physicist Lise Meitner, co-discoverer of nuclear fission.'],
  [110, 'Ds', 'Darmstadtium', '[281]', 7, 10, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after Darmstadt, Germany, where it was discovered in 1994.'],
  [111, 'Rg', 'Roentgenium', '[282]', 7, 11, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after Wilhelm Röntgen, discoverer of X-rays.'],
  [112, 'Cn', 'Copernicium', '[285]', 7, 12, 'transition-metal', 'Solid (predicted)', 'Nuclear physics research', 'Named after astronomer Nicolaus Copernicus.'],
  [113, 'Nh', 'Nihonium', '[286]', 7, 13, 'post-transition', 'Solid (predicted)', 'Nuclear physics research', 'First element discovered in Asia; named from "Nihon" (Japan).'],
  [114, 'Fl', 'Flerovium', '[289]', 7, 14, 'post-transition', 'Solid (predicted)', 'Nuclear physics research', 'Superheavy element made only a few atoms at a time in particle accelerators.'],
  [115, 'Mc', 'Moscovium', '[290]', 7, 15, 'post-transition', 'Solid (predicted)', 'Nuclear physics research', 'Short-lived synthetic element named after the Moscow region.'],
  [116, 'Lv', 'Livermorium', '[293]', 7, 16, 'post-transition', 'Solid (predicted)', 'Nuclear physics research', 'Named after Lawrence Livermore National Laboratory.'],
  [117, 'Ts', 'Tennessine', '[294]', 7, 17, 'halogen', 'Solid (predicted)', 'Nuclear physics research', 'Second-heaviest known element, named after Tennessee.'],
  [118, 'Og', 'Oganesson', '[294]', 7, 18, 'noble-gas', 'Solid (predicted)', 'Nuclear physics research', 'Heaviest known element (118 protons), named after physicist Yuri Oganessian.'],
];

// Scientific reference values: [electronegativity (Pauling), atomicRadiusPm, shells[], cosmicAbundance (Si = 1e6)]
const ELEMENT_SCIENCE_DATA = {
  1: [2.20, 53, [1], 2.43e10],
  2: [null, 31, [2], 2.34e9],
  3: [0.98, 167, [2, 1], 55.5],
  4: [1.57, 112, [2, 2], 0.60],
  5: [2.04, 87, [2, 3], 17.3],
  6: [2.55, 67, [2, 4], 7.19e6],
  7: [3.04, 56, [2, 5], 2.12e6],
  8: [3.44, 48, [2, 6], 1.41e7],
  9: [3.98, 42, [2, 7], 804],
  10: [null, 38, [2, 8], 3.29e6],
  11: [0.93, 190, [2, 8, 1], 5.77e4],
  12: [1.31, 145, [2, 8, 2], 1.03e6],
  13: [1.61, 118, [2, 8, 3], 8.46e4],
  14: [1.90, 111, [2, 8, 4], 1.00e6],
  15: [2.19, 98, [2, 8, 5], 8.30e3],
  16: [2.58, 88, [2, 8, 6], 4.21e5],
  17: [3.16, 79, [2, 8, 7], 5.17e3],
  18: [null, 71, [2, 8, 8], 9.27e4],
  19: [0.82, 243, [2, 8, 8, 1], 3.76e3],
  20: [1.00, 194, [2, 8, 8, 2], 6.04e4],
  21: [1.36, 184, [2, 8, 9, 2], 34.4],
  22: [1.54, 176, [2, 8, 10, 2], 2.47e3],
  23: [1.63, 171, [2, 8, 11, 2], 286],
  24: [1.66, 166, [2, 8, 13, 1], 1.31e4],
  25: [1.55, 161, [2, 8, 13, 2], 9.22e3],
  26: [1.83, 156, [2, 8, 14, 2], 8.48e5],
  27: [1.88, 152, [2, 8, 15, 2], 2.35e3],
  28: [1.91, 149, [2, 8, 16, 2], 4.90e4],
  29: [1.90, 145, [2, 8, 18, 1], 541],
  30: [1.65, 142, [2, 8, 18, 2], 1.30e3],
  35: [2.96, 94, [2, 8, 18, 7], null],
  36: [null, 88, [2, 8, 18, 8], null],
  37: [0.82, 265, [2, 8, 18, 8, 1], null],
  47: [1.93, 165, [2, 8, 18, 18, 1], null],
  53: [2.66, 115, [2, 8, 18, 18, 7], null],
  54: [null, 108, [2, 8, 18, 18, 8], null],
  55: [0.79, 298, [2, 8, 18, 18, 8, 1], null],
  79: [2.54, 174, [2, 8, 18, 32, 18, 1], null],
  92: [1.38, 175, [2, 8, 18, 32, 21, 9, 2], null],
};

export const ELEMENTS = RAW_ELEMENTS_118.map(
  ([number, symbol, name, mass, period, group, category, state, uses, fact, fCol = null]) => {
    const simpleClass = getSimpleClass(category);
    const sci = ELEMENT_SCIENCE_DATA[number] || [null, null, null, null];
    return {
      number,
      symbol,
      name,
      mass,
      period,
      group,
      category,
      categoryLabel: CATEGORY_LABELS[category] || category,
      simpleClass,
      simpleLabel: SIMPLE_CLASS_INFO[simpleClass].label,
      state,
      uses,
      fact,
      fCol,
      electronegativity: sci[0],
      radiusPm: sci[1],
      shells: sci[2],
      cosmicAbundance: sci[3],
    };
  }
);

export function ensurePeriodicTableModal({ showTimerButton = true } = {}) {
  let modal = document.getElementById('periodic-table-modal');
  if (modal) {
    const existingTimerBtn = modal.querySelector('#pt-timer-toggle');
    if (existingTimerBtn) {
      existingTimerBtn.hidden = !showTimerButton;
    }
    return modal;
  }

  modal = document.createElement('div');
  modal.id = 'periodic-table-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'pt-modal-title');

  const detailedCategories = [
    { id: 'all', label: 'All Elements (118)' },
    { id: 'alkali-metal', label: 'Alkali Metals' },
    { id: 'alkaline-earth', label: 'Alkaline Earth' },
    { id: 'transition-metal', label: 'Transition Metals' },
    { id: 'lanthanide', label: 'Lanthanides' },
    { id: 'actinide', label: 'Actinides' },
    { id: 'post-transition', label: 'Post-Transition' },
    { id: 'metalloid', label: 'Metalloids' },
    { id: 'nonmetal', label: 'Non-metals' },
    { id: 'halogen', label: 'Halogens' },
    { id: 'noble-gas', label: 'Noble Gases' },
  ];

  const simplifiedCategories = [
    { id: 'all', label: 'All Elements (118)', swatch: '' },
    { id: 'metal', label: 'Metals (92)', swatch: 'class-metal' },
    { id: 'metalloid', label: 'Metalloids (7)', swatch: 'class-metalloid' },
    { id: 'nonmetal', label: 'Non-metals (19)', swatch: 'class-nonmetal' },
  ];

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="pt-modal-title">Interactive Periodic Table</h2>
          <p class="meta-line" id="pt-modal-subtitle">All 118 elements · Detailed view with families, atomic mass, state, and uses</p>
        </div>
        <div class="modal-header-actions">
          <button type="button" class="btn btn-secondary btn-sm pt-timer-trigger" id="pt-timer-toggle" data-pt-timer-toggle title="Toggle Classroom Timer (T)" ${showTimerButton ? '' : 'hidden'}>
            Timer
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-close-modal="periodic-table-modal" aria-label="Close Periodic Table">
            Close
          </button>
        </div>
      </div>
      <div class="modal-body">
        <div class="pt-toolbar">
          <div class="pt-toolbar-top">
            <div class="pt-view-switch" role="group" aria-label="Periodic table display mode">
              <button type="button" class="pt-view-btn is-active" data-pt-view="detailed" aria-pressed="true">
                Detailed View
              </button>
              <button type="button" class="pt-view-btn" data-pt-view="simplified" aria-pressed="false">
                Simplified (Metals / Metalloids / Non-metals)
              </button>
            </div>
          </div>
          <div class="pt-filter-bar" id="pt-filter-bar" role="group" aria-label="Filter elements"></div>
        </div>
        <div class="pt-layout">
          <div class="pt-grid-scroll">
            <div class="pt-grid" id="pt-grid-cells"></div>
          </div>
          <aside class="pt-inspector" id="pt-inspector" aria-live="polite"></aside>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const ptTimerBtn = modal.querySelector('#pt-timer-toggle');
  ptTimerBtn?.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('presenter:toggle-timer'));
  });

  const gridEl = modal.querySelector('#pt-grid-cells');
  const inspectorEl = modal.querySelector('#pt-inspector');
  const filterBarEl = modal.querySelector('#pt-filter-bar');
  const subtitleEl = modal.querySelector('#pt-modal-subtitle');
  const viewBtns = Array.from(modal.querySelectorAll('[data-pt-view]'));

  let viewMode = 'detailed';
  let activeFilter = 'all';
  let selectedNumber = 6; // Default focus: Carbon

  function getSelectedElement() {
    return ELEMENTS.find((e) => e.number === selectedNumber) || ELEMENTS[0];
  }

  function renderInspector(el) {
    if (!el || !inspectorEl) return;

    const locationText = el.fCol
      ? el.category === 'lanthanide'
        ? 'Period 6 · Lanthanide series'
        : 'Period 7 · Actinide series'
      : `Period ${el.period}, Group ${el.group}`;

    if (viewMode === 'simplified') {
      const simpleInfo = SIMPLE_CLASS_INFO[el.simpleClass];
      inspectorEl.innerHTML = `
        <div class="pt-inspector-head">
          <div class="pt-inspector-badge class-${el.simpleClass}">
            <span class="pt-num">${el.number}</span>
            <span class="pt-sym">${el.symbol}</span>
          </div>
          <div>
            <h3>${escapeHtml(el.name)}</h3>
            <p class="meta-line">${escapeHtml(el.simpleLabel)} · ${escapeHtml(locationText)}</p>
          </div>
        </div>
        <ul class="pt-facts-list">
          <li><span class="pt-facts-label">Classification</span><span class="pt-facts-value">${escapeHtml(el.simpleLabel)}</span></li>
          <li><span class="pt-facts-label">Atomic Number</span><span class="pt-facts-value tabular-nums">${el.number}</span></li>
          <li><span class="pt-facts-label">State at 20 °C</span><span class="pt-facts-value">${escapeHtml(el.state)}</span></li>
        </ul>
        <p style="font-size: 0.875rem; color: var(--text-body);">${escapeHtml(simpleInfo.summary)}</p>
      `;
      return;
    }

    inspectorEl.innerHTML = `
      <div class="pt-inspector-head">
        <div class="pt-inspector-badge cat-${el.category}">
          <span class="pt-num">${el.number}</span>
          <span class="pt-sym">${el.symbol}</span>
        </div>
        <div>
          <h3>${escapeHtml(el.name)}</h3>
          <p class="meta-line">${escapeHtml(el.categoryLabel)} · ${escapeHtml(locationText)}</p>
        </div>
      </div>
      <ul class="pt-facts-list">
        <li><span class="pt-facts-label">Atomic Number</span><span class="pt-facts-value tabular-nums">${el.number}</span></li>
        <li><span class="pt-facts-label">Relative Atomic Mass</span><span class="pt-facts-value tabular-nums">${escapeHtml(el.mass)}</span></li>
        <li><span class="pt-facts-label">State at 20 °C</span><span class="pt-facts-value">${escapeHtml(el.state)}</span></li>
        <li><span class="pt-facts-label">Common Uses</span><span class="pt-facts-value">${formatChemHtml(el.uses)}</span></li>
      </ul>
      <p style="font-size: 0.875rem; color: var(--text-body);">${escapeHtml(el.fact)}</p>
    `;
  }

  function renderFilterBar() {
    if (!filterBarEl) return;
    const list = viewMode === 'simplified' ? simplifiedCategories : detailedCategories;
    filterBarEl.innerHTML = '';

    list.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pt-filter-btn ${activeFilter === item.id ? 'is-active' : ''}`;
      btn.dataset.ptFilter = item.id;
      if (item.swatch) {
        btn.innerHTML = `<span class="pt-swatch ${item.swatch}" style="width: 10px; height: 10px; margin-right: 5px; vertical-align: -1px;" aria-hidden="true"></span>${escapeHtml(item.label)}`;
      } else {
        btn.textContent = item.label;
      }
      btn.addEventListener('click', () => {
        activeFilter = item.id;
        renderFilterBar();
        renderGrid();
      });
      filterBarEl.appendChild(btn);
    });
  }

  function createTileButton(el, gridRow, gridCol) {
    const colorClass = viewMode === 'simplified' ? `class-${el.simpleClass}` : `cat-${el.category}`;
    const filterKey = viewMode === 'simplified' ? el.simpleClass : el.category;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pt-tile ${colorClass}`;
    if (el.number === selectedNumber) btn.classList.add('is-selected');
    if (activeFilter !== 'all' && filterKey !== activeFilter) {
      btn.classList.add('is-dimmed');
    }
    btn.style.gridRow = `${gridRow}`;
    btn.style.gridColumn = `${gridCol}`;
    btn.setAttribute(
      'aria-label',
      `${el.name}, symbol ${el.symbol}, atomic number ${el.number}, ${viewMode === 'simplified' ? el.simpleLabel : el.categoryLabel}`
    );
    btn.innerHTML = `
      <span class="pt-num">${el.number}</span>
      <span class="pt-sym">${el.symbol}</span>
      <span class="pt-name-mini">${escapeHtml(el.name)}</span>
    `;
    btn.addEventListener('click', () => {
      selectedNumber = el.number;
      renderGrid();
      renderInspector(el);
    });
    return btn;
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.innerHTML = '';

    for (let g = 1; g <= 18; g += 1) {
      const label = document.createElement('div');
      label.className = 'pt-group-label';
      label.textContent = `${g}`;
      label.style.gridRow = '1';
      label.style.gridColumn = `${g}`;
      gridEl.appendChild(label);
    }

    const mainLookup = new Map();
    const fBlockElements = [];
    ELEMENTS.forEach((el) => {
      if (el.fCol) {
        fBlockElements.push(el);
      } else {
        mainLookup.set(`${el.period}-${el.group}`, el);
      }
    });

    for (let p = 1; p <= 7; p += 1) {
      for (let g = 1; g <= 18; g += 1) {
        if (p === 1 && g > 1 && g < 18) continue;
        if ((p === 2 || p === 3) && g > 2 && g < 13) continue;

        if ((p === 6 || p === 7) && g === 3) {
          const isLanthanide = p === 6;
          const marker = document.createElement('button');
          marker.type = 'button';
          marker.className = 'pt-fblock-marker';
          marker.style.gridRow = `${p + 1}`;
          marker.style.gridColumn = '3';
          marker.innerHTML = isLanthanide
            ? '<span>57–71</span><span>La–Lu</span>'
            : '<span>89–103</span><span>Ac–Lr</span>';
          marker.title = isLanthanide ? 'Jump to Lanthanides (57–71)' : 'Jump to Actinides (89–103)';
          marker.addEventListener('click', () => {
            selectedNumber = isLanthanide ? 57 : 89;
            if (viewMode === 'detailed') {
              activeFilter = isLanthanide ? 'lanthanide' : 'actinide';
              renderFilterBar();
            }
            renderGrid();
            renderInspector(getSelectedElement());
          });
          gridEl.appendChild(marker);
          continue;
        }

        const el = mainLookup.get(`${p}-${g}`);
        if (el) {
          gridEl.appendChild(createTileButton(el, p + 1, g));
        }
      }
    }

    const lanLabel = document.createElement('div');
    lanLabel.className = 'pt-fblock-label';
    lanLabel.style.gridRow = '10';
    lanLabel.style.gridColumn = '1 / span 3';
    lanLabel.textContent = 'Lanthanides (57–71)';
    gridEl.appendChild(lanLabel);

    const actLabel = document.createElement('div');
    actLabel.className = 'pt-fblock-label';
    actLabel.style.gridRow = '11';
    actLabel.style.gridColumn = '1 / span 3';
    actLabel.textContent = 'Actinides (89–103)';
    gridEl.appendChild(actLabel);

    fBlockElements.forEach((el) => {
      const row = el.category === 'lanthanide' ? 10 : 11;
      gridEl.appendChild(createTileButton(el, row, el.fCol));
    });
  }

  function setViewMode(nextMode) {
    viewMode = nextMode === 'simplified' ? 'simplified' : 'detailed';
    activeFilter = 'all';
    viewBtns.forEach((btn) => {
      const active = btn.dataset.ptView === viewMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (subtitleEl) {
      subtitleEl.textContent =
        viewMode === 'simplified'
          ? 'All 118 elements · Simplified view grouped into Metals, Metalloids, and Non-metals'
          : 'All 118 elements · Detailed view with families, atomic mass, state, and uses';
    }
    renderFilterBar();
    renderGrid();
    renderInspector(getSelectedElement());
  }

  viewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setViewMode(btn.dataset.ptView || 'detailed');
    });
  });

  setViewMode('detailed');
  wireModalClose(modal);
  return modal;
}

export function openPeriodicTableModal({ showTimerButton = false } = {}) {
  const modal = ensurePeriodicTableModal({ showTimerButton });
  openModal(modal);
  return modal;
}
