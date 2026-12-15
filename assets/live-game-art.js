/**
 * Daylight Science Arcade Artwork, Confetti & URL Helpers
 *
 * Pure browser-native ESM module (Node-import safe at module scope).
 * Provides:
 *  - Bespoke Nintendo-style Daylight SVG science avatars (14 presets)
 *  - Animated mystery chest SVGs, coins, crowns, heist badges & tile geometry
 *  - High-DPI geometric Canvas confetti particle engine
 *  - Standalone live-game.html URL builder
 */

export const DAYLIGHT_BAR_COLORS = [
  '#FFC700',
  '#1D70F2',
  '#10B968',
  '#FF4D5A',
  '#7C3AED',
  '#F97316',
  '#06B6D4',
  '#EC4899',
];

export const CHEST_STYLES = [
  { title: 'Lab Vault I', emblem: 'atom', color: '#1D70F2' },
  { title: 'Lab Vault II', emblem: 'flask', color: '#3F37C9' },
  { title: 'Lab Vault III', emblem: 'spark', color: '#10B968' },
];

export const TILE_PALETTES = [
  { cls: 'tile-cobalt', label: 'A', shape: 'triangle' },
  { cls: 'tile-emerald', label: 'B', shape: 'diamond' },
  { cls: 'tile-gold', label: 'C', shape: 'circle' },
  { cls: 'tile-coral', label: 'D', shape: 'square' },
];

const AVATAR_SVGS = {
  atom: `<rect width="48" height="48" fill="#DCEBFF"/>
    <ellipse cx="24" cy="24" rx="17" ry="7.5" fill="none" stroke="#1D70F2" stroke-width="2.8" transform="rotate(35 24 24)"/>
    <ellipse cx="24" cy="24" rx="17" ry="7.5" fill="none" stroke="#3F37C9" stroke-width="2.8" transform="rotate(-35 24 24)"/>
    <circle cx="24" cy="24" r="6.5" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.4"/>
    <circle cx="36" cy="17" r="3.5" fill="#FFC700" stroke="#1B1F3B" stroke-width="2"/>
    <circle cx="12" cy="31" r="3.5" fill="#10B968" stroke="#1B1F3B" stroke-width="2"/>`,
  flask: `<rect width="48" height="48" fill="#DFFAF0"/>
    <path d="M18 9h12M20 9v9l-9 16a4 4 0 0 0 3.5 6h19a4 4 0 0 0 3.5-6l-9-16V9" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M13 31h22l2 3.5a3.5 3.5 0 0 1-3 5.5H14a3.5 3.5 0 0 1-3-5.5L13 31Z" fill="#10B968" stroke="#1B1F3B" stroke-width="2.2"/>
    <circle cx="22" cy="26" r="2.6" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.8"/>
    <circle cx="27" cy="21" r="2" fill="#1D70F2" stroke="#1B1F3B" stroke-width="1.6"/>`,
  rocket: `<rect width="48" height="48" fill="#EFEAFF"/>
    <path d="M24 7c6 5 9 12 9 20H15c0-8 3-15 9-20Z" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M15 22l-5 6h5M33 22l5 6h-5" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.4" stroke-linejoin="round"/>
    <circle cx="24" cy="19" r="4" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2.2"/>
    <path d="M19 29l5 10 5-10Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.2" stroke-linejoin="round"/>`,
  crystal: `<rect width="48" height="48" fill="#FFF3D1"/>
    <polygon points="24,6 37,17 31,40 17,40 11,17" fill="#7C3AED" stroke="#1B1F3B" stroke-width="2.6" stroke-linejoin="round"/>
    <polygon points="24,6 30,18 24,40 18,18" fill="#A78BFA" stroke="#1B1F3B" stroke-width="2"/>
    <circle cx="36" cy="10" r="2.6" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.6"/>`,
  magnet: `<rect width="48" height="48" fill="#FFE6E9"/>
    <path d="M10 11v14a14 14 0 0 0 28 0V11h-8v14a6 6 0 0 1-12 0V11h-8Z" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="10" y="9" width="8" height="7" fill="#E2E8F0" stroke="#1B1F3B" stroke-width="2.4"/>
    <rect x="30" y="9" width="8" height="7" fill="#E2E8F0" stroke="#1B1F3B" stroke-width="2.4"/>
    <path d="M24 6l-2 5h4l-2 5" stroke="#FFC700" stroke-width="2.4" stroke-linecap="round"/>`,
  lightning: `<rect width="48" height="48" fill="#E4EEFF"/>
    <polygon points="27,6 12,26 23,26 20,42 36,21 25,21" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.7" stroke-linejoin="round"/>`,
  flame: `<rect width="48" height="48" fill="#FFF0DB"/>
    <path d="M25 7c4 7 12 12 12 22a13 13 0 1 1-26 0c0-6 4-11 7-15 0 4 2 6 4 6 0-5 1-9 3-13Z" fill="#FF6B2B" stroke="#1B1F3B" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M24 22c3 4 5 7 5 11a5 5 0 0 1-10 0c0-4 2-7 5-11Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="2"/>`,
  planet: `<rect width="48" height="48" fill="#E3F8FF"/>
    <circle cx="24" cy="24" r="11" fill="#10B968" stroke="#1B1F3B" stroke-width="2.6"/>
    <ellipse cx="24" cy="24" rx="20" ry="6" fill="none" stroke="#FFC700" stroke-width="4" transform="rotate(-22 24 24)"/>
    <ellipse cx="24" cy="24" rx="20" ry="6" fill="none" stroke="#1B1F3B" stroke-width="1.8" transform="rotate(-22 24 24)"/>`,
  shield: `<rect width="48" height="48" fill="#E6F9EE"/>
    <path d="M24 7l14 5v11c0 9-6 15-14 18-8-3-14-9-14-18V12l14-5Z" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M24 14l3 6 6 1-4.5 4.2 1.2 6.3L24 28.5l-5.7 3 1.2-6.3L15 21l6-1 3-6Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="2" stroke-linejoin="round"/>`,
  prism: `<rect width="48" height="48" fill="#FFF7DF"/>
    <line x1="4" y1="26" x2="18" y2="23" stroke="#1B1F3B" stroke-width="2.8" stroke-linecap="round"/>
    <line x1="31" y1="21" x2="44" y2="16" stroke="#FF4D5A" stroke-width="3" stroke-linecap="round"/>
    <line x1="32" y1="25" x2="44" y2="25" stroke="#FFC700" stroke-width="3" stroke-linecap="round"/>
    <line x1="31" y1="29" x2="44" y2="34" stroke="#1D70F2" stroke-width="3" stroke-linecap="round"/>
    <polygon points="24,9 37,36 11,36" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="2.8" stroke-linejoin="round"/>`,
  battery: `<rect width="48" height="48" fill="#EEF0FF"/>
    <rect x="14" y="13" width="20" height="26" rx="4" fill="#10B968" stroke="#1B1F3B" stroke-width="2.6"/>
    <rect x="19" y="8" width="10" height="5" rx="2" fill="#CBD5E1" stroke="#1B1F3B" stroke-width="2.4"/>
    <polygon points="25,18 19,27 24,27 23,34 29,25 24,25" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.8" stroke-linejoin="round"/>`,
  molecule: `<rect width="48" height="48" fill="#FFEAF2"/>
    <line x1="24" y1="20" x2="13" y2="33" stroke="#1B1F3B" stroke-width="3.2"/>
    <line x1="24" y1="20" x2="35" y2="33" stroke="#1B1F3B" stroke-width="3.2"/>
    <circle cx="24" cy="18" r="8" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.6"/>
    <circle cx="13" cy="34" r="6" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2.5"/>
    <circle cx="35" cy="34" r="6" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2.5"/>`,
  dna: `<rect width="48" height="48" fill="#FDE8F3"/>
    <path d="M16 8c0 7 16 9 16 16s-16 9-16 16" fill="none" stroke="#EC4899" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M32 8c0 7-16 9-16 16s16 9 16 16" fill="none" stroke="#3F37C9" stroke-width="3.2" stroke-linecap="round"/>
    <line x1="17" y1="13" x2="31" y2="13" stroke="#1B1F3B" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="19" y1="24" x2="29" y2="24" stroke="#FFC700" stroke-width="2.8" stroke-linecap="round"/>
    <line x1="17" y1="35" x2="31" y2="35" stroke="#1B1F3B" stroke-width="2.4" stroke-linecap="round"/>`,
  microscope: `<rect width="48" height="48" fill="#E3FAF8"/>
    <rect x="12" y="36" width="24" height="5" rx="2.5" fill="#1B1F3B"/>
    <path d="M29 19a9 9 0 0 1 3 17H19" fill="none" stroke="#1B1F3B" stroke-width="3.4" stroke-linecap="round"/>
    <rect x="20" y="9" width="8" height="17" rx="3" transform="rotate(28 24 17)" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2.5"/>
    <rect x="14" y="29" width="12" height="3.5" rx="1.5" fill="#10B968" stroke="#1B1F3B" stroke-width="2"/>`,
  radioactive: `<rect width="48" height="48" fill="#E4FFE8"/>
    <circle cx="24" cy="24" r="16" fill="#10B968" stroke="#1B1F3B" stroke-width="2.6"/>
    <path d="M24 24L17 12A14 14 0 0 1 31 12Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M24 24L37.5 24A14 14 0 0 1 30.5 36Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M24 24L17.5 36A14 14 0 0 1 10.5 24Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="4.2" fill="#1B1F3B"/>`,
  supernova: `<rect width="48" height="48" fill="#FFF0D6"/>
    <polygon points="24,4 28,16 40,10 32,21 44,24 32,28 39,39 28,32 24,44 20,32 9,39 16,28 4,24 16,21 8,10 20,16" fill="#FF6B2B" stroke="#1B1F3B" stroke-width="2.2" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="7" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.2"/>
    <circle cx="24" cy="24" r="2.8" fill="#FFFFFF"/>`,
  'gold-atom': `<rect width="48" height="48" fill="#FEF9C3"/>
    <ellipse cx="24" cy="24" rx="18" ry="7.5" fill="none" stroke="#CA8A04" stroke-width="2.8" transform="rotate(32 24 24)"/>
    <ellipse cx="24" cy="24" rx="18" ry="7.5" fill="none" stroke="#EAB308" stroke-width="2.8" transform="rotate(-32 24 24)"/>
    <ellipse cx="24" cy="24" rx="18" ry="7.5" fill="none" stroke="#1B1F3B" stroke-width="1.8" transform="rotate(90 24 24)"/>
    <circle cx="24" cy="24" r="6" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.4"/>
    <circle cx="38" cy="11" r="2.5" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="1.6"/>`,
  'fusion-star': `<rect width="48" height="48" fill="#EDE9FE"/>
    <polygon points="24,6 29,18 42,19 32,28 35,41 24,34 13,41 16,28 6,19 19,18" fill="#3F37C9" stroke="#1B1F3B" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="20" cy="23" r="4.5" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2"/>
    <circle cx="28" cy="25" r="4.5" fill="#FFC700" stroke="#1B1F3B" stroke-width="2"/>`,
  'crystal-crown': `<rect width="48" height="48" fill="#CFFAFE"/>
    <path d="M8 33L6 15L17 22L24 9L31 22L42 15L40 33Z" fill="#06B6D4" stroke="#1B1F3B" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="8" y="33" width="32" height="6" rx="2.5" fill="#7C3AED" stroke="#1B1F3B" stroke-width="2.4"/>
    <polygon points="24,14 27,22 24,27 21,22" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.8"/>`,
  'quantum-cat': `<rect width="48" height="48" fill="#FCE7F3"/>
    <path d="M12 19L15 10L21 16H27L33 10L36 19A13 13 0 1 1 12 19Z" fill="#EC4899" stroke="#1B1F3B" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="19" cy="25" r="2.4" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.4"/>
    <circle cx="29" cy="25" r="2.4" fill="#FFC700" stroke="#1B1F3B" stroke-width="1.4"/>
    <path d="M22 30l2 2 2-2" stroke="#1B1F3B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="38" cy="11" r="2.6" fill="#1D70F2" stroke="#1B1F3B" stroke-width="1.6"/>`,
};

export function renderDaylightAvatarSvg(avatarId, { size = 44, className = '', label = 'Science avatar' } = {}) {
  const key = avatarId === 'bolt' ? 'lightning' : avatarId;
  const body = AVATAR_SVGS[key] || AVATAR_SVGS.atom;
  return `<svg class="lg-avatar-svg ${className}" width="${size}" height="${size}" viewBox="0 0 48 48" role="img" aria-label="${label}" style="border-radius:11px;display:block;flex-shrink:0;">${body}</svg>`;
}

export function renderDaylightCoinSvg(size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" fill="none" aria-hidden="true" style="flex-shrink:0;">
    <circle cx="14" cy="14" r="11.5" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.6"/>
    <circle cx="14" cy="14" r="7.5" fill="#FFE45E" stroke="#CC8A00" stroke-width="1.6"/>
    <path d="M14 9v10M11.5 11.5h5M11.5 16.5h5" stroke="#1B1F3B" stroke-width="2.1" stroke-linecap="round"/>
  </svg>`;
}

export function renderBrandAtomSvg(size = 30) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <ellipse cx="18" cy="18" rx="14" ry="6" stroke="#1B1F3B" stroke-width="2.6" transform="rotate(35 18 18)"/>
    <ellipse cx="18" cy="18" rx="14" ry="6" stroke="#1B1F3B" stroke-width="2.6" transform="rotate(-35 18 18)"/>
    <circle cx="18" cy="18" r="5" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.4"/>
    <circle cx="29" cy="13" r="3.2" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2"/>
    <circle cx="7" cy="23" r="3.2" fill="#10B968" stroke="#1B1F3B" stroke-width="2"/>
  </svg>`;
}

export function renderCrownSvg() {
  return `<svg width="52" height="38" viewBox="0 0 56 40" fill="none" aria-hidden="true">
    <path d="M6 32L4 12L17 20L28 6L39 20L52 12L50 32H6Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="3.2" stroke-linejoin="round"/>
    <rect x="6" y="30" width="44" height="7" rx="3" fill="#FFB000" stroke="#1B1F3B" stroke-width="3"/>
    <circle cx="28" cy="6" r="3.5" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.2"/>
    <circle cx="4" cy="11" r="3" fill="#1D70F2" stroke="#1B1F3B" stroke-width="2.2"/>
    <circle cx="52" cy="11" r="3" fill="#10B968" stroke="#1B1F3B" stroke-width="2.2"/>
    <circle cx="28" cy="22" r="3.2" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="2"/>
  </svg>`;
}

export function renderHeistIconSvg(type) {
  if (type === 'steal' || type === 'heist') {
    return `<svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M7 6v9a7 7 0 0 0 14 0V6" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M7 6v9a7 7 0 0 0 14 0V6" stroke="#1B1F3B" stroke-width="2" stroke-linecap="round"/>
      <rect x="4.5" y="4" width="5" height="5" rx="1.5" fill="#FFC700" stroke="#1B1F3B" stroke-width="2"/>
      <rect x="18.5" y="4" width="5" height="5" rx="1.5" fill="#FFC700" stroke="#1B1F3B" stroke-width="2"/>
    </svg>`;
  }
  if (type === 'swap') {
    return `<svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M5 10h16l-4-4M23 18H7l4 4" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  if (type === 'shield' || type === 'blocked') {
    return `<svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M14 3L23 6.5V13.5C23 19.2 19 23.2 14 25C9 23.2 5 19.2 5 13.5V6.5L14 3Z" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M10.5 14l2.5 2.5 4.8-5.2" stroke="#10B968" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  return `<svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <path d="M15.5 3L6 15.5h7.5L12 25l10-13h-7.5L15.5 3Z" fill="#FFFFFF" stroke="#1B1F3B" stroke-width="2.2" stroke-linejoin="round"/>
  </svg>`;
}

export function renderTileShapeSvg(index) {
  const palette = TILE_PALETTES[index % TILE_PALETTES.length];
  const color = palette.cls === 'tile-gold' ? '#1B1F3B' : '#FFFFFF';
  if (palette.shape === 'triangle') {
    return `<svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true"><polygon points="14,4 25,23 3,23" fill="${color}" stroke="#1B1F3B" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
  }
  if (palette.shape === 'diamond') {
    return `<svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true"><polygon points="14,3 25,14 14,25 3,14" fill="${color}" stroke="#1B1F3B" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
  }
  if (palette.shape === 'circle') {
    return `<svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true"><circle cx="14" cy="14" r="9.5" fill="${color}" stroke="#1B1F3B" stroke-width="2.2"/></svg>`;
  }
  return `<svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true"><rect x="5" y="5" width="18" height="18" rx="4" fill="${color}" stroke="#1B1F3B" stroke-width="2.2"/></svg>`;
}

export function renderFeedbackIconSvg(isCorrect) {
  if (isCorrect) {
    return `<svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="14" fill="#10B968" stroke="#1B1F3B" stroke-width="2.8"/>
      <path d="M11 18.5l4.8 4.8L25.5 13" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  return `<svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="14" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2.8"/>
    <path d="M12.5 12.5l11 11M23.5 12.5l-11 11" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round"/>
  </svg>`;
}

export function renderMysteryChestSvg(emblemType = 'atom', accentColor = '#1D70F2') {
  const emblems = {
    atom: `<circle cx="110" cy="126" r="5" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2"/>
      <ellipse cx="110" cy="126" rx="13" ry="5" fill="none" stroke="#1B1F3B" stroke-width="2" transform="rotate(30 110 126)"/>
      <ellipse cx="110" cy="126" rx="13" ry="5" fill="none" stroke="#1B1F3B" stroke-width="2" transform="rotate(-30 110 126)"/>`,
    flask: `<path d="M106 115h8M108 115v6l-6 10a2.5 2.5 0 0 0 2 3.8h12a2.5 2.5 0 0 0 2-3.8l-6-10v-6" fill="#10B968" stroke="#1B1F3B" stroke-width="2.2" stroke-linejoin="round"/>`,
    spark: `<polygon points="112,113 103,127 110,127 108,138 118,124 111,124" fill="#FF4D5A" stroke="#1B1F3B" stroke-width="2" stroke-linejoin="round"/>`,
  };

  return `<svg viewBox="0 0 220 200" width="100%" height="100%" overflow="visible" aria-hidden="true">
    <ellipse cx="110" cy="174" rx="74" ry="12" fill="rgba(27, 31, 59, 0.16)"/>
    <g class="chest-glow-rays">
      <polygon points="110,104 34,26 66,18" fill="#FFE047" opacity="0.65"/>
      <polygon points="110,104 88,8 132,8" fill="#FFC700" opacity="0.72"/>
      <polygon points="110,104 154,18 186,26" fill="#FFE047" opacity="0.65"/>
      <circle cx="110" cy="96" r="36" fill="#FFF3B0" opacity="0.85"/>
    </g>
    <rect x="42" y="88" width="136" height="32" rx="6" fill="#1B1F3B"/>
    <circle cx="80" cy="102" r="10" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.4"/>
    <circle cx="102" cy="98" r="12" fill="#FFE047" stroke="#1B1F3B" stroke-width="2.4"/>
    <circle cx="124" cy="99" r="11" fill="#FFC700" stroke="#1B1F3B" stroke-width="2.4"/>
    <circle cx="142" cy="103" r="9" fill="#FFE047" stroke="#1B1F3B" stroke-width="2.4"/>
    <g class="chest-body">
      <path d="M36 98 H184 L176 164 C175 170 170 174 164 174 H56 C50 174 45 170 44 164 L36 98 Z"
            fill="${accentColor}" stroke="#1B1F3B" stroke-width="3.6" stroke-linejoin="round"/>
      <path d="M46 106 H174 L168 160 H52 L46 106 Z" fill="rgba(255,255,255,0.12)"/>
      <path d="M56 98 H74 L70 174 H54 L56 98 Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="3"/>
      <path d="M146 98 H164 L166 174 H150 L146 98 Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="3"/>
      <rect x="32" y="92" width="156" height="14" rx="6" fill="#FFC700" stroke="#1B1F3B" stroke-width="3.4"/>
      <circle cx="63" cy="160" r="3" fill="#1B1F3B"/>
      <circle cx="157" cy="160" r="3" fill="#1B1F3B"/>
      <rect x="86" y="104" width="48" height="44" rx="14" fill="#FFE047" stroke="#1B1F3B" stroke-width="3.2"/>
      ${emblems[emblemType] || emblems.atom}
    </g>
    <g class="chest-lid">
      <path d="M36 92 C38 56 62 42 110 42 C158 42 182 56 184 92 Z"
            fill="${accentColor}" stroke="#1B1F3B" stroke-width="3.6" stroke-linejoin="round"/>
      <path d="M62 56 C78 50 94 49 116 49" stroke="rgba(255,255,255,0.45)" stroke-width="5" stroke-linecap="round"/>
      <path d="M56 92 C58 63 64 50 74 46 L86 44 C78 52 74 68 74 92 Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="3"/>
      <path d="M164 92 C162 63 156 50 146 46 L134 44 C142 52 146 68 146 92 Z" fill="#FFC700" stroke="#1B1F3B" stroke-width="3"/>
      <rect x="30" y="82" width="160" height="14" rx="7" fill="#FFE047" stroke="#1B1F3B" stroke-width="3.4"/>
      <rect x="96" y="76" width="28" height="24" rx="8" fill="#FFC700" stroke="#1B1F3B" stroke-width="3.2"/>
      <circle cx="110" cy="88" r="4.5" fill="#1B1F3B"/>
    </g>
  </svg>`;
}

export function createConfettiEngine(canvasEl) {
  if (!canvasEl || typeof window === 'undefined') {
    return { burst() {}, shower() {}, destroy() {} };
  }
  const ctx = canvasEl.getContext('2d');
  if (!ctx) {
    return { burst() {}, shower() {}, destroy() {} };
  }

  let particles = [];
  let rafId = null;
  let destroyed = false;
  const COLORS = ['#FFC700', '#FF4D5A', '#1D70F2', '#10B968', '#3F37C9', '#FFFFFF'];

  function isReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function resize() {
    if (destroyed) return;
    const dpr = window.devicePixelRatio || 1;
    canvasEl.width = window.innerWidth * dpr;
    canvasEl.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', resize);
  resize();

  function loop() {
    if (destroyed) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.vx *= 0.99;
      p.rot += p.vRot;
      p.life -= p.decay;
      if (p.life <= 0 || p.y > window.innerHeight + 40) {
        particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.4);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#1B1F3B';
      ctx.lineWidth = 1.6;
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.strokeRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    if (particles.length > 0) {
      rafId = window.requestAnimationFrame(loop);
    } else {
      rafId = null;
    }
  }

  function burst(x = window.innerWidth / 2, y = window.innerHeight * 0.45, count = 65) {
    if (destroyed || isReducedMotion()) return;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 11;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 5,
        size: 7 + Math.random() * 7,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        shape: Math.random() > 0.35 ? 'rect' : 'circle',
        life: 1,
        decay: 0.009 + Math.random() * 0.008,
      });
    }
    if (!rafId) loop();
  }

  function shower(count = 90) {
    if (destroyed || isReducedMotion()) return;
    for (let i = 0; i < count; i += 1) {
      particles.push({
        x: Math.random() * window.innerWidth,
        y: -20 - Math.random() * 240,
        vx: (Math.random() - 0.5) * 3,
        vy: 3 + Math.random() * 4.5,
        size: 7 + Math.random() * 8,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        shape: Math.random() > 0.35 ? 'rect' : 'circle',
        life: 1,
        decay: 0.005 + Math.random() * 0.004,
      });
    }
    if (!rafId) loop();
  }

  function destroy() {
    destroyed = true;
    window.removeEventListener('resize', resize);
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    particles = [];
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  }

  return { burst, shower, destroy };
}

export function buildLiveGameStandaloneUrl({ role = '', classId = '', gameId = '', code = '' } = {}) {
  const base =
    typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : 'https://example.com/my-classes.html';
  const url = new URL('./live-game.html', base);
  url.search = '';
  url.hash = '';
  if (role) url.searchParams.set('role', role);
  if (classId) url.searchParams.set('classId', classId);
  if (gameId) url.searchParams.set('gameId', gameId);
  if (code) url.searchParams.set('code', code);
  return typeof window !== 'undefined'
    ? url.toString()
    : `${url.pathname}${url.search}`;
}
