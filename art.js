// Procedural "case-study" artwork, drawn to canvas — no external images needed.
export const FONTS = {
  sans: '"Inter Tight", system-ui, sans-serif',
  serif: '"Instrument Serif", Georgia, serif',
  mono: '"Roboto Mono", ui-monospace, monospace',
};

export async function loadFonts() {
  const specs = [
    '800 40px "Inter Tight"', '600 40px "Inter Tight"', '400 40px "Instrument Serif"',
    'italic 400 40px "Instrument Serif"', '500 20px "Roboto Mono"', '400 20px "Inter"',
  ];
  try { await Promise.all(specs.map((s) => document.fonts.load(s))); } catch (e) { /* fall back silently */ }
}

function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function famOf(p) { return p.font === 'serif' ? FONTS.serif : FONTS.sans; }
function weightOf(p) { return p.font === 'serif' ? '400' : '800'; }

function fit(ctx, text, maxW, maxSize, weight, fam, style = '') {
  let s = maxSize;
  ctx.font = `${style} ${weight} ${s}px ${fam}`;
  const m = ctx.measureText(text).width;
  if (m > maxW) s = (s * maxW) / m;
  ctx.font = `${style} ${weight} ${s}px ${fam}`;
  return s;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

export function drawMark(ctx, cx, cy, s, p, color, alt) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const h = s / 2;
  switch (p.shape) {
    case 'arc':
      ctx.beginPath(); ctx.arc(0, h * 0.35, h, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = alt; ctx.beginPath();
      ctx.moveTo(-h * 0.32, h * 0.35); ctx.lineTo(0, -h * 0.55); ctx.lineTo(h * 0.32, h * 0.35); ctx.fill();
      break;
    case 'circle':
      ctx.beginPath(); ctx.arc(0, 0, h, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = alt; ctx.beginPath(); ctx.arc(0, 0, h * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, -h * 0.05, h * 0.3, 0, Math.PI); ctx.fill();
      break;
    case 'bolt':
      ctx.beginPath();
      ctx.moveTo(h * 0.25, -h); ctx.lineTo(-h * 0.6, h * 0.12); ctx.lineTo(-h * 0.02, h * 0.12);
      ctx.lineTo(-h * 0.25, h); ctx.lineTo(h * 0.6, -h * 0.15); ctx.lineTo(h * 0.04, -h * 0.15); ctx.closePath(); ctx.fill();
      break;
    case 'leaf':
      ctx.beginPath(); ctx.moveTo(0, h);
      ctx.quadraticCurveTo(-h * 1.1, 0, 0, -h); ctx.quadraticCurveTo(h * 1.1, 0, 0, h); ctx.fill();
      ctx.strokeStyle = alt; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.moveTo(0, h * 0.85); ctx.lineTo(0, -h * 0.7); ctx.stroke();
      break;
    case 'grid': {
      const c = s / 3;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if ((i + j) % 2 === 0 || (i === 1 && j === 1)) {
          ctx.fillStyle = i === 1 && j === 1 ? alt : color;
          ctx.fillRect(-h + i * c + c * 0.06, -h + j * c + c * 0.06, c * 0.88, c * 0.88);
        }
      }
      break;
    }
    case 'ring':
      ctx.lineWidth = s * 0.14; ctx.beginPath(); ctx.arc(0, 0, h * 0.8, -Math.PI * 0.2, Math.PI * 1.55); ctx.stroke();
      ctx.fillStyle = alt; ctx.beginPath(); ctx.arc(h * 0.65, -h * 0.47, s * 0.11, 0, Math.PI * 2); ctx.fill();
      break;
    case 'wave':
      ctx.lineWidth = s * 0.1;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        for (let x = -h; x <= h; x += s / 40) { const y = k * h * 0.5 + Math.sin((x / h) * Math.PI * 1.5) * h * 0.18; x === -h ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.strokeStyle = k === 0 ? alt : color; ctx.stroke();
      }
      break;
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 - Math.PI / 2; const r = i % 2 ? h * 0.48 : h; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = alt; ctx.beginPath(); ctx.arc(0, 0, h * 0.22, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'drop':
      ctx.beginPath(); ctx.moveTo(0, -h);
      ctx.bezierCurveTo(h * 0.9, -h * 0.1, h * 0.75, h, 0, h); ctx.bezierCurveTo(-h * 0.75, h, -h * 0.9, -h * 0.1, 0, -h); ctx.fill();
      ctx.fillStyle = alt; ctx.beginPath(); ctx.arc(-h * 0.2, h * 0.3, h * 0.18, 0, Math.PI * 2); ctx.fill();
      break;
    case 'triangle':
      ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(h, h * 0.8); ctx.lineTo(-h, h * 0.8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = alt; ctx.beginPath(); ctx.moveTo(0, -h * 0.1); ctx.lineTo(h * 0.42, h * 0.8); ctx.lineTo(-h * 0.42, h * 0.8); ctx.closePath(); ctx.fill();
      break;
    case 'square':
      ctx.fillRect(-h, -h, s * 0.46, s * 0.46); ctx.fillRect(h - s * 0.46, h - s * 0.46, s * 0.46, s * 0.46);
      ctx.fillStyle = alt; ctx.fillRect(h - s * 0.46, -h, s * 0.46, s * 0.46);
      ctx.beginPath(); ctx.arc(-h + s * 0.23, h - s * 0.23, s * 0.23, 0, Math.PI * 2); ctx.fill();
      break;
    case 'quill':
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(0, -h * 1.15); ctx.quadraticCurveTo(h * 0.55, 0, 0, h * 1.15); ctx.quadraticCurveTo(-h * 0.55, 0, 0, -h * 1.15); ctx.fill();
      ctx.strokeStyle = alt; ctx.lineWidth = s * 0.035; ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(0, h * 1.1); ctx.stroke();
      break;
    default:
      ctx.fillRect(-h, -h, s, s);
  }
  ctx.restore();
}

function caption(ctx, text, x, y, size, color, align = 'left') {
  ctx.save();
  ctx.font = `500 ${size}px ${FONTS.mono}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 0.7; ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}

function wordmark(ctx, p, cx, cy, maxW, maxH, color, markColor, markAlt) {
  const fam = famOf(p), wt = weightOf(p);
  const markS = maxH * 0.9;
  const gap = markS * 0.28;
  const size = fit(ctx, p.name, maxW - markS - gap, maxH * (p.font === 'serif' ? 1.25 : 1.05), wt, fam);
  const tw = ctx.measureText(p.name).width;
  const total = markS + gap + tw;
  const x0 = cx - total / 2;
  drawMark(ctx, x0 + markS / 2, cy, markS, p, markColor, markAlt);
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.letterSpacing = p.font === 'serif' ? '0px' : `${-size * 0.04}px`;
  ctx.fillText(p.name, x0 + markS + gap, cy + size * 0.04);
  ctx.letterSpacing = '0px';
}

// variants: 0 wordmark · 1 mark · 2 web · 3 pattern · 4 phones · 5 stationery · 6 type specimen · 7 palette
export function drawTile(ctx, w, h, p, variant, seed = 0) {
  const r = rng(p.name.length * 977 + variant * 131 + seed * 7919 + p.slug.charCodeAt(0));
  const u = Math.min(w, h) / 100;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  switch (variant) {
    case 0: {
      ctx.fillStyle = p.bg; ctx.fillRect(0, 0, w, h);
      wordmark(ctx, p, w / 2, h / 2, w * 0.74, h * 0.2, p.fg, p.accent, p.bg);
      caption(ctx, `${p.cat} — ${p.year}`, u * 5, h - u * 5, u * 3.4, p.fg);
      caption(ctx, 'Identity', w - u * 5, h - u * 5, u * 3.4, p.fg, 'right');
      break;
    }
    case 1: {
      ctx.fillStyle = p.accent; ctx.fillRect(0, 0, w, h);
      drawMark(ctx, w / 2, h / 2, Math.min(w, h) * 0.5, p, p.ink, p.accent === p.fg ? p.alt : p.paper);
      caption(ctx, '01 / Mark', u * 5, u * 8, u * 3.2, p.ink);
      ctx.strokeStyle = p.ink; ctx.globalAlpha = 0.25; ctx.lineWidth = Math.max(1, u * 0.25);
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.36, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case 2: {
      ctx.fillStyle = p.alt; ctx.fillRect(0, 0, w, h);
      const cx = w * 0.08, cy = h * 0.12, cw = w * 0.84, ch = h * 0.95;
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = u * 6; ctx.shadowOffsetY = u * 2;
      rr(ctx, cx, cy, cw, ch, u * 2.2); ctx.fillStyle = p.paper; ctx.fill();
      ctx.shadowColor = 'transparent';
      // browser bar
      ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(cx, cy, cw, u * 5);
      ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx + u * 3 + i * u * 3, cy + u * 2.5, u * 0.9, 0, Math.PI * 2); ctx.fill(); });
      // nav
      drawMark(ctx, cx + u * 6, cy + u * 10, u * 4, p, p.ink, p.paper);
      ctx.fillStyle = p.ink; ctx.globalAlpha = 0.5;
      for (let i = 0; i < 4; i++) ctx.fillRect(cx + cw * 0.42 + i * cw * 0.1, cy + u * 9.4, cw * 0.06, u * 1.2);
      ctx.globalAlpha = 1;
      rr(ctx, cx + cw - u * 16, cy + u * 7.8, u * 12, u * 4.4, u * 2.2); ctx.fillStyle = p.ink; ctx.fill();
      // headline
      const words = p.tagline.split(' ');
      const half = Math.ceil(words.length / 2);
      const l1 = words.slice(0, half).join(' '), l2 = words.slice(half).join(' ');
      const fs = fit(ctx, l1.length > l2.length ? l1 : l2, cw * 0.5, u * 9, p.font === 'serif' ? '400' : '700', famOf(p));
      ctx.fillStyle = p.ink; ctx.textBaseline = 'alphabetic';
      ctx.fillText(l1, cx + u * 6, cy + u * 26); ctx.fillText(l2, cx + u * 6, cy + u * 26 + fs * 1.05);
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < 3; i++) ctx.fillRect(cx + u * 6, cy + u * 26 + fs * 1.05 + u * 6 + i * u * 2.6, cw * (0.36 - i * 0.07), u * 1.1);
      ctx.globalAlpha = 1;
      rr(ctx, cx + u * 6, cy + u * 26 + fs * 1.05 + u * 15, u * 18, u * 5.5, u * 2.75); ctx.fillStyle = p.accent === p.paper ? p.ink : p.accent; ctx.fill();
      // hero image block
      const ix = cx + cw * 0.58, iy = cy + u * 16, iw = cw * 0.36, ih = ch * 0.62;
      rr(ctx, ix, iy, iw, ih, u * 1.5); ctx.fillStyle = p.bg; ctx.fill();
      ctx.save(); rr(ctx, ix, iy, iw, ih, u * 1.5); ctx.clip();
      for (let i = 0; i < 5; i++) drawMark(ctx, ix + r() * iw, iy + r() * ih, u * (6 + r() * 14), p, i % 2 ? p.accent : p.alt, p.bg);
      ctx.restore();
      break;
    }
    case 3: {
      ctx.fillStyle = p.bg; ctx.fillRect(0, 0, w, h);
      const n = 6, m = Math.round(n * (h / w)) || 4;
      const cs = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j <= m; j++) {
        const k = (i + j * 3 + seed) % 4;
        const x = i * cs + cs / 2, y = j * cs + cs / 2;
        if (k === 0) { ctx.fillStyle = p.alt; ctx.fillRect(i * cs, j * cs, cs, cs); }
        ctx.save(); ctx.translate(x, y); ctx.rotate(((i + j) % 4) * Math.PI / 2);
        drawMark(ctx, 0, 0, cs * 0.62, p, k === 1 ? p.fg : p.accent, k === 0 ? p.bg : p.alt);
        ctx.restore();
      }
      break;
    }
    case 4: {
      ctx.fillStyle = p.paper; ctx.fillRect(0, 0, w, h);
      const pw = Math.min(w * 0.28, h * 0.48), ph = pw * 2.05;
      [[-1, -9], [1, 7]].forEach(([side, rot], idx) => {
        ctx.save();
        ctx.translate(w / 2 + side * pw * 0.62, h * 0.58 + idx * u * 6);
        ctx.rotate((rot * Math.PI) / 180);
        ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = u * 7; ctx.shadowOffsetY = u * 3;
        rr(ctx, -pw / 2, -ph / 2, pw, ph, pw * 0.16); ctx.fillStyle = '#121212'; ctx.fill();
        ctx.shadowColor = 'transparent';
        const sx = -pw / 2 + pw * 0.05, sy = -ph / 2 + pw * 0.05, sw = pw * 0.9, sh = ph - pw * 0.1;
        rr(ctx, sx, sy, sw, sh, pw * 0.12); ctx.fillStyle = idx ? p.bg : p.paper; ctx.fill();
        ctx.save(); rr(ctx, sx, sy, sw, sh, pw * 0.12); ctx.clip();
        const txt = idx ? p.fg : p.ink;
        drawMark(ctx, sx + sw * 0.18, sy + sw * 0.28, sw * 0.16, p, idx ? p.accent : p.ink, idx ? p.bg : p.paper);
        ctx.fillStyle = txt;
        fit(ctx, idx ? '+24%' : p.name, sw * 0.76, sw * 0.24, idx ? '700' : weightOf(p), idx ? FONTS.sans : famOf(p));
        ctx.textBaseline = 'alphabetic'; ctx.fillText(idx ? '+24%' : p.name, sx + sw * 0.1, sy + sw * 0.75);
        for (let i = 0; i < 4; i++) {
          rr(ctx, sx + sw * 0.1, sy + sw * (0.95 + i * 0.36), sw * 0.8, sw * 0.27, sw * 0.06);
          ctx.fillStyle = i === 0 ? (idx ? p.accent : p.alt) : (idx ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.07)'); ctx.fill();
        }
        ctx.restore();
        ctx.restore();
      });
      break;
    }
    case 5: {
      ctx.fillStyle = p.ink === p.bg ? '#1d1c1b' : p.ink; ctx.fillRect(0, 0, w, h);
      const cw = Math.min(w * 0.5, h * 0.95), chh = cw * 0.58;
      const cards = [
        { x: w * 0.42, y: h * 0.42, rot: -12, bg: p.paper, front: true },
        { x: w * 0.6, y: h * 0.6, rot: 6, bg: p.accent, front: false },
      ];
      cards.forEach((c) => {
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate((c.rot * Math.PI) / 180);
        ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = u * 8; ctx.shadowOffsetY = u * 4;
        ctx.fillStyle = c.bg; ctx.fillRect(-cw / 2, -chh / 2, cw, chh);
        ctx.shadowColor = 'transparent';
        if (c.front) {
          wordmark(ctx, p, 0, -chh * 0.05, cw * 0.7, chh * 0.2, p.ink, p.ink, p.paper);
          ctx.font = `500 ${cw * 0.03}px ${FONTS.mono}`; ctx.fillStyle = p.ink; ctx.globalAlpha = 0.6;
          ctx.fillText('HELLO@' + p.slug.replace(/[^a-z]/g, '').toUpperCase() + '.CO', -cw * 0.42, chh * 0.38);
          ctx.globalAlpha = 1;
        } else {
          drawMark(ctx, 0, 0, chh * 0.5, p, p.ink, p.accent);
        }
        ctx.restore();
      });
      caption(ctx, 'Stationery', u * 5, h - u * 5, u * 3.2, '#ffffff');
      break;
    }
    case 6: {
      ctx.fillStyle = p.paper; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = p.ink;
      const fam = famOf(p), wt = weightOf(p);
      ctx.font = `${wt} ${h * 0.55}px ${fam}`; ctx.textBaseline = 'alphabetic';
      ctx.fillText('Aa', w * 0.06, h * 0.62);
      ctx.font = `${wt} ${h * 0.07}px ${fam}`;
      ctx.fillText('ABCDEFGHIJKLM', w * 0.55, h * 0.3);
      ctx.fillText('nopqrstuvwxyz', w * 0.55, h * 0.4);
      ctx.fillText('0123456789&!?', w * 0.55, h * 0.5);
      caption(ctx, `Typeface — ${p.font === 'serif' ? 'Display Serif' : 'Grotesk Heavy'}`, w * 0.06, h * 0.85, u * 3, p.ink);
      [p.bg, p.accent, p.alt, p.fg].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(w * 0.55 + i * w * 0.095, h * 0.64, w * 0.08, w * 0.08); });
      break;
    }
    case 7: {
      const cols = [p.bg, p.alt, p.accent, p.paper, p.ink];
      const sw = w / cols.length;
      cols.forEach((c, i) => {
        ctx.fillStyle = c; ctx.fillRect(i * sw, 0, sw + 1, h);
        const light = parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16) > 380;
        caption(ctx, c, i * sw + u * 3, h - u * 5, u * 3, light ? '#111' : '#fff');
      });
      break;
    }
    default: ctx.fillStyle = p.bg; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}
