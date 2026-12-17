'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { installObsCollection, getObsSetupStatus } = require('./obs-setup');

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PUSHER_WS_URL = 'wss://ws-us2.pusher.com/app/34bf7a0ff419a2a775b9?protocol=7&client=js&version=8.4.0-rc2&flash=false';

const OVERLAY_ROUTES = [
  { id: 'starting-soon', title: 'Starting Soon', path: '/overlays/starting-soon.html', type: 'Opaque 16:9', desc: 'Kinetic purple halftone blade, stacked hollow+solid title, timer & agenda' },
  { id: 'ingame', title: 'In-Game HUD', path: '/overlays/ingame.html', type: 'Transparent', desc: 'Frameless L-bracket cam HUD, live Kick goal bar, socials & alerts' },
  { id: 'just-chatting', title: 'Just Chatting', path: '/overlays/just-chatting.html', type: 'Aperture 16:9', desc: 'Studio cam aperture, topic ribbon & real live Kick chat feed' },
  { id: 'brb', title: 'Be Right Back', path: '/overlays/brb.html', type: 'Opaque / Cam Window', desc: 'Motion intermission blade, timer, cutout & optional live cam aperture' },
  { id: 'ending', title: 'Stream Ending', path: '/overlays/ending.html', type: 'Opaque 16:9', desc: 'Kinetic outro screen, socials, next stream strip & Kick QR' },
  { id: 'alerts', title: 'Alerts & Goal Layer', path: '/overlays/alerts.html', type: 'Transparent', desc: 'Real Kick Follow/Sub/Gift/Raid alerts, live goal & pop-out lower third' },
  { id: 'stinger', title: 'Stinger Transition', path: '/overlays/stinger.html', type: '1080p60 WebM', desc: '4-blade purple comic slash transition — saves directly for OBS Auto-Setup' }
];

const BUILTIN_ASSETS = [
  { id: 'ehb-avatar', name: 'EHBKR Logo Avatar', url: '/assets/avatar.jpg', category: 'brand', builtin: true },
  { id: 'char-chill', name: 'Cutout — Bomber Chill', url: '/assets/char-chill.png', category: 'character', builtin: true },
  { id: 'char-gamer', name: 'Cutout — Headset Gamer', url: '/assets/char-gamer.png', category: 'character', builtin: true },
  { id: 'char-boss', name: 'Cutout — Sunglasses Boss', url: '/assets/char-boss.png', category: 'character', builtin: true }
];

const DEFAULT_STATE = {
  introNonce: 0,
  brand: {
    name: 'EHBKR',
    kickSlug: 'ehbkr',
    kickUrl: 'https://kick.com/ehbkr',
    kickDisplay: 'KICK.COM/EHBKR',
    tagline: 'LIVE ON KICK',
    socials: [
      { platform: 'KICK', handle: 'kick.com/ehbkr', enabled: true },
      { platform: 'INSTAGRAM', handle: '@ehb.kr', enabled: true },
      { platform: 'TIKTOK', handle: '@ehb.kr', enabled: true },
      { platform: 'DISCORD', handle: 'discord.gg/ehbkr', enabled: false }
    ]
  },
  kickLive: {
    connected: false,
    wsConnected: false,
    slug: 'ehbkr',
    channelId: null,
    chatroomId: null,
    followersCount: 30,
    isLive: false,
    viewers: 0,
    lastSyncAt: null,
    error: ''
  },
  chatMessages: [],
  countdown: {
    durationSeconds: 300,
    remainingSeconds: 300,
    running: false,
    startedAt: null
  },
  starting: {
    headline: 'STARTING SOON',
    subline: 'GET READY — STREAM IS WARMING UP',
    timerLabel: 'GOING LIVE IN',
    character: '/assets/char-chill.png',
    nowPlaying: 'CHILL BEATS // KICK STREAM',
    showAgenda: true,
    showQr: true,
    agenda: [
      'JUST CHATTING & CATCH UP',
      'MAIN GAMEPLAY SESSION',
      'LATE NIGHT CHILL & CHAT'
    ]
  },
  ingame: {
    camPosition: 'bottom-left',
    camAspect: '16:9',
    camSize: 'md',
    showCamFrame: true,
    showSocialPill: true,
    showChatBox: false,
    useBuiltInChat: true,
    showGoalBar: true,
    showLiveBadge: true,
    socialRotateSec: 7
  },
  chatting: {
    topicKicker: 'CURRENT TOPIC',
    topicTitle: 'JUST CHATTING // HANGING WITH CHAT',
    showTicker: true,
    showChatHeader: true,
    useBuiltInChat: true,
    chatTitle: 'KICK LIVE CHAT',
    characterBadge: '/assets/avatar.jpg'
  },
  brb: {
    headline: 'BE RIGHT BACK',
    subline: 'QUICK BREAK — STAY TUNED',
    timerLabel: 'BACK IN',
    character: '/assets/char-gamer.png',
    showCamWindow: false,
    showTimer: true
  },
  ending: {
    headline: 'STREAM ENDING',
    subline: 'THANKS FOR HANGING OUT ON KICK!',
    nextStream: 'SEE YOU NEXT STREAM • FOLLOW AT KICK.COM/EHBKR',
    character: '/assets/char-boss.png',
    showQr: true
  },
  goal: {
    visible: true,
    autoSyncKick: true,
    label: 'KICK FOLLOWER GOAL',
    current: 30,
    target: 50
  },
  lowerThird: {
    visible: false,
    position: 'left',
    kicker: 'LIVE ON KICK',
    headline: 'EHBKR',
    subline: 'KICK.COM/EHBKR',
    photo: '/assets/char-chill.png'
  },
  alert: {
    nonce: 0,
    type: 'FOLLOW',
    title: 'NEW FOLLOWER',
    name: 'VIEWER_NAME',
    message: 'WELCOME TO THE STREAM!',
    character: '/assets/char-chill.png',
    sound: '/assets/sfx/alert-follow.mp3',
    soundEnabled: true,
    volume: 0.30,
    durationMs: 6000,
    presets: {
      FOLLOW: {
        title: 'NEW FOLLOWER',
        character: '/assets/char-chill.png',
        sound: '/assets/sfx/alert-follow.mp3',
        durationMs: 5500
      },
      SUB: {
        title: 'NEW SUBSCRIBER',
        character: '/assets/char-boss.png',
        sound: '/assets/sfx/alert-sub.mp3',
        durationMs: 6500
      },
      GIFT: {
        title: 'GIFTED SUBS',
        character: '/assets/char-boss.png',
        sound: '/assets/sfx/alert-gift.mp3',
        durationMs: 7000
      },
      RAID: {
        title: 'INCOMING RAID',
        character: '/assets/char-gamer.png',
        sound: '/assets/sfx/alert-raid.mp3',
        durationMs: 7500
      }
    }
  },
  ticker: {
    visible: true,
    tag: 'EHBKR',
    speedSeconds: 34,
    items: [
      'LIVE AT KICK.COM/EHBKR',
      'DROP A FOLLOW & JOIN CHAT',
      'GAMING + JUST CHATTING',
      'GOOD VIBES ONLY'
    ]
  }
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2'
};

const EXT_FOR_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg'
};

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function deepMerge(target, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return target;
  for (const key of Object.keys(patch)) {
    const val = patch[key];
    if (val && typeof val === 'object' && !Array.isArray(val) && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      deepMerge(target[key], val);
    } else if (val !== undefined) {
      target[key] = val;
    }
  }
  return target;
}

function getLocalIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
    }
  }
  return ips;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache'
  });
  res.end(body);
}

function readRawBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error('File exceeds 25 MB limit.'), { statusCode: 413 }));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return readRawBody(req, maxBytes).then((buf) => {
    try {
      const text = buf.toString('utf8');
      return text ? JSON.parse(text) : {};
    } catch {
      throw Object.assign(new Error('Invalid JSON'), { statusCode: 400 });
    }
  });
}

function serveFile(res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const noCache = ext === '.html' || ext === '.css' || ext === '.js';
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': noCache ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function fetchKickChannelJson(slug) {
  const url = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
  if (process.platform === 'win32') {
    return new Promise((resolve, reject) => {
      execFile('curl.exe', ['-sS', '--max-time', '8', '-A', CHROME_UA, '-H', 'Accept: application/json', url], {
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024
      }, (err, stdout) => {
        if (err) return reject(err);
        try {
          const parsed = JSON.parse(String(stdout || ''));
          if (!parsed || typeof parsed !== 'object') return reject(new Error('Empty Kick response'));
          resolve(parsed);
        } catch (parseErr) {
          reject(new Error(`Kick parse failed: ${parseErr.message}`));
        }
      });
    });
  }
  return fetch(url, { headers: { 'User-Agent': CHROME_UA, Accept: 'application/json' } })
    .then(async (r) => {
      if (!r.ok) throw new Error(`Kick HTTP ${r.status}`);
      return await r.json();
    });
}

function createBroadcastServer(options = {}) {
  const PORT = Number(options.port || process.env.PORT) || 3850;
  const PUBLIC_DIR = options.publicDir || path.join(__dirname, 'public');
  const DATA_DIR = options.dataDir || path.join(__dirname, 'data');
  const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
  const OBS_ASSETS_DIR = options.obsAssetsDir || path.join(__dirname, 'obs-assets');
  const STINGER_FILE = path.join(OBS_ASSETS_DIR, 'ehbkr-stinger.webm');
  const STATE_FILE = path.join(DATA_DIR, 'state.json');

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(OBS_ASSETS_DIR, { recursive: true });

  if (options.bundledStingerPath && fs.existsSync(options.bundledStingerPath) && !fs.existsSync(STINGER_FILE)) {
    try { fs.copyFileSync(options.bundledStingerPath, STINGER_FILE); } catch {}
  }

  function loadState() {
    const base = deepClone(DEFAULT_STATE);
    try {
      if (fs.existsSync(STATE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        const merged = deepMerge(base, parsed);
        merged.chatMessages = [];
        return merged;
      }
    } catch (err) {
      console.error('[state] load failed, using defaults:', err.message);
    }
    saveState(base);
    return base;
  }

  function saveState(s) {
    const toSave = { ...s, chatMessages: [] };
    const tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(toSave, null, 2), 'utf8');
    fs.renameSync(tmp, STATE_FILE);
  }

  let state = loadState();
  const sseClients = new Set();

  function broadcastState() {
    const payload = `event: state\ndata: ${JSON.stringify(state)}\n\n`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  }

  function getUploadedAssets() {
    if (!fs.existsSync(UPLOADS_DIR)) return [];
    return fs.readdirSync(UPLOADS_DIR)
      .filter((f) => /\.(png|jpe?g|webp|gif|svg)$/i.test(f))
      .map((f) => ({
        id: 'up-' + f,
        name: f.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
        filename: f,
        url: '/uploads/' + encodeURIComponent(f),
        category: 'custom',
        builtin: false
      }));
  }

  // ==================== REAL LIVE KICK CONNECTOR ====================
  let kickWs = null;
  let kickPingTimer = null;
  let kickReconnectTimer = null;
  let activeSubscribedKey = '';
  let lastKnownFollowers = null;
  let ssePingTimer = null;
  let kickPollTimer = null;

  function fireAlert(type, title, name, message, character, extra = {}) {
    const normType = String(type || 'FOLLOW').toUpperCase();
    const prevAlert = state.alert || {};
    const preset = (prevAlert.presets && prevAlert.presets[normType]) || DEFAULT_STATE.alert.presets[normType] || DEFAULT_STATE.alert.presets.FOLLOW;
    state.alert = {
      ...prevAlert,
      nonce: (Number(prevAlert.nonce) || 0) + 1,
      type: normType,
      title: String(title || preset.title || 'NEW ALERT'),
      name: String(name || 'VIEWER'),
      message: String(message || 'WELCOME TO THE STREAM!'),
      character: String(character || preset.character || '/assets/char-boss.png'),
      sound: String(extra.sound || preset.sound || '/assets/sfx/alert-follow.mp3'),
      durationMs: Math.max(2500, Math.min(15000, Number(extra.durationMs || preset.durationMs || prevAlert.durationMs) || 6000)),
      soundEnabled: prevAlert.soundEnabled !== false,
      volume: Number.isFinite(Number(prevAlert.volume)) ? Math.max(0, Math.min(1, Number(prevAlert.volume))) : 0.30,
      presets: prevAlert.presets || deepClone(DEFAULT_STATE.alert.presets)
    };
    saveState(state);
    broadcastState();
  }

  function pushKickChat(user, text, color) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    const list = Array.isArray(state.chatMessages) ? state.chatMessages : [];
    list.push({
      id: crypto.randomBytes(4).toString('hex'),
      user: String(user || 'anon'),
      color: color || '#A84BFF',
      text: cleanText,
      ts: Date.now()
    });
    state.chatMessages = list.slice(-25);
    broadcastState();
  }

  function handlePusherPayload(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const ev = msg && msg.event;
    if (!ev) return;

    if (ev === 'pusher:connection_established') {
      state.kickLive.wsConnected = true;
      const chId = state.kickLive.channelId;
      const roomId = state.kickLive.chatroomId;
      if (roomId && kickWs && kickWs.readyState === 1) {
        kickWs.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: `chatrooms.${roomId}.v2` } }));
      }
      if (chId && kickWs && kickWs.readyState === 1) {
        kickWs.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: `channel.${chId}` } }));
      }
      broadcastState();
      return;
    }

    let data = msg.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch {}
    }

    if (ev === 'App\\Events\\ChatMessageEvent' && data) {
      const sender = data.sender || {};
      pushKickChat(sender.username || 'viewer', data.content || '', sender.identity && sender.identity.color);
      return;
    }

    if (ev === 'App\\Events\\FollowersUpdated' && data) {
      const count = Number(data.followersCount);
      if (!Number.isNaN(count)) {
        const prev = lastKnownFollowers;
        lastKnownFollowers = count;
        state.kickLive.followersCount = count;
        if (state.goal && state.goal.autoSyncKick !== false) state.goal.current = count;
        if (prev !== null && count > prev) {
          const who = data.username || `FOLLOWER #${count}`;
          fireAlert('FOLLOW', 'NEW KICK FOLLOWER', who, `TOTAL FOLLOWERS: ${count}`, '/assets/char-chill.png');
        } else {
          saveState(state);
          broadcastState();
        }
      }
      return;
    }

    if (ev === 'App\\Events\\SubscriptionEvent' && data) {
      const months = Number(data.months) || 1;
      fireAlert('SUB', 'NEW SUBSCRIBER', data.username || 'SUBSCRIBER', `${months} MONTH SUB ON KICK!`, '/assets/char-boss.png');
      return;
    }

    if (ev === 'App\\Events\\GiftedSubscriptionsEvent' && data) {
      const cnt = (Array.isArray(data.gifted_usernames) && data.gifted_usernames.length) || Number(data.gift_count) || 1;
      fireAlert('GIFT', 'GIFTED SUBS', data.gifter_username || 'GENEROUS VIEWER', `GIFTED ${cnt} SUB${cnt > 1 ? 'S' : ''} TO CHAT!`, '/assets/char-boss.png');
      return;
    }

    if ((ev === 'App\\Events\\StreamHostEvent' || ev === 'App\\Events\\ChatroomHostEvent') && data) {
      const viewers = Number(data.number_viewers || data.viewers || 0);
      fireAlert('RAID', 'INCOMING KICK RAID', data.host_username || 'STREAMER', viewers > 0 ? `RAIDING WITH ${viewers} VIEWERS!` : 'INCOMING HOST / RAID!', '/assets/char-gamer.png');
    }
  }

  function connectKickPusher(forceReconnect) {
    const chId = state.kickLive.channelId;
    const roomId = state.kickLive.chatroomId;
    if (!chId && !roomId) return;
    const subKey = `${chId || ''}:${roomId || ''}`;
    if (!forceReconnect && kickWs && kickWs.readyState <= 1 && activeSubscribedKey === subKey) return;

    activeSubscribedKey = subKey;
    clearInterval(kickPingTimer);
    clearTimeout(kickReconnectTimer);
    if (kickWs) {
      try { kickWs.close(); } catch {}
      kickWs = null;
    }

    if (typeof WebSocket !== 'function') return;
    try {
      const ws = new WebSocket(PUSHER_WS_URL);
      kickWs = ws;
      ws.addEventListener('message', (ev) => handlePusherPayload(ev.data));
      ws.addEventListener('open', () => {
        kickPingTimer = setInterval(() => {
          if (ws.readyState === 1) {
            try { ws.send(JSON.stringify({ event: 'pusher:ping', data: {} })); } catch {}
          }
        }, 25000);
      });
      ws.addEventListener('close', () => {
        clearInterval(kickPingTimer);
        state.kickLive.wsConnected = false;
        broadcastState();
        clearTimeout(kickReconnectTimer);
        kickReconnectTimer = setTimeout(() => connectKickPusher(true), 6000);
      });
      ws.addEventListener('error', () => {
        state.kickLive.wsConnected = false;
      });
    } catch (err) {
      state.kickLive.wsConnected = false;
      state.kickLive.error = err.message;
    }
  }

  async function syncKickChannel(forceWs) {
    const slug = String((state.brand && state.brand.kickSlug) || 'ehbkr').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'ehbkr';
    try {
      const data = await fetchKickChannelJson(slug);
      const followers = Number(data.followers_count);
      const prev = lastKnownFollowers;
      if (!Number.isNaN(followers)) lastKnownFollowers = followers;

      const live = data.livestream || null;
      state.kickLive = {
        ...state.kickLive,
        connected: Boolean(data.id),
        slug,
        channelId: data.id || null,
        chatroomId: (data.chatroom && data.chatroom.id) || null,
        followersCount: !Number.isNaN(followers) ? followers : state.kickLive.followersCount,
        isLive: Boolean(live),
        viewers: live ? Number(live.viewer_count) || 0 : 0,
        lastSyncAt: Date.now(),
        error: ''
      };

      if (state.goal && state.goal.autoSyncKick !== false && !Number.isNaN(followers)) {
        state.goal.current = followers;
      }

      if (prev !== null && !Number.isNaN(followers) && followers > prev && !state.kickLive.wsConnected) {
        fireAlert('FOLLOW', 'NEW KICK FOLLOWER', `FOLLOWER #${followers}`, `NOW AT ${followers} FOLLOWERS!`, '/assets/char-chill.png');
      } else {
        saveState(state);
        broadcastState();
      }

      connectKickPusher(Boolean(forceWs));
      return true;
    } catch (err) {
      state.kickLive.connected = false;
      state.kickLive.error = err.message;
      broadcastState();
      return false;
    }
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Filename, X-Category');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (pathname === '/api/state' && req.method === 'GET') {
      return sendJson(res, 200, state);
    }

    if (pathname === '/api/state' && req.method === 'POST') {
      try {
        const prevSlug = state.brand && state.brand.kickSlug;
        const patch = await readJsonBody(req);
        deepMerge(state, patch);
        if (state.goal && state.goal.autoSyncKick !== false && state.kickLive && state.kickLive.connected) {
          state.goal.current = state.kickLive.followersCount;
        }
        saveState(state);
        broadcastState();
        if (state.brand && state.brand.kickSlug && state.brand.kickSlug !== prevSlug) {
          syncKickChannel(true);
        }
        return sendJson(res, 200, state);
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
    }

    if (pathname === '/api/reset' && req.method === 'POST') {
      state = deepClone(DEFAULT_STATE);
      saveState(state);
      await syncKickChannel(true);
      return sendJson(res, 200, state);
    }

    if (pathname === '/api/kick/sync' && req.method === 'POST') {
      await syncKickChannel(true);
      return sendJson(res, 200, state);
    }

    if (pathname === '/api/alert' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        fireAlert(body.type, body.title, body.name, body.message, body.character, {
          icon: body.icon,
          sound: body.sound,
          durationMs: body.durationMs
        });
        return sendJson(res, 200, state);
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
    }

    if (pathname === '/api/save-stinger' && req.method === 'POST') {
      try {
        const buf = await readRawBody(req, 25 * 1024 * 1024);
        if (!buf.length) return sendJson(res, 400, { error: 'Empty stinger file.' });
        await fs.promises.writeFile(STINGER_FILE, buf);
        return sendJson(res, 200, { saved: true, path: STINGER_FILE, bytes: buf.length });
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
    }

    if (pathname === '/api/obs-setup/status' && req.method === 'GET') {
      return sendJson(res, 200, getObsSetupStatus({ dataDir: DATA_DIR, stingerPath: STINGER_FILE }));
    }

    if (pathname === '/api/obs-setup/run' && req.method === 'POST') {
      try {
        const result = installObsCollection({ port: PORT, dataDir: DATA_DIR, stingerPath: STINGER_FILE });
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    }

    if (pathname === '/api/assets' && req.method === 'GET') {
      return sendJson(res, 200, { assets: [...BUILTIN_ASSETS, ...getUploadedAssets()] });
    }

    if (pathname === '/api/assets' && req.method === 'POST') {
      try {
        const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        let buf;
        let mime;
        let rawFilename = 'asset';
        let category = 'custom';

        if (EXT_FOR_MIME[contentType]) {
          mime = contentType;
          buf = await readRawBody(req, 25 * 1024 * 1024);
          if (!buf.length) return sendJson(res, 400, { error: 'Empty image file.' });
          try { rawFilename = decodeURIComponent(String(req.headers['x-filename'] || 'asset')); } catch { rawFilename = String(req.headers['x-filename'] || 'asset'); }
          category = String(req.headers['x-category'] || 'custom');
        } else {
          const body = await readJsonBody(req, 25 * 1024 * 1024);
          const dataUrl = String(body.dataUrl || '');
          const sep = dataUrl.indexOf(';base64,');
          if (!dataUrl.startsWith('data:') || sep === -1) return sendJson(res, 400, { error: 'Unsupported image format.' });
          mime = dataUrl.slice(5, sep).toLowerCase();
          if (!EXT_FOR_MIME[mime]) return sendJson(res, 400, { error: 'Unsupported image format.' });
          buf = Buffer.from(dataUrl.slice(sep + 8), 'base64');
          rawFilename = String(body.filename || 'asset');
          category = String(body.category || 'custom');
        }

        const ext = EXT_FOR_MIME[mime] || '.png';
        const rawBase = rawFilename.replace(/\.[^.]+$/, '');
        const safeBase = rawBase.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'asset';
        const unique = crypto.randomBytes(3).toString('hex');
        const finalName = `${safeBase}-${unique}${ext}`;
        await fs.promises.writeFile(path.join(UPLOADS_DIR, finalName), buf);
        return sendJson(res, 201, {
          asset: {
            id: 'up-' + finalName,
            name: rawBase.slice(0, 40) || safeBase,
            filename: finalName,
            url: '/uploads/' + encodeURIComponent(finalName),
            category,
            builtin: false
          }
        });
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
    }

    if (pathname.startsWith('/api/assets/') && req.method === 'DELETE') {
      const targetName = path.basename(pathname.slice('/api/assets/'.length));
      const safePath = path.resolve(UPLOADS_DIR, targetName);
      if (!safePath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return sendJson(res, 403, { error: 'Forbidden' });
      if (fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
        return sendJson(res, 200, { deleted: targetName });
      }
      return sendJson(res, 404, { error: 'Asset not found' });
    }

    if (pathname === '/api/info' && req.method === 'GET') {
      return sendJson(res, 200, {
        port: PORT,
        localUrl: `http://localhost:${PORT}`,
        lanUrls: getLocalIps().map((ip) => `http://${ip}:${PORT}`),
        sseClientCount: sseClients.size,
        stingerExists: fs.existsSync(STINGER_FILE),
        stingerPath: STINGER_FILE,
        obsSetup: getObsSetupStatus({ dataDir: DATA_DIR, stingerPath: STINGER_FILE }),
        kickLive: state.kickLive,
        overlays: OVERLAY_ROUTES
      });
    }

    if (pathname === '/favicon.ico') return serveFile(res, path.join(PUBLIC_DIR, 'assets', 'avatar.jpg'));

    if (pathname.startsWith('/uploads/')) {
      const rel = pathname.slice('/uploads/'.length);
      const resolved = path.resolve(UPLOADS_DIR, rel);
      if (!resolved.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
      return serveFile(res, resolved);
    }

    if (pathname.startsWith('/obs-assets/')) {
      const rel = pathname.slice('/obs-assets/'.length);
      const resolved = path.resolve(OBS_ASSETS_DIR, rel);
      if (!resolved.startsWith(path.resolve(OBS_ASSETS_DIR) + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
      return serveFile(res, resolved);
    }

    const reqPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolvedPublic = path.resolve(PUBLIC_DIR, reqPath);
    if (resolvedPublic !== path.resolve(PUBLIC_DIR) && !resolvedPublic.startsWith(path.resolve(PUBLIC_DIR) + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    return serveFile(res, resolvedPublic);
  });

  function start() {
    return new Promise((resolve, reject) => {
      ssePingTimer = setInterval(() => {
        for (const res of sseClients) {
          try { res.write(': ping\n\n'); } catch { sseClients.delete(res); }
        }
      }, 15000);

      syncKickChannel(true);
      kickPollTimer = setInterval(() => syncKickChannel(false), 20000);

      server.once('error', (err) => reject(err));
      server.listen(PORT, '0.0.0.0', () => {
        console.log('');
        console.log('====================================================');
        console.log('  EHBKR — KICK STREAM BROADCAST SUITE');
        console.log('====================================================');
        console.log(`  Control Panel : http://localhost:${PORT}`);
        for (const ip of getLocalIps()) console.log(`  LAN Remote    : http://${ip}:${PORT}`);
        console.log(`  Overlays      : http://localhost:${PORT}/overlays/<name>.html`);
        console.log('====================================================');
        console.log('');
        resolve(server);
      });
    });
  }

  function stop() {
    clearInterval(ssePingTimer);
    clearInterval(kickPollTimer);
    clearInterval(kickPingTimer);
    clearTimeout(kickReconnectTimer);
    if (kickWs) { try { kickWs.close(); } catch {} kickWs = null; }
    for (const res of sseClients) { try { res.end(); } catch {} }
    sseClients.clear();
    server.close();
  }

  return { server, start, stop, getState: () => state, syncKickChannel };
}

if (require.main === module) {
  createBroadcastServer().start().catch((err) => {
    console.error('[server] failed to start:', err.message);
    process.exit(1);
  });
}

module.exports = { createBroadcastServer, DEFAULT_STATE, OVERLAY_ROUTES };
