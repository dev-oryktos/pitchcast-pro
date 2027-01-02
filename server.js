'use strict';

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { WebSocketServer, WebSocket } = require('ws');

const DEFAULT_PORT = Number(process.env.PORT) || 3000;
const PIN_ENV = 'PITCHCAST_PIN';
const PIN_HEADER = 'x-pitchcast-pin';
const HOST = '0.0.0.0';
const SAVE_INTERVAL_MS = 5000;
const CLOCK_TICK_MS = 1000;
const HEARTBEAT_MS = 30000;
const MAX_ASSET_BYTES = 25 * 1024 * 1024;
const OVERLAY_DEFAULT_MS = 7500;
const OVERLAY_EXIT_MS = 600;
const SIDES = ['home', 'away'];
const KIT_PATTERNS = new Set(['solid', 'stripes', 'hoops', 'halves']);
const EVENT_OVERLAY_KEYS = new Set(['goal', 'card', 'substitution', 'var', 'lowerThird', 'offside', 'replay', 'liveWipe', 'highlightWipe', 'gridGraphic', 'penalties', 'matchday', 'referee', 'fixtures', 'form', 'standings']);
const GRAPHIC_ELEMENT_TYPES = new Set(['text', 'title', 'logo', 'image', 'shape', 'score']);
const GRAPHIC_ANIMATIONS = new Set(['fade', 'pop', 'slide', 'wipe', 'float']);
const STUDIO_ELEMENT_TYPES = new Set(['heading', 'text', 'score', 'image', 'shape', 'ticker', 'rect', 'title', 'badge', 'logo', 'line']);
const STUDIO_ANIMATIONS = new Set(['fade', 'slide-up', 'slide-left', 'pop', 'none']);
const STUDIO_ANCHORS = new Set(['center', 'top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);
const SLOT_OVERRIDE_KEYS = ['scorebug', 'goal', 'card', 'sub', 'lowerThird', 'stats'];
const SPONSOR_POSITIONS = new Set(['top-right', 'bottom-left', 'bottom-right']);
const CUSTOM_OVERLAY_VARIANTS = new Set(['lower-third', 'title-card', 'full-time']);
const UPDATE_CHECK_URL = 'https://api.github.com/repos/dev-oryktos/pitchcast-pro/releases/latest';
const UPDATE_REPO_URL = 'https://github.com/dev-oryktos/pitchcast-pro/releases';
const UPDATE_CACHE_MS = 6 * 60 * 60 * 1000;
const UPDATE_TIMEOUT_MS = 3500;

const ASSET_TYPES = new Map([
  ['image/png', ['.png']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/svg+xml', ['.svg']],
  ['image/gif', ['.gif']],
  ['image/webp', ['.webp']],
  ['video/mp4', ['.mp4']],
  ['video/webm', ['.webm']],
]);
const EXT_TO_MIME = new Map();
for (const [mime, exts] of ASSET_TYPES) {
  for (const ext of exts) EXT_TO_MIME.set(ext, mime);
}

let PORT = DEFAULT_PORT;
const DATA_DIR = path.join(__dirname, 'data');
let STATE_FILE = path.join(DATA_DIR, 'match_state.json');
let PRESETS_FILE = path.join(DATA_DIR, 'presets.json');
let ASSET_DIR = path.join(DATA_DIR, 'assets');
let pairingPin = '';
let pairingPinFile = path.join(DATA_DIR, 'pairing-pin.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(target, source) {
  if (!isPlainObject(source)) return source;
  const out = isPlainObject(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(source)) {
    if (isPlainObject(value) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], value);
    } else if (Array.isArray(value)) {
      out[key] = value.map((item) => (isPlainObject(item) ? deepMerge({}, item) : item));
    } else {
      out[key] = value;
    }
  }
  return out;
}

function sideDefaults(formation = '4-3-3', side = 'home') {
  const isHome = side === 'home';
  return {
    name: isHome ? 'HOME TEAM' : 'AWAY TEAM',
    abbr: isHome ? 'HOM' : 'AWY',
    primaryColor: isHome ? '#0b1f3a' : '#c8102e',
    secondaryColor: '#ffffff',
    logoUrl: '',
    kitPattern: 'solid',
    formation,
    manager: '',
    xi: [],
    bench: [],
    events: [],
  };
}

// Mirrors public/shared.js defaultState() so persisted empty/malformed rosters
// never leave Director squads, the visual grid builder, or Stats dropdowns blank.
const DEFAULT_XI = {
  home: [['1', 'Ederson', 'GK'], ['2', 'Walker', 'RB'], ['3', 'Dias', 'CB'], ['4', 'Stones', 'CB'], ['5', 'Ake', 'LB'], ['6', 'Rodri', 'DM'], ['7', 'Foden', 'CM'], ['8', 'De Bruyne', 'AM'], ['9', 'Haaland', 'ST'], ['10', 'Grealish', 'LW'], ['11', 'Sterling', 'RW']],
  away: [['1', 'Courtois', 'GK'], ['2', 'Carvajal', 'RB'], ['3', 'Rudiger', 'CB'], ['4', 'Alaba', 'CB'], ['5', 'Mendy', 'LB'], ['6', 'Tchouameni', 'DM'], ['7', 'Valverde', 'CM'], ['8', 'Bellingham', 'AM'], ['9', 'Vinicius', 'LW'], ['10', 'Rodrygo', 'RW'], ['11', 'Mbappe', 'ST']],
};
const DEFAULT_BENCH = {
  home: [['12', 'Ortega', 'GK'], ['19', 'Gvardiol', 'CB'], ['16', 'Kovacic', 'CM'], ['17', 'Doku', 'RW']],
  away: [['13', 'Lunin', 'GK'], ['17', 'Lucas Vazquez', 'RB'], ['12', 'Camavinga', 'CM'], ['7', 'Brahim Diaz', 'AM']],
};
function defaultRosterFor(side) {
  const key = side === 'away' ? 'away' : 'home';
  const mapPlayers = (list, prefix) => list.map(([num, name, pos]) => ({
    id: makeId(prefix), num, name, pos, photo: '', stats: normalizePlayerStats(),
  }));
  return { xi: mapPlayers(DEFAULT_XI[key], 'xi'), bench: mapPlayers(DEFAULT_BENCH[key], 'bench') };
}
function validPlayerList(list) {
  return Array.isArray(list) && list.some((p) => isPlainObject(p) && (
    String(p.name ?? '').trim() !== '' || String(p.num ?? p.number ?? '').trim() !== ''
  ));
}

function defaultCustomOverlays() {
  return [
    { id: 'preset-match-title', name: 'Match Title Card', variant: 'title-card', tag: 'MATCHDAY', title: 'Man City vs Real Madrid', sub: 'UEFA Champions League', logoUrl: '', venue: 'Etihad Stadium', kickoff: '20:00', duration: 8000, hold: false },
    { id: 'preset-commentators', name: 'Commentator Names', variant: 'lower-third', tag: 'COMMENTARY', title: 'Your Commentators', sub: 'Lead commentator · Co-commentator', logoUrl: '', venue: '', kickoff: '', duration: 7000, hold: false },
    { id: 'preset-full-time', name: 'Full-Time Summary', variant: 'full-time', tag: 'FULL-TIME', title: 'Full-Time Summary', sub: 'Thanks for watching — catch the highlights next.', logoUrl: '', venue: '', kickoff: '', duration: 9000, hold: false },
  ];
}

function defaultPresets() {
  return { teamPresets: [], fixtures: [], matchQueue: [], lowerThirds: [], hotkeys: null, autoHideDurations: null, sfx: null };
}

function normalizePresetsPayload(payload) {
  const raw = isPlainObject(payload) ? payload : {};
  const out = defaultPresets();
  if (Array.isArray(raw.teamPresets)) out.teamPresets = raw.teamPresets;
  const fixtures = Array.isArray(raw.matchQueue) ? raw.matchQueue : (Array.isArray(raw.fixtures) ? raw.fixtures : null);
  if (Array.isArray(fixtures)) { out.fixtures = fixtures; out.matchQueue = fixtures; }
  if (Array.isArray(raw.lowerThirds)) out.lowerThirds = raw.lowerThirds;
  if (hasOwn(raw, 'hotkeys')) out.hotkeys = isPlainObject(raw.hotkeys) || Array.isArray(raw.hotkeys) || raw.hotkeys === null ? raw.hotkeys : null;
  if (hasOwn(raw, 'autoHideDurations')) out.autoHideDurations = isPlainObject(raw.autoHideDurations) ? raw.autoHideDurations : null;
  if (hasOwn(raw, 'sfx')) out.sfx = isPlainObject(raw.sfx) ? raw.sfx : null;
  if (hasOwn(raw, 'sponsors')) out.sponsors = isPlainObject(raw.sponsors) ? raw.sponsors : null;
  if (isPlainObject(raw.tournaments)) out.tournaments = raw.tournaments;
  if (isPlainObject(raw.standings) && Array.isArray(raw.standings.rows)) {
    out.standings = { rows: raw.standings.rows.slice(0, 20).map(row => {
      const clean = {
        team: String(row?.team ?? '').slice(0, 60),
        p: String(row?.p ?? '').slice(0, 6),
        gd: String(row?.gd ?? '').slice(0, 6),
        pts: String(row?.pts ?? '').slice(0, 6),
      };
      ['w', 'd', 'l', 'gf', 'ga'].forEach(k => {
        if (row && row[k] !== undefined && row[k] !== null && row[k] !== '') clean[k] = String(row[k]).slice(0, 6);
      });
      return clean;
    }) };
  }
  if (hasOwn(raw, 'lastAppliedStandingsMatchId')) {
    out.lastAppliedStandingsMatchId = typeof raw.lastAppliedStandingsMatchId === 'string' ? raw.lastAppliedStandingsMatchId.slice(0, 160) : '';
  }
  return out;
}

async function loadPresets() {
  try {
    if (!fs.existsSync(PRESETS_FILE)) return defaultPresets();
    const raw = await fsp.readFile(PRESETS_FILE, 'utf8');
    if (!raw.trim()) return defaultPresets();
    return normalizePresetsPayload(JSON.parse(raw));
  } catch (err) {
    console.error('[presets] Failed to load presets.json, using defaults:', err.message);
    return defaultPresets();
  }
}

async function savePresets(payload) {
  const normalized = normalizePresetsPayload(payload);
  const tmpFile = `${PRESETS_FILE}.tmp`;
  const body = JSON.stringify(normalized, null, 2);
  try {
    await fsp.writeFile(tmpFile, body, 'utf8');
    await fsp.rename(tmpFile, PRESETS_FILE);
  } catch (err) {
    try { await fsp.unlink(tmpFile); } catch (_) { /* ignore */ }
    throw err;
  }
  return normalized;
}

function clampTextValue(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeEventAssets(state) {
  if (!isPlainObject(state.eventAssets)) state.eventAssets = {};
  if (!isPlainObject(state.eventAssets.goalStinger)) state.eventAssets.goalStinger = {};
  for (const side of SIDES) {
    state.eventAssets.goalStinger[side] = clampTextValue(state.eventAssets.goalStinger[side], 1000);
  }
  state.eventAssets.competitionLogo = clampTextValue(state.eventAssets.competitionLogo, 1000);
  const sb = isPlainObject(state.eventAssets.sponsorBug) ? state.eventAssets.sponsorBug : {};
  const scale = Number(sb.scale);
  state.eventAssets.sponsorBug = {
    url: clampTextValue(sb.url, 1000),
    position: SPONSOR_POSITIONS.has(sb.position) ? sb.position : 'top-right',
    scale: Number.isFinite(scale) ? Math.max(40, Math.min(200, scale)) : 100,
    visible: !!sb.visible,
  };
}

function normalizeAssetsConfig(state) {
  const ac = isPlainObject(state.assetsConfig) ? state.assetsConfig : {};
  const legacy = isPlainObject(state.eventAssets) ? state.eventAssets : {};
  const legacySb = isPlainObject(legacy.sponsorBug) ? legacy.sponsorBug : {};
  const scale = Number(ac.sponsorScale ?? legacySb.scale);
  state.assetsConfig = {
    goalStingerUrl: clampTextValue(ac.goalStingerUrl ?? ac.goalStinger ?? legacy.goalStinger?.home ?? '', 1000),
    sponsorBugUrl: clampTextValue(ac.sponsorBugUrl ?? ac.sponsorBug ?? legacySb.url ?? '', 1000),
    sponsorPosition: SPONSOR_POSITIONS.has(ac.sponsorPosition ?? legacySb.position) ? (ac.sponsorPosition ?? legacySb.position) : 'bottom-right',
    sponsorScale: Number.isFinite(scale) ? Math.max(40, Math.min(200, scale)) : 100,
    sponsorVisible: hasOwn(ac, 'sponsorVisible') ? !!ac.sponsorVisible : !!legacySb.visible,
    channelLogoUrl: clampTextValue(ac.channelLogoUrl ?? legacy.competitionLogo ?? '', 1000),
  };

  // Keep legacy eventAssets in sync for existing UI.
  if (!isPlainObject(state.eventAssets)) state.eventAssets = {};
  if (!isPlainObject(state.eventAssets.goalStinger)) state.eventAssets.goalStinger = {};
  if (!state.eventAssets.goalStinger.home && state.assetsConfig.goalStingerUrl) state.eventAssets.goalStinger.home = state.assetsConfig.goalStingerUrl;
  if (!isPlainObject(state.eventAssets.sponsorBug)) state.eventAssets.sponsorBug = {};
  state.eventAssets.sponsorBug.url = state.assetsConfig.sponsorBugUrl || state.eventAssets.sponsorBug.url || '';
  state.eventAssets.sponsorBug.position = state.assetsConfig.sponsorPosition || state.eventAssets.sponsorBug.position || 'top-right';
  state.eventAssets.sponsorBug.scale = state.assetsConfig.sponsorScale;
  state.eventAssets.sponsorBug.visible = state.assetsConfig.sponsorVisible;
  if (state.assetsConfig.channelLogoUrl) state.eventAssets.competitionLogo = state.assetsConfig.channelLogoUrl;
  if (!state.assetsConfig.channelLogoUrl && typeof state.eventAssets.competitionLogo === 'string') state.assetsConfig.channelLogoUrl = state.eventAssets.competitionLogo;
}

function normalizeActiveOverlays(state) {
  if (!isPlainObject(state.activeOverlayTriggers)) state.activeOverlayTriggers = {};
  const t = state.activeOverlayTriggers;
  const a = isPlainObject(state.activeOverlays) ? state.activeOverlays : {};

  // Derive activeOverlays from existing triggers if not explicitly provided.
  const lineup = hasOwn(a, 'lineup')
    ? (a.lineup === 'home' || a.lineup === 'away' || a.lineup === 'compare' ? a.lineup : (a.lineup ? (['home','away','both'].includes(state.lineupView)?(state.lineupView==='both'?'compare':state.lineupView):'home') : null))
    : (t.lineup ? (t.lineup.view === 'both' ? 'compare' : (t.lineup.view === 'away' ? 'away' : (['home','away','both'].includes(state.lineupView)?(state.lineupView==='both'?'compare':state.lineupView):'home'))) : null);

  const eventBanner = hasOwn(a, 'eventBanner')
    ? a.eventBanner
    : (state.activeOverlay ? { ...state.activeOverlay.active, type: state.activeOverlay.key, key: state.activeOverlay.key, overlay: state.activeOverlay.key, exiting: !!state.activeOverlay.exiting, hold: !!state.activeOverlay.hold, duration: state.activeOverlay.duration } : null);

  state.activeOverlays = {
    scoreboard: hasOwn(a, 'scoreboard') ? !!a.scoreboard : (t.scoreboard !== false),
    lineup,
    stats: hasOwn(a, 'stats') ? !!a.stats : !!t.stats,
    lowerThird: hasOwn(a, 'lowerThird') ? a.lowerThird : (t.lowerThird || null),
    var: hasOwn(a, 'var') ? a.var : (t.var || null),
    eventBanner,
    ticker: hasOwn(a, 'ticker') ? !!a.ticker : !!state.ticker?.visible,
    liveWipe: hasOwn(a, 'liveWipe') ? a.liveWipe : (t.liveWipe || null),
    highlightWipe: hasOwn(a, 'highlightWipe') ? a.highlightWipe : (t.highlightWipe || null),
    gridGraphic: hasOwn(a, 'gridGraphic') ? a.gridGraphic : (t.gridGraphic || null),
    penalties: hasOwn(a, 'penalties') ? a.penalties : (t.penalties || null),
  };
  if (!isPlainObject(state.ticker)) state.ticker = { visible:false,scroll:true,row1:'',row2:'',row3:'' };
  state.ticker.visible = !!(state.ticker.visible || state.activeOverlays.ticker);
  if (hasOwn(a, 'ticker')) state.ticker.visible = !!a.ticker;
  state.activeOverlays.ticker = !!state.ticker.visible;

  // Mirror back into legacy triggers for existing UI.
  t.scoreboard = state.activeOverlays.scoreboard;
  t.stats = state.activeOverlays.stats;
  t.lowerThird = state.activeOverlays.lowerThird;
  t.var = state.activeOverlays.var;
  for (const key of ['liveWipe', 'highlightWipe', 'gridGraphic', 'penalties']) {
    t[key] = state.activeOverlays[key] || null;
  }
  if (state.activeOverlays.lineup === null) {
    t.lineup = false;
  } else if (state.activeOverlays.lineup) {
    const view = state.activeOverlays.lineup === 'compare' ? 'both' : state.activeOverlays.lineup;
    state.lineupView = view;
    t.lineup = isPlainObject(t.lineup) ? { ...t.lineup, view } : { active: true, view };
  }

  // If an eventBanner was explicitly provided, hydrate activeOverlay/trigger.
  if (hasOwn(a, 'eventBanner')) {
    if (!a.eventBanner) {
      // clear handled elsewhere
    } else if (isPlainObject(a.eventBanner)) {
      const key = String(a.eventBanner.overlay || a.eventBanner.type || a.eventBanner.key || 'event');
      if (!state.activeOverlay || state.activeOverlay.key !== key) {
        // let TRIGGER_EVENT path manage timers; for raw UPDATE_STATE just reflect
        state.activeOverlay = { ...(state.activeOverlay || {}), key, type: key, active: { ...a.eventBanner }, exiting: !!a.eventBanner.exiting, hold: !!a.eventBanner.hold };
      }
      if (['goal','card','substitution','var','lowerThird'].includes(key)) {
        t[key] = { ...a.eventBanner };
      }
    }
  }
}

function normalizeCustomOverlays(state) {
  if (!Array.isArray(state.customOverlays)) {
    state.customOverlays = defaultCustomOverlays();
    return;
  }
  const seen = new Set();
  let counter = 0;
  state.customOverlays = state.customOverlays
    .filter((p) => isPlainObject(p))
    .slice(0, 24)
    .map((p) => {
      let id = clampTextValue(p.id, 80);
      if (!id || seen.has(id)) id = `preset-${++counter}-${crypto.randomUUID()}`;
      seen.add(id);
      const duration = Number(p.duration);
      return {
        id,
        name: clampTextValue(p.name, 60) || clampTextValue(p.title, 60) || 'Custom overlay',
        variant: CUSTOM_OVERLAY_VARIANTS.has(p.variant) ? p.variant : 'lower-third',
        tag: clampTextValue(p.tag, 40),
        title: clampTextValue(p.title, 120),
        sub: clampTextValue(p.sub, 200),
        logoUrl: clampTextValue(p.logoUrl, 1000),
        venue: clampTextValue(p.venue, 120),
        kickoff: clampTextValue(p.kickoff, 40),
        duration: Number.isFinite(duration) ? Math.max(1000, Math.min(60000, duration)) : 7000,
        hold: !!p.hold,
      };
    });
}

function clampCssColor(value, fallback) {
  const text = clampTextValue(value, 60);
  return /^#[0-9a-f]{3,8}$/i.test(text) || /^rgba?\([0-9.,% ]+\)$/i.test(text) ? text : fallback;
}

// Studio widgets may deliberately use a transparent canvas/panel.
function clampSceneColor(value, fallback) {
  const text = clampTextValue(value, 60);
  if (text === 'transparent') return text;
  return /^#[0-9a-f]{3,8}$/i.test(text) || /^rgba?\([0-9.,% ]+\)$/i.test(text) ? text : fallback;
}

function clampGraphicText(value, max) {
  return clampTextValue(value, max).replace(/[<>]/g, '');
}

// Overlay triggers and mirrors must change together. Normalization prefers the
// mirror, so writing only one map lets a stale value resurrect or hide an overlay.
function setObjectOverlay(key, value) {
  if (!isPlainObject(matchState.activeOverlayTriggers)) matchState.activeOverlayTriggers = {};
  if (!isPlainObject(matchState.activeOverlays)) matchState.activeOverlays = {};
  matchState.activeOverlayTriggers[key] = value;
  matchState.activeOverlays[key] = value;
}

function normalizeGraphicElement(el) {
  if (!isPlainObject(el)) return null;
  const col = Math.max(1, Math.min(12, Number(el.col) || 1));
  const row = Math.max(1, Math.min(6, Number(el.row) || 1));
  return {
    type: GRAPHIC_ELEMENT_TYPES.has(el.type) ? el.type : 'text',
    text: clampGraphicText(el.text, 120),
    color: clampCssColor(el.color, '#ffffff'),
    size: Math.max(12, Math.min(140, Number(el.size) || 36)),
    col,
    row,
    colSpan: Math.max(1, Math.min(13 - col, Number(el.colSpan) || 3)),
    rowSpan: Math.max(1, Math.min(7 - row, Number(el.rowSpan) || 2)),
    animation: GRAPHIC_ANIMATIONS.has(el.animation) ? el.animation : 'fade',
    delay: Math.max(0, Math.min(4000, Number(el.delay) || 0)),
    url: clampTextValue(el.url, 1000),
  };
}

function normalizeGraphicElements(elements) {
  return (Array.isArray(elements) ? elements : [])
    .map(normalizeGraphicElement)
    .filter(Boolean)
    .slice(0, 24);
}

function normalizeVisualTemplates(state) {
  if (!Array.isArray(state.visualTemplates)) {
    state.visualTemplates = [];
    return;
  }
  const seen = new Set();
  state.visualTemplates = state.visualTemplates
    .filter((t) => isPlainObject(t))
    .slice(0, 24)
    .map((t, index) => {
      let id = clampTextValue(t.id, 80) || `vt_${index + 1}_${crypto.randomUUID()}`;
      if (seen.has(id)) id = `vt_${index + 1}_${crypto.randomUUID()}`;
      seen.add(id);
      const rawData = isPlainObject(t.data) ? t.data : {};
      const kind = t.kind === 'grid' ? 'grid' : 'card';
      const data = kind === 'grid'
        ? {
            name: clampGraphicText(rawData.name, 60),
            background: clampCssColor(rawData.background, '#070b14'),
            animation: GRAPHIC_ANIMATIONS.has(rawData.animation) ? rawData.animation : 'fade',
            animationMs: Math.max(200, Math.min(4000, Number(rawData.animationMs) || 700)),
            elements: normalizeGraphicElements(rawData.elements),
          }
        : {
            style: ['lower-third', 'title-card', 'full-time'].includes(rawData.style) ? rawData.style : 'lower-third',
            tag: clampGraphicText(rawData.tag, 40),
            title: clampGraphicText(rawData.title, 120),
            sub: clampGraphicText(rawData.sub, 200),
            logoUrl: clampTextValue(rawData.logoUrl, 1000),
            color: clampCssColor(rawData.color, '#4cc9ff'),
            bg: clampCssColor(rawData.bg, '#0b1120'),
            duration: Math.max(1000, Math.min(60000, Number(rawData.duration) || 7000)),
          };
      return { id, kind, name: clampGraphicText(t.name, 60) || 'Untitled', data };
    });
}

// ---- Freeform Visual CMS scenes (JSON canvas) + live custom bindings ----
function normalizeCustomVars(value) {
  const out = {};
  if (!isPlainObject(value)) return out;
  for (const [key, val] of Object.entries(value)) {
    const cleanKey = clampTextValue(key, 40);
    if (cleanKey) out[cleanKey] = clampTextValue(val, 200);
  }
  return out;
}

function normalizeStudioElement(el, index) {
  if (!isPlainObject(el)) return null;
  const numOr = (v, fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;
  const z = Math.max(0, Math.min(999, Math.floor(numOr(el.z, index + 1))));
  const rawType = String(el.type || 'text');
  const type = STUDIO_ELEMENT_TYPES.has(rawType) ? rawType : 'text';
  // Legacy percent-based scenes (0..100 coords) are auto-migrated to pixels on 1920x1080.
  const legacyPct = [el.x, el.y, el.w, el.h].every(v => numOr(v, 0) >= 0 && numOr(v, 0) <= 100) && numOr(el.w, 0) > 0 && numOr(el.w, 0) <= 100;
  const x = legacyPct ? Math.round(numOr(el.x, 0) * 19.2) : Math.round(numOr(el.x, 0));
  const y = legacyPct ? Math.round(numOr(el.y, 0) * 10.8) : Math.round(numOr(el.y, 0));
  const w = legacyPct ? Math.round(numOr(el.w, 20) * 19.2) : Math.round(numOr(el.w, 320));
  const h = legacyPct ? Math.round(numOr(el.h, 12) * 10.8) : Math.round(numOr(el.h, 80));
  const opacityRaw = numOr(el.opacity, 100);
  const opacity = opacityRaw > 1 ? Math.max(0, Math.min(1, opacityRaw / 100)) : Math.max(0, Math.min(1, opacityRaw));
  return {
    id: clampTextValue(el.id, 80) || `el_${index + 1}`,
    name: clampGraphicText(el.name || el.label, 60) || `Layer ${index + 1}`,
    type,
    x: Math.max(0, Math.min(1920, x)),
    y: Math.max(0, Math.min(1080, y)),
    w: Math.max(4, Math.min(1920, w)),
    h: Math.max(2, Math.min(1080, h)),
    z,
    hidden: !!el.hidden,
    locked: !!el.locked,
    opacity,
    text: clampGraphicText(el.text ?? el.content ?? el.label ?? '', 400),
    url: clampTextValue(el.url, 1000),
    bg: clampSceneColor(el.bg, 'transparent'),
    color: clampSceneColor(el.color, '#ffffff'),
    fontSize: Math.max(8, Math.min(240, Math.round(numOr(el.fontSize, 32)))),
    fontWeight: Math.max(100, Math.min(900, Math.round(numOr(el.fontWeight, 700)))),
    textAlign: ['left', 'center', 'right'].includes(el.textAlign) ? el.textAlign : 'left',
    radius: Math.max(0, Math.min(200, Math.round(numOr(el.radius, 0)))),
    borderWidth: Math.max(0, Math.min(40, Math.round(numOr(el.borderWidth, 0)))),
    borderColor: clampSceneColor(el.borderColor, '#38bdf8'),
    shadow: !!el.shadow,
    anim: STUDIO_ANIMATIONS.has(el.anim) ? el.anim : 'fade',
  };
}

function normalizeStudioScene(scene, index = 0) {
  if (!isPlainObject(scene)) return null;
  const rawCanvas = isPlainObject(scene.canvas) ? scene.canvas : {};
  const cw = Math.max(100, Math.min(1920, Math.round(Number(rawCanvas.width || scene.width || 1920) || 1920)));
  const ch = Math.max(60, Math.min(1080, Math.round(Number(rawCanvas.height || scene.height || 1080) || 1080)));
  const canvas = {
    width: cw,
    height: ch,
    bg: clampSceneColor(rawCanvas.bg || scene.background, 'transparent'),
    anchor: STUDIO_ANCHORS.has(rawCanvas.anchor) ? rawCanvas.anchor : 'center',
  };
  const elements = (Array.isArray(scene.elements) ? scene.elements : [])
    .slice(0, 60)
    .map(normalizeStudioElement)
    .filter(Boolean)
    .map((el, i) => ({ ...el, z: el.z || (i + 1) }))
    .sort((a, b) => a.z - b.z);
  return {
    id: clampTextValue(scene.id, 80) || `sc_${index + 1}_${crypto.randomUUID()}`,
    name: clampGraphicText(scene.name, 60) || 'Studio scene',
    canvas,
    elements,
  };
}

function normalizeSlotOverrides(state) {
  const src = isPlainObject(state.slotOverrides) ? state.slotOverrides : {};
  const out = {};
  for (const key of SLOT_OVERRIDE_KEYS) {
    const v = src[key];
    out[key] = typeof v === 'string' && v.trim() ? clampTextValue(v, 80) : null;
  }
  state.slotOverrides = out;
}

function normalizeStudioScenes(state) {
  state.sportProfile = clampTextValue(state.sportProfile, 60) || 'football';
  state.customVars = normalizeCustomVars(state.customVars);
  if (!isPlainObject(state.customLabels)) state.customLabels = {};
  const defLabels = { scorebug: 'Scorebug', goal: 'Goal', card: 'Card', sub: 'Sub', lowerThird: 'Lower Third' };
  const labels = { ...defLabels };
  for (const k of Object.keys(defLabels)) if (typeof state.customLabels[k] === 'string' && state.customLabels[k].trim()) labels[k] = clampTextValue(state.customLabels[k], 40);
  state.customLabels = labels;
  if (!Array.isArray(state.studioScenes)) state.studioScenes = [];
  state.studioScenes = state.studioScenes
    .filter((s) => isPlainObject(s))
    .slice(0, 40)
    .map(normalizeStudioScene)
    .filter(Boolean);
  if (isPlainObject(state.activeStudioScene)) state.activeStudioScene = normalizeStudioScene(state.activeStudioScene);
  else if (typeof state.activeStudioScene === 'string') state.activeStudioScene = clampTextValue(state.activeStudioScene, 80) || null;
  else state.activeStudioScene = null;
  normalizeSlotOverrides(state);
}

function computePenaltyStatus(pen) {
  const h = (Array.isArray(pen?.home) ? pen.home : []).filter(x => x === 'goal' || x === 'scored' || x === 'miss' || x === 'missed' || x === true || x === false);
  const a = (Array.isArray(pen?.away) ? pen.away : []).filter(x => x === 'goal' || x === 'scored' || x === 'miss' || x === 'missed' || x === true || x === false);
  const isGoal = x => x === 'goal' || x === 'scored' || x === true;
  const hScore = h.filter(isGoal).length;
  const aScore = a.filter(isGoal).length;
  const hTaken = h.length;
  const aTaken = a.length;

  let winner = null;
  let isSudden = false;

  if (hTaken <= 5 && aTaken <= 5) {
    const hRem = 5 - hTaken;
    const aRem = 5 - aTaken;
    if (hScore > aScore + aRem) winner = 'home';
    else if (aScore > hScore + hRem) winner = 'away';
    else if (hTaken === 5 && aTaken === 5 && hScore === aScore) isSudden = true;
  } else {
    isSudden = true;
    if (hTaken === aTaken && hScore !== aScore) winner = hScore > aScore ? 'home' : 'away';
  }
  const completedRounds = Math.min(hTaken, aTaken);
  const round = winner ? Math.max(hTaken, aTaken) : completedRounds + 1;
  return { hScore, aScore, isSudden, winner, round };
}

function normalizePenaltyState(p) {
  if (!isPlainObject(p)) return { visible: false, home: [], away: [], turn: 'home' };

  const list = (v) => {
    if (!Array.isArray(v)) return null;
    const out = v.slice(0, 50).map((k) => (k === true || k === 'scored' || k === 'goal' || k === 'on') ? 'goal' : (k === 'pending' ? 'pending' : 'miss'));
    while (out.length && out[out.length - 1] === 'pending') out.pop();
    return out;
  };

  let home = list(p.home);
  let away = list(p.away);
  const homeKicks = list(p.homeKicks);
  const awayKicks = list(p.awayKicks);

  if (!home && !away && (homeKicks || awayKicks)) {
    home = homeKicks || [];
    away = awayKicks || [];
  }

  const num = (v) => Math.max(0, Math.min(50, Math.floor(Number(v) || 0)));
  if (!home && !away) {
    home = Array(num(p.home)).fill('goal');
    away = Array(num(p.away)).fill('goal');
  }

  home = home || [];
  away = away || [];
  const turn = p.turn === 'away' ? 'away' : 'home';
  const visible = p.visible === true;

  const st = computePenaltyStatus({ home, away });

  return {
    visible, home, away, turn,
    // Mirrored/Legacy fields for older clients
    homeKicks: home,
    awayKicks: away,
    round: st.round,
    phase: st.winner ? 'complete' : (st.isSudden ? 'suddenDeath' : 'bestOf5'),
    winner: st.winner,
    nextSide: st.winner ? null : turn,
  };
}

function normalizeMatchBasics(state) {
  state.penalties = normalizePenaltyState(state.penalties);
  state.addedTime = Math.max(0, Number(state.addedTime) || 0);
  if (!isPlainObject(state.aggregate)) state.aggregate = { enabled: false, home: 0, away: 0 };
  state.aggregate.enabled = !!state.aggregate.enabled;
  state.aggregate.home = Number(state.aggregate.home) || 0;
  state.aggregate.away = Number(state.aggregate.away) || 0;
  if (!isPlainObject(state.redCards)) state.redCards = { home: 0, away: 0 };
  state.redCards.home = Math.max(0, Number(state.redCards.home) || 0);
  state.redCards.away = Math.max(0, Number(state.redCards.away) || 0);
}

function defaultMatchState() {
  const now = Date.now();
  const hDef = defaultRosterFor('home'), aDef = defaultRosterFor('away');
  return {
    scores: { home: 0, away: 0 },
    teamNames: { home: 'HOME TEAM', away: 'AWAY TEAM' },
    abbreviations: { home: 'HOM', away: 'AWY' },
    logos: { home: '', away: '' },
    kitColors: {
      home: { primary: '#0b1f3a', secondary: '#ffffff' },
      away: { primary: '#c8102e', secondary: '#ffffff' },
    },
    activeTheme: 'pl',
    skin: { bg: '', fg: '', accent: '', accent2: '', corner: 'modern', motion: 'balanced' },

    // Server-authoritative clock fields. Clients compute seconds from these.
    clockRunning: false,
    clockBaseSeconds: 0,
    clockBaseSec: 0,
    clockStartedAt: null,
    clockSeconds: 0,
    clockSec: 0,
    serverNow: now,

    period: 'PRE',
    stoppageTime: 0,
    addedTime: 0, // e.g., 3, 5, 7 (0 = hidden)
    aggregate: { enabled: false, home: 0, away: 0 }, // two-legged knockout ties
    redCards: { home: 0, away: 0 }, // shown as tiny red dots/bars on the scorebug
    penalties: { visible: false, home: [], away: [], turn: 'home' },

    // Legacy fields kept so the existing Director/Phone/OBS UI keeps working.
    lineupFormation: { home: '4-3-3', away: '4-2-3-1' },
    lineups: { home: hDef.xi.map(fromXi), away: aDef.xi.map(fromXi) },
    bench: { home: hDef.bench.map(fromBenchPlayer), away: aDef.bench.map(fromBenchPlayer) },
    manager: { home: '', away: '' },
    formation: { home: '4-3-3', away: '4-2-3-1' },
    kitPattern: { home: 'solid', away: 'solid' },

    // Structured roster/events state.
    home: { ...sideDefaults('4-3-3'), ...hDef },
    away: { ...sideDefaults('4-2-3-1'), ...aDef },
    events: [],
    eventLog: [],
    standings: { rows: [
      { team: 'Metro Rovers', p: '5', gd: '+7', pts: '13' },
      { team: 'Harbor United', p: '5', gd: '+4', pts: '10' },
      { team: 'Riverside FC', p: '5', gd: '+1', pts: '8' },
      { team: 'Northside Albion', p: '5', gd: '0', pts: '7' },
      { team: 'Valley Athletic', p: '5', gd: '-2', pts: '5' },
      { team: 'Eastport City', p: '5', gd: '-4', pts: '3' },
    ] },
    lastAppliedStandingsMatchId: '',

    stats: {
      possession: { home: 50, away: 50 },
      shots: { home: 0, away: 0 },
      shotsOnTarget: { home: 0, away: 0 },
      corners: { home: 0, away: 0 },
      fouls: { home: 0, away: 0 },
      yellowCards: { home: 0, away: 0 },
      redCards: { home: 0, away: 0 },
      saves: { home: 0, away: 0 },
      offsides: { home: 0, away: 0 },
    },

    lineupView: 'home',
    lineupDisplayMode: 'wave',
    lineupCardStyle: 'cards',
    autoUpdateLineup: true,
    autoStatsOnGoal: true,
    sfx: { enabled: false, volume: 0.65, goalUrl: '', cardUrl: '', whistleUrl: '', wipeUrl: '' },
    eventAssets: {
      goalStinger: { home: '', away: '' },
      competitionLogo: '',
      sponsorBug: { url: '', position: 'top-right', scale: 100, visible: false },
    },
    assetsConfig: {
      goalStingerUrl: '',
      sponsorBugUrl: '',
      sponsorPosition: 'bottom-right',
      sponsorScale: 100,
      sponsorVisible: false,
      channelLogoUrl: '',
    },
    customOverlays: defaultCustomOverlays(),
    visualTemplates: [],
    // Freeform Visual CMS scenes + bindings (football, cricket, podcasts, gaming).
    sportProfile: 'football',
    customVars: { runs: '142', wickets: '3', overs: '16.4', title: 'LIVE BROADCAST', subtitle: 'PitchCast Pro Studio' },
    customLabels: { scorebug: 'Scorebug', goal: 'Goal', card: 'Card', sub: 'Sub', lowerThird: 'Lower Third' },
    studioScenes: [],
    slotOverrides: { scorebug: null, goal: null, card: null, sub: null, lowerThird: null, stats: null },
    activeStudioScene: null,

    activeOverlayTriggers: {
      goal: null,
      card: null,
      substitution: null,
      lowerThird: null,
      var: null,
      offside: null,
      replay: null,
      liveWipe: null,
      highlightWipe: null,
      gridGraphic: null,
      penalties: null,
      matchday: null,
      referee: null,
      fixtures: null,
      form: null,
      standings: null,
      channelBug: true,
      lineup: null,
      stats: false,
      playerCard: null,
      playerCompare: null,
      momentum: null,
      xgSummary: null,
      topPerformers: null,
      scoreboard: true,
    },
    analytics: {
      momentum: { buckets: [25, -15, 40, 10, -30, 20, 35, -10] },
      xgSummary: {
        home: { xg: 0, bigChances: 0, shotsInBox: 0 },
        away: { xg: 0, bigChances: 0, shotsInBox: 0 },
      },
      motm: { mode: 'auto', manualKeys: ['', '', ''] },
    },
    activeOverlays: {
      scoreboard: true,
      lineup: null,
      stats: false,
      lowerThird: null,
      var: null,
      eventBanner: null,
      ticker: false,
      liveWipe: null,
      highlightWipe: null,
      gridGraphic: null,
      penalties: null,
    },
    ticker: {
      visible: false,
      scroll: true,
      row1: 'PITCHCAST CHAMPIONS CUP 2026  •  LIVE COMMUNITY BROADCAST',
      row2: 'METRO ROVERS 1 - 0 HARBOR UNITED  |  RIVERSIDE SPORTS ARENA',
      row3: 'Original YouTube-Safe Broadcast Package  •  Follow @PitchCastMedia  •  Next Match: RDG vs VLY at 8:00 PM',
    },
    activeOverlay: null,
    lastEvent: null,
    updatedAt: new Date(now).toISOString(),
  };
}

function clampCoord(value, fallback = 50) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, num));
}

function makeId(prefix = 'p') {
  return `${prefix}_${crypto.randomUUID()}`;
}

const PLAYER_STAT_KEYS = [
  'goals', 'assists', 'shots', 'shotsOnTarget', 'passes', 'passesCompleted',
  'tackles', 'interceptions', 'fouls', 'yellow', 'red', 'xg', 'minutesPlayed', 'rating',
];

function normalizePlayerStats(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const out = {};
  for (const key of PLAYER_STAT_KEYS) {
    const n = Number(src[key]);
    const v = Number.isFinite(n) ? Math.max(0, n) : 0;
    if (key === 'xg') out[key] = Math.round(v * 100) / 100;
    else if (key === 'rating') out[key] = Math.round(Math.min(10, v) * 100) / 100;
    else out[key] = Math.round(v);
  }
  return out;
}

function toXi(player = {}, index = 0) {
  const num = player.num ?? player.number ?? index + 1;
  const customX = Number(player.customX);
  const customY = Number(player.customY);
  return {
    id: String(player.id || makeId('xi')),
    num,
    name: String(player.name ?? ''),
    pos: String(player.pos ?? player.position ?? ''),
    photo: String(player.photo ?? player.img ?? player.image ?? ''),
    x: clampCoord(player.x, 50),
    y: clampCoord(player.y, 50),
    ...(Number.isFinite(customX) ? { customX: clampCoord(customX, 50) } : {}),
    ...(Number.isFinite(customY) ? { customY: clampCoord(customY, 50) } : {}),
    captain: !!player.captain,
    yellow: Math.max(0, Number(player.yellow) || 0),
    red: Math.max(0, Number(player.red) || 0),
    stats: normalizePlayerStats(player.stats),
  };
}

function fromXi(player = {}) {
  return {
    number: player.num ?? player.number ?? '',
    name: String(player.name ?? ''),
    position: String(player.pos ?? player.position ?? ''),
    stats: normalizePlayerStats(player.stats),
  };
}

function toBenchPlayer(player = {}) {
  return {
    id: String(player.id || makeId('bench')),
    num: player.num ?? player.number ?? '',
    name: String(player.name ?? ''),
    pos: String(player.pos ?? player.position ?? ''),
    photo: String(player.photo ?? ''),
    stats: normalizePlayerStats(player.stats),
  };
}

function fromBenchPlayer(player = {}) {
  return {
    number: player.num ?? player.number ?? '',
    name: String(player.name ?? ''),
    position: String(player.pos ?? player.position ?? ''),
    photo: String(player.photo ?? ''),
    stats: normalizePlayerStats(player.stats),
  };
}

function ensureStateShape(state) {
  if (!isPlainObject(state)) return defaultMatchState();

  if (!isPlainObject(state.teamNames)) state.teamNames = {};
  if (!isPlainObject(state.abbreviations)) state.abbreviations = {};
  if (!isPlainObject(state.logos)) state.logos = {};
  if (!isPlainObject(state.kitColors)) state.kitColors = {};

  for (const side of SIDES) {
    if (!isPlainObject(state[side])) state[side] = sideDefaults('4-3-3', side);
    if (!Array.isArray(state.lineups?.[side])) state.lineups = { ...(state.lineups || {}), [side]: [] };
    if (!Array.isArray(state.bench?.[side])) state.bench = { ...(state.bench || {}), [side]: [] };
    if (typeof state.manager?.[side] !== 'string') state.manager = { ...(state.manager || {}), [side]: '' };
    if (!isPlainObject(state.formation)) state.formation = {};
    if (!isPlainObject(state.lineupFormation)) state.lineupFormation = {};
    if (!isPlainObject(state.kitPattern)) state.kitPattern = {};
    if (!isPlainObject(state.kitColors[side])) state.kitColors[side] = { primary: side === 'home' ? '#0b1f3a' : '#c8102e', secondary: '#ffffff' };

    const formation = state[side].formation || state.formation[side] || state.lineupFormation[side] || '4-3-3';
    const pattern = KIT_PATTERNS.has(state[side].kitPattern) ? state[side].kitPattern : (KIT_PATTERNS.has(state.kitPattern[side]) ? state.kitPattern[side] : 'solid');

    // Mirror canonical side fields to legacy fields.
    state[side].name = String(state[side].name || state.teamNames[side] || sideDefaults(formation, side).name);
    state[side].abbr = String(state[side].abbr || state.abbreviations[side] || sideDefaults(formation, side).abbr).slice(0, 4).toUpperCase();
    state[side].primaryColor = String(state[side].primaryColor || state.kitColors[side].primary || sideDefaults(formation, side).primaryColor);
    state[side].secondaryColor = String(state[side].secondaryColor || state.kitColors[side].secondary || '#ffffff');
    state[side].logoUrl = String(state[side].logoUrl || state.logos[side] || '');

    state.teamNames[side] = state[side].name;
    state.abbreviations[side] = state[side].abbr;
    state.logos[side] = state[side].logoUrl;
    state.kitColors[side].primary = state[side].primaryColor;
    state.kitColors[side].secondary = state[side].secondaryColor;

    state.formation[side] = formation;
    state.lineupFormation[side] = formation;
    state[side].formation = formation;
    state.kitPattern[side] = pattern;
    state[side].kitPattern = pattern;

    if (!validPlayerList(state[side].xi) && !validPlayerList(state.lineups[side])) {
      state[side].xi = defaultRosterFor(side).xi;
    } else if (!Array.isArray(state[side].xi)) {
      state[side].xi = state.lineups[side].map(toXi);
    } else {
      state[side].xi = state[side].xi.map(toXi);
    }
    state.lineups[side] = state[side].xi.map(fromXi);

    if (!validPlayerList(state[side].bench) && !validPlayerList(state.bench[side])) {
      state[side].bench = defaultRosterFor(side).bench;
    } else if (!Array.isArray(state[side].bench)) {
      state[side].bench = state.bench[side].map(toBenchPlayer);
    } else {
      state[side].bench = state[side].bench.map(toBenchPlayer);
    }
    state.bench[side] = state[side].bench.map(fromBenchPlayer);

    if (typeof state[side].manager !== 'string' || !state[side].manager) {
      state[side].manager = state.manager[side] || '';
    }
    state.manager[side] = state[side].manager;

    if (!Array.isArray(state.events)) state.events = [];
    if (!Array.isArray(state[side].events)) state[side].events = [];
  }

  state.clockBaseSeconds = Math.max(0, Number(state.clockBaseSeconds) || 0);
  state.clockRunning = !!state.clockRunning;
  const started = state.clockStartedAt;
  const serverNow = state.serverNow;
  state.clockStartedAt = state.clockRunning && started !== null && started !== ''
    && Number.isFinite(Number(started)) && Number(started) > 0
    ? Number(started)
    : (state.clockRunning ? Date.now() : null);
  state.serverNow = serverNow !== null && serverNow !== ''
    && Number.isFinite(Number(serverNow)) && Number(serverNow) > 0
    ? Number(serverNow)
    : Date.now();
  state.clockSeconds = currentClockSeconds(state, state.serverNow);

  if (!['home', 'away', 'both'].includes(state.lineupView)) state.lineupView = 'home';
  state.lineupDisplayMode = state.lineupDisplayMode === 'showcase' ? 'showcase' : 'wave';
  state.lineupCardStyle = state.lineupCardStyle === 'jerseys' ? 'jerseys' : 'cards';
  state.autoUpdateLineup = state.autoUpdateLineup !== false;
  if (!Array.isArray(state.eventLog)) state.eventLog = [];
  state.eventLog = state.eventLog.slice(0, 40).map(e => {
    if (!isPlainObject(e)) return null;
    const type = ['goal', 'yellow', 'red', 'doubleYellow', 'sub', 'offside'].includes(e.type) ? e.type : 'offside';
    const player = isPlainObject(e.player)
      ? { num: String(e.player.num ?? '').slice(0, 8), name: String(e.player.name ?? '').slice(0, 80), pos: String(e.player.pos ?? '').slice(0, 12) }
      : (e.player ? { num: '', name: String(e.player).slice(0, 80) } : null);
    return {
      id: String(e.id || makeId('ev')),
      type,
      side: SIDES.includes(e.side) ? e.side : 'home',
      minute: String(e.minute ?? '').slice(0, 16),
      player,
      detail: String(e.detail ?? '').slice(0, 240),
      snapshot: isPlainObject(e.snapshot) ? e.snapshot : {},
    };
  }).filter(Boolean);
  if (!isPlainObject(state.ticker)) state.ticker = { visible:false,scroll:true,row1:'',row2:'',row3:'' };
  state.ticker.visible = !!state.ticker.visible;
  state.ticker.scroll = state.ticker.scroll !== false;
  state.ticker.row1 = typeof state.ticker.row1 === 'string' ? state.ticker.row1 : '';
  state.ticker.row2 = typeof state.ticker.row2 === 'string' ? state.ticker.row2 : '';
  state.ticker.row3 = typeof state.ticker.row3 === 'string' ? state.ticker.row3 : '';
  if (!isPlainObject(state.standings)) state.standings = { rows: [] };
  state.standings.rows = Array.isArray(state.standings.rows)
    ? state.standings.rows.slice(0, 20).map(row => {
      const clean = {
        team: clampTextValue(row?.team, 60),
        p: clampTextValue(row?.p, 6),
        gd: clampTextValue(row?.gd, 6),
        pts: clampTextValue(row?.pts, 6),
      };
      ['w', 'd', 'l', 'gf', 'ga'].forEach(k => {
        if (row && row[k] !== undefined && row[k] !== null && row[k] !== '') clean[k] = String(row[k]).slice(0, 6);
      });
      return clean;
    })
    : [];
  state.lastAppliedStandingsMatchId = typeof state.lastAppliedStandingsMatchId === 'string'
    ? state.lastAppliedStandingsMatchId.slice(0, 160) : '';
  if (typeof state.autoStatsOnGoal !== 'boolean') state.autoStatsOnGoal = true;
  if (!isPlainObject(state.sfx)) state.sfx = {};
  state.sfx = {
    enabled: state.sfx.enabled === true,
    volume: Math.max(0, Math.min(1, Number.isFinite(Number(state.sfx.volume)) ? Number(state.sfx.volume) : 0.65)),
    goalUrl: typeof state.sfx.goalUrl === 'string' ? state.sfx.goalUrl : '',
    cardUrl: typeof state.sfx.cardUrl === 'string' ? state.sfx.cardUrl : '',
    whistleUrl: typeof state.sfx.whistleUrl === 'string' ? state.sfx.whistleUrl : '',
    wipeUrl: typeof state.sfx.wipeUrl === 'string' ? state.sfx.wipeUrl : '',
  };
  if (!isPlainObject(state.assetsConfig)) state.assetsConfig = {};
  if (typeof state.assetsConfig.channelLogoUrl !== 'string') state.assetsConfig.channelLogoUrl = '';
  normalizeEventAssets(state);
  normalizeAssetsConfig(state);
  normalizeCustomOverlays(state);
  normalizeVisualTemplates(state);
  normalizeStudioScenes(state);
  normalizeMatchBasics(state);
  normalizeActiveOverlays(state);

  return state;
}

// Mirrors legacy roster fields and structured side objects after each update.
function normalizeRosters(state, changed = {}) {
  if (!isPlainObject(state)) return;
  if (!isPlainObject(state.teamNames)) state.teamNames = {};
  if (!isPlainObject(state.abbreviations)) state.abbreviations = {};
  if (!isPlainObject(state.logos)) state.logos = {};
  if (!isPlainObject(state.kitColors)) state.kitColors = {};

  for (const side of SIDES) {
    if (!isPlainObject(state[side])) state[side] = sideDefaults('4-3-3', side);
    if (!isPlainObject(state.lineups)) state.lineups = {};
    if (!isPlainObject(state.bench)) state.bench = {};
    if (!isPlainObject(state.manager)) state.manager = {};
    if (!isPlainObject(state.formation)) state.formation = {};
    if (!isPlainObject(state.lineupFormation)) state.lineupFormation = {};
    if (!isPlainObject(state.kitPattern)) state.kitPattern = {};
    if (!isPlainObject(state.kitColors[side])) state.kitColors[side] = { primary: side === 'home' ? '#0b1f3a' : '#c8102e', secondary: '#ffffff' };

    const sidePatch = isPlainObject(changed[side]) ? changed[side] : null;

    // Canonical name/abbr/logo/colors.
    if (changed.teamNames || (sidePatch && hasOwn(sidePatch, 'name'))) {
      state[side].name = String((sidePatch && sidePatch.name) ?? state.teamNames[side] ?? state[side].name ?? sideDefaults('4-3-3', side).name);
    }
    if (changed.abbreviations || (sidePatch && hasOwn(sidePatch, 'abbr'))) {
      state[side].abbr = String((sidePatch && sidePatch.abbr) ?? state.abbreviations[side] ?? state[side].abbr ?? sideDefaults('4-3-3', side).abbr).slice(0, 4).toUpperCase();
    }
    if (changed.logos || (sidePatch && hasOwn(sidePatch, 'logoUrl'))) {
      state[side].logoUrl = String((sidePatch && sidePatch.logoUrl) ?? state.logos[side] ?? state[side].logoUrl ?? '');
    }
    if (changed.kitColors || (sidePatch && (hasOwn(sidePatch, 'primaryColor') || hasOwn(sidePatch, 'secondaryColor')))) {
      state[side].primaryColor = String((sidePatch && sidePatch.primaryColor) ?? state.kitColors[side]?.primary ?? state[side].primaryColor ?? sideDefaults('4-3-3', side).primaryColor);
      state[side].secondaryColor = String((sidePatch && sidePatch.secondaryColor) ?? state.kitColors[side]?.secondary ?? state[side].secondaryColor ?? '#ffffff');
    }

    state.teamNames[side] = String(state[side].name || state.teamNames[side] || sideDefaults('4-3-3', side).name);
    state.abbreviations[side] = String(state[side].abbr || state.abbreviations[side] || sideDefaults('4-3-3', side).abbr).slice(0, 4).toUpperCase();
    state.logos[side] = String(state[side].logoUrl || state.logos[side] || '');
    state.kitColors[side].primary = String(state[side].primaryColor || state.kitColors[side].primary || sideDefaults('4-3-3', side).primaryColor);
    state.kitColors[side].secondary = String(state[side].secondaryColor || state.kitColors[side].secondary || '#ffffff');
    state[side].primaryColor = state.kitColors[side].primary;
    state[side].secondaryColor = state.kitColors[side].secondary;
    state[side].logoUrl = state.logos[side];

    if (sidePatch && hasOwn(sidePatch, 'xi')) {
      if (!Array.isArray(state[side].xi)) state[side].xi = [];
      state[side].xi = state[side].xi.map(toXi);
      state.lineups[side] = state[side].xi.map(fromXi);
    } else if (changed.lineups) {
      if (!Array.isArray(state.lineups[side])) state.lineups[side] = [];
      state[side].xi = state.lineups[side].map(toXi);
    } else if (!Array.isArray(state[side].xi)) {
      state[side].xi = (state.lineups[side] || []).map(toXi);
    } else {
      state[side].xi = state[side].xi.map(toXi);
      if (!Array.isArray(state.lineups[side])) state.lineups[side] = state[side].xi.map(fromXi);
    }

    if (sidePatch && hasOwn(sidePatch, 'bench')) {
      if (!Array.isArray(state[side].bench)) state[side].bench = [];
      state[side].bench = state[side].bench.map(toBenchPlayer);
      state.bench[side] = state[side].bench.map(fromBenchPlayer);
    } else if (changed.bench) {
      if (!Array.isArray(state.bench[side])) state.bench[side] = [];
      state[side].bench = state.bench[side].map(toBenchPlayer);
    } else if (!Array.isArray(state[side].bench)) {
      state[side].bench = (state.bench[side] || []).map(toBenchPlayer);
    } else {
      state[side].bench = state[side].bench.map(toBenchPlayer);
      if (!Array.isArray(state.bench[side])) state.bench[side] = state[side].bench.map(fromBenchPlayer);
    }

    if (changed.manager) {
      state[side].manager = String(state.manager[side] ?? '');
    } else if (sidePatch && hasOwn(sidePatch, 'manager')) {
      state.manager[side] = String(state[side].manager ?? '');
    } else if (typeof state[side].manager !== 'string') {
      state[side].manager = String(state.manager[side] ?? '');
    } else {
      state.manager[side] = state[side].manager;
    }

    const formationPatch = changed.formation || changed.lineupFormation;
    if (formationPatch) {
      const requested = changed.formation?.[side] ?? changed.lineupFormation?.[side];
      if (typeof requested === 'string' && requested) {
        state.formation[side] = requested;
        state.lineupFormation[side] = requested;
        state[side].formation = requested;
      }
    } else if (sidePatch && hasOwn(sidePatch, 'formation')) {
      const requested = String(state[side].formation || '');
      if (requested) {
        state.formation[side] = requested;
        state.lineupFormation[side] = requested;
      }
    } else if (!state[side].formation) {
      state[side].formation = state.formation[side] || state.lineupFormation[side] || '4-3-3';
    }

    if (changed.kitPattern) {
      const requested = state.kitPattern[side];
      const pattern = KIT_PATTERNS.has(requested) ? requested : 'solid';
      state.kitPattern[side] = pattern;
      state[side].kitPattern = pattern;
    } else if (sidePatch && hasOwn(sidePatch, 'kitPattern')) {
      const requested = state[side].kitPattern;
      const pattern = KIT_PATTERNS.has(requested) ? requested : 'solid';
      state.kitPattern[side] = pattern;
      state[side].kitPattern = pattern;
    } else if (!KIT_PATTERNS.has(state[side].kitPattern)) {
      state[side].kitPattern = KIT_PATTERNS.has(state.kitPattern[side]) ? state.kitPattern[side] : 'solid';
    } else {
      state.kitPattern[side] = state[side].kitPattern;
    }

    if (!Array.isArray(state.events)) state.events = [];
    if (!Array.isArray(state[side].events)) state[side].events = [];
  }
}

function currentClockSeconds(state = matchState, now = Date.now()) {
  const base = Math.max(0, Math.floor(Number(state.clockBaseSeconds) || 0));
  if (!state.clockRunning) return base;
  const started = Number(state.clockStartedAt);
  if (!Number.isFinite(started)) return base;
  const elapsed = Math.max(0, Math.floor((now - started) / 1000));
  return base + elapsed;
}

function applyClockPatch(patch) {
  const now = Date.now();
  const before = currentClockSeconds(matchState, now);
  const wantsRunning = hasOwn(patch, 'clockRunning');
  const wantsSeconds = hasOwn(patch, 'clockSeconds') || hasOwn(patch, 'clockSec');
  const wantsBase = hasOwn(patch, 'clockBaseSec') || hasOwn(patch, 'clockBaseSeconds');
  const wantsStarted = hasOwn(patch, 'clockStartedAt');

  if (wantsRunning) {
    const nextRunning = !!patch.clockRunning;
    if (nextRunning !== !!matchState.clockRunning) {
      // Prefer explicit base/startedAt from client when provided (timestamp-accurate mode), else derive.
      const explicitBase = wantsBase ? Math.max(0, Math.floor(Number(patch.clockBaseSec ?? patch.clockBaseSeconds) || 0)) : before;
      const explicitStarted = wantsStarted ? Number(patch.clockStartedAt) : (nextRunning ? now : null);
      matchState.clockBaseSec = explicitBase;
      matchState.clockBaseSeconds = explicitBase;
      matchState.clockStartedAt = nextRunning
        ? (Number.isFinite(explicitStarted) && explicitStarted > 0 ? explicitStarted : now)
        : null;
      matchState.clockRunning = nextRunning;
    } else if (wantsBase || wantsStarted) {
      // Allow explicit timestamp alignment even when running state unchanged.
      if (wantsBase) {
        const b = Math.max(0, Math.floor(Number(patch.clockBaseSec ?? patch.clockBaseSeconds) || 0));
        matchState.clockBaseSec = b;
        matchState.clockBaseSeconds = b;
      }
      if (wantsStarted) {
        const s = patch.clockStartedAt === null ? null : Number(patch.clockStartedAt);
        matchState.clockStartedAt = (s !== null && Number.isFinite(s) && s > 0) ? s : (matchState.clockRunning ? now : null);
      }
    }
  }

  if (wantsSeconds) {
    const requested = Math.max(0, Math.floor(Number(patch.clockSeconds ?? patch.clockSec) || 0));
    const authoritative = currentClockSeconds(matchState, now);
    const isLocalDriftTick = matchState.clockRunning && Math.abs(requested - authoritative) <= 2;
    if (!isLocalDriftTick) {
      matchState.clockBaseSec = requested;
      matchState.clockBaseSeconds = requested;
      matchState.clockStartedAt = matchState.clockRunning ? now : null;
    }
  }

  matchState.serverNow = now;
  matchState.clockSec = currentClockSeconds(matchState, now);
  matchState.clockSeconds = matchState.clockSec;

  patch.clockRunning = matchState.clockRunning;
  patch.clockBaseSec = matchState.clockBaseSec;
  patch.clockBaseSeconds = matchState.clockBaseSeconds;
  patch.clockStartedAt = matchState.clockStartedAt;
  patch.clockSec = matchState.clockSec;
  patch.clockSeconds = matchState.clockSeconds;
  patch.serverNow = matchState.serverNow;
}

function loadMatchState() {
  const base = defaultMatchState();
  try {
    if (!fs.existsSync(STATE_FILE)) return ensureStateShape(base);
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    if (!raw.trim()) return ensureStateShape(base);
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return ensureStateShape(base);
    const merged = deepMerge(base, parsed);
    merged.updatedAt = typeof merged.updatedAt === 'string' ? merged.updatedAt : new Date().toISOString();
    return ensureStateShape(merged);
  } catch (err) {
    console.error('[state] Failed to load match_state.json, using defaults:', err.message);
    return ensureStateShape(base);
  }
}

let matchState = defaultMatchState();
let lastSavedSnapshot = '';
let saveInFlight = false;
let savePending = false;
const clients = new Map();
const overlayTimers = new Map();

function isCriticalStatePatch(patch, type) {
  if (type === 'TRIGGER_EVENT') return true;
  if (!isPlainObject(patch)) return false;
  // Score/period/clock controls and event-log mutations should hit disk immediately.
  if (isPlainObject(patch.scores) || patch.period != null) return true;
  if (isPlainObject(patch.redCards) || isPlainObject(patch.penalties)) return true;
  if (Array.isArray(patch.eventLog)) return true;
  if (isPlainObject(patch.stats)) return true;
  if (isPlainObject(patch.activeOverlayTriggers)) {
    for (const k of ['goal', 'card', 'substitution', 'penalties']) {
      if (hasOwn(patch.activeOverlayTriggers, k)) return true;
    }
  }
  for (const side of SIDES) {
    const s = patch[side];
    if (isPlainObject(s) && (Array.isArray(s.xi) || Array.isArray(s.bench))) return true;
  }
  if (isPlainObject(patch.lineups) || isPlainObject(patch.bench)) return true;
  return false;
}

async function saveMatchState(force = false) {
  const snapshot = JSON.stringify(matchState);
  if (!force && snapshot === lastSavedSnapshot) return;
  if (saveInFlight) {
    savePending = true;
    return;
  }
  saveInFlight = true;
  const tmpFile = `${STATE_FILE}.tmp`;
  try {
    await fsp.writeFile(tmpFile, JSON.stringify(matchState, null, 2), 'utf8');
    await fsp.rename(tmpFile, STATE_FILE);
    lastSavedSnapshot = snapshot;
  } catch (err) {
    console.error('[state] Failed to save match_state.json:', err.message);
    try { await fsp.unlink(tmpFile); } catch (_) { /* ignore */ }
  } finally {
    saveInFlight = false;
    if (savePending) {
      savePending = false;
      void saveMatchState();
    }
  }
}

function saveMatchStateSync() {
  try {
    const snapshot = JSON.stringify(matchState, null, 2);
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, snapshot, 'utf8');
    fs.renameSync(tmpFile, STATE_FILE);
    lastSavedSnapshot = JSON.stringify(matchState);
  } catch (err) {
    console.error('[state] Failed to save match_state.json on shutdown:', err.message);
  }
}

function getLanIPv4() {
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (!addr || addr.internal) continue;
      const family = addr.family === 'IPv4' || addr.family === 4;
      if (!family) continue;
      const address = addr.address;
      if (!address || address.startsWith('169.254.')) continue;

      let score = 0;
      const lower = name.toLowerCase();
      if (address.startsWith('192.168.')) score += 100;
      if (address.startsWith('10.')) score += 90;
      if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) score += 80;
      if (/^(wl|wlan|wifi|ap|hotspot)/.test(lower)) score += 30;
      if (/^(en|eth|eno|enp|ens)/.test(lower)) score += 20;
      if (lower.includes('hotspot') || lower.includes('ap')) score += 20;
      if (/^(docker|br-|veth|virbr|vmnet|zt|tailscale|lo)/.test(lower)) score -= 50;

      candidates.push({ address, name, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return candidates.length > 0 ? candidates[0].address : '127.0.0.1';
}

function findObsBinary() {
  const platform = process.platform;
  if (platform === 'linux') {
    const candidates = ['obs', '/usr/bin/obs', '/usr/local/bin/obs', '/snap/bin/obs'];
    for (const c of candidates) {
      if (c.includes(path.sep)) { if (fs.existsSync(c)) return c; }
      else {
        const found = (process.env.PATH || '').split(path.delimiter).map(p => path.join(p, c)).find(p => fs.existsSync(p));
        if (found) return found;
      }
    }
    return null;
  }
  if (platform === 'win32') {
    const candidates = [
      path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'obs-studio', 'bin', '64bit', 'obs64.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'obs-studio', 'bin', '64bit', 'obs64.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'obs-studio', 'bin', '64bit', 'obs64.exe'),
    ].filter(Boolean);
    return candidates.find(p => fs.existsSync(p)) || null;
  }
  if (platform === 'darwin') {
    const candidates = ['/Applications/OBS.app', path.join(os.homedir(), 'Applications', 'OBS.app')];
    return candidates.find(p => fs.existsSync(p)) || null;
  }
  return null;
}

function launchObs(options = {}) {
  const { spawn } = require('child_process');
  const platform = process.platform;
  const startVirtualCam = !!options.startVirtualCam;
  const obsPath = findObsBinary();
  if (!obsPath) {
    return { ok: false, error: `OBS Studio was not found at the default location for ${platform}. Install OBS or launch it manually.` , platform };
  }
  try {
    if (platform === 'darwin') {
      const args = ['-a', obsPath];
      if (startVirtualCam) args.push('--args', '--startvirtualcam');
      const child = spawn('open', args, { detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true, platform, command: 'open', path: obsPath };
    }
    const args = [];
    if (startVirtualCam) args.push('--startvirtualcam');
    const child = spawn(obsPath, args, { detached: true, stdio: 'ignore', cwd: path.dirname(obsPath) });
    child.unref();
    return { ok: true, platform, command: obsPath, path: obsPath };
  } catch (err) {
    return { ok: false, error: err.message || String(err), platform, path: obsPath };
  }
}

function normalizeMessage(data) {
  if (!isPlainObject(data)) return null;
  const type = data.type;
  if (typeof type !== 'string') return null;
  return {
    type,
    payload: hasOwn(data, 'payload') ? data.payload : {},
    meta: isPlainObject(data.meta) ? data.meta : undefined,
  };
}

function eventTypeFor(payload, overlayKey) {
  const raw = String(payload?.type || overlayKey || '').toLowerCase();
  if (raw.includes('goal')) return 'goal';
  if (raw.includes('card')) return 'card';
  if (raw.includes('sub')) return 'substitution';
  return null;
}

function appendEventLog(payload, overlayKey) {
  const type = eventTypeFor(payload, overlayKey);
  if (!type) return null;

  const now = Date.now();
  const side = SIDES.includes(payload?.side) ? payload.side : null;
  const record = {
    id: crypto.randomUUID(),
    type,
    overlay: overlayKey,
    side,
    minute: payload.minute ?? `${Math.floor(matchState.clockSeconds / 60) + 1}'`,
    player: payload.player || payload.scorer || null,
    assist: payload.assist || '',
    detail: payload.typeDetail || payload.detail || payload.reason || payload.type || null,
    ins: Array.isArray(payload.ins) ? payload.ins : [],
    outs: Array.isArray(payload.outs) ? payload.outs : [],
    at: new Date(now).toISOString(),
  };

  matchState.events.push(record);
  if (matchState.events.length > 300) matchState.events = matchState.events.slice(-300);
  if (side && isPlainObject(matchState[side])) {
    if (!Array.isArray(matchState[side].events)) matchState[side].events = [];
    matchState[side].events.push(record);
    if (matchState[side].events.length > 300) {
      matchState[side].events = matchState[side].events.slice(-300);
    }
  }
  return record;
}

function overlayTriggerValue(existing, active, extra = {}) {
  const base = isPlainObject(existing) ? { ...existing } : { active: !!existing || true };
  const data = isPlainObject(active) ? active : {};
  return { ...base, ...data, ...extra };
}

function clearOverlayTimers(id) {
  if (id) {
    const entry = overlayTimers.get(id);
    if (!entry) return;
    clearTimeout(entry.exitTimer);
    clearTimeout(entry.clearTimer);
    overlayTimers.delete(id);
    return;
  }
  for (const entry of overlayTimers.values()) {
    clearTimeout(entry.exitTimer);
    clearTimeout(entry.clearTimer);
  }
  overlayTimers.clear();
}

function clearActiveOverlay(id) {
  const active = matchState.activeOverlay;
  if (!active || (id && active.id !== id)) return;
  clearOverlayTimers(active.id);
  matchState.activeOverlay = null;
  if (active.key) setObjectOverlay(active.key, null);
  normalizeActiveOverlays(matchState);
  broadcastToAll({
    type: 'UPDATE_STATE',
    payload: {
      activeOverlay: null,
      activeOverlayTriggers: matchState.activeOverlayTriggers,
      activeOverlays: matchState.activeOverlays,
      serverNow: matchState.serverNow,
      clockSeconds: matchState.clockSeconds,
    },
    meta: { overlayClear: true, overlayId: active.id },
    serverTime: new Date().toISOString(),
  });
}

function scheduleOverlayClear(overlay, key, remainingMs) {
  clearOverlayTimers();
  if (overlay.hold) return;

  const requested = remainingMs ?? overlay.duration;
  const duration = Math.max(1000, Math.min(60000, Number(requested) || OVERLAY_DEFAULT_MS));
  const exitDelay = Math.max(0, duration - OVERLAY_EXIT_MS);

  const exitTimer = setTimeout(() => {
    if (matchState.activeOverlay?.id !== overlay.id) return;
    matchState.activeOverlay.exiting = true;
    if (key) {
      setObjectOverlay(key, overlayTriggerValue(
        matchState.activeOverlayTriggers?.[key],
        matchState.activeOverlay.active,
        { exiting: true }
      ));
    }
    normalizeActiveOverlays(matchState);
    broadcastToAll({
      type: 'UPDATE_STATE',
      payload: {
        activeOverlay: matchState.activeOverlay,
        activeOverlayTriggers: matchState.activeOverlayTriggers,
        activeOverlays: matchState.activeOverlays,
        serverNow: matchState.serverNow,
        clockSeconds: matchState.clockSeconds,
      },
      meta: { overlayExit: true, overlayId: overlay.id },
      serverTime: new Date().toISOString(),
    });
  }, exitDelay);

  const clearTimer = setTimeout(() => clearActiveOverlay(overlay.id), duration);

  exitTimer.unref?.();
  clearTimer.unref?.();
  overlayTimers.set(overlay.id, { key, exitTimer, clearTimer });
}

// Resume a non-held overlay that was still active when the server last stopped.
function resumeActiveOverlay() {
  const overlay = matchState.activeOverlay;
  if (!overlay || overlay.hold || !overlay.clearAt) return;
  const remaining = Number(overlay.clearAt) - Date.now();
  if (!Number.isFinite(remaining) || remaining <= 0) {
    clearActiveOverlay(overlay.id);
    return;
  }
  if (EVENT_OVERLAY_KEYS.has(overlay.key) || overlay.key) {
    scheduleOverlayClear(overlay, overlay.key, remaining);
  }
}

function normalizeTriggerEvent(payload) {
  const now = Date.now();
  const overlayKey = typeof payload.overlay === 'string' && payload.overlay
    ? payload.overlay
    : (typeof payload.type === 'string' && payload.type ? payload.type : 'event');
  const active = isPlainObject(payload.active) ? payload.active : { ...payload };
  const hold = payload.hold === true || active.hold === true;
  const requestedDuration = payload.duration ?? active.duration;
  const duration = Math.max(1000, Math.min(60000, Number(requestedDuration) || OVERLAY_DEFAULT_MS));

  let cleanActive = { ...active };
  delete cleanActive.hold;
  delete cleanActive.duration;

  // Keep newly added graphic overlays in the same normalized shape as saved
  // templates so every client renders identical, bounded values.
  if (overlayKey === 'gridGraphic') {
    cleanActive.name = clampGraphicText(cleanActive.name, 60);
    cleanActive.background = clampCssColor(cleanActive.background, '#070b14');
    cleanActive.animationMs = Math.max(200, Math.min(4000, Number(cleanActive.animationMs) || 700));
    cleanActive.elements = normalizeGraphicElements(cleanActive.elements);
  } else if (overlayKey === 'liveWipe' || overlayKey === 'highlightWipe') {
    cleanActive.label = clampGraphicText(cleanActive.label, 40);
    cleanActive.sub = clampGraphicText(cleanActive.sub, 120);
  } else if (overlayKey === 'penalties') {
    cleanActive = normalizePenaltyState(cleanActive);
  }

  const overlay = {
    id: crypto.randomUUID(),
    key: overlayKey,
    type: overlayKey,
    active: cleanActive,
    startedAt: now,
    clearAt: hold ? null : now + duration,
    duration,
    hold,
    exiting: false,
  };

  matchState.activeOverlay = overlay;
  setObjectOverlay(overlayKey, overlayTriggerValue(
    matchState.activeOverlayTriggers?.[overlayKey],
    cleanActive,
    { startedAt: now, duration, hold, exiting: false }
  ));

  appendEventLog(payload, overlayKey);

  if (EVENT_OVERLAY_KEYS.has(overlayKey)) {
    scheduleOverlayClear(overlay, overlayKey);
  } else {
    clearOverlayTimers();
  }

  return overlay;
}

function applyMessage(message) {
  const { type } = message;
  if (type !== 'UPDATE_STATE' && type !== 'TRIGGER_EVENT') return false;

  let patch = isPlainObject(message.payload)
    ? deepMerge({}, message.payload)
    : { value: message.payload };

  applyClockPatch(patch);

  const hasClockOnly = Object.keys(patch).every((key) => [
    'clockRunning', 'clockBaseSeconds', 'clockStartedAt', 'clockSeconds', 'serverNow'
  ].includes(key));

  if (!isPlainObject(patch) || hasClockOnly) {
    // Clock-only patches never rewrite match metadata.
  } else {
    matchState = deepMerge(matchState, patch);
  }

  normalizeRosters(matchState, patch);
  normalizeEventAssets(matchState);
  normalizeAssetsConfig(matchState);
  normalizeCustomOverlays(matchState);
  normalizeVisualTemplates(matchState);
  normalizeStudioScenes(matchState);
  normalizeMatchBasics(matchState);
  normalizeActiveOverlays(matchState);

  if (patch.activeOverlay === null) {
    clearOverlayTimers();
    matchState.activeOverlay = null;
  }
  if (isPlainObject(patch.activeOverlayTriggers)) {
    const eventKeys = [...EVENT_OVERLAY_KEYS];
    const eventCleared = eventKeys.some((key) => hasOwn(patch.activeOverlayTriggers, key) && !patch.activeOverlayTriggers[key]);
    const anyEventActive = eventKeys.some((key) => !!matchState.activeOverlayTriggers?.[key]);
    if (eventCleared && !anyEventActive) {
      clearOverlayTimers();
      if (matchState.activeOverlay && eventKeys.includes(matchState.activeOverlay.key)) {
        matchState.activeOverlay = null;
      }
      patch.activeOverlay = patch.activeOverlay === undefined ? null : patch.activeOverlay;
    }
    // Honor explicit lineup/stats clear.
    if (hasOwn(patch.activeOverlayTriggers, 'lineup') && !patch.activeOverlayTriggers.lineup) {
      // no active overlay object for lineup, just state flag
    }
  }

  if (type === 'TRIGGER_EVENT') {
    const eventRecord = {
      ...(isPlainObject(patch) ? patch : { value: patch }),
      receivedAt: new Date().toISOString(),
    };
    matchState.lastEvent = eventRecord;
    const overlay = normalizeTriggerEvent(isPlainObject(patch) ? patch : { value: patch });
    patch.activeOverlay = overlay;
    patch.activeOverlayTriggers = matchState.activeOverlayTriggers;
  }

  matchState.serverNow = Date.now();
  matchState.clockSeconds = currentClockSeconds(matchState, matchState.serverNow);
  matchState.updatedAt = new Date(matchState.serverNow).toISOString();
  normalizeActiveOverlays(matchState);

  patch.serverNow = matchState.serverNow;
  patch.clockSeconds = matchState.clockSeconds;
  patch.clockRunning = matchState.clockRunning;
  patch.clockBaseSeconds = matchState.clockBaseSeconds;
  patch.clockStartedAt = matchState.clockStartedAt;
  patch.activeOverlays = matchState.activeOverlays;
  message.payload = patch;
  return true;
}

function broadcastToOthers(sender, message) {
  const data = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client === sender) continue;
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

function broadcastToAll(message) {
  const data = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

function getObsCount() {
  let n = 0;
  for (const c of clients.values()) if (c.mode === 'obs') n++;
  return n;
}

function getPresencePayload() {
  const list = [...clients.values()];
  return { count: list.length, obsCount: getObsCount(), devices: list };
}

function broadcastPresence() {
  broadcastToAll({
    type: 'PRESENCE',
    payload: getPresencePayload(),
    serverTime: new Date().toISOString(),
  });
}

function broadcastClockTick() {
  const now = Date.now();
  matchState.serverNow = now;
  matchState.clockSeconds = currentClockSeconds(matchState, now);
  broadcastToAll({
    type: 'UPDATE_STATE',
    payload: {
      serverNow: now,
      clockSeconds: matchState.clockSeconds,
      clockRunning: matchState.clockRunning,
      clockBaseSeconds: matchState.clockBaseSeconds,
      clockStartedAt: matchState.clockStartedAt,
    },
    meta: { clockTick: true },
    serverTime: new Date(now).toISOString(),
  });
}

function sanitizeAssetName(originalName) {
  let base = path.basename(String(originalName || 'asset').replace(/\\/g, '/'));
  const ext = path.extname(base).toLowerCase();
  const stem = path.basename(base, ext)
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^\.+/, '')
    .replace(/_+/g, '_')
    .slice(0, 80) || 'asset';
  return `${stem}${ext}`;
}

function storedAssetName(originalName) {
  return `${Date.now()}__${crypto.randomUUID()}__${sanitizeAssetName(originalName)}`;
}

function displayAssetName(storedName) {
  return String(storedName).replace(/^\d{13}__[0-9a-f-]+__/, '') || String(storedName);
}

function mimeForStoredName(storedName) {
  const ext = path.extname(String(storedName)).toLowerCase();
  return EXT_TO_MIME.get(ext) || 'application/octet-stream';
}

function assetUrl(storedName) {
  return `/assets/${encodeURIComponent(storedName)}`;
}

/* ---- Optional LAN pairing PIN (disabled by default) ---- */
function normalizePin(value) {
  const pin = String(value ?? '').trim();
  return /^\d{4,6}$/.test(pin) ? pin : '';
}

function generatePin() {
  return String(crypto.randomInt(100000, 1000000));
}

function readPersistedPin() {
  try {
    return normalizePin(JSON.parse(fs.readFileSync(pairingPinFile, 'utf8'))?.pin);
  } catch (_) {
    return '';
  }
}

function setPairingPin(nextPin) {
  const normalized = normalizePin(nextPin);
  try {
    fs.writeFileSync(pairingPinFile, JSON.stringify({ pin: normalized }) + '\n');
  } catch (err) {
    console.warn('[server] Could not persist pairing PIN:', err.message);
  }
  pairingPin = normalized;
  return pairingPin;
}

function isLocalRequest(req) {
  const raw = String(req.socket?.remoteAddress || '');
  const ip = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

function pinEquals(supplied, expected) {
  if (typeof supplied !== 'string') return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function pinAllowed(req) {
  if (!pairingPin) return true;
  if (isLocalRequest(req)) return true;
  const header = req.headers?.[PIN_HEADER];
  let queryPin = '';
  try { queryPin = new URL(req.url || '/', 'http://localhost').searchParams.get('pin') || ''; } catch (_) { /* ignore */ }
  const candidates = [Array.isArray(header) ? header[0] : header, queryPin];
  return candidates.some((value) => pinEquals(value, pairingPin));
}

// In-memory rate limit for failed PIN attempts (per remote address).
const PIN_MAX_FAILURES = 10;
const PIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const pinFailures = new Map();

function clientAddress(req) {
  const raw = String(req.socket?.remoteAddress || req.headers?.['x-forwarded-for'] || 'unknown');
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function pinRetryAfterMs(key) {
  const entry = pinFailures.get(key);
  if (!entry) return 0;
  const remaining = entry.resetAt - Date.now();
  if (remaining <= 0 || entry.count < PIN_MAX_FAILURES) return 0;
  return remaining;
}

function recordPinFailure(key) {
  const now = Date.now();
  const entry = pinFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    pinFailures.set(key, { count: 1, resetAt: now + PIN_FAILURE_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

function clearPinFailures(key) {
  pinFailures.delete(key);
}

// WebSocket Origin check: allow same-host, localhost, and non-browser clients
// (no Origin header, e.g. OBS or native tools). Reject third-party web origins.
function isAllowedWsOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  let parsed;
  try { parsed = new URL(origin); } catch (_) { return false; }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]') return true;
  const requestHost = String(req.headers?.host || '').toLowerCase();
  if (requestHost && parsed.host.toLowerCase() === requestHost) return true;
  return false;
}

// ---- In-app update check (cached, short timeout, graceful offline) ----
let updateCache = { at: 0, data: null };
let updateInflight = null;

function packageVersion() {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '').trim();
  } catch {
    return '';
  }
}
function parseSemver(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/i.exec(String(v || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function compareSemver(a, b) {
  const x = parseSemver(a), y = parseSemver(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}
function formatUpdateResponse(release) {
  const currentVersion = packageVersion();
  const tag = String(release?.tag_name || '').trim();
  const latestVersion = tag.replace(/^v/i, '');
  return {
    currentVersion,
    latestVersion,
    updateAvailable: !!latestVersion && compareSemver(latestVersion, currentVersion) > 0,
    releaseUrl: String(release?.html_url || (tag ? `${UPDATE_REPO_URL}/tag/${tag}` : UPDATE_REPO_URL)),
    releaseNotes: String(release?.body || '').slice(0, 4000),
    publishedAt: release?.published_at || null,
  };
}
async function fetchLatestRelease() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPDATE_TIMEOUT_MS);
  try {
    const res = await fetch(UPDATE_CHECK_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PitchCast-Pro' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const data = await res.json();
    if (!isPlainObject(data) || !data.tag_name) throw new Error('Invalid release payload');
    return data;
  } finally {
    clearTimeout(timer);
  }
}
function getLatestRelease(force = false) {
  if (!force && updateCache.data && Date.now() - updateCache.at < UPDATE_CACHE_MS) {
    return Promise.resolve(updateCache.data);
  }
  if (updateInflight) return updateInflight;
  updateInflight = fetchLatestRelease()
    .then((data) => { updateCache = { at: Date.now(), data }; return data; })
    .catch(() => updateCache.data) // Offline / rate-limited: reuse stale cache if present.
    .finally(() => { updateInflight = null; });
  return updateInflight;
}

function createAppServer() {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, ASSET_DIR),
    filename: (_req, file, cb) => cb(null, storedAssetName(file.originalname)),
  });

  const upload = multer({
    storage,
    limits: { fileSize: MAX_ASSET_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      const allowedExts = ASSET_TYPES.get(file.mimetype);
      const ext = path.extname(sanitizeAssetName(file.originalname)).toLowerCase();
      if (!allowedExts || !allowedExts.includes(ext)) {
        return cb(new Error('Unsupported asset type'));
      }
      return cb(null, true);
    },
  });

  const app = express();
  app.disable('x-powered-by');
  const PIN_PROTECTED_READS = new Set(['/api/state', '/api/presets', '/api/assets']);
  // LAN mutating requests and protected read endpoints require the pairing PIN
  // when enabled; localhost (Director Deck / OBS browser source) bypasses auth.
  app.use((req, res, next) => {
    const mutating = req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE';
    const protectedRead = req.method === 'GET' && PIN_PROTECTED_READS.has(req.path);
    if (!mutating && !protectedRead) return next();
    if (!pairingPin || isLocalRequest(req)) return next();
    const key = clientAddress(req);
    const retryMs = pinRetryAfterMs(key);
    if (retryMs > 0) {
      res.set('Retry-After', String(Math.ceil(retryMs / 1000)));
      return res.status(429).json({ ok: false, error: 'Too many failed PIN attempts', code: 'PIN_RATE_LIMITED' });
    }
    if (!pinAllowed(req)) {
      recordPinFailure(key);
      return res.status(401).json({ ok: false, error: 'Pairing PIN required', code: 'PIN_REQUIRED' });
    }
    clearPinFailures(key);
    return next();
  });
  app.use(express.json({ limit: '256kb' }));

  // Local asset library: files in ./assets are served at /assets/<filename>.
  app.use('/assets', express.static(ASSET_DIR, {
    fallthrough: false,
    index: false,
    dotfiles: 'deny',
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (path.extname(filePath).toLowerCase() === '.svg') {
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    },
  }));

  app.post('/api/assets', (req, res, next) => {
    upload.any()(req, res, (err) => {
      if (err) return next(err);
      const file = Array.isArray(req.files) ? req.files[0] : null;
      if (!file) {
        return res.status(400).json({ ok: false, error: 'No asset file received' });
      }
      const asset = {
        filename: file.filename,
        originalName: displayAssetName(file.filename),
        url: assetUrl(file.filename),
        mimeType: file.mimetype,
        size: file.size,
        id: file.filename,
        name: displayAssetName(file.filename),
        type: file.mimetype,
      };
      return res.status(201).json({ ok: true, asset });
    });
  });

  app.get('/api/assets', async (_req, res) => {
    try {
      const entries = await fsp.readdir(ASSET_DIR, { withFileTypes: true });
      const assets = await Promise.all(entries
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
        .map(async (entry) => {
          const stat = await fsp.stat(path.join(ASSET_DIR, entry.name));
          const mimeType = mimeForStoredName(entry.name);
          return {
            filename: entry.name,
            originalName: displayAssetName(entry.name),
            url: assetUrl(entry.name),
            mimeType,
            size: stat.size,
            updatedAt: stat.mtime.toISOString(),
            id: entry.name,
            name: displayAssetName(entry.name),
            type: mimeType,
          };
        }));
      assets.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '') || a.originalName.localeCompare(b.originalName));
      res.json({ assets });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.delete('/api/assets/:filename', async (req, res) => {
    let rawName = req.params.filename;
    try { rawName = decodeURIComponent(rawName); } catch (_) { /* use raw */ }
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName || safeName === '.' || safeName === '..') {
      return res.status(400).json({ ok: false, error: 'Invalid filename' });
    }

    const target = path.resolve(ASSET_DIR, safeName);
    if (path.dirname(target) !== path.resolve(ASSET_DIR)) {
      return res.status(400).json({ ok: false, error: 'Invalid filename' });
    }

    try {
      await fsp.unlink(target);
      return res.json({ ok: true, id: safeName });
    } catch (err) {
      if (err.code === 'ENOENT') {
        return res.status(404).json({ ok: false, error: 'Asset not found' });
      }
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.use('/api/assets', (err, _req, res, _next) => {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({
      ok: false,
      error: tooLarge ? 'Asset exceeds 25MB limit' : (err.message || 'Invalid asset upload'),
    });
  });

  // /?obs=1 serves public/obs.html, /?mode=phone serves public/phone.html, and
  // /studio serves public/studio.html; public/ is the only static directory served.
  app.get(['/studio', '/studio.html'], (_req, res, next) => {
    const pagePath = path.join(PUBLIC_DIR, 'studio.html');
    if (fs.existsSync(pagePath)) return res.sendFile(pagePath);
    return next();
  });
  app.get('/', (req, res, next) => {
    const query = new URL(req.url, 'http://localhost').searchParams;
    const page = query.get('obs') === '1' ? 'obs.html'
      : query.get('mode') === 'phone' ? 'phone.html'
      : null;
    if (page) {
      const pagePath = path.join(PUBLIC_DIR, page);
      if (fs.existsSync(pagePath)) return res.sendFile(pagePath);
    }
    return next();
  });
  app.use(express.static(PUBLIC_DIR, { extensions: ['html'], fallthrough: true, dotfiles: 'deny' }));

  app.get('/api/network-info', (req, res) => {
    const lanIp = getLanIPv4();
    // Only local or PIN-authenticated clients receive the PIN / pin-bearing URL.
    const trusted = !pairingPin || pinAllowed(req);
    const pinSuffix = trusted && pairingPin ? `&pin=${pairingPin}` : '';
    res.json({
      ok: true,
      bindHost: HOST,
      port: PORT,
      lanIp,
      pinEnabled: !!pairingPin,
      ...(trusted && pairingPin ? { pin: pairingPin } : {}),
      urls: {
        obsBrowserSource: `http://localhost:${PORT}/?obs=1`,
        laptopDirectorDeck: `http://localhost:${PORT}/`,
        mobilePhoneRemote: `http://${lanIp}:${PORT}/?mode=phone${pinSuffix}`,
      },
    });
  });

  app.post('/api/pairing-pin', (req, res) => {
    const body = isPlainObject(req.body) ? req.body : {};
    let nextPin;
    if (body.generate) nextPin = generatePin();
    else if (body.enabled === false || body.pin === '' || body.pin === null) nextPin = '';
    else if (body.enabled === true) nextPin = normalizePin(body.pin);
    else if (body.pin !== undefined) nextPin = normalizePin(body.pin);
    else nextPin = pairingPin;

    if (typeof nextPin !== 'string' || (nextPin === '' && (body.enabled === true || (body.pin !== undefined && body.pin !== '' && body.pin !== null)))) {
      return res.status(400).json({ ok: false, error: 'PIN must be 4–6 digits' });
    }
    const pin = setPairingPin(nextPin);
    return res.json({ ok: true, pinEnabled: !!pin, ...(pin ? { pin } : {}) });
  });

  app.get('/api/check-update', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const currentVersion = packageVersion();
    res.set('Cache-Control', 'no-store');
    try {
      const release = await getLatestRelease(force);
      if (!release) throw new Error('No release information available');
      return res.json(formatUpdateResponse(release));
    } catch {
      // Never block Director startup when offline or GitHub is unreachable.
      return res.json({
        currentVersion,
        latestVersion: '',
        updateAvailable: false,
        releaseUrl: '',
        releaseNotes: '',
        publishedAt: null,
        offline: true,
      });
    }
  });

  app.get('/api/presets', async (_req, res) => {
    try {
      const presets = await loadPresets();
      return res.json({ ok: true, presets });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message || 'Failed to load presets' });
    }
  });

  app.put('/api/presets', async (req, res) => {
    try {
      const body = isPlainObject(req.body) ? req.body : {};
      const presets = await savePresets(body);
      return res.json({ ok: true, presets });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message || 'Failed to save presets' });
    }
  });

  app.get('/api/state', (_req, res) => {
    res.json({ ok: true, state: matchState });
  });

  app.get('/healthz', (_req, res) => {
    res.type('text/plain').send('ok');
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json').json({
      name: 'PitchCast Pro Remote',
      short_name: 'PitchCast',
      description: 'Phone remote and broadcast control for PitchCast Pro.',
      start_url: '/?mode=phone',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#0b0f19',
      theme_color: '#0b0f19',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
      ]
    });
  });

  app.post('/api/launch-obs', (req, res) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const result = launchObs({ startVirtualCam: !!body.startVirtualCam });
    res.status(result.ok ? 200 : 500).json(result);
  });

  app.get(/^(?!\/api\/).*/, (req, res, next) => {
    if (req.method !== 'GET') return next();
    return res.status(404).type('text/plain').send('Not found');
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });
  return { app, server, wss };
}

let app = null;
let server = null;
let wss = null;
let heartbeatInterval = null;
let clockInterval = null;
let saveInterval = null;
let shuttingDown = false;


function attachWsHandlers() {
  wss.on('connection', (ws, req) => {
    if (!isAllowedWsOrigin(req)) {
      try { ws.close(4403, 'Origin not allowed'); } catch (_) { try { ws.terminate(); } catch (_) { /* ignore */ } }
      return;
    }
    if (!pinAllowed(req)) {
      try { ws.close(4401, 'Pairing PIN required'); } catch (_) { try { ws.terminate(); } catch (_) { /* ignore */ } }
      return;
    }
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    const clientId = typeof req.url === 'string' && req.url.includes('clientId=')
      ? new URL(req.url, 'http://localhost').searchParams.get('clientId')
      : null;
    const clientKey = ws;
    clients.set(clientKey, {
      id: clientId || `anon-${Math.random().toString(36).slice(2, 8)}`,
      mode: 'unknown',
      label: 'Unknown device',
      connectedAt: new Date().toISOString(),
    });

    try {
      ws.send(JSON.stringify({ type: 'INIT_STATE', payload: matchState, serverTime: new Date().toISOString() }));
    } catch (err) {
      console.error('[ws] Failed to send INIT_STATE:', err.message);
    }

    broadcastPresence();

    ws.on('message', (raw) => {
      let parsed;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        parsed = JSON.parse(text);
      } catch (_err) {
        try { ws.send(JSON.stringify({ type: 'ERROR', payload: { message: 'Invalid JSON message' } })); } catch (_) { /* ignore */ }
        return;
      }

      // Lightweight health check (no state mutation/broadcast).
      if (isPlainObject(parsed) && (parsed.type === 'PING' || parsed.type === 'ping')) {
        try {
          ws.send(JSON.stringify({
            type: 'PONG',
            ts: typeof parsed.ts === 'number' ? parsed.ts : Date.now(),
            obsCount: getObsCount(),
            serverTime: new Date().toISOString(),
          }));
        } catch (_) { /* ignore */ }
        return;
      }

      const message = normalizeMessage(parsed);
      if (!message) {
        try { ws.send(JSON.stringify({ type: 'ERROR', payload: { message: 'Invalid message format' } })); } catch (_) { /* ignore */ }
        return;
      }

      if (message.type === 'HELLO') {
        const p = isPlainObject(message.payload) ? message.payload : {};
        clients.set(clientKey, {
          id: typeof p.id === 'string' && p.id ? p.id : (clients.get(clientKey)?.id || `anon-${Math.random().toString(36).slice(2, 8)}`),
          mode: typeof p.mode === 'string' ? p.mode : 'unknown',
          label: typeof p.label === 'string' && p.label ? p.label : 'Unknown device',
          connectedAt: clients.get(clientKey)?.connectedAt || new Date().toISOString(),
        });
        broadcastPresence();
        return;
      }

      const applied = applyMessage(message);
      if (!applied) return;
      // Keep the 5s loop for frequent edits, but flush critical match events immediately.
      if (isCriticalStatePatch(message.payload, message.type)) {
        void saveMatchState();
      }

      broadcastToOthers(ws, {
        type: message.type,
        payload: message.payload,
        serverTime: new Date().toISOString(),
      });
    });

    ws.on('error', (err) => { console.error('[ws] Client error:', err.message); });
    ws.on('close', () => { clients.delete(clientKey); broadcastPresence(); });
  });
}

async function startServer(options = {}) {
  if (server && server.listening) return { server, port: PORT, close: shutdown };

  PORT = Number(options.port || DEFAULT_PORT) || DEFAULT_PORT;
  const userDataDir = options.userDataDir
    ? path.resolve(options.userDataDir)
    : process.env.PITCHCAST_USER_DATA_DIR ? path.resolve(process.env.PITCHCAST_USER_DATA_DIR) : DATA_DIR;
  STATE_FILE = path.join(userDataDir, 'match_state.json');
  PRESETS_FILE = path.join(userDataDir, 'presets.json');
  ASSET_DIR = path.join(userDataDir, 'assets');
  pairingPinFile = path.join(userDataDir, 'pairing-pin.json');
  pairingPin = normalizePin(options.pin !== undefined ? options.pin : process.env[PIN_ENV]) || readPersistedPin();
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(ASSET_DIR, { recursive: true });

  matchState = loadMatchState();
  lastSavedSnapshot = '';
  saveInFlight = false;
  savePending = false;
  clients.clear();
  overlayTimers.clear?.();
  clearOverlayTimers();

  const created = createAppServer();
  app = created.app;
  server = created.server;
  wss = created.wss;
  attachWsHandlers();

  heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) { client.terminate(); continue; }
      client.isAlive = false;
      try { client.ping(); } catch (_) { client.terminate(); }
    }
  }, HEARTBEAT_MS);

  clockInterval = setInterval(broadcastClockTick, CLOCK_TICK_MS);
  clockInterval.unref?.();

  saveInterval = setInterval(() => { void saveMatchState(); }, SAVE_INTERVAL_MS);
  saveInterval.unref?.();

  resumeActiveOverlay();

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });

  console.log('[server] PitchCast Pro server running');
  console.log(`[server] Local:   http://localhost:${PORT}/`);
  console.log(`[server] Network: http://${getLanIPv4()}:${PORT}/`);
  console.log(`[server] OBS:     http://localhost:${PORT}/?obs=1`);
  console.log(`[server] Phone:   http://${getLanIPv4()}:${PORT}/?mode=phone${pairingPin ? '&pin=' + pairingPin : ''}`);
  console.log(`[server] PIN:     ${pairingPin ? 'enabled (' + pairingPin + ')' : 'disabled'}`);
  console.log(`[server] Assets:  http://localhost:${PORT}/api/assets`);
  console.log(`[server] Data:    ${userDataDir}`);

  return { server, port: PORT, close: shutdown, userDataDir, stateFile: STATE_FILE, assetDir: ASSET_DIR };
}

async function shutdown(signal = 'shutdown') {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] Received ${signal}, shutting down...`);

  clearInterval(saveInterval);
  clearInterval(heartbeatInterval);
  clearInterval(clockInterval);
  clearOverlayTimers();

  const activeServer = server;
  const activeWss = wss;
  saveInterval = heartbeatInterval = clockInterval = null;

  let resolveClosed;
  const closed = new Promise((resolve) => { resolveClosed = resolve; });
  if (activeServer) activeServer.close(() => resolveClosed()); else resolveClosed();

  if (activeWss) {
    for (const client of activeWss.clients) {
      try { client.close(1001, 'Server shutting down'); } catch (_) { try { client.terminate(); } catch (_) { /* ignore */ } }
    }
  }

  const forceTimer = setTimeout(() => {
    if (activeWss) {
      for (const client of activeWss.clients) { try { client.terminate(); } catch (_) { /* ignore */ } }
    }
    resolveClosed();
  }, 1000);

  await closed;
  clearTimeout(forceTimer);
  await saveMatchState(true);
  shuttingDown = false;
  server = null;
  wss = null;
  app = null;
  console.log('[server] State saved. Bye.');
}

if (require.main === module) {
  process.on('SIGINT', () => { void shutdown('SIGINT').then(() => process.exit(0)); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM').then(() => process.exit(0)); });
  process.on('uncaughtException', (err) => { console.error('[server] Uncaught exception:', err); });
  process.on('unhandledRejection', (reason) => { console.error('[server] Unhandled rejection:', reason); });
  startServer().catch((err) => {
    console.error('[server] Failed to start:', err);
    process.exit(1);
  });
}

module.exports = { startServer, launchObs, getLanIPv4, defaultMatchState };
