(function (global) {
  'use strict';

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined) continue;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (children) {
      const list = Array.isArray(children) ? children : [children];
      for (const c of list) {
        if (c === null || c === undefined) continue;
        node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return node;
  }

  function setText(node, value) {
    if (!node) return;
    const str = value == null ? '' : String(value);
    if (node.textContent !== str) node.textContent = str;
  }

  function clearEl(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function computeRemainingSeconds(countdown) {
    if (!countdown) return 0;
    const base = Math.max(0, Number(countdown.remainingSeconds) || 0);
    if (!countdown.running || !countdown.startedAt) return base;
    const elapsed = Math.floor((Date.now() - Number(countdown.startedAt)) / 1000);
    return Math.max(0, base - Math.max(0, elapsed));
  }

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  }

  function scaleStage() {
    const stage = document.querySelector('.stage');
    if (!stage) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw === 1920 && vh === 1080) {
      stage.style.transform = 'none';
      return;
    }
    const scale = Math.min(vw / 1920, vh / 1080);
    stage.style.transform = `scale(${scale})`;
  }

  const INTRO_SELECTOR = '.anim-wipe, .anim-pop, .anim-slam-l, .anim-slam-r';
  let lastIntroReplayAt = 0;

  function replayIntro() {
    const now = Date.now();
    if (now - lastIntroReplayAt < 120) return;
    lastIntroReplayAt = now;
    const nodes = document.querySelectorAll(INTRO_SELECTOR);
    if (!nodes.length) return;
    nodes.forEach((n) => n.classList.add('intro-reset'));
    void document.body.offsetWidth;
    nodes.forEach((n) => n.classList.remove('intro-reset'));
  }

  function connect(onState) {
    let latestState = null;
    let retryTimer = null;
    let es = null;
    let lastIntroNonce = null;

    let isAdminPreview = false;
    try {
      isAdminPreview = new URLSearchParams(window.location.search).get('preview') === '1' ||
        (window.parent && window.parent !== window && Boolean(window.parent.__EHB_ADMIN__));
    } catch {}

    scaleStage();
    window.addEventListener('resize', scaleStage);

    window.addEventListener('obsSourceActiveChanged', (e) => {
      if (e && e.detail && e.detail.active) replayIntro();
    });
    window.addEventListener('obsSourceVisibleChanged', (e) => {
      if (e && e.detail && e.detail.visible) replayIntro();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) replayIntro();
    });

    function applyState(state) {
      latestState = state;
      const nonce = state && typeof state.introNonce === 'number' ? state.introNonce : 0;
      if (lastIntroNonce !== null && nonce !== lastIntroNonce) {
        replayIntro();
      }
      lastIntroNonce = nonce;
      if (typeof onState === 'function') onState(state);
    }

    window.addEventListener('message', (e) => {
      if (!e || !e.data) return;
      if (e.data.type === 'ehb-replay-intro') replayIntro();
      else if (e.data.type === 'ehb-state' && e.data.state) applyState(e.data.state);
    });

    function openStream() {
      if (es) es.close();
      es = new EventSource('/api/events');
      es.addEventListener('state', (ev) => {
        try {
          applyState(JSON.parse(ev.data));
        } catch {}
      });
      es.onerror = () => {
        if (es) es.close();
        clearTimeout(retryTimer);
        retryTimer = setTimeout(openStream, 1500);
      };
    }

    if (isAdminPreview) {
      try {
        if (window.parent && window.parent.__EHB_LATEST_STATE__) {
          applyState(window.parent.__EHB_LATEST_STATE__);
        }
        window.parent.postMessage({ type: 'ehb-preview-ready' }, '*');
      } catch {}
    } else {
      fetch('/api/state', { cache: 'no-store' })
        .then((r) => r.json())
        .then(applyState)
        .catch(() => {});
      openStream();
      window.addEventListener('beforeunload', () => {
        clearTimeout(retryTimer);
        if (es) { es.close(); es = null; }
      });
    }

    return { getState: () => latestState };
  }

  // ==================== OFFLINE QR CODE GENERATOR (VERSIONS 1..6, ECC L) ====================
  const QR_TOTAL_CW = [0, 26, 44, 70, 100, 134, 172];
  const QR_DATA_CW = [0, 19, 34, 55, 80, 108, 136];
  const QR_ECC_CW = [0, 7, 10, 15, 20, 26, 36];
  const QR_ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEcc(data, eccCount) {
    const gen = rsGeneratorPoly(eccCount);
    const res = new Uint8Array(data.length + eccCount);
    res.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coeff = res[i];
      if (coeff !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coeff);
        }
      }
    }
    return res.slice(data.length);
  }

  function encodeQrMatrix(text) {
    const bytes = new TextEncoder().encode(String(text || 'https://kick.com/ehbkr'));
    let ver = 1;
    while (ver <= 6 && bytes.length + 2 > QR_DATA_CW[ver]) ver++;
    if (ver > 6) ver = 6;
    const maxPayload = QR_DATA_CW[ver] - 2;
    const payload = bytes.slice(0, maxPayload);
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(0b0100, 4);
    pushBits(payload.length, 8);
    for (const b of payload) pushBits(b, 8);
    pushBits(0, Math.min(4, QR_DATA_CW[ver] * 8 - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    const dataBytes = new Uint8Array(QR_DATA_CW[ver]);
    for (let i = 0; i < bits.length / 8; i++) {
      let v = 0;
      for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
      dataBytes[i] = v;
    }
    const pads = [0xec, 0x11];
    for (let i = bits.length / 8, p = 0; i < QR_DATA_CW[ver]; i++, p ^= 1) dataBytes[i] = pads[p];
    const ecc = rsComputeEcc(dataBytes, QR_ECC_CW[ver]);
    const codewords = new Uint8Array(QR_TOTAL_CW[ver]);
    codewords.set(dataBytes, 0);
    codewords.set(ecc, dataBytes.length);

    const n = ver * 4 + 17;
    const m = Array.from({ length: n }, () => new Int8Array(n));
    const isFunc = Array.from({ length: n }, () => new Uint8Array(n));
    const setFunc = (r, c, dark) => {
      if (r >= 0 && r < n && c >= 0 && c < n) { m[r][c] = dark ? 1 : 0; isFunc[r][c] = 1; }
    };
    const drawFinder = (top, left) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(top + dr, left + dc, dark);
        }
      }
    };
    drawFinder(0, 0); drawFinder(0, n - 7); drawFinder(n - 7, 0);
    const align = QR_ALIGN[ver];
    for (const r of align) {
      for (const c of align) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
    for (let i = 8; i < n - 8; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }
    setFunc(n - 8, 8, true);
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) { setFunc(8, i, false); setFunc(i, 8, false); }
      if (i < 8) { setFunc(8, n - 1 - i, false); if (i < 7) setFunc(n - 1 - i, 8, false); }
    }
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) {
        for (let j = 0; j < 2; j++) {
          const col = right - j;
          const upward = ((right + 1) & 2) === 0;
          const row = upward ? n - 1 - vert : vert;
          if (!isFunc[row][col]) {
            let bit = 0;
            if (bitIdx < totalBits) { bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1; bitIdx++; }
            m[row][col] = bit ^ (((row + col) % 2 === 0) ? 1 : 0);
          }
        }
      }
    }
    const fmt = 0b111011111000100;
    for (let i = 0; i < 6; i++) setFunc(8, i, (fmt >> i) & 1);
    setFunc(8, 7, (fmt >> 6) & 1);
    setFunc(8, 8, (fmt >> 7) & 1);
    setFunc(7, 8, (fmt >> 8) & 1);
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, (fmt >> i) & 1);
    for (let i = 0; i < 8; i++) setFunc(8, n - 1 - i, (fmt >> i) & 1);
    for (let i = 8; i < 15; i++) setFunc(n - 15 + i, 8, (fmt >> i) & 1);
    setFunc(n - 8, 8, 1);
    return m;
  }

  function renderQrSvg(container, text) {
    if (!container) return;
    const matrix = encodeQrMatrix(text);
    const n = matrix.length;
    const pad = 2;
    const size = n + pad * 2;
    const parts = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) parts.push(`M${c + pad},${r + pad}h1v1h-1z`);
      }
    }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('shape-rendering', 'crispEdges');
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('width', String(size));
    bg.setAttribute('height', String(size));
    bg.setAttribute('fill', '#FFFFFF');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', parts.join(''));
    path.setAttribute('fill', '#0D0914');
    svg.appendChild(bg);
    svg.appendChild(path);
    clearEl(container);
    container.appendChild(svg);
  }

  global.EHBBroadcast = {
    el,
    setText,
    clearEl,
    computeRemainingSeconds,
    formatMMSS,
    replayIntro,
    connect,
    renderQrSvg
  };
})(window);
