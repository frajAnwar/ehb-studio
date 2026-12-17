(function (global) {
  'use strict';

  const { el, setText, clearEl, renderQrSvg } = global.EHBBroadcast;

  function renderTicker(barEl, trackEl, state) {
    if (!barEl || !trackEl || !state) return;
    const tk = state.ticker || {};
    barEl.classList.toggle('is-hidden', tk.visible === false);

    const tagNode = barEl.querySelector('.ticker-tag-text');
    if (tagNode) setText(tagNode, tk.tag || (state.brand && state.brand.name) || 'EHBKR');

    const endcap = barEl.querySelector('.ticker-endcap');
    if (endcap) setText(endcap, (state.brand && state.brand.kickDisplay) || 'KICK.COM/EHBKR');

    const speed = Math.max(14, Math.min(90, Number(tk.speedSeconds) || 34));
    trackEl.style.setProperty('--ticker-dur', speed + 's');

    const items = Array.isArray(tk.items) && tk.items.length ? tk.items : ['LIVE AT KICK.COM/EHBKR'];
    const sig = JSON.stringify(items);
    if (trackEl.dataset.sig === sig) return;
    trackEl.dataset.sig = sig;

    clearEl(trackEl);
    for (let dup = 0; dup < 2; dup++) {
      items.forEach((text) => {
        trackEl.appendChild(el('span', { className: 'ticker-item', text }));
        trackEl.appendChild(el('span', { className: 'ticker-sep', text: '///' }));
      });
    }
  }

  function renderLowerThird(container, state, options) {
    if (!container || !state) return;
    const lt = state.lowerThird || {};
    const opts = options || {};
    const pos = ['left', 'center', 'right'].includes(lt.position) ? lt.position : 'left';

    container.classList.toggle('is-visible', Boolean(lt.visible));
    container.classList.toggle('has-no-ticker', !opts.tickerVisible);
    container.classList.remove('pos-left', 'pos-center', 'pos-right');
    container.classList.add('pos-' + pos);

    const sig = JSON.stringify({
      pos,
      kicker: lt.kicker || '',
      headline: lt.headline || '',
      subline: lt.subline || '',
      photo: lt.photo || ''
    });
    if (container.dataset.sig === sig) return;
    container.dataset.sig = sig;

    clearEl(container);
    const children = [el('div', { className: 'lt-ribbon-bg' })];
    if (lt.photo) {
      children.push(el('img', { className: 'lt-cutout', src: lt.photo, alt: lt.headline || 'EHBKR' }));
    }
    children.push(el('div', { className: 'lt-text-col' }, [
      el('div', { className: 'lt-kicker', text: lt.kicker || 'LIVE ON KICK' }),
      el('div', { className: 'lt-headline', text: lt.headline || 'EHBKR' }),
      lt.subline ? el('div', { className: 'lt-subline', text: lt.subline }) : null
    ]));
    container.appendChild(el('div', { className: 'lt-ribbon' }, children));
  }

  function renderGoalBar(container, state) {
    if (!container || !state) return;
    const g = state.goal || {};
    container.classList.toggle('is-visible', Boolean(g.visible));
    const cur = Math.max(0, Number(g.current) || 0);
    const target = Math.max(1, Number(g.target) || 50);
    const pct = Math.min(100, Math.round((cur / target) * 100));
    setText(container.querySelector('.goal-label'), g.label || 'KICK FOLLOWER GOAL');
    setText(container.querySelector('.goal-nums'), `${cur} / ${target}`);
    const fill = container.querySelector('.goal-fill');
    if (fill) fill.style.width = pct + '%';
  }

  function renderKickChat(listEl, state) {
    if (!listEl || !state) return;
    const msgs = Array.isArray(state.chatMessages) ? state.chatMessages.slice(-18) : [];
    const sig = JSON.stringify(msgs.map((m) => m.id));
    if (listEl.dataset.sig === sig) return;
    listEl.dataset.sig = sig;
    clearEl(listEl);

    if (!msgs.length) {
      const slug = (state.brand && state.brand.kickSlug) || 'ehbkr';
      listEl.appendChild(el('div', { className: 'kick-chat-empty', text: `KICK.COM/${slug.toUpperCase()} LIVE CHAT READY` }));
      return;
    }

    msgs.forEach((m) => {
      const row = el('div', { className: 'kick-chat-msg' }, [
        el('span', { className: 'kick-chat-user', style: `color:${m.color || '#A84BFF'}`, text: m.user + ':' }),
        el('span', { text: m.text })
      ]);
      listEl.appendChild(row);
    });
  }

  const ALERT_SFX = {
    FOLLOW: '/assets/sfx/alert-follow.mp3',
    SUB: '/assets/sfx/alert-sub.mp3',
    GIFT: '/assets/sfx/alert-gift.mp3',
    RAID: '/assets/sfx/alert-raid.mp3'
  };

  function svgEl(tag, attrs = {}, children = []) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined) {
        node.setAttribute(k === 'className' ? 'class' : k, String(v));
      }
    }
    for (const c of children) {
      if (c) node.appendChild(c);
    }
    return node;
  }

  function buildAlertMark(kind) {
    if (kind === 'FOLLOW') {
      return svgEl('svg', { viewBox: '0 0 36 36', className: 'alert-svg', 'aria-hidden': 'true' }, [
        svgEl('path', { d: 'M18 5v26M5 18h26', stroke: '#53FC18', 'stroke-width': '4.5', 'stroke-linecap': 'square' }),
        svgEl('polygon', { points: '25,4 32,4 28,12 33,12 23,23 26,14 21,14', fill: '#FFFFFF' })
      ]);
    }
    if (kind === 'SUB') {
      return svgEl('svg', { viewBox: '0 0 40 32', className: 'alert-svg', 'aria-hidden': 'true' }, [
        svgEl('polygon', { points: '3,26 6,9 14,17 20,5 26,17 34,9 37,26', fill: '#FFFFFF', stroke: '#0B0811', 'stroke-width': '2', 'stroke-linejoin': 'miter' }),
        svgEl('rect', { x: '4', y: '27', width: '32', height: '4', fill: '#53FC18' })
      ]);
    }
    if (kind === 'GIFT') {
      return svgEl('svg', { viewBox: '0 0 40 40', className: 'alert-svg', 'aria-hidden': 'true' }, [
        svgEl('rect', { x: '5', y: '14', width: '30', height: '7', fill: '#FFFFFF' }),
        svgEl('rect', { x: '8', y: '22', width: '24', height: '14', fill: '#0B0811', stroke: '#FFFFFF', 'stroke-width': '2.5' }),
        svgEl('rect', { x: '18', y: '14', width: '4', height: '22', fill: '#53FC18' }),
        svgEl('polygon', { points: '18,14 10,6 17,6 20,12 23,6 30,6 22,14', fill: '#53FC18' })
      ]);
    }
    return svgEl('svg', { viewBox: '0 0 44 36', className: 'alert-svg', 'aria-hidden': 'true' }, [
      svgEl('polygon', { points: '4,6 16,18 4,30 11,30 23,18 11,6', fill: '#0B0811' }),
      svgEl('polygon', { points: '20,6 32,18 20,30 27,30 39,18 27,6', fill: '#0B0811' })
    ]);
  }

  function createAlertController(wrapEl) {
    let lastNonce = null;
    let hideTimer = null;
    let activeAudio = null;
    const isMutedParam = new URLSearchParams(window.location.search).get('mute') === '1';

    function playSound(soundUrl, volume, enabled) {
      if (isMutedParam || enabled === false || !soundUrl) return;
      try {
        if (activeAudio) {
          activeAudio.pause();
          activeAudio.currentTime = 0;
        }
        const audio = new Audio(soundUrl);
        audio.volume = Math.max(0, Math.min(1, Number.isFinite(Number(volume)) ? Number(volume) : 0.30));
        activeAudio = audio;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
    }

    function buildFollowCard(a) {
      const charEl = a.character ? el('img', { className: 'af-char', src: a.character, alt: a.name || '' }) : null;
      return el('div', { className: 'alert-card alert-follow' }, [
        el('div', { className: 'af-bg' }, [
          el('div', { className: 'af-blade' }),
          el('div', { className: 'af-scan' })
        ]),
        charEl,
        el('div', { className: 'af-body' }, [
          el('div', { className: 'af-tag' }, [
            el('span', { className: 'af-dot' }),
            el('span', { text: a.title || 'NEW FOLLOWER' })
          ]),
          el('div', { className: 'af-name', text: a.name || 'VIEWER' }),
          a.message ? el('div', { className: 'af-msg', text: a.message }) : null
        ]),
        el('div', { className: 'af-mark-box' }, [buildAlertMark('FOLLOW')])
      ]);
    }

    function buildSubCard(a) {
      const charEl = a.character ? el('img', { className: 'as-char', src: a.character, alt: a.name || '' }) : null;
      return el('div', { className: 'alert-card alert-sub' }, [
        el('div', { className: 'as-top-slab' }, [
          el('div', { className: 'as-watermark', text: 'SUBSCRIBER' }),
          el('div', { className: 'as-top-inner' }, [
            el('div', { className: 'as-crown-box' }, [buildAlertMark('SUB')]),
            el('div', { className: 'as-kicker', text: a.title || 'VIP SUBSCRIBER' })
          ])
        ]),
        el('div', { className: 'as-bot-slab' }, [
          el('div', { className: 'as-name', text: a.name || 'SUBSCRIBER' }),
          a.message ? el('div', { className: 'as-msg', text: a.message }) : null
        ]),
        charEl
      ]);
    }

    function buildGiftCard(a, dur) {
      const charEl = a.character ? el('img', { className: 'ag-char', src: a.character, alt: a.name || '' }) : null;
      return el('div', { className: 'alert-card alert-gift', style: `--alert-dur:${dur}ms` }, [
        el('div', { className: 'ag-deck ag-deck-2' }),
        el('div', { className: 'ag-deck ag-deck-1' }),
        el('div', { className: 'ag-plate' }, [
          el('div', { className: 'ag-icon-col' }, [
            buildAlertMark('GIFT'),
            el('div', { className: 'ag-stamp', text: 'GIFT DROP' })
          ]),
          el('div', { className: 'ag-body' }, [
            el('div', { className: 'ag-kicker', text: a.title || 'GIFTED SUBS' }),
            el('div', { className: 'ag-name', text: a.name || 'GENEROUS VIEWER' }),
            a.message ? el('div', { className: 'ag-msg', text: a.message }) : null,
            el('div', { className: 'ag-timer-bar' })
          ])
        ]),
        charEl
      ]);
    }

    function buildRaidCard(a) {
      const charEl = a.character ? el('img', { className: 'ar-char', src: a.character, alt: a.name || '' }) : null;
      const tickerCopy = '/// INCOMING RAID /// KICK LIVE /// INCOMING RAID /// KICK LIVE /// INCOMING RAID /// KICK LIVE ///';
      return el('div', { className: 'alert-card alert-raid' }, [
        el('div', { className: 'ar-rail' }, [
          el('div', { className: 'ar-rail-track', text: tickerCopy })
        ]),
        el('div', { className: 'ar-main' }, [
          el('div', { className: 'ar-left-blade' }),
          charEl,
          el('div', { className: 'ar-slash' }),
          el('div', { className: 'ar-body' }, [
            el('div', { className: 'ar-kicker', text: a.title || 'INCOMING KICK RAID' }),
            el('div', { className: 'ar-name', text: a.name || 'RAIDER' })
          ]),
          el('div', { className: 'ar-right-box' }, [
            buildAlertMark('RAID'),
            el('div', { className: 'ar-stat', text: a.message || 'INCOMING RAIDERS!' })
          ])
        ])
      ]);
    }

    function update(state) {
      if (!wrapEl || !state || !state.alert) return;
      const a = state.alert;
      const nonce = Number(a.nonce) || 0;
      if (lastNonce === null) {
        lastNonce = nonce;
        return;
      }
      if (nonce === lastNonce || nonce <= 0) return;
      lastNonce = nonce;

      const normType = String(a.type || 'FOLLOW').toUpperCase();
      const kind = (normType === 'SUB' || normType === 'GIFT' || normType === 'RAID') ? normType : 'FOLLOW';
      const soundUrl = a.sound || ALERT_SFX[kind];
      const dur = Math.max(2500, Math.min(15000, Number(a.durationMs) || 6000));

      wrapEl.dataset.alertType = kind.toLowerCase();
      clearEl(wrapEl);

      let card;
      if (kind === 'SUB') card = buildSubCard(a);
      else if (kind === 'GIFT') card = buildGiftCard(a, dur);
      else if (kind === 'RAID') card = buildRaidCard(a);
      else card = buildFollowCard(a);

      wrapEl.appendChild(card);

      clearTimeout(hideTimer);
      wrapEl.classList.remove('is-active');
      void wrapEl.offsetWidth;
      wrapEl.classList.add('is-active');
      playSound(soundUrl, a.volume, a.soundEnabled);
      hideTimer = setTimeout(() => wrapEl.classList.remove('is-active'), dur);
    }

    return { update };
  }

  function createSocialRotator(platEl, handleEl) {
    let idx = 0;
    let items = [{ platform: 'KICK', handle: 'kick.com/ehbkr' }];
    let timer = null;
    let currentSec = 7;

    function renderCurrent() {
      if (!items.length) return;
      const cur = items[idx % items.length];
      setText(platEl, cur.platform || 'KICK');
      setText(handleEl, cur.handle || 'kick.com/ehbkr');
    }

    function setItems(brandState, rotateSec) {
      const list = (brandState && Array.isArray(brandState.socials) ? brandState.socials : [])
        .filter((s) => s && s.enabled !== false && s.handle);
      items = list.length ? list : [{ platform: 'KICK', handle: (brandState && brandState.kickDisplay) || 'KICK.COM/EHBKR' }];
      const sec = Math.max(3, Math.min(30, Number(rotateSec) || 7));
      if (sec !== currentSec || !timer) {
        currentSec = sec;
        clearInterval(timer);
        timer = setInterval(() => { idx++; renderCurrent(); }, currentSec * 1000);
      }
      renderCurrent();
    }

    return { setItems };
  }

  function renderQrBox(boxEl, url) {
    if (!boxEl) return;
    const target = url || 'https://kick.com/ehbkr';
    if (boxEl.dataset.qr === target) return;
    boxEl.dataset.qr = target;
    renderQrSvg(boxEl, target);
  }

  global.EHBComponents = {
    renderTicker,
    renderLowerThird,
    renderGoalBar,
    renderKickChat,
    createAlertController,
    createSocialRotator,
    renderQrBox
  };
})(window);
