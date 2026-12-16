const sharp = require('sharp');
const fs = require('fs');
const OUT = process.argv[2];

const BLUE1 = '#1170B8', BLUE2 = '#082F57', GREEN = '#1FA45B', YELLOW = '#F6C445', RED = '#C2262E', NAVY = '#0B4378';

const defs = `
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BLUE1}"/><stop offset="1" stop-color="${BLUE2}"/></linearGradient>
  <radialGradient id="glow" cx="0.5" cy="0.4" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="gold" x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset="0.55" stop-color="#F2B632"/><stop offset="1" stop-color="#C98A12"/></linearGradient>
  <radialGradient id="cloth" cx="0.4" cy="0.35" r="0.85"><stop offset="0" stop-color="#2EC174"/><stop offset="0.6" stop-color="#1A9A54"/><stop offset="1" stop-color="#0F6B3A"/></radialGradient>
  <linearGradient id="frill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A9A54"/><stop offset="1" stop-color="#0F6B3A"/></linearGradient>
</defs>`;

const dia = (cx, cy, h, w, fill) => `<path d="M${cx} ${cy - h} L${cx + w} ${cy} L${cx} ${cy + h} L${cx - w} ${cy} Z" fill="${fill}"/>`;

const BODY = 'M376 418 C262 530 196 704 296 806 C396 884 628 884 728 806 C828 704 762 530 648 418 Z';
const FRILL = 'M384 420 L322 292 Q352 262 392 286 Q430 258 468 284 Q512 252 556 284 Q594 258 632 286 Q672 262 702 292 L640 420 Z';

// Band of Kabyle-style diamonds on the belly.
function band(c) {
  let s = '';
  const xs = [352, 432, 512, 592, 672];
  xs.forEach((x, i) => {
    s += dia(x, 650, 46, 30, i % 2 ? c.b : c.a);
  });
  [0, 1, 2, 3].forEach((i) => { s += dia(392 + i * 80, 650, 18, 12, c.c); });
  // dotted lines above and below
  for (let x = 330; x <= 694; x += 26) {
    s += `<circle cx="${x}" cy="586" r="6" fill="${c.d}"/><circle cx="${x}" cy="714" r="6" fill="${c.d}"/>`;
  }
  return s;
}

const pouchArt = `
  <ellipse cx="512" cy="888" rx="250" ry="26" fill="#000" opacity="0.22"/>
  <!-- coins peeking out -->
  <circle cx="452" cy="262" r="64" fill="url(#gold)" stroke="#9C680C" stroke-opacity="0.5" stroke-width="6"/>
  <circle cx="452" cy="262" r="44" fill="none" stroke="#B57A10" stroke-opacity="0.7" stroke-width="6"/>
  <circle cx="574" cy="246" r="64" fill="url(#gold)" stroke="#9C680C" stroke-opacity="0.5" stroke-width="6"/>
  <circle cx="574" cy="246" r="44" fill="none" stroke="#B57A10" stroke-opacity="0.7" stroke-width="6"/>
  <!-- body -->
  <path d="${BODY}" fill="url(#cloth)"/>
  <path d="${BODY}" fill="none" stroke="#0A4A28" stroke-opacity="0.35" stroke-width="6"/>
  ${band({ a: YELLOW, b: RED, c: '#fff', d: '#FFE08A' })}
  <ellipse cx="420" cy="540" rx="46" ry="90" fill="#fff" opacity="0.10" transform="rotate(18 420 540)"/>
  <!-- gathered opening -->
  <path d="${FRILL}" fill="url(#frill)"/>
  <path d="M430 300 L420 418 M512 292 L512 418 M594 300 L604 418" stroke="#0A4A28" stroke-opacity="0.45" stroke-width="6" fill="none" stroke-linecap="round"/>
  <!-- drawstring -->
  <path d="M372 410 Q512 446 652 410" stroke="url(#gold)" stroke-width="30" fill="none" stroke-linecap="round"/>
  <path d="M372 410 Q512 446 652 410" stroke="#9C680C" stroke-opacity="0.35" stroke-width="30" fill="none" stroke-linecap="round" stroke-dasharray="2 26"/>
  <!-- knot and tassels -->
  <circle cx="632" cy="424" r="24" fill="url(#gold)" stroke="#9C680C" stroke-opacity="0.5" stroke-width="4"/>
  <path d="M624 440 Q596 500 606 560" stroke="url(#gold)" stroke-width="12" fill="none" stroke-linecap="round"/>
  <path d="M640 440 Q668 500 660 548" stroke="url(#gold)" stroke-width="12" fill="none" stroke-linecap="round"/>
  <circle cx="606" cy="570" r="17" fill="${RED}"/><circle cx="660" cy="558" r="17" fill="${RED}"/>
`;

const wrap = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs}${inner}</svg>`;
const group = (scale, dy = 0) => `<g transform="translate(512 ${512 + dy}) scale(${scale}) translate(-512 -${540})">${pouchArt}</g>`;

const full = wrap(`<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>${group(1.0)}`);
const bgOnly = wrap(`<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>`);
const fg = wrap(group(0.74));
const splash = wrap(group(1.0));
const mono = wrap(`
<mask id="m"><rect width="1024" height="1024" fill="#fff"/>
  <g transform="translate(512 512) scale(0.74) translate(-512 -540)">
    <g fill="#000">${band({ a: '#000', b: '#000', c: '#000', d: '#000' })}</g>
    <path d="M372 410 Q512 446 652 410" stroke="#000" stroke-width="34" fill="none" stroke-linecap="round"/>
  </g></mask>
<g mask="url(#m)"><g transform="translate(512 512) scale(0.74) translate(-512 -540)">
  <circle cx="452" cy="262" r="64" fill="#000"/><circle cx="574" cy="246" r="64" fill="#000"/>
  <path d="${BODY}" fill="#000"/><path d="${FRILL}" fill="#000"/>
  <circle cx="632" cy="424" r="24" fill="#000"/><path d="M624 440 Q596 500 606 560" stroke="#000" stroke-width="12" fill="none"/><path d="M640 440 Q668 500 660 548" stroke="#000" stroke-width="12" fill="none"/>
  <circle cx="606" cy="570" r="17" fill="#000"/><circle cx="660" cy="558" r="17" fill="#000"/>
</g></g>`);

(async () => {
  const w = (n, svg, size = 1024) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(`${OUT}/${n}`);
  await w('icon.png', full);
  await w('android-icon-background.png', bgOnly);
  await w('android-icon-foreground.png', fg);
  await w('android-icon-monochrome.png', mono);
  await w('splash-icon.png', splash);
  await w('favicon.png', full, 96);
  console.log('ok');
})();
