(function (global) {
  'use strict';

  const { el, setText, clearEl, renderQrSvg } = global.EHBBroadcast;

  function renderTicker(barEl, trackEl, state) {
    if (!barEl || !trackEl || !state) return;
    const tk = state.ticker || {};
    barEl.classList.toggle('is-hidden', tk.visible === false);

    const tagNode = barEl.querySelector('.ticker-tag-text');
    if (tagNode) setText(tagNode, tk.tag || (state.brand && state.brand.name) || 'EHB.KR');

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
      children.push(el('img', { className: 'lt-cutout', src: lt.photo, alt: lt.headline || 'EHB.KR' }));
    }
    children.push(el('div', { className: 'lt-text-col' }, [
      el('div', { className: 'lt-kicker', text: lt.kicker || 'LIVE ON KICK' }),
      el('div', { className: 'lt-headline', text: lt.headline || 'EHB.KR' }),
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

  function createAlertController(wrapEl) {
    let lastNonce = null;
    let hideTimer = null;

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

      clearEl(wrapEl);
      const children = [
        el('div', { className: 'alert-ribbon-bg' }),
        el('div', { className: 'alert-flash-slash' })
      ];
      if (a.character) {
        children.push(el('img', { className: 'alert-char', src: a.character, alt: a.name || '' }));
      }
      children.push(el('div', { className: 'alert-body' }, [
        el('div', { className: 'alert-type-chip', text: `${a.type || 'FOLLOW'} // ${a.title || 'NEW ALERT'}` }),
        el('div', { className: 'alert-name', text: a.name || 'VIEWER' }),
        a.message ? el('div', { className: 'alert-msg', text: a.message }) : null
      ]));
      wrapEl.appendChild(el('div', { className: 'alert-ribbon' }, children));

      clearTimeout(hideTimer);
      wrapEl.classList.remove('is-active');
      void wrapEl.offsetWidth;
      wrapEl.classList.add('is-active');
      const dur = Math.max(2500, Math.min(15000, Number(a.durationMs) || 5500));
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
