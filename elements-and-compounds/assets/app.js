/**
 * Shared classroom interactivity, persistence, and Periodic Table engine
 * for the "Elements and Compounds" 9-lesson unit.
 */

import { initSimSlot } from './sim-slot.js';
import { LESSONS, PUBLISHED_LESSONS } from './lessons.js';
import LESSON_ACTIVITY_IDS from './lesson-activity-ids.js';

export { LESSONS };

export const STORAGE_KEY = 'elements_compounds_unit_v2';


/**
 * Complete Periodic Table dataset: All 118 IUPAC elements (1–118)
 * Includes authentic Period/Group coordinates, 10 chemical family categories,
 * and simplified 3-class grouping (Metal, Metalloid, Non-metal).
 */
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

/* ==========================================================================
   localStorage Persistence Helpers
   ========================================================================== */

function createEmptyState() {
  return { version: 1, lessons: {} };
}

export function loadProgress() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.lessons) {
      return createEmptyState();
    }
    return parsed;
  } catch {
    return createEmptyState();
  }
}

export function saveProgress(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}

export function getLessonState(lessonId) {
  const state = loadProgress();
  if (!state.lessons[lessonId]) {
    state.lessons[lessonId] = { totalActivities: 0, activities: {} };
  }
  return state.lessons[lessonId];
}

export function setActivityResult(lessonId, activityId, payload, totalActivitiesOnPage) {
  const state = loadProgress();
  if (!state.lessons[lessonId]) {
    state.lessons[lessonId] = { totalActivities: totalActivitiesOnPage || 0, activities: {} };
  }
  if (typeof totalActivitiesOnPage === 'number') {
    state.lessons[lessonId].totalActivities = totalActivitiesOnPage;
  }
  state.lessons[lessonId].activities[activityId] = {
    ...payload,
    updatedAt: new Date().toISOString(),
  };
  saveProgress(state);
  updateLessonProgressBar(lessonId);
  renderUnitHubCards();
}

export function registerLessonActivityCount(lessonId, count) {
  const state = loadProgress();
  if (!state.lessons[lessonId]) {
    state.lessons[lessonId] = { totalActivities: count, activities: {} };
  } else {
    state.lessons[lessonId].totalActivities = count;
  }
  saveProgress(state);
}

export function clearProgress(scopeLessonId = null) {
  if (!scopeLessonId) {
    saveProgress(createEmptyState());
  } else {
    const state = loadProgress();
    delete state.lessons[scopeLessonId];
    saveProgress(state);
  }
}

/* ==========================================================================
   Progress Bar & Unit Hub Rendering
   ========================================================================== */

export function getCurrentLessonId() {
  return document.body?.dataset?.lessonId || null;
}

export function updateLessonProgressBar(lessonId = getCurrentLessonId()) {
  if (!lessonId) return;
  if (document.body?.dataset?.projectionDeck === 'true') {
    document.querySelectorAll('.slide-num-btn.is-activity-done').forEach((btn) => {
      btn.classList.remove('is-activity-done');
    });
    return;
  }
  const activityEls = document.querySelectorAll('[data-activity]');
  const total = activityEls.length;
  const lessonState = getLessonState(lessonId);
  const completed = Array.from(activityEls).filter((el) => {
    const id = el.dataset.activityId;
    return id && lessonState.activities?.[id]?.completed;
  }).length;

  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  document.querySelectorAll('[data-progress-fill]').forEach((bar) => {
    bar.style.width = `${pct}%`;
  });

  document.querySelectorAll('[data-progress-label]').forEach((label) => {
    label.textContent =
      total === 0 ? '0 / 0 activities' : `${completed} / ${total} completed`;
  });

  // Sync activity completion badges on bottom numbered slide buttons
  document.querySelectorAll('.slide-num-btn[data-slide-idx]').forEach((btn) => {
    const idx = Number.parseInt(btn.dataset.slideIdx || '-1', 10);
    const slide = document.querySelectorAll('.slide')[idx];
    const actId = slide?.dataset?.activityId || slide?.querySelector('[data-activity]')?.dataset?.activityId;
    if (actId) {
      btn.classList.toggle('is-activity-done', Boolean(lessonState.activities?.[actId]?.completed));
    }
  });
}

function getPublishedProgress(lesson, state) {
  const ids = LESSON_ACTIVITY_IDS[lesson.id] || [];
  const saved = state.lessons?.[lesson.id]?.activities;
  const acts = ids.map((id) => saved?.[id]).filter(Boolean);
  return { acts, done: acts.filter((act) => act.completed).length, total: ids.length };
}

export function renderUnitHubCards() {
  const grid = document.getElementById('unit-lesson-grid');
  if (!grid) return;

  const state = loadProgress();
  let completedLessons = 0;
  let totalCompletedActivities = 0;
  let totalPublishedActivities = 0;

  grid.innerHTML = '';

  LESSONS.forEach((lesson) => {
    const isDraft = lesson.status !== 'published';
    const isProjection = Boolean(lesson.projectionDeck);
    const { total, done } = isProjection ? { total: 0, done: 0 } : getPublishedProgress(lesson, state);

    totalCompletedActivities += done;
    totalPublishedActivities += total;

    let statusClass = '';
    let statusText = '○ Not started';
    if (isDraft) {
      statusText = 'In preparation';
    } else if (total === 0) {
      statusText = 'Teacher projection';
    } else if (total > 0 && done === total) {
      statusClass = 'is-complete';
      statusText = '✓ Completed';
      completedLessons += 1;
    } else if (done > 0) {
      statusClass = 'is-progress';
      statusText = `◐ ${done} of ${total} done`;
    }

    const card = document.createElement('article');
    card.className = 'lesson-card';

    const criteriaItems = lesson.successCriteria
      .map(
        (criterion) =>
          `<li><span class="criteria-bullet" aria-hidden="true">${statusClass === 'is-complete' ? '✓' : '·'}</span><span>${formatChemHtml(criterion)}</span></li>`
      )
      .join('');

    const progressMeta = isDraft
      ? 'Teacher preview'
      : total === 0
        ? 'Teacher-led deck'
        : `${done}/${total} activities`;

    card.innerHTML = `
      <div class="lesson-card-top">
        <span class="lesson-index">Lesson 0${lesson.number}</span>
        <span class="status-indicator ${statusClass}">${statusText}</span>
      </div>
      <h3 class="lesson-card-title">${escapeHtml(lesson.title)}</h3>
      <p class="lesson-card-summary">${formatChemHtml(lesson.summary)}</p>
      <div class="criteria-block">
        <span class="criteria-heading">Success Criteria</span>
        <ul class="criteria-list">${criteriaItems}</ul>
      </div>
      <div class="lesson-card-footer">
        <span class="lesson-card-progress-text">${progressMeta}</span>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          ${!isDraft && lesson.planHref ? `<a class="btn btn-secondary btn-sm" href="${lesson.planHref}">Lesson Plan</a>` : ''}
          ${!isDraft && lesson.worksheetHref ? `<a class="btn btn-secondary btn-sm" href="${lesson.worksheetHref}">Worksheet</a>` : ''}
          ${isDraft ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-compass-download="${lesson.id}" title="Download student-facing Compass HTML launcher">Compass HTML</button>`}
          <a class="btn btn-primary btn-sm" href="${lesson.href}">${isDraft ? 'Preview' : 'Open'} Lesson ${lesson.number}</a>
        </div>
      </div>
    `;

    grid.appendChild(card);
  });

  grid.querySelectorAll('[data-compass-download]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetLesson = PUBLISHED_LESSONS.find((l) => l.id === btn.dataset.compassDownload);
      if (!targetLesson) return;
      downloadLessonCompassHtml(targetLesson);
      const prevLabel = btn.textContent;
      btn.textContent = 'Downloaded';
      window.setTimeout(() => {
        btn.textContent = prevLabel;
      }, 1600);
    });
  });

  // Update Unit Hub overall progress meter (or clean teacher-led unit summary)
  const panelEl = document.querySelector('.hub-progress-panel');
  const titleEl = panelEl?.querySelector('.hub-progress-title');
  const pctEl = document.getElementById('hub-progress-pct');
  const fillEl = document.getElementById('hub-progress-fill');
  const trackEl = fillEl?.closest('.progress-track');
  const lessonsCountEl = document.getElementById('hub-lessons-count');
  const actsCountEl = document.getElementById('hub-activities-count');

  if (totalPublishedActivities === 0) {
    if (titleEl) titleEl.textContent = 'Teacher-Led Unit';
    if (pctEl) {
      pctEl.hidden = true;
      pctEl.textContent = '';
    }
    if (trackEl) trackEl.hidden = true;
    if (lessonsCountEl) {
      lessonsCountEl.textContent = `${PUBLISHED_LESSONS.length} published lessons ready for classroom projection`;
    }
    if (actsCountEl) {
      actsCountEl.textContent = 'Interactive projector decks · Printed worksheets & LEARN plans below';
    }
  } else {
    const unitPct = Math.round((100 * totalCompletedActivities) / totalPublishedActivities);
    if (titleEl) titleEl.textContent = 'Your Unit Progress';
    if (pctEl) {
      pctEl.hidden = false;
      pctEl.textContent = `${unitPct}%`;
    }
    if (trackEl) trackEl.hidden = false;
    if (fillEl) fillEl.style.width = `${unitPct}%`;
    if (lessonsCountEl) {
      lessonsCountEl.textContent = `${completedLessons} of ${PUBLISHED_LESSONS.length} published lessons complete`;
    }
    if (actsCountEl) {
      actsCountEl.textContent = `${totalCompletedActivities} / ${totalPublishedActivities} activities complete`;
    }
  }
}

/* ==========================================================================
   Reusable Activity Engine 1: Multiple Choice Checker
   Usage:
   <div class="activity-card" data-activity="mcq" data-activity-id="l1-q1" data-answer="b">
     ...
     <button class="mcq-option" data-option="a" data-explanation="...">Option A</button>
     <button class="mcq-option" data-option="b" data-explanation="...">Option B</button>
     <div class="activity-feedback" aria-live="polite"></div>
   </div>
   ========================================================================== */

export function initMCQ(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const correctOption = (container.dataset.answer || '').trim();
  const options = Array.from(container.querySelectorAll('[data-option]'));
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || activityId;

  function applySelection(selectedValue, saveToStore = true) {
    const isCorrect = selectedValue === correctOption;
    let chosenText = '';
    let explanation = '';

    options.forEach((optBtn) => {
      const val = (optBtn.dataset.option || '').trim();
      const active = val === selectedValue;
      optBtn.classList.toggle('is-selected', active);
      optBtn.classList.toggle('is-correct', active && isCorrect);
      optBtn.classList.toggle('is-incorrect', active && !isCorrect);
      optBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        chosenText = optBtn.textContent.trim();
        explanation = optBtn.dataset.explanation || '';
      }
    });

    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', isCorrect);
      feedbackEl.classList.toggle('is-error', !isCorrect);
      const prefix = isCorrect ? '✓ Correct:' : '✕ Not quite:';
      const defaultMsg = isCorrect
        ? 'Well done—your answer has been saved.'
        : 'Review the concept above and try another option.';
      feedbackEl.textContent = `${prefix} ${explanation || defaultMsg}`;
    }

    if (saveToStore && lessonId && activityId) {
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'mcq',
          title: titleText,
          selected: selectedValue,
          answerSummary: chosenText,
          completed: isCorrect,
        },
        totalActivities
      );
    }
  }

  options.forEach((optBtn) => {
    optBtn.addEventListener('click', () => {
      applySelection((optBtn.dataset.option || '').trim(), true);
    });
  });

  // Restore saved state
  if (lessonId && activityId) {
    const saved = getLessonState(lessonId).activities?.[activityId];
    if (saved && saved.selected) {
      applySelection(saved.selected, false);
    }
  }
}

/* ==========================================================================
   Reusable Activity Engine 2: Drag-or-Click Classification
   Usage:
   <div class="activity-card" data-activity="classify" data-activity-id="l3-sort">
     <div class="classify-bank">
       <button class="classify-item" draggable="true" data-item-id="iron" data-target="metal">Iron</button>
     </div>
     <div class="classify-bins">
       <div class="classify-bin" data-bin="metal">...<div class="classify-bin-items"></div></div>
     </div>
     <div class="classify-actions">
       <button data-classify-check>Check Answers</button>
       <button data-classify-reset>Reset</button>
     </div>
     <div class="activity-feedback" aria-live="polite"></div>
   </div>
   ========================================================================== */

export function initClassify(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const bankEl = container.querySelector('.classify-bank');
  const bins = Array.from(container.querySelectorAll('[data-bin]'));
  const items = Array.from(container.querySelectorAll('[data-item-id]'));
  const checkBtn = container.querySelector('[data-classify-check]');
  const resetBtn = container.querySelector('[data-classify-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || activityId;

  let selectedItemEl = null;

  function clearFeedback() {
    items.forEach((item) => item.classList.remove('is-correct', 'is-incorrect'));
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
  }

  function selectItem(itemEl) {
    if (selectedItemEl === itemEl) {
      itemEl.classList.remove('is-selected');
      selectedItemEl = null;
      return;
    }
    items.forEach((i) => i.classList.remove('is-selected'));
    selectedItemEl = itemEl;
    itemEl.classList.add('is-selected');
  }

  function moveItemToContainer(itemEl, targetContainer) {
    if (!itemEl || !targetContainer) return;
    targetContainer.appendChild(itemEl);
    itemEl.classList.remove('is-selected');
    selectedItemEl = null;
    clearFeedback();
    persistPlacements(false);
  }

  function getCurrentPlacements() {
    const placements = {};
    bins.forEach((bin) => {
      const binId = bin.dataset.bin;
      const binItems = bin.querySelectorAll('[data-item-id]');
      binItems.forEach((item) => {
        placements[item.dataset.itemId] = binId;
      });
    });
    return placements;
  }

  function persistPlacements(completedFlag) {
    if (!lessonId || !activityId) return;
    const placements = getCurrentPlacements();
    const summaryPairs = items
      .map((item) => {
        const binId = placements[item.dataset.itemId];
        return `${item.textContent.trim()} -> ${binId || 'unplaced'}`;
      })
      .join('; ');

    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'classify',
        title: titleText,
        placements,
        answerSummary: summaryPairs,
        completed: Boolean(completedFlag),
      },
      totalActivities
    );
  }

  function evaluateClassification(save = true) {
    let correctCount = 0;
    let placedCount = 0;

    items.forEach((item) => {
      const parentBin = item.closest('[data-bin]');
      item.classList.remove('is-correct', 'is-incorrect');
      if (parentBin) {
        placedCount += 1;
        const isMatch = parentBin.dataset.bin === item.dataset.target;
        item.classList.add(isMatch ? 'is-correct' : 'is-incorrect');
        if (isMatch) correctCount += 1;
      }
    });

    const allCorrect = placedCount === items.length && correctCount === items.length;

    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (placedCount < items.length) {
        feedbackEl.textContent = `Place all ${items.length} items into a category first (${placedCount}/${items.length} placed).`;
      } else if (allCorrect) {
        feedbackEl.textContent = `✓ All ${items.length} items classified correctly.`;
      } else {
        feedbackEl.textContent = `✕ ${correctCount} of ${items.length} correct. Move any red items to another category and check again.`;
      }
    }

    if (save) {
      persistPlacements(allCorrect);
    }
  }

  // Click-to-select & drag-and-drop on items
  items.forEach((item) => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      selectItem(item);
    });

    item.addEventListener('dragstart', (e) => {
      selectedItemEl = item;
      e.dataTransfer?.setData('text/plain', item.dataset.itemId || '');
    });
  });

  // Bins accept clicks and drops
  bins.forEach((bin) => {
    const dropZone = bin.querySelector('.classify-bin-items') || bin;

    bin.addEventListener('click', () => {
      if (selectedItemEl) {
        moveItemToContainer(selectedItemEl, dropZone);
      }
    });

    bin.addEventListener('dragover', (e) => {
      e.preventDefault();
      bin.classList.add('is-drop-target');
    });

    bin.addEventListener('dragleave', () => {
      bin.classList.remove('is-drop-target');
    });

    bin.addEventListener('drop', (e) => {
      e.preventDefault();
      bin.classList.remove('is-drop-target');
      const draggedId = e.dataTransfer?.getData('text/plain');
      const itemEl =
        items.find((i) => i.dataset.itemId === draggedId) || selectedItemEl;
      moveItemToContainer(itemEl, dropZone);
    });
  });

  // Clicking bank returns selected item to bank
  if (bankEl) {
    bankEl.addEventListener('click', () => {
      if (selectedItemEl) {
        moveItemToContainer(selectedItemEl, bankEl);
      }
    });
    bankEl.addEventListener('dragover', (e) => e.preventDefault());
    bankEl.addEventListener('drop', (e) => {
      e.preventDefault();
      const draggedId = e.dataTransfer?.getData('text/plain');
      const itemEl =
        items.find((i) => i.dataset.itemId === draggedId) || selectedItemEl;
      moveItemToContainer(itemEl, bankEl);
    });
  }

  checkBtn?.addEventListener('click', () => evaluateClassification(true));

  resetBtn?.addEventListener('click', () => {
    items.forEach((item) => {
      item.classList.remove('is-selected', 'is-correct', 'is-incorrect');
      bankEl?.appendChild(item);
    });
    selectedItemEl = null;
    clearFeedback();
    persistPlacements(false);
  });

  // Restore saved state
  if (lessonId && activityId) {
    const saved = getLessonState(lessonId).activities?.[activityId];
    if (saved?.placements) {
      Object.entries(saved.placements).forEach(([itemId, binId]) => {
        const itemEl = items.find((i) => i.dataset.itemId === itemId);
        const binEl = bins.find((b) => b.dataset.bin === binId);
        const dropZone = binEl?.querySelector('.classify-bin-items') || binEl;
        if (itemEl && dropZone) {
          dropZone.appendChild(itemEl);
        }
      });
      if (saved.completed) {
        evaluateClassification(false);
      }
    }
  }
}

/* ==========================================================================
   Reusable Activity Engine 3: Editable Student Tables
   Usage:
   <div class="activity-card" data-activity="table" data-activity-id="l2-table">
     <table class="student-table">
       ...
       <input class="table-input" data-cell-id="r1c1" data-sample="Sodium" />
     </table>
     <button data-table-toggle-samples>Show Sample Answers</button>
   </div>
   ========================================================================== */

export function initEditableTable(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const inputs = Array.from(container.querySelectorAll('[data-cell-id]'));
  const sampleBtn = container.querySelector('[data-table-toggle-samples]');
  const statusEl = container.querySelector('[data-table-status]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || activityId;

  let showingSamples = false;

  function saveTable() {
    const values = {};
    let filledCount = 0;

    inputs.forEach((input) => {
      const cellId = input.dataset.cellId;
      const val = input.value;
      values[cellId] = val;
      if (val.trim().length > 0) filledCount += 1;
    });

    const isComplete = inputs.length > 0 && filledCount === inputs.length;
    if (statusEl) {
      statusEl.textContent =
        filledCount === 0
          ? 'Type your notes to auto-save'
          : `Saved (${filledCount}/${inputs.length} cells filled)`;
    }

    if (lessonId && activityId) {
      const summary = inputs
        .filter((i) => i.value.trim())
        .map((i) => `${i.dataset.cellLabel || i.dataset.cellId}: ${i.value.trim()}`)
        .join(' | ');

      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'table',
          title: titleText,
          cells: values,
          answerSummary: summary || 'No entries yet',
          completed: isComplete,
        },
        totalActivities
      );
    }
  }

  let debounceTimer = null;
  inputs.forEach((input) => {
    input.addEventListener('input', () => {
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(saveTable, 180);
    });
  });

  sampleBtn?.addEventListener('click', () => {
    showingSamples = !showingSamples;
    sampleBtn.textContent = showingSamples ? 'Hide Sample Answers' : 'Show Sample Answers';
    inputs.forEach((input) => {
      const sample = input.dataset.sample;
      if (!sample) return;
      let note = input.parentElement?.querySelector('.table-sample-note');
      if (showingSamples) {
        if (!note) {
          note = document.createElement('div');
          note.className = 'table-sample-note';
          input.parentElement?.appendChild(note);
        }
        note.textContent = `Sample: ${sample}`;
      } else if (note) {
        note.remove();
      }
    });
  });

  // Restore saved cell values
  if (lessonId && activityId) {
    const saved = getLessonState(lessonId).activities?.[activityId];
    if (saved?.cells) {
      let filledCount = 0;
      inputs.forEach((input) => {
        const val = saved.cells[input.dataset.cellId];
        if (typeof val === 'string') {
          input.value = val;
          if (val.trim().length > 0) filledCount += 1;
        }
      });
      if (statusEl && filledCount > 0) {
        statusEl.textContent = `Saved (${filledCount}/${inputs.length} cells filled)`;
      }
    }
  }
}

/* ==========================================================================
   Interactive Periodic Table Modal (All 118 Elements + Detailed / Simplified View)
   ========================================================================== */

let lastFocusedElement = null;

function ensurePeriodicTableModal() {
  let modal = document.getElementById('periodic-table-modal');
  if (modal) return modal;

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
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="periodic-table-modal" aria-label="Close Periodic Table">
          Close
        </button>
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

    // Group column headers 1..18
    for (let g = 1; g <= 18; g += 1) {
      const label = document.createElement('div');
      label.className = 'pt-group-label';
      label.textContent = `${g}`;
      label.style.gridRow = '1';
      label.style.gridColumn = `${g}`;
      gridEl.appendChild(label);
    }

    // Main block lookup by period-group (excludes f-block elements placed below)
    const mainLookup = new Map();
    const fBlockElements = [];
    ELEMENTS.forEach((el) => {
      if (el.fCol) {
        fBlockElements.push(el);
      } else {
        mainLookup.set(`${el.period}-${el.group}`, el);
      }
    });

    // Render Periods 1..7, Groups 1..18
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

    // f-block series labels (Rows 10 and 11, spanning Cols 1–3)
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

/* ==========================================================================
   Reset Progress Modal & Export / Print Summary Modal
   ========================================================================== */

function ensureResetModal() {
  let modal = document.getElementById('reset-progress-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'reset-progress-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'reset-modal-title');

  const currentLesson = getCurrentLessonId();
  const currentLessonObj = LESSONS.find((l) => l.id === currentLesson);

  modal.innerHTML = `
    <div class="modal-dialog">
      <div class="modal-header">
        <h2 id="reset-modal-title">Reset Saved Progress</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="reset-progress-modal">
          Cancel
        </button>
      </div>
      <div class="modal-body">
        <p id="reset-modal-desc">
          Clearing your saved progress removes your answers and completion badges from this browser.
          This cannot be undone.
        </p>
      </div>
      <div class="modal-footer">
        ${
          currentLessonObj
            ? `<button type="button" class="btn btn-secondary" id="confirm-reset-lesson">Reset Lesson ${currentLessonObj.number} Only</button>`
            : ''
        }
        <button type="button" class="btn btn-danger-outline" id="confirm-reset-all">Reset Entire Unit</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#confirm-reset-lesson')?.addEventListener('click', () => {
    clearProgress(currentLesson);
    closeModal(modal);
    window.location.reload();
  });

  modal.querySelector('#confirm-reset-all')?.addEventListener('click', () => {
    clearProgress(null);
    closeModal(modal);
    window.location.reload();
  });

  wireModalClose(modal);
  return modal;
}

function buildSummaryText() {
  const state = loadProgress();
  const lines = [
    'ELEMENTS AND COMPOUNDS — STUDENT SUMMARY NOTES',
    `Exported: ${new Date().toLocaleString()}`,
    '====================================================',
    '',
  ];

  PUBLISHED_LESSONS.forEach((lesson) => {
    const { acts, done, total } = getPublishedProgress(lesson, state);

    lines.push(`Lesson ${lesson.number}: ${lesson.title}`);
    lines.push(`Progress: ${done}/${total} activities completed`);
    if (acts.length === 0) {
      lines.push('  No saved responses yet.');
    } else {
      acts.forEach((act) => {
        const mark = act.completed ? '[Done]' : '[In Progress]';
        lines.push(`  ${mark} ${act.title || 'Activity'}: ${act.answerSummary || ''}`);
      });
    }
    lines.push('');
  });

  return lines.join('\n');
}

function ensureExportModal() {
  let modal = document.getElementById('export-summary-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'export-summary-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'export-modal-title');

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="export-modal-title">Print & Export Summary</h2>
          <p class="meta-line">Review your saved answers across all 9 lessons</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="export-summary-modal">
          Close
        </button>
      </div>
      <div class="modal-body">
        <div class="summary-list" id="export-summary-list"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" id="download-summary-txt">Download Notes (.txt)</button>
        <button type="button" class="btn btn-primary" id="print-summary-btn">Print / Save as PDF</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#print-summary-btn')?.addEventListener('click', () => {
    closeModal(modal);
    window.print();
  });

  modal.querySelector('#download-summary-txt')?.addEventListener('click', () => {
    const content = buildSummaryText();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'elements-and-compounds-summary.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });

  wireModalClose(modal);
  return modal;
}

function populateExportModal(modal) {
  const listEl = modal.querySelector('#export-summary-list');
  if (!listEl) return;
  const state = loadProgress();
  listEl.innerHTML = '';

  PUBLISHED_LESSONS.forEach((lesson) => {
    const { acts, done, total } = getPublishedProgress(lesson, state);

    const block = document.createElement('div');
    block.className = 'summary-lesson-block';

    const entriesHtml =
      acts.length === 0
        ? '<p class="summary-entry" style="color: var(--text-muted);">No saved answers yet.</p>'
        : acts
            .map(
              (act) =>
                `<p class="summary-entry"><strong>${escapeHtml(act.title || 'Activity')}:</strong> ${escapeHtml(act.answerSummary || 'Saved')} (${act.completed ? 'Completed' : 'In progress'})</p>`
            )
            .join('');

    block.innerHTML = `
      <div class="summary-lesson-head">
        <span>Lesson ${lesson.number}: ${escapeHtml(lesson.title)}</span>
        <span class="tabular-nums" style="font-size: 0.8125rem; color: var(--text-muted);">${done}/${total} complete</span>
      </div>
      ${entriesHtml}
    `;
    listEl.appendChild(block);
  });
}

const AI_LESSON_PROMPT_TEMPLATE = `Create a complete classroom lesson package for this repository using the South Oakleigh College LEARN lesson plan format, interactive slideshow, and printable A4 worksheet.

Before writing any code, read AGENTS.md in full and follow every convention in it (including vite.config.js entry registration and LESSONS registration in elements-and-compounds/assets/lessons.js).

Token-Saving Rule for Heavy Simulations & Complex Visuals:
- Do NOT write token-heavy inline Canvas/Three.js/complex interactive simulations inside the lesson JS.
- When drafting unbuilt simulations, reserve space on the slide using a lightweight Simulation Slot (<section class="slide activity-card" data-activity="sim-slot" data-activity-id="lN-sim-name" data-sim-src="" data-sim-title="..." data-sim-goal="..." data-sim-controls="..." data-sim-constraints="..." data-sim-height="500px">).
- The host app automatically renders an interactive placeholder card with a complete Zero-Context AI Prompt, Copy Prompt button, and live HTML test sandbox so another AI can generate the standalone simulation later.
- When incorporating finished standalone simulations into elements-and-compounds/sims/*.html (setting data-sim-src="./sims/filename.html"), ALWAYS delete data-sim-goal, data-sim-controls, data-sim-constraints, data-sim-layout, and <template data-sim-notes> from the slide, and replace any "Simulation Slot" or "Pending" wording in .slide-kicker and .activity-prompt with clean classroom instructions so no prompts remain on the live slide.
- See elements-and-compounds/lesson-template.html for the exact reference pattern (Slide 03 shows a cleaned mounted slide; Slide 04 shows a pending prompt slot).

Lesson Details:
- Unit & Lesson Number: [e.g. Lesson 8 — Reaction Rates & Collision Theory]
- Year Level & Subject: [e.g. Year 9–10 Science]
- Lesson Duration: [e.g. 50 minutes]
- Learning Intention: [1 sentence describing what students will learn]
- Success Criteria ("I can..." statements):
  1. I can ...
  2. I can ...
  3. I can ...
- Key Concepts to Explain: [List core definitions, diagrams, or worked examples]
- Simulation Slots to Reserve (External AI): [List simulation title, learning goal, controls, and constraints for each sim-slot slide]
- Lightweight Native Activities: [List MCQs, classify, or reflection slides]
- Next Lesson Preview: [1 sentence connecting to the next lesson]

Required Deliverables:
1. Interactive Slideshow (elements-and-compounds/lesson-N.html):
   - Follow the slideshow structure with Slide 01 Title & Success Criteria (data-reveal-step), concept slides, sim-slot slides for heavy simulations, lightweight native activities with unique data-activity-id values, and a Key Ideas Summary slide.
   - Include Lesson Plan (and Worksheet, if built) buttons in .topbar-actions.
   - Whenever using nuclide notation (A over Z beside X) in slides or worksheets, use <span class="nuclide"><span class="nuclide-az"><span>A</span><span>Z</span></span><span class="nuclide-sym">X</span></span> instead of <sup>A</sup><sub>Z</sub>X so A sits directly above Z.
2. South Oakleigh College LEARN Lesson Plan (elements-and-compounds/lesson-N-plan.html):
   - Use the printable A4 .lp-sheet layout with the South Oakleigh College logo (../assets/aistudio/image_cbb02e44.png).
   - Build the exact 3-column LEARN table (L: Learning Clarity, E: Explain, A: Activities, R: Reflect, N: Next Steps).
   - Ensure every slide reference (Slide 01, Slide 02, etc.) matches the exact slide numbers in lesson-N.html.
3. Printable A4 Worksheet & Teacher Answer Key (elements-and-compounds/lesson-N-worksheet.html):
   - Format as 1 double-sided A4 page (.ws-sheet-front and .ws-sheet-back) with Name/Class/Date fields and working Student Worksheet / Teacher Answer Key toggle.
4. Wiring & Verification:
   - Add planHref and worksheetHref to LESSONS in elements-and-compounds/assets/lessons.js.
   - Register every new HTML file in vite.config.js build.rollupOptions.input.
   - Run npm run lint and npm run build to verify everything compiles cleanly.`;

function ensureAiGuideModal() {
  let modal = document.getElementById('ai-guide-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'ai-guide-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ai-guide-modal-title');

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="ai-guide-modal-title">AI Lesson &amp; LEARN Plan Generator Guide</h2>
          <p class="meta-line">Copy this prompt when asking AI to generate a new lesson, South Oakleigh College LEARN plan, and A4 worksheet.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="ai-guide-modal">
          Close
        </button>
      </div>
      <div class="modal-body">
        <div class="ai-guide-checklist">
          <div class="ai-guide-item">
            <strong>1. Interactive Slides</strong>
            <span>Numbered <code>Slide 01</code>–<code>Slide 0N</code> with progressive reveals and saved activities.</span>
          </div>
          <div class="ai-guide-item">
            <strong>2. LEARN Lesson Plan</strong>
            <span>Single-page A4 sheet with the South Oakleigh College logo and exact L–E–A–R–N table.</span>
          </div>
          <div class="ai-guide-item">
            <strong>3. A4 Worksheet &amp; Key</strong>
            <span>Double-sided student worksheet with red Teacher Answer Key toggle.</span>
          </div>
        </div>

        <div class="ai-prompt-wrap">
          <div class="ai-prompt-header">
            <label for="ai-prompt-textarea" class="ai-prompt-label">Master AI Prompt Template (fill in the bracketed lesson details)</label>
            <span class="ai-copy-status" id="ai-copy-status" aria-live="polite"></span>
          </div>
          <textarea id="ai-prompt-textarea" class="ai-prompt-textarea" rows="15" readonly></textarea>
        </div>
      </div>
      <div class="modal-footer">
        <a class="btn btn-secondary" href="./lesson-template.html">Open Simulation Slot Template</a>
        <a class="btn btn-secondary" href="./lesson-1-plan.html">View Lesson 1 Plan Example</a>
        <button type="button" class="btn btn-primary" id="ai-copy-prompt-btn">Copy Prompt</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const textarea = modal.querySelector('#ai-prompt-textarea');
  if (textarea) textarea.value = AI_LESSON_PROMPT_TEMPLATE;

  const copyBtn = modal.querySelector('#ai-copy-prompt-btn');
  const statusEl = modal.querySelector('#ai-copy-status');

  copyBtn?.addEventListener('click', async () => {
    const text = textarea ? textarea.value : AI_LESSON_PROMPT_TEMPLATE;
    let copied = false;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && textarea) {
      textarea.focus();
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }

    if (copyBtn) {
      copyBtn.textContent = copied ? 'Copied to Clipboard' : 'Select Text Above';
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy Prompt';
      }, 2200);
    }
    if (statusEl) {
      statusEl.textContent = copied
        ? 'Prompt copied — paste it into your AI tool and fill in the brackets.'
        : 'Press Ctrl+C / Cmd+C to copy the selected prompt.';
    }
  });

  wireModalClose(modal);
  return modal;
}

/* ==========================================================================
   Compass HTML Launcher Export (Student-Facing Single & Bulk ZIP)
   ========================================================================== */

const COMPASS_BASE_URL_KEY = 'elements_compounds_compass_base_url_v1';
const GITHUB_PAGES_UNIT_URL = 'https://jackhughesh1996.github.io/8advsc/elements-and-compounds/';

function isAiStudioHostUrl(rawUrl) {
  try {
    const { hostname } = new URL(String(rawUrl || ''));
    const host = hostname.toLowerCase();
    return (
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-') ||
      host.endsWith('.run.app') ||
      host.includes('aistudio')
    );
  } catch {
    return false;
  }
}

function getDefaultCompassBaseUrl() {
  return GITHUB_PAGES_UNIT_URL;
}

function normalizeCompassBaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.pathname.endsWith('.html')) {
      parsed.pathname = parsed.pathname.slice(0, parsed.pathname.lastIndexOf('/') + 1);
    } else if (!parsed.pathname.endsWith('/')) {
      parsed.pathname += '/';
    }
    parsed.search = '';
    parsed.hash = '';
    return parsed.href;
  } catch {
    return null;
  }
}

function getCompassBaseUrl() {
  try {
    const saved = window.localStorage.getItem(COMPASS_BASE_URL_KEY);
    const normalized = normalizeCompassBaseUrl(saved);
    if (normalized) {
      if (isAiStudioHostUrl(normalized)) {
        saveCompassBaseUrl(GITHUB_PAGES_UNIT_URL);
        return GITHUB_PAGES_UNIT_URL;
      }
      return normalized;
    }
  } catch {
    // Ignore storage access errors
  }
  return getDefaultCompassBaseUrl();
}

function saveCompassBaseUrl(url) {
  const normalized = normalizeCompassBaseUrl(url);
  if (!normalized) return null;
  try {
    window.localStorage.setItem(COMPASS_BASE_URL_KEY, normalized);
  } catch {
    // Ignore storage access errors
  }
  return normalized;
}

function resolveLessonSlidesUrl(lesson, baseUrl) {
  const safeBase = normalizeCompassBaseUrl(baseUrl) || getDefaultCompassBaseUrl();
  const relativeHref = String(lesson.href || `./lesson-${lesson.number}.html`);
  return new URL(relativeHref, safeBase).href;
}

function buildCompassHtml(lesson, baseUrl) {
  const targetUrl = resolveLessonSlidesUrl(lesson, baseUrl);
  const safeTitle = escapeHtml(`Lesson ${lesson.number}: ${lesson.title}`);
  const safeSummary = formatChemHtml(lesson.summary || 'Open the interactive classroom lesson slides.');
  const safeUrlAttr = escapeHtml(targetUrl);
  const safeJsUrl = JSON.stringify(targetUrl).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} — Elements and Compounds</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 20px;
        background: #f8fafc;
        color: #1e293b;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.55;
      }
      .card {
        width: 100%;
        max-width: 520px;
        padding: 28px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-top: 4px solid #c93336;
        border-radius: 12px;
        box-shadow: 0 6px 20px rgba(15, 23, 42, 0.06);
      }
      .kicker {
        margin: 0 0 6px;
        font-size: 13px;
        font-weight: 600;
        color: #64748b;
      }
      h1 {
        margin: 0 0 10px;
        font-size: 22px;
        line-height: 1.25;
        color: #0f172a;
      }
      .summary {
        margin: 0 0 18px;
        font-size: 15px;
        color: #334155;
      }
      .btn {
        display: inline-block;
        padding: 11px 18px;
        background: #c93336;
        color: #ffffff;
        text-decoration: none;
        font-size: 15px;
        font-weight: 600;
        border-radius: 6px;
      }
      .btn:hover { background: #ad2629; }
      .note {
        margin: 14px 0 0;
        font-size: 13px;
        color: #64748b;
      }
    </style>
    <script>
      (function () {
        var target = ${safeJsUrl};
        var inFrame = false;
        try {
          inFrame = window.self !== window.top;
        } catch (err) {
          inFrame = true;
        }
        if (!inFrame) {
          window.location.replace(target);
        }
      })();
    </script>
  </head>
  <body>
    <main class="card">
      <p class="kicker">Elements &amp; Compounds · Lesson 0${lesson.number}</p>
      <h1>${safeTitle}</h1>
      <p class="summary">${safeSummary}</p>
      <a class="btn" href="${safeUrlAttr}" target="_blank" rel="noopener noreferrer">Open Lesson Slides</a>
      <p class="note">Internet connection required. If the slides do not open automatically, select the button above.</p>
      <noscript>
        <p class="note">JavaScript is turned off. Use the Open Lesson Slides button above to launch the lesson.</p>
      </noscript>
    </main>
  </body>
</html>
`;
}

function triggerFileDownload(filename, data, mimeType) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadLessonCompassHtml(lesson, customBaseUrl) {
  const baseUrl = customBaseUrl || getCompassBaseUrl();
  const html = buildCompassHtml(lesson, baseUrl);
  triggerFileDownload(`lesson-${lesson.number}-compass.html`, html, 'text/html;charset=utf-8');
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoreZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  entries.forEach(({ name, content }) => {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);
    const crc = crc32Bytes(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  });

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  [...localParts, ...centralParts, eocd].forEach((chunk) => {
    output.set(chunk, cursor);
    cursor += chunk.length;
  });
  return output;
}

function ensureCompassExportModal() {
  let modal = document.getElementById('compass-export-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'compass-export-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'compass-modal-title');

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="compass-modal-title">Compass HTML Launcher Export</h2>
          <p class="meta-line">Download lightweight student-facing HTML files to upload to Compass. Each file redirects straight to the live slides with a fallback launch button.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="compass-export-modal">
          Close
        </button>
      </div>
      <div class="modal-body">
        <div class="compass-url-panel">
          <label for="compass-base-url-input" class="ai-prompt-label">Live Unit Base URL (where your slides are hosted)</label>
          <div class="compass-url-row">
            <input
              id="compass-base-url-input"
              class="compass-url-input"
              type="url"
              spellcheck="false"
              autocomplete="off"
              placeholder="https://jackhughesh1996.github.io/8advsc/elements-and-compounds/"
            />
            <button type="button" class="btn btn-secondary btn-sm" id="compass-reset-url-btn">Use GitHub Pages URL</button>
          </div>
          <p class="compass-preview-line" id="compass-url-preview"></p>
          <p class="compass-url-warning" id="compass-url-warning" hidden>
            This looks like an AI Studio preview URL (<code>ais-</code> / <code>run.app</code>), which students cannot access at school. Select <strong>Use GitHub Pages URL</strong> above so Compass links open the public GitHub Pages site.
          </p>
          <p class="compass-url-error" id="compass-url-error" hidden>
            Please enter a valid web address starting with <code>https://</code> or <code>http://</code>.
          </p>
        </div>

        <div class="compass-lesson-list" id="compass-lesson-list"></div>
      </div>
      <div class="modal-footer">
        <span class="ai-copy-status" id="compass-export-status" aria-live="polite" style="margin-right: auto;"></span>
        <button type="button" class="btn btn-primary" id="compass-download-all-btn">
          Download All (${PUBLISHED_LESSONS.length} Files as ZIP)
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const urlInput = modal.querySelector('#compass-base-url-input');
  const resetBtn = modal.querySelector('#compass-reset-url-btn');
  const previewEl = modal.querySelector('#compass-url-preview');
  const warningEl = modal.querySelector('#compass-url-warning');
  const errorEl = modal.querySelector('#compass-url-error');
  const listEl = modal.querySelector('#compass-lesson-list');
  const downloadAllBtn = modal.querySelector('#compass-download-all-btn');
  const statusEl = modal.querySelector('#compass-export-status');

  function syncUrlState() {
    const normalized = normalizeCompassBaseUrl(urlInput?.value);
    const valid = Boolean(normalized);

    if (errorEl) errorEl.hidden = valid;
    if (downloadAllBtn) downloadAllBtn.disabled = !valid || !PUBLISHED_LESSONS.length;

    if (valid && normalized) {
      const aiStudioHost = isAiStudioHostUrl(normalized);
      if (!aiStudioHost) {
        saveCompassBaseUrl(normalized);
      }
      if (previewEl && PUBLISHED_LESSONS.length) {
        previewEl.innerHTML = `Lesson ${PUBLISHED_LESSONS[0].number} link: <code class="tabular-nums">${escapeHtml(resolveLessonSlidesUrl(PUBLISHED_LESSONS[0], normalized))}</code>`;
      }
      if (warningEl) {
        warningEl.hidden = !aiStudioHost;
      }
    } else if (previewEl) {
      previewEl.textContent = 'Enter a valid http:// or https:// base URL to preview lesson links.';
      if (warningEl) warningEl.hidden = true;
    }

    listEl?.querySelectorAll('[data-compass-modal-download]').forEach((btn) => {
      btn.disabled = !valid;
    });
  }

  if (listEl) {
    listEl.innerHTML = PUBLISHED_LESSONS.map(
      (lesson) => `
      <div class="compass-lesson-row">
        <div class="compass-lesson-info">
          <span class="compass-lesson-num tabular-nums">Lesson 0${lesson.number}</span>
          <strong>${escapeHtml(lesson.title)}</strong>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-compass-modal-download="${lesson.id}">
          Download lesson-${lesson.number}-compass.html
        </button>
      </div>
    `
    ).join('');

    listEl.querySelectorAll('[data-compass-modal-download]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const normalized = normalizeCompassBaseUrl(urlInput?.value);
        if (!normalized) {
          syncUrlState();
          return;
        }
        const lesson = PUBLISHED_LESSONS.find((l) => l.id === btn.dataset.compassModalDownload);
        if (!lesson) return;
        downloadLessonCompassHtml(lesson, normalized);
        if (statusEl) {
          statusEl.textContent = `Downloaded lesson-${lesson.number}-compass.html`;
        }
      });
    });
  }

  if (urlInput) {
    urlInput.value = getCompassBaseUrl();
    urlInput.addEventListener('input', syncUrlState);
  }

  resetBtn?.addEventListener('click', () => {
    if (!urlInput) return;
    urlInput.value = getDefaultCompassBaseUrl();
    syncUrlState();
    if (statusEl) statusEl.textContent = 'Reset to GitHub Pages URL.';
  });

  downloadAllBtn?.addEventListener('click', () => {
    const normalized = normalizeCompassBaseUrl(urlInput?.value);
    if (!normalized) {
      syncUrlState();
      return;
    }
    const entries = PUBLISHED_LESSONS.map((lesson) => ({
      name: `lesson-${lesson.number}-compass.html`,
      content: buildCompassHtml(lesson, normalized),
    }));
    const zipBytes = buildStoreZip(entries);
    triggerFileDownload('elements-and-compounds-compass-html.zip', zipBytes, 'application/zip');
    if (statusEl) {
      statusEl.textContent = `Downloaded ZIP with all ${PUBLISHED_LESSONS.length} student Compass HTML files.`;
    }
  });

  syncUrlState();
  wireModalClose(modal);
  return modal;
}

/* ==========================================================================
   Modal Lifecycle Utilities
   ========================================================================== */

function getModalHost() {
  return (
    document.fullscreenElement ||
    document.querySelector('.slideshow-workspace') ||
    document.body
  );
}

function openModal(modal) {
  const host = getModalHost();
  if (modal.parentElement !== host) {
    host.appendChild(modal);
  }
  lastFocusedElement = document.activeElement;
  modal.classList.add('is-open');
  const closeBtn = modal.querySelector('[data-close-modal]');
  closeBtn?.focus();
}

function closeModal(modal) {
  modal.classList.remove('is-open');
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
  }
}

function wireModalClose(modal) {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal(modal);
  });
  modal.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(modal));
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.modal-backdrop.is-open').forEach((openEl) => {
    closeModal(openEl);
  });
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatChemHtml(str) {
  return escapeHtml(str).replace(/&lt;(\/?(?:sup|sub))&gt;/g, '<$1>');
}

/* ==========================================================================
   Lesson 1 Interactive Engines:
   1. First 20 Explorer + Quiz Mode
   2. Particle Arrangements 6-Card Challenge
   3. Spell Words with Element Symbols (all 118 IUPAC symbols)
   4. Quick Check Symbol Quiz
   ========================================================================== */

const ALL_IUPAC_ELEMENTS = [
  ['H', 'Hydrogen'], ['He', 'Helium'], ['Li', 'Lithium'], ['Be', 'Beryllium'],
  ['B', 'Boron'], ['C', 'Carbon'], ['N', 'Nitrogen'], ['O', 'Oxygen'],
  ['F', 'Fluorine'], ['Ne', 'Neon'], ['Na', 'Sodium'], ['Mg', 'Magnesium'],
  ['Al', 'Aluminium'], ['Si', 'Silicon'], ['P', 'Phosphorus'], ['S', 'Sulfur'],
  ['Cl', 'Chlorine'], ['Ar', 'Argon'], ['K', 'Potassium'], ['Ca', 'Calcium'],
  ['Sc', 'Scandium'], ['Ti', 'Titanium'], ['V', 'Vanadium'], ['Cr', 'Chromium'],
  ['Mn', 'Manganese'], ['Fe', 'Iron'], ['Co', 'Cobalt'], ['Ni', 'Nickel'],
  ['Cu', 'Copper'], ['Zn', 'Zinc'], ['Ga', 'Gallium'], ['Ge', 'Germanium'],
  ['As', 'Arsenic'], ['Se', 'Selenium'], ['Br', 'Bromine'], ['Kr', 'Krypton'],
  ['Rb', 'Rubidium'], ['Sr', 'Strontium'], ['Y', 'Yttrium'], ['Zr', 'Zirconium'],
  ['Nb', 'Niobium'], ['Mo', 'Molybdenum'], ['Tc', 'Technetium'], ['Ru', 'Ruthenium'],
  ['Rh', 'Rhodium'], ['Pd', 'Palladium'], ['Ag', 'Silver'], ['Cd', 'Cadmium'],
  ['In', 'Indium'], ['Sn', 'Tin'], ['Sb', 'Antimony'], ['Te', 'Tellurium'],
  ['I', 'Iodine'], ['Xe', 'Xenon'], ['Cs', 'Cesium'], ['Ba', 'Barium'],
  ['La', 'Lanthanum'], ['Ce', 'Cerium'], ['Pr', 'Praseodymium'], ['Nd', 'Neodymium'],
  ['Pm', 'Promethium'], ['Sm', 'Samarium'], ['Eu', 'Europium'], ['Gd', 'Gadolinium'],
  ['Tb', 'Terbium'], ['Dy', 'Dysprosium'], ['Ho', 'Holmium'], ['Er', 'Erbium'],
  ['Tm', 'Thulium'], ['Yb', 'Ytterbium'], ['Lu', 'Lutetium'], ['Hf', 'Hafnium'],
  ['Ta', 'Tantalum'], ['W', 'Tungsten'], ['Re', 'Rhenium'], ['Os', 'Osmium'],
  ['Ir', 'Iridium'], ['Pt', 'Platinum'], ['Au', 'Gold'], ['Hg', 'Mercury'],
  ['Tl', 'Thallium'], ['Pb', 'Lead'], ['Bi', 'Bismuth'], ['Po', 'Polonium'],
  ['At', 'Astatine'], ['Rn', 'Radon'], ['Fr', 'Francium'], ['Ra', 'Radium'],
  ['Ac', 'Actinium'], ['Th', 'Thorium'], ['Pa', 'Protactinium'], ['U', 'Uranium'],
  ['Np', 'Neptunium'], ['Pu', 'Plutonium'], ['Am', 'Americium'], ['Cm', 'Curium'],
  ['Bk', 'Berkelium'], ['Cf', 'Californium'], ['Es', 'Einsteinium'], ['Fm', 'Fermium'],
  ['Md', 'Mendelevium'], ['No', 'Nobelium'], ['Lr', 'Lawrencium'], ['Rf', 'Rutherfordium'],
  ['Db', 'Dubnium'], ['Sg', 'Seaborgium'], ['Bh', 'Bohrium'], ['Hs', 'Hassium'],
  ['Mt', 'Meitnerium'], ['Ds', 'Darmstadtium'], ['Rg', 'Roentgenium'], ['Cn', 'Copernicum'],
  ['Nh', 'Nihonium'], ['Fl', 'Flerovium'], ['Mc', 'Moscovium'], ['Lv', 'Livermorium'],
  ['Ts', 'Tennessine'], ['Og', 'Oganesson'],
];

const SYMBOL_LOOKUP = new Map(
  ALL_IUPAC_ELEMENTS.map(([sym, name], idx) => [
    sym.toLowerCase(),
    { symbol: sym, name, number: idx + 1 },
  ])
);

function spellWithSymbols(rawWord) {
  const clean = rawWord.replace(/[^a-zA-Z]/g, '').toLowerCase();
  if (!clean) return null;

  const memo = new Map();
  function solve(index) {
    if (index === clean.length) return [];
    if (memo.has(index)) return memo.get(index);

    // Prefer 2-letter symbols first, then 1-letter symbols for natural element chunks
    for (const len of [2, 1]) {
      if (index + len <= clean.length) {
        const slice = clean.slice(index, index + len);
        const match = SYMBOL_LOOKUP.get(slice);
        if (match) {
          const rest = solve(index + len);
          if (rest) {
            const result = [match, ...rest];
            memo.set(index, result);
            return result;
          }
        }
      }
    }
    memo.set(index, null);
    return null;
  }

  return solve(0);
}

export function initFirst20Explorer(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const gridEl = container.querySelector('#f20-grid');
  const detailEl = container.querySelector('#f20-detail-panel');
  const quizToggleBtn = container.querySelector('#f20-quiz-toggle');
  const scoreBadge = container.querySelector('#f20-score-badge');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'First 20 Elements Explorer';

  const first20 = ELEMENTS.filter((el) => el.number <= 20);
  const isTeacherDemo = !lessonId || !activityId || container.dataset.teacherDemo === 'first20';
  const saved = !isTeacherDemo ? getLessonState(lessonId).activities?.[activityId] || {} : {};

  let quizMode = !isTeacherDemo && Boolean(saved.quizMode);
  let selectedNumber = saved.selectedNumber || 1;
  const exploredSet = new Set(Array.isArray(saved.explored) ? saved.explored : [1]);
  const solvedSet = new Set(Array.isArray(saved.solved) ? saved.solved : []);

  function persist() {
    if (isTeacherDemo) return;
    const completed = solvedSet.size >= 5 || exploredSet.size >= 6;
    if (scoreBadge) {
      scoreBadge.textContent = quizMode
        ? `Quiz Mode: ${solvedSet.size} / 20 named`
        : `Explored: ${exploredSet.size} / 20`;
    }
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'first20',
        title: titleText,
        quizMode,
        selectedNumber,
        explored: Array.from(exploredSet),
        solved: Array.from(solvedSet),
        answerSummary: `${exploredSet.size}/20 explored, ${solvedSet.size}/20 named in Quiz Mode`,
        completed,
      },
      totalActivities
    );
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.innerHTML = '';

    first20.forEach((el) => {
      // Insert spacing gap between Group 2 and Group 13 in Period 1 (after H)
      if (el.number === 2) {
        const gap = document.createElement('div');
        gap.className = 'f20-gap';
        gap.setAttribute('aria-hidden', 'true');
        gridEl.appendChild(gap);
      }

      const isSolved = solvedSet.has(el.number);
      const hideName = quizMode && !isSolved;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `f20-tile cat-${el.category}`;
      if (el.number === selectedNumber) btn.classList.add('is-selected');
      if (isSolved) btn.classList.add('is-quiz-solved');
      if (hideName) btn.classList.add('is-quiz-hidden');
      btn.setAttribute(
        'aria-label',
        hideName
          ? `Atomic number ${el.number}, symbol ${el.symbol}, name hidden`
          : `${el.number} ${el.symbol} ${el.name}`
      );

      btn.innerHTML = `
        <div class="f20-tile-top">
          <span>${el.number}</span>
          <span>${el.mass}</span>
        </div>
        <div class="f20-tile-sym">${el.symbol}</div>
        <div class="f20-tile-name">${hideName ? '???' : escapeHtml(el.name)}</div>
      `;

      btn.addEventListener('click', () => {
        selectedNumber = el.number;
        exploredSet.add(el.number);
        renderGrid();
        renderDetail();
        persist();
      });

      gridEl.appendChild(btn);
    });
  }

  function renderDetail() {
    if (!detailEl) return;
    const el = first20.find((item) => item.number === selectedNumber) || first20[0];
    const isSolved = solvedSet.has(el.number);
    const hideName = quizMode && !isSolved;

    detailEl.innerHTML = `
      <div class="pt-inspector-badge cat-${el.category}">
        <span class="pt-num">${el.number}</span>
        <span class="pt-sym">${el.symbol}</span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 6px;">
        <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px;">
          <h3 style="font-size: 1.125rem;">${hideName ? `Element #${el.number} (${el.symbol})` : escapeHtml(el.name)}</h3>
          <span class="meta-line">Atomic mass: <strong class="tabular-nums">${el.mass}</strong> · ${escapeHtml(el.categoryLabel)}</span>
        </div>
        <p style="font-size: 0.9375rem;">${escapeHtml(el.fact)} <strong>Uses:</strong> ${formatChemHtml(el.uses)}.</p>
        ${
          quizMode
            ? `<form class="f20-quiz-form" id="f20-quiz-form">
                <label class="sr-only" for="f20-name-input">Type element name for ${el.symbol}</label>
                <input id="f20-name-input" class="table-input" style="max-width: 220px;" type="text" placeholder="Type name for ${el.symbol}..." value="${isSolved ? escapeHtml(el.name) : ''}" autocomplete="off" />
                <button type="submit" class="btn btn-primary btn-sm">Check Name</button>
                <span id="f20-quiz-msg" style="font-size: 0.8125rem; font-weight: 600;">${isSolved ? '✓ Matched!' : ''}</span>
              </form>`
            : ''
        }
      </div>
    `;

    const form = detailEl.querySelector('#f20-quiz-form');
    const input = detailEl.querySelector('#f20-name-input');
    const msg = detailEl.querySelector('#f20-quiz-msg');

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const guess = (input?.value || '').trim().toLowerCase();
      const accepted = [el.name.toLowerCase()];
      if (el.number === 13) accepted.push('aluminum');
      if (el.number === 16) accepted.push('sulphur');

      if (accepted.includes(guess)) {
        solvedSet.add(el.number);
        renderGrid();
        renderDetail();
        persist();
      } else if (msg) {
        msg.style.color = 'var(--error)';
        msg.textContent = `✕ Not quite — hint: starts with "${el.name.slice(0, 2)}..."`;
      }
    });
  }

  quizToggleBtn?.addEventListener('click', () => {
    quizMode = !quizMode;
    quizToggleBtn.textContent = quizMode ? 'Exit Quiz Mode' : 'Toggle Quiz Mode';
    quizToggleBtn.setAttribute('aria-pressed', quizMode ? 'true' : 'false');
    renderGrid();
    renderDetail();
    persist();
  });

  if (quizToggleBtn) {
    quizToggleBtn.textContent = quizMode ? 'Exit Quiz Mode' : 'Toggle Quiz Mode';
    quizToggleBtn.setAttribute('aria-pressed', quizMode ? 'true' : 'false');
  }
  if (scoreBadge) {
    scoreBadge.textContent = quizMode
      ? `Quiz Mode: ${solvedSet.size} / 20 named`
      : `Explored: ${exploredSet.size} / 20`;
  }

  renderGrid();
  renderDetail();
}

export function initParticleMatch(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const cards = Array.from(container.querySelectorAll('[data-particle-card]'));
  const checkBtn = container.querySelector('[data-particle-check]');
  const resetBtn = container.querySelector('[data-particle-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Particle Classification';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const selections = { ...(saved.selections || {}) };

  function syncCardButtons() {
    cards.forEach((card) => {
      const cardId = card.dataset.particleCard;
      const chosen = selections[cardId] || '';
      card.querySelectorAll('[data-choice]').forEach((btn) => {
        const isActive = btn.dataset.choice === chosen;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
    });
  }

  function persist(completed) {
    const summary = cards
      .map((c) => `${c.dataset.label}: ${selections[c.dataset.particleCard] || 'unanswered'}`)
      .join('; ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'particle-match',
        title: titleText,
        selections,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  function evaluate(save) {
    let correctCount = 0;
    let answeredCount = 0;

    cards.forEach((card) => {
      const cardId = card.dataset.particleCard;
      const target = card.dataset.answer;
      const chosen = selections[cardId];
      card.classList.remove('is-correct', 'is-incorrect');
      if (chosen) {
        answeredCount += 1;
        const ok = chosen === target;
        card.classList.add(ok ? 'is-correct' : 'is-incorrect');
        if (ok) correctCount += 1;
      }
    });

    const allCorrect = answeredCount === cards.length && correctCount === cards.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (answeredCount < cards.length) {
        feedbackEl.textContent = `Choose an arrangement for all ${cards.length} elements (${answeredCount}/${cards.length} selected).`;
      } else if (allCorrect) {
        feedbackEl.textContent = `✓ Excellent! All 6 elements are classified accurately.`;
      } else {
        feedbackEl.textContent = `✕ ${correctCount} of ${cards.length} correct. Check the hints on any highlighted red cards.`;
      }
    }

    if (save) persist(allCorrect);
  }

  cards.forEach((card) => {
    const cardId = card.dataset.particleCard;
    card.querySelectorAll('[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selections[cardId] = btn.dataset.choice;
        card.classList.remove('is-correct', 'is-incorrect');
        syncCardButtons();
        persist(false);
      });
    });

    const hintBtn = card.querySelector('[data-hint-toggle]');
    const hintBox = card.querySelector('.hint-box');
    hintBtn?.addEventListener('click', () => {
      if (!hintBox) return;
      const hidden = hintBox.hasAttribute('hidden');
      if (hidden) {
        hintBox.removeAttribute('hidden');
        hintBtn.textContent = 'Hide Hint';
      } else {
        hintBox.setAttribute('hidden', '');
        hintBtn.textContent = 'Show Hint';
      }
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));
  resetBtn?.addEventListener('click', () => {
    Object.keys(selections).forEach((k) => delete selections[k]);
    cards.forEach((c) => c.classList.remove('is-correct', 'is-incorrect'));
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    syncCardButtons();
    persist(false);
  });

  syncCardButtons();
  if (saved.completed) evaluate(false);
}

export function initSymbolSpeller(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const input = container.querySelector('#speller-word-input');
  const testBtn = container.querySelector('#speller-test-btn');
  const clearBtn = container.querySelector('#speller-clear-btn');
  const tilesOut = container.querySelector('#speller-tiles-out');
  const feedbackEl = container.querySelector('.activity-feedback');
  const savedListEl = container.querySelector('#speller-saved-words');
  const bestLabelEl = container.querySelector('#speller-best-score');
  const chips = Array.from(container.querySelectorAll('[data-speller-chip]'));
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Spell Words with Element Symbols';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const validWords = Array.isArray(saved.validWords) ? [...saved.validWords] : [];

  function renderSavedWords() {
    if (savedListEl) {
      savedListEl.innerHTML = validWords
        .map((w) => `<span class="speller-saved-item">${escapeHtml(w.formatted)} (${w.length} letters)</span>`)
        .join('');
    }
    if (bestLabelEl) {
      const best = validWords.reduce((max, item) => Math.max(max, item.length), 0);
      bestLabelEl.textContent = best > 0 ? `Longest valid word: ${best} letters` : 'No valid words tested yet';
    }
  }

  function renderMatch(word, matches) {
    if (!tilesOut || !feedbackEl) return;
    feedbackEl.classList.add('is-visible');

    if (!matches) {
      tilesOut.innerHTML = '';
      tilesOut.setAttribute('hidden', '');
      feedbackEl.classList.remove('is-success');
      feedbackEl.classList.add('is-error');
      feedbackEl.textContent = `✕ "${word}" cannot be spelled purely with Periodic Table symbols. Try swapping letters or testing another word!`;
      return;
    }

    const formatted = matches.map((m) => m.symbol).join('-');
    tilesOut.removeAttribute('hidden');
    tilesOut.innerHTML = matches
      .map(
        (m) => `
      <div class="speller-tile">
        <span class="pt-num">${m.number}</span>
        <span class="speller-tile-sym">${m.symbol}</span>
        <span class="speller-tile-name">${escapeHtml(m.name)}</span>
      </div>`
      )
      .join('');

    const lettersLen = matches.map((m) => m.symbol).join('').length;
    feedbackEl.classList.remove('is-error');
    feedbackEl.classList.add('is-success');
    feedbackEl.textContent = `✓ Valid! ${formatted} (${lettersLen} letters using ${matches.length} element symbols).`;

    if (!validWords.some((item) => item.formatted.toLowerCase() === formatted.toLowerCase())) {
      validWords.push({ formatted, length: lettersLen });
      validWords.sort((a, b) => b.length - a.length);
    }
    renderSavedWords();

    const best = validWords[0];
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'symbol-speller',
        title: titleText,
        validWords,
        answerSummary: best
          ? `Best word: ${best.formatted} (${best.length} letters)`
          : formatted,
        completed: validWords.length > 0,
      },
      totalActivities
    );
  }

  function handleTest() {
    const raw = (input?.value || '').trim();
    if (!raw) return;
    const matches = spellWithSymbols(raw);
    renderMatch(raw, matches);
  }

  testBtn?.addEventListener('click', handleTest);
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleTest();
    }
  });

  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      if (!input) return;
      input.value = `${input.value}${chip.dataset.spellerChip || ''}`;
      input.focus();
    });
  });

  clearBtn?.addEventListener('click', () => {
    if (input) input.value = '';
    if (tilesOut) {
      tilesOut.innerHTML = '';
      tilesOut.setAttribute('hidden', '');
    }
    feedbackEl?.classList.remove('is-visible', 'is-success', 'is-error');
  });

  renderSavedWords();
}

export function initQuickCheckGrid(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const items = Array.from(container.querySelectorAll('[data-symbol-answer]'));
  const checkBtn = container.querySelector('[data-symbol-quiz-check]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Symbol Quick Check';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};

  function evaluate(save) {
    let correct = 0;
    const answers = {};

    items.forEach((box) => {
      const sym = box.dataset.symbolKey;
      const expectedList = (box.dataset.symbolAnswer || '')
        .toLowerCase()
        .split('|')
        .map((s) => s.trim());
      const input = box.querySelector('input');
      const val = (input?.value || '').trim();
      answers[sym] = val;

      box.classList.remove('is-correct', 'is-incorrect');
      if (val) {
        const ok = expectedList.includes(val.toLowerCase());
        box.classList.add(ok ? 'is-correct' : 'is-incorrect');
        if (ok) correct += 1;
      }
    });

    const allCorrect = correct === items.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      feedbackEl.textContent = allCorrect
        ? `✓ All ${items.length} element symbols identified correctly!`
        : `${correct} of ${items.length} correct. Tip: K comes from the Latin name "kalium" (Potassium).`;
    }

    if (save) {
      const summary = Object.entries(answers)
        .map(([k, v]) => `${k}=${v || '?'}`)
        .join(', ');
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'symbol-quiz',
          title: titleText,
          answers,
          answerSummary: summary,
          completed: allCorrect,
        },
        totalActivities
      );
    }
  }

  checkBtn?.addEventListener('click', () => evaluate(true));

  if (saved.answers) {
    items.forEach((box) => {
      const sym = box.dataset.symbolKey;
      const input = box.querySelector('input');
      if (input && typeof saved.answers[sym] === 'string') {
        input.value = saved.answers[sym];
      }
    });
    if (saved.completed) evaluate(false);
  }
}

/* ==========================================================================
   Lesson 2 Interactive Engines:
   1. Reflection Prompt (Starter)
   2. Periodic Table Classification Map (Metals / Metalloids / Non-metals)
   3. Unknown Metal Detective Table + Guided Checklist
   4. Metal Poster Planner
   ========================================================================== */

export function initReflection(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const textarea = container.querySelector('textarea');
  const statusEl = container.querySelector('[data-reflection-status]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Starter Reflection';

  const saved = getLessonState(lessonId).activities?.[activityId];
  if (saved?.text && textarea) {
    textarea.value = saved.text;
    if (statusEl) statusEl.textContent = 'Saved to your notes';
  }

  let timer = null;
  textarea?.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const val = textarea.value.trim();
      const words = val ? val.split(/\s+/).length : 0;
      const completed = words >= 3;
      if (statusEl) {
        statusEl.textContent = completed
          ? 'Saved and complete'
          : val
            ? 'Saved (add at least 3 words)'
            : 'Type your response to auto-save';
      }
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'reflection',
          title: titleText,
          text: textarea.value,
          answerSummary: val || 'No response yet',
          completed,
        },
        totalActivities
      );
    }, 180);
  });
}

const PT_CLASS_LAYOUT = [
  // Period 1
  ['H', 1, 1, 'nonmetal', 'Hydrogen'], ['He', 1, 18, 'nonmetal', 'Helium'],
  // Period 2
  ['Li', 2, 1, 'metal', 'Lithium'], ['Be', 2, 2, 'metal', 'Beryllium'],
  ['B', 2, 13, 'metalloid', 'Boron'], ['C', 2, 14, 'nonmetal', 'Carbon'],
  ['N', 2, 15, 'nonmetal', 'Nitrogen'], ['O', 2, 16, 'nonmetal', 'Oxygen'],
  ['F', 2, 17, 'nonmetal', 'Fluorine'], ['Ne', 2, 18, 'nonmetal', 'Neon'],
  // Period 3
  ['Na', 3, 1, 'metal', 'Sodium'], ['Mg', 3, 2, 'metal', 'Magnesium'],
  ['Al', 3, 13, 'metal', 'Aluminium'], ['Si', 3, 14, 'metalloid', 'Silicon'],
  ['P', 3, 15, 'nonmetal', 'Phosphorus'], ['S', 3, 16, 'nonmetal', 'Sulfur'],
  ['Cl', 3, 17, 'nonmetal', 'Chlorine'], ['Ar', 3, 18, 'nonmetal', 'Argon'],
  // Period 4
  ['K', 4, 1, 'metal', 'Potassium'], ['Ca', 4, 2, 'metal', 'Calcium'],
  ['Sc', 4, 3, 'metal', 'Scandium'], ['Ti', 4, 4, 'metal', 'Titanium'],
  ['V', 4, 5, 'metal', 'Vanadium'], ['Cr', 4, 6, 'metal', 'Chromium'],
  ['Mn', 4, 7, 'metal', 'Manganese'], ['Fe', 4, 8, 'metal', 'Iron'],
  ['Co', 4, 9, 'metal', 'Cobalt'], ['Ni', 4, 10, 'metal', 'Nickel'],
  ['Cu', 4, 11, 'metal', 'Copper'], ['Zn', 4, 12, 'metal', 'Zinc'],
  ['Ga', 4, 13, 'metal', 'Gallium'], ['Ge', 4, 14, 'metalloid', 'Germanium'],
  ['As', 4, 15, 'metalloid', 'Arsenic'], ['Se', 4, 16, 'nonmetal', 'Selenium'],
  ['Br', 4, 17, 'nonmetal', 'Bromine'], ['Kr', 4, 18, 'nonmetal', 'Krypton'],
  // Period 5
  ['Rb', 5, 1, 'metal', 'Rubidium'], ['Sr', 5, 2, 'metal', 'Strontium'],
  ['Y', 5, 3, 'metal', 'Yttrium'], ['Zr', 5, 4, 'metal', 'Zirconium'],
  ['Nb', 5, 5, 'metal', 'Niobium'], ['Mo', 5, 6, 'metal', 'Molybdenum'],
  ['Tc', 5, 7, 'metal', 'Technetium'], ['Ru', 5, 8, 'metal', 'Ruthenium'],
  ['Rh', 5, 9, 'metal', 'Rhodium'], ['Pd', 5, 10, 'metal', 'Palladium'],
  ['Ag', 5, 11, 'metal', 'Silver'], ['Cd', 5, 12, 'metal', 'Cadmium'],
  ['In', 5, 13, 'metal', 'Indium'], ['Sn', 5, 14, 'metal', 'Tin'],
  ['Sb', 5, 15, 'metalloid', 'Antimony'], ['Te', 5, 16, 'metalloid', 'Tellurium'],
  ['I', 5, 17, 'nonmetal', 'Iodine'], ['Xe', 5, 18, 'nonmetal', 'Xenon'],
  // Period 6
  ['Cs', 6, 1, 'metal', 'Cesium'], ['Ba', 6, 2, 'metal', 'Barium'],
  ['La*', 6, 3, 'metal', 'Lanthanum'], ['Hf', 6, 4, 'metal', 'Hafnium'],
  ['Ta', 6, 5, 'metal', 'Tantalum'], ['W', 6, 6, 'metal', 'Tungsten'],
  ['Re', 6, 7, 'metal', 'Rhenium'], ['Os', 6, 8, 'metal', 'Osmium'],
  ['Ir', 6, 9, 'metal', 'Iridium'], ['Pt', 6, 10, 'metal', 'Platinum'],
  ['Au', 6, 11, 'metal', 'Gold'], ['Hg', 6, 12, 'metal', 'Mercury'],
  ['Tl', 6, 13, 'metal', 'Thallium'], ['Pb', 6, 14, 'metal', 'Lead'],
  ['Bi', 6, 15, 'metal', 'Bismuth'], ['Po', 6, 16, 'metal', 'Polonium'],
  ['At', 6, 17, 'metalloid', 'Astatine'], ['Rn', 6, 18, 'nonmetal', 'Radon'],
  // Period 7
  ['Fr', 7, 1, 'metal', 'Francium'], ['Ra', 7, 2, 'metal', 'Radium'],
  ['Ac*', 7, 3, 'metal', 'Actinium'], ['Rf', 7, 4, 'metal', 'Rutherfordium'],
  ['Db', 7, 5, 'metal', 'Dubnium'], ['Sg', 7, 6, 'metal', 'Seaborgium'],
  ['Bh', 7, 7, 'metal', 'Bohrium'], ['Hs', 7, 8, 'metal', 'Hassium'],
  ['Mt', 7, 9, 'metal', 'Meitnerium'], ['Ds', 7, 10, 'metal', 'Darmstadtium'],
  ['Rg', 7, 11, 'metal', 'Roentgenium'], ['Cn', 7, 12, 'metal', 'Copernicium'],
  ['Nh', 7, 13, 'metal', 'Nihonium'], ['Fl', 7, 14, 'metal', 'Flerovium'],
  ['Mc', 7, 15, 'metal', 'Moscovium'], ['Lv', 7, 16, 'metal', 'Livermorium'],
  ['Ts', 7, 17, 'nonmetal', 'Tennessine'], ['Og', 7, 18, 'nonmetal', 'Oganesson'],
];

const CLASS_DESCRIPTIONS = {
  all: {
    title: 'All Three Regions',
    body: 'Most elements on the Periodic Table (over 75%) are metals on the left and centre. A diagonal staircase of metalloids separates metals from the non-metals on the upper right.',
  },
  metal: {
    title: 'Metals (Left & Centre)',
    body: 'Metals sit on the left and across the middle of the Periodic Table (Groups 1–12 and lower Groups 13–16). They are typically shiny, solid, malleable, and great conductors of heat and electricity.',
  },
  metalloid: {
    title: 'Metalloids (The Diagonal Staircase)',
    body: 'Metalloids (B, Si, Ge, As, Sb, Te, At) sit along the zig-zag boundary between metals and non-metals. They share properties of both—like silicon, which looks shiny like a metal but conducts electricity as a semiconductor.',
  },
  nonmetal: {
    title: 'Non-Metals (Upper Right + Hydrogen)',
    body: 'Non-metals sit in the upper-right corner (plus Hydrogen at top left). Many are gases at room temperature (O<sub>2</sub>, N<sub>2</sub>, Cl<sub>2</sub>, He), while solids like carbon and sulfur are dull and brittle.',
  },
};

export function initPtClassMap(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const gridEl = container.querySelector('#pt-map-grid');
  const summaryEl = container.querySelector('#pt-map-summary');
  const buttons = Array.from(container.querySelectorAll('[data-class-filter]'));
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Periodic Table Classification Map';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let activeGroup = saved.activeGroup || 'all';
  const visited = new Set(Array.isArray(saved.visited) ? saved.visited : []);

  function renderSummary(clickedElement = null) {
    if (!summaryEl) return;
    const info = CLASS_DESCRIPTIONS[activeGroup] || CLASS_DESCRIPTIONS.all;
    const extra = clickedElement
      ? `<p style="font-size: 0.875rem; color: var(--accent-accessible); font-weight: 600;">Selected: ${escapeHtml(clickedElement[4])} (${clickedElement[0]}) — classified as ${clickedElement[3].toUpperCase()}.</p>`
      : '';
    summaryEl.innerHTML = `
      <strong>${escapeHtml(info.title)}</strong>
      <p style="font-size: 0.9375rem;">${formatChemHtml(info.body)}</p>
      ${extra}
    `;
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.innerHTML = '';

    PT_CLASS_LAYOUT.forEach((item) => {
      const [sym, period, group, cat, name] = item;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `pt-map-cell class-${cat}`;
      if (activeGroup !== 'all' && cat !== activeGroup) {
        cell.classList.add('is-dimmed');
      }
      cell.style.gridRow = `${period}`;
      cell.style.gridColumn = `${group}`;
      cell.textContent = sym;
      cell.title = `${name} (${cat})`;
      cell.setAttribute('aria-label', `${name}, ${cat}`);
      cell.addEventListener('click', () => {
        activeGroup = cat;
        visited.add(cat);
        buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.classFilter === cat));
        renderGrid();
        renderSummary(item);
        persist();
      });
      gridEl.appendChild(cell);
    });
  }

  function persist() {
    const completed = visited.has('metal') && visited.has('metalloid') && visited.has('nonmetal');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'pt-class-map',
        title: titleText,
        activeGroup,
        visited: Array.from(visited),
        answerSummary: `Explored ${visited.size}/3 element regions (${Array.from(visited).join(', ') || 'none'})`,
        completed,
      },
      totalActivities
    );
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeGroup = btn.dataset.classFilter || 'all';
      if (activeGroup !== 'all') visited.add(activeGroup);
      buttons.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderGrid();
      renderSummary();
      persist();
    });
  });

  buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.classFilter === activeGroup));
  renderGrid();
  renderSummary();
}

export function initDetective(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const choiceBtns = Array.from(container.querySelectorAll('[data-unknown-choice]'));
  const textarea = container.querySelector('#detective-reasoning');
  const saveBtn = container.querySelector('#detective-save-btn');
  const sampleBtn = container.querySelector('#detective-sample-btn');
  const sampleBox = container.querySelector('#detective-sample-box');
  const feedbackEl = container.querySelector('.activity-feedback');
  const checkConduct = container.querySelector('[data-check-keyword="conduct"]');
  const checkLustre = container.querySelector('[data-check-keyword="lustre"]');
  const checkMalleable = container.querySelector('[data-check-keyword="malleable"]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Unknown Metal Detective';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let selectedUnknown = saved.selectedUnknown || '';

  if (saved.reasoning && textarea) {
    textarea.value = saved.reasoning;
  }

  function updateChecklist() {
    const text = (textarea?.value || '').toLowerCase();
    const hasConduct = /(conduct|electric|electricity|circuit)/.test(text);
    const hasLustre = /(lustr|shiny|shine|reflect)/.test(text);
    const hasMalleable = /(malleab|bend|bent|break|brittle|shape)/.test(text);

    checkConduct?.classList.toggle('is-met', hasConduct);
    checkLustre?.classList.toggle('is-met', hasLustre);
    checkMalleable?.classList.toggle('is-met', hasMalleable);

    return { hasConduct, hasLustre, hasMalleable };
  }

  function applyChoiceUI() {
    choiceBtns.forEach((btn) => {
      const val = btn.dataset.unknownChoice;
      const isSelected = val === selectedUnknown;
      btn.classList.toggle('is-selected', isSelected);
      btn.classList.toggle('is-correct', isSelected && val === 'B');
      btn.classList.toggle('is-incorrect', isSelected && val !== 'B');
    });
  }

  function persist(showFeedback = true) {
    const { hasConduct, hasLustre, hasMalleable } = updateChecklist();
    const reasoning = (textarea?.value || '').trim();
    const isChoiceRight = selectedUnknown === 'B';
    const hasReasoning = reasoning.length >= 20 && hasConduct && hasMalleable;
    const completed = isChoiceRight && hasReasoning;

    if (showFeedback && feedbackEl) {
      feedbackEl.classList.add('is-visible');
      if (!selectedUnknown) {
        feedbackEl.classList.remove('is-success');
        feedbackEl.classList.add('is-error');
        feedbackEl.textContent = 'Select Unknown A, B, or C first.';
      } else if (!isChoiceRight) {
        feedbackEl.classList.remove('is-success');
        feedbackEl.classList.add('is-error');
        feedbackEl.textContent = `✕ Unknown ${selectedUnknown} is shiny, but it cannot conduct electricity and breaks when bent. Look for the unknown that passes all three metal tests.`;
      } else if (!hasReasoning) {
        feedbackEl.classList.remove('is-error');
        feedbackEl.classList.add('is-success');
        feedbackEl.textContent =
          '✓ Unknown B is indeed the metal! Now write a short paragraph mentioning conductivity, lustre, and malleability to complete this task.';
      } else {
        feedbackEl.classList.remove('is-error');
        feedbackEl.classList.add('is-success');
        feedbackEl.textContent =
          '✓ Great scientific reasoning! Unknown B is the metal, and your explanation covers the key evidence.';
      }
    }

    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'detective',
        title: titleText,
        selectedUnknown,
        reasoning: textarea?.value || '',
        answerSummary: `Selected Unknown ${selectedUnknown || '?'} — ${reasoning || 'No explanation yet'}`,
        completed,
      },
      totalActivities
    );
  }

  choiceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedUnknown = btn.dataset.unknownChoice || '';
      applyChoiceUI();
      persist(true);
    });
  });

  let timer = null;
  textarea?.addEventListener('input', () => {
    updateChecklist();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => persist(false), 220);
  });

  saveBtn?.addEventListener('click', () => persist(true));

  sampleBtn?.addEventListener('click', () => {
    if (!sampleBox) return;
    const hidden = sampleBox.hasAttribute('hidden');
    if (hidden) {
      sampleBox.removeAttribute('hidden');
      sampleBtn.textContent = 'Hide Model Explanation';
    } else {
      sampleBox.setAttribute('hidden', '');
      sampleBtn.textContent = 'Show Model Explanation';
    }
  });

  applyChoiceUI();
  updateChecklist();
  if (saved.selectedUnknown) {
    persist(false);
  }
}

export function initMetalPoster(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const metalSelect = container.querySelector('#poster-metal-select');
  const useInput = container.querySelector('#poster-use-input');
  const propBtns = Array.from(container.querySelectorAll('[data-poster-prop]'));
  const prop1Input = container.querySelector('#poster-prop1-explain');
  const prop2Input = container.querySelector('#poster-prop2-explain');
  const deepInput = container.querySelector('#poster-deep-explain');
  const statusEl = container.querySelector('#poster-status');
  const hintBtn = container.querySelector('#poster-hint-toggle');
  const hintBox = container.querySelector('#poster-hint-box');
  const propLimitNote = container.querySelector('#poster-prop-limit-note');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Metal Poster Planner';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let selectedProps = Array.isArray(saved.selectedProps) ? [...saved.selectedProps] : [];

  if (metalSelect && saved.metal) metalSelect.value = saved.metal;
  if (useInput && saved.use) useInput.value = saved.use;
  if (prop1Input && saved.prop1Explain) prop1Input.value = saved.prop1Explain;
  if (prop2Input && saved.prop2Explain) prop2Input.value = saved.prop2Explain;
  if (deepInput && saved.deepExplain) deepInput.value = saved.deepExplain;

  function syncPropButtons() {
    propBtns.forEach((btn) => {
      const prop = btn.dataset.posterProp;
      const active = selectedProps.includes(prop);
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (propLimitNote) {
      propLimitNote.textContent = `Selected (${selectedProps.length}/2): ${selectedProps.join(' & ') || 'Choose any 2 properties'}`;
    }
  }

  function savePoster() {
    const metal = metalSelect?.value || '';
    const use = (useInput?.value || '').trim();
    const prop1Explain = (prop1Input?.value || '').trim();
    const prop2Explain = (prop2Input?.value || '').trim();
    const deepExplain = (deepInput?.value || '').trim();

    const completed =
      Boolean(metal) &&
      use.length > 0 &&
      selectedProps.length === 2 &&
      prop1Explain.length > 0 &&
      prop2Explain.length > 0 &&
      deepExplain.length > 0;

    if (statusEl) {
      statusEl.textContent = completed
        ? '✓ Poster plan complete and auto-saved'
        : 'All fields auto-save locally';
    }

    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'metal-poster',
        title: titleText,
        metal,
        use,
        selectedProps,
        prop1Explain,
        prop2Explain,
        deepExplain,
        answerSummary: `${metal || 'No metal'} for ${use || 'unspecified use'} (${selectedProps.join(', ') || 'no properties'})`,
        completed,
      },
      totalActivities
    );
  }

  propBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const prop = btn.dataset.posterProp;
      if (selectedProps.includes(prop)) {
        selectedProps = selectedProps.filter((p) => p !== prop);
      } else {
        if (selectedProps.length >= 2) {
          selectedProps.shift();
        }
        selectedProps.push(prop);
      }
      syncPropButtons();
      savePoster();
    });
  });

  let timer = null;
  [metalSelect, useInput, prop1Input, prop2Input, deepInput].forEach((el) => {
    el?.addEventListener('input', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(savePoster, 200);
    });
    el?.addEventListener('change', savePoster);
  });

  hintBtn?.addEventListener('click', () => {
    if (!hintBox) return;
    const hidden = hintBox.hasAttribute('hidden');
    if (hidden) {
      hintBox.removeAttribute('hidden');
      hintBtn.textContent = 'Hide Particle Explanation Hint';
    } else {
      hintBox.setAttribute('hidden', '');
      hintBtn.textContent = 'Show Particle Explanation Hint';
    }
  });

  syncPropButtons();
  if (saved.completed && statusEl) {
    statusEl.textContent = '✓ Poster plan complete and auto-saved';
  }
}

/* ==========================================================================
   Lesson 2 Interactive Engines:
   0. Build the Atom & Sea of Electrons Simulator (Protons, Neutrons, Stability, Release Electrons)
   1. Label the Atom Hotspots (1-5)
   2. Subatomic Particles Table (Select/Check)
   3. Electron Shell Builder (C, Ne, Ca with 2, 8, 8, 2 rule)
   4. Problem Set Validator (Numeric / Text with worked feedback)
   5. Rubric Keyword Explainer (Reusable for written justifications)
   ========================================================================== */

const STABLE_NEUTRONS_1_TO_20 = {
  1: [0, 1],
  2: [1, 2],
  3: [3, 4],
  4: [5],
  5: [5, 6],
  6: [6, 7],
  7: [7, 8],
  8: [8, 9, 10],
  9: [10],
  10: [10, 11, 12],
  11: [12],
  12: [12, 13, 14],
  13: [14],
  14: [14, 15, 16],
  15: [16],
  16: [16, 17, 18, 20],
  17: [18, 20],
  18: [18, 20, 22],
  19: [20, 22],
  20: [20, 22, 23, 24, 26, 28],
};

function getFirst20Shells(count) {
  const caps = [2, 8, 8, 2];
  const out = [0, 0, 0, 0];
  let left = Math.max(0, Math.min(20, count));
  for (let i = 0; i < caps.length; i += 1) {
    const take = Math.min(left, caps[i]);
    out[i] = take;
    left -= take;
  }
  return out;
}

export function initAtomSeaBuilder(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const svgEl = container.querySelector('#atom-sea-svg');
  const pCountEl = container.querySelector('[data-sea-count="p"]');
  const nCountEl = container.querySelector('[data-sea-count="n"]');
  const eCountEl = container.querySelector('[data-sea-count="e"]');
  const elementNameEl = container.querySelector('[data-sea-readout="element"]');
  const massEl = container.querySelector('[data-sea-readout="mass"]');
  const chargeEl = container.querySelector('[data-sea-readout="charge"]');
  const stabilityEl = container.querySelector('[data-sea-readout="stability"]');
  const stabilityNoteEl = container.querySelector('[data-sea-stability-note]');
  const releaseBtn = container.querySelector('[data-sea-release]');
  const returnSeaBtn = container.querySelector('[data-sea-return]');
  const resetBtn = container.querySelector('[data-sea-reset]');
  const eMinusBtn = container.querySelector('[data-sea-delta="e:-1"]');
  const ePlusBtn = container.querySelector('[data-sea-delta="e:1"]');
  const pMinusBtn = container.querySelector('[data-sea-delta="p:-1"]');
  const pPlusBtn = container.querySelector('[data-sea-delta="p:1"]');
  const nMinusBtn = container.querySelector('[data-sea-delta="n:-1"]');
  const nPlusBtn = container.querySelector('[data-sea-delta="n:1"]');
  const presetBtns = Array.from(container.querySelectorAll('[data-sea-preset]'));
  const statusBanner = container.querySelector('[data-sea-banner]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Build the Atom & Release Electrons';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let protons = typeof saved.protons === 'number' ? saved.protons : 1;
  let neutrons = typeof saved.neutrons === 'number' ? saved.neutrons : 0;
  let electronsReleased = Boolean(saved.electronsReleased);
  let capturedElectrons = typeof saved.capturedElectrons === 'number' ? saved.capturedElectrons : 0;
  let hasReleasedOnce = Boolean(saved.hasReleasedOnce);

  let isAnimating = false;
  let animFrameId = null;
  let animState = null;

  const CX = 180;
  const CY = 196;
  const SHELL_RADII = [48, 74, 100, 126];

  // Precomputed sea electron positions drifting in the outer perimeter (outside Shell 4)
  const SEA_PARTICLES = Array.from({ length: 24 }, (_, idx) => {
    const angle = (Math.PI * 2 * idx) / 24 + (idx % 2 === 0 ? 0.08 : -0.06);
    const radius = idx % 3 === 0 ? 154 : idx % 3 === 1 ? 144 : 164;
    return {
      x: CX + radius * Math.cos(angle),
      y: CY + radius * Math.sin(angle),
      angle,
    };
  });

  function cancelAnimation() {
    if (animFrameId !== null) {
      window.cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    isAnimating = false;
    animState = null;
  }

  function getStabilityInfo(p, n) {
    if (p === 0) {
      return {
        isStable: false,
        label: 'No Nucleus Yet',
        note: 'Add at least 1 proton to create an atomic nucleus.',
      };
    }
    const stableList = STABLE_NEUTRONS_1_TO_20[p] || [];
    if (stableList.includes(n)) {
      return {
        isStable: true,
        label: '✓ Stable Nucleus',
        note:
          p === 1 && n === 0
            ? 'Hydrogen-1 has only 1 proton, so there is no proton–proton repulsion to overcome.'
            : 'Neutrons and the strong nuclear force balance out proton–proton electrostatic repulsion.',
      };
    }
    const minN = stableList[0] ?? p;
    const maxN = stableList[stableList.length - 1] ?? p;
    if (n < minN) {
      return {
        isStable: false,
        label: '⚠ Unstable (Too Few Neutrons)',
        note: `Proton–proton electrostatic repulsion is too strong with only ${n} neutron${n === 1 ? '' : 's'}. Add neutrons so the strong nuclear force can stabilize the nucleus.`,
      };
    }
    if (n > maxN) {
      return {
        isStable: false,
        label: '⚠ Unstable (Too Many Neutrons)',
        note: `This isotope has ${n} neutrons—too neutron-rich for long-term stability (radioactive).`,
      };
    }
    return {
      isStable: false,
      label: '⚠ Unstable Isotope',
      note: 'This proton–neutron combination is unstable and undergoes radioactive decay.',
    };
  }

  function persist() {
    const elObj = ELEMENTS.find((el) => el.number === protons);
    const nameStr = elObj ? `${elObj.name} (${elObj.symbol})` : 'None';
    const charge = protons - (electronsReleased ? capturedElectrons : 0);
    const chargeStr = charge > 0 ? `+${charge}` : `${charge}`;
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'atom-sea-builder',
        title: titleText,
        protons,
        neutrons,
        electronsReleased,
        capturedElectrons,
        hasReleasedOnce,
        answerSummary: `${nameStr}, Mass ${protons + neutrons}, Net Charge ${chargeStr}`,
        completed: hasReleasedOnce && protons >= 2,
      },
      totalActivities
    );
  }

  function renderNucleons(cx, cy) {
    const nucleons = [];
    const maxCount = Math.max(protons, neutrons);
    for (let i = 0; i < maxCount; i += 1) {
      if (i < protons) nucleons.push('p');
      if (i < neutrons) nucleons.push('n');
    }
    return nucleons
      .map((kind, idx) => {
        const angle = idx * 2.39996;
        const dist = idx === 0 ? 0 : Math.min(24, 5.8 * Math.sqrt(idx));
        const x = cx + dist * Math.cos(angle);
        const y = cy + dist * Math.sin(angle);
        if (kind === 'p') {
          return `
            <g>
              <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.8" fill="#DC2626" stroke="#FFFFFF" stroke-width="1.2" />
              <text x="${x.toFixed(1)}" y="${(y + 0.4).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8.2" font-weight="700">+</text>
            </g>`;
        }
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.8" fill="#64748B" stroke="#FFFFFF" stroke-width="1.2" />`;
      })
      .join('');
  }

  function buildAttractionTargets(count) {
    const shellCounts = getFirst20Shells(count);
    const targets = [];
    const usedSeaIndices = new Set();

    shellCounts.forEach((sCount, sIdx) => {
      const r = SHELL_RADII[sIdx];
      for (let k = 0; k < sCount; k += 1) {
        const angle = (Math.PI * 2 * k) / sCount - Math.PI / 2;
        const tx = CX + r * Math.cos(angle);
        const ty = CY + r * Math.sin(angle);

        // Pick closest unused sea electron so trajectories stay clean and non-crossing
        let bestIdx = 0;
        let bestDist = Infinity;
        SEA_PARTICLES.forEach((pt, idx) => {
          if (usedSeaIndices.has(idx)) return;
          const dx = pt.x - tx;
          const dy = pt.y - ty;
          const d = dx * dx + dy * dy;
          if (d < bestDist) {
            bestDist = d;
            bestIdx = idx;
          }
        });
        usedSeaIndices.add(bestIdx);
        const src = SEA_PARTICLES[bestIdx];
        targets.push({
          sx: src.x,
          sy: src.y,
          tx,
          ty,
          seaIdx: bestIdx,
          shellIdx: sIdx,
        });
      }
    });

    return targets;
  }

  function render(nowMs = performance.now()) {
    const elObj = ELEMENTS.find((el) => el.number === protons);
    const mass = protons + neutrons;
    const stab = getStabilityInfo(protons, neutrons);

    let launchedSeaIndices = new Set();
    let inFlightElectrons = [];
    let landedSlots = [];
    let activeCaptured = electronsReleased ? capturedElectrons : 0;

    if (isAnimating && animState) {
      const elapsed = Math.max(0, nowMs - animState.startTime);
      let landed = 0;
      animState.targets.forEach((item, idx) => {
        const startT = idx * animState.staggerMs;
        const endT = startT + animState.flightMs;
        if (elapsed >= startT) {
          launchedSeaIndices.add(item.seaIdx);
          if (elapsed >= endT) {
            landed += 1;
            landedSlots.push(item);
          } else {
            const rawU = (elapsed - startT) / animState.flightMs;
            const eased = 1 - Math.pow(1 - rawU, 3);
            const x = item.sx + (item.tx - item.sx) * eased;
            const y = item.sy + (item.ty - item.sy) * eased;
            inFlightElectrons.push({ x, y, tx: item.tx, ty: item.ty });
          }
        }
      });
      activeCaptured = landed;
      capturedElectrons = landed;
    }

    const netCharge = electronsReleased || isAnimating ? protons - activeCaptured : protons;
    const chargeStr = netCharge > 0 ? `+${netCharge}` : `${netCharge}`;

    if (pCountEl) pCountEl.textContent = `${protons}`;
    if (nCountEl) nCountEl.textContent = `${neutrons}`;
    if (eCountEl) eCountEl.textContent = electronsReleased || isAnimating ? `${activeCaptured}` : 'Sea';

    if (elementNameEl) {
      elementNameEl.textContent = elObj ? `${elObj.name} (${elObj.symbol}) · Z = ${elObj.number}` : 'No Element (0 protons)';
    }
    if (massEl) {
      massEl.textContent = `${mass} amu`;
    }
    if (chargeEl) {
      if (!electronsReleased && !isAnimating) {
        chargeEl.textContent = protons === 0 ? '0' : `+${protons} (Nucleus only)`;
      } else if (netCharge === 0) {
        chargeEl.textContent = '0 (Neutral Atom)';
      } else if (netCharge > 0) {
        chargeEl.innerHTML = `${chargeStr} (Net Positive — attracting e<sup>−</sup>)`;
      } else {
        chargeEl.textContent = `${chargeStr} (Negative Ion / Anion)`;
      }
    }
    if (stabilityEl) {
      stabilityEl.textContent = stab.label;
      stabilityEl.classList.toggle('is-stable', stab.isStable);
      stabilityEl.classList.toggle('is-unstable', !stab.isStable);
    }
    if (stabilityNoteEl) {
      stabilityNoteEl.textContent = stab.note;
    }

    if (releaseBtn) {
      releaseBtn.disabled = protons === 0 || isAnimating;
      releaseBtn.hidden = electronsReleased || isAnimating;
    }
    if (returnSeaBtn) {
      returnSeaBtn.hidden = !electronsReleased && !isAnimating;
    }
    if (pMinusBtn) pMinusBtn.disabled = isAnimating || protons <= 0;
    if (pPlusBtn) pPlusBtn.disabled = isAnimating || protons >= 20;
    if (nMinusBtn) nMinusBtn.disabled = isAnimating || neutrons <= 0;
    if (nPlusBtn) nPlusBtn.disabled = isAnimating || neutrons >= 28;
    presetBtns.forEach((btn) => {
      btn.disabled = isAnimating;
    });
    if (eMinusBtn) eMinusBtn.disabled = isAnimating || !electronsReleased || capturedElectrons <= 0;
    if (ePlusBtn) ePlusBtn.disabled = isAnimating || !electronsReleased || capturedElectrons >= 20;

    if (statusBanner) {
      if (protons === 0) {
        statusBanner.textContent = 'Add protons and neutrons to build a nucleus inside the sea of electrons.';
      } else if (isAnimating) {
        statusBanner.innerHTML = `Attracting electrons (${activeCaptured}/${protons})… Net charge is ${chargeStr} (&gt; 0), so positive nucleus keeps pulling e<sup>−</sup> from the sea.`;
      } else if (!electronsReleased) {
        statusBanner.textContent = `A sea of free electrons surrounds your +${protons} nucleus. Click "Release Electrons" to watch them get pulled in until net charge = 0.`;
      } else if (netCharge === 0) {
        statusBanner.innerHTML = `✓ Net Charge = 0! The atom is no longer net positive, so electrostatic attraction stops (${capturedElectrons} e<sup>−</sup> in shells; extra electrons remain in the sea).`;
      } else {
        statusBanner.innerHTML = `Ion Mode: ${protons} p<sup>+</sup> and ${capturedElectrons} e<sup>−</sup> gives a net charge of ${chargeStr}.`;
      }
    }

    if (svgEl) {
      let shellsSvg = '';
      let electronsSvg = '';
      let vectorsSvg = '';

      if (!electronsReleased && !isAnimating) {
        shellsSvg = `
          <circle cx="${CX}" cy="${CY}" r="136" fill="none" stroke="#93C5FD" stroke-width="1.8" stroke-dasharray="6 5" />
          <text x="${CX}" y="16" text-anchor="middle" fill="#0369A1" font-size="11.5" font-weight="700">Surrounding Sea of Free Electrons (e<tspan baseline-shift="super" font-size="72%">−</tspan>)</text>
        `;
        electronsSvg = SEA_PARTICLES.map(
          (pt, idx) => `
          <g class="sea-electron" style="--sea-delay: ${(idx % 6) * 0.25}s;">
            <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6" fill="#0284C7" opacity="0.82" stroke="#FFFFFF" stroke-width="1.3" />
            <text x="${pt.x.toFixed(1)}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8" font-weight="700">−</text>
          </g>`
        ).join('');
      } else if (isAnimating && animState) {
        // Guide shell rings for the target neutral atom
        const targetShellCounts = getFirst20Shells(protons);
        SHELL_RADII.forEach((r, sIdx) => {
          if (targetShellCounts[sIdx] > 0) {
            shellsSvg += `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="#94A3B8" stroke-width="1.6" stroke-dasharray="4 4" />`;
          }
        });
        shellsSvg += `<text x="${CX}" y="16" text-anchor="middle" fill="#0369A1" font-size="11.5" font-weight="700">Attracting e<tspan baseline-shift="super" font-size="72%">−</tspan> into Shells · Net Charge: ${chargeStr}</text>`;

        // Unlaunched sea electrons remain in the outer sea
        SEA_PARTICLES.forEach((pt, idx) => {
          if (launchedSeaIndices.has(idx)) return;
          electronsSvg += `
            <g>
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5.6" fill="#0284C7" opacity="0.65" stroke="#FFFFFF" stroke-width="1.2" />
              <text x="${pt.x.toFixed(1)}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="7.5" font-weight="700">−</text>
            </g>`;
        });

        // Landed electrons locked in shells
        landedSlots.forEach((slot) => {
          electronsSvg += `
            <g>
              <circle cx="${slot.tx.toFixed(1)}" cy="${slot.ty.toFixed(1)}" r="6.6" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.5" />
              <text x="${slot.tx.toFixed(1)}" y="${(slot.ty + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8.8" font-weight="700">−</text>
            </g>`;
        });

        // In-flight attracted electrons with electrostatic pull line toward nucleus
        inFlightElectrons.forEach((fly) => {
          const dx = CX - fly.x;
          const dy = CY - fly.y;
          const dist = Math.hypot(dx, dy) || 1;
          const stopDist = Math.max(0, dist - 34);
          const ax = fly.x + (dx / dist) * stopDist;
          const ay = fly.y + (dy / dist) * stopDist;
          vectorsSvg += `<line x1="${fly.x.toFixed(1)}" y1="${fly.y.toFixed(1)}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="#38BDF8" stroke-width="1.8" stroke-dasharray="3 3" opacity="0.9" />`;
          electronsSvg += `
            <g>
              <circle cx="${fly.x.toFixed(1)}" cy="${fly.y.toFixed(1)}" r="9.5" fill="#38BDF8" opacity="0.28" />
              <circle cx="${fly.x.toFixed(1)}" cy="${fly.y.toFixed(1)}" r="6.8" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.6" />
              <text x="${fly.x.toFixed(1)}" y="${(fly.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="9" font-weight="700">−</text>
            </g>`;
        });
      } else {
        // Post-release settled shells (+ excess sea electrons softly outside when neutral/anion)
        const shellCounts = getFirst20Shells(capturedElectrons);
        SHELL_RADII.forEach((r, sIdx) => {
          const count = shellCounts[sIdx];
          if (count > 0 || (sIdx === 0 && capturedElectrons === 0)) {
            shellsSvg += `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="#64748B" stroke-width="1.8" />`;
          }
          for (let k = 0; k < count; k += 1) {
            const angle = (Math.PI * 2 * k) / count - Math.PI / 2;
            const ex = CX + r * Math.cos(angle);
            const ey = CY + r * Math.sin(angle);
            electronsSvg += `
              <g>
                <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="6.6" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.5" />
                <text x="${ex.toFixed(1)}" y="${(ey + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8.8" font-weight="700">−</text>
              </g>`;
          }
        });

        // Show unattracted excess sea electrons faintly outside once neutral
        const settledUsed = new Set(buildAttractionTargets(capturedElectrons).map((t) => t.seaIdx));
        SEA_PARTICLES.forEach((pt, idx) => {
          if (settledUsed.has(idx)) return;
          electronsSvg += `
            <g class="sea-electron" style="--sea-delay: ${(idx % 6) * 0.25}s;" opacity="0.32">
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5.2" fill="#0284C7" stroke="#FFFFFF" stroke-width="1" />
              <text x="${pt.x.toFixed(1)}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="7" font-weight="700">−</text>
            </g>`;
        });

        const captionText =
          netCharge === 0
            ? `Neutral (${capturedElectrons} e<tspan baseline-shift="super" font-size="72%">−</tspan> bound) · Remaining sea e<tspan baseline-shift="super" font-size="72%">−</tspan> unattracted`
            : `Captured Electrons in Shells (${capturedElectrons} e<tspan baseline-shift="super" font-size="72%">−</tspan> · Net ${chargeStr})`;
        shellsSvg += `<text x="${CX}" y="16" text-anchor="middle" fill="${netCharge === 0 ? '#047857' : '#0369A1'}" font-size="11.2" font-weight="700">${captionText}</text>`;
      }

      svgEl.innerHTML = `
        ${shellsSvg}
        ${vectorsSvg}
        <circle cx="${CX}" cy="${CY}" r="32" fill="${stab.isStable || protons === 0 ? '#FEF2F2' : '#FFFBEB'}" stroke="${stab.isStable ? '#10B981' : '#F59E0B'}" stroke-width="2" />
        ${renderNucleons(CX, CY)}
        ${electronsSvg}
      `;
    }
  }

  function startAttractionAnimation() {
    if (protons <= 0) return;
    cancelAnimation();

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      electronsReleased = true;
      capturedElectrons = protons;
      hasReleasedOnce = true;
      render();
      persist();
      return;
    }

    const targets = buildAttractionTargets(protons);
    const staggerMs = protons <= 4 ? 260 : protons <= 10 ? 180 : 120;
    const flightMs = 420;
    const totalDuration = Math.max(0, (targets.length - 1) * staggerMs + flightMs);

    isAnimating = true;
    electronsReleased = true;
    capturedElectrons = 0;
    hasReleasedOnce = true;

    const startTime = performance.now();
    animState = { startTime, staggerMs, flightMs, targets };

    function tick(now) {
      if (!isAnimating || !animState) return;
      render(now);
      if (now - startTime < totalDuration) {
        animFrameId = window.requestAnimationFrame(tick);
      } else {
        isAnimating = false;
        animFrameId = null;
        animState = null;
        capturedElectrons = protons;
        render(now);
        persist();
      }
    }

    render(startTime);
    animFrameId = window.requestAnimationFrame(tick);
  }

  container.querySelectorAll('[data-sea-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isAnimating) return;
      const [kind, deltaStr] = (btn.dataset.seaDelta || '').split(':');
      const delta = Number.parseInt(deltaStr, 10);
      if (kind === 'p') {
        const next = Math.max(0, Math.min(20, protons + delta));
        if (next !== protons) {
          protons = next;
          electronsReleased = false;
          capturedElectrons = 0;
        }
      } else if (kind === 'n') {
        const next = Math.max(0, Math.min(28, neutrons + delta));
        if (next !== neutrons) {
          neutrons = next;
        }
      } else if (kind === 'e' && electronsReleased) {
        const next = Math.max(0, Math.min(20, capturedElectrons + delta));
        if (next !== capturedElectrons) {
          capturedElectrons = next;
        }
      }
      render();
      persist();
    });
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      cancelAnimation();
      const [pStr, nStr] = (btn.dataset.seaPreset || '1:0').split(':');
      protons = Number.parseInt(pStr, 10);
      neutrons = Number.parseInt(nStr, 10);
      electronsReleased = false;
      capturedElectrons = 0;
      render();
      persist();
    });
  });

  releaseBtn?.addEventListener('click', () => {
    startAttractionAnimation();
  });

  returnSeaBtn?.addEventListener('click', () => {
    cancelAnimation();
    electronsReleased = false;
    capturedElectrons = 0;
    render();
    persist();
  });

  resetBtn?.addEventListener('click', () => {
    cancelAnimation();
    protons = 1;
    neutrons = 0;
    electronsReleased = false;
    capturedElectrons = 0;
    render();
    persist();
  });

  render();
}

/* ==========================================================================
   Lesson 2 Interactive Engines:
   1. Label the Atom Hotspots (1-5)
   2. Subatomic Particles Table (Select/Check)
   3. Electron Shell Builder (C, Ne, Ca with 2, 8, 8, 2 rule)
   4. Problem Set Validator (Numeric / Text with worked feedback)
   5. Rubric Keyword Explainer (Reusable for written justifications)
   ========================================================================== */

export function initAtomLabeler(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const pins = Array.from(container.querySelectorAll('[data-atom-pin]'));
  const rows = Array.from(container.querySelectorAll('[data-hotspot-row]'));
  const selects = Array.from(container.querySelectorAll('[data-hotspot-select]'));
  const checkBtn = container.querySelector('[data-atom-check]');
  const resetBtn = container.querySelector('[data-atom-reset]');
  const detailEl = container.querySelector('[data-atom-detail]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Label the Atom';

  const PIN_HINTS = {
    '1': 'Pin 1 points to the tiny negatively charged particle orbiting outside the nucleus.',
    '2': 'Pin 2 points to an uncharged (neutral) nucleon packed inside the central core.',
    '3': 'Pin 3 brackets the dense central core made of both protons and neutrons.',
    '4': 'Pin 4 points to a positively charged nucleon inside the central core.',
    '5': 'Pin 5 points to the concentric circular energy ring where electrons move.',
  };

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const values = { ...(saved.values || {}) };
  let activePin = '1';

  function setActivePin(pinId) {
    activePin = pinId;
    pins.forEach((p) => p.classList.toggle('is-active', p.dataset.atomPin === pinId));
    rows.forEach((r) => r.classList.toggle('is-active', r.dataset.hotspotRow === pinId));
    if (detailEl) {
      detailEl.textContent = PIN_HINTS[pinId] || '';
    }
  }

  function persist(completed) {
    const summary = selects
      .map((s) => `#${s.dataset.hotspotSelect}=${s.value || '?'}`)
      .join(', ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'atom-label',
        title: titleText,
        values,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  function evaluate(save) {
    let correct = 0;
    let answered = 0;

    selects.forEach((sel) => {
      const pinId = sel.dataset.hotspotSelect;
      const expected = sel.dataset.answer;
      const chosen = sel.value;
      values[pinId] = chosen;

      const row = rows.find((r) => r.dataset.hotspotRow === pinId);
      const pin = pins.find((p) => p.dataset.atomPin === pinId);
      row?.classList.remove('is-correct', 'is-incorrect');
      pin?.classList.remove('is-correct', 'is-incorrect');

      if (chosen) {
        answered += 1;
        const ok = chosen === expected;
        row?.classList.add(ok ? 'is-correct' : 'is-incorrect');
        pin?.classList.add(ok ? 'is-correct' : 'is-incorrect');
        if (ok) correct += 1;
      }
    });

    const allCorrect = answered === selects.length && correct === selects.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (answered < selects.length) {
        feedbackEl.textContent = `Label all 5 parts (${answered}/5 selected) before checking.`;
      } else if (allCorrect) {
        feedbackEl.textContent = '✓ All 5 parts of the atom labeled accurately!';
      } else {
        feedbackEl.textContent = `✕ ${correct} of ${selects.length} correct. Click any red pin to read its hint and try again.`;
      }
    }

    if (save) persist(allCorrect);
  }

  pins.forEach((pin) => {
    pin.addEventListener('click', () => {
      const id = pin.dataset.atomPin;
      setActivePin(id);
      const sel = selects.find((s) => s.dataset.hotspotSelect === id);
      sel?.focus();
    });
  });

  selects.forEach((sel) => {
    const pinId = sel.dataset.hotspotSelect;
    if (typeof values[pinId] === 'string') {
      sel.value = values[pinId];
    }
    sel.addEventListener('focus', () => setActivePin(pinId));
    sel.addEventListener('change', () => {
      values[pinId] = sel.value;
      const row = rows.find((r) => r.dataset.hotspotRow === pinId);
      const pin = pins.find((p) => p.dataset.atomPin === pinId);
      row?.classList.remove('is-correct', 'is-incorrect');
      pin?.classList.remove('is-correct', 'is-incorrect');
      persist(false);
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));
  resetBtn?.addEventListener('click', () => {
    selects.forEach((s) => {
      s.value = '';
      values[s.dataset.hotspotSelect] = '';
    });
    rows.forEach((r) => r.classList.remove('is-correct', 'is-incorrect'));
    pins.forEach((p) => p.classList.remove('is-correct', 'is-incorrect'));
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    setActivePin('1');
    persist(false);
  });

  setActivePin(activePin);
  if (saved.completed) evaluate(false);
}

export function initSubatomicTable(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const selects = Array.from(container.querySelectorAll('[data-sub-cell]'));
  const checkBtn = container.querySelector('[data-sub-check]');
  const resetBtn = container.querySelector('[data-sub-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Subatomic Particles Table';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const values = { ...(saved.values || {}) };

  function persist(completed) {
    const summary = selects.map((s) => `${s.dataset.subCell}=${s.value || '?'}`).join(', ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'subatomic-table',
        title: titleText,
        values,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  function evaluate(save) {
    let correct = 0;
    let answered = 0;

    selects.forEach((sel) => {
      const key = sel.dataset.subCell;
      const expected = sel.dataset.answer;
      const chosen = sel.value;
      values[key] = chosen;
      sel.classList.remove('is-correct', 'is-incorrect');

      if (chosen) {
        answered += 1;
        const ok = chosen === expected;
        sel.classList.add(ok ? 'is-correct' : 'is-incorrect');
        if (ok) correct += 1;
      }
    });

    const allCorrect = answered === selects.length && correct === selects.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (answered < selects.length) {
        feedbackEl.textContent = `Complete all ${selects.length} cells (${answered}/${selects.length} filled) then check.`;
      } else if (allCorrect) {
        feedbackEl.textContent =
          '✓ Perfect! Protons (+1, 1 amu) and Neutrons (0, 1 amu) sit in the nucleus; Electrons (-1, ~1/1836 amu) orbit in shells.';
      } else {
        feedbackEl.textContent = `✕ ${correct} of ${selects.length} cells correct. Remember: protons and neutrons have ~1 amu mass in the nucleus, while electrons are tiny (~1/1836 amu) in shells.`;
      }
    }

    if (save) persist(allCorrect);
  }

  selects.forEach((sel) => {
    const key = sel.dataset.subCell;
    if (typeof values[key] === 'string') sel.value = values[key];
    sel.addEventListener('change', () => {
      values[key] = sel.value;
      sel.classList.remove('is-correct', 'is-incorrect');
      persist(false);
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));
  resetBtn?.addEventListener('click', () => {
    selects.forEach((sel) => {
      sel.value = '';
      sel.classList.remove('is-correct', 'is-incorrect');
      values[sel.dataset.subCell] = '';
    });
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    persist(false);
  });

  if (saved.completed) evaluate(false);
}

export function initShellBuilder(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const tabBtns = Array.from(container.querySelectorAll('[data-shell-target]'));
  const svgEl = container.querySelector('#shell-builder-svg');
  const readoutEl = container.querySelector('#shell-live-readout');
  const checkBtn = container.querySelector('[data-shell-check]');
  const clearBtn = container.querySelector('[data-shell-clear]');
  const autofillBtn = container.querySelector('[data-shell-autofill]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const isProjection = Boolean(container.closest('[data-projection-deck="true"]'));
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Electron Shell Builder';

  const TARGETS = {
    C: { symbol: 'C', name: 'Carbon', protons: 6, neutrons: 6, expected: [2, 4, 0, 0] },
    Ne: { symbol: 'Ne', name: 'Neon', protons: 10, neutrons: 10, expected: [2, 8, 0, 0] },
    Ca: { symbol: 'Ca', name: 'Calcium', protons: 20, neutrons: 20, expected: [2, 8, 8, 2] },
  };
  const MAX_CAPS = [2, 8, 8, 2];
  const SHELL_RADII = [46, 74, 102, 130];

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let activeKey = saved.activeKey && TARGETS[saved.activeKey] ? saved.activeKey : 'C';
  const configs = {
    C: Array.isArray(saved.configs?.C) ? [...saved.configs.C] : [0, 0, 0, 0],
    Ne: Array.isArray(saved.configs?.Ne) ? [...saved.configs.Ne] : [0, 0, 0, 0],
    Ca: Array.isArray(saved.configs?.Ca) ? [...saved.configs.Ca] : [0, 0, 0, 0],
  };
  const solvedSet = new Set(Array.isArray(saved.solved) ? saved.solved : []);

  function formatArrangement(arr) {
    let lastNonZero = -1;
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      if (arr[i] > 0) {
        lastNonZero = i;
        break;
      }
    }
    if (lastNonZero === -1) return '0';
    return arr.slice(0, lastNonZero + 1).join(', ');
  }

  function persist() {
    const allSolved = Object.keys(TARGETS).every((k) => solvedSet.has(k));
    const summary = Object.keys(TARGETS)
      .map((k) => `${k}: [${formatArrangement(configs[k])}]${solvedSet.has(k) ? ' ✓' : ''}`)
      .join(' | ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'shell-builder',
        title: titleText,
        activeKey,
        configs,
        solved: isProjection ? [] : Array.from(solvedSet),
        answerSummary: summary,
        completed: isProjection ? false : allSolved,
      },
      totalActivities
    );
  }

  function addElectron(shellIdx, delta) {
    const arr = configs[activeKey];
    const next = arr[shellIdx] + delta;
    if (next < 0 || next > MAX_CAPS[shellIdx]) return;
    arr[shellIdx] = next;
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    render();
    persist();
  }

  function render() {
    const target = TARGETS[activeKey];
    const arr = configs[activeKey];
    const totalPlaced = arr.reduce((a, b) => a + b, 0);

    tabBtns.forEach((btn) => {
      const key = btn.dataset.shellTarget;
      btn.classList.toggle('is-active', key === activeKey);
      btn.classList.toggle('is-done', !isProjection && solvedSet.has(key));
      btn.setAttribute('aria-pressed', key === activeKey ? 'true' : 'false');
    });

    for (let i = 0; i < 4; i += 1) {
      const countEl = container.querySelector(`[data-shell-count="${i}"]`);
      if (countEl) countEl.textContent = `${arr[i]}`;
      const minusBtn = container.querySelector(`[data-shell-delta="${i}:-1"]`);
      const plusBtn = container.querySelector(`[data-shell-delta="${i}:1"]`);
      if (minusBtn) minusBtn.disabled = arr[i] <= 0;
      if (plusBtn) plusBtn.disabled = arr[i] >= MAX_CAPS[i];
    }

    if (readoutEl) {
      readoutEl.innerHTML = `
        <strong>${target.name} (${target.symbol})</strong> · Target:
        <span class="tabular-nums">${target.protons} e<sup>−</sup></span> · Placed:
        <span class="tabular-nums">${totalPlaced}</span> · Arrangement:
        <span class="tabular-nums">[${formatArrangement(arr)}]</span>
      `;
    }

    if (svgEl) {
      const cx = 150;
      const cy = 150;
      let ringsSvg = '';
      let electronsSvg = '';

      SHELL_RADII.forEach((r, sIdx) => {
        ringsSvg += `
          <circle
            class="shell-ring-hit"
            data-ring-click="${sIdx}"
            cx="${cx}"
            cy="${cy}"
            r="${r}"
            fill="none"
            stroke="#94A3B8"
            stroke-width="1.8"
            stroke-dasharray="${arr[sIdx] > 0 ? 'none' : '4 4'}"
          />
        `;
        const count = arr[sIdx];
        for (let k = 0; k < count; k += 1) {
          const angle = (Math.PI * 2 * k) / count - Math.PI / 2;
          const ex = cx + r * Math.cos(angle);
          const ey = cy + r * Math.sin(angle);
          electronsSvg += `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5.5" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.5" />`;
        }
      });

      svgEl.innerHTML = `
        ${ringsSvg}
        <circle cx="${cx}" cy="${cy}" r="22" fill="#FEF2F2" stroke="#C93336" stroke-width="2.2" />
        <text x="${cx}" y="${cy - 3}" text-anchor="middle" fill="#0F172A" font-family="IBM Plex Mono, monospace" font-weight="700" font-size="11">${target.protons}p<tspan baseline-shift="super" font-size="72%">+</tspan></text>
        <text x="${cx}" y="${cy + 10}" text-anchor="middle" fill="#475569" font-family="IBM Plex Mono, monospace" font-weight="600" font-size="10">${target.neutrons}n<tspan baseline-shift="super" font-size="72%">0</tspan></text>
        ${electronsSvg}
      `;

      svgEl.querySelectorAll('[data-ring-click]').forEach((ring) => {
        ring.addEventListener('click', () => {
          const idx = Number.parseInt(ring.dataset.ringClick || '0', 10);
          addElectron(idx, 1);
        });
      });
    }
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeKey = btn.dataset.shellTarget || 'C';
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      render();
      persist();
    });
  });

  container.querySelectorAll('[data-shell-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [idxStr, deltaStr] = (btn.dataset.shellDelta || '0:0').split(':');
      addElectron(Number.parseInt(idxStr, 10), Number.parseInt(deltaStr, 10));
    });
  });

  checkBtn?.addEventListener('click', () => {
    const target = TARGETS[activeKey];
    const arr = configs[activeKey];
    const isMatch = target.expected.every((val, i) => val === arr[i]);
    const total = arr.reduce((a, b) => a + b, 0);

    if (isMatch) {
      solvedSet.add(activeKey);
    }

    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', isMatch);
      feedbackEl.classList.toggle('is-error', !isMatch);
      if (isMatch) {
        const extra =
          activeKey === 'Ca'
            ? ' Notice Shell 4 starts filling after Shell 3 reaches 8 (2, 8, 8, 2)!'
            : '';
        feedbackEl.textContent = `✓ Correct! ${target.name} (${target.symbol}) has arrangement [${formatArrangement(target.expected)}].${extra} (${solvedSet.size}/3 elements completed)`;
      } else if (total !== target.protons) {
        feedbackEl.textContent = `✕ Neutral ${target.name} needs ${target.protons} electrons total (currently ${total}). Fill inner shells completely first (2, 8, 8, 2).`;
      } else {
        feedbackEl.textContent =
          '✕ Fill from the inside out using the 2, 8, 8, 2 pattern (2 in Shell 1, 8 in Shell 2, 8 in Shell 3, 2 in Shell 4).';
      }
    }

    render();
    persist();
  });

  clearBtn?.addEventListener('click', () => {
    configs[activeKey] = [0, 0, 0, 0];
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    render();
    persist();
  });

  autofillBtn?.addEventListener('click', () => {
    const target = TARGETS[activeKey];
    configs[activeKey] = [...target.expected];
    if (!isProjection) solvedSet.add(activeKey);
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible', 'is-success');
      feedbackEl.classList.remove('is-error');
      feedbackEl.textContent = isProjection
        ? `${target.name} (${target.symbol}): [${formatArrangement(target.expected)}].`
        : `✓ ${target.name} (${target.symbol}) filled: [${formatArrangement(target.expected)}].`;
    }
    render();
    persist();
  });

  render();
}

export function initProblemSet(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const inputs = Array.from(container.querySelectorAll('[data-prob-id]'));
  const checkBtn = container.querySelector('[data-prob-check]');
  const resetBtn = container.querySelector('[data-prob-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const workedNotes = Array.from(container.querySelectorAll('[data-worked-note]'));
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Problem Set';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const values = { ...(saved.values || {}) };

  function normalize(str, mode) {
    const raw = String(str || '').trim().toLowerCase();
    if (mode === 'shells') {
      return raw.replace(/[\s.,;-]+/g, ',').replace(/^,|,$/g, '');
    }
    if (mode === 'charge') {
      return raw.replace(/\s+/g, '');
    }
    return raw.replace(/\s+/g, ' ');
  }

  function evaluate(save) {
    let correct = 0;
    let filled = 0;

    inputs.forEach((input) => {
      const id = input.dataset.probId;
      const mode = input.dataset.norm || 'text';
      const accepted = (input.dataset.answer || '')
        .split('|')
        .map((a) => normalize(a, mode));
      const val = input.value;
      values[id] = val;

      input.classList.remove('is-correct', 'is-incorrect');
      if (val.trim()) {
        filled += 1;
        const ok = accepted.includes(normalize(val, mode));
        input.classList.add(ok ? 'is-correct' : 'is-incorrect');
        if (ok) correct += 1;
      }
    });

    const allCorrect = filled === inputs.length && correct === inputs.length;
    workedNotes.forEach((note) => {
      if (filled > 0) note.removeAttribute('hidden');
    });

    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (filled < inputs.length) {
        feedbackEl.textContent = `Fill in all ${inputs.length} fields (${filled}/${inputs.length} entered) then check.`;
      } else if (allCorrect) {
        feedbackEl.textContent = `✓ All ${inputs.length} calculations correct! Review the worked notes below.`;
      } else {
        feedbackEl.textContent = `✕ ${correct} of ${inputs.length} correct. Check any red boxes using the worked hints.`;
      }
    }

    if (save) {
      const summary = inputs.map((i) => `${i.dataset.probId}=${i.value.trim() || '?'}`).join(', ');
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'problem-set',
          title: titleText,
          values,
          answerSummary: summary,
          completed: allCorrect,
        },
        totalActivities
      );
    }
  }

  inputs.forEach((input) => {
    const id = input.dataset.probId;
    if (typeof values[id] === 'string') input.value = values[id];
    input.addEventListener('input', () => {
      input.classList.remove('is-correct', 'is-incorrect');
      values[id] = input.value;
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));
  resetBtn?.addEventListener('click', () => {
    inputs.forEach((input) => {
      input.value = '';
      input.classList.remove('is-correct', 'is-incorrect');
      values[input.dataset.probId] = '';
    });
    workedNotes.forEach((note) => note.setAttribute('hidden', ''));
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'problem-set',
        title: titleText,
        values,
        answerSummary: 'Reset',
        completed: false,
      },
      totalActivities
    );
  });

  if (saved.completed) evaluate(false);
}

export function initRubricExplain(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const cards = Array.from(container.querySelectorAll('[data-rubric-card]'));
  const checkBtn = container.querySelector('[data-rubric-check]');
  const modelBtn = container.querySelector('[data-rubric-model-btn]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Written Explanations';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const texts = { ...(saved.texts || {}) };
  let showingModels = false;

  function evaluateCard(card) {
    const textarea = card.querySelector('textarea');
    const text = (textarea?.value || '').toLowerCase();
    const checks = Array.from(card.querySelectorAll('[data-kw-pattern]'));
    let metCount = 0;

    checks.forEach((item) => {
      const pattern = new RegExp(item.dataset.kwPattern || '', 'i');
      const met = pattern.test(text);
      item.classList.toggle('is-met', met);
      if (met) metCount += 1;
    });

    return text.trim().length >= 25 && metCount === checks.length;
  }

  function persist(showFeedback) {
    let cardsMet = 0;
    cards.forEach((card) => {
      const id = card.dataset.rubricCard;
      const textarea = card.querySelector('textarea');
      texts[id] = textarea?.value || '';
      if (evaluateCard(card)) cardsMet += 1;
    });

    const allDone = cards.length > 0 && cardsMet === cards.length;
    if (showFeedback && feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allDone);
      feedbackEl.classList.toggle('is-error', !allDone);
      feedbackEl.textContent = allDone
        ? '✓ Both scientific explanations include all key force mechanisms!'
        : `${cardsMet} of ${cards.length} explanations complete. Include all listed rubric concepts in full sentences.`;
    }

    const summary = cards
      .map((c) => `${c.dataset.rubricCard}: ${(texts[c.dataset.rubricCard] || '').trim() || 'empty'}`)
      .join(' | ');

    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'rubric-explain',
        title: titleText,
        texts,
        answerSummary: summary,
        completed: allDone,
      },
      totalActivities
    );
  }

  cards.forEach((card) => {
    const id = card.dataset.rubricCard;
    const textarea = card.querySelector('textarea');
    if (textarea && typeof texts[id] === 'string') {
      textarea.value = texts[id];
    }
    evaluateCard(card);
    let timer = null;
    textarea?.addEventListener('input', () => {
      evaluateCard(card);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => persist(false), 220);
    });
  });

  checkBtn?.addEventListener('click', () => persist(true));
  modelBtn?.addEventListener('click', () => {
    showingModels = !showingModels;
    modelBtn.textContent = showingModels ? 'Hide Model Answers' : 'Show Model Answers';
    cards.forEach((card) => {
      const box = card.querySelector('[data-rubric-model]');
      if (!box) return;
      if (showingModels) box.removeAttribute('hidden');
      else box.setAttribute('hidden', '');
    });
  });

  if (saved.completed) persist(false);
}

/* ==========================================================================
   Stage 3 Initializers (Lesson 3 & Lesson 4)
   ========================================================================== */

const slideAdvanceHandlers = new WeakMap();
const slideRetreatHandlers = new WeakMap();

export function initMultiQuiz(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const cards = Array.from(container.querySelectorAll('[data-q-id]'));
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Concept Check Quiz';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const answers = { ...(saved.answers || {}) };

  function render(save = false) {
    let correctCount = 0;
    let answeredCount = 0;

    cards.forEach((card) => {
      const qId = card.dataset.qId;
      const correctVal = card.dataset.answer;
      const chosen = answers[qId];
      const opts = Array.from(card.querySelectorAll('[data-option]'));
      const noteEl = card.querySelector('[data-q-note]');

      if (chosen) answeredCount += 1;
      const isRight = chosen === correctVal;
      if (isRight) correctCount += 1;

      let chosenExp = '';
      opts.forEach((btn) => {
        const val = btn.dataset.option;
        const active = val === chosen;
        btn.classList.toggle('is-correct', active && isRight);
        btn.classList.toggle('is-incorrect', active && !isRight);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        if (active) chosenExp = btn.dataset.explanation || '';
      });

      if (noteEl) {
        if (!chosen) {
          noteEl.textContent = '';
          noteEl.hidden = true;
        } else {
          noteEl.hidden = false;
          noteEl.textContent = `${isRight ? '✓' : '✕'} ${chosenExp}`;
          noteEl.style.color = isRight ? 'var(--success)' : 'var(--error)';
        }
      }
    });

    const allDone = cards.length > 0 && correctCount === cards.length;
    if (feedbackEl && answeredCount > 0) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allDone);
      feedbackEl.classList.toggle('is-error', !allDone);
      feedbackEl.textContent = allDone
        ? `✓ All ${cards.length} concept checks mastered!`
        : `${correctCount} of ${cards.length} correct so far.`;
    }

    if (save && lessonId && activityId) {
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'multi-quiz',
          title: titleText,
          answers,
          answerSummary: `${correctCount}/${cards.length} correct`,
          completed: allDone,
        },
        totalActivities
      );
    }
  }

  cards.forEach((card) => {
    const qId = card.dataset.qId;
    card.querySelectorAll('[data-option]').forEach((btn) => {
      btn.addEventListener('click', () => {
        answers[qId] = btn.dataset.option || '';
        render(true);
      });
    });
  });

  render(false);
}

export function initTrendVisualizer(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const gridEl = container.querySelector('#trend-pt-grid');
  const modeBtns = Array.from(container.querySelectorAll('[data-trend-mode]'));
  const bannerEl = container.querySelector('[data-trend-banner]');
  const inspectorEl = container.querySelector('[data-trend-inspector]');
  const exploredBadge = container.querySelector('[data-trend-explored]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Periodic Trend Visualizer';

  const MAIN_GROUP_MAP = { 1: 1, 2: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 7, 18: 8 };
  const TREND_ELEMENTS = ELEMENTS.filter(
    (e) =>
      (e.number >= 1 && e.number <= 20) ||
      e.number === 35 ||
      e.number === 36 ||
      e.number === 37 ||
      e.number === 53 ||
      e.number === 54
  );

  const MODES = {
    mass: 'Atomic Mass increases steadily left-to-right across a Period and down every Group as atoms gain more protons and neutrons.',
    radius: 'Atomic Radius SHRINKS left-to-right across a Period (more protons pull the same shells tighter) and GROWS down a Group (new electron shells added).',
    electronegativity: 'Electronegativity (pull on bonding electrons) increases UP and RIGHT toward Fluorine (3.98). Noble Gases (Group 18) are excluded—their outer shells are already full.',
    reactivity: 'Reactivity splits by side: Group 1 Alkali Metals get MORE reactive going DOWN (outer electron is farther out & easier to lose); Group 17 Halogens get MORE reactive going UP (smaller atoms pull electrons harder).',
  };

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let mode = MODES[saved.mode] ? saved.mode : 'radius';
  let selectedZ = Number.isInteger(saved.selectedZ) ? saved.selectedZ : 11;
  const visited = new Set(Array.isArray(saved.visited) ? saved.visited : ['radius']);

  function getHeatmapBg(en) {
    if (en == null) return '';
    const t = Math.min(1, Math.max(0, (en - 0.75) / (4.0 - 0.75)));
    const alpha = (0.1 + t * 0.52).toFixed(2);
    return `rgba(242, 92, 94, ${alpha})`;
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.innerHTML = '';

    [1, 2, 13, 14, 15, 16, 17, 18].forEach((g) => {
      const head = document.createElement('div');
      head.className = 'trend-col-head';
      head.textContent = `G${g}`;
      gridEl.appendChild(head);
    });

    const lookup = new Map();
    TREND_ELEMENTS.forEach((el) => {
      const col = MAIN_GROUP_MAP[el.group];
      if (col) lookup.set(`${el.period}-${col}`, el);
    });

    for (let p = 1; p <= 5; p += 1) {
      for (let c = 1; c <= 8; c += 1) {
        const el = lookup.get(`${p}-${c}`);
        if (!el) {
          const spacer = document.createElement('div');
          spacer.style.gridRow = `${p + 1}`;
          spacer.style.gridColumn = `${c}`;
          gridEl.appendChild(spacer);
          continue;
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `trend-pt-tile ${el.number === selectedZ ? 'is-selected' : ''}`;
        btn.style.gridRow = `${p + 1}`;
        btn.style.gridColumn = `${c}`;

        let midContent = '';
        let valText = '';

        if (mode === 'mass') {
          valText = `${el.mass} u`;
          const m = Number.parseFloat(el.mass) || 1;
          const tint = Math.min(0.42, 0.05 + (m / 132) * 0.35).toFixed(2);
          btn.style.backgroundColor = `rgba(15, 23, 42, ${tint})`;
          if (m > 70) btn.style.color = '#FFFFFF';
        } else if (mode === 'radius') {
          const rPx = Math.max(8, Math.min(28, Math.round((el.radiusPm / 265) * 28)));
          midContent = `<div class="trend-radius-dot" style="width:${rPx}px; height:${rPx}px;"></div>`;
          valText = `${el.radiusPm} pm`;
        } else if (mode === 'electronegativity') {
          if (el.group === 18) {
            btn.classList.add('is-muted');
            valText = 'Full shell';
          } else {
            btn.style.backgroundColor = getHeatmapBg(el.electronegativity);
            valText = el.electronegativity != null ? el.electronegativity.toFixed(2) : '—';
          }
        } else if (mode === 'reactivity') {
          if (el.group === 1 && el.period >= 2) {
            const ranks = { 2: 'Reactive', 3: 'More', 4: 'Very', 5: 'Violent ↓' };
            btn.style.backgroundColor = 'rgba(242, 92, 94, 0.16)';
            btn.style.borderColor = '#C93336';
            valText = ranks[el.period] || '';
          } else if (el.group === 17) {
            const ranks = { 2: 'Most ↑', 3: 'Very', 4: 'Moderate', 5: 'Less' };
            btn.style.backgroundColor = 'rgba(2, 132, 199, 0.14)';
            btn.style.borderColor = '#0284C7';
            valText = ranks[el.period] || '';
          } else if (el.group === 18) {
            btn.classList.add('is-muted');
            valText = 'Unreactive';
          } else {
            valText = el.simpleLabel;
          }
        }

        btn.innerHTML = `
          <div class="trend-tile-top"><span>${el.number}</span><span>P${el.period}</span></div>
          ${midContent || `<span class="trend-tile-sym">${el.symbol}</span>`}
          <span class="trend-tile-val">${midContent ? `${el.symbol} · ${valText}` : valText}</span>
        `;

        btn.addEventListener('click', () => {
          selectedZ = el.number;
          renderGrid();
          renderInspector();
        });

        gridEl.appendChild(btn);
      }
    }
  }

  function renderInspector() {
    if (!inspectorEl) return;
    const el = TREND_ELEMENTS.find((item) => item.number === selectedZ) || TREND_ELEMENTS[0];
    const shellsStr = el.shells ? el.shells.join(', ') : '—';
    const enStr =
      el.group === 18
        ? 'Excluded (full outer shell)'
        : el.electronegativity != null
          ? `${el.electronegativity.toFixed(2)} (Pauling)`
          : '—';

    inspectorEl.innerHTML = `
      <div style="display:flex; align-items:baseline; justify-content:space-between; gap:8px;">
        <h3 style="font-size:1.15rem;">${escapeHtml(el.name)} (${el.symbol})</h3>
        <span class="tabular-nums" style="font-size:0.8125rem; color:var(--accent-accessible); font-weight:700;">Z = ${el.number}</span>
      </div>
      <div class="sea-readout-grid">
        <div class="sea-stat-box">
          <span class="sea-stat-label">Position</span>
          <span class="sea-stat-val">Group ${el.group} · Period ${el.period}</span>
        </div>
        <div class="sea-stat-box">
          <span class="sea-stat-label">Electron Shells</span>
          <span class="sea-stat-val">${shellsStr}</span>
        </div>
        <div class="sea-stat-box">
          <span class="sea-stat-label">Atomic Radius</span>
          <span class="sea-stat-val">${el.radiusPm} pm</span>
        </div>
        <div class="sea-stat-box">
          <span class="sea-stat-label">Electronegativity</span>
          <span class="sea-stat-val">${enStr}</span>
        </div>
      </div>
      <p style="font-size:0.85rem; color:var(--text-body); margin:0;">
        <strong>Atomic Mass:</strong> ${escapeHtml(el.mass)} amu · ${escapeHtml(el.fact)}
      </p>
    `;
  }

  function renderAll(save = false) {
    modeBtns.forEach((btn) => {
      const active = btn.dataset.trendMode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (bannerEl) bannerEl.textContent = MODES[mode];
    if (exploredBadge) exploredBadge.textContent = `Overlays viewed: ${visited.size} / 4`;
    renderGrid();
    renderInspector();

    if (save && lessonId && activityId) {
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'trend-visualizer',
          title: titleText,
          mode,
          selectedZ,
          visited: Array.from(visited),
          answerSummary: `${visited.size}/4 trend overlays viewed`,
          completed: visited.size >= 4,
        },
        totalActivities
      );
    }
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.trendMode;
      if (!MODES[nextMode]) return;
      mode = nextMode;
      visited.add(nextMode);
      renderAll(true);
    });
  });

  renderAll(false);
}

export function initTrendChallenge(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const pairCards = Array.from(container.querySelectorAll('[data-pair-id]'));
  const puzzleCards = Array.from(container.querySelectorAll('[data-puzzle-id]'));
  const checkBtn = container.querySelector('[data-trend-check]');
  const resetBtn = container.querySelector('[data-trend-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Trend Predictor Challenge';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  const pairChoices = { ...(saved.pairChoices || {}) };
  const puzzleInputs = { ...(saved.puzzleInputs || {}) };

  function syncUI() {
    pairCards.forEach((card) => {
      const id = card.dataset.pairId;
      const chosen = pairChoices[id];
      card.querySelectorAll('[data-pair-choice]').forEach((btn) => {
        const active = btn.dataset.pairChoice === chosen;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    });

    puzzleCards.forEach((card) => {
      const pId = card.dataset.puzzleId;
      const savedP = puzzleInputs[pId] || {};
      card.querySelectorAll('[data-puzzle-field]').forEach((input) => {
        const fKey = input.dataset.puzzleField;
        if (typeof savedP[fKey] === 'string') {
          input.value = savedP[fKey];
        }
      });
    });
  }

  function evaluate(save = true) {
    let correctCount = 0;
    let totalChecks = 0;

    pairCards.forEach((card) => {
      totalChecks += 1;
      const id = card.dataset.pairId;
      const ans = card.dataset.answer;
      const chosen = pairChoices[id];
      const ok = chosen === ans;
      if (ok) correctCount += 1;
      card.querySelectorAll('[data-pair-choice]').forEach((btn) => {
        const active = btn.dataset.pairChoice === chosen;
        btn.classList.toggle('is-correct', active && ok);
        btn.classList.toggle('is-incorrect', active && !ok);
      });
    });

    puzzleCards.forEach((card) => {
      const pId = card.dataset.puzzleId;
      puzzleInputs[pId] = puzzleInputs[pId] || {};
      card.querySelectorAll('[data-puzzle-field]').forEach((input) => {
        totalChecks += 1;
        const fKey = input.dataset.puzzleField;
        const val = input.value.trim().replace(/\s+/g, '');
        puzzleInputs[pId][fKey] = input.value;
        const expected = (input.dataset.answer || '').trim();
        const ok = val.toLowerCase() === expected.toLowerCase();
        input.classList.toggle('is-correct', ok);
        input.classList.toggle('is-incorrect', !ok);
        if (ok) correctCount += 1;
      });
    });

    const allDone = totalChecks > 0 && correctCount === totalChecks;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allDone);
      feedbackEl.classList.toggle('is-error', !allDone);
      feedbackEl.innerHTML = allDone
        ? `✓ Perfect! All ${totalChecks} periodic trend predictions verified.`
        : `${correctCount} of ${totalChecks} predictions correct. Check red fields using Group = valence e<sup>−</sup> and Period = shells.`;
    }

    if (save && lessonId && activityId) {
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'trend-challenge',
          title: titleText,
          pairChoices,
          puzzleInputs,
          answerSummary: `${correctCount}/${totalChecks} trend checks solved`,
          completed: allDone,
        },
        totalActivities
      );
    }
  }

  pairCards.forEach((card) => {
    const id = card.dataset.pairId;
    card.querySelectorAll('[data-pair-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pairChoices[id] = btn.dataset.pairChoice || '';
        card.querySelectorAll('[data-pair-choice]').forEach((b) => {
          b.classList.remove('is-correct', 'is-incorrect');
        });
        syncUI();
      });
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));

  resetBtn?.addEventListener('click', () => {
    Object.keys(pairChoices).forEach((k) => delete pairChoices[k]);
    Object.keys(puzzleInputs).forEach((k) => delete puzzleInputs[k]);
    pairCards.forEach((c) => {
      c.querySelectorAll('[data-pair-choice]').forEach((b) =>
        b.classList.remove('is-selected', 'is-correct', 'is-incorrect')
      );
    });
    puzzleCards.forEach((c) => {
      c.querySelectorAll('[data-puzzle-field]').forEach((inp) => {
        inp.value = '';
        inp.classList.remove('is-correct', 'is-incorrect');
      });
    });
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    if (lessonId && activityId) {
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'trend-challenge',
          title: titleText,
          pairChoices: {},
          puzzleInputs: {},
          answerSummary: 'Reset',
          completed: false,
        },
        totalActivities
      );
    }
  });

  syncUI();
  if (saved.completed) evaluate(false);
}

/* ==========================================================================
   Interactive Curve of Binding Energy Explorer (Teacher Pointer Inspection)
   ========================================================================== */

const BINDING_CURVE_NUCLIDES = [
  { id: 'H-1', label: 'H-1 (Proton)', a: 1, meV: 0.0, x: 57.6, y: 220.0, region: 'fusion', regionText: 'Fusion Side · Climbs steeply uphill' },
  { id: 'H-2', label: 'H-2 (Deuterium)', a: 2, meV: 1.11, x: 59.3, y: 197.2, region: 'fusion', regionText: 'Fusion Side · Climbs steeply uphill' },
  { id: 'He-4', label: 'He-4 (Helium-4)', a: 4, meV: 7.07, x: 62.5, y: 74.9, region: 'fusion', regionText: 'Fusion Spike · Extra-tight nuclear shell' },
  { id: 'Li-7', label: 'Li-7 (Lithium-7)', a: 7, meV: 5.61, x: 67.4, y: 104.8, region: 'fusion', regionText: 'Fusion Side · Climbs uphill toward Fe-56' },
  { id: 'C-12', label: 'C-12 (Carbon-12)', a: 12, meV: 7.68, x: 75.6, y: 62.4, region: 'fusion', regionText: 'Fusion Side · Formed inside giant stars' },
  { id: 'O-16', label: 'O-16 (Oxygen-16)', a: 16, meV: 7.98, x: 82.1, y: 56.2, region: 'fusion', regionText: 'Fusion Side · Climbs uphill toward Fe-56' },
  { id: 'Fe-56', label: 'Fe-56 (Iron-56)', a: 56, meV: 8.79, x: 147.5, y: 39.6, region: 'peak', regionText: 'Peak Stability · No net fusion or fission energy' },
  { id: 'Kr-92', label: 'Kr-92 (Krypton-92)', a: 92, meV: 8.51, x: 206.3, y: 45.3, region: 'fission', regionText: 'Fission Daughter · Tighter than U-235' },
  { id: 'Ba-141', label: 'Ba-141 (Barium-141)', a: 141, meV: 8.34, x: 286.3, y: 48.8, region: 'fission', regionText: 'Fission Daughter · Tighter than U-235' },
  { id: 'Au-197', label: 'Au-197 (Gold-197)', a: 197, meV: 7.92, x: 377.8, y: 57.4, region: 'fission', regionText: 'Heavy Nucleus · Forged in supernovae/mergers' },
  { id: 'U-235', label: 'U-235 (Uranium-235)', a: 235, meV: 7.59, x: 439.9, y: 64.2, region: 'fission', regionText: 'Fission Side · Splits left & uphill toward Fe-56' },
];

const REGION_ACCENTS = {
  fusion: '#c93336',
  peak: '#047857',
  fission: '#0284c7',
};

export function initBindingCurveExplorer(panel) {
  const svg = panel?.querySelector('.binding-curve-svg');
  if (!svg) return;

  const nuclideOut = panel.querySelector('[data-bc-nuclide]');
  const energyOut = panel.querySelector('[data-bc-energy]');
  const regionOut = panel.querySelector('[data-bc-region]');
  const crosshair = svg.querySelector('[data-bc-crosshair]');
  const hGuide = svg.querySelector('[data-bc-hguide]');
  const activeRing = svg.querySelector('[data-bc-ring]');
  const activeDot = svg.querySelector('[data-bc-active-dot]');
  const calloutGroup = svg.querySelector('[data-bc-callout]');
  const calloutRect = svg.querySelector('[data-bc-callout-bg]');
  const calloutText = svg.querySelector('[data-bc-callout-text]');
  const hitDots = Array.from(svg.querySelectorAll('[data-bc-node]'));
  const presetBtns = Array.from(panel.querySelectorAll('[data-bc-select]'));

  let activeId = 'Fe-56';

  function selectNuclide(id) {
    const node = BINDING_CURVE_NUCLIDES.find((item) => item.id === id) || BINDING_CURVE_NUCLIDES[6];
    activeId = node.id;
    const color = REGION_ACCENTS[node.region] || '#0f172a';

    if (nuclideOut) nuclideOut.textContent = `${node.label} · A = ${node.a}`;
    if (energyOut) energyOut.textContent = `${node.meV.toFixed(2)} MeV/nucleon`;
    if (regionOut) {
      regionOut.textContent = node.regionText;
      regionOut.dataset.region = node.region;
    }

    if (crosshair) {
      crosshair.setAttribute('x1', String(node.x));
      crosshair.setAttribute('x2', String(node.x));
      crosshair.setAttribute('stroke', color);
    }
    if (hGuide) {
      hGuide.setAttribute('y1', String(node.y));
      hGuide.setAttribute('y2', String(node.y));
      hGuide.setAttribute('x2', String(node.x));
      hGuide.setAttribute('stroke', color);
    }
    if (activeRing) {
      activeRing.setAttribute('cx', String(node.x));
      activeRing.setAttribute('cy', String(node.y));
      activeRing.setAttribute('stroke', color);
    }
    if (activeDot) {
      activeDot.setAttribute('cx', String(node.x));
      activeDot.setAttribute('cy', String(node.y));
      activeDot.setAttribute('fill', color);
    }

    if (calloutGroup && calloutRect && calloutText) {
      const label = `${node.id} · ${node.meV.toFixed(2)} MeV`;
      calloutText.textContent = label;
      const boxW = Math.max(92, label.length * 5.8 + 14);
      const boxH = 20;
      const cx = Math.min(Math.max(node.x - boxW / 2, 62), 454 - boxW);
      const cy = node.y < 64 ? node.y + 12 : node.y - 30;
      calloutRect.setAttribute('x', cx.toFixed(1));
      calloutRect.setAttribute('y', cy.toFixed(1));
      calloutRect.setAttribute('width', boxW.toFixed(1));
      calloutRect.setAttribute('height', String(boxH));
      calloutRect.setAttribute('stroke', color);
      calloutText.setAttribute('x', (cx + boxW / 2).toFixed(1));
      calloutText.setAttribute('y', (cy + 13.5).toFixed(1));
      calloutText.setAttribute('fill', color);
    }

    hitDots.forEach((dot) => {
      const isSelected = dot.dataset.bcNode === node.id;
      dot.setAttribute('r', isSelected ? '5.5' : '4');
      dot.setAttribute('opacity', isSelected ? '1' : '0.82');
    });

    presetBtns.forEach((btn) => {
      const isSelected = btn.dataset.bcSelect === node.id;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });
  }

  function findClosestNode(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = ((clientX - rect.left) / rect.width) * 480;
    const py = ((clientY - rect.top) / rect.height) * 265;

    let best = null;
    let bestScore = Infinity;
    for (const node of BINDING_CURVE_NUCLIDES) {
      const score =
        px < 76
          ? Math.hypot((px - node.x) * 1.4, py - node.y)
          : Math.abs(px - node.x);
      if (score < bestScore) {
        bestScore = score;
        best = node;
      }
    }
    return best;
  }

  svg.addEventListener('pointermove', (e) => {
    const best = findClosestNode(e.clientX, e.clientY);
    if (best && best.id !== activeId) {
      selectNuclide(best.id);
    }
  });

  svg.addEventListener('pointerdown', (e) => {
    const best = findClosestNode(e.clientX, e.clientY);
    if (best) selectNuclide(best.id);
  });

  hitDots.forEach((dot) => {
    dot.addEventListener('focus', () => selectNuclide(dot.dataset.bcNode));
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      selectNuclide(dot.dataset.bcNode);
    });
    dot.addEventListener('keydown', (e) => {
      const idx = BINDING_CURVE_NUCLIDES.findIndex((item) => item.id === activeId);
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const next = BINDING_CURVE_NUCLIDES[Math.min(BINDING_CURVE_NUCLIDES.length - 1, idx + 1)];
        selectNuclide(next.id);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        const prev = BINDING_CURVE_NUCLIDES[Math.max(0, idx - 1)];
        selectNuclide(prev.id);
      }
    });
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => selectNuclide(btn.dataset.bcSelect));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.stopPropagation();
      }
    });
  });

  selectNuclide(activeId);
}

/* ==========================================================================
   Interactive Classroom Slideshow Engine (Dark-Bezel Projector Shell)
   ========================================================================== */

export function initSlideshow(lessonId) {
  const workspace = document.querySelector('.slideshow-workspace');
  const stage = workspace?.querySelector('.slideshow-stage');
  const slides = Array.from(document.querySelectorAll('.slide'));
  if (!workspace || !stage || slides.length === 0) return;

  const state = loadProgress();
  let viewMode = state.viewMode === 'scroll' ? 'scroll' : 'slideshow';
  let currentIndex = 0;
  let revealEditOverride = false;
  let slideEditorController = null;

  // Restore from URL hash (#slide-N) first, else localStorage
  const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  if (hashMatch) {
    const parsed = Number.parseInt(hashMatch[1], 10) - 1;
    if (parsed >= 0 && parsed < slides.length) currentIndex = parsed;
  } else if (lessonId && typeof state.lessons?.[lessonId]?.activeSlideIndex === 'number') {
    const savedIdx = state.lessons[lessonId].activeSlideIndex;
    if (savedIdx >= 0 && savedIdx < slides.length) currentIndex = savedIdx;
  }

  // Track revealed step indices per slide (supports out-of-order ghost clicks + sequential Space/Next Step)
  const savedRevealed = (lessonId && state.lessons?.[lessonId]?.revealedSteps) || {};
  const revealedSets = slides.map((slide, idx) => {
    const totalSteps = slide.querySelectorAll('[data-reveal-step]').length;
    const stored = savedRevealed[idx];
    const set = new Set();
    if (Array.isArray(stored)) {
      stored.forEach((n) => {
        if (typeof n === 'number' && n >= 0 && n < totalSteps) set.add(n);
      });
    } else if (typeof stored === 'number' && stored > 0) {
      const cap = Math.min(stored, totalSteps);
      for (let i = 0; i < cap; i += 1) set.add(i);
    }
    return set;
  });

  // Add subtle top-right "X / N" counter inside each slide's header metadata
  slides.forEach((slide, idx) => {
    const meta = slide.querySelector('.slide-header-meta');
    if (meta && !meta.querySelector('.slide-counter-top')) {
      const counter = document.createElement('span');
      counter.className = 'slide-counter-top';
      counter.textContent = `${idx + 1} / ${slides.length}`;
      meta.appendChild(counter);
    }
  });

  // Resolve lesson title for slim top presenter bar
  const lessonMeta = LESSONS.find((l) => l.id === lessonId);
  const lessonTitleText = lessonMeta
    ? `Lesson ${lessonMeta.number}: ${lessonMeta.title}`
    : document.querySelector('.topbar-lesson-title')?.textContent?.trim() || 'Interactive Lesson';

  const isProjectionDeck = document.body?.dataset?.projectionDeck === 'true';

  // Build Slim Dark Projector Top Bar (inside .slideshow-workspace so it persists in Fullscreen)
  const topBar = document.createElement('div');
  topBar.className = 'projector-topbar';
  topBar.setAttribute('role', 'region');
  topBar.setAttribute('aria-label', 'Projector presenter toolbar');
  topBar.innerHTML = `
    <div class="projector-topbar-left">
      <a class="proj-hub-link" href="./index.html" title="Back to Unit Hub">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span>Unit Hub</span>
      </a>
      <span class="proj-slash" aria-hidden="true">/</span>
      <span class="proj-lesson-title">${escapeHtml(lessonTitleText)}</span>
    </div>

    <div class="projector-topbar-center">
      ${
        isProjectionDeck
          ? ''
          : `<div class="proj-progress-wrap" title="Lesson activity completion">
        <div class="proj-progress-track" aria-hidden="true">
          <div class="proj-progress-fill" data-progress-fill></div>
        </div>
        <span class="proj-meta-text" data-progress-label>0 / 0 completed</span>
      </div>`
      }
      <span class="proj-meta-text" id="proj-slide-meta">Slide 1 / ${slides.length}</span>
    </div>

    <div class="projector-topbar-right">
      ${lessonMeta?.planHref ? `<a class="proj-btn" href="${lessonMeta.planHref}" title="Open Printable LEARN Lesson Plan">Lesson Plan</a>` : ''}
      ${lessonMeta?.worksheetHref ? `<a class="proj-btn" href="${lessonMeta.worksheetHref}" title="Open Printable Worksheet & Answer Key">Worksheet</a>` : ''}
      <button type="button" class="proj-btn" id="proj-pt-btn" title="Open Periodic Table">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 4v16M15 4v16" />
        </svg>
        <span class="proj-btn-label-desktop">Periodic Table</span>
      </button>
      <button type="button" class="proj-btn" id="proj-timer-toggle" aria-expanded="false" title="Classroom Timer (T)">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5M9 2h6" />
        </svg>
        <span class="tabular-nums" id="proj-timer-chip">Timer</span>
      </button>
      <button type="button" class="proj-btn" id="proj-reveal-all-btn" hidden>
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span id="proj-reveal-all-label">Reveal All</span>
      </button>
      <button type="button" class="proj-btn proj-btn-accent" id="proj-next-step-btn" hidden>
        Next Step
      </button>
      <button type="button" class="proj-btn" id="proj-view-toggle" title="Switch to Scroll View">
        Scroll View
      </button>
      <button type="button" class="proj-btn" id="proj-fullscreen-btn" title="Toggle Fullscreen (F)">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
        <span id="proj-fullscreen-label">Fullscreen</span>
      </button>
    </div>

    <div class="timer-popover" id="timer-popover" role="dialog" aria-label="Classroom countdown timer">
      <div class="timer-display-row">
        <span class="timer-readout" id="timer-readout">02:00</span>
        <button type="button" class="btn btn-ghost btn-sm" id="timer-close-btn" aria-label="Close timer">Close</button>
      </div>
      <div class="timer-presets">
        <button type="button" class="pt-filter-btn" data-timer-preset="60">1 min</button>
        <button type="button" class="pt-filter-btn" data-timer-preset="120">2 min</button>
        <button type="button" class="pt-filter-btn" data-timer-preset="300">5 min</button>
        <button type="button" class="pt-filter-btn" id="timer-add-30">+30s</button>
      </div>
      <div class="timer-actions-row">
        <button type="button" class="btn btn-primary btn-sm" id="timer-start-pause">Start</button>
        <button type="button" class="btn btn-secondary btn-sm" id="timer-reset-btn">Reset</button>
      </div>
    </div>
  `;

  workspace.insertBefore(topBar, stage);

  // Build Slim Dark Projector Bottom Strip (Numbered slide buttons + Previous / Next)
  const bottomBar = document.createElement('div');
  bottomBar.className = 'projector-bottombar';
  bottomBar.setAttribute('role', 'region');
  bottomBar.setAttribute('aria-label', 'Slide pagination');

  const slideButtonsHtml = slides
    .map((slide, idx) => {
      const title =
        slide.dataset.slideTitle ||
        slide.querySelector('h1, h2, h3')?.textContent?.trim() ||
        `Slide ${idx + 1}`;
      return `<button type="button" class="slide-num-btn" data-slide-idx="${idx}" title="${escapeHtml(title)}" aria-label="Go to slide ${idx + 1}">${idx + 1}</button>`;
    })
    .join('');

  bottomBar.innerHTML = `
    <div class="proj-bottom-left">
      <button type="button" class="proj-nav-btn" id="proj-prev-slide" aria-label="Previous slide">
        ‹ Previous
      </button>
    </div>

    <div class="proj-bottom-center" role="navigation" aria-label="Jump to slide">
      ${slideButtonsHtml}
      <button type="button" class="slide-num-btn" id="proj-overview-btn" title="Open Slide Overview (G)" aria-label="Open Slide Overview">
        Grid
      </button>
    </div>

    <div class="proj-bottom-right">
      <span class="proj-keys-hint">Keys: →/Space/↓ Reveal &amp; Next · ← Prev · ↑ Hide · F Fullscreen</span>
      <button type="button" class="proj-nav-btn" id="proj-next-slide" aria-label="Next slide">
        Next ›
      </button>
    </div>
  `;

  workspace.appendChild(bottomBar);

  // Add "Slideshow View" return button into Scroll View .site-header
  const siteHeaderActions = document.querySelector('.site-header .topbar-actions');
  let headerSlideshowBtn = null;
  if (siteHeaderActions && !siteHeaderActions.querySelector('#header-slideshow-btn')) {
    headerSlideshowBtn = document.createElement('button');
    headerSlideshowBtn.type = 'button';
    headerSlideshowBtn.id = 'header-slideshow-btn';
    headerSlideshowBtn.className = 'btn btn-primary btn-sm header-slideshow-btn';
    headerSlideshowBtn.textContent = 'Slideshow View';
    siteHeaderActions.insertBefore(headerSlideshowBtn, siteHeaderActions.firstChild);
  }

  const prevBtn = bottomBar.querySelector('#proj-prev-slide');
  const nextBtn = bottomBar.querySelector('#proj-next-slide');
  const slideNumBtns = Array.from(bottomBar.querySelectorAll('.slide-num-btn[data-slide-idx]'));
  const overviewBtn = bottomBar.querySelector('#proj-overview-btn');
  const slideMetaEl = topBar.querySelector('#proj-slide-meta');
  const ptBtn = topBar.querySelector('#proj-pt-btn');
  const revealAllBtn = topBar.querySelector('#proj-reveal-all-btn');
  const revealAllLabel = topBar.querySelector('#proj-reveal-all-label');
  const nextStepBtn = topBar.querySelector('#proj-next-step-btn');
  const viewToggleBtn = topBar.querySelector('#proj-view-toggle');
  const fullscreenBtn = topBar.querySelector('#proj-fullscreen-btn');
  const fullscreenLabel = topBar.querySelector('#proj-fullscreen-label');

  // Create clickable in-place ghost placeholders for every [data-reveal-step]
  const slideStepControls = slides.map((slide, slideIdx) => {
    const steps = Array.from(slide.querySelectorAll('[data-reveal-step]'));
    return steps.map((stepEl, stepIdx) => {
      const customLabel = stepEl.dataset.revealLabel;
      const defaultLabel = `Step ${stepIdx + 1}: Hidden — click, press Space, or Down arrow to reveal`;
      const labelText = customLabel || defaultLabel;

      const ghostBtn = document.createElement('button');
      ghostBtn.type = 'button';
      ghostBtn.className = 'reveal-ghost-btn';
      ghostBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>${escapeHtml(labelText)}</span>
      `;
      ghostBtn.addEventListener('click', () => revealSpecificStep(slideIdx, stepIdx));

      let ghostContainer = ghostBtn;
      if (stepEl.tagName === 'LI') {
        const li = document.createElement('li');
        li.className = 'reveal-ghost-li';
        li.appendChild(ghostBtn);
        ghostContainer = li;
      }

      if (stepEl.dataset.gridSpan === 'full') {
        stepEl.classList.add('is-grid-span-full');
        ghostContainer.classList.add('is-grid-span-full');
      }

      stepEl.insertAdjacentElement('afterend', ghostContainer);
      return { stepEl, ghostContainer };
    });
  });

  function persistSlideState() {
    const latest = loadProgress();
    latest.viewMode = viewMode;
    if (lessonId) {
      if (!latest.lessons[lessonId]) {
        latest.lessons[lessonId] = { totalActivities: 0, activities: {} };
      }
      latest.lessons[lessonId].activeSlideIndex = currentIndex;
      latest.lessons[lessonId].revealedSteps = revealedSets.map((set) => Array.from(set));
    }
    saveProgress(latest);
  }

  function applyRevealsForSlide(idx) {
    const items = slideStepControls[idx];
    const set = revealedSets[idx];

    items.forEach(({ stepEl, ghostContainer }, sIdx) => {
      const visible = viewMode === 'scroll' || revealEditOverride || set.has(sIdx);
      stepEl.classList.toggle('is-reveal-hidden', !visible);
      stepEl.classList.toggle('is-revealed', visible && viewMode === 'slideshow' && !revealEditOverride);
      ghostContainer.hidden = visible;
    });

    if (idx === currentIndex && revealAllBtn && nextStepBtn) {
      const total = items.length;
      const shown = set.size;
      const remaining = Math.max(0, total - shown);

      if (viewMode === 'scroll' || revealEditOverride || total === 0) {
        revealAllBtn.hidden = true;
        nextStepBtn.hidden = true;
      } else {
        revealAllBtn.hidden = false;
        nextStepBtn.hidden = false;

        if (revealAllLabel) {
          revealAllLabel.textContent =
            remaining === 0 ? `Hide All (${shown}/${total})` : `Reveal All (${shown}/${total})`;
        }
        revealAllBtn.classList.toggle('is-active', remaining === 0);

        if (remaining > 0) {
          nextStepBtn.disabled = false;
          nextStepBtn.textContent = 'Next Step';
        } else {
          nextStepBtn.disabled = true;
          nextStepBtn.textContent = 'All Revealed';
        }
      }
    }
  }

  function revealSpecificStep(slideIdx, stepIdx) {
    const items = slideStepControls[slideIdx];
    if (!items || stepIdx < 0 || stepIdx >= items.length) return;
    revealedSets[slideIdx].add(stepIdx);
    applyRevealsForSlide(slideIdx);
    persistSlideState();
  }

  function revealNextOnSlide(idx = currentIndex) {
    if (slideAdvanceHandlers.get(slides[idx])?.()) return true;
    const items = slideStepControls[idx];
    const set = revealedSets[idx];
    for (let i = 0; i < items.length; i += 1) {
      if (!set.has(i)) {
        set.add(i);
        applyRevealsForSlide(idx);
        persistSlideState();
        return true;
      }
    }
    return false;
  }

  function hideLastOnSlide(idx = currentIndex) {
    if (slideRetreatHandlers.get(slides[idx])?.()) return true;
    const set = revealedSets[idx];
    if (!set || set.size === 0) return false;
    let lastStep = null;
    for (const val of set) lastStep = val;
    if (lastStep === null) return false;
    set.delete(lastStep);
    applyRevealsForSlide(idx);
    persistSlideState();
    return true;
  }

  function toggleRevealAllOnSlide(idx = currentIndex) {
    const items = slideStepControls[idx];
    const set = revealedSets[idx];
    if (set.size < items.length) {
      for (let i = 0; i < items.length; i += 1) set.add(i);
    } else {
      set.clear();
    }
    applyRevealsForSlide(idx);
    persistSlideState();
  }

  function applyViewMode() {
    document.body.classList.toggle('is-slideshow-mode', viewMode === 'slideshow');
    document.body.classList.toggle('is-scroll-mode', viewMode === 'scroll');
    if (viewToggleBtn) {
      viewToggleBtn.textContent = viewMode === 'slideshow' ? 'Scroll View' : 'Slideshow View';
    }
    slides.forEach((_, idx) => applyRevealsForSlide(idx));
  }

  function goToSlide(idx, updateHash = true) {
    if (idx < 0 || idx >= slides.length) return;
    currentIndex = idx;

    slides.forEach((slide, i) => {
      slide.classList.toggle('is-active', i === currentIndex);
      if (i === currentIndex) slide.scrollTop = 0;
    });

    slideNumBtns.forEach((btn, i) => {
      btn.classList.toggle('is-current', i === currentIndex);
      btn.setAttribute('aria-current', i === currentIndex ? 'page' : 'false');
    });

    if (slideMetaEl) {
      slideMetaEl.textContent = `Slide ${currentIndex + 1} / ${slides.length}`;
    }
    if (prevBtn) prevBtn.disabled = currentIndex === 0;
    if (nextBtn) nextBtn.disabled = currentIndex === slides.length - 1;

    applyRevealsForSlide(currentIndex);
    persistSlideState();
    slideEditorController?.refreshControlsForSlide();

    if (updateHash && window.history?.replaceState) {
      window.history.replaceState(null, '', `#slide-${currentIndex + 1}`);
    }
  }

  prevBtn?.addEventListener('click', () => goToSlide(currentIndex - 1));
  nextBtn?.addEventListener('click', () => goToSlide(currentIndex + 1));
  slideNumBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetIdx = Number.parseInt(btn.dataset.slideIdx || '0', 10);
      goToSlide(targetIdx);
    });
  });

  nextStepBtn?.addEventListener('click', () => revealNextOnSlide(currentIndex));
  revealAllBtn?.addEventListener('click', () => toggleRevealAllOnSlide(currentIndex));

  ptBtn?.addEventListener('click', () => {
    const modal = ensurePeriodicTableModal();
    openModal(modal);
  });

  function switchToScrollView() {
    if (slideEditorController?.isEditMode()) {
      slideEditorController.exitEditMode(false);
      if (slideEditorController.isEditMode()) return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    viewMode = 'scroll';
    applyViewMode();
    persistSlideState();
    slides[currentIndex]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function switchToSlideshowView() {
    viewMode = 'slideshow';
    applyViewMode();
    goToSlide(currentIndex);
    persistSlideState();
  }

  viewToggleBtn?.addEventListener('click', () => {
    if (viewMode === 'slideshow') switchToScrollView();
    else switchToSlideshowView();
  });

  headerSlideshowBtn?.addEventListener('click', switchToSlideshowView);

  // Fullscreen Projector Support
  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        if (viewMode !== 'slideshow') {
          viewMode = 'slideshow';
          applyViewMode();
          persistSlideState();
        }
        await workspace.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      if (fullscreenLabel) fullscreenLabel.textContent = 'Unavailable';
      window.setTimeout(() => {
        if (fullscreenLabel) {
          fullscreenLabel.textContent = document.fullscreenElement ? 'Exit' : 'Fullscreen';
        }
      }, 2000);
    }
  }

  fullscreenBtn?.addEventListener('click', toggleFullscreen);

  document.addEventListener('fullscreenchange', () => {
    if (fullscreenLabel) {
      fullscreenLabel.textContent = document.fullscreenElement ? 'Exit' : 'Fullscreen';
    }
  });

  // Slide Overview Modal
  function openOverviewModal() {
    let modal = document.getElementById('slide-overview-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'slide-overview-modal';
      modal.className = 'modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'overview-modal-title');
      modal.innerHTML = `
        <div class="modal-dialog modal-dialog-wide">
          <div class="modal-header">
            <div>
              <h2 id="overview-modal-title">Slide Overview</h2>
              <p class="meta-line">Select any slide to jump directly to it</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-close-modal="slide-overview-modal">
              Close
            </button>
          </div>
          <div class="modal-body">
            <div class="overview-grid" id="slide-overview-grid"></div>
          </div>
        </div>
      `;
      workspace.appendChild(modal);
      wireModalClose(modal);
    }

    const grid = modal.querySelector('#slide-overview-grid');
    if (grid) {
      const lessonState = lessonId ? getLessonState(lessonId) : { activities: {} };
      grid.innerHTML = '';

      slides.forEach((slide, idx) => {
        const title =
          slide.dataset.slideTitle ||
          slide.querySelector('h1, h2, h3')?.textContent?.trim() ||
          `Slide ${idx + 1}`;
        const actId = slide.dataset.activityId || slide.querySelector('[data-activity]')?.dataset?.activityId;
        let statusHtml = '<span class="overview-card-status">Concept Slide</span>';
        if (actId) {
          if (isProjectionDeck) {
            statusHtml = '<span class="overview-card-status">Teacher Simulation</span>';
          } else {
            const isDone = Boolean(lessonState.activities?.[actId]?.completed);
            statusHtml = isDone
              ? '<span class="overview-card-status is-done">✓ Activity Done</span>'
              : '<span class="overview-card-status">○ Interactive Activity</span>';
          }
        }

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `overview-card ${idx === currentIndex ? 'is-current' : ''}`;
        card.innerHTML = `
          <div class="overview-card-top">
            <span>Slide ${String(idx + 1).padStart(2, '0')}</span>
            <span>${idx === currentIndex ? 'Current' : ''}</span>
          </div>
          <div class="overview-card-title">${escapeHtml(title)}</div>
          ${statusHtml}
        `;
        card.addEventListener('click', () => {
          closeModal(modal);
          if (viewMode !== 'slideshow') {
            viewMode = 'slideshow';
            applyViewMode();
          }
          goToSlide(idx);
        });
        grid.appendChild(card);
      });
    }

    openModal(modal);
  }

  overviewBtn?.addEventListener('click', openOverviewModal);

  // Classroom Countdown Timer
  const timerToggle = topBar.querySelector('#proj-timer-toggle');
  const timerChip = topBar.querySelector('#proj-timer-chip');
  const timerPopover = topBar.querySelector('#timer-popover');
  const timerReadout = topBar.querySelector('#timer-readout');
  const timerClose = topBar.querySelector('#timer-close-btn');
  const timerStartPause = topBar.querySelector('#timer-start-pause');
  const timerReset = topBar.querySelector('#timer-reset-btn');
  const timerAdd30 = topBar.querySelector('#timer-add-30');
  const timerPresets = Array.from(topBar.querySelectorAll('[data-timer-preset]'));

  let timerBaseSeconds = 120;
  let timerRemaining = 120;
  let timerInterval = null;

  function formatTime(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderTimer() {
    const formatted = formatTime(timerRemaining);
    if (timerReadout) {
      timerReadout.textContent = formatted;
      timerReadout.classList.toggle('is-finished', timerRemaining === 0);
    }
    if (timerChip) {
      timerChip.textContent =
        timerInterval || timerRemaining !== timerBaseSeconds ? formatted : 'Timer';
    }
    if (timerToggle) {
      timerToggle.classList.toggle('is-active', Boolean(timerInterval));
    }
    if (timerStartPause) {
      timerStartPause.textContent = timerInterval ? 'Pause' : 'Start';
    }
  }

  function stopTimer() {
    if (timerInterval) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
    renderTimer();
  }

  function startTimer() {
    if (timerRemaining <= 0) timerRemaining = timerBaseSeconds;
    stopTimer();
    timerInterval = window.setInterval(() => {
      if (timerRemaining > 0) {
        timerRemaining -= 1;
        renderTimer();
      }
      if (timerRemaining === 0) {
        stopTimer();
      }
    }, 1000);
    renderTimer();
  }

  function toggleTimerPopover() {
    const isOpen = timerPopover?.classList.toggle('is-open');
    timerToggle?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }

  timerToggle?.addEventListener('click', toggleTimerPopover);

  timerClose?.addEventListener('click', () => {
    timerPopover?.classList.remove('is-open');
    timerToggle?.setAttribute('aria-expanded', 'false');
  });

  timerPresets.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopTimer();
      timerBaseSeconds = Number.parseInt(btn.dataset.timerPreset || '120', 10);
      timerRemaining = timerBaseSeconds;
      renderTimer();
    });
  });

  timerAdd30?.addEventListener('click', () => {
    timerRemaining += 30;
    renderTimer();
  });

  timerStartPause?.addEventListener('click', () => {
    if (timerInterval) stopTimer();
    else startTimer();
  });

  timerReset?.addEventListener('click', () => {
    stopTimer();
    timerRemaining = timerBaseSeconds;
    renderTimer();
  });

  // Safe Keyboard Navigation
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (isTyping) return;
    if (document.activeElement?.tagName === 'IFRAME') return;
    if (document.querySelector('.modal-backdrop.is-open')) return;

    if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      openOverviewModal();
      return;
    }

    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (e.key === 't' || e.key === 'T') {
      if (viewMode === 'slideshow') {
        e.preventDefault();
        toggleTimerPopover();
      }
      return;
    }

    if (viewMode !== 'slideshow') return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (slideEditorController?.isEditMode() || !revealNextOnSlide(currentIndex)) {
        goToSlide(currentIndex + 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToSlide(currentIndex - 1);
    } else if (e.key === 'ArrowDown') {
      if (!slideEditorController?.isEditMode() && revealNextOnSlide(currentIndex)) {
        e.preventDefault();
      }
    } else if (e.key === 'ArrowUp') {
      if (!slideEditorController?.isEditMode() && hideLastOnSlide(currentIndex)) {
        e.preventDefault();
      }
    } else if (e.key === ' ') {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'BUTTON' || activeTag === 'A') return;
      e.preventDefault();
      if (slideEditorController?.isEditMode() || !revealNextOnSlide(currentIndex)) {
        goToSlide(currentIndex + 1);
      }
    }
  });

  import('./slide-editor.js').then(({ initSlideEditor }) => {
    slideEditorController = initSlideEditor({
      lessonId,
      contentId: document.body.dataset.contentId,
      legacyContentId: document.body.dataset.legacyContentId,
      workspace,
      topBar,
      bottomBar,
      slides,
      escapeHtml,
      getCurrentSlideIndex: () => currentIndex,
      setRevealEditOverride: (active) => {
        revealEditOverride = Boolean(active);
        slides.forEach((_, idx) => applyRevealsForSlide(idx));
      },
      getViewMode: () => viewMode,
      switchToSlideshowView,
    });
  }).catch((error) => console.error('Could not load the slide editor', error));

  applyViewMode();
  goToSlide(currentIndex, false);
  renderTimer();
}

/* ==========================================================================
   App Bootstrapping
   ========================================================================== */

const sharedActivityHandlers = new Map(Object.entries({
  'mcq': initMCQ,
  'classify': initClassify,
  'table': initEditableTable,
  'first20': initFirst20Explorer,
  'particle-match': initParticleMatch,
  'symbol-speller': initSymbolSpeller,
  'symbol-quiz': initQuickCheckGrid,
  'reflection': initReflection,
  'pt-class-map': initPtClassMap,
  'detective': initDetective,
  'metal-poster': initMetalPoster,
  'atom-sea-builder': initAtomSeaBuilder,
  'atom-label': initAtomLabeler,
  'subatomic-table': initSubatomicTable,
  'shell-builder': initShellBuilder,
  'problem-set': initProblemSet,
  'rubric-explain': initRubricExplain,
  'multi-quiz': initMultiQuiz,
  'trend-visualizer': initTrendVisualizer,
  'trend-challenge': initTrendChallenge,
  'sim-slot': initSimSlot,
}));

const cosmicActivityExports = new Map(Object.entries({
  'cosmic-timeline': 'initCosmicTimeline',
  'fusion-box': 'initFusionBox',
  'star-layers': 'initStarLayers',
  'extreme-conditions': 'initExtremeConditions',
  'origins-periodic-table': 'initOriginsPeriodicTable',
  'abundance-chart': 'initAbundanceChart',
  'nuclear-stability': 'initNuclearStability',
  'earth-crust': 'initEarthCrustComparison',
}));

export async function initUnitApp() {
  const lessonId = getCurrentLessonId();
  const activityEls = Array.from(document.querySelectorAll('[data-activity]'));
  const totalActivities = activityEls.length;

  if (lessonId) {
    registerLessonActivityCount(lessonId, totalActivities);
  }

  const context = {
    ELEMENTS,
    getLessonState,
    setActivityResult,
    escapeHtml,
    slideAdvanceHandlers,
    slideRetreatHandlers,
  };
  const handlers = new Map(sharedActivityHandlers);
  if (activityEls.some((el) => cosmicActivityExports.has(el.dataset.activity))) {
    try {
      const [simulations, scenes] = await Promise.all([
        import('./lesson-3-sims.js'),
        import('./cosmic-scenes.js'),
      ]);
      context.createCosmicScenes = scenes.createCosmicScenes;
      cosmicActivityExports.forEach((name, type) => handlers.set(type, simulations[name]));
    } catch (error) {
      console.error('Could not load Lesson 3 activities', error);
    }
  }
  const lesson6ActivityTypes = new Set(['bond-predictor', 'formula-counter', 'formula-fixer', 'bonding-synthesis']);
  if (activityEls.some((el) => lesson6ActivityTypes.has(el.dataset.activity))) {
    try {
      const {
        initBondPredictor,
        initFormulaCounter,
        initFormulaFixer,
        initBondingSynthesis,
      } = await import('./lesson-6-activities.js');
      handlers.set('bond-predictor', initBondPredictor);
      handlers.set('formula-counter', initFormulaCounter);
      handlers.set('formula-fixer', initFormulaFixer);
      handlers.set('bonding-synthesis', initBondingSynthesis);
    } catch (error) {
      console.error('Could not load Lesson 6 activities', error);
    }
  }
  activityEls.forEach((el) => {
    handlers.get(el.dataset.activity)?.(el, lessonId, totalActivities, context);
  });

  document.querySelectorAll('[data-teacher-demo="first20"]').forEach((el) => {
    initFirst20Explorer(el, null, 0);
  });

  const l6PeriodicEls = Array.from(document.querySelectorAll('[data-l6-periodic-table]'));
  if (l6PeriodicEls.length > 0) {
    try {
      const { initBondingPeriodicTable } = await import('./lesson-6-activities.js');
      l6PeriodicEls.forEach((el) => initBondingPeriodicTable(el, ELEMENTS));
    } catch (error) {
      console.error('Could not load Lesson 6 Periodic Table widget', error);
    }
  }

  document.querySelectorAll('[data-pending-sim]').forEach((el) => {
    initSimSlot(el, null, 0, context);
  });

  document.querySelectorAll('[data-binding-curve-explorer]').forEach((el) => {
    initBindingCurveExplorer(el);
  });

  document.querySelectorAll('[data-published-lesson-link]').forEach((link) => {
    link.hidden = !PUBLISHED_LESSONS.some((lesson) => lesson.id === link.dataset.publishedLessonLink);
  });

  initSlideshow(lessonId);
  updateLessonProgressBar(lessonId);
  renderUnitHubCards();

  // Wire Periodic Table triggers
  document.querySelectorAll('[data-open-periodic-table]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensurePeriodicTableModal();
      openModal(modal);
    });
  });

  // Wire Reset Progress triggers
  document.querySelectorAll('[data-reset-progress]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensureResetModal();
      openModal(modal);
    });
  });

  // Wire Print / Export Summary triggers
  document.querySelectorAll('[data-export-summary]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensureExportModal();
      populateExportModal(modal);
      openModal(modal);
    });
  });

  // Wire AI Lesson Guide triggers
  document.querySelectorAll('[data-open-ai-guide]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensureAiGuideModal();
      openModal(modal);
    });
  });

  // Wire Compass HTML Export modal triggers
  document.querySelectorAll('[data-open-compass-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensureCompassExportModal();
      openModal(modal);
    });
  });

  // Wire generic print page buttons (e.g. LEARN Lesson Plan A4 print)
  document.querySelectorAll('[data-print-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.print();
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initUnitApp);
} else {
  initUnitApp();
}

window.UnitApp = {
  LESSONS,
  ELEMENTS,
  loadProgress,
  clearProgress,
  updateLessonProgressBar,
  renderUnitHubCards,
};
