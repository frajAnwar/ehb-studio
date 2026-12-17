'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CANVAS_UUID = '6c69626f-6273-4c00-9d88-c5136d61696e';

function getObsScenesDir() {
  const appData = process.env.APPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Roaming');
  return path.join(appData, 'obs-studio', 'basic', 'scenes');
}

function getTargetCollectionPath() {
  return path.join(getObsScenesDir(), 'EHB_KR_Kick_Studio.json');
}

function getSetupMarkerPath(dataDir) {
  return path.join(dataDir, '.setup-done');
}

function newBrowserSource(name, url) {
  return {
    prev_ver: 553648131,
    name,
    uuid: crypto.randomUUID(),
    id: 'browser_source',
    versioned_id: 'browser_source',
    settings: {
      url,
      width: 1920,
      height: 1080,
      fps: 60,
      fps_custom: true,
      shutdown: true,
      restart_when_active: true,
      reroute_audio: false
    },
    mixers: 255,
    sync: 0,
    flags: 0,
    volume: 1.0,
    balance: 0.5,
    enabled: true,
    muted: false,
    'push-to-mute': false,
    'push-to-mute-delay': 0,
    'push-to-talk': false,
    'push-to-talk-delay': 0,
    hotkeys: {},
    deinterlace_mode: 0,
    deinterlace_field_order: 0,
    monitoring_type: 0,
    monitoring_enabled: false,
    private_settings: {}
  };
}

function newSceneItem(idNum, src) {
  return {
    name: src.name,
    source_uuid: src.uuid,
    visible: true,
    locked: true,
    rot: 0.0,
    scale_ref: { x: 1920.0, y: 1080.0 },
    align: 5,
    bounds_type: 0,
    bounds_align: 0,
    bounds_crop: false,
    crop_left: 0,
    crop_top: 0,
    crop_right: 0,
    crop_bottom: 0,
    id: idNum,
    group_item_backup: false,
    pos: { x: 0.0, y: 0.0 },
    pos_rel: { x: -1.7777777910232544, y: -1.0 },
    scale: { x: 1.0, y: 1.0 },
    scale_rel: { x: 1.0, y: 1.0 },
    bounds: { x: 0.0, y: 0.0 },
    bounds_rel: { x: 0.0, y: 0.0 },
    scale_filter: 'disable',
    blend_method: 'default',
    blend_type: 'normal',
    show_transition: { duration: 300 },
    hide_transition: { duration: 300 },
    private_settings: {}
  };
}

function newObsScene(sceneName, sourceList) {
  return {
    prev_ver: 553648131,
    name: sceneName,
    uuid: crypto.randomUUID(),
    id: 'scene',
    versioned_id: 'scene',
    settings: {
      id_counter: sourceList.length + 1,
      custom_size: false,
      items: sourceList.map((src, i) => newSceneItem(i + 1, src))
    },
    mixers: 0,
    sync: 0,
    flags: 0,
    volume: 1.0,
    balance: 0.5,
    enabled: true,
    muted: false,
    'push-to-mute': false,
    'push-to-mute-delay': 0,
    'push-to-talk': false,
    'push-to-talk-delay': 0,
    hotkeys: { 'OBSBasic.SelectScene': [] },
    deinterlace_mode: 0,
    deinterlace_field_order: 0,
    monitoring_type: 0,
    monitoring_enabled: false,
    canvas_uuid: CANVAS_UUID,
    private_settings: {}
  };
}

function installObsCollection(options = {}) {
  const port = Number(options.port) || 3850;
  const dataDir = options.dataDir || path.join(__dirname, 'data');
  const stingerPath = options.stingerPath || path.join(__dirname, 'obs-assets', 'ehbkr-stinger.webm');

  const obsScenesDir = getObsScenesDir();
  const targetFile = getTargetCollectionPath();
  const markerFile = getSetupMarkerPath(dataDir);

  fs.mkdirSync(obsScenesDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  const base = `http://localhost:${port}/overlays`;
  const srcStarting = newBrowserSource('EHB Overlay - Starting Soon', `${base}/starting-soon.html`);
  const srcInGame = newBrowserSource('EHB Overlay - In-Game HUD', `${base}/ingame.html`);
  const srcChatting = newBrowserSource('EHB Overlay - Just Chatting', `${base}/just-chatting.html`);
  const srcBrb = newBrowserSource('EHB Overlay - Be Right Back', `${base}/brb.html`);
  const srcEnding = newBrowserSource('EHB Overlay - Stream Ending', `${base}/ending.html`);
  const srcAlerts = newBrowserSource('EHB Overlay - Alerts & Goal', `${base}/alerts.html`);

  const scStarting = newObsScene('EHB - Starting Soon', [srcStarting]);
  const scInGame = newObsScene('EHB - In-Game', [srcInGame, srcAlerts]);
  const scChatting = newObsScene('EHB - Just Chatting', [srcChatting, srcAlerts]);
  const scBrb = newObsScene('EHB - Be Right Back', [srcBrb]);
  const scEnding = newObsScene('EHB - Stream Ending', [srcEnding]);

  const hasStinger = fs.existsSync(stingerPath);
  const stingerForward = stingerPath.replace(/\\/g, '/');

  const transitions = [];
  if (hasStinger) {
    transitions.push({
      name: 'EHB.KR Purple Wipe',
      id: 'obs_stinger_transition',
      settings: {
        path: stingerForward,
        tp_type: 0,
        transition_point: 450,
        audio_monitoring: 0,
        audio_fade_style: 0,
        hw_decode: true
      }
    });
  }

  const collection = {
    name: 'EHB.KR Kick Studio',
    DesktopAudioDevice1: {
      prev_ver: 553648131,
      name: 'Desktop Audio',
      uuid: crypto.randomUUID(),
      id: 'wasapi_output_capture',
      versioned_id: 'wasapi_output_capture',
      settings: { device_id: 'default' },
      mixers: 255,
      sync: 0,
      flags: 0,
      volume: 1.0,
      balance: 0.5,
      enabled: true,
      muted: false,
      'push-to-mute': false,
      'push-to-mute-delay': 0,
      'push-to-talk': false,
      'push-to-talk-delay': 0,
      hotkeys: {},
      deinterlace_mode: 0,
      deinterlace_field_order: 0,
      monitoring_type: 0,
      monitoring_enabled: false,
      private_settings: {}
    },
    AuxAudioDevice1: {
      prev_ver: 553648131,
      name: 'Mic/Aux',
      uuid: crypto.randomUUID(),
      id: 'wasapi_input_capture',
      versioned_id: 'wasapi_input_capture',
      settings: { device_id: 'default' },
      mixers: 255,
      sync: 0,
      flags: 0,
      volume: 1.0,
      balance: 0.5,
      enabled: true,
      muted: false,
      'push-to-mute': false,
      'push-to-mute-delay': 0,
      'push-to-talk': false,
      'push-to-talk-delay': 0,
      hotkeys: {},
      deinterlace_mode: 0,
      deinterlace_field_order: 0,
      monitoring_type: 0,
      monitoring_enabled: false,
      private_settings: {}
    },
    sources: [
      srcStarting, srcInGame, srcChatting, srcBrb, srcEnding, srcAlerts,
      scStarting, scInGame, scChatting, scBrb, scEnding
    ],
    groups: [],
    scene_order: [
      { name: 'EHB - Starting Soon' },
      { name: 'EHB - In-Game' },
      { name: 'EHB - Just Chatting' },
      { name: 'EHB - Be Right Back' },
      { name: 'EHB - Stream Ending' }
    ],
    current_scene: 'EHB - Starting Soon',
    current_program_scene: 'EHB - Starting Soon',
    canvases: [],
    current_transition: hasStinger ? 'EHB.KR Purple Wipe' : 'Fade',
    transition_duration: 350,
    transitions,
    quick_transitions: [
      { name: 'Cut', duration: 300, hotkeys: [], id: 1, fade_to_black: false },
      { name: 'Fade', duration: 300, hotkeys: [], id: 2, fade_to_black: false }
    ],
    saved_projectors: [],
    preview_locked: false,
    scaling_enabled: false,
    modules: { 'scripts-tool': [] },
    version: 2
  };

  fs.writeFileSync(targetFile, JSON.stringify(collection, null, 2), 'utf8');

  const marker = {
    installedAt: new Date().toISOString(),
    collectionFile: targetFile,
    stingerFile: stingerPath,
    stingerIncluded: hasStinger
  };
  fs.writeFileSync(markerFile, JSON.stringify(marker, null, 2), 'utf8');

  return {
    ok: true,
    collectionFile: targetFile,
    obsScenesDir,
    stingerIncluded: hasStinger,
    stingerPath
  };
}

function getObsSetupStatus(options = {}) {
  const dataDir = options.dataDir || path.join(__dirname, 'data');
  const stingerPath = options.stingerPath || path.join(__dirname, 'obs-assets', 'ehbkr-stinger.webm');
  const targetFile = getTargetCollectionPath();
  const markerFile = getSetupMarkerPath(dataDir);
  const collectionExists = fs.existsSync(targetFile);
  const markerExists = fs.existsSync(markerFile);
  const stingerExists = fs.existsSync(stingerPath);

  return {
    setupDone: collectionExists && markerExists,
    collectionExists,
    markerExists,
    stingerExists,
    collectionFile: targetFile,
    obsScenesDir: getObsScenesDir(),
    stingerPath
  };
}

if (require.main === module) {
  const res = installObsCollection({});
  console.log(JSON.stringify(res, null, 2));
}

module.exports = {
  installObsCollection,
  getObsSetupStatus,
  getObsScenesDir,
  getTargetCollectionPath
};
