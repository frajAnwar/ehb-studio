(function () {
  'use strict';

  window.__EHB_ADMIN__ = true;
  const { el, setText, clearEl, computeRemainingSeconds, formatMMSS } = window.EHBBroadcast;

  const SCENES = [
    { id: 'starting-soon', name: 'Starting Soon', tag: 'FULL', transparent: false, path: '/overlays/starting-soon.html', desc: 'Countdown, agenda, Kick QR, floating cutout & ticker.' },
    { id: 'ingame', name: 'In-Game HUD', tag: 'OVER GAME', transparent: true, path: '/overlays/ingame.html', desc: 'Clean webcam frame, rotating socials, optional goal bar & chat.' },
    { id: 'just-chatting', name: 'Just Chatting', tag: 'APERTURE', transparent: true, path: '/overlays/just-chatting.html', desc: 'Studio cam cutout, live topic card & transparent Kick chat frame.' },
    { id: 'brb', name: 'Be Right Back', tag: 'FULL / CAM', transparent: true, path: '/overlays/brb.html', desc: 'Intermission screen with timer + optional live cam window.' },
    { id: 'ending', name: 'Stream Ending', tag: 'FULL', transparent: false, path: '/overlays/ending.html', desc: 'Outro wrap-up, next stream note, socials & Kick QR.' },
    { id: 'alerts', name: 'Alerts & Goal Layer', tag: 'OVER ANY', transparent: true, path: '/overlays/alerts.html', desc: 'Universal transparent layer for Kick alerts, Goal & Lower Third.' }
  ];

  let state = null;
  let assets = [];
  let activeSceneId = 'starting-soon';
  let simulateCamBg = true;
  let adminEs = null;
  const dirtyInputs = new Set();
  const debounceTimers = new Map();

  function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t || !msg) return;
    setText(t, msg);
    t.classList.add('is-show');
    clearTimeout(t._tid);
    t._tid = setTimeout(() => t.classList.remove('is-show'), 2200);
  }

  function withPreviewParam(p) {
    return p.includes('?') ? `${p}&preview=1` : `${p}?preview=1`;
  }

  function pushStateToPreview() {
    if (!state) return;
    window.__EHB_LATEST_STATE__ = state;
    const frame = document.getElementById('sc-iframe');
    if (frame && frame.contentWindow) {
      try { frame.contentWindow.postMessage({ type: 'ehb-state', state }, '*'); } catch {}
    }
  }

  function scaleMonitorIframe() {
    const box = document.querySelector('.monitor-box');
    const frame = document.getElementById('sc-iframe');
    if (!box || !frame) return;
    const w = box.clientWidth;
    if (w > 0) frame.style.transform = `scale(${w / 1920})`;
  }

  window.addEventListener('resize', scaleMonitorIframe);
  window.addEventListener('message', (e) => {
    if (e && e.data && e.data.type === 'ehb-preview-ready') pushStateToPreview();
  });

  async function postJson(url, body, toastMsg) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    const next = await res.json();
    if (!res.ok) throw new Error(next.error || 'Request failed');
    state = next;
    renderAll();
    if (toastMsg) showToast(toastMsg);
    return next;
  }

  function patchState(patch, toastMsg) {
    return postJson('/api/state', patch, toastMsg);
  }

  function autoPatch(key, patchBuilder, delayMs = 260) {
    clearTimeout(debounceTimers.get(key));
    debounceTimers.set(key, setTimeout(() => {
      dirtyInputs.delete(key);
      patchState(patchBuilder());
    }, delayMs));
  }

  document.addEventListener('input', (e) => {
    if (e.target && e.target.id) dirtyInputs.add(e.target.id);
  });

  async function prepareUploadBlob(file) {
    const type = file.type || 'image/png';
    if (type === 'image/svg+xml' || type === 'image/gif') return { blob: file, mime: type, filename: file.name };
    try {
      const bmp = await createImageBitmap(file);
      const w = bmp.width, h = bmp.height;
      if (w <= 1024 && h <= 1024 && file.size <= 250 * 1024) {
        bmp.close();
        return { blob: file, mime: type, filename: file.name };
      }
      const scale = Math.min(1, 1024 / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      let blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.92));
      let mime = 'image/webp';
      if (!blob || blob.type !== 'image/webp') {
        blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        mime = 'image/png';
      }
      if (!blob) return { blob: file, mime: type, filename: file.name };
      const filename = mime === 'image/webp' ? file.name.replace(/\.[^.]+$/, '') + '.webp' : file.name;
      return { blob, mime, filename };
    } catch {
      return { blob: file, mime: type, filename: file.name };
    }
  }

  async function uploadAssetFile(file) {
    showToast('Uploading ' + file.name + '...');
    const { blob, mime, filename } = await prepareUploadBlob(file);
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: {
        'Content-Type': mime,
        'X-Filename': encodeURIComponent(filename),
        'X-Category': 'custom'
      },
      body: blob
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    if (data.asset && !assets.some((a) => a.url === data.asset.url)) assets.push(data.asset);
    showToast('Uploaded ' + filename);
    return data.asset;
  }

  function makeInput(id, label, value, onChangePatch) {
    const inp = el('input', { type: 'text', id, value: value == null ? '' : String(value) });
    inp.addEventListener('input', () => autoPatch(id, () => onChangePatch(inp.value)));
    return el('div', { className: 'field' }, [el('label', { for: id, text: label }), inp]);
  }

  function makeToggle(id, label, checked, onChange) {
    const cb = el('input', { type: 'checkbox', id });
    cb.checked = Boolean(checked);
    cb.addEventListener('change', () => onChange(cb.checked));
    return el('label', { className: 'toggle-line', for: id }, [el('span', { text: label }), cb]);
  }

  function makeCharPicker(currentUrl, onPick) {
    const fileIn = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
    fileIn.addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const up = await uploadAssetFile(f);
      onPick(up.url);
      e.target.value = '';
    });

    const list = assets.length ? assets : [
      { url: '/assets/char-chill.png', name: 'Chill' },
      { url: '/assets/char-gamer.png', name: 'Gamer' },
      { url: '/assets/char-boss.png', name: 'Boss' },
      { url: '/assets/avatar.jpg', name: 'Logo' }
    ];

    const grid = el('div', { className: 'char-picker-grid' }, list.map((a) =>
      el('button', {
        className: 'char-thumb-btn' + (a.url === currentUrl ? ' is-selected' : ''),
        type: 'button',
        onClick: () => onPick(a.url)
      }, [
        el('img', { src: a.url, alt: a.name }),
        el('span', { text: a.name.replace(/^Cutout — /i, '').slice(0, 12) })
      ])
    ));

    return el('div', {}, [
      grid,
      fileIn,
      el('button', { className: 'btn sm', type: 'button', text: '+ Upload Custom PNG Cutout', onClick: () => fileIn.click() })
    ]);
  }

  function selectScene(sceneId) {
    activeSceneId = sceneId;
    const sc = SCENES.find((s) => s.id === sceneId) || SCENES[0];
    document.querySelectorAll('#scene-list .scene-item').forEach((b) => {
      b.classList.toggle('is-selected', b.dataset.sceneId === sc.id);
    });
    setText(document.getElementById('sc-title'), sc.name);
    setText(document.getElementById('sc-desc'), sc.desc);
    const fullUrl = window.location.origin + sc.path;
    setText(document.getElementById('sc-url-txt'), fullUrl);
    document.getElementById('sc-open-tab').href = sc.path;

    const frame = document.getElementById('sc-iframe');
    const previewUrl = withPreviewParam(sc.path);
    if (frame.getAttribute('src') !== previewUrl) frame.setAttribute('src', previewUrl);

    updateCamSimUi();
    lastInlineSig = '';
    renderInlineControls();
    scaleMonitorIframe();
  }

  function updateCamSimUi() {
    const sc = SCENES.find((s) => s.id === activeSceneId) || SCENES[0];
    const showSim = sc.transparent && simulateCamBg;
    document.getElementById('sc-sim-bg').classList.toggle('is-hidden', !showSim);
    const btn = document.getElementById('sc-cam-sim');
    btn.style.display = sc.transparent ? 'inline-flex' : 'none';
    setText(btn, simulateCamBg ? 'Cam Preview: ON' : 'Cam Preview: OFF');
  }

  function renderSceneList() {
    const list = document.getElementById('scene-list');
    clearEl(list);
    SCENES.forEach((sc) => {
      list.appendChild(el('button', {
        className: 'scene-item' + (sc.id === activeSceneId ? ' is-selected' : ''),
        'data-scene-id': sc.id,
        onClick: () => selectScene(sc.id)
      }, [
        el('span', { className: 'scene-item-name', text: sc.name }),
        el('span', { className: 'scene-item-tag', text: sc.tag })
      ]));
    });
  }

  function renderSocialsMini() {
    const box = document.getElementById('socials-mini');
    if (!box || !state) return;
    const socials = (state.brand && state.brand.socials) || [];
    const sig = JSON.stringify(socials);
    if (box.dataset.sig === sig && dirtyInputs.size) return;
    box.dataset.sig = sig;
    clearEl(box);
    socials.forEach((s, idx) => {
      const id = `soc-h-${idx}`;
      const row = el('div', { style: 'display:flex;gap:6px;margin-bottom:6px;align-items:center' });
      const chk = el('input', { type: 'checkbox', 'aria-label': `Show ${s.platform}` });
      chk.checked = s.enabled !== false;
      chk.addEventListener('change', () => {
        const next = socials.map((it, i) => i === idx ? { ...it, enabled: chk.checked } : it);
        patchState({ brand: { socials: next } });
      });
      const inp = el('input', { type: 'text', id, value: s.handle || '', 'aria-label': `${s.platform} handle` });
      inp.addEventListener('input', () => autoPatch(id, () => {
        const next = (state.brand.socials || []).map((it, i) => i === idx ? { ...it, handle: inp.value } : it);
        return { brand: { socials: next } };
      }));
      row.appendChild(chk);
      row.appendChild(el('span', { style: 'width:68px;font-family:var(--font-cond);font-size:12px;font-weight:700;color:var(--muted)', text: s.platform }));
      row.appendChild(inp);
      box.appendChild(row);
    });
  }

  function buildTickerCard(prefix) {
    const tk = state.ticker || {};
    const ta = el('textarea', { id: `${prefix}-tk-items`, rows: '3', text: (tk.items || []).join('\n') });
    ta.addEventListener('input', () => autoPatch(ta.id, () => ({
      ticker: { items: ta.value.split('\n').map((s) => s.trim()).filter(Boolean) }
    })));
    return el('div', { className: 'panel-card' }, [
      el('div', { className: 'card-head' }, [el('h3', { text: 'Bottom Ticker Bar' })]),
      makeToggle(`${prefix}-tk-vis`, 'Show Bottom Ticker', tk.visible !== false, (v) => patchState({ ticker: { visible: v } })),
      el('div', { className: 'field' }, [el('label', { for: ta.id, text: 'Lines (1 per line)' }), ta])
    ]);
  }

  let previewAudio = null;
  function playControlSfx(url, vol) {
    try {
      if (previewAudio) {
        previewAudio.pause();
        previewAudio.currentTime = 0;
      }
      const audio = new Audio(url);
      audio.volume = Math.max(0, Math.min(1, Number.isFinite(Number(vol)) ? Number(vol) : 0.30));
      previewAudio = audio;
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  function buildAlertCard(prefix) {
    const a = state.alert || {};
    const vol = Number.isFinite(Number(a.volume)) ? Math.max(0, Math.min(1, Number(a.volume))) : 0.30;
    const nameIn = el('input', { type: 'text', id: `${prefix}-al-name`, placeholder: 'Optional custom viewer name' });
    const msgIn = el('input', { type: 'text', id: `${prefix}-al-msg`, placeholder: 'Optional custom message' });

    const fireSamples = {
      FOLLOW: { title: 'NEW FOLLOWER', name: 'KICK_FAN', msg: 'WELCOME TO EHBKR STREAM!', style: 'border-color:#53FC18;color:#53FC18;' },
      SUB:    { title: 'VIP SUBSCRIBER', name: 'ROYAL_VIP', msg: '3 MONTH SUB ON KICK!', style: 'border-color:#A84BFF;color:#D8B4FE;' },
      GIFT:   { title: 'GIFTED SUBS', name: 'BIG_GIFTER', msg: 'GIFTED 5 SUBS TO CHAT!', style: 'border-color:#FFFFFF;color:#FFFFFF;' },
      RAID:   { title: 'INCOMING KICK RAID', name: 'SQUAD_LEADER', msg: 'RAIDING WITH 42 VIEWERS!', style: 'border-color:#53FC18;background:rgba(139,31,255,0.22);color:#FFFFFF;' }
    };

    const fireBtn = (type) => {
      const sp = fireSamples[type];
      return el('button', {
        className: 'btn sm',
        style: sp.style,
        text: `${type} Alert`,
        onClick: () => postJson('/api/alert', {
          type,
          title: sp.title,
          name: nameIn.value.trim() || sp.name,
          message: msgIn.value.trim() || sp.msg
        }, `${type} Alert fired!`)
      });
    };

    const volLbl = el('span', { style: 'font-family:var(--font-cond);font-weight:700;color:var(--kick-green)', text: `${Math.round(vol * 100)}%` });
    const volSlider = el('input', { type: 'range', id: `${prefix}-al-vol`, min: '0', max: '100', value: String(Math.round(vol * 100)), style: 'width:100%;accent-color:#8B1FFF;' });
    volSlider.addEventListener('input', () => {
      const v = Number(volSlider.value) / 100;
      setText(volLbl, `${Math.round(v * 100)}%`);
      autoPatch(`${prefix}-al-vol`, () => ({ alert: { volume: v } }), 120);
    });

    const sfxBtn = (label, url) => el('button', {
      className: 'btn sm',
      text: label,
      onClick: () => playControlSfx(url, Number(volSlider.value) / 100)
    });

    return el('div', { className: 'panel-card' }, [
      el('div', { className: 'card-head' }, [el('h3', { text: '1-Click Kick Alert Launcher & SFX' })]),
      el('div', { className: 'field-row' }, [
        el('div', { className: 'field' }, [el('label', { for: nameIn.id, text: 'Viewer Name (optional)' }), nameIn]),
        el('div', { className: 'field' }, [el('label', { for: msgIn.id, text: 'Alert Message (optional)' }), msgIn])
      ]),
      el('div', { className: 'btn-row', style: 'margin-bottom:12px' }, [
        fireBtn('FOLLOW'),
        fireBtn('SUB'),
        fireBtn('GIFT'),
        fireBtn('RAID')
      ]),
      makeToggle(`${prefix}-al-sfx`, 'Alert Sound Effects ON/OFF', a.soundEnabled !== false, (v) => patchState({ alert: { soundEnabled: v } })),
      el('div', { className: 'field', style: 'margin-top:8px' }, [
        el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px' }, [
          el('label', { for: volSlider.id, text: 'Alert Sound Volume', style: 'margin:0' }),
          volLbl
        ]),
        volSlider
      ]),
      el('div', { className: 'field', style: 'margin-top:8px' }, [
        el('label', { text: 'Audition Sound Effects (MP3)' }),
        el('div', { className: 'btn-row' }, [
          sfxBtn('Follow SFX', '/assets/sfx/alert-follow.mp3'),
          sfxBtn('Sub SFX', '/assets/sfx/alert-sub.mp3'),
          sfxBtn('Gift SFX', '/assets/sfx/alert-gift.mp3'),
          sfxBtn('Raid SFX', '/assets/sfx/alert-raid.mp3')
        ])
      ])
    ]);
  }

  function buildLowerThirdGoalCard(prefix) {
    const lt = state.lowerThird || {};
    const g = state.goal || {};
    const posRow = el('div', { className: 'seg-row' }, ['left', 'center', 'right'].map((p) =>
      el('button', { className: 'seg-btn' + ((lt.position || 'left') === p ? ' is-selected' : ''), text: p, onClick: () => patchState({ lowerThird: { position: p } }) })
    ));
    return el('div', { className: 'panel-card' }, [
      el('div', { className: 'card-head' }, [
        el('h3', { text: 'Lower Third & Live Kick Goal' }),
        el('button', { className: 'btn sm ' + (lt.visible ? 'primary' : ''), text: lt.visible ? 'LT: ON' : 'LT: OFF', onClick: () => patchState({ lowerThird: { visible: !lt.visible } }) })
      ]),
      el('div', { className: 'field-row' }, [
        makeInput(`${prefix}-lt-k`, 'LT Kicker', lt.kicker, (v) => ({ lowerThird: { kicker: v } })),
        makeInput(`${prefix}-lt-h`, 'LT Headline', lt.headline, (v) => ({ lowerThird: { headline: v } })),
        makeInput(`${prefix}-lt-s`, 'LT Subline', lt.subline, (v) => ({ lowerThird: { subline: v } }))
      ]),
      el('div', { className: 'field' }, [el('label', { text: 'Position' }), posRow]),
      el('div', { className: 'card-head', style: 'margin-top:12px' }, [
        el('h3', { text: 'Kick Follower Goal (Live Synced)' }),
        el('button', { className: 'btn sm ' + (g.visible ? 'primary' : ''), text: g.visible ? 'Goal: ON' : 'Goal: OFF', onClick: () => patchState({ goal: { visible: !g.visible } }) })
      ]),
      makeToggle(`${prefix}-g-auto`, 'Auto-Sync Current Count from Kick API & Pusher', g.autoSyncKick !== false, (v) => patchState({ goal: { autoSyncKick: v } })),
      el('div', { className: 'field-row' }, [
        makeInput(`${prefix}-g-lbl`, 'Goal Label', g.label, (v) => ({ goal: { label: v } })),
        makeInput(`${prefix}-g-cur`, 'Current Followers', g.current, (v) => ({ goal: { current: Number(v) || 0, autoSyncKick: false } })),
        makeInput(`${prefix}-g-tar`, 'Target Goal', g.target, (v) => ({ goal: { target: Math.max(1, Number(v) || 50) } }))
      ])
    ]);
  }

  let lastInlineSig = '';
  function renderInlineControls() {
    if (!state) return;
    const mount = document.getElementById('sc-inline-controls');
    if (mount.contains(document.activeElement) && dirtyInputs.size) return;

    const sig = JSON.stringify({ activeSceneId, assetsLen: assets.length, stateSlice: state[activeSceneId === 'ingame' ? 'ingame' : activeSceneId === 'just-chatting' ? 'chatting' : activeSceneId === 'brb' ? 'brb' : activeSceneId === 'ending' ? 'ending' : activeSceneId === 'alerts' ? 'goal' : 'starting'], alertSfx: { soundEnabled: state.alert && state.alert.soundEnabled, volume: state.alert && state.alert.volume }, goal: state.goal, lt: state.lowerThird, tk: state.ticker });
    if (sig === lastInlineSig) return;
    lastInlineSig = sig;
    clearEl(mount);

    if (activeSceneId === 'starting-soon') {
      const s = state.starting || {};
      const agTa = el('textarea', { id: 'ss-ag-ta', rows: '3', text: (s.agenda || []).join('\n') });
      agTa.addEventListener('input', () => autoPatch('ss-ag-ta', () => ({ starting: { agenda: agTa.value.split('\n').map((x) => x.trim()).filter(Boolean) } })));
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Starting Soon Text & Plan' })]),
        makeInput('ss-hd', 'Headline', s.headline, (v) => ({ starting: { headline: v } })),
        makeInput('ss-sub', 'Subline', s.subline, (v) => ({ starting: { subline: v } })),
        el('div', { className: 'field-row' }, [
          makeInput('ss-tl', 'Timer Label', s.timerLabel, (v) => ({ starting: { timerLabel: v } })),
          makeInput('ss-np', 'Now Playing / Music', s.nowPlaying, (v) => ({ starting: { nowPlaying: v } }))
        ]),
        el('div', { className: 'field' }, [el('label', { for: 'ss-ag-ta', text: "Tonight's Plan (1 per line)" }), agTa]),
        makeToggle('ss-tog-ag', 'Show Plan Card', s.showAgenda !== false, (v) => patchState({ starting: { showAgenda: v } })),
        makeToggle('ss-tog-qr', 'Show Kick QR Code', s.showQr !== false, (v) => patchState({ starting: { showQr: v } }))
      ]));
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Hero Cutout & Ticker' })]),
        el('div', { className: 'field' }, [el('label', { text: 'Pick Character Cutout' }), makeCharPicker(s.character || '/assets/char-chill.png', (u) => patchState({ starting: { character: u } }))]),
        buildTickerCard('ss')
      ]));
      return;
    }

    if (activeSceneId === 'ingame') {
      const ig = state.ingame || {};
      const posBtns = el('div', { className: 'seg-row' }, ['bottom-left', 'top-left', 'bottom-right', 'top-right'].map((p) =>
        el('button', { className: 'seg-btn' + (ig.camPosition === p ? ' is-selected' : ''), text: p, onClick: () => patchState({ ingame: { camPosition: p } }) })
      ));
      const arBtns = el('div', { className: 'seg-row' }, ['16:9', '4:3'].map((a) =>
        el('button', { className: 'seg-btn' + (ig.camAspect === a ? ' is-selected' : ''), text: a, onClick: () => patchState({ ingame: { camAspect: a } }) })
      ));
      const szBtns = el('div', { className: 'seg-row' }, ['sm', 'md', 'lg'].map((z) =>
        el('button', { className: 'seg-btn' + (ig.camSize === z ? ' is-selected' : ''), text: z, onClick: () => patchState({ ingame: { camSize: z } }) })
      ));
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'In-Game Camera Frame Layout' })]),
        el('div', { className: 'field' }, [el('label', { text: 'Camera Corner' }), posBtns]),
        el('div', { className: 'field-row' }, [
          el('div', { className: 'field' }, [el('label', { text: 'Aspect Ratio' }), arBtns]),
          el('div', { className: 'field' }, [el('label', { text: 'Frame Size' }), szBtns])
        ]),
        makeToggle('ig-tog-cam', 'Show Camera Brackets', ig.showCamFrame !== false, (v) => patchState({ ingame: { showCamFrame: v } })),
        makeToggle('ig-tog-soc', 'Show Rotating Social Ribbon', ig.showSocialPill !== false, (v) => patchState({ ingame: { showSocialPill: v } })),
        makeToggle('ig-tog-chat', 'Show Live Kick Chat Box', Boolean(ig.showChatBox), (v) => patchState({ ingame: { showChatBox: v } })),
        makeToggle('ig-tog-bchat', 'Use Built-In Live Kick Chat Feed', ig.useBuiltInChat !== false, (v) => patchState({ ingame: { useBuiltInChat: v } })),
        makeToggle('ig-tog-goal', 'Show Live Goal Bar on In-Game HUD', Boolean(ig.showGoalBar), (v) => patchState({ ingame: { showGoalBar: v } }))
      ]));
      mount.appendChild(buildAlertCard('ig'));
      return;
    }

    if (activeSceneId === 'just-chatting') {
      const jc = state.chatting || {};
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Just Chatting Topic & Chat Frame' })]),
        makeInput('jc-tk', 'Topic Kicker', jc.topicKicker, (v) => ({ chatting: { topicKicker: v } })),
        makeInput('jc-tt', 'Main Topic Title', jc.topicTitle, (v) => ({ chatting: { topicTitle: v } })),
        makeInput('jc-ct', 'Chat Header Title', jc.chatTitle, (v) => ({ chatting: { chatTitle: v } })),
        makeToggle('jc-ch', 'Show Chat Header Bar', jc.showChatHeader !== false, (v) => patchState({ chatting: { showChatHeader: v } })),
        makeToggle('jc-bchat', 'Built-In Live Kick Chat (Off = Transparent OBS Chat Window)', jc.useBuiltInChat !== false, (v) => patchState({ chatting: { useBuiltInChat: v } })),
        makeToggle('jc-tick', 'Show Bottom Ticker', jc.showTicker !== false, (v) => patchState({ chatting: { showTicker: v } }))
      ]));
      mount.appendChild(buildLowerThirdGoalCard('jc'));
      return;
    }

    if (activeSceneId === 'brb') {
      const brb = state.brb || {};
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Be Right Back Settings' })]),
        makeInput('brb-hd', 'Headline', brb.headline, (v) => ({ brb: { headline: v } })),
        makeInput('brb-sub', 'Subline', brb.subline, (v) => ({ brb: { subline: v } })),
        makeInput('brb-tl', 'Timer Label', brb.timerLabel, (v) => ({ brb: { timerLabel: v } })),
        makeToggle('brb-tm', 'Show Countdown', brb.showTimer !== false, (v) => patchState({ brb: { showTimer: v } })),
        makeToggle('brb-cw', 'Show Live Cam Window Instead of Cutout', Boolean(brb.showCamWindow), (v) => patchState({ brb: { showCamWindow: v } }))
      ]));
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Cutout Character & Ticker' })]),
        makeCharPicker(brb.character || '/assets/char-gamer.png', (u) => patchState({ brb: { character: u } })),
        buildTickerCard('brb')
      ]));
      return;
    }

    if (activeSceneId === 'ending') {
      const end = state.ending || {};
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Stream Ending Copy' })]),
        makeInput('end-hd', 'Headline', end.headline, (v) => ({ ending: { headline: v } })),
        makeInput('end-sub', 'Thank You Line', end.subline, (v) => ({ ending: { subline: v } })),
        makeInput('end-nxt', 'Next Stream Banner', end.nextStream, (v) => ({ ending: { nextStream: v } })),
        makeToggle('end-qr', 'Show Kick QR Code', end.showQr !== false, (v) => patchState({ ending: { showQr: v } }))
      ]));
      mount.appendChild(el('div', { className: 'panel-card' }, [
        el('div', { className: 'card-head' }, [el('h3', { text: 'Outro Cutout & Ticker' })]),
        makeCharPicker(end.character || '/assets/char-boss.png', (u) => patchState({ ending: { character: u } })),
        buildTickerCard('end')
      ]));
      return;
    }

    mount.appendChild(buildAlertCard('al'));
    mount.appendChild(buildLowerThirdGoalCard('al'));
  }

  function renderAll() {
    if (!state) return;
    const kl = state.kickLive || {};
    const kickPill = document.getElementById('top-pill-kick');
    if (kickPill) {
      kickPill.classList.toggle('is-on', Boolean(kl.connected));
      const fTxt = kl.connected ? `${kl.followersCount ?? 0} FOLLOWERS` : 'OFFLINE';
      setText(document.getElementById('top-kick-txt'), `KICK: ${fTxt}`);
    }

    const cdRun = Boolean(state.countdown && state.countdown.running);
    document.getElementById('top-pill-timer').classList.toggle('is-on', cdRun);

    const ltOn = Boolean(state.lowerThird && state.lowerThird.visible);
    document.getElementById('top-pill-lt').classList.toggle('is-on', ltOn);
    setText(document.getElementById('top-lt-txt'), ltOn ? 'LOWER THIRD: ON' : 'LOWER THIRD: OFF');

    const gOn = Boolean(state.goal && state.goal.visible);
    document.getElementById('top-pill-goal').classList.toggle('is-on', gOn);
    setText(document.getElementById('top-goal-txt'), gOn ? 'GOAL: ON' : 'GOAL: OFF');

    renderSocialsMini();
    renderInlineControls();
    pushStateToPreview();
  }

  setInterval(() => {
    if (!state) return;
    const fmt = formatMMSS(computeRemainingSeconds(state.countdown));
    setText(document.getElementById('side-clock'), fmt);
    setText(document.getElementById('top-timer-txt'), 'TIMER ' + fmt);
  }, 250);

  document.getElementById('top-pill-kick').addEventListener('click', () => {
    postJson('/api/kick/sync', {}, 'Synced Live Kick Channel');
  });

  document.getElementById('top-pill-timer').addEventListener('click', () => {
    const running = Boolean(state && state.countdown && state.countdown.running);
    const rem = computeRemainingSeconds(state && state.countdown);
    patchState({ countdown: running ? { running: false, remainingSeconds: rem, startedAt: null } : { running: true, remainingSeconds: rem, startedAt: Date.now() } });
  });
  document.getElementById('cd-start').addEventListener('click', () => {
    const rem = computeRemainingSeconds(state && state.countdown) || (state.countdown && state.countdown.durationSeconds) || 300;
    patchState({ countdown: { running: true, remainingSeconds: rem, startedAt: Date.now() } });
  });
  document.getElementById('cd-pause').addEventListener('click', () => {
    const rem = computeRemainingSeconds(state && state.countdown);
    patchState({ countdown: { running: false, remainingSeconds: rem, startedAt: null } });
  });
  document.getElementById('cd-plus60').addEventListener('click', () => {
    const rem = computeRemainingSeconds(state && state.countdown) + 60;
    const running = Boolean(state && state.countdown && state.countdown.running);
    patchState({ countdown: { remainingSeconds: rem, startedAt: running ? Date.now() : null } });
  });
  document.getElementById('cd-reset').addEventListener('click', () => {
    const dur = (state && state.countdown && state.countdown.durationSeconds) || 300;
    patchState({ countdown: { durationSeconds: dur, remainingSeconds: dur, running: false, startedAt: null } });
  });
  document.querySelectorAll('[data-preset-min]').forEach((b) => {
    b.addEventListener('click', () => {
      const sec = Number(b.dataset.presetMin) * 60;
      patchState({ countdown: { durationSeconds: sec, remainingSeconds: sec, running: false, startedAt: null } });
    });
  });

  document.getElementById('top-pill-lt').addEventListener('click', () => {
    patchState({ lowerThird: { visible: !(state && state.lowerThird && state.lowerThird.visible) } });
  });
  document.getElementById('top-pill-goal').addEventListener('click', () => {
    patchState({ goal: { visible: !(state && state.goal && state.goal.visible) } });
  });
  const topAlertCycle = [
    { type: 'FOLLOW', title: 'NEW FOLLOWER', name: 'KICK_FAN', message: 'THANK YOU FOR FOLLOWING EHBKR!' },
    { type: 'SUB', title: 'VIP SUBSCRIBER', name: 'ROYAL_VIP', message: '3 MONTH SUB ON KICK!' },
    { type: 'GIFT', title: 'GIFTED SUBS!', name: 'BIG_GIFTER', message: 'GIFTED 5 SUBS TO CHAT!' },
    { type: 'RAID', title: 'INCOMING KICK RAID', name: 'SQUAD_LEADER', message: 'RAIDING WITH 42 VIEWERS!' }
  ];
  let topAlertIdx = 0;
  document.getElementById('top-test-alert').addEventListener('click', () => {
    const cur = topAlertCycle[topAlertIdx % topAlertCycle.length];
    topAlertIdx++;
    postJson('/api/alert', cur, `${cur.type} Alert Sent`);
  });

  document.getElementById('sc-replay-intro').addEventListener('click', () => {
    const frame = document.getElementById('sc-iframe');
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ type: 'ehb-replay-intro' }, '*');
    patchState({ introNonce: ((state && state.introNonce) || 0) + 1 }, 'Replaying Intro');
  });
  document.getElementById('sc-cam-sim').addEventListener('click', () => { simulateCamBg = !simulateCamBg; updateCamSimUi(); });
  document.getElementById('sc-copy-url').addEventListener('click', () => {
    navigator.clipboard.writeText(document.getElementById('sc-url-txt').textContent).then(() => showToast('OBS URL Copied'));
  });
  document.getElementById('reset-all-btn').addEventListener('click', () => postJson('/api/reset', {}, 'Defaults Restored'));

  const setupDialog = document.getElementById('setup-dialog');
  const openSetupBtn = document.getElementById('open-setup-btn');
  const checkUpdatesBtn = document.getElementById('check-updates-btn');

  document.getElementById('open-setup-btn').addEventListener('click', () => {
    refreshObsSetupStatus(false);
    setupDialog.showModal();
  });
  document.getElementById('close-setup-btn').addEventListener('click', () => setupDialog.close());
  setupDialog.addEventListener('click', (e) => { if (e.target === setupDialog) setupDialog.close(); });
  document.getElementById('setup-stinger-btn').addEventListener('click', () => window.open('/overlays/stinger.html', '_blank'));

  function renderSetupStatus(st) {
    const checklist = document.getElementById('setup-checklist');
    const note = document.getElementById('setup-status-note');
    const meta = document.getElementById('setup-app-meta');
    if (!checklist || !st) return;
    clearEl(checklist);

    const rows = [
      ['OBS Collection File', st.collectionExists ? 'INSTALLED (EHB_KR_Kick_Studio)' : 'NOT INSTALLED YET'],
      ['Purple Wipe Stinger (.webm)', st.stingerExists ? 'READY (1080p60 ALPHA WEBM)' : 'MISSING (Open Stinger tab to save)'],
      ['First-Run Marker', st.markerExists ? 'CONFIGURED' : 'NEEDS SETUP'],
      ['Target OBS Folder', st.obsScenesDir || 'AppData\\Roaming\\obs-studio\\basic\\scenes']
    ];

    rows.forEach(([label, val]) => {
      checklist.appendChild(el('div', { className: 'guide-url-row' }, [
        el('span', { text: label }),
        el('code', { text: val })
      ]));
    });

    if (st.setupDone && st.collectionExists) {
      setText(openSetupBtn, 'OBS Ready');
      setText(note, 'OBS Scene Collection "EHB_KR_Kick_Studio" is installed. Restart OBS Studio if it was open, then pick Scene Collection -> EHB_KR_Kick_Studio. You can re-run setup anytime below.');
      setText(meta, 'Status: Setup complete');
    } else {
      setText(openSetupBtn, 'OBS Setup!');
      setText(note, 'First-time OBS setup is ready. Click "Install / Re-Setup OBS Collection" below to create the EHB_KR_Kick_Studio scene collection and wire all 5 scenes + Purple Wipe transition automatically.');
      setText(meta, 'Status: Action recommended');
    }
  }

  async function refreshObsSetupStatus(autoPrompt) {
    try {
      const r = await fetch('/api/obs-setup/status', { cache: 'no-store' });
      const data = await r.json();
      renderSetupStatus(data);
      if (autoPrompt && !data.setupDone && !setupDialog.open) {
        setupDialog.showModal();
      }
      return data;
    } catch {
      return null;
    }
  }

  document.getElementById('run-obs-setup-btn').addEventListener('click', async () => {
    const btn = document.getElementById('run-obs-setup-btn');
    btn.disabled = true;
    setText(btn, 'Installing...');
    try {
      const r = await fetch('/api/obs-setup/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const res = await r.json();
      if (!r.ok || !res.ok) throw new Error(res.error || 'OBS setup failed');
      await refreshObsSetupStatus(false);
      showToast('OBS Collection Installed — Restart OBS & select EHB_KR_Kick_Studio');
    } catch (err) {
      showToast('Setup error: ' + err.message);
    } finally {
      btn.disabled = false;
      setText(btn, 'Install / Re-Setup OBS Collection');
    }
  });

  function renderDesktopUpdateState(st) {
    if (!checkUpdatesBtn || !st) return;
    if (st.phase === 'downloading') {
      setText(checkUpdatesBtn, `Updating ${st.progress || 0}%`);
    } else if (st.phase === 'downloaded') {
      setText(checkUpdatesBtn, `Restart v${st.latestVersion || ''}`);
    } else if (st.phase === 'checking') {
      setText(checkUpdatesBtn, 'Checking...');
    } else {
      setText(checkUpdatesBtn, `v${st.version || '1.0.0'} • Updates`);
    }
  }

  if (window.EHBDesktop && window.EHBDesktop.isDesktop) {
    window.EHBDesktop.getAppInfo().then((info) => {
      if (info && info.updateState) renderDesktopUpdateState({ ...info.updateState, version: info.version });
    }).catch(() => {});
    window.EHBDesktop.onUpdateState((st) => renderDesktopUpdateState(st));
    checkUpdatesBtn.addEventListener('click', async () => {
      const info = await window.EHBDesktop.getAppInfo().catch(() => null);
      if (info && info.updateState && info.updateState.phase === 'downloaded') {
        await window.EHBDesktop.installUpdate();
        return;
      }
      setText(checkUpdatesBtn, 'Checking...');
      const res = await window.EHBDesktop.checkForUpdates().catch(() => null);
      if (res) {
        renderDesktopUpdateState(res);
        showToast(res.message || 'Checked GitHub Releases');
      } else {
        showToast('Could not reach GitHub Releases');
      }
    });
  } else {
    checkUpdatesBtn.addEventListener('click', () => {
      window.open('https://github.com/frajAnwar/ehb-studio/releases', '_blank');
    });
  }

  const guideDialog = document.getElementById('guide-dialog');
  document.getElementById('open-guide-btn').addEventListener('click', () => guideDialog.showModal());
  document.getElementById('close-guide-btn').addEventListener('click', () => guideDialog.close());
  guideDialog.addEventListener('click', (e) => { if (e.target === guideDialog) guideDialog.close(); });

  const guideList = document.getElementById('guide-url-list');
  SCENES.forEach((sc) => {
    guideList.appendChild(el('div', { className: 'guide-url-row' }, [
      el('span', { text: `${sc.name} (${sc.type})` }),
      el('code', { text: window.location.origin + sc.path })
    ]));
  });

  document.getElementById('sc-iframe').addEventListener('load', pushStateToPreview);

  async function init() {
    renderSceneList();
    selectScene('starting-soon');
    try {
      const aRes = await fetch('/api/assets', { cache: 'no-store' });
      const aData = await aRes.json();
      assets = aData.assets || [];
    } catch {}
    try {
      const iRes = await fetch('/api/info', { cache: 'no-store' });
      const info = await iRes.json();
      setText(document.getElementById('lan-urls-txt'), info.lanUrls && info.lanUrls.length ? info.lanUrls.join('  |  ') : info.localUrl);
      if (info.obsSetup) renderSetupStatus(info.obsSetup);
    } catch {}
    refreshObsSetupStatus(true);

    const badge = document.getElementById('conn-badge');
    adminEs = new EventSource('/api/events');
    adminEs.onopen = () => { setText(badge, 'LIVE'); badge.className = 'conn-dot is-live'; };
    adminEs.addEventListener('state', (ev) => {
      try {
        state = JSON.parse(ev.data);
        setText(badge, 'LIVE'); badge.className = 'conn-dot is-live';
        renderAll();
      } catch {}
    });
    adminEs.onerror = () => { setText(badge, 'OFFLINE'); badge.className = 'conn-dot is-down'; };
    window.addEventListener('beforeunload', () => { if (adminEs) { adminEs.close(); adminEs = null; } });
  }

  init();
})();
