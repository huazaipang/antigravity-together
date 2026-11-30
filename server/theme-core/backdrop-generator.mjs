/**
 * @module server/theme-core/backdrop-generator
 * Generate crisp geometric Win10 Fluent / Win8.1 / Metro SVG backdrops as data URIs.
 * @param {"fluent-grid"|"win8-horizon"|"bauhaus-blocks"|"mondrian-grid"|"metro-mosaic"|"none"} pattern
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
  <g stroke="${faint}" stroke-width="1" fill="none">
    <path d="M64 0V256 M128 0V256 M192 0V256 M0 64H256 M0 128H256 M0 192H256"/>
  </g>
  <rect x="64" y="64" width="64" height="64" fill="${c1}" fill-opacity="0.09"/>
  <rect x="192" y="192" width="64" height="64" fill="${c2}" fill-opacity="0.07"/>
  <g stroke="${line}" stroke-width="1.2" opacity="0.65">
    <path d="M60 64H68 M64 60V68 M188 192H196 M192 188V196"/>
  </g>
</svg>`;
  } else if (pattern === "win8-horizon") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <polygon points="0,0 280,0 160,320 0,320" fill="${c1}" fill-opacity="0.16"/>
  <polygon points="280,0 480,0 480,190 190,320 160,320" fill="${c2}" fill-opacity="0.11"/>
  <g stroke="${faint}" stroke-width="1" fill="none">
    <path d="M120 0V320 M240 0V320 M360 0V320 M0 80H480 M0 160H480 M0 240H480"/>
  </g>
  <line x1="280" y1="0" x2="160" y2="320" stroke="${line}" stroke-width="1.5" opacity="0.5"/>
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
