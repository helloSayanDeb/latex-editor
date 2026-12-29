/**
 * Generates deterministic, project-specific sample cover SVGs for papers that
 * do not yet have a real compiled full-document PDF preview.
 * Real PDF thumbnails always supersede these placeholders.
 */

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapTitle(name: string, maxChars = 22, maxLines = 3): string[] {
  const clean = (name || 'Untitled paper').trim().replace(/\s+/g, ' ');
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
        return lines;
      }
      current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    } else {
      lines.push(`${word.slice(0, maxChars - 1)}…`);
      if (lines.length === maxLines) return lines;
      current = '';
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : ['Untitled paper'];
}

export function buildSampleCoverSvg(id: string, name: string, subtitle = ''): string {
  const seed = hashSeed(`${id}::${name}`);
  const variant = seed % 4;
  const palettes = [
    { bg: '#fbfaf6', ink: '#26221e', stroke: '#73543b', rule: '#dcd6cb', badge: '#ece6db' },
    { bg: '#f8fafc', ink: '#1e293b', stroke: '#3b6485', rule: '#d7e0ea', badge: '#e6edf4' },
    { bg: '#f7faf8', ink: '#1f2d27', stroke: '#3f735a', rule: '#d4e2db', badge: '#e4eee8' },
    { bg: '#faf8fb', ink: '#2c2333', stroke: '#6d5082', rule: '#e1d9e8', badge: '#eee8f3' },
  ];
  const p = palettes[(seed >>> 4) % palettes.length];
  const tilt = ((seed >>> 8) % 30) - 15;
  const waveAmp = 55 + ((seed >>> 13) % 55);
  const paths: string[] = [];

  if (variant === 0) {
    // Sweeping ribbon lines
    for (let i = 0; i < 20; i++) {
      const y0 = 248 + i * 3.1;
      const c1 = 152 + tilt - i * 4.5 + waveAmp * 0.45;
      const c2 = 342 - tilt + i * 3.2 - waveAmp * 0.35;
      const y1 = 290 - i * 2.2;
      paths.push(`<path d="M40 ${y0.toFixed(1)} C136 ${c1.toFixed(1)} 264 ${c2.toFixed(1)} 360 ${y1.toFixed(1)}"/>`);
    }
  } else if (variant === 1) {
    // Concentric orbital arcs
    const cx = 200 + ((seed >>> 10) % 70) - 35;
    const cy = 278 + ((seed >>> 15) % 24) - 12;
    for (let i = 0; i < 15; i++) {
      const rx = 24 + i * 10.5;
      const ry = 14 + i * 5.6;
      paths.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" transform="rotate(${tilt * 0.6} ${cx} ${cy})"/>`);
    }
  } else if (variant === 2) {
    // Architectural perspective grid
    const horizon = 228 + ((seed >>> 11) % 18);
    const vp = 200 + tilt * 3.5;
    for (let i = 0; i < 11; i++) {
      const x = 36 + i * 32.8;
      paths.push(`<path d="M${x.toFixed(1)} 338 L${vp.toFixed(1)} ${horizon}"/>`);
    }
    for (let j = 0; j < 7; j++) {
      const t = (j + 1) / 7;
      const y = horizon + (338 - horizon) * t * t;
      paths.push(`<path d="M40 ${y.toFixed(1)} H360"/>`);
    }
  } else {
    // Harmonic standing waves
    for (let i = 0; i < 14; i++) {
      const phase = ((seed >>> 9) % 10) * 0.15 + i * 0.18;
      const yBase = 232 + i * 7.2;
      const d: string[] = [];
      for (let x = 40; x <= 360; x += 20) {
        const y = yBase + Math.sin((x - 40) / 56 + phase) * (10 + (i % 4) * 2.5);
        d.push(`${x === 40 ? 'M' : 'L'}${x} ${y.toFixed(1)}`);
      }
      paths.push(`<path d="${d.join(' ')}"/>`);
    }
  }

  const lines = wrapTitle(name, 21, 3);
  const titleFontSize = lines.length === 1 ? 26 : lines.length === 2 ? 23 : 20;
  const titleStartY = lines.length === 1 ? 128 : lines.length === 2 ? 116 : 108;
  const titleNodes = lines
    .map((line, idx) => `<text x="200" y="${titleStartY + idx * (titleFontSize + 7)}" font-size="${titleFontSize}" font-weight="600">${escapeXml(line)}</text>`)
    .join('');
  const safeSub = subtitle ? `<text x="200" y="186" font-size="11" fill="${p.stroke}" letter-spacing="1.2">${escapeXml(subtitle.toUpperCase().slice(0, 32))}</text>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 540" role="img" aria-label="${escapeXml(`${name} — Sample preview`)}">` +
    `<rect width="400" height="540" fill="${p.bg}"/>` +
    `<rect x="18" y="18" width="364" height="504" rx="4" fill="none" stroke="${p.rule}" stroke-width="1"/>` +
    `<g fill="${p.ink}" text-anchor="middle" font-family="Georgia, 'Iowan Old Style', serif">` +
    `<text x="200" y="62" font-size="10" letter-spacing="3" font-family="ui-monospace, monospace" fill="${p.stroke}">VEZQUILL</text>` +
    titleNodes +
    safeSub +
    `</g>` +
    `<g fill="none" stroke="${p.stroke}" stroke-width="0.9" stroke-opacity="0.72">${paths.join('')}</g>` +
    `<path stroke="${p.rule}" stroke-width="4" stroke-linecap="round" d="M44 388h312M44 404h292M44 420h268M44 436h224"/>` +
    `<rect x="122" y="476" width="156" height="24" rx="12" fill="${p.badge}"/>` +
    `<text x="200" y="492" text-anchor="middle" font-size="9.5" font-weight="600" letter-spacing="1.6" font-family="ui-monospace, monospace" fill="${p.stroke}">SAMPLE PREVIEW</text>` +
    `</svg>`;
}

export function buildSampleCoverDataUrl(id: string, name: string, subtitle = ''): string {
  const svg = buildSampleCoverSvg(id, name, subtitle);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function buildSampleArtSvg(id: string, name: string): string {
  const seed = hashSeed(`${id}::${name}::art`);
  const variant = seed % 4;
  const palettes = ['#73543b', '#3b6485', '#3f735a', '#6d5082'];
  const stroke = palettes[(seed >>> 4) % palettes.length];
  const tilt = ((seed >>> 8) % 26) - 13;
  const paths: string[] = [];
  if (variant === 0) {
    for (let i = 0; i < 16; i++) {
      paths.push(`<path d="M12 ${52 + i * 2.2} C95 ${10 + i * 4.1 + tilt} 225 ${118 - i * 3.8 - tilt} 308 ${68 - i * 1.9}"/>`);
    }
  } else if (variant === 1) {
    for (let i = 0; i < 12; i++) {
      paths.push(`<ellipse cx="${160 + tilt}" cy="58" rx="${22 + i * 11}" ry="${10 + i * 4}"/>`);
    }
  } else if (variant === 2) {
    const vp = 160 + tilt * 3;
    for (let i = 0; i < 9; i++) {
      paths.push(`<path d="M${16 + i * 36} 102 L${vp} 18"/>`);
    }
    for (let j = 1; j <= 5; j++) {
      const y = 18 + (84 * j * j) / 25;
      paths.push(`<path d="M16 ${y.toFixed(1)} H304"/>`);
    }
  } else {
    for (let i = 0; i < 11; i++) {
      const pts: string[] = [];
      for (let x = 12; x <= 308; x += 18) {
        const y = 26 + i * 6.4 + Math.sin(x / 38 + i * 0.35 + tilt * 0.1) * 11;
        pts.push(`${x === 12 ? 'M' : 'L'}${x} ${y.toFixed(1)}`);
      }
      paths.push(`<path d="${pts.join(' ')}"/>`);
    }
  }
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 116"><g fill="none" stroke="${stroke}" stroke-width="0.95" stroke-opacity="0.72">${paths.join('')}</g></svg>`)}`;
}
