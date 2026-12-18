/**
 * @module server/theme-core/backdrop-generator
 * Generate crisp geometric Win10 Fluent / Win8.1 / Metro SVG backdrops as data URIs.
 * @param {"fluent-grid"|"win8-horizon"|"future-prism"|"christmas-festive"|"bauhaus-blocks"|"mondrian-grid"|"metro-mosaic"|"none"} pattern
 * @param {Record<string, string>} colors
 * @returns {string}
 */
export function generateBackdropDataUri(pattern, colors) {
  if (!pattern || pattern === "none") {
    return "";
  }
  const c1 = colors.tile1 || "#0078D4";
  const c2 = colors.tile2 || "#0099BC";
  const c3 = colors.tile3 || "#2B88D8";
  const c4 = colors.tile4 || "#00B7C3";
  const c5 = colors.tile5 || "#4F6BED";
  const line = colors.borderStrong || "rgba(56, 189, 248, 0.28)";
  const faint = colors.borderSubtle || "rgba(255, 255, 255, 0.09)";

  let svg = "";
  if (pattern === "fluent-grid") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <g stroke="${c1}" stroke-opacity="0.26" stroke-width="1" fill="none">
    <path d="M64 0V256 M128 0V256 M192 0V256 M0 64H256 M0 128H256 M0 192H256"/>
  </g>
  <rect x="0" y="0" width="256" height="256" fill="none" stroke="${c1}" stroke-opacity="0.48" stroke-width="1.25"/>
  <rect x="64" y="64" width="64" height="64" fill="${c1}" fill-opacity="0.34"/>
  <rect x="192" y="192" width="64" height="64" fill="${c2}" fill-opacity="0.28"/>
  <rect x="128" y="0" width="64" height="64" fill="${c3}" fill-opacity="0.18"/>
  <g stroke="${c2}" stroke-opacity="0.42" stroke-width="1.2" fill="none">
    <path d="M0 192 L64 128 M128 192 L192 128 M192 64 L256 0"/>
  </g>
  <g stroke="${c1}" stroke-opacity="0.85" stroke-width="1.4" fill="none">
    <path d="M58 64H70 M64 58V70 M186 192H198 M192 186V198 M122 128H134 M128 122V134"/>
  </g>
  <polygon points="128,123 133,128 128,133 123,128" fill="${c2}" fill-opacity="0.72"/>
</svg>`;
  } else if (pattern === "win8-horizon") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <polygon points="0,0 280,0 160,320 0,320" fill="${c1}" fill-opacity="0.40"/>
  <polygon points="280,0 480,0 480,190 190,320 160,320" fill="${c2}" fill-opacity="0.28"/>
  <g stroke="${c1}" stroke-opacity="0.22" stroke-width="1" fill="none">
    <path d="M120 0V320 M240 0V320 M360 0V320 M0 80H480 M0 160H480 M0 240H480"/>
  </g>
  <line x1="280" y1="0" x2="160" y2="320" stroke="${c2}" stroke-opacity="0.78" stroke-width="2"/>
</svg>`;
  } else if (pattern === "mondrian-grid") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480">
  <rect x="0" y="0" width="140" height="120" fill="${c1}" fill-opacity="0.45"/>
  <rect x="140" y="0" width="200" height="80" fill="none"/>
  <rect x="340" y="0" width="140" height="180" fill="${c2}" fill-opacity="0.42"/>
  <rect x="0" y="120" width="90" height="210" fill="${c3}" fill-opacity="0.34"/>
  <rect x="340" y="180" width="140" height="150" fill="${c4}" fill-opacity="0.32"/>
  <rect x="0" y="330" width="190" height="150" fill="none"/>
  <rect x="190" y="370" width="150" height="110" fill="${c5}" fill-opacity="0.35"/>
  <rect x="340" y="330" width="140" height="150" fill="${c1}" fill-opacity="0.30"/>
  <path d="M140 0V480 M340 0V480 M90 120V330 M190 330V480 M0 120H480 M140 80H340 M0 330H480 M190 370H340 M340 180H480" stroke="${line}" stroke-width="2" fill="none"/>
</svg>`;
  } else if (pattern === "metro-mosaic") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <g stroke="${faint}" stroke-width="1">
    <rect x="8" y="8" width="148" height="72" fill="${c1}" fill-opacity="0.36"/>
    <rect x="164" y="8" width="70" height="72" fill="${c2}" fill-opacity="0.30"/>
    <rect x="242" y="8" width="70" height="72" fill="${c3}" fill-opacity="0.28"/>
    <rect x="8" y="88" width="70" height="72" fill="${c4}" fill-opacity="0.32"/>
    <rect x="86" y="88" width="148" height="148" fill="${c5}" fill-opacity="0.24"/>
    <rect x="242" y="88" width="70" height="72" fill="${c1}" fill-opacity="0.28"/>
    <rect x="8" y="168" width="70" height="68" fill="${c3}" fill-opacity="0.26"/>
    <rect x="242" y="168" width="70" height="68" fill="${c2}" fill-opacity="0.34"/>
    <rect x="8" y="244" width="148" height="68" fill="${c2}" fill-opacity="0.26"/>
    <rect x="164" y="244" width="148" height="68" fill="${c4}" fill-opacity="0.34"/>
  </g>
</svg>`;
  } else if (pattern === "future-prism") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420">
  <defs>
    <linearGradient id="fp-diag" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.72"/>
      <stop offset="52%" stop-color="${c2}" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0.68"/>
    </linearGradient>
    <linearGradient id="fp-rose" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${c4}" stop-opacity="0.60"/>
      <stop offset="55%" stop-color="${c2}" stop-opacity="0.46"/>
      <stop offset="100%" stop-color="${c5}" stop-opacity="0.54"/>
    </linearGradient>
    <radialGradient id="fp-orb" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c3}" stop-opacity="0.58"/>
      <stop offset="60%" stop-color="${c1}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="105" cy="105" r="96" fill="url(#fp-orb)"/>
  <circle cx="315" cy="315" r="88" fill="url(#fp-orb)"/>
  <g stroke="${c1}" stroke-opacity="0.24" stroke-width="1" fill="none">
    <path d="M105 0V420 M210 0V420 M315 0V420 M0 105H420 M0 210H420 M0 315H420"/>
  </g>
  <polygon points="0,0 140,0 70,115 0,70" fill="url(#fp-diag)" fill-opacity="0.58"/>
  <polygon points="210,105 315,105 262,210 158,210" fill="url(#fp-rose)" fill-opacity="0.52"/>
  <polygon points="315,0 420,0 420,105 352,68" fill="${c3}" fill-opacity="0.46"/>
  <polygon points="105,210 210,210 105,315" fill="${c1}" fill-opacity="0.42"/>
  <polygon points="315,245 420,315 315,385 252,315" fill="url(#fp-diag)" fill-opacity="0.52"/>
  <rect x="44" y="256" width="52" height="52" fill="${c5}" fill-opacity="0.38" stroke="${c5}" stroke-opacity="0.65" stroke-width="1.2"/>
  <g stroke="url(#fp-diag)" stroke-width="1.6" fill="none">
    <path d="M0 315 L105 210 L210 210 L315 105 L420 0"/>
    <path d="M0 105 L105 210 M210 420 L315 315 L420 315"/>
    <circle cx="210" cy="210" r="64" stroke-opacity="0.55" stroke-dasharray="10 6"/>
  </g>
  <g fill-opacity="0.88">
    <path d="M105 93 L108 102 L117 105 L108 108 L105 117 L102 108 L93 105 L102 102 Z" fill="${c3}"/>
    <path d="M315 198 L318 207 L327 210 L318 213 L315 222 L312 213 L303 210 L312 207 Z" fill="${c4}"/>
    <circle cx="210" cy="105" r="4" fill="${c1}"/>
    <circle cx="105" cy="315" r="4.5" fill="${c2}"/>
    <circle cx="315" cy="315" r="4" fill="${c5}"/>
  </g>
</svg>`;
  } else if (pattern === "christmas-festive") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420">
  <defs>
    <linearGradient id="cf-ribbon" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.72"/>
      <stop offset="50%" stop-color="${c3}" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0.72"/>
    </linearGradient>
    <linearGradient id="cf-frost" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${c4}" stop-opacity="0.58"/>
      <stop offset="50%" stop-color="${c2}" stop-opacity="0.46"/>
      <stop offset="100%" stop-color="${c5}" stop-opacity="0.54"/>
    </linearGradient>
  </defs>
  <path d="M-20 84 Q 105 24, 210 84 T 440 84" stroke="url(#cf-ribbon)" stroke-width="5" stroke-opacity="0.62" fill="none"/>
  <path d="M-20 336 Q 105 276, 210 336 T 440 336" stroke="url(#cf-frost)" stroke-width="4" stroke-opacity="0.56" fill="none"/>
  <polygon points="88,128 124,186 52,186" fill="${c2}" fill-opacity="0.46"/>
  <polygon points="88,158 134,226 42,226" fill="${c2}" fill-opacity="0.38"/>
  <rect x="81" y="226" width="14" height="16" fill="${c3}" fill-opacity="0.65"/>
  <polygon points="315,200 347,252 283,252" fill="${c2}" fill-opacity="0.42"/>
  <polygon points="315,228 356,288 274,288" fill="${c2}" fill-opacity="0.34"/>
  <rect x="309" y="288" width="12" height="14" fill="${c3}" fill-opacity="0.60"/>
  <g stroke="${c4}" stroke-opacity="0.68" stroke-width="1.6" stroke-linecap="round" fill="none">
    <path d="M210 156V216 M184 171L236 201 M236 171L184 201"/>
    <path d="M203 163L210 169L217 163 M203 209L210 203L217 209 M190 175L198 179L194 187 M230 197L222 193L226 185"/>
    <path d="M352 44V84 M335 54L369 74 M369 54L335 74"/>
    <path d="M58 318V358 M41 328L75 348 M75 328L41 348"/>
  </g>
  <path d="M88 104 L92 116 L104 120 L92 124 L88 136 L84 124 L72 120 L84 116 Z" fill="${c3}" fill-opacity="0.90"/>
  <path d="M315 178 L319 189 L330 193 L319 197 L315 208 L311 197 L300 193 L311 189 Z" fill="${c3}" fill-opacity="0.88"/>
  <path d="M168 46 L171 54 L179 57 L171 60 L168 68 L165 60 L157 57 L165 54 Z" fill="${c3}" fill-opacity="0.82"/>
  <path d="M258 362 L261 370 L269 373 L261 376 L258 384 L255 376 L247 373 L255 370 Z" fill="${c3}" fill-opacity="0.82"/>
  <g fill-opacity="0.72">
    <circle cx="72" cy="196" r="5" fill="${c1}"/>
    <circle cx="104" cy="210" r="4.5" fill="${c3}"/>
    <circle cx="88" cy="176" r="4" fill="${c5}"/>
    <circle cx="300" cy="264" r="4.5" fill="${c1}"/>
    <circle cx="330" cy="274" r="4" fill="${c4}"/>
    <circle cx="144" cy="74" r="5.5" fill="${c1}"/>
    <circle cx="278" cy="70" r="5" fill="${c5}"/>
    <circle cx="152" cy="322" r="5" fill="${c1}"/>
    <circle cx="210" cy="356" r="4.5" fill="${c3}"/>
  </g>
</svg>`;
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="420" viewBox="0 0 560 420">
  <g stroke="${faint}" stroke-width="1.5">
    <rect x="16" y="16" width="160" height="84" fill="${c1}" fill-opacity="0.42"/>
    <rect x="184" y="16" width="84" height="84" fill="${c3}" fill-opacity="0.36"/>
    <rect x="276" y="16" width="172" height="40" fill="${c4}" fill-opacity="0.28"/>
    <rect x="456" y="16" width="88" height="172" fill="${c2}" fill-opacity="0.38"/>
    <rect x="16" y="108" width="76" height="164" fill="${c5}" fill-opacity="0.30"/>
    <rect x="100" y="108" width="168" height="164" fill="none"/>
    <rect x="276" y="64" width="172" height="124" fill="${c1}" fill-opacity="0.18"/>
    <rect x="276" y="196" width="84" height="84" fill="${c2}" fill-opacity="0.32"/>
    <rect x="368" y="196" width="176" height="84" fill="${c3}" fill-opacity="0.26"/>
    <rect x="16" y="280" width="252" height="124" fill="${c4}" fill-opacity="0.30"/>
    <rect x="276" y="288" width="168" height="116" fill="${c5}" fill-opacity="0.28"/>
    <rect x="452" y="288" width="92" height="116" fill="${c1}" fill-opacity="0.36"/>
  </g>
</svg>`;
  }

  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
