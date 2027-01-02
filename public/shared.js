/* PitchCast Pro — shared state, sync, normalization and DOM helpers.
 * Loaded by every page in public/. Namespaced on window.PitchCast so page scripts
 * never collide with legacy index.html globals.
 */
(function (global) {
  'use strict';

  const SEARCH = new URLSearchParams(location.search);
  const IS_OBS = SEARCH.get('obs') === '1';
  const IS_PHONE = SEARCH.get('mode') === 'phone' || (!IS_OBS && /\/phone\.html?$/.test(location.pathname));
  const IS_FILE = location.protocol === 'file:';
  const MODE = IS_OBS ? 'obs' : IS_PHONE ? 'phone' : 'director';
  const STORAGE_KEY = 'pitchcast_pro_state_v1';

  const DEVICE_ID = (() => {
    try {
      const v = localStorage.getItem('pitchcast-device-id');
      if (v) return v;
      const id = crypto.randomUUID();
      localStorage.setItem('pitchcast-device-id', id);
      return id;
    } catch {
      return 'dev-' + Math.random().toString(36).slice(2);
    }
  })();
  const DEVICE_LABEL = (() => {
    const base = MODE === 'phone' ? 'Phone spotter' : MODE === 'obs' ? 'OBS source' : 'Director deck';
    try { return localStorage.getItem('pitchcast-device-label') || base; } catch { return base; }
  })();

  const INDIC_FONTS = "'Noto Sans Gurmukhi','Noto Sans Devanagari'";
  const THEME_SKINS = {
    pl: { label: 'Premier League', bg: '#37003c', fg: '#ffffff', accent: '#00ff85', accent2: '#e90052', scoreBg: '#f2f4f7', scoreFg: '#1a0b1f', metaBg: '#2a0030', sbShape: '18px', font: `'Avenir Next','Montserrat',system-ui,${INDIC_FONTS},sans-serif` },
    laliga: { label: 'LaLiga', bg: '#141414', fg: '#ffffff', accent: '#ff4b44', accent2: '#00d4d4', scoreBg: '#ffffff', scoreFg: '#111111', metaBg: '#1a1a1a', sbShape: '2px', font: `'Arial Narrow','Trebuchet MS','Montserrat',system-ui,${INDIC_FONTS},sans-serif` },
    ucl: { label: 'Champions League', bg: '#061447', fg: '#ffffff', accent: '#45d2ff', accent2: '#d7ecff', scoreBg: '#0b2ea8', scoreFg: '#ffffff', metaBg: '#041038', sbShape: '28px', font: `Georgia,'Times New Roman',${INDIC_FONTS},serif` },
    custom: { label: 'Custom', bg: '#111827', fg: '#ffffff', accent: '#4cc9ff', accent2: '#ffcf5a', scoreBg: '#f2f4f7', scoreFg: '#111827', metaBg: '#111827', sbShape: '16px', font: `system-ui,-apple-system,${INDIC_FONTS},sans-serif` },
  };

  /* One-click broadcast event language presets (stored in customVars so every
   * surface — Director, OBS and phone — receives them via normal state sync). */
  const EVENT_LABEL_VAR_PREFIX = 'eventLabel_';
  const EVENT_LABEL_KEYS = ['goal', 'yellowCard', 'redCard', 'substitution', 'halfTime', 'fullTime', 'offside', 'kickoff'];
  const EVENT_LABEL_PRESETS = {
    en: {
      name: 'English', lang: 'en',
      labels: { goal: 'Goal', yellowCard: 'Yellow Card', redCard: 'Red Card', substitution: 'Substitution', halfTime: 'Half Time', fullTime: 'Full Time', offside: 'Offside', kickoff: 'Kickoff' },
    },
    pa: {
      name: 'ਪੰਜਾਬੀ (Punjabi)', lang: 'pa',
      labels: { goal: 'ਗੋਲ', yellowCard: 'ਪੀਲਾ ਕਾਰਡ', redCard: 'ਲਾਲ ਕਾਰਡ', substitution: 'ਤਬਦੀਲੀ', halfTime: 'ਅੱਧਾ ਸਮਾਂ', fullTime: 'ਪੂਰਾ ਸਮਾਂ', offside: 'ਆਫ਼ਸਾਈਡ', kickoff: 'ਕਿੱਕ-ਆਫ਼' },
    },
    hi: {
      name: 'हिन्दी (Hindi)', lang: 'hi',
      labels: { goal: 'गोल', yellowCard: 'पीला कार्ड', redCard: 'लाल कार्ड', substitution: 'बदलाव', halfTime: 'अर्धविराम', fullTime: 'पूर्ण समय', offside: 'ऑफ़साइड', kickoff: 'किकऑफ़' },
    },
  };
  function eventLabelPresetKey(vars) {
    const k = String(vars?.[EVENT_LABEL_VAR_PREFIX + 'lang'] || 'en');
    return hasOwn(EVENT_LABEL_PRESETS, k) ? k : 'en';
  }
  function eventLabelsFromState(vars) {
    const preset = EVENT_LABEL_PRESETS[eventLabelPresetKey(vars)];
    const out = { ...preset.labels };
    for (const key of EVENT_LABEL_KEYS) {
      const v = vars?.[EVENT_LABEL_VAR_PREFIX + key];
      if (typeof v === 'string' && v.trim()) out[key] = v.trim().slice(0, 60);
    }
    return out;
  }
  function eventLabelVarsPatch(presetKey, overrides = {}) {
    const preset = EVENT_LABEL_PRESETS[presetKey] || EVENT_LABEL_PRESETS.en;
    const patch = { [EVENT_LABEL_VAR_PREFIX + 'lang']: preset.lang };
    for (const key of EVENT_LABEL_KEYS) {
      patch[EVENT_LABEL_VAR_PREFIX + key] = String(overrides[key] ?? preset.labels[key] ?? '').trim().slice(0, 60);
    }
    return patch;
  }

  const SC_TYPES = ['heading', 'text', 'score', 'image', 'shape', 'ticker', 'rect', 'title', 'badge', 'logo', 'line'];
  const SC_ANIMS = ['none', 'fade', 'slide-up', 'slide-left', 'slide-right', 'slide-down', 'pop', 'zoom', 'flip'];
  const SC_ANCHORS = ['center', 'top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
  const SLOT_OVERRIDE_KEYS = ['scorebug', 'goal', 'card', 'sub', 'lowerThird', 'stats'];

  const PERSISTENT_KEYS = [
    'home', 'away', 'teamNames', 'abbreviations', 'logos', 'kitColors', 'standings',
    'ticker', 'activeTheme', 'eventLog', 'stats', 'penalties', 'customOverlays',
    'lineupCardStyle', 'lineupDisplayMode', 'lineupView', 'autoStatsOnGoal', 'sfx',
    'addedTime', 'aggregate', 'redCards', 'clockBaseSec', 'clockBaseSeconds',
    'clockStartedAt', 'clockSec', 'clockSeconds', 'clockRunning', 'sportProfile',
    'customLabels', 'customVars', 'studioScenes', 'slotOverrides', 'activeStudioScene',
    'sponsors',
  ];

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function clamp(v, min, max) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
  }
  function scNum(v, def, min, max) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
  }
  function deepMerge(target, source) {
    if (!isObj(source)) return source;
    const out = isObj(target) ? { ...target } : {};
    for (const [k, v] of Object.entries(source)) {
      if (isObj(v) && isObj(out[k])) out[k] = deepMerge(out[k], v);
      else if (Array.isArray(v)) out[k] = v.map((x) => (isObj(x) ? deepMerge({}, x) : x));
      else out[k] = v;
    }
    return out;
  }

  /* ---- Per-player match stats (optional, non-breaking 0 defaults) ---- */
  const PLAYER_STAT_KEYS = [
    'goals', 'assists', 'shots', 'shotsOnTarget', 'passes', 'passesCompleted',
    'tackles', 'interceptions', 'fouls', 'yellow', 'red', 'xg', 'minutesPlayed', 'rating',
  ];
  function defaultPlayerStats() {
    const out = {};
    for (const k of PLAYER_STAT_KEYS) out[k] = 0;
    return out;
  }
  function normalizePlayerStats(raw) {
    const src = isObj(raw) ? raw : {};
    const out = defaultPlayerStats();
    for (const k of PLAYER_STAT_KEYS) {
      const n = Number(src[k]);
      const v = Number.isFinite(n) ? Math.max(0, n) : 0;
      if (k === 'xg') out[k] = Math.round(v * 100) / 100;
      else if (k === 'rating') out[k] = Math.round(clamp(v, 0, 10) * 100) / 100;
      else out[k] = Math.round(v);
    }
    return out;
  }
  function playerPassPct(stats) {
    const s = normalizePlayerStats(stats);
    return s.passes > 0 ? Math.min(100, Math.max(0, Math.round((s.passesCompleted / s.passes) * 100))) : 0;
  }
  function validPlayerList(list) {
    return Array.isArray(list) && list.some((p) => isObj(p) && (
      String(p.name ?? '').trim() !== '' || String(p.num ?? p.number ?? '').trim() !== ''
    ));
  }
  function normalizeRosterList(list, fallback) {
    const src = validPlayerList(list) ? list : (Array.isArray(fallback) ? fallback : []);
    return src.map((p) => ({
      ...(isObj(p) ? p : {}),
      num: p?.num ?? p?.number ?? '',
      name: String(p?.name ?? ''),
      pos: String(p?.pos ?? p?.position ?? ''),
      photo: String(p?.photo ?? p?.img ?? p?.image ?? ''),
      stats: normalizePlayerStats(p?.stats),
    }));
  }

  /* ---- Match analytics cards config (momentum / xG summary / MOTM) ---- */
  function defaultMomentumBuckets() {
    return [25, -15, 40, 10, -30, 20, 35, -10];
  }
  function normalizeMomentumBuckets(raw) {
    const src = Array.isArray(raw) ? raw.slice(0, 10).map((v) => v) : defaultMomentumBuckets();
    while (src.length < 6) src.push(0);
    return src.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(clamp(n, -100, 100)) : 0;
    });
  }
  function normalizeXgSideStats(raw) {
    const s = isObj(raw) ? raw : {};
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, n) : 0; };
    return {
      xg: Math.round(num(s.xg) * 100) / 100,
      bigChances: Math.round(num(s.bigChances)),
      shotsInBox: Math.round(num(s.shotsInBox)),
    };
  }
  function defaultAnalytics() {
    return {
      momentum: { buckets: defaultMomentumBuckets() },
      xgSummary: {
        home: { xg: 0, bigChances: 0, shotsInBox: 0 },
        away: { xg: 0, bigChances: 0, shotsInBox: 0 },
      },
      motm: { mode: 'auto', manualKeys: ['', '', ''] },
    };
  }
  function normalizeAnalytics(raw) {
    const src = isObj(raw) ? raw : {};
    const xg = isObj(src.xgSummary) ? src.xgSummary : {};
    const motm = isObj(src.motm) ? src.motm : {};
    const rawKeys = Array.isArray(motm.manualKeys) ? motm.manualKeys : [];
    return {
      momentum: { buckets: normalizeMomentumBuckets(isObj(src.momentum) ? src.momentum.buckets : null) },
      xgSummary: { home: normalizeXgSideStats(xg.home), away: normalizeXgSideStats(xg.away) },
      motm: {
        mode: motm.mode === 'manual' ? 'manual' : 'auto',
        manualKeys: [0, 1, 2].map((i) => (typeof rawKeys[i] === 'string' ? rawKeys[i] : '')),
      },
    };
  }
  function rankTopPerformers(candidates, motmCfg) {
    const list = (Array.isArray(candidates) ? candidates : []).filter((c) => c && c.player).map((c) => ({
      ...c,
      stats: normalizePlayerStats(c.player.stats),
    }));
    const autoSorted = [...list].sort((a, b) =>
      (b.stats.rating - a.stats.rating) ||
      (b.stats.goals - a.stats.goals) ||
      (b.stats.assists - a.stats.assists) ||
      (b.stats.xg - a.stats.xg) ||
      (String(a.side) === String(b.side) ? 0 : (a.side === 'home' ? -1 : 1)) ||
      (a.index - b.index)
    );
    const cfg = isObj(motmCfg) ? motmCfg : {};
    if (cfg.mode !== 'manual') return autoSorted.slice(0, 3);
    const keys = Array.isArray(cfg.manualKeys) ? cfg.manualKeys : [];
    const slots = [null, null, null];
    const used = new Set();
    for (let i = 0; i < 3; i++) {
      const want = typeof keys[i] === 'string' ? keys[i] : '';
      if (!want) continue;
      const hit = list.find((c) => c.key === want && !used.has(c.key));
      if (hit) { slots[i] = hit; used.add(hit.key); }
    }
    const fill = [...autoSorted];
    for (let i = 0; i < 3; i++) {
      if (slots[i]) continue;
      while (fill.length && used.has(fill[0].key)) fill.shift();
      if (fill.length) { slots[i] = fill.shift(); used.add(slots[i].key); }
    }
    return slots.filter(Boolean);
  }

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtClock = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const makeSceneId = () => `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  function toast(message) {
    let host = $('#pc-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'pc-toast-host';
      host.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none';
      document.body.appendChild(host);
    }
    const el = document.createElement('div');
    el.className = 'pc-toast';
    el.textContent = String(message || '');
    host.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 2600);
  }

  function defaultState() {
    const hXI = [['1', 'Ederson', 'GK'], ['2', 'Walker', 'RB'], ['3', 'Dias', 'CB'], ['4', 'Stones', 'CB'], ['5', 'Ake', 'LB'], ['6', 'Rodri', 'DM'], ['7', 'Foden', 'CM'], ['8', 'De Bruyne', 'AM'], ['9', 'Haaland', 'ST'], ['10', 'Grealish', 'LW'], ['11', 'Sterling', 'RW']].map(([num, name, pos]) => ({ num, name, pos, photo: '', stats: defaultPlayerStats() }));
    const aXI = [['1', 'Courtois', 'GK'], ['2', 'Carvajal', 'RB'], ['3', 'Rudiger', 'CB'], ['4', 'Alaba', 'CB'], ['5', 'Mendy', 'LB'], ['6', 'Tchouameni', 'DM'], ['7', 'Valverde', 'CM'], ['8', 'Bellingham', 'AM'], ['9', 'Vinicius', 'LW'], ['10', 'Rodrygo', 'RW'], ['11', 'Mbappe', 'ST']].map(([num, name, pos]) => ({ num, name, pos, photo: '', stats: defaultPlayerStats() }));
    const hBench = [['12', 'Ortega', 'GK'], ['19', 'Gvardiol', 'CB'], ['16', 'Kovacic', 'CM'], ['17', 'Doku', 'RW']].map(([num, name, pos]) => ({ num, name, pos, photo: '', stats: defaultPlayerStats() }));
    const aBench = [['13', 'Lunin', 'GK'], ['17', 'Lucas Vazquez', 'RB'], ['12', 'Camavinga', 'CM'], ['7', 'Brahim Diaz', 'AM']].map(([num, name, pos]) => ({ num, name, pos, photo: '', stats: defaultPlayerStats() }));
    const legacy = (list) => list.map((p) => ({ number: p.num, name: p.name, position: p.pos }));
    return {
      scores: { home: 0, away: 0 },
      teamNames: { home: 'HOME TEAM', away: 'AWAY TEAM' },
      abbreviations: { home: 'HOM', away: 'AWY' },
      logos: { home: '', away: '' },
      kitColors: { home: { primary: '#0b1f3a', secondary: '#ffffff' }, away: { primary: '#c8102e', secondary: '#ffffff' } },
      activeTheme: 'pl',
      skin: { bg: '', fg: '', accent: '', accent2: '' },
      clockSeconds: 0, period: 'PRE', stoppageTime: 0, clockRunning: false,
      clockBaseSeconds: 0, clockBaseSec: 0, clockStartedAt: null, serverNow: Date.now(),
      addedTime: 0,
      aggregate: { enabled: false, home: 0, away: 0 },
      redCards: { home: 0, away: 0 },
      penalties: { visible: false, home: [], away: [], turn: 'home' },
      visualTemplates: [],
      sportProfile: 'football',
      customVars: { title: 'MATCHDAY LIVE', subtitle: 'PitchCast Pro Studio', stadium: 'Your Stadium', kickoff: '20:00' },
      customLabels: { scorebug: 'Scorebug', goal: 'Goal', card: 'Card', sub: 'Sub', lowerThird: 'Lower Third' },
      studioScenes: [],
      slotOverrides: { scorebug: null, goal: null, card: null, sub: null, lowerThird: null, stats: null },
      activeStudioScene: null,
      lineupFormation: { home: '4-3-3', away: '4-2-3-1' },
      lineups: { home: legacy(hXI), away: legacy(aXI) },
      bench: { home: legacy(hBench), away: legacy(aBench) },
      home: { name: 'HOME TEAM', abbr: 'HOM', primaryColor: '#0b1f3a', secondaryColor: '#ffffff', logoUrl: '', xi: hXI, bench: hBench, formation: '4-3-3', kitPattern: 'solid', manager: '' },
      away: { name: 'AWAY TEAM', abbr: 'AWY', primaryColor: '#c8102e', secondaryColor: '#ffffff', logoUrl: '', xi: aXI, bench: aBench, formation: '4-2-3-1', kitPattern: 'solid', manager: '' },
      manager: { home: '', away: '' },
      kitPattern: { home: 'solid', away: 'solid' },
      lineupView: 'home',
      lineupDisplayMode: 'wave',
      lineupCardStyle: 'cards',
      autoUpdateLineup: true,
      autoStatsOnGoal: true,
      sfx: { enabled: false, volume: 0.65, goalUrl: '', cardUrl: '', whistleUrl: '', wipeUrl: '' },
      eventAssets: { goalStinger: { home: '', away: '' }, competitionLogo: '', sponsorBug: { url: '', position: 'top-right', scale: 100, visible: false } },
      assetsConfig: { goalStingerUrl: '', sponsorBugUrl: '', sponsorPosition: 'bottom-right', sponsorScale: 100, sponsorVisible: false },
      sponsors: { enabled: false, position: 'scorebug', intervalSec: 30, items: [] },
      customOverlays: [
        { id: 'preset-match-title', name: 'Match Title Card', variant: 'title-card', tag: 'MATCHDAY', title: 'Man City vs Real Madrid', sub: 'UEFA Champions League', logoUrl: '', venue: 'Etihad Stadium', kickoff: '20:00', duration: 8000, hold: false },
        { id: 'preset-commentators', name: 'Commentator Names', variant: 'lower-third', tag: 'COMMENTARY', title: 'Your Commentators', sub: 'Lead commentator · Co-commentator', logoUrl: '', venue: '', kickoff: '', duration: 7000, hold: false },
        { id: 'preset-full-time', name: 'Full-Time Summary', variant: 'full-time', tag: 'FULL-TIME', title: 'Full-Time Summary', sub: 'Thanks for watching — catch the highlights next.', logoUrl: '', venue: '', kickoff: '', duration: 9000, hold: false },
      ],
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
      stats: { possession: { home: 50, away: 50 }, shots: { home: 0, away: 0 }, shotsOnTarget: { home: 0, away: 0 }, corners: { home: 0, away: 0 }, fouls: { home: 0, away: 0 }, offsides: { home: 0, away: 0 }, yellowCards: { home: 0, away: 0 }, redCards: { home: 0, away: 0 }, saves: { home: 0, away: 0 } },
      analytics: defaultAnalytics(),
      activeOverlayTriggers: { goal: null, card: null, substitution: null, lowerThird: null, var: null, offside: null, replay: null, liveWipe: null, highlightWipe: null, gridGraphic: null, penalties: null, matchday: null, referee: null, fixtures: null, form: null, standings: null, channelBug: true, lineup: null, stats: false, playerCard: null, playerCompare: null, momentum: null, xgSummary: null, topPerformers: null, scoreboard: true },
      activeOverlays: { scoreboard: true, lineup: null, stats: false, lowerThird: null, var: null, eventBanner: null, ticker: false, liveWipe: null, highlightWipe: null, gridGraphic: null, penalties: null },
      ticker: {
        visible: false,
        scroll: true,
        row1: 'PITCHCAST CHAMPIONS CUP 2026  •  LIVE COMMUNITY BROADCAST',
        row2: 'METRO ROVERS 1 - 0 HARBOR UNITED  |  RIVERSIDE SPORTS ARENA',
        row3: 'Original YouTube-Safe Broadcast Package  •  Follow @PitchCastMedia  •  Next Match: RDG vs VLY at 8:00 PM',
        matchEnabled: false,
        customText: '',
      },
      lastEvent: null, updatedAt: new Date().toISOString(),
    };
  }

  let state = defaultState();
  let remoteInitLoaded = false;
  let localSaveTimer = null;
  let pageRender = null;
  const skinChangeHooks = [];

  function persistentStateSlice() {
    const cfg = {};
    for (const key of PERSISTENT_KEYS) {
      if (hasOwn(state, key)) cfg[key] = JSON.parse(JSON.stringify(state[key]));
    }
    cfg.presets = Array.isArray(state.customOverlays) ? JSON.parse(JSON.stringify(state.customOverlays)) : [];
    delete cfg.customOverlays;
    return { __pitchcast: true, version: 1, savedAt: new Date().toISOString(), config: cfg };
  }
  function scheduleLocalSave() {
    clearTimeout(localSaveTimer);
    localSaveTimer = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(persistentStateSlice())); } catch {}
    }, 450);
  }
  function hydrateFromLocalStorage() {
    let raw;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch { return false; }
    if (!raw) return false;
    let saved;
    try { saved = JSON.parse(raw); } catch { return false; }
    if (!isObj(saved) || saved.__pitchcast !== true || !isObj(saved.config)) return false;
    const cfg = saved.config, patch = {};
    for (const key of PERSISTENT_KEYS) if (hasOwn(cfg, key)) patch[key] = cfg[key];
    if (Array.isArray(cfg.presets)) patch.customOverlays = cfg.presets;
    for (const side of ['home', 'away']) {
      if (!isObj(patch[side])) continue;
      const defaults = defaultState()[side];
      patch[side] = {
        ...patch[side],
        xi: normalizeRosterList(patch[side].xi, defaults.xi),
        bench: normalizeRosterList(patch[side].bench, defaults.bench),
      };
    }
    state = deepMerge(state, patch);
    return true;
  }
  function exportMatchJson() {
    const data = persistentStateSlice();
    const slug = (v) => String(v || 'MATCH').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18) || 'MATCH';
    const name = `pitchcast-${slug(abbrev('home'))}-vs-${slug(abbrev('away'))}.json`;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${name}`);
  }
  function importMatchJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try { parsed = JSON.parse(String(reader.result || '')); }
      catch { toast('Import failed — that file is not valid JSON.'); return; }
      const cfg = isObj(parsed) ? (isObj(parsed.config) ? parsed.config : parsed) : null;
      if (!cfg) { toast('Import failed — no PitchCast match data found.'); return; }
      const picked = {}; let count = 0;
      for (const key of PERSISTENT_KEYS) {
        if (!hasOwn(cfg, key)) continue;
        const val = cfg[key];
        if (['eventLog', 'customOverlays', 'presets'].includes(key) && !Array.isArray(val)) continue;
        if (['stats', 'penalties', 'ticker', 'standings', 'sfx', 'home', 'away', 'teamNames', 'abbreviations', 'logos', 'kitColors', 'lineupDisplayMode', 'sponsors'].includes(key) && !isObj(val)) continue;
        picked[key] = val; count++;
      }
      if (!count) { toast('Import failed — no recognised match sections found.'); return; }
      if (Array.isArray(picked.presets)) { picked.customOverlays = picked.presets; delete picked.presets; }
      sync.update(picked);
      toast(`Imported match template · ${count} section${count === 1 ? '' : 's'} restored.`);
    };
    reader.onerror = () => toast('Import failed — could not read that file.');
    reader.readAsText(file);
  }

  /* ---- Team / skin helpers ---- */
  function getTeam(side) {
    const s = side === 'away' ? 'away' : 'home';
    const team = (state && isObj(state[s])) ? state[s] : {};
    const defName = s === 'home' ? 'HOME TEAM' : 'AWAY TEAM';
    const defAbbr = s === 'home' ? 'HOM' : 'AWY';
    const name = String(team.name || state.teamNames?.[s] || defName);
    const explicit = String(team.abbr || state.abbreviations?.[s] || '').trim();
    const untouched = !explicit || explicit.toUpperCase() === defAbbr;
    const named = name.trim() && name.trim().toUpperCase() !== defName;
    let code = explicit || defAbbr;
    if (untouched && named) {
      const derived = name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();
      if (derived) code = derived;
    }
    code = String(code).slice(0, 3).toUpperCase();
    const primary = String(team.primaryColor || state.kitColors?.[s]?.primary || (s === 'home' ? '#0b1f3a' : '#c8102e'));
    const secondary = String(team.secondaryColor || state.kitColors?.[s]?.secondary || '#ffffff');
    const logoUrl = String(team.logoUrl || state.logos?.[s] || '');
    return { side: s, name, code, primary, secondary, logoUrl, kit: { primary, secondary } };
  }
  const abbrev = (side) => getTeam(side).code;
  const kit = (side) => { const t = getTeam(side); return { primary: t.primary, secondary: t.secondary }; };
  function teamColor(side) { return getTeam(side).primary; }
  function badge(side, cls = '') {
    const t = getTeam(side);
    const logo = t.logoUrl;
    return `<div class="${cls}" style="background:linear-gradient(145deg,${esc(t.primary)},${esc(t.secondary)})">${logo ? `<img src="${esc(logo)}" alt="${esc(t.code)} logo" referrerpolicy="no-referrer">` : esc(t.code)}</div>`;
  }
  function channelLogoUrl() {
    return state.assetsConfig?.channelLogoUrl || state.eventAssets?.competitionLogo || '';
  }
  function applySkin() {
    const theme = state.activeTheme || 'pl';
    const t = THEME_SKINS[theme] || THEME_SKINS.pl;
    const custom = state.skin || {};
    const prevSkin = document.body.dataset.skin;
    const nextSkin = THEME_SKINS[theme] ? theme : 'pl';
    document.body.dataset.skin = nextSkin;
    const labelLang = EVENT_LABEL_PRESETS[eventLabelPresetKey(state.customVars)]?.lang || 'en';
    if (document.documentElement.lang !== labelLang) document.documentElement.lang = labelLang;
    if (document.body.dataset.broadcastLang !== labelLang) document.body.dataset.broadcastLang = labelLang;
    const root = document.documentElement;
    root.style.setProperty('--skin-bg', custom.bg || t.bg);
    root.style.setProperty('--skin-fg', custom.fg || t.fg);
    root.style.setProperty('--skin-accent', custom.accent || t.accent);
    root.style.setProperty('--skin-accent2', custom.accent2 || t.accent2);
    root.style.setProperty('--skin-score-bg', t.scoreBg);
    root.style.setProperty('--skin-score-fg', t.scoreFg);
    root.style.setProperty('--skin-meta-bg', t.metaBg);
    root.style.setProperty('--skin-font', t.font);
    root.style.setProperty('--sb-shape', t.sbShape);
    root.style.setProperty('--home', teamColor('home'));
    root.style.setProperty('--away', teamColor('away'));
    if (nextSkin === 'custom') {
      const corner = custom.corner || 'modern';
      const motion = custom.motion || 'balanced';
      const radius = corner === 'sharp' ? '4px' : (corner === 'pill' ? '28px' : '14px');
      const radiusLg = corner === 'sharp' ? '8px' : (corner === 'pill' ? '34px' : '22px');
      const dur = motion === 'snappy' ? '0.28s' : (motion === 'cinematic' ? '0.62s' : '0.45s');
      const ease = motion === 'snappy' ? 'cubic-bezier(0.2,0.9,0.2,1)' : (motion === 'cinematic' ? 'cubic-bezier(0.22,0.61,0.36,1)' : 'cubic-bezier(0.16,0.9,0.22,1)');
      root.style.setProperty('--skin-radius', radius);
      root.style.setProperty('--skin-radius-lg', radiusLg);
      root.style.setProperty('--skin-dur', dur);
      root.style.setProperty('--skin-ease', ease);
    } else {
      root.style.removeProperty('--skin-radius');
      root.style.removeProperty('--skin-radius-lg');
      root.style.removeProperty('--skin-dur');
      root.style.removeProperty('--skin-ease');
    }
    if (prevSkin && prevSkin !== nextSkin) {
      for (const fn of skinChangeHooks) {
        try { fn(prevSkin, nextSkin); } catch (err) { console.warn('[pitchcast] skin hook', err); }
      }
    }
  }
  function onSkinChange(fn) { if (typeof fn === 'function') skinChangeHooks.push(fn); }

  /* ---- State normalization ---- */
  function normalizeKickValue(k) {
    if (k === true || k === 'scored' || k === 'goal' || k === 'on') return 'goal';
    if (k === 'pending') return 'pending';
    return 'miss';
  }
  function normalizeKickList(v) {
    if (!Array.isArray(v)) return null;
    const out = v.slice(0, 50).map(normalizeKickValue);
    while (out.length && out[out.length - 1] === 'pending') out.pop();
    return out;
  }
  function computePenaltyStatus(pen) {
    const h = normalizeKickList(pen?.home) || normalizeKickList(pen?.homeKicks) || [];
    const a = normalizeKickList(pen?.away) || normalizeKickList(pen?.awayKicks) || [];
    const hScore = h.filter((x) => x === 'goal').length;
    const aScore = a.filter((x) => x === 'goal').length;
    const hTaken = h.filter((x) => x === 'goal' || x === 'miss').length;
    const aTaken = a.filter((x) => x === 'goal' || x === 'miss').length;
    let winner = null, isSudden = false;
    if (hTaken <= 5 && aTaken <= 5) {
      const hRem = 5 - hTaken, aRem = 5 - aTaken;
      if (hScore > aScore + aRem) winner = 'home';
      else if (aScore > hScore + hRem) winner = 'away';
      else if (hTaken === 5 && aTaken === 5 && hScore === aScore) isSudden = true;
    } else {
      isSudden = true;
      if (hTaken === aTaken && hScore !== aScore) winner = hScore > aScore ? 'home' : 'away';
    }
    const completedRounds = Math.min(hTaken, aTaken);
    const round = winner ? Math.max(hTaken, aTaken) : completedRounds + 1;
    const totalSlots = isSudden ? Math.max(5, round) : 5;
    return { h, a, home: h, away: a, hScore, aScore, hTaken, aTaken, isSudden, winner, totalSlots, round };
  }
  function normalizePenalties(p = {}) {
    p = isObj(p) ? p : {};
    const list = normalizeKickList;
    let home = list(p.home), away = list(p.away);
    const homeKicks = list(p.homeKicks), awayKicks = list(p.awayKicks);
    if (!home && !away && (homeKicks || awayKicks)) { home = homeKicks || []; away = awayKicks || []; }
    const num = (v) => Math.max(0, Math.min(50, Math.floor(Number(v) || 0)));
    if (!home && !away) { home = Array(num(p.home)).fill('goal'); away = Array(num(p.away)).fill('goal'); }
    home = home || []; away = away || [];
    const st = computePenaltyStatus({ home, away });
    const turn = p.turn === 'away' ? 'away' : (p.turn === 'home' ? 'home' : (st.hTaken <= st.aTaken ? 'home' : 'away'));
    const next = { ...p, visible: p.visible === true, home, away, turn, homeKicks: home, awayKicks: away };
    return {
      ...next,
      homeScore: st.hScore, awayScore: st.aScore, round: st.round,
      phase: st.winner ? 'complete' : (st.isSudden ? 'suddenDeath' : 'bestOf5'),
      winner: st.winner, nextSide: st.winner ? null : turn,
    };
  }
  function normalizeCustomVars(v) {
    const out = {};
    if (isObj(v)) for (const [k, val] of Object.entries(v)) {
      const key = String(k || '').trim().slice(0, 40);
      if (key) out[key] = String(val ?? '').slice(0, 200);
    }
    return out;
  }
  function normalizeCustomLabels(v) {
    const def = { scorebug: 'Scorebug', goal: 'Goal', card: 'Card', sub: 'Sub', lowerThird: 'Lower Third' };
    const out = { ...def };
    if (isObj(v)) for (const k of Object.keys(def)) if (typeof v[k] === 'string' && v[k].trim()) out[k] = v[k].trim().slice(0, 40);
    return out;
  }
  function normalizeSlotOverrides(v) {
    const out = {};
    const src = isObj(v) ? v : {};
    for (const k of SLOT_OVERRIDE_KEYS) out[k] = (typeof src[k] === 'string' && src[k].trim()) ? src[k].trim().slice(0, 80) : null;
    return out;
  }
  function normalizeSponsors(v) {
    const src = isObj(v) ? v : {};
    const rawItems = Array.isArray(src.items) ? src.items : [];
    const items = rawItems.slice(0, 12).map((it, i) => {
      const o = isObj(it) ? it : {};
      const srcUrl = String(o.src || o.url || '').trim().slice(0, 500000);
      if (!srcUrl) return null;
      return {
        id: String(o.id || `sp_${i + 1}`).slice(0, 80),
        name: String(o.name || '').trim().slice(0, 40),
        src: srcUrl,
      };
    }).filter(Boolean);
    const pos = src.position === 'ticker' ? 'ticker' : 'scorebug';
    const intervalSec = Math.max(10, Math.min(120, Math.round(Number(src.intervalSec) || 30)));
    return { enabled: !!src.enabled, position: pos, intervalSec, items };
  }
  function normalizeSceneElement(el, i) {
    const raw = isObj(el) ? el : {};
    const num = (v, fb) => Number.isFinite(Number(v)) ? Number(v) : fb;
    const legacyPct = [raw.x, raw.y, raw.w, raw.h].every((v) => num(v, 0) >= 0 && num(v, 0) <= 100) && num(raw.w, 0) > 0 && num(raw.w, 0) <= 100;
    const x = legacyPct ? Math.round(num(raw.x, 0) * 19.2) : Math.round(num(raw.x, 100));
    const y = legacyPct ? Math.round(num(raw.y, 0) * 10.8) : Math.round(num(raw.y, 100));
    const w = legacyPct ? Math.round(num(raw.w, 20) * 19.2) : Math.round(num(raw.w, 320));
    const h = legacyPct ? Math.round(num(raw.h, 12) * 10.8) : Math.round(num(raw.h, 80));
    const opacityRaw = num(raw.opacity, 1);
    const opacity = opacityRaw > 1 ? Math.max(0, Math.min(1, opacityRaw / 100)) : Math.max(0, Math.min(1, opacityRaw));
    const type = SC_TYPES.includes(raw.type) ? raw.type : 'text';
    return {
      id: String(raw.id || `el_${i + 1}`).slice(0, 80),
      name: String(raw.name || raw.label || `Layer ${i + 1}`).slice(0, 60),
      type,
      x: Math.max(0, Math.min(1920, x)),
      y: Math.max(0, Math.min(1080, y)),
      w: Math.max(4, Math.min(1920, w)),
      h: Math.max(2, Math.min(1080, h)),
      z: Math.max(0, Math.min(999, Math.floor(num(raw.z, i + 1)))),
      hidden: !!raw.hidden,
      locked: !!raw.locked,
      opacity,
      text: String(raw.text ?? raw.content ?? raw.label ?? '').slice(0, 400),
      url: String(raw.url || '').slice(0, 1000),
      bg: String(raw.bg || 'transparent').slice(0, 60),
      color: String(raw.color || '#ffffff').slice(0, 60),
      fontSize: Math.max(8, Math.min(240, Math.round(num(raw.fontSize, 32)))),
      fontWeight: Math.max(100, Math.min(900, Math.round(num(raw.fontWeight, 700)))),
      textAlign: ['left', 'center', 'right'].includes(raw.textAlign) ? raw.textAlign : 'left',
      radius: Math.max(0, Math.min(200, Math.round(num(raw.radius, 0)))),
      borderWidth: Math.max(0, Math.min(40, Math.round(num(raw.borderWidth, 0)))),
      borderColor: String(raw.borderColor || '#38bdf8').slice(0, 60),
      shadow: !!raw.shadow,
      anim: SC_ANIMS.includes(raw.anim) ? raw.anim : 'fade',
      animDur: Math.max(100, Math.min(5000, Math.round(num(raw.animDur ?? raw.animDuration ?? 500, 500)))), 
    };
  }
  function normalizeStudioScene(scene, index = 0) {
    if (!isObj(scene)) return null;
    const rawC = isObj(scene.canvas) ? scene.canvas : {};
    const cw = Math.max(100, Math.min(1920, Math.round(Number(rawC.width || scene.width || 1920) || 1920)));
    const ch = Math.max(60, Math.min(1080, Math.round(Number(rawC.height || scene.height || 1080) || 1080)));
    const elements = (Array.isArray(scene.elements) ? scene.elements : []).slice(0, 60).map(normalizeSceneElement).filter(Boolean)
      .map((el, i) => ({ ...el, z: el.z || (i + 1) })).sort((a, b) => a.z - b.z);
    return {
      id: String(scene.id || `sc_${index + 1}_${Date.now().toString(36)}`).slice(0, 80),
      name: String(scene.name || 'Studio scene').slice(0, 60),
      canvas: { width: cw, height: ch, bg: String(rawC.bg || scene.background || 'transparent').slice(0, 60), anchor: SC_ANCHORS.includes(rawC.anchor) ? rawC.anchor : 'center' },
      elements,
    };
  }
  function normalizeRemoteState(payload, current = state) {
    const { __init, ...rest } = payload || {};
    const patch = { ...rest };
    const defaults = defaultState();
    const prev = isObj(current) ? current : defaults;
    const isBenchPatch = (list) => Array.isArray(list) && list.every(isObj);
    for (const side of ['home', 'away']) {
      const incomingXi = payload?.[side]?.xi?.length ? payload[side].xi : (validPlayerList(payload?.lineups?.[side]) ? payload.lineups[side] : null);
      const currentXi = prev[side]?.xi?.length ? prev[side].xi : (validPlayerList(prev.lineups?.[side]) ? prev.lineups[side] : null);
      const xi = normalizeRosterList(incomingXi, validPlayerList(currentXi) ? currentXi : defaults[side].xi);

      const incomingBench = payload?.[side]?.bench?.length ? payload[side].bench : (isBenchPatch(payload?.bench?.[side]) ? payload.bench[side] : null);
      const currentBench = prev[side]?.bench?.length ? prev[side].bench : (isBenchPatch(prev.bench?.[side]) ? prev.bench[side] : null);
      const benchSource = incomingBench?.length ? incomingBench
        : (currentBench?.length ? currentBench : defaults[side].bench);
      const bench = normalizeRosterList(benchSource, defaults[side].bench);

      patch[side] = { ...(payload?.[side] || {}), xi, bench };
      patch.lineups = { ...(patch.lineups || {}), [side]: xi.map((p) => ({ number: p.num, name: p.name, position: p.pos, stats: p.stats })) };
      patch.bench = { ...(patch.bench || {}), [side]: bench.map((p) => ({ number: p.num, name: p.name, position: p.pos, stats: p.stats })) };
    }
    if (isObj(patch.activeOverlays)) {
      const ao = patch.activeOverlays;
      patch.activeOverlayTriggers = { ...(patch.activeOverlayTriggers || {}) };
      if (hasOwn(ao, 'scoreboard')) patch.activeOverlayTriggers.scoreboard = ao.scoreboard !== false;
      if (hasOwn(ao, 'stats')) patch.activeOverlayTriggers.stats = !!ao.stats;
      if (hasOwn(ao, 'lowerThird')) patch.activeOverlayTriggers.lowerThird = ao.lowerThird || null;
      if (hasOwn(ao, 'var')) patch.activeOverlayTriggers.var = ao.var || null;
      for (const key of ['liveWipe', 'highlightWipe', 'gridGraphic', 'penalties']) {
        if (hasOwn(ao, key)) patch.activeOverlayTriggers[key] = ao[key] || null;
      }
      if (hasOwn(ao, 'lineup')) {
        if (!ao.lineup) patch.activeOverlayTriggers.lineup = null;
        else {
          const view = ao.lineup === 'compare' ? 'both' : ao.lineup;
          patch.lineupView = view;
          patch.activeOverlayTriggers.lineup = { active: true, view };
        }
      }
      if (hasOwn(ao, 'eventBanner') && ao.eventBanner && isObj(ao.eventBanner)) {
        const key = String(ao.eventBanner.overlay || ao.eventBanner.type || ao.eventBanner.key || '');
        if (key) patch.activeOverlayTriggers[key] = { ...ao.eventBanner, overlay: key };
      }
      if (hasOwn(ao, 'ticker')) patch.ticker = { ...(payload.ticker || {}), visible: !!ao.ticker };
    }
    if (isObj(payload.ticker)) {
      const nextTicker = { ...(state.ticker || {}), ...payload.ticker, scroll: payload.ticker.scroll !== false };
      if (hasOwn(payload.ticker, 'matchEnabled')) nextTicker.matchEnabled = !!payload.ticker.matchEnabled;
      if (hasOwn(payload.ticker, 'customText')) nextTicker.customText = String(payload.ticker.customText || '').slice(0, 160);
      patch.ticker = nextTicker;
    }
    if (isObj(payload.standings)) patch.standings = { rows: Array.isArray(payload.standings.rows) ? payload.standings.rows.slice(0, 20).map((r) => ({ team: String(r?.team || '').slice(0, 60), p: String(r?.p ?? '').slice(0, 6), gd: String(r?.gd ?? '').slice(0, 6), pts: String(r?.pts ?? '').slice(0, 6) })) : [] };
    if (isObj(payload.penalties)) patch.penalties = normalizePenalties(payload.penalties);
    if (hasOwn(payload, 'addedTime')) patch.addedTime = Math.max(0, Number(payload.addedTime) || 0);
    if (isObj(payload.aggregate)) patch.aggregate = { enabled: !!payload.aggregate.enabled, home: Number(payload.aggregate.home) || 0, away: Number(payload.aggregate.away) || 0 };
    if (isObj(payload.redCards)) patch.redCards = { home: Math.max(0, Number(payload.redCards.home) || 0), away: Math.max(0, Number(payload.redCards.away) || 0) };
    if (hasOwn(payload, 'clockBaseSec') || hasOwn(payload, 'clockBaseSeconds')) patch.clockBaseSec = Math.max(0, Number(payload.clockBaseSec ?? payload.clockBaseSeconds) || 0), patch.clockBaseSeconds = patch.clockBaseSec;
    if (hasOwn(payload, 'clockStartedAt')) patch.clockStartedAt = payload.clockStartedAt === null ? null : (Number.isFinite(Number(payload.clockStartedAt)) ? Number(payload.clockStartedAt) : null);
    if (hasOwn(payload, 'clockSec') || hasOwn(payload, 'clockSeconds')) { const sec = Math.max(0, Number(payload.clockSec ?? payload.clockSeconds) || 0); patch.clockSec = sec; patch.clockSeconds = sec; }
    if (hasOwn(payload, 'clockRunning')) patch.clockRunning = !!payload.clockRunning;
    if (typeof payload.sportProfile === 'string') patch.sportProfile = payload.sportProfile.slice(0, 60) || 'football';
    if (isObj(payload.customLabels)) patch.customLabels = normalizeCustomLabels(payload.customLabels);
    if (isObj(payload.customVars)) patch.customVars = normalizeCustomVars(payload.customVars);
    if (Array.isArray(payload.studioScenes)) patch.studioScenes = payload.studioScenes.slice(0, 40).map(normalizeStudioScene).filter(Boolean);
    if (isObj(payload.slotOverrides)) patch.slotOverrides = normalizeSlotOverrides(payload.slotOverrides);
    if (hasOwn(payload, 'activeStudioScene')) patch.activeStudioScene = isObj(payload.activeStudioScene) ? normalizeStudioScene(payload.activeStudioScene) : (payload.activeStudioScene ? String(payload.activeStudioScene).slice(0, 80) : null);
    if (hasOwn(payload, 'sponsors')) patch.sponsors = normalizeSponsors(payload.sponsors);
    return patch;
  }

  /* ---- Sync engine (server-authoritative WS + BroadcastChannel fallback) ---- */
  let presence = { count: IS_FILE ? 1 : 0, obsCount: 0, devices: [] };
  let connection = { status: IS_FILE ? 'local' : 'reconnecting', channel: null, ws: null, retryTimer: null, peers: new Set(), attempt: 0 };
  let health = { latencyMs: null, obsCount: 0, lastPongAt: 0, pingTimer: null };

  function obsCountValue() {
    const n = Number.isFinite(Number(presence.obsCount)) ? Number(presence.obsCount) : Number(health.obsCount) || 0;
    return Math.max(0, n);
  }

  function renderBadge() {
    const live = connection.status === 'live', local = connection.status === 'local';
    const obsN = obsCountValue();
    const lat = Number.isFinite(Number(health.latencyMs)) ? Math.max(0, Math.round(health.latencyMs)) : null;
    let label;
    let cls = '';
    let dotStyle = '';
    if (local) {
      label = 'LOCAL FALLBACK';
      cls = 'is-local';
    } else if (!live) {
      label = 'OFFLINE';
      cls = 'is-offline';
    } else if (obsN === 0) {
      label = lat !== null ? `NO OBS • ${lat}ms` : 'NO OBS';
      cls = 'is-slow';
      dotStyle = 'background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.18)';
    } else if (lat !== null && lat >= 120) {
      label = `SLOW • ${lat}ms · ${obsN} OBS`;
      cls = 'is-slow';
      dotStyle = 'background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.18)';
    } else {
      label = lat !== null ? `LIVE • ${lat}ms · ${obsN} OBS` : `LIVE · ${obsN} OBS`;
      cls = 'is-live';
      dotStyle = 'background:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.18)';
    }
    const count = live ? Math.max(1, presence.count || 0) : (local ? Math.max(1, presence.count || 1) : 0);
    const detail = count > 0 ? count + ' device' + (count === 1 ? '' : 's') : '';
    document.querySelectorAll('[data-sync-badge]').forEach((el) => {
      el.className = 'sync-badge ' + cls;
      el.innerHTML = `<i class="sync-dot" style="${dotStyle}"></i><span class="sync-label">${esc(label)}</span><span class="sync-count">${esc(detail)}</span>`;
      el.title = live
        ? `Connection: ${label}${lat !== null ? `\nLatency: ${lat}ms` : ''}\nOBS clients: ${obsN}\nDevices: ${count}`
        : (local ? 'Local fallback mode (file://)' : 'Disconnected from server');
    });
  }

  function stopHealthPing() {
    if (health.pingTimer) { clearInterval(health.pingTimer); health.pingTimer = null; }
  }

  function startHealthPing(ws) {
    stopHealthPing();
    const sendPing = () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try { ws.send(JSON.stringify({ type: 'PING', ts: Date.now() })); } catch {}
    };
    sendPing();
    health.pingTimer = setInterval(sendPing, 5000);
  }

  function hasRosterPatch(payload) {
    return ['__init', 'home', 'away', 'lineups', 'bench'].some((key) => hasOwn(payload, key));
  }
  function applyRemote(payload, forceInit = false, meta = null) {
    if (!isObj(payload)) return;
    const normalize = forceInit || payload.__init || hasRosterPatch(payload);
    state = deepMerge(state, normalize ? normalizeRemoteState(payload, state) : payload);
    // Clock-only ticks update the clock DOM text without rebuilding overlay layers.
    if (meta && meta.clockTick === true) {
      renderBadge();
      syncClockDom();
      return;
    }
    render();
  }

  class SyncEngine {
    constructor() {
      if (IS_FILE) this.initBroadcastOnly(); else this.connectWS();
      window.addEventListener('beforeunload', () => { try { this.bc?.close(); } catch {} });
    }
    initBroadcastOnly() {
      connection.status = 'local';
      this.bc = new BroadcastChannel('pitchcast_sync');
      this.bc.onmessage = (ev) => {
        const m = ev.data; if (!isObj(m) || m.senderId === DEVICE_ID) return;
        if (m.type === 'INIT_STATE' || m.type === 'UPDATE_STATE' || m.type === 'TRIGGER_EVENT') { if (m.type === 'INIT_STATE') remoteInitLoaded = true; applyRemote(m.payload, m.type === 'INIT_STATE', m.meta); }
        if (m.type === 'PRESENCE_REQUEST') this.bc.postMessage({ type: 'PRESENCE', senderId: DEVICE_ID, payload: { count: 1, devices: [{ id: DEVICE_ID, mode: MODE, label: DEVICE_LABEL }] } });
      };
      this.bc.postMessage({ type: 'PRESENCE_REQUEST', senderId: DEVICE_ID });
      renderBadge();
    }
    connectWS() {
      clearTimeout(connection.retryTimer);
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      let ws;
      try { ws = new WebSocket(`${proto}//${window.location.host}`); }
      catch { this.scheduleReconnect(); return; }
      connection.ws = ws;
      ws.onopen = () => {
        connection.attempt = 0; connection.status = 'live';
        ws.send(JSON.stringify({ type: 'HELLO', payload: { id: DEVICE_ID, mode: MODE, label: DEVICE_LABEL } }));
        startHealthPing(ws);
        try {
          this.bc = this.bc || new BroadcastChannel('pitchcast_sync');
          this.bc.onmessage = (ev) => {
            const m = ev.data; if (!isObj(m) || m.senderId === DEVICE_ID) return;
            if (m.type === 'PRESENCE_REQUEST') this.bc.postMessage({ type: 'PRESENCE', senderId: DEVICE_ID, payload: presence });
          };
        } catch {}
        renderBadge();
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.type === 'INIT_STATE') { remoteInitLoaded = true; applyRemote({ ...m.payload, __init: true }, true, m.meta); }
        else if (m.type === 'UPDATE_STATE' || m.type === 'TRIGGER_EVENT') { applyRemote(m.payload, false, m.meta); }
        else if (m.type === 'PRESENCE') { presence = m.payload || presence; renderBadge(); }
        else if (m.type === 'PONG') {
          const now = Date.now();
          const sent = typeof m.ts === 'number' ? m.ts : null;
          health.latencyMs = sent !== null ? Math.max(0, now - sent) : health.latencyMs;
          health.lastPongAt = now;
          if (Number.isFinite(Number(m.obsCount))) {
            health.obsCount = Math.max(0, Number(m.obsCount));
            presence = { ...presence, obsCount: health.obsCount };
          }
          renderBadge();
        }
        else if (m.type === 'ERROR') { console.warn('[pitchcast]', m.payload?.message); }
      };
      ws.onerror = () => { /* onclose handles retry */ };
      ws.onclose = () => {
        connection.ws = null;
        connection.status = 'reconnecting';
        stopHealthPing();
        health.latencyMs = null;
        renderBadge();
        try {
          this.bc = this.bc || new BroadcastChannel('pitchcast_sync');
          this.bc.onmessage = (ev) => {
            const m = ev.data; if (!isObj(m) || m.senderId === DEVICE_ID) return;
            if (m.type === 'INIT_STATE' || m.type === 'UPDATE_STATE' || m.type === 'TRIGGER_EVENT') { if (m.type === 'INIT_STATE') remoteInitLoaded = true; applyRemote(m.payload, m.type === 'INIT_STATE', m.meta); }
            else if (m.type === 'PRESENCE') { presence = m.payload || presence; renderBadge(); }
            else if (m.type === 'PRESENCE_REQUEST') this.bc.postMessage({ type: 'PRESENCE', senderId: DEVICE_ID, payload: presence });
          };
          this.bc.postMessage({ type: 'PRESENCE_REQUEST', senderId: DEVICE_ID });
        } catch {}
        this.scheduleReconnect();
      };
    }
    scheduleReconnect() {
      clearTimeout(connection.retryTimer);
      connection.status = 'reconnecting'; renderBadge();
      connection.attempt++;
      connection.retryTimer = setTimeout(() => this.connectWS(), 2000);
    }
    send(type, payload, opts = {}) {
      if (opts.localOnly) { applyRemote(payload); return; }
      if (type === 'TRIGGER_EVENT' && payload?.overlay) {
        const overlayKey = payload.overlay;
        payload = { ...payload, activeOverlayTriggers: { ...(payload.activeOverlayTriggers || {}), [overlayKey]: { ...payload, exiting: false } } };
        if (!payload.activeOverlays && ['goal', 'card', 'substitution', 'lowerThird', 'var'].includes(overlayKey)) {
          payload.activeOverlays = { ...(state.activeOverlays || {}), eventBanner: overlayKey };
        }
      }
      const msg = { type, payload, clientId: DEVICE_ID };
      if (connection.ws && connection.ws.readyState === WebSocket.OPEN) {
        connection.ws.send(JSON.stringify(msg));
        applyRemote(payload);
      } else {
        applyRemote(payload);
        try { this.bc?.postMessage({ ...msg, senderId: DEVICE_ID }); } catch {}
      }
    }
    update(patch) { this.send('UPDATE_STATE', patch); scheduleLocalSave(); }
    trigger(payload) { this.send('TRIGGER_EVENT', payload); }
  }
  const sync = new SyncEngine();

  /* ---- Clock: DOM-only updates, never rebuild overlay layers ---- */
  function getLiveClockSec(now = Date.now()) {
    const base = Number(state.clockBaseSec ?? state.clockBaseSeconds ?? 0) || 0;
    if (!state.clockRunning || !state.clockStartedAt) return Math.max(0, Number(state.clockSec ?? state.clockSeconds ?? 0) || base);
    const started = Number(state.clockStartedAt);
    if (!Number.isFinite(started) || started <= 0) return Math.max(0, Number(state.clockSec ?? state.clockSeconds ?? 0) || base);
    return Math.max(0, base + Math.floor((now - started) / 1000));
  }
  const computeClockSeconds = (now = Date.now()) => getLiveClockSec(now);

  function syncClockDom() {
    const sec = getLiveClockSec();
    const text = fmtClock(sec);
    const obs = $('#obs-clock-text');
    if (obs && obs.textContent !== text) obs.textContent = text;
    const stop = $('#obs-stop-text');
    const at = Number(state.addedTime || 0);
    const st = Number(state.stoppageTime || 0);
    const show = at > 0 || st > 0;
    if (stop) {
      stop.style.display = show ? '' : 'none';
      const stText = at > 0 ? `+${at}'` : (st > 0 ? `+${st}'` : '');
      if (stop.textContent !== stText) stop.textContent = stText;
    }
    state.clockSec = sec;
    state.clockSeconds = sec;
    const phone = $('#phone-clock');
    if (phone) {
      const next = `${text} · ${state.period || '1ST'}${at > 0 ? ` +${at}'` : (st > 0 ? ` +${st}'` : '')}`;
      if (phone.textContent !== next) phone.textContent = next;
    }
    if (pageClockHook) {
      try { pageClockHook(sec, text); } catch (err) { console.warn('[pitchcast] clock hook', err); }
    }
  }
  let pageClockHook = null;
  let clockLoopStarted = false;
  function setClockHook(fn) { pageClockHook = typeof fn === 'function' ? fn : null; }
  function startClockLoop() {
    if (clockLoopStarted) return;
    clockLoopStarted = true;
    setInterval(() => {
      const next = getLiveClockSec();
      if (next !== Number(state.clockSeconds || 0)) {
        state.clockSeconds = next;
        state.clockSec = next;
      }
      syncClockDom();
      if (!state.clockRunning) return;
      if (connection.status === 'live') return; // Server is authoritative; no local increment.
      // Offline / file:// fallback so the clock keeps ticking with BroadcastChannel peers.
      const base = Number(state.clockBaseSec ?? state.clockBaseSeconds ?? 0) || 0;
      const started = Number(state.clockStartedAt);
      if (Number.isFinite(started) && started > 0) {
        const elapsed = Math.max(0, base + Math.floor((Date.now() - started) / 1000));
        if (elapsed !== next) {
          state.clockStartedAt = Date.now() - (elapsed - base) * 1000;
          try { sync.bc?.postMessage({ type: 'UPDATE_STATE', senderId: DEVICE_ID, payload: { clockStartedAt: state.clockStartedAt } }); } catch {}
        }
      }
    }, 250);
  }

  function setRender(fn) { pageRender = typeof fn === 'function' ? fn : null; }
  function render() {
    renderBadge();
    applySkin();
    if (pageRender) {
      try { pageRender(); } catch (err) { console.error('[pitchcast] render', err); }
    }
    syncClockDom();
  }
  function hydrateForPage() {
    if (!IS_OBS && !IS_PHONE && !remoteInitLoaded) hydrateFromLocalStorage();
    render();
    startClockLoop();
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
    }
  }

  const PC = {
    SEARCH, IS_OBS, IS_PHONE, IS_FILE, MODE, DEVICE_ID, DEVICE_LABEL, STORAGE_KEY,
    THEME_SKINS, SC_TYPES, SC_ANIMS, SC_ANCHORS, SLOT_OVERRIDE_KEYS, PERSISTENT_KEYS,
    EVENT_LABEL_VAR_PREFIX, EVENT_LABEL_KEYS, EVENT_LABEL_PRESETS,
    eventLabelPresetKey, eventLabelsFromState, eventLabelVarsPatch,
    isObj, hasOwn, clamp, scNum, deepMerge, $, $$, esc, fmtClock, makeSceneId, toast,
    PLAYER_STAT_KEYS, defaultPlayerStats, normalizePlayerStats, playerPassPct,
    validPlayerList, normalizeRosterList,
    defaultMomentumBuckets, normalizeMomentumBuckets, defaultAnalytics, normalizeAnalytics, rankTopPerformers,
    defaultState,
    get state() { return state; },
    set state(v) { state = v; },
    get presence() { return presence; },
    get connection() { return connection; },
    get remoteInitLoaded() { return remoteInitLoaded; },
    persistentStateSlice, scheduleLocalSave, hydrateFromLocalStorage, exportMatchJson, importMatchJson,
    getTeam, abbrev, kit, teamColor, badge, channelLogoUrl, applySkin, onSkinChange,
    computePenaltyStatus, normalizePenalties, normalizeKickValue, normalizeCustomVars, normalizeCustomLabels,
    normalizeSlotOverrides, normalizeSceneElement, normalizeStudioScene, normalizeRemoteState,
    applyRemote, SyncEngine, sync, renderBadge, setRender, render, hydrateForPage,
    getLiveClockSec, computeClockSeconds, syncClockDom, setClockHook, startClockLoop,
    registerServiceWorker,
  };

  global.PitchCast = PC;
})(window);
