'use client';

import { Sparkle } from '@phosphor-icons/react';

/* ── Bespoke Monochrome Parisian Café / Twilight Noir Vignettes (Back Strip) ─ */

function NoirVignette({ index }: { index: number }) {
  switch (index) {
    case 0:
      return (
        <svg
          viewBox="0 0 160 120"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="noir-bg-0" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#26221E" />
              <stop offset="60%" stopColor="#3B352F" />
              <stop offset="100%" stopColor="#161311" />
            </linearGradient>
            <radialGradient id="noir-glow-0" cx="50%" cy="34%" r="48%">
              <stop offset="0%" stopColor="#EAE2D4" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#161311" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="160" height="120" fill="url(#noir-bg-0)" />
          {/* Arched Parisian bistro window */}
          <path
            d="M36 120 L36 46 Q80 6 124 46 L124 120 Z"
            fill="#1D1A17"
            stroke="#A89F91"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
          <rect width="160" height="120" fill="url(#noir-glow-0)" />
          {/* Distant Eiffel spire */}
          <path
            d="M80 24 L82.5 52 L89 88 L83.5 88 Q80 74 76.5 88 L71 88 L77.5 52 Z"
            fill="#110F0D"
            opacity="0.72"
          />
          {/* Café string bokeh */}
          <circle cx="52" cy="40" r="2" fill="#F2E7D3" opacity="0.65" />
          <circle cx="68" cy="34" r="1.5" fill="#F2E7D3" opacity="0.55" />
          <circle cx="94" cy="35" r="1.8" fill="#F2E7D3" opacity="0.6" />
          <circle cx="108" cy="42" r="2" fill="#F2E7D3" opacity="0.5" />
          {/* Editorial café silhouette leaning in */}
          <path
            d="M28 120 C30 96 42 86 58 86 C71 86 78 96 80 120 Z"
            fill="#110F0D"
          />
          <ellipse cx="56" cy="68" rx="11.5" ry="13.5" fill="#110F0D" />
          <path
            d="M44 66 C44 54 67 53 68 68 C64 60 50 60 44 66 Z"
            fill="#2B2622"
          />
          <path
            d="M88 120 C91 96 102 88 116 88 C129 88 138 97 141 120 Z"
            fill="#14110F"
          />
          <ellipse cx="112" cy="70" rx="10.5" ry="12.5" fill="#14110F" />
          {/* Rim-light outline */}
          <path
            d="M46 65 Q56 54 66 64"
            fill="none"
            stroke="#EFE7DA"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          <path
            d="M102 68 Q112 57 121 66"
            fill="none"
            stroke="#EFE7DA"
            strokeOpacity="0.35"
            strokeWidth="1.1"
          />
        </svg>
      );

    case 1:
      return (
        <svg
          viewBox="0 0 160 120"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="noir-bg-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1B1815" />
              <stop offset="55%" stopColor="#352F29" />
              <stop offset="100%" stopColor="#12100E" />
            </linearGradient>
            <radialGradient id="noir-spot-1" cx="62%" cy="22%" r="58%">
              <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#12100E" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="160" height="120" fill="url(#noir-bg-1)" />
          <rect width="160" height="120" fill="url(#noir-spot-1)" />
          {/* Soft Parisian rain-glass streaks */}
          <line
            x1="28"
            y1="14"
            x2="28"
            y2="108"
            stroke="#EDE5D8"
            strokeOpacity="0.08"
            strokeWidth="1"
          />
          <line
            x1="132"
            y1="10"
            x2="132"
            y2="104"
            stroke="#EDE5D8"
            strokeOpacity="0.08"
            strokeWidth="1"
          />
          {/* Close-up monochrome profile & espresso cup */}
          <path
            d="M16 120 C22 92 42 82 66 84 C84 85 95 97 98 120 Z"
            fill="#110F0D"
          />
          <ellipse cx="62" cy="60" rx="14" ry="16" fill="#110F0D" />
          <path
            d="M47 58 C48 42 75 40 77 60 C72 49 54 48 47 58 Z"
            fill="#2E2924"
          />
          {/* Cafe table & porcelain cup silhouette */}
          <rect
            x="104"
            y="96"
            width="24"
            height="15"
            rx="4"
            fill="#1D1A17"
            stroke="#D8CFC0"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          <path
            d="M112 91 Q115 84 112 78 M120 91 Q123 85 120 80"
            fill="none"
            stroke="#EAE2D4"
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeLinecap="round"
          />
        </svg>
      );

    case 2:
      return (
        <svg
          viewBox="0 0 160 120"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="noir-bg-2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2A2622" />
              <stop offset="100%" stopColor="#12100E" />
            </linearGradient>
            <radialGradient id="noir-lamp-2" cx="28%" cy="24%" r="50%">
              <stop offset="0%" stopColor="#F4EBD9" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#12100E" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="160" height="120" fill="url(#noir-bg-2)" />
          <rect width="160" height="120" fill="url(#noir-lamp-2)" />
          {/* Streetlight halo */}
          <circle cx="44" cy="28" r="14" fill="#F2E7D3" opacity="0.16" />
          <circle cx="44" cy="28" r="5" fill="#F5EDE0" opacity="0.58" />
          {/* Two trench-coat silhouettes under twilight */}
          <path
            d="M36 120 C39 94 52 84 68 85 C81 86 90 96 92 120 Z"
            fill="#100E0C"
          />
          <circle cx="66" cy="64" r="12" fill="#100E0C" />
          <path
            d="M78 120 C82 95 94 86 109 86 C123 86 132 95 136 120 Z"
            fill="#171411"
          />
          <circle cx="106" cy="66" r="11.5" fill="#171411" />
          {/* Silver edge highlight */}
          <path
            d="M55 60 Q63 51 75 56"
            fill="none"
            stroke="#F2EAE0"
            strokeOpacity="0.48"
            strokeWidth="1.2"
          />
        </svg>
      );

    default:
      return (
        <svg
          viewBox="0 0 160 120"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="noir-bg-3" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#221E1B" />
              <stop offset="50%" stopColor="#3E3832" />
              <stop offset="100%" stopColor="#141210" />
            </linearGradient>
            <radialGradient id="noir-flash-3" cx="50%" cy="46%" r="48%">
              <stop offset="0%" stopColor="#FAF4E8" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#141210" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="160" height="120" fill="url(#noir-bg-3)" />
          <rect width="160" height="120" fill="url(#noir-flash-3)" />
          {/* Velvet drape pleats in noir */}
          <rect x="0" y="0" width="22" height="120" fill="#0F0D0B" opacity="0.45" />
          <rect x="138" y="0" width="22" height="120" fill="#0F0D0B" opacity="0.45" />
          {/* Clinking champagne silhouette */}
          <path
            d="M20 120 C24 94 36 86 52 86 C64 86 73 95 76 120 Z"
            fill="#12100E"
          />
          <circle cx="50" cy="66" r="11.5" fill="#12100E" />
          <path
            d="M84 120 C88 94 99 86 113 86 C126 86 136 95 140 120 Z"
            fill="#12100E"
          />
          <circle cx="111" cy="65" r="11.5" fill="#12100E" />
          <path
            d="M72 78 L80 68 L88 78"
            fill="none"
            stroke="#EFE7D8"
            strokeOpacity="0.6"
            strokeWidth="1.2"
          />
          <circle cx="80" cy="62" r="2.2" fill="#F3D08D" opacity="0.7" />
        </svg>
      );
  }
}

/* ── Bespoke Art-Directed Editorial SVG Split-Scene Portraits (Front Strip) ── */

function EditorialDuoFrame({ index }: { index: number }) {
  switch (index) {
    /* 01: Paris Twilight Dusk · Half-Heart across Center Seam */
    case 0:
      return (
        <svg
          viewBox="0 0 200 150"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="f1-sky-l" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#262E52" />
              <stop offset="48%" stopColor="#7C5668" />
              <stop offset="100%" stopColor="#DF9B78" />
            </linearGradient>
            <linearGradient id="f1-sky-r" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2B3359" />
              <stop offset="50%" stopColor="#885D6D" />
              <stop offset="100%" stopColor="#E6AE87" />
            </linearGradient>
            <radialGradient id="f1-flash" cx="50%" cy="46%" r="52%">
              <stop offset="0%" stopColor="#FFF2DC" stopOpacity="0.46" />
              <stop offset="60%" stopColor="#E9A37C" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#1B1928" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Left & Right split twilight dusk backdrop */}
          <rect x="0" y="0" width="100" height="150" fill="url(#f1-sky-l)" />
          <rect x="100" y="0" width="100" height="150" fill="url(#f1-sky-r)" />

          {/* Continuous arched Parisian dusk window across seam */}
          <path
            d="M36 150 L36 52 Q100 4 164 52 L164 150 Z"
            fill="none"
            stroke="#FFF4E2"
            strokeOpacity="0.24"
            strokeWidth="1.2"
          />
          {/* Warm twilight fairy lights */}
          <circle cx="56" cy="40" r="2.2" fill="#FFE8B5" opacity="0.85" />
          <circle cx="78" cy="30" r="1.8" fill="#FFE8B5" opacity="0.75" />
          <circle cx="122" cy="30" r="1.8" fill="#FFE8B5" opacity="0.75" />
          <circle cx="144" cy="40" r="2.2" fill="#FFE8B5" opacity="0.85" />

          {/* Studio key-light bloom */}
          <rect width="200" height="150" fill="url(#f1-flash)" />

          {/* Left editorial portrait silhouette leaning toward seam */}
          <path
            d="M12 150 C14 114 31 100 54 100 C73 100 84 112 88 150 Z"
            fill="#231917"
          />
          <path
            d="M42 100 C46 108 58 108 62 100"
            fill="#3B2B26"
          />
          {/* Sculpted hair & head (left) */}
          <path
            d="M38 78 C36 55 50 45 64 49 C74 52 77 65 73 79 C72 88 64 96 55 96 C45 96 39 88 38 78 Z"
            fill="#1D1513"
          />
          <ellipse cx="57" cy="74" rx="12.5" ry="15" fill="#2A1F1C" />
          <path
            d="M44 68 C46 53 66 51 71 65 C65 59 51 60 44 68 Z"
            fill="#181210"
          />
          {/* Rim highlight on cheek/hair */}
          <path
            d="M66 56 Q72 64 70 76"
            fill="none"
            stroke="#FCE2C2"
            strokeOpacity="0.6"
            strokeWidth="1.3"
            strokeLinecap="round"
          />

          {/* Right editorial portrait silhouette leaning toward seam */}
          <path
            d="M112 150 C116 112 127 100 146 100 C169 100 186 114 188 150 Z"
            fill="#201716"
          />
          {/* Sculpted wavy hair & head (right) */}
          <path
            d="M126 82 C122 62 128 47 143 47 C159 47 168 62 166 88 C164 98 158 103 151 101 L133 98 C128 94 126 89 126 82 Z"
            fill="#191311"
          />
          <ellipse cx="143" cy="73" rx="12" ry="14.5" fill="#2B201D" />
          <path
            d="M130 66 C134 52 153 51 157 67 C150 58 137 59 130 66 Z"
            fill="#15100E"
          />
          <path
            d="M133 56 Q128 65 130 76"
            fill="none"
            stroke="#FCE2C2"
            strokeOpacity="0.6"
            strokeWidth="1.3"
            strokeLinecap="round"
          />

          {/* Half-heart gesture formed seamlessly across x = 100 */}
          <path
            d="M72 110 C75 94 87 82 99 88"
            fill="none"
            stroke="#231917"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M128 110 C125 94 113 82 101 88"
            fill="none"
            stroke="#201716"
            strokeWidth="7"
            strokeLinecap="round"
          />
          {/* Luminous heart contour highlight at seam */}
          <path
            d="M100 92 C95 83 84 85 84 94 C84 103 100 112 100 112 C100 112 116 103 116 94 C116 85 105 83 100 92 Z"
            fill="none"
            stroke="#FFF4E0"
            strokeOpacity="0.88"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Vector four-point sparkle accents */}
          <path
            d="M100 56 L101.8 61.2 L107 63 L101.8 64.8 L100 70 L98.2 64.8 L93 63 L98.2 61.2 Z"
            fill="#FFE6B5"
            opacity="0.92"
          />
          <path
            d="M174 28 L175.1 31.2 L178.3 32.3 L175.1 33.4 L174 36.6 L172.9 33.4 L169.7 32.3 L172.9 31.2 Z"
            fill="#FFF6E8"
            opacity="0.82"
          />
        </svg>
      );

    /* 02: Seoul Pastel Life4Cuts · Peace Sign + Satin Ribbon Bow */
    case 1:
      return (
        <svg
          viewBox="0 0 200 150"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="f2-sky-l" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#C9DEFA" />
              <stop offset="56%" stopColor="#E6ECF9" />
              <stop offset="100%" stopColor="#F9DFEA" />
            </linearGradient>
            <linearGradient id="f2-sky-r" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D3E4FA" />
              <stop offset="52%" stopColor="#F3E5F2" />
              <stop offset="100%" stopColor="#FADCE7" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="100" height="150" fill="url(#f2-sky-l)" />
          <rect x="100" y="0" width="100" height="150" fill="url(#f2-sky-r)" />

          {/* Soft Seoul cloud bank */}
          <g fill="#FFFFFF" opacity="0.72">
            <circle cx="30" cy="36" r="14" />
            <circle cx="46" cy="33" r="18" />
            <circle cx="64" cy="39" r="13" />
            <circle cx="144" cy="30" r="15" />
            <circle cx="164" cy="27" r="19" />
            <circle cx="182" cy="35" r="13" />
          </g>

          {/* Left silhouette with raised V peace-sign hand */}
          <path
            d="M14 150 C17 116 32 102 54 102 C74 102 86 114 90 150 Z"
            fill="#34303B"
          />
          <ellipse cx="52" cy="74" rx="13" ry="15" fill="#2B2732" />
          <path
            d="M38 72 C38 54 66 53 67 74 C60 64 46 64 38 72 Z"
            fill="#1F1C25"
          />
          {/* Peace sign fingers */}
          <g stroke="#2B2732" strokeWidth="4.2" strokeLinecap="round">
            <line x1="78" y1="98" x2="73" y2="79" />
            <line x1="81" y1="98" x2="88" y2="80" />
          </g>
          <circle cx="79" cy="101" r="6" fill="#2B2732" />

          {/* Right silhouette tilted playfully with tiny vector bow */}
          <path
            d="M110 150 C114 114 128 102 149 102 C170 102 184 115 188 150 Z"
            fill="#3D3442"
          />
          <path
            d="M132 82 C130 60 140 49 154 50 C168 51 175 65 172 90 L132 90 Z"
            fill="#27212C"
          />
          <ellipse cx="150" cy="74" rx="12.5" ry="14.5" fill="#322B38" />

          {/* Tiny editorial vector satin ribbon bow in coral-rose */}
          <g transform="translate(164, 52) rotate(14)">
            <path
              d="M0 0 C-7 -5 -12 -2 -10 3 C-8 7 -3 5 0 1 C3 5 8 7 10 3 C12 -2 7 -5 0 0 Z"
              fill="#D94B38"
            />
            <path
              d="M-1 2 L-5 10 M1 2 L5 10"
              stroke="#D94B38"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="0" cy="1" r="2" fill="#FDFBF7" />
          </g>

          {/* Champagne four-point sparkles */}
          <path
            d="M84 52 L85.5 56.5 L90 58 L85.5 59.5 L84 64 L82.5 59.5 L78 58 L82.5 56.5 Z"
            fill="#C69B52"
          />
          <path
            d="M122 44 L123 47 L126 48 L123 49 L122 52 L121 49 L118 48 L121 47 Z"
            fill="#D94B38"
            opacity="0.75"
          />
        </svg>
      );

    /* 03: Golden Hour Cinema · Warm Backlit Whisper */
    case 2:
      return (
        <svg
          viewBox="0 0 200 150"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="f3-gold-l" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F0D09E" />
              <stop offset="52%" stopColor="#D79464" />
              <stop offset="100%" stopColor="#7C4430" />
            </linearGradient>
            <linearGradient id="f3-gold-r" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F4D8AA" />
              <stop offset="54%" stopColor="#CC875B" />
              <stop offset="100%" stopColor="#6D3B2A" />
            </linearGradient>
            <radialGradient id="f3-sun" cx="50%" cy="32%" r="54%">
              <stop offset="0%" stopColor="#FFF7E2" stopOpacity="0.65" />
              <stop offset="55%" stopColor="#E6AE67" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#4B261B" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect x="0" y="0" width="100" height="150" fill="url(#f3-gold-l)" />
          <rect x="100" y="0" width="100" height="150" fill="url(#f3-gold-r)" />
          <rect width="200" height="150" fill="url(#f3-sun)" />

          {/* Diagonal golden-hour venetian light shafts */}
          <polygon
            points="0,18 200,0 200,26 0,48"
            fill="#FFF6E2"
            opacity="0.14"
          />
          <polygon
            points="0,68 200,44 200,66 0,94"
            fill="#FFF6E2"
            opacity="0.09"
          />

          {/* Left silhouette leaning close toward seam */}
          <path
            d="M16 150 C20 112 38 98 64 98 C82 98 92 110 96 150 Z"
            fill="#2A1B16"
          />
          <ellipse cx="64" cy="70" rx="13" ry="15.5" fill="#231612" />
          <path
            d="M50 66 C52 50 74 49 78 68 C71 58 57 59 50 66 Z"
            fill="#180F0C"
          />
          {/* Golden key-light rim */}
          <path
            d="M73 56 Q79 66 76 78"
            fill="none"
            stroke="#FFF0C8"
            strokeOpacity="0.72"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Right silhouette leaning in listening */}
          <path
            d="M106 150 C110 112 122 100 144 100 C167 100 182 114 186 150 Z"
            fill="#261814"
          />
          <path
            d="M124 84 C122 60 132 48 147 49 C161 50 168 65 166 94 L124 94 Z"
            fill="#1C120F"
          />
          <ellipse cx="141" cy="72" rx="12.5" ry="15" fill="#251713" />
          <path
            d="M131 58 Q126 67 129 79"
            fill="none"
            stroke="#FFF0C8"
            strokeOpacity="0.7"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Subtle warm lens flare arc */}
          <circle
            cx="100"
            cy="42"
            r="16"
            fill="none"
            stroke="#FFF5DC"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
        </svg>
      );

    /* 04: Velvet Rose Flash · Cheers Pose with Champagne Coupes */
    default:
      return (
        <svg
          viewBox="0 0 200 150"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="f4-velvet-l" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6B2530" />
              <stop offset="56%" stopColor="#9E484B" />
              <stop offset="100%" stopColor="#D78E75" />
            </linearGradient>
            <linearGradient id="f4-velvet-r" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5D202A" />
              <stop offset="55%" stopColor="#954745" />
              <stop offset="100%" stopColor="#DF9F78" />
            </linearGradient>
            <radialGradient id="f4-flash" cx="50%" cy="54%" r="48%">
              <stop offset="0%" stopColor="#FFF4DC" stopOpacity="0.54" />
              <stop offset="65%" stopColor="#E6AE75" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#2A0E14" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect x="0" y="0" width="100" height="150" fill="url(#f4-velvet-l)" />
          <rect x="100" y="0" width="100" height="150" fill="url(#f4-velvet-r)" />

          {/* Subtle velvet curtain pleats */}
          <rect x="0" y="0" width="18" height="150" fill="#2A0C12" opacity="0.32" />
          <rect x="182" y="0" width="18" height="150" fill="#2A0C12" opacity="0.32" />
          <rect width="200" height="150" fill="url(#f4-flash)" />

          {/* Left celebratory silhouette */}
          <path
            d="M10 150 C14 115 28 102 48 102 C64 102 74 114 78 150 Z"
            fill="#1D1213"
          />
          <ellipse cx="48" cy="72" rx="12.5" ry="14.5" fill="#241617" />
          <path
            d="M35 68 C37 53 58 52 61 67 C54 60 42 60 35 68 Z"
            fill="#160D0E"
          />

          {/* Right celebratory silhouette */}
          <path
            d="M122 150 C126 114 136 102 152 102 C172 102 186 115 190 150 Z"
            fill="#1D1213"
          />
          <ellipse cx="152" cy="72" rx="12.5" ry="14.5" fill="#241617" />
          <path
            d="M139 67 C142 52 163 53 165 68 C158 60 146 60 139 67 Z"
            fill="#160D0E"
          />

          {/* Two champagne coupes clinking cleanly at the center seam */}
          <g stroke="#FFF4DE" strokeWidth="1.4" fill="none" strokeLinecap="round">
            {/* Left glass */}
            <path d="M77 83 L95 79 Q92 91 84 91 Q77 91 77 83 Z" fill="#F3D08D" fillOpacity="0.42" />
            <line x1="85" y1="91" x2="82" y2="112" />
            <line x1="77" y1="112" x2="87" y2="112" />
            {/* Right glass */}
            <path d="M123 83 L105 79 Q108 91 116 91 Q123 91 123 83 Z" fill="#F3D08D" fillOpacity="0.42" />
            <line x1="115" y1="91" x2="118" y2="112" />
            <line x1="113" y1="112" x2="123" y2="112" />
          </g>

          {/* Clink starburst */}
          <path
            d="M100 58 L101.6 63.4 L107 65 L101.6 66.6 L100 72 L98.4 66.6 L93 65 L98.4 63.4 Z"
            fill="#FFF5DF"
          />
          <circle cx="91" cy="57" r="1.6" fill="#F3D08D" opacity="0.85" />
          <circle cx="110" cy="56" r="1.4" fill="#F3D08D" opacity="0.8" />
        </svg>
      );
  }
}

const STRIP_FRAMES = [
  { num: '01', code: '01A', note: 'half-heart', badge: 'DUO' },
  { num: '02', code: '02A', note: 'peace + wink', badge: null },
  { num: '03', code: '03A', note: 'golden hour', badge: null },
  { num: '04', code: '04A', note: 'cheers!', badge: null },
] as const;

export function HeroStripShowcase() {
  return (
    <div className="relative mx-auto flex w-full max-w-[300px] flex-col items-center justify-center pt-4 md:max-w-none md:py-6">
      {/* Soft warm champagne & terracotta ambient studio aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-[radial-gradient(circle_at_52%_48%,rgba(198,155,82,0.22),rgba(217,75,56,0.07)_50%,transparent_72%)]"
      />

      <div className="relative flex w-full items-center justify-center md:min-h-[500px]">
        {/* ── BACK STRIP: Archival 35mm Noir Sprocket Strip (Desktop Z-Axis Cascade) ── */}
        <div
          aria-hidden="true"
          className="hidden md:block md:w-[196px] md:-rotate-6 md:translate-x-7 md:translate-y-4 md:hover:-rotate-[8deg] transition-transform duration-700 ease-spring rounded-[10px] bg-[#141210] p-2.5 ring-1 ring-ivory/10 shadow-[0_30px_68px_-26px_rgba(22,19,17,0.38),0_8px_24px_-12px_rgba(22,19,17,0.18)]"
        >
          <div className="flex gap-1.5">
            {/* Left 35mm sprocket rail */}
            <div className="flex flex-col justify-between py-1">
              {Array.from({ length: 11 }).map((_, idx) => (
                <span
                  key={idx}
                  className="h-2.5 w-1.5 rounded-[2px] bg-[#ECE6DA]/90 shadow-[inset_0_0.5px_1px_rgba(20,18,16,0.5)]"
                />
              ))}
            </div>

            {/* Noir film frames */}
            <div className="flex-1 space-y-1.5">
              {STRIP_FRAMES.map((frame, i) => (
                <div
                  key={frame.code}
                  className="relative aspect-[4/3] overflow-hidden rounded-[2px] bg-[#1D1A17] ring-1 ring-ivory/[0.08]"
                >
                  <NoirVignette index={i} />
                  <span className="absolute right-1.5 bottom-1 font-mono text-[8px] font-semibold tracking-[0.14em] text-[#E9B96E]">
                    {frame.code}
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between pt-1.5 font-mono text-[7.5px] tracking-[0.22em] text-[#E9B96E]/85 uppercase">
                <span>KOMA 400</span>
                <span>NOIR</span>
              </div>
            </div>

            {/* Right 35mm sprocket rail */}
            <div className="flex flex-col justify-between py-1">
              {Array.from({ length: 11 }).map((_, idx) => (
                <span
                  key={idx}
                  className="h-2.5 w-1.5 rounded-[2px] bg-[#ECE6DA]/90 shadow-[inset_0_0.5px_1px_rgba(20,18,16,0.5)]"
                />
              ))}
            </div>
          </div>
        </div>

        {/* ── FRONT STRIP: Tactile Editorial Ivory Classic 4-Cut Duo Strip ── */}
        <div className="relative z-10 w-full max-w-[264px] md:w-[244px] md:max-w-none md:rotate-2 md:hover:rotate-0 transition-transform duration-700 ease-spring rounded-[10px] bg-[#FDFBF7] p-3.5 ring-1 ring-ink/[0.09] shadow-[inset_0_1px_1px_rgba(255,255,255,0.95),0_32px_72px_-26px_rgba(22,19,17,0.22),0_8px_24px_-10px_rgba(22,19,17,0.08)]">
          {/* Brushed Champagne-Brass Binder Clip */}
          <div
            aria-hidden="true"
            className="mx-auto -mt-6 mb-3 flex flex-col items-center"
          >
            {/* Wire handle loop */}
            <div className="h-2.5 w-7 rounded-t-full border border-b-0 border-brass/75 bg-transparent" />
            {/* Machined brass clamp bar */}
            <div className="flex h-4 w-14 items-center justify-center rounded-full bg-gradient-to-r from-[#A97C36] via-[#E2C282] to-[#B7883E] ring-1 ring-ink/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_6px_14px_-6px_rgba(22,19,17,0.28)]">
              <span className="h-[2px] w-7 rounded-full bg-ivory/65" />
            </div>
          </div>

          {/* 4 Art-Directed Split-Scene Portraits */}
          <div className="space-y-2">
            {STRIP_FRAMES.map((frame, i) => (
              <div
                key={frame.num}
                className="relative aspect-[4/3] overflow-hidden rounded-[3px] bg-darkroom ring-1 ring-ink/[0.08]"
              >
                <EditorialDuoFrame index={i} />

                {/* Fine Center Duo Seam Shimmer */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ivory/40"
                />

                {/* Subtle Editorial Frame Annotations */}
                {frame.badge ? (
                  <span className="absolute top-1.5 right-1.5 rounded-full bg-coral px-2 py-0.5 font-mono text-[8px] font-medium tracking-[0.16em] text-ivory uppercase">
                    {frame.badge}
                  </span>
                ) : null}

                {i === 0 ? (
                  <span className="absolute bottom-1 left-2 font-hand text-[13px] leading-none font-medium text-ivory/95">
                    {frame.note}
                  </span>
                ) : null}

                {i === 1 ? (
                  <span className="absolute bottom-1 right-2 font-hand text-[13px] leading-none font-medium text-ink/75">
                    {frame.note}
                  </span>
                ) : null}

                {i === 3 ? (
                  <span className="absolute bottom-1 left-2 font-hand text-[14px] leading-none font-medium text-ivory/95">
                    {frame.note}
                  </span>
                ) : null}
              </div>
            ))}
          </div>

          {/* Archival Strip Footer */}
          <div className="mt-3.5 flex items-baseline justify-between border-t border-ink/[0.09] pt-2.5">
            <span className="font-display text-[13px] font-semibold tracking-[0.04em] text-ink">
              KOMA STUDIO
            </span>
            <span className="font-mono text-[9px] tracking-[0.18em] text-muted uppercase">
              LIVE · 4CUTS
            </span>
          </div>
        </div>
      </div>

      {/* Floating Double-Bezel Brass/Ink Spec Pill (stacked cleanly on mobile, floating on md+) */}
      <div className="mt-5 md:mt-0 md:absolute md:-right-2 md:bottom-5 md:z-20">
        <div className="rounded-full bg-ink/[0.05] p-1 ring-1 ring-ink/[0.07]">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#161311] px-3.5 py-1.5 font-mono text-[10px] font-medium tracking-[0.16em] text-ivory uppercase ring-1 ring-brass/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_16px_32px_-14px_rgba(22,19,17,0.3)]">
            <Sparkle size={12} weight="light" className="text-brass" />
            <span>6-Pick-4 · 300 DPI</span>
          </div>
        </div>
      </div>
    </div>
  );
}
