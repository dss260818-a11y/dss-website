// dss21.com 메인 세계지도 이미지에서 MORE 버튼(테두리+글자)을 지우는 캔버스 스크립트
const out = (id, v) => { document.getElementById(id).textContent = v; };
const img = new Image();
img.onerror = () => out('log', 'IMGERR');
img.onload = () => {
  try {
    const W = img.width, H = img.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H), p = d.data, log = [];
    const isWhite = (x, y) => { const i = (y * W + x) * 4; return Math.min(p[i], p[i + 1], p[i + 2]) > 150; };

    // 1) 테두리 위치 자동 탐지
    const X0 = 480, X1 = 750, Y0 = 385, Y1 = 450;
    const rows = [], cols = [];
    for (let y = Y0; y < Y1; y++) { let n = 0; for (let x = X0; x < X1; x++) if (isWhite(x, y)) n++; if (n > 150) rows.push(y); }
    for (let x = X0; x < X1; x++) { let n = 0; for (let y = Y0; y < Y1; y++) if (isWhite(x, y)) n++; if (n > 25) cols.push(x); }
    log.push('rows ' + rows.join(','), 'cols ' + cols.join(','));
    const top = Math.min(...rows), bot = Math.max(...rows), left = Math.min(...cols), right = Math.max(...cols);
    const midY = (top + bot) / 2, midX = (left + right) / 2;
    const hTop = rows.filter(y => y < midY), hBot = rows.filter(y => y > midY);
    const vL = cols.filter(x => x < midX), vR = cols.filter(x => x > midX);

    // 2) 테두리 띠: 띠 바깥 양쪽의 깨끗한 픽셀 사이를 직선 보간 (가로 띠는 위↔아래, 세로 띠는 좌↔우)
    //    → 테두리를 가로지르는 노란 호·점선이 끊기거나 번지지 않음
    const PAD = 2;
    const px = (x, y) => { const i = (y * W + x) * 4; return [p[i], p[i + 1], p[i + 2]]; };
    const put = (x, y, v) => { const i = (y * W + x) * 4; p[i] = v[0]; p[i + 1] = v[1]; p[i + 2] = v[2]; p[i + 3] = 255; };
    const lerp = (a, b, t) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t);
    // 띠 가장자리 샘플이 흰 점(점선)에 걸리면 줄무늬가 생기므로, 옆으로 가장 가까운 흰색 아닌 픽셀로 대체
    const whiteish = (v) => Math.min(v[0], v[1], v[2]) > 72;
    const sampleH = (x, y) => { for (let r = 0; r <= 12; r++) for (const s of [x - r, x + r]) { const v = px(s, y); if (!whiteish(v)) return v; } return px(x, y); };
    const sampleV = (x, y) => { for (let r = 0; r <= 12; r++) for (const s of [y - r, y + r]) { const v = px(x, s); if (!whiteish(v)) return v; } return px(x, y); };
    const hBand = (y0, y1) => { const A = [], B = [];
      for (let x = left - PAD - 1; x <= right + PAD + 1; x++) { A.push(sampleH(x, y0 - 1)); B.push(sampleH(x, y1 + 1)); }
      for (let x = left - PAD - 1, j = 0; x <= right + PAD + 1; x++, j++) for (let y = y0; y <= y1; y++) put(x, y, lerp(A[j], B[j], (y - y0 + 1) / (y1 - y0 + 2))); };
    const vBand = (x0, x1) => { const A = [], B = [];
      for (let y = top - PAD - 1; y <= bot + PAD + 1; y++) { A.push(sampleV(x0 - 1, y)); B.push(sampleV(x1 + 1, y)); }
      for (let y = top - PAD - 1, j = 0; y <= bot + PAD + 1; y++, j++) for (let x = x0; x <= x1; x++) put(x, y, lerp(A[j], B[j], (x - x0 + 1) / (x1 - x0 + 2))); };
    hBand(Math.min(...hTop) - PAD, Math.max(...hTop) + PAD);
    hBand(Math.min(...hBot) - PAD, Math.max(...hBot) + PAD);
    vBand(Math.min(...vL) - PAD, Math.max(...vL) + PAD);
    vBand(Math.min(...vR) - PAD, Math.max(...vR) + PAD);

    // 3) MORE 글자: 테두리 안의 밝은 픽셀을 연결 성분으로 묶어 큰 덩어리(글자)만 선택 — 작은 점선 점은 보존
    const M = new Uint8Array(W * H);
    const bright = new Uint8Array(W * H);
    for (let y = top + 4; y < bot - 3; y++) for (let x = left + 4; x < right - 3; x++) {
      const i = (y * W + x) * 4; if (p[i] > 170 && p[i + 1] > 170 && p[i + 2] > 170) bright[y * W + x] = 1;
    }
    const seen = new Uint8Array(W * H); let glyphs = 0, glyphPx = 0;
    for (let k0 = 0; k0 < W * H; k0++) {
      if (!bright[k0] || seen[k0]) continue;
      const comp = [k0]; seen[k0] = 1;
      for (let q = 0; q < comp.length; q++) {
        const k = comp[q], x = k % W, y = (k / W) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const kk = (y + dy) * W + x + dx; if (bright[kk] && !seen[kk]) { seen[kk] = 1; comp.push(kk); } }
      }
      if (comp.length >= 25) { glyphs++; glyphPx += comp.length; for (const k of comp) { const x = k % W, y = (k / W) | 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) M[(y + dy) * W + x + dx] = 1; } }
    }
    log.push('box ' + [left, top, right, bot].join(','), 'glyph components ' + glyphs + ' (' + glyphPx + ' px)');

    // 3) 바깥에서 안쪽으로 한 겹씩 채우기
    let remain = 0; for (let i = 0; i < W * H; i++) remain += M[i];
    log.push('masked px ' + remain);
    const K = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) K[i] = M[i] ? 0 : 1;
    const RX0 = X0 - 10, RX1 = X1 + 10, RY0 = Y0 - 10, RY1 = Y1 + 10;
    let guard = 0;
    while (remain > 0 && guard++ < 500) {
      const fill = [];
      for (let y = RY0; y < RY1; y++) for (let x = RX0; x < RX1; x++) {
        const k = y * W + x; if (K[k]) continue;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const kk = (y + dy) * W + x + dx; if (K[kk]) { const i = kk * 4; r += p[i]; gg += p[i + 1]; b += p[i + 2]; n++; }
        }
        if (n >= 3) fill.push([k, r / n, gg / n, b / n]);
      }
      for (const [k, r, gg, b] of fill) { const i = k * 4; p[i] = r; p[i + 1] = gg; p[i + 2] = b; p[i + 3] = 255; K[k] = 1; remain--; }
    }
    log.push('fill passes ' + guard + ', remaining ' + remain);
    // 4) 채운 부분 평활화 + 미세 노이즈 (주변 질감과 맞춤)
    for (let it = 0; it < 4; it++) for (let y = RY0; y < RY1; y++) for (let x = RX0; x < RX1; x++) {
      const k = y * W + x; if (!M[k]) continue;
      for (let ch = 0; ch < 3; ch++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += p[((y + dy) * W + x + dx) * 4 + ch]; p[k * 4 + ch] = s / 9; }
    }
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < W * H; k++) if (M[k]) { const nz = (rnd() - 0.5) * 6; for (let ch = 0; ch < 3; ch++) p[k * 4 + ch] = Math.max(0, Math.min(255, p[k * 4 + ch] + nz)); }

    g.putImageData(d, 0, 0);
    out('log', log.join(' | '));
    out('png', c.toDataURL('image/png'));
    out('jpg', c.toDataURL('image/jpeg', 0.9));
  } catch (e) { out('log', 'ERR ' + e.stack); }
};
img.src = 'data:image/png;base64,__B64__';
