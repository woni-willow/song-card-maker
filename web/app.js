/* 세이펜 송카드 메이커 - 프런트엔드
 * 레이아웃은 모두 mm 단위의 "페이지 모델"로 계산한 뒤,
 * 같은 모델을 화면 미리보기(DOM), 인쇄(@page), PNG 저장(Canvas)에 그대로 사용합니다.
 * 그래서 화면에서 본 배열과 인쇄물/이미지가 항상 일치합니다.
 */
(() => {
'use strict';

// ---------------------------------------------------------------- 상수
const PAPERS = {
  A4:     { name: 'A4',          size: [210, 297],     desc: '표준 복사용지' },
  A3:     { name: 'A3',          size: [297, 420],     desc: '벽보용 대형 포스터' },
  B5:     { name: 'B5',          size: [176, 250],     desc: '학습지·그림책' },
  B4:     { name: 'B4',          size: [250, 353],     desc: '중대형 벽보 차트' },
  Letter: { name: 'US Letter',   size: [215.9, 279.4], desc: '북미 표준' },
  Square: { name: '정사각 1:1',   size: [250, 250],     desc: '정사각 교구용' },
  A6:     { name: '엽서 A6',      size: [105, 148],     desc: '휴대용 낱장 카드' },
};
const COUNT_PRESETS = [
  { n: 6,  label: '빅 카드' }, { n: 8,  label: '2×4' }, { n: 9,  label: '3×3' }, { n: 12, label: '기본' },
  { n: 15, label: '5×3' },     { n: 16, label: '4×4' }, { n: 20, label: '미니' }, { n: 24, label: '종합' },
];
const COLS_HINT = {
  2: '큼직하고 시원시원한 대형 카드 레이아웃',
  3: '균형감 있는 3단 레이아웃',
  4: '참고 이미지(피토리) 원본 규격',
  5: '한 장에 많은 곡을 담는 콤팩트 와이드 규격',
  6: '한 장에 많은 곡을 담는 콤팩트 와이드 규격',
};
const CARD_SIZES = { s: 45, m: 60, l: 80 };
// 송카드 배경 4종. css = 화면/인쇄용, 같은 값을 PNG(Canvas)에서도 그대로 그림
const BGS = {
  white:   { name: '기본 하얀색', color: '#ffffff' },
  none:    { name: '배경 없음' },
  ivory:   { name: '아이보리',     color: '#fff8ec' },
  apricot: { name: '살구빛',       color: '#ffeee2' },
  butter:  { name: '버터 옐로',    color: '#fff5d1' },
  oatmeal: { name: '오트밀 베이지', color: '#f6eee2' },
  sunrise: { name: '아이보리→살구 그라데이션', grad: ['#fff9ef', '#ffe2d0'] },
  honey:   { name: '버터→복숭아 그라데이션',   grad: ['#fff7d9', '#ffe6d6'] },
};
const BG_CHOICES = Object.keys(BGS); // 사이드바에 보여줄 배경
function bgCss(key) {
  const b = BGS[key] || BGS.white;
  if (b.grad) return `linear-gradient(180deg, ${b.grad[0]}, ${b.grad[1]})`;
  return b.color || 'transparent';
}
const PX_TO_MM = 25.4 / 96;      // 화면 1px = 0.2646mm
const MM_TO_PX = 96 / 25.4;
const SAFE_MM = 5;               // 대부분의 가정용 프린터가 안전하게 찍는 가장자리 여백
const MAX_CELLS = 60;
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

// 제목 글꼴: 고른 글꼴이 이 컴퓨터에 없으면 기본 글꼴로 자연스럽게 대체됨
const famOf = name => (name ? `"${name.replace(/"/g, '')}", ${FONT}` : FONT);
const titleFamily = () => famOf(S.titleFont);
const captionFamily = () => famOf(S.captionFont);

let uid = Date.now();
const newItem = (caption = '', src = '') => ({ id: 'c' + (uid++).toString(36), caption, src });

function defaultState() {
  return {
    version: 1,
    title: '우리 아이 첫 동요',
    subtitle: 'Infant & Toddler',
    titleColor: '#7b2d8e',
    titleFont: '', // 제목·부제목 글꼴 ('' = 기본)
    captionFont: '', // 곡 제목 글꼴 ('' = 기본)
    captionColor: '#333333',
    playAll: { src: '', caption: '전체 듣기' },
    items: Array.from({ length: 12 }, (_, i) => newItem(`노래 ${i + 1}`)),
    cols: 4, gap: 16, paper: 'A4', orient: 'portrait', margin: 8, safeGuide: true,
    showCaptions: true, captionPos: 'top', rounded: true, border: false,
    printMode: 'poster', cardSize: 'm', includePlayAllCard: true, showHole: true,
    exportDpi: 300, cardRatio: 'auto', bg: 'white', borderColor: '#cfcfcf', borderWidth: 0.6,
    // 세이펜/사운드펜 스티커 자리
    stMode: 'none', stShape: 'circle', stPlace: 'inside', stEdge: 'bottom', stAlign: 'end', stCount: 1,
    stGap: 1.5, stDist: 1.5, stShift: 0, stDSaypen: 11, stDSoundpen: 12.7, stGuide: true,
    stLineColor: '#8c8c8c', stLineW: 0.25, stLineStyle: 'dashed',
  };
}

let S = defaultState();
let zoom = null; // null = 화면 맞춤

// ---------------------------------------------------------------- 유틸
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}
function busy(on, text = '처리 중…') {
  $('#busy-text').textContent = text;
  $('#busy').classList.toggle('show', on);
}

const measureCtx = document.createElement('canvas').getContext('2d');
// 주어진 폭에 맞도록 글자 크기(mm)를 줄여서 반환
function fitFont(text, maxMm, widthMm, weight = 600, family = FONT) {
  if (!text) return maxMm;
  measureCtx.font = `${weight} 100px ${family}`;
  const w100 = measureCtx.measureText(text).width; // 100px 기준 폭
  const fit = widthMm / (w100 / 100);
  return Math.max(1.2, Math.min(maxMm, fit * 0.97));
}

function paperDims() {
  let [w, h] = PAPERS[S.paper].size;
  if (S.orient === 'landscape' ? w < h : w > h) [w, h] = [h, w];
  return { W: w, H: h };
}

// ---------------------------------------------------------------- 레이아웃 계산 (mm)
const cropOf = it => ({ fit: it.fit || 'cover', fx: it.fx ?? 0.5, fy: it.fy ?? 0.5, zoom: it.zoom || 1 });

// 모든 곡 제목을 같은 글씨 크기로: 가장 긴 제목이 칸에 들어가는 크기를 전체에 적용
function uniformCaptionSize(list, maxMm, widthMm) {
  let size = maxMm;
  for (const it of list) if (it.caption) size = Math.min(size, fitFont(it.caption, maxMm, widthMm, 600, captionFamily()));
  return size;
}

// ---------------------------------------------------------------- 스티커 자리 (세이펜 / 사운드펜)
const STICKERS = {
  saypen:   { name: '세이펜 오디오렉 스티커', short: '세이펜', key: 'stDSaypen',   presets: [10, 11, 12],  def: 11 },
  soundpen: { name: '사운드펜 오디오 스티커', short: '사운드펜', key: 'stDSoundpen', presets: [12.7, 13, 14], def: 12.7 },
};
const ST_MARGIN = 1; // 스티커 줄의 양 끝 여유 (mm)
const stOn = () => S.stMode !== 'none' && !!STICKERS[S.stMode];
const stDia = () => (stOn() ? +S[STICKERS[S.stMode].key] || STICKERS[S.stMode].def : 0);
// 스티커가 붙는 변: 이미지 안이면 stEdge, 밖이면 위치 자체(top/bottom/left/right)
const stEdge = () => (S.stPlace === 'inside' ? S.stEdge : S.stPlace);
const stHorizontal = () => ['top', 'bottom'].includes(stEdge());
const stWantOf = it => (it && it.stN != null ? it.stN : S.stCount);

// 이미지 밖에 붙일 때 그 방향으로 비워 둘 공간
function stReserve() {
  const r = { top: 0, bottom: 0, left: 0, right: 0 };
  if (!stOn() || S.stPlace === 'inside') return r;
  const d = stDia();
  r[S.stPlace] = (S.stShape === 'half' ? d / 2 : d + S.stDist) + 0.5;
  return r;
}
// 변의 길이(len) 안에 들어가는 스티커 개수 (최대 3개)
function stFit(len) {
  const d = stDia();
  if (!d) return 0;
  return clamp(Math.floor((len - 2 * ST_MARGIN + S.stGap) / (d + S.stGap)), 0, 3);
}
const stNeed = n => n * stDia() + (n - 1) * S.stGap + 2 * ST_MARGIN;

// 이미지별 스티커 개수 ＋/－ (0~3). 기본값과 같아지면 '기본'으로 되돌림
function stStep(idx, delta) {
  const it = itemAt(idx); if (!it) return;
  const v = clamp(stWantOf(it) + delta, 0, 3);
  it.stN = v === S.stCount ? null : v;
  changed();
}

function stickerEls(idx, item, ix, iy, iw, ih, over) {
  if (!stOn()) return [];
  const d = stDia(), half = S.stShape === 'half', edge = stEdge(), inside = S.stPlace === 'inside';
  const horiz = stHorizontal();
  const len = horiz ? iw : ih;
  const want = stWantOf(item), fit = stFit(len);
  if (want > fit && over) over.push({ idx, want, fit, len });
  const n = Math.min(want, fit);
  if (n < 1) return [];
  const total = n * d + (n - 1) * S.stGap;
  let a0 = S.stAlign === 'start' ? ST_MARGIN : S.stAlign === 'center' ? (len - total) / 2 : len - ST_MARGIN - total;
  a0 = clamp(a0 + S.stShift, 0, Math.max(0, len - total));
  const dist = S.stDist;
  const t = half ? d / 2 : d; // 변에 수직인 방향 두께
  // 변에 수직인 위치 + 반달 방향 (반달은 평평한 쪽이 이미지 선에 붙음)
  let p, shape;
  const lo = horiz ? iy : ix, hi = horiz ? iy + ih : ix + iw;
  const towardLo = horiz ? 'up' : 'left', towardHi = horiz ? 'down' : 'right';
  if (edge === 'bottom' || edge === 'right') {
    if (inside) { p = half ? hi - t : hi - dist - t; shape = half ? towardLo : 'circle'; }
    else { p = half ? hi : hi + dist; shape = half ? towardHi : 'circle'; }
  } else {
    if (inside) { p = half ? lo : lo + dist; shape = half ? towardHi : 'circle'; }
    else { p = half ? lo - t : lo - dist - t; shape = half ? towardLo : 'circle'; }
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (horiz ? ix : iy) + a0 + i * (d + S.stGap);
    out.push(horiz
      ? { t: 'sticker', idx, x: a, y: p, w: d, h: t, shape, label: STICKERS[S.stMode].short }
      : { t: 'sticker', idx, x: p, y: a, w: t, h: d, shape, label: STICKERS[S.stMode].short });
  }
  return out;
}

function posterLayout() {
  const { W, H } = paperDims();
  const m = S.margin, g = S.gap * PX_TO_MM;
  const c = S.cols, n = S.items.length, r = Math.max(1, Math.ceil(n / c));
  const capR = S.showCaptions ? 0.17 : 0;
  const availW = W - 2 * m, availH = H - 2 * m;
  const R = stReserve();
  const resX = R.left + R.right, resY = R.top + R.bottom;

  const sW = (availW - (c - 1) * g) / c - resX;   // 이미지 최대 폭
  const rowH = (availH - r * g) / (r + 1) - resY; // 한 줄에서 이미지+제목이 쓸 수 있는 높이 (헤더 줄 + 곡 줄들)
  let iw, ih;                                     // 이미지 폭 / 높이
  if (S.cardRatio === 'square') {
    iw = ih = Math.max(4, Math.min(sW, rowH / (1 + capR)));
  } else {
    // 용지 비율에 맞춤: 남는 공간이 없도록 이미지 비율이 늘거나 줄어듦 (세로 1.6 ~ 가로 0.6 비율 사이)
    iw = Math.max(4, Math.min(sW, rowH / (0.6 + capR)));
    ih = Math.max(4, Math.min(rowH - iw * capR, iw * 1.6));
  }
  const capH = iw * capR;
  const cw = iw + resX;                // 칸 폭
  const cellH = capH + R.top + ih + R.bottom;

  // 남는 공간은 간격으로 조금 나눠 주어 종이 안에서 균형 있게 배치
  const maxExtra = Math.max(g, Math.min(iw, ih) * 0.32);
  const gx = c > 1 ? clamp((availW - c * cw) / (c - 1), g, maxExtra) : 0;
  const gy = clamp((availH - (r + 1) * cellH) / r, g, maxExtra);
  const blockW = c * cw + (c - 1) * gx;
  const blockH = (r + 1) * cellH + r * gy;
  const x0 = m + (availW - blockW) / 2;
  const y0 = m + (availH - blockH) / 2;

  const els = [{ t: 'bg', x: 0, y: 0, w: W, h: H, bg: S.bg }];
  const over = [];
  const radius = S.rounded ? Math.min(iw, ih) * 0.06 : 0;
  const capW = iw + gx * 0.8 + resX;
  const capSize = uniformCaptionSize([...(S.playAll.src ? [S.playAll] : []), ...S.items], capH * 0.58, capW);
  const pushCell = (x, y, item, idx) => {
    const start = els.length;
    const ix = x + R.left;
    const imgY = S.captionPos === 'top' ? y + capH + R.top : y + R.top;
    const capY = S.captionPos === 'top' ? y : imgY + ih + R.bottom;
    if (S.showCaptions) {
      els.push({ t: 'text', role: 'caption', idx, x: ix + iw / 2 - capW / 2, y: capY, w: capW, h: capH,
        text: item.caption, size: capSize, weight: 600, color: S.captionColor, align: 'center', ph: '곡 제목', font: captionFamily() });
    }
    els.push({ t: 'img', idx, x: ix, y: imgY, w: iw, h: ih, src: item.src, crop: cropOf(item), r: radius, border: S.border ? { color: S.borderColor, w: S.borderWidth } : null });
    els.push(...stickerEls(idx, item, ix, imgY, iw, ih, over));
    // 전체 재생 이미지가 없으면 그 칸(이미지·'전체 듣기'·스티커)은 인쇄/PNG에서 빠짐
    if (idx === -1 && !item.src) for (let j = start; j < els.length; j++) els[j].noPrint = true;
  };

  // 헤더: 왼쪽 제목 / 오른쪽 전체 재생
  const titleW = blockW - cw - gx - 2;
  const tf = titleFamily();
  const tSize = fitFont(S.title || '대표 제목', cellH * 0.26, titleW, 800, tf);
  const stSize = Math.min(tSize * 0.42, fitFont(S.subtitle, cellH * 0.11, titleW, 600, tf));
  const hasSub = !!S.subtitle;
  const tBlock = tSize * 1.15 + (hasSub ? stSize * 1.6 : 0);
  const ty = y0 + (cellH - tBlock) / 2;
  els.push({ t: 'text', role: 'title', x: x0, y: ty, w: titleW, h: tSize * 1.15, text: S.title, size: tSize,
    weight: 800, color: S.titleColor, align: 'left', ph: '대표 제목', font: tf });
  els.push({ t: 'text', role: 'subtitle', x: x0 + tSize * 0.05, y: ty + tSize * 1.2, w: titleW, h: stSize * 1.4,
    text: S.subtitle, size: stSize, weight: 600, color: '#555555', align: 'left', ph: '부제목', optional: true, font: tf });
  pushCell(x0 + (c - 1) * (cw + gx), y0, S.playAll, -1);

  S.items.forEach((it, i) => {
    const col = i % c, row = Math.floor(i / c) + 1;
    pushCell(x0 + col * (cw + gx), y0 + row * (cellH + gy), it, i);
  });

  return { pages: [{ W, H, els }], cell: iw, cellH: ih, rows: r, cols: c, stLen: stHorizontal() ? iw : ih, stOver: over };
}

function cardsLayout() {
  const { W, H } = paperDims();
  const m = S.margin, gap = 3;
  const availW = W - 2 * m, availH = H - 2 * m;
  let sz = CARD_SIZES[S.cardSize];
  const pad = sz * 0.07;
  const band = S.showHole ? Math.max(6, sz * 0.13) : pad;
  const capR = S.showCaptions ? 0.17 : 0;
  const R = stReserve();
  const dims = s => ({ cw: s + 2 * pad + R.left + R.right, ch: band + R.top + s + R.bottom + s * capR + pad });
  let { cw, ch } = dims(sz);
  // 카드가 용지보다 크면 맞춰 줄이기
  const k = Math.min(1, availW / cw, availH / ch);
  if (k < 1) { sz *= k; ({ cw, ch } = dims(sz)); }
  const cols = Math.max(1, Math.floor((availW + gap) / (cw + gap)));
  const rows = Math.max(1, Math.floor((availH + gap) / (ch + gap)));
  const per = cols * rows;

  const list = [];
  if (S.includePlayAllCard && S.playAll.src) list.push({ item: S.playAll, idx: -1 });
  S.items.forEach((it, i) => list.push({ item: it, idx: i }));

  const pages = [], over = [];
  const gridW = cols * cw + (cols - 1) * gap, gridH = rows * ch + (rows - 1) * gap;
  const x0 = m + (availW - gridW) / 2, y0 = m + (availH - gridH) / 2;
  const capH = sz * capR;
  const capSize = uniformCaptionSize(list.map(e => e.item), capH * 0.6, sz);
  for (let p = 0; p * per < list.length; p++) {
    const els = [];
    list.slice(p * per, (p + 1) * per).forEach((e, j) => {
      const x = x0 + (j % cols) * (cw + gap), y = y0 + Math.floor(j / cols) * (ch + gap);
      const ix = x + pad + R.left, iy = y + band + R.top;
      els.push({ t: 'bg', x, y, w: cw, h: ch, bg: S.bg, r: S.rounded ? 2.5 : 0 });
      els.push({ t: 'cut', x, y, w: cw, h: ch, r: S.rounded ? 2.5 : 0 });
      if (S.showHole) els.push({ t: 'hole', x: x + pad + band * 0.12, y: y + band * 0.22, w: band * 0.56, h: band * 0.56 });
      els.push({ t: 'img', idx: e.idx, x: ix, y: iy, w: sz, h: sz, src: e.item.src, crop: cropOf(e.item), r: S.rounded ? sz * 0.05 : 0, border: S.border ? { color: S.borderColor, w: S.borderWidth } : null });
      els.push(...stickerEls(e.idx, e.item, ix, iy, sz, sz, over));
      if (S.showCaptions) {
        els.push({ t: 'text', role: 'caption', idx: e.idx, x: ix, y: iy + sz + R.bottom, w: sz, h: capH,
          text: e.item.caption, size: capSize, weight: 600, color: S.captionColor, align: 'center', ph: '곡 제목', font: captionFamily() });
      }
    });
    pages.push({ W, H, els });
  }
  if (!pages.length) pages.push({ W, H, els: [] });
  return { pages, cell: sz, cellH: sz, cols, rows, per, total: list.length, stLen: sz, stOver: over };
}

const layout = () => (S.printMode === 'cards' ? cardsLayout() : posterLayout());

// ---------------------------------------------------------------- DOM 렌더링 (mm 단위)
function itemAt(idx) { return idx === -1 ? S.playAll : S.items[idx]; }

function renderSheet(page, interactive, printH) {
  const sheet = document.createElement('div');
  sheet.className = 'sheet' + (interactive ? ' interactive' : '');
  sheet.style.width = page.W + 'mm';
  sheet.style.height = (printH || page.H) + 'mm';
  if (S.bg === 'none') sheet.classList.add('bg-none');

  for (const e of page.els) {
    if (e.noPrint && !interactive) continue;
    const d = document.createElement('div');
    d.className = 'el el-' + e.t + (e.noPrint ? ' no-print' : '');
    Object.assign(d.style, { left: e.x + 'mm', top: e.y + 'mm', width: e.w + 'mm', height: e.h + 'mm' });

    if (e.t === 'bg') {
      if (e.bg === 'none') continue;
      d.style.background = bgCss(e.bg);
      d.style.borderRadius = (e.r || 0) + 'mm';
    } else if (e.t === 'img') {
      d.style.borderRadius = e.r + 'mm';
      if (e.border) {
        const f = document.createElement('div');
        f.className = 'el-frame';
        Object.assign(f.style, { borderWidth: e.border.w + 'mm', borderColor: e.border.color, borderRadius: e.r + 'mm' });
        d.appendChild(f);
      }
      if (e.src) {
        const img = document.createElement('img');
        img.src = e.src; img.alt = '';
        applyCrop(img, e.crop);
        d.appendChild(img);
      } else {
        d.classList.add('empty');
        d.style.setProperty('--ph', Math.max(2.5, e.w * 0.11) + 'mm');
      }
      d.dataset.idx = e.idx;
      if (interactive) attachSlot(d, e);
    } else if (e.t === 'text') {
      if (!interactive && !e.text) continue;
      if (!interactive && e.optional && !e.text) continue;
      d.style.justifyContent = e.align === 'left' ? 'flex-start' : 'center';
      const span = document.createElement('span');
      span.style.fontSize = e.size + 'mm';
      span.style.fontWeight = e.weight;
      span.style.color = e.color;
      span.style.fontFamily = e.font || FONT;
      span.textContent = e.text || (interactive ? e.ph : '');
      if (!e.text) d.classList.add('placeholder');
      d.appendChild(span);
      if (interactive) attachText(d, span, e);
    } else if (e.t === 'cut') {
      d.style.borderRadius = e.r + 'mm';
    } else if (e.t === 'sticker') {
      if (!interactive && !S.stGuide) continue;
      d.style.borderRadius = stRadius(e.shape);
      d.style.border = `${S.stLineW}mm ${S.stLineStyle} ${S.stLineColor}`;
      if (interactive) {
        d.classList.add('live', 'sh-' + e.shape);
      }
    }
    sheet.appendChild(d);
  }

  if (interactive) {
    if (S.margin > 0) {
      const mg = document.createElement('div');
      mg.className = 'el el-margin';
      Object.assign(mg.style, { left: S.margin + 'mm', top: S.margin + 'mm', width: page.W - 2 * S.margin + 'mm', height: page.H - 2 * S.margin + 'mm' });
      sheet.appendChild(mg);
    }
    if (S.safeGuide) {
      const g = document.createElement('div');
      g.className = 'el el-guide';
      Object.assign(g.style, { left: SAFE_MM + 'mm', top: SAFE_MM + 'mm', width: page.W - 2 * SAFE_MM + 'mm', height: page.H - 2 * SAFE_MM + 'mm' });
      sheet.appendChild(g);
    }
  }
  return sheet;
}

// 칸 안에서의 이미지 정렬/확대. Canvas 쪽 drawPage 와 같은 계산이 되도록 CSS 로 표현
// 스티커 모양 → border-radius (반달은 평평한 쪽이 이미지 선에 붙고 둥근 쪽이 shape 방향)
function stRadius(shape) {
  const R = '999px';
  return { up: `${R} ${R} 0 0`, down: `0 0 ${R} ${R}`, left: `${R} 0 0 ${R}`, right: `0 ${R} ${R} 0` }[shape] || '50%';
}

function applyCrop(img, c) {
  const pos = `${c.fx * 100}% ${c.fy * 100}%`;
  img.style.objectFit = c.fit;
  img.style.objectPosition = pos;
  img.style.transformOrigin = pos;
  img.style.transform = c.zoom !== 1 ? `scale(${c.zoom})` : '';
}

let lastLayout = null;
function renderPreview() {
  const L = lastLayout = layout();
  const host = $('#pages');
  host.innerHTML = '';
  const scroll = $('#stage-scroll');
  const first = L.pages[0];
  const fit = Math.min(
    (scroll.clientWidth - 60) / (first.W * MM_TO_PX),
    (scroll.clientHeight - 130) / (first.H * MM_TO_PX)
  );
  const k = zoom ?? Math.max(0.15, fit);
  L.pages.forEach((p, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'page-wrap';
    wrap.style.width = p.W * MM_TO_PX * k + 'px';
    wrap.style.height = p.H * MM_TO_PX * k + 'px';
    if (L.pages.length > 1) {
      const lb = document.createElement('div');
      lb.className = 'page-label';
      lb.textContent = `${i + 1} / ${L.pages.length} 쪽`;
      wrap.appendChild(lb);
    }
    const sc = document.createElement('div');
    sc.className = 'page-scale';
    sc.style.transform = `scale(${k})`;
    sc.appendChild(renderSheet(p, true));
    wrap.appendChild(sc);
    host.appendChild(wrap);
  });
  updateInfo(L);
}

// ---------------------------------------------------------------- 미리보기 상호작용
let pickTarget = null; // 이미지를 넣을 칸 index (-1 = 전체 재생)

function pickImage(idx) {
  pickTarget = idx;
  $('#file-one').value = '';
  $('#file-one').click();
}

function attachSlot(d, e) {
  const idx = e.idx;
  const no = document.createElement('div');
  no.className = 'slot-no';
  no.textContent = idx === -1 ? '▶ 전체 재생' : `${idx + 1}번`;
  d.appendChild(no);
  if (e.src) {
    const tools = document.createElement('div');
    tools.className = 'slot-tools';
    tools.innerHTML = '<button data-a="crop">✥ 위치</button><button data-a="change">교체</button><button data-a="clear">비우기</button>';
    if (stOn()) tools.insertAdjacentHTML('afterbegin', `<span class="st-tool"><button data-a="st-" title="스티커 빼기">－</button><b title="이 이미지의 스티커 개수">🏷 ${stWantOf(itemAt(idx))}</b><button data-a="st+" title="스티커 추가">＋</button></span>`);
    tools.addEventListener('click', ev => {
      ev.stopPropagation();
      const a = ev.target.dataset.a;
      if (a === 'crop') openCrop(idx);
      if (a === 'st-') stStep(idx, -1);
      if (a === 'st+') stStep(idx, +1);
      if (a === 'change') pickImage(idx);
      if (a === 'clear') { itemAt(idx).src = ''; changed(); }
    });
    d.appendChild(tools);
  }
  d.addEventListener('click', () => (e.src ? openCrop(idx) : pickImage(idx)));

  // 칸끼리 끌어서 순서 바꾸기
  if (idx >= 0) {
    d.draggable = true;
    d.addEventListener('dragstart', ev => {
      ev.dataTransfer.setData('text/x-slot', String(idx));
      ev.dataTransfer.effectAllowed = 'move';
      d.classList.add('dragging');
    });
    d.addEventListener('dragend', () => d.classList.remove('dragging'));
  }
  d.addEventListener('dragover', ev => { ev.preventDefault(); d.classList.add('drop'); });
  d.addEventListener('dragleave', () => d.classList.remove('drop'));
  d.addEventListener('drop', async ev => {
    ev.preventDefault();
    d.classList.remove('drop');
    const from = ev.dataTransfer.getData('text/x-slot');
    if (from !== '' && idx >= 0) {
      moveItem(+from, idx);
      return;
    }
    const files = [...ev.dataTransfer.files].filter(f => f.type.startsWith('image/'));
    if (files.length === 1) await setImageFromFile(idx, files[0]);
    else if (files.length > 1) await bulkAdd(files, idx);
  });
}

function attachText(d, span, e) {
  d.classList.add('editable');
  span.contentEditable = 'plaintext-only';
  if (span.contentEditable !== 'plaintext-only') span.contentEditable = 'true';
  span.spellcheck = false;
  span.addEventListener('focus', () => {
    if (!e.text) span.textContent = '';
    d.classList.remove('placeholder');
    const r = document.createRange(); r.selectNodeContents(span);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  span.addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); span.blur(); }
    if (ev.key === 'Escape') { span.textContent = e.text; span.blur(); }
  });
  span.addEventListener('blur', () => {
    const v = span.textContent.replace(/\s+/g, ' ').trim();
    if (e.role === 'title') S.title = v;
    else if (e.role === 'subtitle') S.subtitle = v;
    else if (e.role === 'caption') itemAt(e.idx).caption = v;
    changed();
  });
  d.addEventListener('click', ev => ev.stopPropagation());
}

// ---------------------------------------------------------------- 이미지 업로드
async function uploadFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: fd });
  if (!res.ok) throw new Error((await res.text()) || '업로드 실패');
  return res.json();
}

async function setImageFromFile(idx, file) {
  try {
    busy(true, '이미지 올리는 중…');
    const { url, name } = await uploadFile(file);
    const it = itemAt(idx);
    it.src = url;
    if (idx >= 0 && (!it.caption || /^노래 \d+$/.test(it.caption))) it.caption = name;
    Object.assign(it, { fit: 'cover', fx: 0.5, fy: 0.5, zoom: 1 });
    changed();
    openCrop(idx); // 넣자마자 칸 안에서 위치 맞추기
  } catch (err) {
    toast('⚠️ ' + err.message);
  } finally { busy(false); }
}

// 여러 장: startIdx 칸부터 빈 칸을 차례로 채우고, 모자라면 칸을 추가
async function bulkAdd(files, startIdx = 0) {
  files = files.filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  files.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
  busy(true, `이미지 ${files.length}장 올리는 중…`);
  let added = 0, i = Math.max(0, startIdx);
  try {
    for (const f of files) {
      const { url, name } = await uploadFile(f);
      while (i < S.items.length && S.items[i].src) i++;
      if (i >= S.items.length) {
        if (S.items.length >= MAX_CELLS) break;
        S.items.push(newItem());
      }
      const it = S.items[i];
      it.src = url;
      Object.assign(it, { fit: 'cover', fx: 0.5, fy: 0.5, zoom: 1 });
      if (!it.caption || /^노래 \d+$/.test(it.caption)) it.caption = name;
      added++;
      busy(true, `이미지 올리는 중… (${added}/${files.length})`);
    }
  } catch (err) {
    toast('⚠️ ' + err.message);
  }
  busy(false);
  changed();
  if (added) toast(`🎉 ${added}장의 이미지를 넣었어요`);
}

// ---------------------------------------------------------------- 칸 조작
function setCount(n) {
  n = clamp(n, 1, MAX_CELLS);
  if (n < S.items.length) {
    const lost = S.items.slice(n).filter(it => it.src).length;
    if (lost && !confirm(`뒤쪽 ${S.items.length - n}칸이 삭제됩니다. 그중 이미지가 있는 칸이 ${lost}개 있어요. 계속할까요?`)) return;
    S.items.length = n;
  }
  while (S.items.length < n) S.items.push(newItem(`노래 ${S.items.length + 1}`));
  changed();
}
function addCell() {
  if (S.items.length >= MAX_CELLS) return toast(`최대 ${MAX_CELLS}칸까지 만들 수 있어요`);
  S.items.push(newItem(`노래 ${S.items.length + 1}`));
  changed();
  toast(`＋ ${S.items.length}번 칸을 추가했어요`);
}
function removeCell() {
  if (S.items.length <= 1) return;
  const last = S.items[S.items.length - 1];
  if (last.src && !confirm(`${S.items.length}번 칸(${last.caption || '이름 없음'})을 삭제할까요?`)) return;
  S.items.pop();
  changed();
}
function deleteItem(i) {
  if (S.items.length <= 1) return toast('최소 1칸은 있어야 해요');
  const it = S.items[i];
  if (it.src && !confirm(`${i + 1}번 "${it.caption || '이름 없음'}"을 삭제할까요?`)) return;
  S.items.splice(i, 1);
  changed();
}
function moveItem(from, to) {
  if (from === to || from < 0 || to < 0 || to >= S.items.length) return;
  const [it] = S.items.splice(from, 1);
  S.items.splice(to, 0, it);
  changed();
}

// ---------------------------------------------------------------- 사이드바 UI
function buildStatic() {
  // 용지 선택 (select 두 곳 + 카드형 버튼)
  $$('.paper-select').forEach(sel => {
    sel.innerHTML = Object.entries(PAPERS).map(([k, p]) =>
      `<option value="${k}">${p.name} (${p.size[0]}×${p.size[1]}mm)</option>`).join('');
  });
  $('#paper-cards').innerHTML = Object.entries(PAPERS).map(([k, p]) => {
    const [w, h] = p.size, sc = 30 / Math.max(w, h);
    return `<button class="paper-card" data-paper="${k}"><span class="pshape" style="width:${w * sc}px;height:${h * sc}px"></span>${p.name}<small>${p.size[0]}×${p.size[1]}</small></button>`;
  }).join('');
  $('#paper-cards').addEventListener('click', ev => {
    const b = ev.target.closest('[data-paper]');
    if (b) { S.paper = b.dataset.paper; changed(); }
  });

  $('#count-presets').innerHTML = COUNT_PRESETS.map(p =>
    `<button class="preset" data-n="${p.n}">${p.n}칸<small>${p.label}</small></button>`).join('');
  $('#count-presets').addEventListener('click', ev => {
    const b = ev.target.closest('[data-n]');
    if (b) setCount(+b.dataset.n);
  });

  // 세그먼트 버튼 공통 처리
  $$('[data-seg]').forEach(seg => seg.addEventListener('click', ev => {
    const b = ev.target.closest('[data-val]');
    if (!b) return;
    const key = seg.dataset.seg;
    const v = b.dataset.val;
    S[key] = typeof defaultState()[key] === 'number' ? +v : v;
    changed();
  }));

  // 입력 바인딩
  $$('[data-bind]').forEach(el => {
    const key = el.dataset.bind;
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'color' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const v = el.type === 'checkbox' ? el.checked : el.value;
      S[key] = typeof defaultState()[key] === 'number' ? +v : v;
      changed({ fromInput: el });
    });
    if (el.type === 'color') el.addEventListener('input', () => { S[key] = el.value; changed({ fromInput: el }); });
  });

  $$('.tab').forEach(t => t.addEventListener('click', () => {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.panel').forEach(p => p.classList.toggle('active', p.dataset.panel === t.dataset.tab));
  }));

  $('#btn-add-cell').onclick = addCell;
  $('#btn-add-cell-bottom').onclick = addCell;
  $('#btn-add-song').onclick = addCell;
  $('#btn-remove-cell').onclick = removeCell;
  $('#btn-bulk').onclick = () => { $('#file-many').value = ''; $('#file-many').click(); };
  $('#btn-playall-pick').onclick = () => pickImage(-1);
  $('#playall-thumb').onclick = () => (S.playAll.src ? openCrop(-1) : pickImage(-1));
  $('#btn-playall-crop').onclick = () => openCrop(-1);
  $('#bg-grid').innerHTML = BG_CHOICES.map(k =>
    `<button data-val="${k}"><span class="bg-sw" data-bg="${k}"></span>${BGS[k].name}</button>`).join('');
  $$('.bg-sw').forEach(sw => { if (sw.dataset.bg !== 'none') sw.style.background = bgCss(sw.dataset.bg); });
  initCrop();
  $('#st-d').addEventListener('input', ev => {
    if (!stOn()) return;
    const v = parseFloat(ev.target.value);
    if (v >= 5 && v <= 30) { S[STICKERS[S.stMode].key] = v; changed({ fromInput: ev.target }); }
  });
  $('#st-dist').addEventListener('input', ev => { S.stDist = +ev.target.value; changed({ fromInput: ev.target }); });
  $('#st-shift').addEventListener('input', ev => { S.stShift = +ev.target.value; changed({ fromInput: ev.target }); });
  const ST_COLORS = ['#8c8c8c', '#333333', '#ffffff', '#7b3fe4', '#ff6fa5', '#f4a340', '#3fb27f'];
  $('#st-line-swatches').innerHTML = ST_COLORS.map(c => `<button data-c="${c}" style="background:${c}" title="${c}"></button>`).join('');
  $('#st-line-swatches').addEventListener('click', ev => {
    const b = ev.target.closest('[data-c]'); if (b) { S.stLineColor = b.dataset.c; changed(); }
  });
  $('#st-reset-all').onclick = () => { S.items.forEach(it => { it.stN = null; }); S.playAll.stN = null; changed(); toast('모든 이미지를 기본 개수로 되돌렸어요'); };
  $('#st-fine-reset').onclick = () => { S.stDist = 1.5; S.stShift = 0; changed(); };
  $('#st-presets').addEventListener('click', ev => {
    const b = ev.target.closest('[data-d]'); if (!b || !stOn()) return;
    S[STICKERS[S.stMode].key] = +b.dataset.d; changed();
  });
  const BORDER_COLORS = ['#cfcfcf', '#333333', '#ffffff', '#7b3fe4', '#ff6fa5', '#f4a340', '#3fb27f'];
  $('#border-swatches').innerHTML = BORDER_COLORS.map(c => `<button data-c="${c}" style="background:${c}" title="${c}"></button>`).join('');
  $('#border-swatches').addEventListener('click', ev => {
    const b = ev.target.closest('[data-c]'); if (b) { S.borderColor = b.dataset.c; changed(); }
  });
  $('#btn-playall-clear').onclick = () => { S.playAll.src = ''; changed(); };
  $('#playall-caption').addEventListener('input', ev => { S.playAll.caption = ev.target.value; changed({ fromInput: ev.target }); });

  $('#file-one').addEventListener('change', ev => {
    const f = ev.target.files[0];
    if (f && pickTarget !== null) setImageFromFile(pickTarget, f);
  });
  $('#file-many').addEventListener('change', ev => bulkAdd([...ev.target.files]));

  $('#btn-print').onclick = $('#btn-print-2').onclick = doPrint;
  $('#btn-export').onclick = $('#btn-export-2').onclick = exportPNG;
  $('#btn-playall-preview').onclick = playAllPreview;
  $('#btn-backup').onclick = backup;
  $('#btn-restore').onclick = () => { $('#file-backup').value = ''; $('#file-backup').click(); };
  $('#file-backup').addEventListener('change', ev => ev.target.files[0] && restore(ev.target.files[0]));
  $('#btn-reset').onclick = () => {
    if (!confirm('모든 내용을 지우고 새로 시작할까요? (이전 작업은 복구할 수 없어요)')) return;
    S = defaultState(); changed();
  };

  $('#zoom-fit').onclick = () => { zoom = null; renderPreview(); };
  $('#zoom-in').onclick = () => { zoom = curZoom() * 1.2; renderPreview(); };
  $('#zoom-out').onclick = () => { zoom = Math.max(0.1, curZoom() / 1.2); renderPreview(); };

  // 곡 목록 (편집 / 순서 / 삭제 / 드래그)
  const list = $('#song-list');
  list.addEventListener('click', ev => {
    const li = ev.target.closest('.song'); if (!li) return;
    const i = +li.dataset.i;
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (a === 'up') moveItem(i, i - 1);
    else if (a === 'down') moveItem(i, i + 1);
    else if (a === 'del') deleteItem(i);
    else if (a === 'img') S.items[i].src ? openCrop(i) : pickImage(i);
    else if (a === 'pick') pickImage(i);
    else if (a === 'st-') stStep(i, -1);
    else if (a === 'st+') stStep(i, +1);
    else if (a === 'st0') { S.items[i].stN = null; changed(); }
  });
  list.addEventListener('input', ev => {
    if (ev.target.tagName !== 'INPUT') return;
    const li = ev.target.closest('.song'); if (!li) return;
    S.items[+li.dataset.i].caption = ev.target.value;
    changed({ fromInput: ev.target });
  });
  let dragFrom = null;
  list.addEventListener('dragstart', ev => {
    const li = ev.target.closest('.song');
    if (!li) return;
    dragFrom = +li.dataset.i;
    li.classList.add('dragging');
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', String(dragFrom));
  });
  list.addEventListener('dragend', () => { dragFrom = null; $$('.song', list).forEach(l => l.classList.remove('dragging', 'drag-over')); });
  list.addEventListener('dragover', ev => {
    ev.preventDefault();
    const li = ev.target.closest('.song');
    $$('.song', list).forEach(l => l.classList.toggle('drag-over', l === li));
  });
  list.addEventListener('drop', ev => {
    ev.preventDefault();
    const li = ev.target.closest('.song');
    const to = li ? +li.dataset.i : S.items.length - 1;
    const files = [...ev.dataTransfer.files];
    if (files.length) {
      files.length === 1 ? setImageFromFile(to, files[0]) : bulkAdd(files, to);
    } else if (dragFrom !== null) moveItem(dragFrom, to);
  });

  addEventListener('resize', () => { if (zoom === null) renderPreview(); });
  addEventListener('beforeprint', buildPrintRoot);
  addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); saveNow(); toast('💾 저장했어요'); }
  });
  // 페이지 어디든 이미지를 떨어뜨려도 브라우저가 열지 않도록
  addEventListener('dragover', ev => ev.preventDefault());
  addEventListener('drop', ev => ev.preventDefault());
}

function curZoom() {
  const sc = $('.page-scale');
  return sc ? +sc.style.transform.match(/scale\(([\d.]+)\)/)[1] : 1;
}

function syncSidebar(fromInput) {
  $$('[data-seg]').forEach(seg => {
    const v = String(S[seg.dataset.seg]);
    $$('[data-val]', seg).forEach(b => b.classList.toggle('on', b.dataset.val === v));
  });
  $$('[data-bind]').forEach(el => {
    if (el === fromInput) return;
    const v = S[el.dataset.bind];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  });
  $$('#paper-cards [data-paper]').forEach(b => b.classList.toggle('on', b.dataset.paper === S.paper));
  const n = S.items.length;
  $$('#count-presets [data-n]').forEach(b => b.classList.toggle('on', +b.dataset.n === n));
  $('#count-num').textContent = n;
  $('#tab-count').textContent = n;
  $('#songs-count').textContent = n;
  $('#btn-remove-cell').disabled = n <= 1;
  $('#cols-hint').textContent = COLS_HINT[S.cols] || '';
  $('#btn-playall-crop').disabled = !S.playAll.src;
  $('#border-opts').classList.toggle('off', !S.border);
  syncStickerUI(fromInput);
  syncFontList();
  $$('#border-swatches button').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === S.borderColor.toLowerCase()));
  {
    const { W, H } = paperDims(), dpi = S.exportDpi || 300;
    const px = v => Math.round(v / 25.4 * dpi);
    $('#dpi-info').textContent = `PNG 크기: ${px(W).toLocaleString()} × ${px(H).toLocaleString()}px (${dpi} DPI, 실제 크기 ${W.toFixed(0)}×${H.toFixed(0)}mm 정보 포함)`;
  }

  const pa = $('#playall-thumb');
  pa.classList.toggle('has', !!S.playAll.src);
  pa.style.backgroundImage = S.playAll.src ? `url("${S.playAll.src}")` : '';
  pa.textContent = S.playAll.src ? '' : '▶';
  if ($('#playall-caption') !== fromInput) $('#playall-caption').value = S.playAll.caption;
  $('#cards-options').style.opacity = S.printMode === 'cards' ? 1 : .55;

  // 곡 목록 (입력 중에는 다시 그리지 않음)
  if (!(fromInput && fromInput.closest('#song-list'))) {
    $('#song-list').innerHTML = S.items.map((it, i) => `
      <li class="song" data-i="${i}" draggable="true">
        <span class="handle" title="끌어서 순서 변경">⠿</span>
        <span class="num">${i + 1}</span>
        <span class="thumb ${it.src ? 'has' : ''}" data-a="img" title="${it.src ? '클릭해서 위치 맞추기' : '이미지 선택'}" style="${it.src ? `background-image:url('${it.src}')` : ''}">${it.src ? '' : '＋'}</span>
        <input type="text" value="${esc(it.caption)}" placeholder="곡 제목">
        ${stOn() ? `<span class="st-step ${it.stN == null ? 'is-def' : 'is-own'}" title="${it.stN == null ? '기본값을 따르는 중' : '이 이미지만 따로 설정됨 (숫자를 누르면 기본값으로)'}">
          <button data-a="st-">－</button><b data-a="st0">🏷${stWantOf(it)}</b><button data-a="st+">＋</button>
        </span>` : ''}
        <span class="acts">
          <button class="icon-btn" data-a="pick" title="이미지 교체">🖼</button>
          <button class="icon-btn" data-a="up" title="위로" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="icon-btn" data-a="down" title="아래로" ${i === n - 1 ? 'disabled' : ''}>▼</button>
          <button class="icon-btn del" data-a="del" title="삭제">✕</button>
        </span>
      </li>`).join('');
  }
}

function syncStickerUI(fromInput) {
  const on = stOn();
  $('#st-options').classList.toggle('off', !on);
  $('#tab-st-badge').textContent = on ? STICKERS[S.stMode].short : '';
  $('#tab-st-badge').style.display = on ? '' : 'none';
  if (!on) return;
  const info = STICKERS[S.stMode], d = stDia();
  if (document.activeElement !== $('#st-d')) $('#st-d').value = d;
  $('#st-presets').innerHTML = info.presets.map(v =>
    `<button data-d="${v}" class="${Math.abs(v - d) < 0.01 ? 'on' : ''}">${v}mm${v === 12.7 ? ' <small>실측</small>' : ''}</button>`).join('');
  $$('#st-line-swatches button').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === S.stLineColor.toLowerCase()));
  const own = [S.playAll, ...S.items].filter(it => it.stN != null).length;
  $('#st-own-info').textContent = own ? `이미지 ${own}개는 따로 정한 개수를 쓰고 있어요.` : '모든 이미지가 기본 개수를 쓰고 있어요.';
  $('#st-reset-all').disabled = !own;
  $('#st-edge-wrap').style.display = S.stPlace === 'inside' ? '' : 'none';
  const horiz = stHorizontal();
  const lbl = horiz ? ['⇤ 왼쪽', '↔ 가운데', '오른쪽 ⇥'] : ['⤒ 위', '↕ 가운데', '아래 ⤓'];
  $$('[data-seg="stAlign"] button').forEach((b, i) => { b.textContent = lbl[i]; });
  $('#st-dist-wrap').style.display = S.stShape === 'circle' ? '' : 'none';
  $('#st-dist-label').textContent = S.stPlace === 'inside' ? '이미지 가장자리에서 거리' : '이미지와 스티커 사이 거리';
  $('#st-shift-label').textContent = horiz ? '좌우 미세 이동' : '상하 미세 이동';
  if (fromInput !== $('#st-dist')) $('#st-dist').value = S.stDist;
  if (fromInput !== $('#st-shift')) $('#st-shift').value = S.stShift;
  $('#st-dist-val').textContent = S.stDist + 'mm';
  $('#st-shift-val').textContent = (S.stShift > 0 ? '+' : '') + S.stShift + 'mm';
}

function updateInfo(L) {
  const { W, H } = paperDims();
  const p = PAPERS[S.paper];
  const n = S.items.length, r = Math.ceil(n / S.cols);
  const orient = S.orient === 'portrait' ? '세로' : '가로';
  $('#grid-summary').innerHTML = `<b>${n}</b>칸 = <b>${S.cols}</b>열 × <b>${r}</b>행` + (n % S.cols ? ` <small>(마지막 줄 ${n % S.cols}칸)</small>` : '');
  $('#paper-info').textContent = `${p.name} ${orient}형 · ${W.toFixed(0)} × ${H.toFixed(0)}mm · 비율 ${(W / H).toFixed(2)} : 1 · ${p.desc}`;
  const cellMM = L.cell.toFixed(1);
  const sizeTxt = Math.abs(L.cell - L.cellH) < 0.05 ? `${cellMM}mm` : `${cellMM}×${L.cellH.toFixed(1)}mm`;
  $('#ratio-hint').textContent = S.printMode === 'cards'
    ? '고리 카드는 정사각형으로 인쇄돼요.'
    : `지금 카드 이미지 크기: 가로×세로 ${sizeTxt}` + (S.cardRatio === 'auto' ? ' · 용지·열·칸 수에 맞춰 자동으로 바뀌어요' : '');
  if (S.printMode === 'cards') {
    $('#stage-info').innerHTML = `💳 고리 카드 · <b>${p.name} ${orient}</b> · 카드 이미지 <b>${cellMM}mm</b> · 한 쪽에 ${L.per}장 · 총 <b>${L.total}장 / ${L.pages.length}쪽</b>`;
    $('#cards-info').textContent = `한 쪽에 ${L.cols}×${L.rows} = ${L.per}장 · 총 ${L.pages.length}쪽 인쇄 · 점선을 따라 자르세요`;
  } else {
    $('#stage-info').innerHTML = `🖼 포스터 · <b>${p.name} ${orient}</b> (${W.toFixed(0)}×${H.toFixed(0)}mm) · <b>${n}칸 = ${S.cols}열×${r}행</b> · 카드 이미지 약 <b>${sizeTxt}</b>`;
  }
  // 스티커 개수 제한: 붙이는 변의 길이 ≥ 지름 × 개수 + 간격 이어야 함
  if (stOn()) {
    const d = stDia(), len = L.stLen, max = stFit(len);
    const side = stHorizontal() ? '폭' : '높이', josa = stHorizontal() ? '이' : '가';
    $$('[data-seg="stCount"] button').forEach(b => { b.disabled = +b.dataset.val > max; });
    $('#st-info').textContent = `이미지 ${side} ${len.toFixed(1)}mm · 지름 ${d}mm → 최대 ${max}개 (1개 ${stNeed(1).toFixed(1)} / 2개 ${stNeed(2).toFixed(1)} / 3개 ${stNeed(3).toFixed(1)}mm 필요)`;
    const sw = $('#st-warn');
    const over = L.stOver || [];
    if (over.length) {
      const names = over.map(o => `${o.idx === -1 ? '전체 재생' : o.idx + 1 + '번'}(${o.want}→${o.fit}개)`);
      sw.innerHTML = max < 1
        ? `이미지 ${side}(${len.toFixed(1)}mm)${josa} 스티커 지름보다 작아서 스티커를 넣을 수 없어요. 열 수를 줄이거나 더 큰 용지를 골라 주세요.`
        : `이미지 ${side}${josa} ${len.toFixed(1)}mm라서 스티커는 ${max}개까지 들어가요. 다음 이미지는 들어가는 만큼만 표시돼요: ${names.join(', ')}`;
      sw.classList.add('show');
    } else sw.classList.remove('show');
    $$('#song-list .song').forEach(li => li.classList.toggle('st-over', over.some(o => o.idx === +li.dataset.i)));
  }
  const w = $('#margin-warn');
  const msgs = [];
  if (S.margin < SAFE_MM) msgs.push(`여백 ${S.margin}mm는 안전 인쇄 영역(${SAFE_MM}mm) 밖이라, 프린터에 따라 가장자리가 잘릴 수 있어요.`);
  if (L.cell < 22) msgs.push(`카드 이미지가 ${cellMM}mm로 작아요. 세이펜으로 찍기 쉽도록 열 수를 줄이거나 더 큰 용지를 추천해요.`);
  const cap = L.pages[0].els.find(e => e.role === 'caption');
  if (cap && cap.size < 2.6) {
    const longest = [S.playAll, ...S.items].reduce((a, it) => ((it.caption || '').length > a.length ? it.caption : a), '');
    msgs.push(`곡 제목 글씨가 ${(cap.size * 2.835).toFixed(1)}pt로 작아졌어요. 가장 긴 제목 “${esc(longest)}”을 줄이면 모든 제목 글씨가 함께 커져요.`);
  }
  w.innerHTML = msgs.join('<br>');
  w.classList.toggle('show', msgs.length > 0);
}

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------------------------------------------------------------- 상태 변경 / 저장
function changed(opts = {}) {
  S.cols = clamp(S.cols, 2, 6);
  syncSidebar(opts.fromInput);
  renderPreview();
  syncPageStyle();
  scheduleSave();
  clearTimeout(changed._r); changed._r = setTimeout(checkResolution, 400);
}

function syncPageStyle() {
  const { W, H } = paperDims();
  $('#page-style').textContent = `@page { size: ${W}mm ${H}mm; margin: 0; }`;
}

let saveTimer = null;
function scheduleSave() {
  $('#save-status').textContent = '● 저장 중…';
  $('#save-status').classList.add('dirty');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
}
async function saveNow() {
  clearTimeout(saveTimer);
  try {
    const res = await fetch('/api/project', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S) });
    if (!res.ok) throw new Error(await res.text());
    $('#save-status').textContent = '●  저장됨';
    $('#save-status').classList.remove('dirty');
  } catch (err) {
    $('#save-status').textContent = '⚠ 저장 실패 (프로그램이 실행 중인지 확인)';
  }
}

async function load() {
  try {
    const res = await fetch('/api/project');
    const data = await res.json();
    if (data && Array.isArray(data.items)) S = Object.assign(defaultState(), data);
    if (!BGS[S.bg]) S.bg = 'white';
  } catch (_) { /* 처음 실행 */ }
}

// ---------------------------------------------------------------- 인쇄
function buildPrintRoot() {
  const root = $('#print-root');
  root.innerHTML = '';
  syncPageStyle();
  // 끝에 빈 쪽이 생기지 않도록 높이를 아주 살짝 줄임
  for (const p of layout().pages) root.appendChild(renderSheet(p, false, p.H - 0.3));
}
async function doPrint() {
  buildPrintRoot();
  await Promise.all($$('#print-root img').map(img => img.complete ? 0 : new Promise(r => { img.onload = img.onerror = r; })));
  window.print();
}

// ---------------------------------------------------------------- PNG 저장 (Canvas, 실제 DPI)
const imgCache = new Map();
function loadImage(src) {
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('이미지를 불러오지 못했어요: ' + src));
      im.src = src;
    }));
  }
  return imgCache.get(src);
}

async function drawPage(page, dpi) {
  const k = dpi / 25.4; // mm → px
  const cv = document.createElement('canvas');
  cv.width = Math.round(page.W * k);
  cv.height = Math.round(page.H * k);
  const ctx = cv.getContext('2d');
  if (S.bg !== 'none') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); } // 배경 없음 = 투명 PNG
  ctx.imageSmoothingQuality = 'high';

  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };

  for (const e of page.els) {
    if (e.noPrint) continue;
    const x = e.x * k, y = e.y * k, w = e.w * k, h = e.h * k;
    // 테두리: 화면(CSS)과 같게 칸 안쪽으로 그림
    const drawFrame = bd => {
      const lw = bd.w * k;
      ctx.save();
      ctx.strokeStyle = bd.color; ctx.lineWidth = lw;
      rr(x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(0, e.r * k - lw / 2)); ctx.stroke();
      ctx.restore();
    };
    if (e.t === 'bg') {
      const b = BGS[e.bg];
      if (!b || e.bg === 'none') continue;
      ctx.save();
      rr(x, y, w, h, (e.r || 0) * k); ctx.clip();
      if (b.grad) {
        const gr = ctx.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, b.grad[0]); gr.addColorStop(1, b.grad[1]);
        ctx.fillStyle = gr;
      } else ctx.fillStyle = b.color;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    } else if (e.t === 'img') {
      if (e.src) {
        const im = await loadImage(e.src);
        const c = e.crop;
        const nw = im.naturalWidth, nh = im.naturalHeight;
        const base = c.fit === 'contain' ? Math.min(w / nw, h / nh) : Math.max(w / nw, h / nh);
        const dw = nw * base * c.zoom, dh = nh * base * c.zoom;
        ctx.save();
        rr(x, y, w, h, e.r * k); ctx.clip();
        ctx.drawImage(im, x + c.fx * (w - dw), y + c.fy * (h - dh), dw, dh);
        ctx.restore();
        if (e.border) drawFrame(e.border);
      } else {
        ctx.save();
        ctx.fillStyle = '#faf8ff'; rr(x, y, w, h, e.r * k); ctx.fill();
        ctx.setLineDash([1.5 * k, 1 * k]); ctx.strokeStyle = '#cdc3ea'; ctx.lineWidth = 0.4 * k; ctx.stroke();
        ctx.restore();
      }
    } else if (e.t === 'text' && e.text) {
      ctx.save();
      ctx.fillStyle = e.color;
      ctx.font = `${e.weight} ${e.size * k}px ${e.font || FONT}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = e.align === 'left' ? 'left' : 'center';
      ctx.fillText(e.text, e.align === 'left' ? x : x + w / 2, y + h / 2);
      ctx.restore();
    } else if (e.t === 'cut') {
      ctx.save();
      ctx.setLineDash([1.2 * k, 0.8 * k]); ctx.strokeStyle = '#b8b8b8'; ctx.lineWidth = 0.25 * k;
      rr(x, y, w, h, e.r * k); ctx.stroke();
      ctx.restore();
    } else if (e.t === 'sticker') {
      if (!S.stGuide) continue;
      ctx.save();
      ctx.beginPath();
      if (e.shape === 'up') ctx.arc(x + w / 2, y + h, w / 2, Math.PI, 0);
      else if (e.shape === 'down') ctx.arc(x + w / 2, y, w / 2, 0, Math.PI);
      else if (e.shape === 'left') ctx.arc(x + w, y + h / 2, h / 2, Math.PI / 2, Math.PI * 1.5);
      else if (e.shape === 'right') ctx.arc(x, y + h / 2, h / 2, -Math.PI / 2, Math.PI / 2);
      else ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2);
      ctx.closePath();
      const lw = S.stLineW * k;
      if (S.stLineStyle === 'dashed') ctx.setLineDash([Math.max(0.8 * k, lw * 3), Math.max(0.6 * k, lw * 2)]);
      ctx.strokeStyle = S.stLineColor; ctx.lineWidth = lw; ctx.stroke();
      ctx.restore();
    } else if (e.t === 'hole') {
      ctx.save();
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#999'; ctx.lineWidth = 0.3 * k; ctx.stroke();
      ctx.restore();
    }
  }
  return cv;
}

// PNG 에 DPI 정보(pHYs)를 넣어 두면 인쇄·편집 프로그램이 실제 mm 크기 그대로 인식합니다.
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function withDpi(blob, dpi) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1; // 단위: meter
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const at = 33; // PNG 시그니처(8) + IHDR(25) 바로 뒤
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, at)); out.set(chunk, at); out.set(src.subarray(at), at + chunk.length);
  return new Blob([out], { type: 'image/png' });
}

// 각 이미지가 인쇄 크기 대비 몇 DPI 인지 계산 (원본 픽셀 ÷ 인쇄되는 인치)
async function checkResolution() {
  const L = lastLayout; if (!L) return;
  const target = Math.max(300, S.exportDpi || 300);
  const low = [];
  for (const e of L.pages.flatMap(p => p.els)) {
    if (e.t !== 'img' || !e.src) continue;
    try {
      const im = await loadImage(e.src);
      const c = e.crop;
      const base = c.fit === 'contain' ? Math.min(e.w / im.naturalWidth, e.h / im.naturalHeight) : Math.max(e.w / im.naturalWidth, e.h / im.naturalHeight);
      const eff = Math.round(25.4 / (base * c.zoom)); // 원본 1px 이 차지하는 mm → DPI
      if (eff < target) low.push(`${e.idx === -1 ? '전체 재생' : e.idx + 1 + '번'} (${eff} DPI)`);
    } catch (_) {}
  }
  const w = $('#res-warn');
  w.innerHTML = low.length ? `원본 해상도가 ${target} DPI보다 낮은 이미지 ${low.length}개: ${low.join(', ')}<br>저장은 되지만 크게 인쇄하면 흐릿할 수 있어요. 더 큰 원본 이미지로 바꾸면 선명해져요.` : '';
  w.classList.toggle('show', low.length > 0);
}

async function exportPNG() {
  const L = layout();
  const dpi = S.exportDpi || 300;
  const base = (S.title || '송카드').replace(/[\\/:*?"<>|]/g, '_');
  busy(true, `${dpi} DPI 고화질 이미지 만드는 중…`);
  try {
    await document.fonts?.ready;
    for (let i = 0; i < L.pages.length; i++) {
      const cv = await drawPage(L.pages[i], dpi);
      let blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      if (!blob) throw new Error(`${dpi} DPI 이미지가 너무 커서 이 브라우저에서 만들 수 없어요. Chrome을 쓰거나 해상도를 낮춰 주세요.`);
      blob = await withDpi(blob, dpi);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const suffix = L.pages.length > 1 ? `_${i + 1}쪽` : '';
      a.download = `${base}_${S.paper}_${S.orient === 'portrait' ? '세로' : '가로'}${suffix}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      await new Promise(r => setTimeout(r, 350));
    }
    toast(`✅ PNG ${L.pages.length}장을 저장했어요 (${dpi} DPI)`);
  } catch (err) {
    toast('⚠️ ' + err.message);
  } finally { busy(false); }
}

// ---------------------------------------------------------------- 이미지 위치 편집기
let cropIdx = null, cropBefore = null, cropDraft = null;

function openCrop(idx) {
  const it = itemAt(idx);
  if (!it || !it.src) return pickImage(idx);
  cropIdx = idx;
  cropBefore = cropOf(it);
  cropDraft = { ...cropBefore };
  // 실제 칸 비율 그대로 편집
  const el = lastLayout?.pages.flatMap(p => p.els).find(e => e.t === 'img' && e.idx === idx);
  const ratio = el ? el.w / el.h : 1;
  const max = 340;
  const box = $('#crop-box');
  box.style.width = (ratio >= 1 ? max : max * ratio) + 'px';
  box.style.height = (ratio >= 1 ? max / ratio : max) + 'px';
  box.style.borderRadius = S.rounded ? '6%' : '0';
  box.style.background = S.bg === 'none' ? 'transparent' : bgCss(S.bg);
  $('#crop-img').src = it.src;
  // 이미지 안에 붙일 스티커 자리를 편집 창에도 겹쳐 보여 줌
  $$('#crop-box .crop-st').forEach(x => x.remove());
  if (el) {
    for (const st of lastLayout.pages.flatMap(p => p.els).filter(x => x.t === 'sticker' && x.idx === idx)) {
      if (st.y < el.y - 0.01 || st.y + st.h > el.y + el.h + 0.01 || st.x < el.x - 0.01 || st.x + st.w > el.x + el.w + 0.01) continue;
      const o = document.createElement('div');
      o.className = 'crop-st';
      const r = 50 * st.w / el.w;
      Object.assign(o.style, { left: (st.x - el.x) / el.w * 100 + '%', top: (st.y - el.y) / el.h * 100 + '%', width: st.w / el.w * 100 + '%', height: st.h / el.h * 100 + '%',
        borderRadius: stRadius(st.shape) });
      $('#crop-box').appendChild(o);
    }
  }
  $('#crop-title').textContent = idx === -1 ? '▶ 전체 재생' : `${idx + 1}번 · ${it.caption || ''}`;
  renderCrop();
  $('#crop-modal').classList.add('show');
}

function renderCrop() {
  applyCrop($('#crop-img'), cropDraft);
  $$('#crop-fit button').forEach(b => b.classList.toggle('on', b.dataset.val === cropDraft.fit));
  $('#crop-zoom').value = Math.round(cropDraft.zoom * 100);
  $('#crop-zoom-val').textContent = Math.round(cropDraft.zoom * 100) + '%';
}

function commitCrop() {
  if (cropIdx === null) return;
  Object.assign(itemAt(cropIdx), cropDraft);
  changed();
}

function closeCrop(save) {
  if (cropIdx === null) return;
  if (!save) { cropDraft = cropBefore; commitCrop(); }
  cropIdx = null;
  $('#crop-modal').classList.remove('show');
}

function initCrop() {
  const box = $('#crop-box'), img = $('#crop-img');
  let drag = null;
  box.addEventListener('pointerdown', ev => {
    box.setPointerCapture(ev.pointerId);
    drag = { x: ev.clientX, y: ev.clientY, fx: cropDraft.fx, fy: cropDraft.fy };
  });
  box.addEventListener('pointermove', ev => {
    if (!drag || !img.naturalWidth) return;
    const W = box.clientWidth, H = box.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight;
    const base = cropDraft.fit === 'contain' ? Math.min(W / nw, H / nh) : Math.max(W / nw, H / nh);
    const freeX = W - nw * base * cropDraft.zoom, freeY = H - nh * base * cropDraft.zoom;
    if (Math.abs(freeX) > 0.5) cropDraft.fx = clamp(drag.fx + (ev.clientX - drag.x) / freeX, 0, 1);
    if (Math.abs(freeY) > 0.5) cropDraft.fy = clamp(drag.fy + (ev.clientY - drag.y) / freeY, 0, 1);
    renderCrop();
  });
  const end = () => { if (drag) { drag = null; commitCrop(); } };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('wheel', ev => {
    ev.preventDefault();
    cropDraft.zoom = clamp(cropDraft.zoom * (ev.deltaY < 0 ? 1.06 : 1 / 1.06), 1, 3);
    renderCrop(); commitCrop();
  }, { passive: false });
  $('#crop-zoom').addEventListener('input', ev => { cropDraft.zoom = ev.target.value / 100; renderCrop(); commitCrop(); });
  $('#crop-fit').addEventListener('click', ev => {
    const b = ev.target.closest('[data-val]'); if (!b) return;
    cropDraft.fit = b.dataset.val; renderCrop(); commitCrop();
  });
  $('#crop-align').addEventListener('click', ev => {
    const b = ev.target.closest('[data-a]'); if (!b) return;
    [cropDraft.fx, cropDraft.fy] = b.dataset.a.split(',').map(Number);
    renderCrop(); commitCrop();
  });
  $('#crop-reset').onclick = () => { cropDraft = { fit: 'cover', fx: 0.5, fy: 0.5, zoom: 1 }; renderCrop(); commitCrop(); };
  $('#crop-cancel').onclick = () => closeCrop(false);
  $('#crop-done').onclick = () => closeCrop(true);
  $('#crop-modal').addEventListener('click', ev => { if (ev.target.id === 'crop-modal') closeCrop(true); });
  addEventListener('keydown', ev => {
    if (cropIdx === null) return;
    if (ev.key === 'Escape') closeCrop(false);
    if (ev.key === 'Enter') closeCrop(true);
  });
}

// ---------------------------------------------------------------- 전체 재생 순서 미리보기
let playing = null;
async function playAllPreview() {
  const btn = $('#btn-playall-preview');
  if (playing) { playing.stop = true; return; }
  playing = { stop: false };
  btn.textContent = '■ 미리보기 멈추기';
  const order = [-1, ...S.items.map((_, i) => i)];
  for (const idx of order) {
    if (playing.stop) break;
    $$('#pages .el-img').forEach(el => el.classList.toggle('playing', +el.dataset.idx === idx));
    const li = $(`#song-list .song[data-i="${idx}"]`);
    if (li) { li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash'); li.scrollIntoView({ block: 'nearest' }); }
    await new Promise(r => setTimeout(r, idx === -1 ? 1200 : 800));
  }
  $$('#pages .el-img').forEach(el => el.classList.remove('playing'));
  playing = null;
  btn.textContent = '▶ 전체 재생 순서 미리보기';
}

// ---------------------------------------------------------------- 백업 / 복원 (이미지 포함 JSON)
async function toDataURL(src) {
  const blob = await (await fetch(src)).blob();
  return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
}
async function backup() {
  busy(true, '백업 파일 만드는 중…');
  try {
    const copy = JSON.parse(JSON.stringify(S));
    for (const it of [copy.playAll, ...copy.items]) if (it.src) it.src = await toDataURL(it.src);
    const blob = new Blob([JSON.stringify(copy)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(S.title || '송카드').replace(/[\\/:*?"<>|]/g, '_')}_백업.json`;
    a.click();
    toast('💾 백업 파일을 저장했어요');
  } catch (err) { toast('⚠️ ' + err.message); } finally { busy(false); }
}
async function restore(file) {
  busy(true, '백업 불러오는 중…');
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.items)) throw new Error('송카드 백업 파일이 아니에요');
    for (const it of [data.playAll, ...data.items]) {
      if (it && it.src && it.src.startsWith('data:')) {
        const blob = await (await fetch(it.src)).blob();
        it.src = (await uploadFile(new File([blob], 'image'))).url;
      }
    }
    S = Object.assign(defaultState(), data);
    changed();
    toast('📥 백업을 불러왔어요');
  } catch (err) { toast('⚠️ ' + err.message); } finally { busy(false); }
}

// ---------------------------------------------------------------- 제목 글꼴 (이 컴퓨터에 설치된 폰트 중에서)
// free: 무료 폰트(OFL 등, 상업적 이용 가능) / os: 운영체제 기본 폰트(인쇄물에 사용 가능)
const FONT_CANDIDATES = [
  { label: 'Pretendard', names: ['Pretendard', 'Pretendard Variable'], lic: 'free' },
  { label: 'SUIT', names: ['SUIT', 'SUIT Variable'], lic: 'free' },
  { label: '본고딕 (Noto Sans KR)', names: ['Noto Sans KR', 'Noto Sans CJK KR', 'Source Han Sans K', 'Source Han Sans KR'], lic: 'free' },
  { label: '본명조 (Noto Serif KR)', names: ['Noto Serif KR', 'Noto Serif CJK KR', 'Source Han Serif K', 'Source Han Serif KR'], lic: 'free' },
  { label: '나눔고딕', names: ['NanumGothic', 'Nanum Gothic', '나눔고딕'], lic: 'free' },
  { label: '나눔명조', names: ['NanumMyeongjo', 'Nanum Myeongjo', '나눔명조'], lic: 'free' },
  { label: '나눔스퀘어', names: ['NanumSquare', 'NanumSquareOTF', '나눔스퀘어'], lic: 'free' },
  { label: '나눔스퀘어 라운드', names: ['NanumSquareRound', 'NanumSquareRoundOTF', '나눔스퀘어라운드', '나눔스퀘어 라운드'], lic: 'free' },
  { label: '나눔바른고딕', names: ['NanumBarunGothic', 'Nanum Barun Gothic', '나눔바른고딕'], lic: 'free' },
  { label: '나눔손글씨 펜', names: ['Nanum Pen Script', 'Nanum Pen', 'NanumPen', '나눔손글씨 펜'], lic: 'free' },
  { label: '나눔손글씨 붓', names: ['Nanum Brush Script', 'Nanum Brush', 'NanumBrush', '나눔손글씨 붓'], lic: 'free' },
  { label: '스포카 한 산스 Neo', names: ['Spoqa Han Sans Neo', 'Spoqa Han Sans'], lic: 'free' },
  { label: 'Gothic A1', names: ['Gothic A1'], lic: 'free' },
  { label: 'IBM Plex Sans KR', names: ['IBM Plex Sans KR'], lic: 'free' },
  { label: '고운돋움', names: ['Gowun Dodum'], lic: 'free' },
  { label: '고운바탕', names: ['Gowun Batang'], lic: 'free' },
  { label: '주아', names: ['Jua', 'BM JUA', 'BM JUA_TTF', 'BM JUA_OTF'], lic: 'free' },
  { label: '도현', names: ['Do Hyeon', 'BM DoHyeon', 'BM DoHyeon_TTF'], lic: 'free' },
  { label: '검은고딕', names: ['Black Han Sans'], lic: 'free' },
  { label: '개구', names: ['Gaegu'], lic: 'free' },
  { label: '감자꽃', names: ['Gamja Flower'], lic: 'free' },
  { label: '하이멜로디', names: ['Hi Melody'], lic: 'free' },
  { label: '동글', names: ['Dongle'], lic: 'free' },
  { label: '해바라기', names: ['Sunflower'], lic: 'free' },
  { label: '푸어스토리', names: ['Poor Story'], lic: 'free' },
  { label: '싱글데이', names: ['Single Day'], lic: 'free' },
  { label: '귀여운 글꼴', names: ['Cute Font'], lic: 'free' },
  { label: '연성', names: ['Yeon Sung'], lic: 'free' },
  { label: '스타일리시', names: ['Stylish'], lic: 'free' },
  { label: '송명', names: ['Song Myung'], lic: 'free' },
  { label: '동해독도', names: ['East Sea Dokdo'], lic: 'free' },
  { label: 'G마켓 산스', names: ['Gmarket Sans', 'GmarketSans', 'Gmarket Sans TTF'], lic: 'free' },
  { label: 'Apple SD 산돌고딕 Neo', names: ['Apple SD Gothic Neo', 'AppleSDGothicNeo'], lic: 'os' },
  { label: 'Apple 명조', names: ['AppleMyungjo'], lic: 'os' },
  { label: '맑은 고딕', names: ['Malgun Gothic', '맑은 고딕'], lic: 'os' },
  { label: '바탕', names: ['Batang', '바탕'], lic: 'os' },
  { label: '굴림', names: ['Gulim', '굴림'], lic: 'os' },
  { label: 'Helvetica Neue (영문)', names: ['Helvetica Neue'], lic: 'os' },
  { label: 'Avenir Next (영문)', names: ['Avenir Next'], lic: 'os' },
  { label: 'Georgia (영문)', names: ['Georgia'], lic: 'os' },
  { label: 'Arial Rounded (영문)', names: ['Arial Rounded MT Bold'], lic: 'os' },
];
let installedFonts = [];   // [{label, family, lic}]
let fontTarget = 'titleFont'; // 글꼴 목록이 바꾸는 대상: titleFont | captionFont
let extraFonts = [];       // 그 밖의 설치 폰트 [{label, family, lic:'other'}]

function fontInstalled(name) {
  const ctx = measureCtx, txt = 'Abgy가나다한글123';
  for (const base of ['monospace', 'serif', 'sans-serif']) {
    ctx.font = `72px ${base}`; const a = ctx.measureText(txt).width;
    ctx.font = `72px "${name}", ${base}`; const b = ctx.measureText(txt).width;
    if (Math.abs(a - b) > 0.5) return true;
  }
  return false;
}
function detectFonts() {
  installedFonts = [];
  for (const c of FONT_CANDIDATES) {
    const fam = c.names.find(fontInstalled);
    if (fam) installedFonts.push({ label: c.label, family: fam, lic: c.lic });
  }
  // 저장된 글꼴이 목록에 없으면(다른 컴퓨터에서 고른 경우 등) 함께 보여 줌
  for (const k of ['titleFont', 'captionFont'])
    if (S[k] && !installedFonts.some(f => f.family === S[k]) && !extraFonts.some(f => f.family === S[k]))
      extraFonts.unshift({ label: S[k], family: S[k], lic: 'other' });
  renderFontList();
}
async function loadMoreFonts() {
  if (!window.queryLocalFonts) return toast('이 브라우저는 지원하지 않아요 (Chrome·Edge에서 사용 가능)');
  try {
    const list = await window.queryLocalFonts();
    const known = new Set([...installedFonts, ...extraFonts].map(f => f.family));
    const fams = [...new Set(list.map(f => f.family))].filter(f => !known.has(f) && !f.startsWith('.')).sort((a, b) => a.localeCompare(b, 'ko'));
    extraFonts.push(...fams.map(f => ({ label: f, family: f, lic: 'other' })));
    loadMoreFonts.done = true;
    renderFontList();
    toast(`설치된 폰트 ${fams.length}개를 더 불러왔어요`);
  } catch (_) { toast('폰트 목록 권한이 허용되지 않았어요'); }
}
function renderFontList() {
  const box = $('#font-list');
  if (!box) return;
  const btn = f => `<button data-font="${esc(f.family)}"><span class="fs" style="font-family:&quot;${esc(f.family)}&quot;, ${esc(FONT)}"></span><small>${esc(f.label)}</small></button>`;
  const group = (title, arr) => (arr.length ? `<div class="font-group">${title}</div>` + arr.map(btn).join('') : '');
  box.innerHTML =
    `<button data-font=""><span class="fs" style="font-family:${esc(FONT)}"></span><small>기본 글꼴</small></button>` +
    group('무료 폰트 · 상업적 이용 가능', installedFonts.filter(f => f.lic === 'free')) +
    group('컴퓨터 기본 폰트 · 인쇄물 사용 가능', installedFonts.filter(f => f.lic === 'os')) +
    group('그 밖의 설치 폰트 · 라이선스는 폰트마다 확인', extraFonts);
  $('#btn-more-fonts').style.display = window.queryLocalFonts && !loadMoreFonts.done ? '' : 'none';
  syncFontList();
}
function syncFontList() {
  const cur = S[fontTarget] || '';
  const sample = fontTarget === 'titleFont' ? (S.title || '우리 아이 첫 동요') : ((S.items.find(it => it.caption) || {}).caption || '반짝반짝 작은 별');
  $$('#font-target [data-ft]').forEach(b => b.classList.toggle('on', b.dataset.ft === fontTarget));
  const nm = f => { const x = [...installedFonts, ...extraFonts].find(e => e.family === f); return f ? (x ? x.label : f) : '기본 글꼴'; };
  const cur2 = $('#font-current');
  if (cur2) cur2.textContent = `대표 제목: ${nm(S.titleFont)} · 곡 제목: ${nm(S.captionFont)}`;
  $$('#font-list [data-font]').forEach(b => {
    b.classList.toggle('on', b.dataset.font === cur);
    b.querySelector('.fs').textContent = sample;
  });
  const h = $('#font-hint');
  if (h) {
    const missing = [S.titleFont, S.captionFont].find(f => f && !fontInstalled(f));
    h.textContent = missing
      ? `⚠ “${missing}” 글꼴이 이 컴퓨터에 없어서 기본 글꼴로 보여요.`
      : `이 컴퓨터에 설치된 폰트만 보여요 (${installedFonts.length}개). 눈누·Google Fonts 등에서 무료 폰트를 설치하면 여기에 자동으로 나타나요.`;
    h.classList.toggle('warn-text', !!missing);
  }
}

// ---------------------------------------------------------------- 시작
(async () => {
  buildStatic();
  await load();
  changed();
  detectFonts();
  $('#font-list').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-font]'); if (!btn) return;
    S[fontTarget] = btn.dataset.font; changed();
  });
  $('#font-target').addEventListener('click', ev => {
    const b = ev.target.closest('[data-ft]'); if (!b) return;
    fontTarget = b.dataset.ft; syncFontList();
  });
  $('#btn-more-fonts').onclick = loadMoreFonts;
  // 웹폰트/시스템 폰트가 준비되면 글자 크기 맞춤을 다시 계산
  document.fonts?.ready.then(() => renderPreview());
})();
})();
