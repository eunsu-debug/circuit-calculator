// 아주 작은 PIC16F1xxx 어셈블러 (에뮬레이터 검사와 예제 HEX 만들기용). 문법: "label:", "op a,b", ";" 주석, org/dw/banksel
export function assemble(src, A = {}) {
  const lines = src.split('\n').map(l => l.replace(/;.*/, '').trim()).filter(Boolean);
  const labels = {}, items = []; let pc = 0;
  for (const l of lines) {
    const m = /^(\w+):\s*(.*)$/.exec(l); let rest = l;
    if (m) { labels[m[1]] = pc; rest = m[2]; if (!rest) continue; }
    const [op, ...a] = rest.split(/[\s,]+/).filter(Boolean);
    if (op.toLowerCase() === 'org') { pc = Number(a[0]); continue; }
    items.push({ pc, op: op.toLowerCase(), a }); pc++;
  }
  const val = s => { if (s in labels) return labels[s]; if (s in A) return A[s]; const n = Number(s); if (Number.isNaN(n)) throw new Error('모르는 기호: ' + s); return n; };
  const F = s => val(s) & 0x7F, D = s => (s === undefined || /^f$/i.test(s) || s === '1') ? 0x80 : 0;
  const BY = { subwf: 2, decf: 3, iorwf: 4, andwf: 5, xorwf: 6, addwf: 7, movf: 8, comf: 9, incf: 10, decfsz: 11, rrf: 12, rlf: 13, swapf: 14, incfsz: 15 };
  const B2 = { lslf: 0x35, lsrf: 0x36, asrf: 0x37, subwfb: 0x3B, addwfc: 0x3D };
  const LIT = { movlw: 0x30, retlw: 0x34, iorlw: 0x38, andlw: 0x39, xorlw: 0x3A, sublw: 0x3C, addlw: 0x3E };
  const BIT = { bcf: 0, bsf: 1, btfsc: 2, btfss: 3 };
  const ONE = { nop: 0, reset: 1, return: 8, retfie: 9, callw: 10, brw: 11, option: 0x62, sleep: 0x63, clrwdt: 0x64, clrw: 0x100 };
  const words = new Map();
  for (const { pc, op, a } of items) {
    let w;
    if (op in ONE) w = ONE[op];
    else if (op === 'dw') w = val(a[0]) & 0x3FFF;
    else if (op === 'movwf') w = 0x80 | F(a[0]);
    else if (op === 'clrf') w = 0x180 | F(a[0]);
    else if (op in BY) w = (BY[op] << 8) | D(a[1]) | F(a[0]);
    else if (op in B2) w = (B2[op] << 8) | D(a[1]) | F(a[0]);
    else if (op in LIT) w = (LIT[op] << 8) | (val(a[0]) & 255);
    else if (op in BIT) w = 0x1000 | (BIT[op] << 10) | ((val(a[1]) & 7) << 7) | F(a[0]);
    else if (op === 'call') w = 0x2000 | (val(a[0]) & 0x7FF);
    else if (op === 'goto') w = 0x2800 | (val(a[0]) & 0x7FF);
    else if (op === 'bra') w = 0x3200 | ((val(a[0]) - pc - 1) & 0x1FF);
    else if (op === 'movlb') w = 0x20 | (val(a[0]) & 31);
    else if (op === 'banksel') w = 0x20 | ((val(a[0]) >> 7) & 31);
    else if (op === 'movlp') w = 0x3180 | (val(a[0]) & 0x7F);
    else if (op === 'addfsr') w = 0x3100 | ((val(a[0]) & 1) << 6) | (val(a[1]) & 0x3F);
    else if (op === 'moviw' || op === 'movwi') {
      const s = a.join(''), wi = op === 'movwi' ? 8 : 0; let m;
      if ((m = /^\+\+fsr([01])$/i.exec(s))) w = 0x10 | wi | (m[1] << 2);
      else if ((m = /^--fsr([01])$/i.exec(s))) w = 0x11 | wi | (m[1] << 2);
      else if ((m = /^fsr([01])\+\+$/i.exec(s))) w = 0x12 | wi | (m[1] << 2);
      else if ((m = /^fsr([01])--$/i.exec(s))) w = 0x13 | wi | (m[1] << 2);
      else if ((m = /^(-?\w+)\[fsr([01])\]$/i.exec(s))) w = 0x3F00 | (wi ? 0x80 : 0) | (m[2] << 6) | (val(m[1]) & 0x3F);
      else throw new Error('moviw/movwi: ' + s);
    } else throw new Error('모르는 명령: ' + op);
    words.set(pc, w);
  }
  return { words, labels };
}
export function toHex(words, cfg = {}) {
  const all = new Map(words); for (const k in cfg) all.set(Number(k), cfg[k]);
  const rec = (len, addr, typ, bytes) => { const b = [len, addr >> 8, addr & 255, typ, ...bytes]; const cs = (-b.reduce((s, x) => s + x, 0)) & 255; return ':' + [...b, cs].map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(''); };
  const out = []; let base = -1;
  const addrs = [...all.keys()].sort((a, b) => a - b);
  for (let i = 0; i < addrs.length;) {
    const a0 = addrs[i], ba = a0 * 2, hi = ba >> 16;
    if (hi !== base) { out.push(rec(2, 0, 4, [hi >> 8, hi & 255])); base = hi; }
    const bytes = []; let j = i;
    while (j < addrs.length && addrs[j] === a0 + (j - i) && bytes.length < 16 && ((addrs[j] * 2) >> 16) === hi) { const w = all.get(addrs[j]); bytes.push(w & 255, w >> 8); j++; }
    out.push(rec(bytes.length, ba & 0xFFFF, 0, bytes)); i = j;
  }
  out.push(':00000001FF'); return out.join('\n') + '\n';
}
