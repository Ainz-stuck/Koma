export type StickerCategoryId = 'love' | 'coquette' | 'critters' | 'sparkles' | 'stamps';

export interface StickerCategory {
  id: StickerCategoryId;
  label: string;
  icon: string;
}

export interface StickerDef {
  id: string;
  name: string;
  category: StickerCategoryId;
  svg: string;
  aspect: number; // width / height
}

export const STICKER_CATEGORIES: StickerCategory[] = [
  { id: 'love', label: 'Love', icon: '♥' },
  { id: 'coquette', label: 'Coquette', icon: '✿' },
  { id: 'critters', label: 'Critters', icon: 'ʕ•ᴥ•ʔ' },
  { id: 'sparkles', label: 'Sparkles', icon: '✦' },
  { id: 'stamps', label: 'Stamps', icon: '▣' },
];

function wrapSvg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">${body}</svg>`;
}

export const STICKERS: StickerDef[] = [
  // ─── LOVE (7) ───────────────────────────────────────────────────────────────
  {
    id: 'heart-coral',
    name: 'Coral Heart',
    category: 'love',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<path d="M100 174C100 174 26 125 26 70C26 42 48 24 72 24C86 24 95 31 100 41C105 31 114 24 128 24C152 24 174 42 174 70C174 125 100 174 100 174Z" fill="#E84E3C" stroke="#181512" stroke-width="8" stroke-linejoin="round"/>
       <path d="M56 58C56 46 66 40 76 42" stroke="#FFF6F0" stroke-width="8" stroke-linecap="round"/>
       <circle cx="52" cy="76" r="4.5" fill="#FFF6F0"/>`
    ),
  },
  {
    id: 'double-heart',
    name: 'Double Hearts',
    category: 'love',
    aspect: 1.15,
    svg: wrapSvg(
      230,
      200,
      `<path d="M84 156C84 156 22 115 22 72C22 50 38 35 58 35C70 35 79 41 84 49C89 41 98 35 110 35C130 35 146 50 146 72C146 115 84 156 84 156Z" fill="#F48BA9" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <path d="M148 176C148 176 92 140 92 100C92 80 107 67 125 67C135 67 143 72 148 80C153 72 161 67 171 67C189 67 204 80 204 100C204 140 148 176 148 176Z" fill="#E84E3C" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <path d="M117 92C118 85 124 81 131 82" stroke="#FAF6F0" stroke-width="6" stroke-linecap="round"/>`
    ),
  },
  {
    id: 'pixel-heart',
    name: 'Pixel Heart',
    category: 'love',
    aspect: 1.1,
    svg: wrapSvg(
      220,
      200,
      `<g stroke="#181512" stroke-width="4" stroke-linejoin="miter">
         <path d="M40 28H88V44H104V60H116V44H132V28H180V44H196V92H180V108H164V124H148V140H132V156H116V172H104V156H88V140H72V124H56V108H40V92H24V44H40V28Z" fill="#E84E3C" stroke-width="7"/>
       </g>
       <rect x="48" y="48" width="20" height="20" fill="#FFF4ED"/>
       <rect x="48" y="72" width="12" height="12" fill="#FFF4ED"/>`
    ),
  },
  {
    id: 'lip-print',
    name: 'Lip Print',
    category: 'love',
    aspect: 1.35,
    svg: wrapSvg(
      270,
      200,
      `<path d="M26 98C56 54 96 48 118 68C128 77 142 77 152 68C174 48 214 54 244 98C210 92 174 104 135 104C96 104 60 92 26 98Z" fill="#D93644"/>
       <path d="M36 106C76 102 106 112 135 112C164 112 194 102 234 106C212 152 176 168 135 168C94 168 58 152 36 106Z" fill="#C42535"/>
       <path d="M88 138C104 146 122 148 140 146" stroke="#FFCCD2" stroke-width="7" stroke-linecap="round" opacity="0.75"/>
       <path d="M80 74C88 68 97 67 105 72" stroke="#FFCCD2" stroke-width="5" stroke-linecap="round" opacity="0.65"/>`
    ),
  },
  {
    id: 'love-letter',
    name: 'Love Letter',
    category: 'love',
    aspect: 1.25,
    svg: wrapSvg(
      250,
      200,
      `<rect x="20" y="34" width="210" height="136" rx="14" fill="#FAF6F0" stroke="#181512" stroke-width="7"/>
       <path d="M24 44L125 114L226 44" stroke="#181512" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="M26 164L92 108M224 164L158 108" stroke="#181512" stroke-width="5.5" stroke-linecap="round"/>
       <path d="M125 132C125 132 100 115 100 98C100 88 108 82 116 82C121 82 124 85 125 89C126 85 129 82 134 82C142 82 150 88 150 98C150 115 125 132 125 132Z" fill="#E84E3C" stroke="#181512" stroke-width="5.5" stroke-linejoin="round"/>`
    ),
  },
  {
    id: 'cupid-arrow',
    name: 'Cupid Arrow',
    category: 'love',
    aspect: 1.3,
    svg: wrapSvg(
      260,
      200,
      `<path d="M24 164L224 38" stroke="#C99A4E" stroke-width="8" stroke-linecap="round"/>
       <path d="M224 38L196 36L210 62Z" fill="#C99A4E" stroke="#181512" stroke-width="5" stroke-linejoin="round"/>
       <path d="M22 164L42 138L52 152L22 164ZM22 164L56 156L44 176Z" fill="#F6B4C8" stroke="#181512" stroke-width="4.5" stroke-linejoin="round"/>
       <path d="M130 154C130 154 78 118 78 82C78 62 93 48 110 48C120 48 127 54 130 62C133 54 140 48 150 48C167 48 182 62 182 82C182 118 130 154 130 154Z" fill="#E84E3C" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <path d="M158 80L206 50" stroke="#C99A4E" stroke-width="8" stroke-linecap="round"/>`
    ),
  },
  {
    id: 'heart-spark-charm',
    name: 'Blush Heart Charm',
    category: 'love',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<path d="M100 168C100 168 32 124 32 74C32 48 52 30 74 30C87 30 95 37 100 46C105 37 113 30 126 30C148 30 168 48 168 74C168 124 100 168 100 168Z" fill="#F9B8CB" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <circle cx="77" cy="86" r="6" fill="#181512"/>
       <circle cx="123" cy="86" r="6" fill="#181512"/>
       <ellipse cx="64" cy="99" rx="9" ry="5" fill="#E84E3C" opacity="0.55"/>
       <ellipse cx="136" cy="99" rx="9" ry="5" fill="#E84E3C" opacity="0.55"/>
       <path d="M90 98C94 106 106 106 110 98" stroke="#181512" stroke-width="5.5" stroke-linecap="round"/>`
    ),
  },

  // ─── COQUETTE (7) ───────────────────────────────────────────────────────────
  {
    id: 'ribbon-bow',
    name: 'Satin Ribbon Bow',
    category: 'coquette',
    aspect: 1.25,
    svg: wrapSvg(
      250,
      200,
      `<path d="M108 104C94 136 74 164 56 184L84 176L94 190C106 164 116 138 122 110" fill="#F6AFC5" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M142 104C156 136 176 164 194 184L166 176L156 190C144 164 134 138 128 110" fill="#F6AFC5" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M118 96C88 46 28 38 26 84C24 122 78 122 118 104Z" fill="#F9C6D6" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M132 96C162 46 222 38 224 84C226 122 172 122 132 104Z" fill="#F9C6D6" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M56 84C72 78 90 84 106 94M194 84C178 78 160 84 144 94" stroke="#E07C9C" stroke-width="5" stroke-linecap="round"/>
       <rect x="108" y="82" width="34" height="34" rx="12" fill="#F293B0" stroke="#181512" stroke-width="6.5"/>`
    ),
  },
  {
    id: 'lace-bow',
    name: 'Ivory Lace Bow',
    category: 'coquette',
    aspect: 1.25,
    svg: wrapSvg(
      250,
      200,
      `<path d="M110 102C92 142 74 172 64 186L90 176L104 188C114 160 120 132 124 108" fill="#FAF6F0" stroke="#C99A4E" stroke-width="6" stroke-linejoin="round"/>
       <path d="M140 102C158 142 176 172 186 186L160 176L146 188C136 160 130 132 126 108" fill="#FAF6F0" stroke="#C99A4E" stroke-width="6" stroke-linejoin="round"/>
       <path d="M118 94C84 36 22 44 26 90C30 128 84 124 118 104Z" fill="#FFFDF9" stroke="#C99A4E" stroke-width="6" stroke-dasharray="10 4" stroke-linejoin="round"/>
       <path d="M132 94C166 36 228 44 224 90C220 128 166 124 132 104Z" fill="#FFFDF9" stroke="#C99A4E" stroke-width="6" stroke-dasharray="10 4" stroke-linejoin="round"/>
       <circle cx="125" cy="99" r="17" fill="#FAF6F0" stroke="#C99A4E" stroke-width="6"/>
       <circle cx="125" cy="99" r="6" fill="#E8839B"/>`
    ),
  },
  {
    id: 'cherries',
    name: 'Sweet Cherries',
    category: 'coquette',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<path d="M68 112C76 74 104 46 130 30C124 62 126 94 136 122" stroke="#3F7A4C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="M128 32C150 22 174 30 178 48C156 58 134 52 128 32Z" fill="#63A86E" stroke="#181512" stroke-width="6" stroke-linejoin="round"/>
       <circle cx="64" cy="138" r="34" fill="#DC343B" stroke="#181512" stroke-width="7"/>
       <circle cx="136" cy="144" r="34" fill="#E84E3C" stroke="#181512" stroke-width="7"/>
       <path d="M48 128C50 119 57 115 64 116" stroke="#FFF6F0" stroke-width="6" stroke-linecap="round"/>
       <path d="M120 134C122 125 129 121 136 122" stroke="#FFF6F0" stroke-width="6" stroke-linecap="round"/>`
    ),
  },
  {
    id: 'pearl-heart',
    name: 'Pearl Wreath',
    category: 'coquette',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<g fill="#FFFDF8" stroke="#C99A4E" stroke-width="4">
         <circle cx="100" cy="48" r="11"/><circle cx="76" cy="36" r="11"/><circle cx="52" cy="44" r="11"/>
         <circle cx="38" cy="66" r="11"/><circle cx="40" cy="92" r="11"/><circle cx="54" cy="116" r="11"/>
         <circle cx="74" cy="138" r="11"/><circle cx="100" cy="160" r="12"/><circle cx="126" cy="138" r="11"/>
         <circle cx="146" cy="116" r="11"/><circle cx="160" cy="92" r="11"/><circle cx="162" cy="66" r="11"/>
         <circle cx="148" cy="44" r="11"/><circle cx="124" cy="36" r="11"/>
       </g>`
    ),
  },
  {
    id: 'crown-brass',
    name: 'Brass Crown',
    category: 'coquette',
    aspect: 1.3,
    svg: wrapSvg(
      260,
      200,
      `<path d="M36 156L24 68L82 108L130 42L178 108L236 68L224 156Z" fill="#DFB25E" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <rect x="36" y="144" width="188" height="24" rx="8" fill="#C99A4E" stroke="#181512" stroke-width="7"/>
       <circle cx="24" cy="60" r="10" fill="#FAF6F0" stroke="#181512" stroke-width="5"/>
       <circle cx="130" cy="34" r="12" fill="#E84E3C" stroke="#181512" stroke-width="5"/>
       <circle cx="236" cy="60" r="10" fill="#FAF6F0" stroke="#181512" stroke-width="5"/>
       <circle cx="130" cy="122" r="9" fill="#FAF6F0" stroke="#181512" stroke-width="4.5"/>`
    ),
  },
  {
    id: 'butterfly',
    name: 'Pastel Butterfly',
    category: 'coquette',
    aspect: 1.2,
    svg: wrapSvg(
      240,
      200,
      `<path d="M116 96C86 30 22 26 24 76C26 112 72 114 114 106Z" fill="#F8B4C6" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M124 96C154 30 218 26 216 76C214 112 168 114 126 106Z" fill="#F8B4C6" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M114 110C72 116 44 156 76 172C102 184 116 150 118 118Z" fill="#FCD9A4" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M126 110C168 116 196 156 164 172C138 184 124 150 122 118Z" fill="#FCD9A4" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <rect x="112" y="70" width="16" height="78" rx="8" fill="#181512"/>
       <path d="M116 72C108 52 96 42 86 42M124 72C132 52 144 42 154 42" stroke="#181512" stroke-width="5" stroke-linecap="round"/>
       <circle cx="64" cy="76" r="9" fill="#FAF6F0"/><circle cx="176" cy="76" r="9" fill="#FAF6F0"/>`
    ),
  },
  {
    id: 'strawberry',
    name: 'Sweet Berry',
    category: 'coquette',
    aspect: 0.9,
    svg: wrapSvg(
      180,
      200,
      `<path d="M90 180C56 174 28 122 34 80C38 56 62 46 90 48C118 46 142 56 146 80C152 122 124 174 90 180Z" fill="#EE5561" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <path d="M56 54C64 34 78 44 90 26C102 44 116 34 124 54C112 64 100 54 90 66C80 54 68 64 56 54Z" fill="#63A86E" stroke="#181512" stroke-width="6" stroke-linejoin="round"/>
       <g fill="#FFE8B0">
         <ellipse cx="64" cy="92" rx="4" ry="6"/><ellipse cx="90" cy="86" rx="4" ry="6"/><ellipse cx="116" cy="92" rx="4" ry="6"/>
         <ellipse cx="74" cy="120" rx="4" ry="6"/><ellipse cx="106" cy="120" rx="4" ry="6"/><ellipse cx="90" cy="148" rx="4" ry="6"/>
       </g>`
    ),
  },

  // ─── CRITTERS (7) ───────────────────────────────────────────────────────────
  {
    id: 'bunny',
    name: 'Cream Bunny',
    category: 'critters',
    aspect: 0.85,
    svg: wrapSvg(
      170,
      200,
      `<ellipse cx="58" cy="54" rx="18" ry="44" transform="rotate(-10 58 54)" fill="#FAF6F0" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="58" cy="56" rx="8" ry="26" transform="rotate(-10 58 56)" fill="#F7B7C8"/>
       <ellipse cx="112" cy="54" rx="18" ry="44" transform="rotate(10 112 54)" fill="#FAF6F0" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="112" cy="56" rx="8" ry="26" transform="rotate(10 112 56)" fill="#F7B7C8"/>
       <ellipse cx="85" cy="134" rx="62" ry="52" fill="#FAF6F0" stroke="#181512" stroke-width="6.5"/>
       <circle cx="62" cy="126" r="6" fill="#181512"/><circle cx="108" cy="126" r="6" fill="#181512"/>
       <ellipse cx="48" cy="140" rx="10" ry="6" fill="#F49CB5" opacity="0.7"/>
       <ellipse cx="122" cy="140" rx="10" ry="6" fill="#F49CB5" opacity="0.7"/>
       <path d="M78 138L85 144L92 138M85 144V151" stroke="#181512" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
    ),
  },
  {
    id: 'bear',
    name: 'Cozy Bear',
    category: 'critters',
    aspect: 1.05,
    svg: wrapSvg(
      210,
      200,
      `<circle cx="52" cy="56" r="26" fill="#B87D52" stroke="#181512" stroke-width="6.5"/>
       <circle cx="52" cy="56" r="12" fill="#E9C7A6"/>
       <circle cx="158" cy="56" r="26" fill="#B87D52" stroke="#181512" stroke-width="6.5"/>
       <circle cx="158" cy="56" r="12" fill="#E9C7A6"/>
       <ellipse cx="105" cy="116" rx="68" ry="60" fill="#B87D52" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="105" cy="134" rx="28" ry="22" fill="#FAF0E2"/>
       <circle cx="76" cy="106" r="6.5" fill="#181512"/><circle cx="134" cy="106" r="6.5" fill="#181512"/>
       <ellipse cx="105" cy="124" rx="9" ry="6.5" fill="#181512"/>
       <path d="M96 138C100 144 110 144 114 138" stroke="#181512" stroke-width="5" stroke-linecap="round"/>
       <ellipse cx="62" cy="124" rx="10" ry="6" fill="#E87D7D" opacity="0.55"/>
       <ellipse cx="148" cy="124" rx="10" ry="6" fill="#E87D7D" opacity="0.55"/>`
    ),
  },
  {
    id: 'cat',
    name: 'Studio Kitty',
    category: 'critters',
    aspect: 1.05,
    svg: wrapSvg(
      210,
      200,
      `<path d="M42 106L34 38L84 68C98 64 112 64 126 68L176 38L168 106C174 146 146 174 105 174C64 174 36 146 42 106Z" fill="#FFF8EE" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M46 62L70 74L48 88Z" fill="#F6B2C2"/><path d="M164 62L140 74L162 88Z" fill="#F6B2C2"/>
       <circle cx="76" cy="112" r="6.5" fill="#181512"/><circle cx="134" cy="112" r="6.5" fill="#181512"/>
       <path d="M96 126Q105 135 114 126" stroke="#181512" stroke-width="5" stroke-linecap="round"/>
       <path d="M101 119L105 123L109 119Z" fill="#E86E7A"/>
       <path d="M22 118H50M20 132H48M160 118H188M162 132H190" stroke="#181512" stroke-width="4.5" stroke-linecap="round"/>`
    ),
  },
  {
    id: 'puppy',
    name: 'Mocha Puppy',
    category: 'critters',
    aspect: 1.1,
    svg: wrapSvg(
      220,
      200,
      `<ellipse cx="38" cy="108" rx="22" ry="48" transform="rotate(14 38 108)" fill="#8C5D3C" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="182" cy="108" rx="22" ry="48" transform="rotate(-14 182 108)" fill="#8C5D3C" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="110" cy="110" rx="66" ry="58" fill="#F3DFC6" stroke="#181512" stroke-width="6.5"/>
       <circle cx="80" cy="104" r="18" fill="#B8825A" opacity="0.5"/>
       <circle cx="80" cy="104" r="6.5" fill="#181512"/><circle cx="140" cy="104" r="6.5" fill="#181512"/>
       <ellipse cx="110" cy="120" rx="10" ry="7" fill="#181512"/>
       <path d="M100 134C106 142 114 142 120 134" stroke="#181512" stroke-width="5" stroke-linecap="round"/>
       <path d="M105 138C105 150 115 150 115 138" fill="#EF7A8A" stroke="#181512" stroke-width="4"/>`
    ),
  },
  {
    id: 'frog',
    name: 'Happy Froggy',
    category: 'critters',
    aspect: 1.15,
    svg: wrapSvg(
      230,
      200,
      `<circle cx="68" cy="64" r="28" fill="#89C98E" stroke="#181512" stroke-width="6.5"/>
       <circle cx="162" cy="64" r="28" fill="#89C98E" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="115" cy="120" rx="82" ry="56" fill="#89C98E" stroke="#181512" stroke-width="6.5"/>
       <circle cx="68" cy="64" r="14" fill="#FAF6F0"/><circle cx="68" cy="64" r="7" fill="#181512"/>
       <circle cx="162" cy="64" r="14" fill="#FAF6F0"/><circle cx="162" cy="64" r="7" fill="#181512"/>
       <ellipse cx="64" cy="122" rx="14" ry="8" fill="#F49CB5" opacity="0.75"/>
       <ellipse cx="166" cy="122" rx="14" ry="8" fill="#F49CB5" opacity="0.75"/>
       <path d="M90 124C102 140 128 140 140 124" stroke="#181512" stroke-width="6" stroke-linecap="round"/>`
    ),
  },
  {
    id: 'ghost',
    name: 'Boo Buddy',
    category: 'critters',
    aspect: 0.9,
    svg: wrapSvg(
      180,
      200,
      `<path d="M36 168V94C36 52 60 26 90 26C120 26 144 52 144 94V168C134 158 122 158 112 168C102 178 96 178 90 168C84 158 78 158 68 168C58 178 46 178 36 168Z" fill="#FAF6F0" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <circle cx="72" cy="86" r="7" fill="#181512"/><circle cx="108" cy="86" r="7" fill="#181512"/>
       <ellipse cx="58" cy="100" rx="8" ry="5" fill="#F6A2B5"/>
       <ellipse cx="122" cy="100" rx="8" ry="5" fill="#F6A2B5"/>
       <path d="M90 136C90 136 72 124 72 112C72 105 78 100 84 100C87 100 89 102 90 105C91 102 93 100 96 100C102 100 108 105 108 112C108 124 90 136 90 136Z" fill="#E84E3C" stroke="#181512" stroke-width="4.5"/>`
    ),
  },
  {
    id: 'duck',
    name: 'Sunny Duckling',
    category: 'critters',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<path d="M96 36C92 22 106 20 108 34C116 24 124 32 114 42" stroke="#181512" stroke-width="5.5" stroke-linecap="round"/>
       <ellipse cx="100" cy="116" rx="64" ry="58" fill="#FBE072" stroke="#181512" stroke-width="6.5"/>
       <circle cx="72" cy="102" r="7" fill="#181512"/><circle cx="128" cy="102" r="7" fill="#181512"/>
       <ellipse cx="100" cy="122" rx="22" ry="12" fill="#F28A3C" stroke="#181512" stroke-width="5.5"/>
       <ellipse cx="56" cy="120" rx="10" ry="6" fill="#F48A8A" opacity="0.65"/>
       <ellipse cx="144" cy="120" rx="10" ry="6" fill="#F48A8A" opacity="0.65"/>`
    ),
  },

  // ─── SPARKLES (7) ───────────────────────────────────────────────────────────
  {
    id: 'star-sparkle',
    name: 'Brass Sparkles',
    category: 'sparkles',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<path d="M92 20L106 78L164 92L106 106L92 164L78 106L20 92L78 78Z" fill="#F7D57E" stroke="#181512" stroke-width="6" stroke-linejoin="round"/>
       <path d="M156 120L163 142L185 149L163 156L156 178L149 156L127 149L149 142Z" fill="#FAF6F0" stroke="#181512" stroke-width="5" stroke-linejoin="round"/>
       <path d="M46 138L51 150L63 155L51 160L46 172L41 160L29 155L41 150Z" fill="#E84E3C" stroke="#181512" stroke-width="4.5" stroke-linejoin="round"/>`
    ),
  },
  {
    id: 'halo-rings',
    name: 'Golden Halo',
    category: 'sparkles',
    aspect: 1.6,
    svg: wrapSvg(
      240,
      150,
      `<ellipse cx="120" cy="78" rx="92" ry="28" stroke="#F8D87B" stroke-width="18"/>
       <ellipse cx="120" cy="78" rx="92" ry="28" stroke="#181512" stroke-width="5"/>
       <ellipse cx="120" cy="78" rx="74" ry="18" stroke="#FFF9E6" stroke-width="4" stroke-dasharray="18 12"/>
       <path d="M210 34L215 48L229 53L215 58L210 72L205 58L191 53L205 48Z" fill="#FFFDF5" stroke="#181512" stroke-width="3.5"/>`
    ),
  },
  {
    id: 'rainbow-arch',
    name: 'Pastel Rainbow',
    category: 'sparkles',
    aspect: 1.4,
    svg: wrapSvg(
      252,
      180,
      `<path d="M36 144C36 86 76 44 126 44C176 44 216 86 216 144" stroke="#E86A6A" stroke-width="18" stroke-linecap="round"/>
       <path d="M54 144C54 96 86 62 126 62C166 62 198 96 198 144" stroke="#F7C978" stroke-width="18" stroke-linecap="round"/>
       <path d="M72 144C72 106 96 80 126 80C156 80 180 106 180 144" stroke="#8EC9A6" stroke-width="18" stroke-linecap="round"/>
       <path d="M90 144C90 116 106 98 126 98C146 98 162 116 162 144" stroke="#99B8F5" stroke-width="18" stroke-linecap="round"/>
       <circle cx="48" cy="144" r="20" fill="#FAF6F0" stroke="#181512" stroke-width="5"/>
       <circle cx="72" cy="148" r="16" fill="#FAF6F0" stroke="#181512" stroke-width="5"/>
       <circle cx="204" cy="144" r="20" fill="#FAF6F0" stroke="#181512" stroke-width="5"/>
       <circle cx="180" cy="148" r="16" fill="#FAF6F0" stroke="#181512" stroke-width="5"/>`
    ),
  },
  {
    id: 'crescent-moon',
    name: 'Dreamy Moon',
    category: 'sparkles',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<path d="M126 30C80 34 46 72 50 118C54 162 94 186 138 176C152 172 164 164 172 154C138 160 102 138 98 102C94 70 112 44 136 32C132 30 129 30 126 30Z" fill="#F4CF6D" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <path d="M150 56L156 74L174 80L156 86L150 104L144 86L126 80L144 74Z" fill="#FAF6F0" stroke="#181512" stroke-width="5" stroke-linejoin="round"/>`
    ),
  },
  {
    id: 'lightning-bolt',
    name: 'Flash Bolt',
    category: 'sparkles',
    aspect: 0.78,
    svg: wrapSvg(
      156,
      200,
      `<path d="M98 16L26 112H78L58 184L134 86H82Z" fill="#F8D254" stroke="#181512" stroke-width="7" stroke-linejoin="round"/>
       <path d="M84 44L52 94" stroke="#FFFDF2" stroke-width="6" stroke-linecap="round"/>`
    ),
  },
  {
    id: 'music-notes',
    name: 'Karaoke Notes',
    category: 'sparkles',
    aspect: 1.05,
    svg: wrapSvg(
      210,
      200,
      `<path d="M78 148V52L172 34V130" stroke="#181512" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="M78 76L172 58" stroke="#E84E3C" stroke-width="12" stroke-linecap="round"/>
       <ellipse cx="58" cy="152" rx="26" ry="19" transform="rotate(-18 58 152)" fill="#E84E3C" stroke="#181512" stroke-width="6.5"/>
       <ellipse cx="152" cy="134" rx="26" ry="19" transform="rotate(-18 152 134)" fill="#F48BA9" stroke="#181512" stroke-width="6.5"/>`
    ),
  },
  {
    id: 'daisy-flower',
    name: 'Cream Daisy',
    category: 'sparkles',
    aspect: 1,
    svg: wrapSvg(
      200,
      200,
      `<g fill="#FAF6F0" stroke="#181512" stroke-width="6">
         <ellipse cx="100" cy="44" rx="20" ry="30"/><ellipse cx="100" cy="156" rx="20" ry="30"/>
         <ellipse cx="44" cy="100" rx="30" ry="20"/><ellipse cx="156" cy="100" rx="30" ry="20"/>
         <ellipse cx="60" cy="60" rx="22" ry="28" transform="rotate(-45 60 60)"/>
         <ellipse cx="140" cy="60" rx="22" ry="28" transform="rotate(45 140 60)"/>
         <ellipse cx="60" cy="140" rx="22" ry="28" transform="rotate(45 60 140)"/>
         <ellipse cx="140" cy="140" rx="22" ry="28" transform="rotate(-45 140 140)"/>
       </g>
       <circle cx="100" cy="100" r="28" fill="#F5C44F" stroke="#181512" stroke-width="6"/>`
    ),
  },

  // ─── RETRO STAMPS (7) ───────────────────────────────────────────────────────
  {
    id: 'stamp-soulmates',
    name: 'SOULMATES',
    category: 'stamps',
    aspect: 2.6,
    svg: wrapSvg(
      312,
      120,
      `<rect x="10" y="12" width="292" height="96" rx="20" fill="#FAF6F0" fill-opacity="0.92" stroke="#D93D32" stroke-width="7"/>
       <rect x="20" y="22" width="272" height="76" rx="13" stroke="#D93D32" stroke-width="3" stroke-dasharray="8 6"/>
       <text x="156" y="72" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="36" letter-spacing="4" fill="#D93D32">SOULMATES</text>`
    ),
  },
  {
    id: 'stamp-xoxo',
    name: 'XOXO Stamp',
    category: 'stamps',
    aspect: 2.2,
    svg: wrapSvg(
      264,
      120,
      `<rect x="12" y="14" width="240" height="92" rx="46" fill="#E84E3C" stroke="#181512" stroke-width="7"/>
       <text x="132" y="76" text-anchor="middle" font-family="Arial Black, sans-serif" font-weight="900" font-size="48" letter-spacing="6" fill="#FAF6F0">XOXO</text>`
    ),
  },
  {
    id: 'stamp-date-night',
    name: 'DATE NIGHT',
    category: 'stamps',
    aspect: 2.6,
    svg: wrapSvg(
      312,
      120,
      `<path d="M16 18H296V44C286 44 280 51 280 60C280 69 286 76 296 76V102H16V76C26 76 32 69 32 60C32 51 26 44 16 44Z" fill="#181512" stroke="#C99A4E" stroke-width="6"/>
       <line x1="56" y1="24" x2="56" y2="96" stroke="#C99A4E" stroke-width="2.5" stroke-dasharray="5 5"/>
       <line x1="256" y1="24" x2="256" y2="96" stroke="#C99A4E" stroke-width="2.5" stroke-dasharray="5 5"/>
       <text x="156" y="70" text-anchor="middle" font-family="monospace" font-weight="700" font-size="30" letter-spacing="3" fill="#F4CF6D">DATE NIGHT</text>`
    ),
  },
  {
    id: 'stamp-besties',
    name: 'BESTIES',
    category: 'stamps',
    aspect: 2.5,
    svg: wrapSvg(
      300,
      120,
      `<rect x="12" y="18" width="276" height="84" rx="42" fill="#F9C6D6" stroke="#181512" stroke-width="6.5"/>
       <text x="150" y="71" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="32" letter-spacing="4" fill="#181512">★ BESTIES ★</text>`
    ),
  },
  {
    id: 'stamp-koma-2026',
    name: 'KOMA 2026',
    category: 'stamps',
    aspect: 2.6,
    svg: wrapSvg(
      312,
      120,
      `<rect x="10" y="14" width="292" height="92" rx="14" fill="#FAF6F0" fill-opacity="0.94" stroke="#181512" stroke-width="6.5"/>
       <rect x="20" y="24" width="272" height="72" rx="8" stroke="#C99A4E" stroke-width="3"/>
       <text x="156" y="71" text-anchor="middle" font-family="monospace" font-weight="700" font-size="32" letter-spacing="4" fill="#181512">KOMA • 2026</text>`
    ),
  },
  {
    id: 'stamp-cutie',
    name: 'CUTIE Banner',
    category: 'stamps',
    aspect: 2.4,
    svg: wrapSvg(
      288,
      120,
      `<path d="M16 28H272L254 60L272 92H16L34 60Z" fill="#F8D87B" stroke="#181512" stroke-width="6.5" stroke-linejoin="round"/>
       <text x="144" y="72" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="38" letter-spacing="4" fill="#181512">CUTIE</text>`
    ),
  },
  {
    id: 'polaroid-tag',
    name: 'Mini Polaroid',
    category: 'stamps',
    aspect: 0.88,
    svg: wrapSvg(
      176,
      200,
      `<rect x="12" y="12" width="152" height="176" rx="8" fill="#FAF6F0" stroke="#181512" stroke-width="6"/>
       <rect x="26" y="26" width="124" height="106" rx="3" fill="#231E1B" stroke="#181512" stroke-width="4"/>
       <path d="M88 106C88 106 60 88 60 68C60 57 69 50 78 50C83 50 86 53 88 57C90 53 93 50 98 50C107 50 116 57 116 68C116 88 88 106 88 106Z" fill="#E84E3C"/>
       <text x="88" y="166" text-anchor="middle" font-family="monospace" font-weight="700" font-size="16" letter-spacing="2" fill="#181512">LIVE FILM</text>`
    ),
  },
];

const stickerMap = new Map<string, StickerDef>(STICKERS.map((s) => [s.id, s]));
const dataUrlCache = new Map<string, string>();
const imageCache = new Map<string, HTMLImageElement>();
const inflightLoads = new Map<string, Promise<HTMLImageElement | null>>();

export function getStickerById(id: string): StickerDef | undefined {
  return stickerMap.get(id);
}

export function getStickerDataUrl(sticker: StickerDef): string {
  const cached = dataUrlCache.get(sticker.id);
  if (cached) return cached;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sticker.svg)}`;
  dataUrlCache.set(sticker.id, url);
  return url;
}

export function getCachedStickerImage(id: string): HTMLImageElement | null {
  return imageCache.get(id) ?? null;
}

export function loadStickerImage(id: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);

  const cached = imageCache.get(id);
  if (cached) return Promise.resolve(cached);

  const inflight = inflightLoads.get(id);
  if (inflight) return inflight;

  const def = getStickerById(id);
  if (!def) return Promise.resolve(null);

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      imageCache.set(id, img);
      inflightLoads.delete(id);
      resolve(img);
    };
    img.onerror = () => {
      inflightLoads.delete(id);
      resolve(null);
    };
    img.src = getStickerDataUrl(def);
  });

  inflightLoads.set(id, promise);
  return promise;
}
