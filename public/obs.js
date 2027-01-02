/* PitchCast Pro — OBS overlay page script (extracted from index.html, uses public/shared.js). */
(function () {
  'use strict';
  const PC = window.PitchCast;
  const { $, $$, esc, isObj, hasOwn, clamp, fmtClock, abbrev, kit, badge: pcBadge, teamColor,
    applySkin, onSkinChange, normalizeStudioScene, normalizePenalties,
    getLiveClockSec, SC_ANCHORS, sync, IS_OBS, toast, makeSceneId } = PC;
  // Every team badge <img> gets no-referrer + a hidden-on-error fallback so a
  // broken or hotlink-blocked internet logo never shows a broken icon or shifts layout.
  const badge = (side, cls = '') => pcBadge(side, cls).replace(/<img\b([^>]*)>/g,
    (full, attrs) => `<img${attrs}${attrs.includes('referrerpolicy=') ? '' : ' referrerpolicy="no-referrer"'}${attrs.includes('onerror=') ? '' : ` onerror="this.style.display='none'"`}>`);
  Object.defineProperty(globalThis, 'state', { configurable: true, get: () => PC.state, set: (v) => { PC.state = v; } });

// Canonical modern football coordinates (Attacking UP: GK bottom, ST top, LEFT = x < 50, RIGHT = x > 50)
const ROLE_COORDS = {
  // Goalkeeper
  GK:  [50, 89],

  // Defense
  LB:  [15, 72],
  LWB: [13, 62],
  LCB: [37, 76],
  CB:  [50, 76],
  RCB: [63, 76],
  RB:  [85, 72],
  RWB: [87, 62],

  // Defensive & Central Midfield
  LDM: [36, 58],
  DM:  [50, 58],
  CDM: [50, 58],
  RDM: [64, 58],
  LCM: [32, 46],
  CM:  [50, 46],
  RCM: [68, 46],

  // Wide & Attacking Midfield
  LM:  [15, 44],
  RM:  [85, 44],
  LAM: [32, 33],
  AM:  [50, 33],
  CAM: [50, 33],
  RAM: [68, 33],

  // Forwards & Wingers
  LW:  [17, 22],
  LF:  [34, 20],
  CF:  [50, 21],
  ST:  [50, 15],
  RF:  [66, 20],
  RW:  [83, 22],
};

// Spread duplicate generic roles horizontally (e.g., 2 CBs, 3 CBs, 2 CMs, 2 STs)
const MULTI_X = {
  2: [37, 63],
  3: [26, 50, 74],
  4: [16, 39, 61, 84],
  5: [12, 31, 50, 69, 88],
};

function normalizePos(pos) {
  const p = String(pos || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (p === 'DF' || p === 'DEF') return 'CB';
  if (p === 'MF' || p === 'MID') return 'CM';
  if (p === 'FW' || p === 'FWD' || p === 'ATT') return 'ST';
  if (p === 'SS') return 'CF';
  return ROLE_COORDS[p] ? p : 'CM';
}

const CENTRAL_MID_ROLES = new Set(['DM', 'CDM', 'CM', 'AM', 'CAM']);
const CENTRAL_MID_LANES = {
  '4-2-3-1': [[36, 58], [64, 58], [50, 33], [50, 33]],
  '4-3-3':   [[50, 56], [32, 46], [68, 46], [50, 33]],
  '4-4-2':   [[37, 46], [63, 46], [36, 18], [64, 18]],
  '3-5-2':   [[36, 52], [64, 52], [50, 41], [50, 33]],
  '3-4-2-1': [[37, 52], [63, 52], [36, 31], [64, 31]],
  '4-1-4-1': [[50, 58], [36, 44], [64, 44], [50, 33]],
  '5-3-2':   [[32, 46], [50, 43], [68, 46], [50, 33]],
};
function resolveCardOverlaps(players, locked = new Set()) {
  const MIN_DX = 10, MIN_DY = 18;
  const clash = (a, b) => Math.abs(a.x - b.x) < MIN_DX && Math.abs(a.y - b.y) < MIN_DY;
  const placed = [];
  return players.map((p, i) => {
    if (locked.has(i)) { placed.push(p); return p; }
    let best = p;
    if (placed.some((q) => clash(best, q))) {
      const candidates = [
        [64, p.y], [36, p.y], [p.x - 26, p.y], [p.x + 26, p.y],
        [100 - p.x, p.y], [26, p.y], [74, p.y],
        [p.x, p.y - 25], [p.x, p.y + 25],
      ];
      for (const [cx, cy] of candidates) {
        const trial = { ...p, x: clamp(cx, 8, 92), y: clamp(cy, 10, 92) };
        if (!placed.some((q) => clash(trial, q))) { best = trial; break; }
      }
    }
    placed.push(best);
    return best;
  });
}

function resolveLineupPositions(players, formation = '') {
  const list = Array.isArray(players) ? players : [];
  const counts = {};
  const seen = {};
  list.forEach((p) => {
    const r = normalizePos(p.pos);
    counts[r] = (counts[r] || 0) + 1;
  });
  const lanes = CENTRAL_MID_LANES[formation] || CENTRAL_MID_LANES['4-2-3-1'];
  const locked = new Set();
  let centralSeen = 0;

  const resolved = list.map((p, i) => {
    if (typeof p.customX === 'number' && typeof p.customY === 'number') {
      locked.add(i);
      return { ...p, x: Math.max(8, Math.min(92, p.customX)), y: Math.max(10, Math.min(92, p.customY)) };
    }
    const r = normalizePos(p.pos);
    const base = ROLE_COORDS[r] || [50, 46];
    let x = base[0];
    let y = base[1];

    const total = counts[r] || 1;
    const idx = seen[r] || 0;
    seen[r] = idx + 1;

    if (CENTRAL_MID_ROLES.has(r)) {
      const lane = lanes[centralSeen++];
      if (lane) { x = lane[0]; y = lane[1]; }
    } else if (total > 1 && ['CB', 'CF', 'ST'].includes(r)) {
      const spread = MULTI_X[Math.min(5, total)];
      if (spread && spread[idx] !== undefined) x = spread[idx];
    }

    if (r === 'CB' && total === 3 && idx === 1) y = 79;

    return { ...p, x, y, pos: r };
  });

  return resolveCardOverlaps(resolved, locked);
}

const FORMATIONS = {
  '4-3-3':   [[50,89],[15,72],[37,76],[63,76],[85,72],[32,46],[50,46],[68,46],[17,22],[50,15],[83,22]],
  '4-2-3-1': [[50,89],[15,72],[37,76],[63,76],[85,72],[36,58],[64,58],[17,33],[50,33],[83,33],[50,15]],
  '4-4-2':   [[50,89],[15,72],[37,76],[63,76],[85,72],[15,44],[37,46],[63,46],[85,44],[37,18],[63,18]],
  '3-5-2':   [[50,89],[26,76],[50,79],[74,76],[13,46],[36,52],[50,41],[64,52],[87,46],[37,18],[63,18]],
  '3-4-2-1': [[50,89],[26,76],[50,79],[74,76],[15,46],[37,52],[63,52],[85,46],[36,31],[64,31],[50,15]],
  '4-1-4-1': [[50,89],[15,72],[37,76],[63,76],[85,72],[50,58],[15,42],[37,44],[63,44],[85,42],[50,15]],
  '5-3-2':   [[50,89],[13,62],[26,76],[50,79],[74,76],[87,62],[32,46],[50,43],[68,46],[37,18],[63,18]]
};

/* ---------------- Roster + graphics helpers ---------------- */
const KIT_PATTERNS = new Set(['solid','stripes','hoops','halves']);
let jerseySeq = 0;
const layerHtml = {};
const minuteNow = ()=>`${Math.floor((Number(state.clockSeconds)||0)/60)+1}'`;

const SKIN_META = {
  pl:     { label: 'Premier League',   goalWord: 'GOAL!',  leagueTag: 'PREMIER LEAGUE',   subLabel: 'SUBSTITUTION' },
  laliga: { label: 'LaLiga',           goalWord: '¡GOL!',  leagueTag: 'LALIGA EA SPORTS', subLabel: 'CAMBIO' },
  ucl:    { label: 'Champions League', goalWord: 'GOAL!',  leagueTag: 'CHAMPIONS LEAGUE', subLabel: 'SUBSTITUTION' },
  custom: { label: 'Custom League',    goalWord: 'GOAL!',  leagueTag: 'LIVE BROADCAST',   subLabel: 'SUBSTITUTION' },
};

function skinMeta(){ return SKIN_META[state.activeTheme || 'pl'] || SKIN_META.pl; }

function getTeam(side){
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
    const derived = name.replace(/[^A-Za-z0-9]/g,'').slice(0,3).toUpperCase();
    if (derived) code = derived;
  }
  code = String(code).slice(0,3).toUpperCase();
  const primary = String(team.primaryColor || state.kitColors?.[s]?.primary || (s==='home' ? '#0b1f3a' : '#c8102e'));
  const secondary = String(team.secondaryColor || state.kitColors?.[s]?.secondary || '#ffffff');
  const logoUrl = String(team.logoUrl || state.logos?.[s] || '');
  return { side:s, name, code, primary, secondary, logoUrl, kit:{ primary, secondary } };
}

function formationFor(side){
  return String(state[side]?.formation || state.lineupFormation?.[side] || '4-3-3');
}
function patternFor(side){
  const p=state[side]?.kitPattern || state.kitPattern?.[side] || 'solid';
  return KIT_PATTERNS.has(p)?p:'solid';
}
function managerName(side){
  return String(state[side]?.manager || state.manager?.[side] || '');
}
function jerseyNum(p,fallback=''){
  const raw=p?.num ?? p?.number;
  if(raw===''||raw==null) return String(fallback);
  const s=String(raw).trim();
  return s===''?String(fallback):s;
}
function normPlayer(p={},i=0,side='home'){
  const num=p.num ?? p.number ?? '';
  const customX = Number(p.customX);
  const customY = Number(p.customY);
  return {
    id:p.id,
    num:num===''||num==null?'':String(num).trim(),
    name:String(p.name??''),
    pos:normalizePos(p.pos??p.position??''),
    photo:String(p.photo || p.img || p.image || ''),
    x:clamp(Number(p.x) || 50, 8, 92),
    y:clamp(Number(p.y) || 50, 10, 92),
    ...(Number.isFinite(customX) ? {customX:clamp(customX,8,92)} : {}),
    ...(Number.isFinite(customY) ? {customY:clamp(customY,10,92)} : {}),
    captain:!!p.captain,
    yellow:Math.max(0,Number(p.yellow)||0),
    red:Math.max(0,Number(p.red)||0),
  };
}
function roster(side){
  const raw=(state[side]?.xi?.length?state[side].xi:(state.lineups?.[side]||[]));
  const base=raw.slice(0,11).map((p,i)=>normPlayer(p,i,side));
  return resolveLineupPositions(base, formationFor(side));
}
function benchRoster(side){
  const raw=(state[side]?.bench?.length?state[side].bench:(state.bench?.[side]||[]));
  return raw.map((p,i)=>normPlayer(p,i,side));
}
function legacyPlayer(p){ return {number:p.num,name:p.name,position:p.pos}; }
function rosterPatch(side,xi,bench){
  const cleanXi=xi.slice(0,11).map(p=>({...p}));
  const cleanBench=bench.map(p=>({...p}));
  return {
    [side]:{xi:cleanXi,bench:cleanBench,formation:formationFor(side),kitPattern:patternFor(side)},
    lineups:{[side]:cleanXi.map(legacyPlayer)},
    bench:{[side]:cleanBench.map(legacyPlayer)},
  };
}
function commitRoster(side,xi,bench){
  sync.update(rosterPatch(side,xi,bench));
}
function findRosterIndex(list,ref={}){
  const num=String(ref?.num ?? ref?.number ?? '').trim();
  const name=String(ref?.name ?? ref ?? '').trim().toLowerCase();
  return list.findIndex(p=>(num&&String(p.num).trim()===num)||(name&&String(p.name).trim().toLowerCase()===name));
}
function substitutionPatch(side,changes){
  const xi=roster(side).map(p=>({...p}));
  const bench=benchRoster(side).map(p=>({...p}));
  let touched=false;
  for(const change of (changes||[]).slice(0,3)){
    const outIndex=findRosterIndex(xi,change.out);
    const inIndex=findRosterIndex(bench,change.in);
    if(outIndex<0||inIndex<0) continue;
    const outgoing=xi[outIndex], incoming=bench[inIndex];
    xi[outIndex]={
      ...outgoing,
      id: outgoing.id,
      num:jerseyNum(incoming, jerseyNum(outgoing)),
      name:incoming.name||outgoing.name,
      pos:incoming.pos||outgoing.pos,
      photo:incoming.photo||outgoing.photo||'',
      captain:!!incoming.captain,
      yellow:Number(incoming.yellow)||0,
      red:Number(incoming.red)||0,
    };
    bench[inIndex]={...outgoing, id: incoming.id || outgoing.id, captain:false};
    touched=true;
  }
  return touched?rosterPatch(side,xi,bench):{};
}
function applySubstitution(side,changes){
  const patch=substitutionPatch(side,changes);
  if(Object.keys(patch).length) sync.update(patch);
  return patch;
}
function isLightColor(hex){
  let value=String(hex||'').replace('#','');
  if(value.length===3) value=value.split('').map(c=>c+c).join('');
  if(!/^[0-9a-f]{6}$/i.test(value)) return false;
  const r=parseInt(value.slice(0,2),16),g=parseInt(value.slice(2,4),16),b=parseInt(value.slice(4,6),16);
  return (r*299+g*587+b*114)/1000>150;
}
function jerseySvg(side,num,pattern,i){
  const c=kit(side), primary=c.primary||'#123456', secondary=c.secondary||'#ffffff';
  const body='M27 13 L37 7 Q45 15 53 7 L63 13 L82 27 L70 41 L63 35 L63 79 Q45 85 27 79 L27 35 L20 41 L8 27 Z';
  const id=`jersey-${side}-${i}`.replace(/[^a-z0-9_-]/gi,'');
  let motif='';
  if(pattern==='stripes'){
    motif=[18,30,42,54,66].map(x=>`<rect x="${x}" y="0" width="7" height="90" fill="${esc(secondary)}" opacity=".85"/>`).join('');
  }else if(pattern==='hoops'){
    motif=[20,38,56,74].map(y=>`<rect x="0" y="${y}" width="90" height="7" fill="${esc(secondary)}" opacity=".85"/>`).join('');
  }else if(pattern==='halves'){
    motif=`<rect x="0" y="0" width="45" height="90" fill="${esc(secondary)}" opacity=".9"/>`;
  }else if(pattern==='sash'){
    motif=`<path d="M0 64 L74 0 L90 10 L16 74 Z" fill="${esc(secondary)}" opacity=".55"/>`;
  }
  const ink=isLightColor(primary)?'#08101e':'#ffffff';
  return `<svg class="jersey-svg" viewBox="0 0 90 90" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="rgba(255,255,255,.28)"/>
        <stop offset="20%" stop-color="${esc(primary)}"/>
        <stop offset="100%" stop-color="${esc(primary)}" stop-opacity=".72"/>
      </linearGradient>
      <clipPath id="${id}"><path d="${body}"/></clipPath>
      <filter id="${id}-sh" x="-10%" y="-5%" width="130%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.2" flood-color="#000" flood-opacity=".42"/>
      </filter>
    </defs>
    <g filter="url(#${id}-sh)">
      <path d="${body}" fill="url(#${id}-g)" stroke="rgba(255,255,255,.58)" stroke-width="1.6"/>
      <g clip-path="url(#${id})">${motif}</g>
      <path d="M37 7 Q45 15 53 7" fill="none" stroke="${esc(secondary)}" stroke-width="5" stroke-linecap="round"/>
      <path d="M28 18 L37 13 Q45 20 53 13 L62 18" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1.4"/>
      <text x="45" y="66" text-anchor="middle" font-family="system-ui,sans-serif" font-size="30" font-weight="1000" fill="${ink}">${esc(num||'')}</text>
    </g>
  </svg>`;
}

/* ============================================================
   OBS GRAPHICS
   ============================================================ */
function scaleObs(){
  const root=$('#obs-root'); if(!root) return;
  const s=Math.min(innerWidth/1920,innerHeight/1080);
  root.style.transform=`translate3d(0,0,0) scale(${s})`;
}
// Previous score snapshot so only the digit that actually incremented bumps.
const lastScores = { home: null, away: null };
function gfxScorebug() {
  const sc = state.scores || {};
  const scores = {
    home: Math.max(0, Math.floor(Number(sc.home) || 0)),
    away: Math.max(0, Math.floor(Number(sc.away) || 0)),
  };
  const bumpHome = lastScores.home !== null && scores.home > lastScores.home;
  const bumpAway = lastScores.away !== null && scores.away > lastScores.away;
  lastScores.home = scores.home;
  lastScores.away = scores.away;
  const goalTrig = state.activeOverlayTriggers?.goal;
  const cardTrig = state.activeOverlayTriggers?.card;
  const goalFlash = !!goalTrig && !goalTrig.exiting && !overlayExiting('goal');
  const cardFlash = !!cardTrig && !cardTrig.exiting && !overlayExiting('card');
  const flashSide = goalFlash ? (goalTrig.side === 'away' ? 'away' : 'home')
    : cardFlash ? (cardTrig.side === 'away' ? 'away' : 'home') : '';
  const stop = Number(state.stoppageTime) || 0;
  const added = Math.max(0, Math.min(15, Math.floor(Number(state.addedTime) || 0)));
  const addedBoardVisible = !!state.activeOverlayTriggers?.addedTimeBoard && added > 0;
  const agg = state.aggregate || { enabled: false, home: 0, away: 0 };
  const aggH = (Number(state.scores?.home) || 0) + (Number(agg.home) || 0);
  const aggA = (Number(state.scores?.away) || 0) + (Number(agg.away) || 0);
  const isPre = String(state.period || '').toUpperCase() === 'PRE';
  const redH = isPre ? 0 : Math.max(Number(state.stats?.redCards?.home || 0), Number(state.redCards?.home || 0));
  const redA = isPre ? 0 : Math.max(Number(state.stats?.redCards?.away || 0), Number(state.redCards?.away || 0));
  const home = getTeam('home');
  const away = getTeam('away');
  const homeRed = Array.from({ length: Math.min(redH, 5) }, () => '<i class="sb-red-dot"></i>').join('');
  const awayRed = Array.from({ length: Math.min(redA, 5) }, () => '<i class="sb-red-dot"></i>').join('');
  const clockSec = getLiveClockSec();
  const period = String(state.period || '').toUpperCase();
  const periodLabel = ({ PRE:'PRE','1ST':'1H','2ND':'2H',HT:'HT',FT:'FT',ET:'ET',ET1:'ET1',ET2:'ET2',PEN:'PENS',PENS:'PENS' })[period] || period || '1H';
  const aggPhase = (period === 'ET' || period === 'ET1' || period === 'ET2')
    ? '<span class="sb-agg-phase">ET</span>'
    : (period === 'PEN' || period === 'PENS')
      ? '<span class="sb-agg-phase">PEN</span>'
      : '';
  const aggBar = agg.enabled
    ? `<div class="sb-agg-bar"><span class="sb-agg-label">AGG</span> <span class="sb-agg-score">${aggH} - ${aggA}</span>${aggPhase}</div>`
    : '';
  const inAddedPhase = !!state.clockRunning && ((period === '1ST' && clockSec >= 45 * 60) || (period === '2ND' && clockSec >= 90 * 60));
  const isPenPhase = period === 'PEN' || period === 'PENS' || !!(state.penalties?.visible || state.activeOverlayTriggers?.penalties);
  if (state.activeOverlayTriggers?.scoreboard === false) return '';
  const showMode = isObj(state.showMode) ? state.showMode : {};
  const showActive = showMode.active === 'pre' || showMode.active === 'post' ? showMode.active : 'off';
  if (showActive !== 'off') return gfxShowBug(showActive, showMode);
  return `<div class="gfx scorebug${isPenPhase ? ' is-pens-phase' : ''}${goalFlash ? ' is-goal-flash' : ''}${cardFlash ? ' is-card-flash' : ''}" data-scorebug="main"${flashSide ? ` data-flash-side="${flashSide}"` : ''}${cardFlash ? ` data-card-tone="${cardTrig.type === 'red' ? 'red' : 'yellow'}"` : ''}>
    <div class="sb-team home" style="--team:${esc(home.primary)}">
      ${redH > 0 ? `<div class="sb-red-dots" aria-label="Home red cards">${homeRed}</div>` : ''}
      ${badge('home', 'sb-badge')}
      <div class="sb-info">
        <div class="sb-code">${esc(home.code)}</div>
      </div>
      <div class="sb-kit"><i style="background:${esc(home.primary)}"></i><i style="background:${esc(home.secondary)}"></i></div>
    </div>
    <div class="sb-score"><span class="${bumpHome ? 'digit-bump' : ''}">${esc(sc.home ?? 0)}</span><span class="dash">-</span><span class="${bumpAway ? 'digit-bump' : ''}">${esc(sc.away ?? 0)}</span></div>
    <div class="sb-team away" style="--team:${esc(away.primary)}">
      ${redA > 0 ? `<div class="sb-red-dots" aria-label="Away red cards">${awayRed}</div>` : ''}
      ${badge('away', 'sb-badge')}
      <div class="sb-info">
        <div class="sb-code">${esc(away.code)}</div>
      </div>
      <div class="sb-kit"><i style="background:${esc(away.primary)}"></i><i style="background:${esc(away.secondary)}"></i></div>
    </div>
    <div class="sb-meta${inAddedPhase ? ' added-phase' : ''}">
      <div class="sb-period" id="obs-period-text">${esc(periodLabel)}</div>
      <div class="sb-clock"><span id="obs-clock-text">00:00</span><span class="sb-stop" id="obs-stop-text"${stop > 0 ? '' : ' style="display:none"'}>${stop > 0 ? `+${esc(stop)}'` : ''}</span></div>
    </div>
    <div class="sb-added-board${addedBoardVisible ? ' show' : ''}" aria-hidden="${addedBoardVisible ? 'false' : 'true'}">
      <span class="sb-added-board-label">ADDED TIME</span>
      <span class="sb-added-board-value">+${esc(added || 0)}'</span>
    </div>
    ${aggBar}
  </div>`;
}
function gfxShowBug(mode, showMode = {}) {
  const home = getTeam('home');
  const away = getTeam('away');
  const subtitle = String(showMode.subtitle || '').trim();
  if (mode === 'pre') {
    const ko = String(showMode.kickoff || state.meta?.kickoff || state.activeOverlayTriggers?.matchInfo?.kickoff || '').trim();
    return `<div class="gfx show-bug is-pre">
      <div class="show-bug-tag"><span class="show-bug-dot"></span>PRE-MATCH SHOW</div>
      <div class="show-bug-main">
        <span class="show-bug-team">${esc(home.name || home.code)}</span>
        <span class="show-bug-vs">vs</span>
        <span class="show-bug-team">${esc(away.name || away.code)}</span>
      </div>
      ${(ko || subtitle) ? `<div class="show-bug-sub">${ko ? `<span class="show-bug-ko">${esc(ko)}</span>` : ''}${subtitle ? `<span>${esc(subtitle)}</span>` : ''}</div>` : ''}
    </div>`;
  }
  const hs = Math.max(0, Math.floor(Number(state.scores?.home) || 0));
  const as = Math.max(0, Math.floor(Number(state.scores?.away) || 0));
  return `<div class="gfx show-bug is-post">
    <div class="show-bug-tag"><span class="show-bug-dot"></span>POST-MATCH ANALYSIS</div>
    <div class="show-bug-main">
      <span class="show-bug-ft">FT</span>
      <span class="show-bug-score">${hs} - ${as}</span>
    </div>
    ${subtitle ? `<div class="show-bug-sub"><span>${esc(subtitle)}</span></div>` : ''}
  </div>`;
}
function gfxShowPoints(sp = {}) {
  const lines = (Array.isArray(sp.lines) ? sp.lines : String(sp.text || '').split(/\r?\n/))
    .map(s => String(s || '').trim()).filter(Boolean).slice(0, 3);
  if (!lines.length) return '';
  return `<div class="gfx show-points-strip${overlayExitClass('showPoints')}">
    <div class="sp-head">${esc(sp.title || 'TALKING POINTS')}</div>
    <div class="sp-list">${lines.map((line, i) => `<div class="sp-line"><span class="sp-num">${i + 1}</span><span class="sp-text">${esc(line)}</span></div>`).join('')}</div>
  </div>`;
}
function gfxUpNext(un = {}) {
  const home = String(un.home || '').trim();
  const away = String(un.away || '').trim();
  const kickoff = String(un.kickoff || '').trim();
  if (!home && !away) return '';
  return `<div class="gfx up-next-card${overlayExitClass('upNext')}">
    <div class="un-head">UP NEXT${kickoff ? ` · ${esc(kickoff)}` : ''}</div>
    <div class="un-match">${esc(home || 'Home')} <span>vs</span> ${esc(away || 'Away')}</div>
  </div>`;
}
function overlayExiting(key){
  const t=state.activeOverlayTriggers||{};
  return !!((state.activeOverlay?.key===key && state.activeOverlay?.exiting) || t[key]?.exiting);
}
function overlayExitClass(key){ return overlayExiting(key)?' exiting':''; }
function displayPlayer(ref,fallback='Player'){
  if(isObj(ref)){
    return {num:jerseyNum(ref),name:String(ref.name||fallback)};
  }
  const text=String(ref??'').trim();
  const match=text.match(/^#?(\d+)\s+(.+)$/);
  return match?{num:match[1],name:match[2]}:{num:'',name:text||fallback};
}
function mediaLayer(url,cls){
  if(!url) return '';
  if(/\.(webm|mp4)(?:\?|$)/i.test(url)){
    return `<video class="${esc(cls)}" src="${esc(url)}" autoplay muted loop playsinline preload="auto"></video>`;
  }
  return `<img class="${esc(cls)}" src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">`;
}
function stingerLayer(url){ return mediaLayer(url,'goal-stinger'); }
const SPONSOR_POSITIONS=['top-right','bottom-left','bottom-right'];
function sponsorBugConfig(){
  const sb=isObj(state.eventAssets?.sponsorBug)?state.eventAssets.sponsorBug:{};
  const scale=Number(sb.scale);
  return {
    url:String(sb.url||''),
    position:SPONSOR_POSITIONS.includes(sb.position)?sb.position:'top-right',
    scale:Number.isFinite(scale)?Math.max(40,Math.min(200,scale)):100,
    visible:!!sb.visible,
  };
}
function gfxSponsorBug(){
  const sb=sponsorBugConfig();
  if(!sb.visible||!sb.url) return '';
  const width=Math.round(220*sb.scale/100);
  return `<div class="gfx sponsor-bug pos-${sb.position}" style="width:${width}px">${mediaLayer(sb.url,'sponsor-bug-media')}</div>`;
}

function sponsorRotationConfig(){
  const s=isObj(state.sponsors)?state.sponsors:{};
  const items=Array.isArray(s.items)?s.items.map((it,i)=>{
    const o=isObj(it)?it:{};
    const src=String(o.src||o.url||'').trim();
    if(!src) return null;
    return {id:String(o.id||`sp_${i+1}`), name:String(o.name||'').trim().slice(0,40), src};
  }).filter(Boolean):[];
  const pos=s.position==='ticker'?'ticker':'scorebug';
  const intervalSec=Math.max(10,Math.min(120,Math.round(Number(s.intervalSec)||30)));
  return {enabled:!!s.enabled, position:pos, intervalSec, items};
}
const sponsorRot={idx:0,timer:null,sig:'',slot:'',currentId:'',prevId:'',prevUntil:0};
function sponsorRotSig(cfg){
  return `${cfg.enabled?'1':'0'}|${cfg.position}|${cfg.intervalSec}|${cfg.items.map(i=>`${i.id}:${i.src}`).join(',')}`;
}
function stopSponsorRotTimer(){
  if(sponsorRot.timer){ clearInterval(sponsorRot.timer); sponsorRot.timer=null; }
}
function syncSponsorRotation(cfg){
  const sig=sponsorRotSig(cfg);
  if(sig===sponsorRot.sig) return;
  const prev=sponsorRot.sig;
  sponsorRot.sig=sig;
  sponsorRot.slot=cfg.position;
  if(!cfg.enabled || cfg.items.length===0){
    stopSponsorRotTimer();
    sponsorRot.idx=0; sponsorRot.currentId=''; sponsorRot.prevId=''; sponsorRot.prevUntil=0;
    return;
  }
  const prevIds = prev ? prev.split('|').slice(3).join('|') : '';
  const nextIds = cfg.items.map(i=>`${i.id}:${i.src}`).join(',');
  const itemsChanged = prevIds !== nextIds;
  if(itemsChanged || sponsorRot.idx>=cfg.items.length) sponsorRot.idx=0;
  const next=sponsorRot.idx % cfg.items.length;
  const nextId=cfg.items[next]?.id||'';
  if(sponsorRot.currentId && sponsorRot.currentId!==nextId && prev){
    sponsorRot.prevId=sponsorRot.currentId;
    sponsorRot.prevUntil=Date.now()+550;
  }
  sponsorRot.currentId=nextId;
  stopSponsorRotTimer();
  if(cfg.items.length>1){
    sponsorRot.timer=setInterval(()=>{
      const live=sponsorRotationConfig();
      if(!live.enabled || live.items.length<2 || sponsorRotSig(live)!==sponsorRot.sig){ stopSponsorRotTimer(); return; }
      const cur=sponsorRot.idx % live.items.length;
      const nextIdx=(cur+1)%live.items.length;
      sponsorRot.prevId=live.items[cur]?.id||'';
      sponsorRot.prevUntil=Date.now()+550;
      sponsorRot.idx=nextIdx;
      sponsorRot.currentId=live.items[nextIdx]?.id||'';
      paintSponsorBadges();
      setTimeout(paintSponsorBadges, 560);
    }, cfg.intervalSec*1000);
  }
}
function sponsorBadgeInnerHtml(slot){
  const cfg=sponsorRotationConfig();
  syncSponsorRotation(cfg);
  if(!cfg.enabled || !cfg.items.length || cfg.position!==slot) return '';
  const items=cfg.items;
  const cur=items[sponsorRot.idx % items.length];
  if(!cur) return '';
  const now=Date.now();
  const prev = (sponsorRot.prevId && now < sponsorRot.prevUntil) ? items.find(i=>i.id===sponsorRot.prevId) : null;
  const imgAttrs=(it,cls)=>`<span class="sponsor-badge-logo ${cls}" data-sponsor-id="${esc(it.id)}"><img src="${esc(it.src)}" alt="${esc(it.name||'Sponsor')}" referrerpolicy="no-referrer" onerror="this.style.display='none'"></span>`;
  return `<div class="sponsor-badge sponsor-badge-${slot}" aria-label="Sponsor">
    ${prev && prev.id!==cur.id ? imgAttrs(prev,'is-out') : ''}
    ${imgAttrs(cur,'is-in')}
  </div>`;
}
function gfxSponsorBadgeLayer(){
  const cfg=sponsorRotationConfig();
  if(!cfg.enabled || !cfg.items.length || cfg.position!=='scorebug') return '';
  if(state.activeOverlayTriggers?.scoreboard === false) return '';
  // stable shell; content painted by paintSponsorBadges() to avoid flicker/restart on unrelated renders
  return `<div class="gfx sponsor-badge-float pos-scorebug"><div class="sponsor-badge-slot" data-slot="scorebug"></div></div>`;
}
function paintSponsorBadges(){
  const cfg=sponsorRotationConfig();
  syncSponsorRotation(cfg);
  ['scorebug','ticker'].forEach(slot=>{
    const host = slot==='scorebug'
      ? (document.querySelector('#layer-sponsorbug .sponsor-badge-slot[data-slot="scorebug"]') || document.querySelector('#layer-scorebug .sponsor-badge-slot[data-slot="scorebug"]'))
      : document.querySelector('#layer-ticker .sponsor-badge-slot[data-slot="ticker"]');
    if(!host) return;
    const activePrev = (sponsorRot.prevId && Date.now() < sponsorRot.prevUntil) ? sponsorRot.prevId : '';
    const html = sponsorBadgeInnerHtml(slot);
    const sig = sponsorRot.sig + ':' + (html?'1':'0') + ':' + sponsorRot.currentId + ':' + activePrev;
    if(host.dataset.sig === sig) return;
    // Avoid unnecessary DOM replacement when nothing visible changed (prevents flicker).
    if(!html){ if(host.innerHTML !== '') { host.innerHTML=''; host.dataset.sig=sig; } else { host.dataset.sig=sig; } return; }
    host.innerHTML = html;
    host.dataset.sig = sig;
  });
}
function fcCardHtml(player, side, roleClass, tagText) {
  const p = displayPlayer(player, 'PLAYER');
  const photo = player?.photo || player?.img || player?.image || '';
  const pos = player?.pos || player?.position || '';
  return `
    <div class="fc-card ${roleClass}">
      <div class="fc-top">
        <div>
          <div class="fc-num">${esc(p.num || '—')}</div>
          <div class="fc-pos">${esc(pos || tagText)}</div>
        </div>
        ${badge(side, 'fc-crest')}
      </div>
      <div class="fc-photo-wrap">
        ${photo
          ? `<img class="fc-photo" src="${esc(photo)}" alt="" loading="eager" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
          : `<div class="fc-silhouette">${esc(p.num || '')}</div>`}
      </div>
      <div class="fc-plate">
        <div class="fc-name">${esc(p.name)}</div>
        <div class="fc-sub">${esc(tagText)}</div>
      </div>
    </div>`;
}

function gfxGoal(g) {
  const side = g.side === 'away' ? 'away' : 'home';
  const t = getTeam(side);
  const meta = skinMeta();
  const sc = state.scores || {};
  const p = displayPlayer(g.player, 'SCORER');
  const min = g.minute || minuteNow();
  return `
    <div class="gfx fc-dock fc-goal-dock${overlayExitClass('goal')}"
         style="--team:${esc(t.primary)};--team2:${esc(t.secondary)}">
      <div style="position:relative">
        ${fcCardHtml(g.player, side, 'is-goal', 'GOAL SCORER')}
        <div class="fc-min-pill">${esc(min)}</div>
      </div>
      <div class="fc-goal-strip">
        <div>
          <div class="fc-goal-word">${esc(meta.goalWord)}</div>
          <div class="fc-event-detail">${esc(t.name || t.code)} · #${esc(p.num || '—')} ${esc(p.name)}${g.assist ? ` · ASSIST: ${esc(g.assist)}` : ''}</div>
        </div>
        <div class="fc-goal-score">
          <span>${esc(sc.home ?? 0)}</span>
          <b style="opacity:.5;font-size:28px">-</b>
          <span>${esc(sc.away ?? 0)}</span>
        </div>
      </div>
    </div>`;
}

function gfxCard(c) {
  const side = c.side === 'away' ? 'away' : 'home';
  const isRed = String(c.type || '').toLowerCase().includes('red');
  const accent = isRed ? '#ff3b4e' : '#facc15';
  const label = isRed ? 'RED CARD · SENT OFF' : 'YELLOW CARD · CAUTION';
  const p = displayPlayer(c.player, 'PLAYER');
  const min = c.minute || minuteNow();
  return `
    <div class="gfx fc-dock fc-card-event${overlayExitClass('card')}"
         style="--fc-accent:${accent};--team:${esc(kit(side).primary)}">
      <div style="position:relative">
        ${fcCardHtml(c.player, side, isRed ? 'is-red' : 'is-yellow', isRed ? 'DISMISSAL' : 'BOOKED')}
        <div class="fc-min-pill">${esc(min)}</div>
      </div>
      <div class="fc-event-banner">
        <div class="fc-event-kicker"><i class="fc-mini-rect"></i>${esc(label)}</div>
        <div class="fc-event-title">${esc(p.name)}</div>
        <div class="fc-event-detail">${esc(state.teamNames?.[side] || abbrev(side))}${c.reason ? ` · ${esc(c.reason)}` : ''}</div>
      </div>
    </div>`;
}
function subChanges(s){
  if(Array.isArray(s.changes)&&s.changes.length){
    return s.changes.slice(0,3).map(ch=>({out:displayPlayer(ch.out,'Outgoing'),in:displayPlayer(ch.in,'Incoming')}));
  }
  const outs=Array.isArray(s.outs)?s.outs:[], ins=Array.isArray(s.ins)?s.ins:[];
  return ins.slice(0,3).map((p,i)=>({out:displayPlayer(outs[i],'Outgoing'),in:displayPlayer(p,'Incoming')}));
}
function gfxSub(s) {
  const side = s.side === 'away' ? 'away' : 'home';
  const t = getTeam(side);
  const meta = skinMeta();
  const changes = subChanges(s);
  const min = s.minute || minuteNow();
  const total = Math.max(1, changes.length);
  const rows = (changes.length ? changes : [{ out:{name:'OUT'}, in:{name:'IN'} }]).slice(0,3).map((ch) => {
    const outP = displayPlayer(ch.out,'Outgoing');
    const inP = displayPlayer(ch.in,'Incoming');
    return `
      <div class="fc-sub-row fc-sub-pair">
        <div class="fc-sub-person out">
          <span class="fc-sub-role">OUT</span>
          <span class="fc-sub-num">#${esc(outP.num||'—')}</span>
          <span class="fc-sub-name">${esc(outP.name)}</span>
        </div>
        <div class="fc-sub-mid"><span class="fc-sub-off">OFF</span><span class="fc-swap-arrows">⇄</span><span class="fc-swap-min">${esc(min)}</span></div>
        <div class="fc-sub-person in">
          <span class="fc-sub-role">IN</span>
          <span class="fc-sub-num">#${esc(inP.num||'—')}</span>
          <span class="fc-sub-name">${esc(inP.name)}</span>
        </div>
      </div>`;
  }).join('');
  return `
    <div class="gfx fc-dock fc-sub-dock${overlayExitClass('substitution')} ${total>1?'is-multi':''}"
         style="--team:${esc(t.primary)};--team2:${esc(t.secondary)};--sub-total:${total}">
      <div class="fc-sub-slate">
        <div class="fc-sub-head">
          <span class="fc-sub-kicker">${esc(meta.subLabel)}</span>
          <span class="fc-sub-team">${esc(t.name || t.code)}</span>
          ${total>1?`<span class="fc-sub-count-pill">${total} SWAPS</span>`:''}
        </div>
        <div class="fc-sub-rows">${rows}</div>
      </div>
    </div>`;
}
function gfxLowerThird(lt){
  const variant=['title-card','full-time'].includes(lt.variant)?lt.variant:'lower-third';
  const logoUrl=String(lt.logoUrl||'');
  const design=isObj(lt.design)?lt.design:{};
  const custom=design.color||design.bg?' custom-card':'';
  const style=`--card-accent:${esc(design.color||'#38bdf8')};--card-bg:${esc(design.bg||'#0b1120')}`;
  if(variant==='lower-third'){
    return `<div class="gfx lower-third${custom} show${overlayExitClass('lowerThird')}" style="${style}"><div class="lt-inner"><div class="lt-tag">${esc(lt.tag||'LIVE')}</div>${logoUrl?`<img class="lt-logo" src="${esc(logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">`:''}<div class="lt-body"><div class="lt-title">${esc(lt.title||'')}</div><div class="lt-sub">${esc(lt.sub||'')}</div></div></div></div>`;
  }
  const meta=[lt.venue?esc(lt.venue):'',lt.kickoff?`Kick-off ${esc(lt.kickoff)}`:''].filter(Boolean);
  const sc=state.scores||{};
  return `<div class="gfx custom-intro variant-${variant}${custom} show${overlayExitClass('lowerThird')}" style="${style}">
    <div class="custom-intro-inner">
      ${logoUrl?`<img class="custom-intro-logo" src="${esc(logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">`:''}
      <div class="custom-intro-copy">
        <div class="custom-intro-tag">${esc(lt.tag||(variant==='full-time'?'FULL-TIME':'MATCHDAY'))}</div>
        <div class="custom-intro-title">${esc(lt.title||'')}</div>
        ${lt.sub?`<div class="custom-intro-sub">${esc(lt.sub)}</div>`:''}
        ${meta.length?`<div class="custom-intro-meta">${meta.map(m=>`<span>${m}</span>`).join('')}</div>`:''}
      </div>
      ${variant==='full-time'?`<div class="custom-intro-score"><div class="ci-score-line"><span>${esc(sc.home??0)}</span><span>-</span><span>${esc(sc.away??0)}</span></div><small>${esc(abbrev('home'))} · ${esc(abbrev('away'))}</small></div>`:''}
    </div>
  </div>`;
}
function gfxChannelBug() {
  const chan = state.assetsConfig?.channelLogoUrl || state.eventAssets?.competitionLogo || '';
  const live = state.clockRunning || state.activeOverlayTriggers?.scoreboard !== false;
  return `<div class="gfx channel-bug">
    <div class="channel-bug-box">
      ${chan ? `<img src="${esc(chan)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : `<span class="channel-bug-text">${esc(state.channelName || 'LIVE TV')}</span>`}
    </div>
    ${live ? `<div class="live-pill"><i></i>LIVE</div>` : ''}
  </div>`;
}

function gfxDoubleYellow(c) {
  const side = c.side === 'away' ? 'away' : 'home';
  const p = displayPlayer(c.player, 'PLAYER');
  const min = c.minute || minuteNow();
  return `<div class="gfx fc-dock fc-card-event${overlayExitClass('card')}"
               style="--fc-accent:#ff3b4e;--team:${esc(kit(side).primary)}">
    <div style="position:relative">
      ${fcCardHtml(c.player, side, 'is-double-yellow', '2ND YELLOW · RED')}
      <div class="fc-min-pill">${esc(min)}</div>
    </div>
    <div class="fc-event-banner">
      <div class="fc-event-kicker"><span class="fc-dual-badges"><i class="y"></i><i class="r"></i></span>SECOND YELLOW = RED CARD</div>
      <div class="fc-event-title">${esc(p.name)}</div>
      <div class="fc-event-detail">${esc(state.teamNames?.[side] || abbrev(side))} · Sent off</div>
    </div>
  </div>`;
}

function gfxOffside(o = {}) {
  const side = o.side === 'away' ? 'away' : 'home';
  return `<div class="gfx offside-banner${overlayExitClass('offside')}">
    <div class="offside-flag">🚩</div>
    <div>
      <div class="offside-title">Offside</div>
      <div class="offside-sub">${esc(state.teamNames?.[side] || abbrev(side))}${o.player ? ` · ${esc(o.player)}` : ''}</div>
    </div>
  </div>`;
}

function gfxReplayWipe(label = '') {
  const logo = channelLogoUrl();
  const name = String(state.channelName || 'PITCHCAST PRO').toUpperCase();
  const displayLabel = String(label || name).toUpperCase();
  const skin = String(state.activeTheme || 'pl');
  return `<div class="gfx channel-wipe is-live" style="--wipe-ms:1400ms" data-skin-wipe="${esc(skin)}">
    <div class="wipe-ribbons" aria-hidden="true">
      <i class="wipe-ribbon r1"></i><i class="wipe-ribbon r2"></i><i class="wipe-ribbon r3"></i><i class="wipe-ribbon r4"></i><i class="wipe-ribbon r5"></i>
    </div>
    <div class="channel-wipe-inner">
      <div class="channel-wipe-logo">
        ${logo ? `<img src="${esc(logo)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : `<span>${esc(name)}</span>`}
      </div>
      <div class="channel-wipe-label">${esc(displayLabel)}</div>
    </div>
  </div>`;
}
function channelLogoUrl(){
  return state.assetsConfig?.channelLogoUrl || state.eventAssets?.competitionLogo || '';
}
function gfxChannelWipe(kind,payload={}){
  const live = kind==='live';
  const logo = channelLogoUrl();
  const label = String(payload.label || (live?'LIVE':'HIGHLIGHTS')).toUpperCase();
  const sub = String(payload.sub || (live
    ? (state.channelName||'ON AIR NOW')
    : `${state.teamNames?.home||'HOME'} vs ${state.teamNames?.away||'AWAY'}`));
  const defaultMs = (String(state.activeTheme || 'pl') === 'laliga') ? 1400 : 1800;
  const ms = Math.max(800,Math.min(6000,Number(payload.duration)||defaultMs));
  const skin = String(state.activeTheme || 'pl');
  return `<div class="gfx channel-wipe ${live?'is-live':'is-highlight'}" style="--wipe-ms:${ms}ms" data-skin-wipe="${esc(skin)}">
    <div class="wipe-ribbons" aria-hidden="true">
      <i class="wipe-ribbon r1"></i><i class="wipe-ribbon r2"></i><i class="wipe-ribbon r3"></i><i class="wipe-ribbon r4"></i><i class="wipe-ribbon r5"></i>
    </div>
    <div class="channel-wipe-inner">
      <div class="channel-wipe-logo">${logo?`<img src="${esc(logo)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">`:`<span>${esc(state.channelName||'PITCHCAST PRO')}</span>`}</div>
      <div class="channel-wipe-label">${esc(label)}</div>
      <div class="channel-wipe-sub">${esc(sub)}</div>
    </div>
  </div>`;
}
function gfxWipeLayer(){
  const t=state.activeOverlayTriggers||{};
  if(t.liveWipe) return gfxChannelWipe('live',t.liveWipe);
  if(t.highlightWipe) return gfxChannelWipe('highlight',t.highlightWipe);
  return '';
}
function computePenaltyStatus(pen) {
  return PC.computePenaltyStatus(pen);
}

function renderPenDots(arr, totalSlots, isNextTurn, winner) {
  const list = Array.isArray(arr) ? arr : [];
  let pendingSeen = false;
  let html = '';
  for (let i = 0; i < totalSlots; i++) {
    const res = list[i];
    if (res === 'goal' || res === 'scored') html += '<i class="pen-dot scored goal">✓</i>';
    else if (res === 'miss' || res === 'missed') html += '<i class="pen-dot missed miss">✕</i>';
    else {
      const isNext = !pendingSeen && isNextTurn && !winner;
      pendingSeen = true;
      html += `<i class="pen-dot pending${isNext ? ' next' : ''}"></i>`;
    }
  }
  return html;
}

function gfxPenalties() {
  const pen = normalizePenalties(state.penalties || { visible: false, home: [], away: [], turn: 'home' });
  const active = !!(pen.visible || state.activeOverlayTriggers?.penalties);
  if (!active) return '';
  const st = computePenaltyStatus(pen);
  const home = getTeam('home');
  const away = getTeam('away');
  const metaTxt = st.winner
    ? `${st.winner === 'away' ? away.code : home.code} WINS`
    : (st.isSudden ? `SUDDEN DEATH · R${st.round}` : `PENS · R${st.round}`);
  const metaCls = st.winner ? 'is-won' : (st.isSudden ? 'is-sudden' : '');

  return `<div class="gfx pens-strip${overlayExitClass('penalties')}">
    <div class="pens-side home">
      <div class="pens-marks">${renderPenDots(st.h, st.totalSlots, pen.turn === 'home' || (!pen.turn && st.hTaken <= st.aTaken), st.winner)}</div>
    </div>
    <div class="pens-center">
      <div class="pens-score"><span>${esc(st.hScore)}</span><span class="pens-dash">-</span><span>${esc(st.aScore)}</span></div>
      <div class="pens-meta ${metaCls}">${esc(metaTxt)}</div>
    </div>
    <div class="pens-side away">
      <div class="pens-marks">${renderPenDots(st.a, st.totalSlots, pen.turn === 'away' || (!pen.turn && st.aTaken < st.hTaken), st.winner)}</div>
    </div>
  </div>`;
}

function recordPenalty(side, result) {
  const pen = normalizePenalties(state.penalties || { visible: true, home: [], away: [], turn: 'home' });
  const current = computePenaltyStatus(pen);
  if (current.winner || (side !== 'home' && side !== 'away')) return;
  const list = Array.isArray(pen[side]) ? [...pen[side]] : [];
  list.push(result === 'goal' || result === 'scored' ? 'goal' : 'miss');
  const st = computePenaltyStatus({ ...pen, [side]: list });
  const nextTurn = st.hTaken <= st.aTaken ? 'home' : 'away';
  sync.update({ penalties: { ...pen, visible: true, [side]: list, turn: nextTurn } });
}

function undoLastPenalty() {
  const pen = state.penalties || { visible: true, home: [], away: [], turn: 'home' };
  const prevSide = pen.turn === 'home' ? 'away' : 'home';
  const list = Array.isArray(pen[prevSide]) ? [...pen[prevSide]] : [];
  if (!list.length) return;
  list.pop();
  sync.update({ penalties: { ...pen, [prevSide]: list, turn: prevSide } });
}

function resetPenalties() {
  sync.update({
    penalties: { visible: false, home: [], away: [], turn: 'home' },
    activeOverlayTriggers: { penalties: null },
  });
}

function gfxPenaltyBoard(p={}){ return gfxPenalties(); }
function gfxPenaltyLayer(){
  return (state.penalties?.visible || state.activeOverlayTriggers?.penalties) ? gfxPenalties() : '';
}
function gfxGridGraphic(g={}){
  const els=Array.isArray(g.elements)?g.elements:[];
  const bg=String(g.background||'rgba(7,11,20,.92)');
  const dur=Math.max(200,Math.min(4000,Number(g.animationMs)||700));
  const nodes=els.slice(0,24).map((el,i)=>{
    const type=['text','title','logo','image','shape','score'].includes(el.type)?el.type:'text';
    const col=Math.max(1,Math.min(12,Number(el.col)||1));
    const row=Math.max(1,Math.min(6,Number(el.row)||1));
    const cs=Math.max(1,Math.min(13-col,Number(el.colSpan)||3));
    const rs=Math.max(1,Math.min(7-row,Number(el.rowSpan)||2));
    const anim=['fade','pop','slide','wipe','float'].includes(el.animation)?el.animation:'fade';
    const style=`grid-column:${col}/span ${cs};grid-row:${row}/span ${rs};--gg-color:${esc(el.color||'#ffffff')};--gg-size:${Math.max(12,Math.min(140,Number(el.size)||48))}px;--gg-delay:${Math.max(0,Math.min(4000,Number(el.delay??i*90)))}ms;--gg-dur:${dur}ms;--gg-radius:${Number(el.radius)||18}px`;
    let inner;
    if(type==='logo'||type==='image'){
      const src=el.url||(type==='logo'?channelLogoUrl():'');
      inner=src?`<img src="${esc(src)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">`:`<span>${esc(el.text||'Logo')}</span>`;
    } else if(type==='shape'){ inner=''; }
    else if(type==='score'){ inner=esc(el.text||`${state.scores?.home??0} - ${state.scores?.away??0}`); }
    else { inner=esc(el.text||'Text'); }
    return `<div class="gg-el type-${type} anim-${anim}" style="${style}">${inner}</div>`;
  }).join('');
  return `<div class="gfx grid-graphic" style="--gg-bg:${esc(bg)}"><div class="grid-graphic-canvas">${nodes}</div></div>`;
}
function gfxGridLayer(){
  const g=state.activeOverlayTriggers?.gridGraphic;
  return g ? gfxGridGraphic(g) : '';
}

function gfxMatchdayIntro(lt = {}) {
  const logo = state.eventAssets?.competitionLogo || lt.logoUrl || '';
  const home = getTeam('home');
  const away = getTeam('away');
  const meta = skinMeta();
  const competition = String(lt.sub || state.eventAssets?.competitionName || meta.leagueTag || meta.label || 'LIVE MATCH');
  return `<div class="gfx matchday-slate${overlayExitClass('matchday')}">
    <div class="md-comp">${logo ? `<img src="${esc(logo)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}${esc(competition)}</div> <div class="md-teams"> <div class="md-side">${badge('home', 'md-crest')}<div class="md-name">${esc(home.name || home.code)}</div></div> <div class="md-vs">VS</div> <div class="md-side">${badge('away', 'md-crest')}<div class="md-name">${esc(away.name || away.code)}</div></div> </div> <div class="md-venue">${esc(lt.venue || 'STADIUM')}${lt.kickoff ? ` · KO ${esc(lt.kickoff)}` : ''}</div>
  </div>`;
}

function gfxStartingSoon(ss = {}) {
  const home = getTeam('home');
  const away = getTeam('away');
  const sponsors = state.sponsors || {};
  const sponsorItem = (sponsors.enabled && Array.isArray(sponsors.items) && sponsors.items.length) ? sponsors.items[0] : null;
  const sponsorBadge = sponsorItem && sponsorItem.src
    ? `<div class="ss-sponsor-badge"><img src="${esc(sponsorItem.src)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'"></div>`
    : '';
  const targetTs = Number(ss.targetTs || 0);
  const now = Date.now();
  const countdown = targetTs > now ? Math.max(0, Math.ceil((targetTs - now) / 1000)) : 0;
  const mm = String(Math.floor(countdown / 60)).padStart(2, '0');
  const ssSec = String(countdown % 60).padStart(2, '0');
  const label = String(ss.label || 'KICK-OFF IN');
  const isStartingNow = targetTs > 0 && countdown <= 0;
  return `<div class="gfx starting-soon-slate${overlayExitClass('startingSoon')}">
    <div class="ss-top">
      <div class="ss-comp">${esc(ss.competition || state.eventAssets?.competitionName || 'LIVE MATCH')}</div>
      <div class="ss-venue">${esc(ss.venue || state.meta?.venue || state.activeOverlayTriggers?.matchInfo?.venue || 'STADIUM')}</div>
    </div>
    <div class="ss-teams">
      <div class="ss-side">${badge('home', 'ss-crest')}<div class="ss-name">${esc(home.name || home.code)}</div></div>
      <div class="ss-vs">VS</div>
      <div class="ss-side">${badge('away', 'ss-crest')}<div class="ss-name">${esc(away.name || away.code)}</div></div>
    </div>
    <div class="ss-countdown-wrap">
      <div class="ss-label">${esc(label)}</div>
      <div class="ss-time" data-target="${targetTs}">${isStartingNow ? 'STARTING NOW' : `${mm}:${ssSec}`}</div>
    </div>
    ${sponsorBadge}
  </div>`;
}
function gfxReferee(r = {}) {
  return `<div class="gfx bc-card-slate${overlayExitClass('referee')}">
    <div class="bc-card-head">Match Officials</div>
    <div class="bc-card-body">
      <div class="bc-row"><span>Referee</span><strong>${esc(r.name || 'TBD')}</strong></div>
      ${r.asst1 ? `<div class="bc-row"><span>Assistant 1</span><strong>${esc(r.asst1)}</strong></div>` : ''}
      ${r.asst2 ? `<div class="bc-row"><span>Assistant 2</span><strong>${esc(r.asst2)}</strong></div>` : ''}
      ${r.var ? `<div class="bc-row"><span>VAR Official</span><strong>${esc(r.var)}</strong></div>` : ''}
    </div>
  </div>`;
}

function gfxFixtures(list = []) {
  const rows = list.slice(0, 5).map(f => `<div class="bc-row"><span>${esc(f.match || '')}</span><strong style="color:var(--skin-accent)">${esc(f.date || '')}</strong></div>`).join('');
  return `<div class="gfx bc-card-slate${overlayExitClass('fixtures')}" style="min-width:600px">
    <div class="bc-card-head">Next Five Fixtures</div>
    <div class="bc-card-body">${rows || '<div class="bc-row"><span>No fixtures scheduled</span></div>'}</div>
  </div>`;
}

function gfxTeamForm(homeForm = ['W','W','D','W','L'], awayForm = ['W','D','W','W','W']) {
  const pills = (arr) => arr.slice(0, 5).map(r => `<i class="form-pill ${esc(r)}">${esc(r)}</i>`).join('');
  return `<div class="gfx bc-card-slate${overlayExitClass('form')}" style="min-width:560px">
    <div class="bc-card-head">Recent Team Form (Last 5)</div>
    <div class="bc-card-body">
      <div class="bc-row"><span>${esc(state.teamNames?.home || abbrev('home'))}</span><span class="form-pills">${pills(homeForm)}</span></div>
      <div class="bc-row"><span>${esc(state.teamNames?.away || abbrev('away'))}</span><span class="form-pills">${pills(awayForm)}</span></div>
    </div>
  </div>`;
}

function gfxStandings(rows = []) {
  const tableRows = Array.isArray(rows) && rows.length ? rows : (Array.isArray(state.standings?.rows) ? state.standings.rows : []);
  const trs = tableRows.slice(0, 20).map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t.team)}</td><td>${esc(t.p)}</td><td>${esc(t.gd)}</td><td><strong>${esc(t.pts)}</strong></td></tr>`).join('');
  return `<div class="standings-rail${overlayExitClass('standings')}">
    <div class="bc-card-head">League Table Standings</div>
    <div class="bc-card-body">
      <table class="standings-table">
        <thead><tr><th>#</th><th>Club</th><th>P</th><th>GD</th><th>PTS</th></tr></thead>
        <tbody>${trs}</tbody>
      </table>
    </div>
  </div>`;
}
function gfxVar(v = {}) {
  if (!v || !v.active) return '';
  const status = String(v.status || 'check').toLowerCase();
  const cls = status === 'no-goal' || status === 'no-penalty' ? 'is-no-goal' : (status === 'goal' || status === 'penalty' ? 'is-goal' : '');
  const titleMap = {
    check: 'CHECKING PLAY',
    goal: 'GOAL CONFIRMED',
    'no-goal': 'GOAL DISALLOWED',
    penalty: 'PENALTY AWARDED',
    'no-penalty': 'NO PENALTY',
  };
  return `<div class="gfx var-banner ${cls}${overlayExitClass('var')}">
    <div class="var-badge">VAR</div>
    <div>
      <div class="var-title">${esc(v.title || titleMap[status] || 'VAR CHECK')}</div>
      ${v.sub ? `<div class="var-sub">${esc(v.sub)}</div>` : ''}
    </div>
  </div>`;
}
function gfxEvent(){
  const t=state.activeOverlayTriggers||{};
  if(t.startingSoon?.active) return gfxStartingSoon(t.startingSoon);
  if(t.goal) return gfxGoal(t.goal);
  if(t.card) return (t.card.secondYellow||t.card.doubleYellow)?gfxDoubleYellow(t.card):gfxCard(t.card);
  if(t.substitution) return gfxSub(t.substitution);
  if(t.var) return gfxVar(t.var);
  if(t.offside) return gfxOffside(t.offside);
  if(t.matchday) return gfxMatchdayIntro(t.matchday);
  if(t.referee) return gfxReferee(t.referee);
  if(t.fixtures) return gfxFixtures(Array.isArray(t.fixtures)?t.fixtures:(t.fixtures.list||[]));
  if(t.form) return gfxTeamForm(t.form?.home,t.form?.away);
  if(t.standings) return gfxStandings(Array.isArray(t.standings)?t.standings:(t.standings.rows||[]));
  if(t.showPoints?.active) return gfxShowPoints(t.showPoints);
  if(t.upNext?.active) return gfxUpNext(t.upNext);
  return '';
}
function gfxReplayLayer(){
  const r=state.activeOverlayTriggers?.replay;
  return r ? gfxReplayWipe(r.label||'REPLAY') : '';
}
function gfxChannelBugLayer(){
  if(state.activeOverlayTriggers?.channelBug===false) return '';
  return gfxChannelBug();
}
function pitchMarks(){
  return `<div class="pitch-mark mark-half"></div>
    <div class="pitch-mark mark-circle"></div>
    <div class="pitch-mark mark-box top"></div><div class="pitch-mark mark-box bottom"></div>
    <div class="pitch-mark mark-six top"></div><div class="pitch-mark mark-six bottom"></div>
    <div class="pitch-mark mark-spot top"></div><div class="pitch-mark mark-spot bottom"></div>
    <div class="pitch-mark mark-arc top"></div><div class="pitch-mark mark-arc bottom"></div>`;
}
function waveInfo(p, i) {
  const pos = String(p.pos || '').toUpperCase();
  if (pos === 'GK' || i === 0) return { cls: 'wave-gk', base: 350 };
  if (/CB|RB|LB|RWB|LWB|DF/.test(pos) || p.y >= 65) return { cls: 'wave-def', base: 750 };
  if (/DM|CM|AM|RM|LM|MF/.test(pos) || p.y >= 35) return { cls: 'wave-mid', base: 1250 };
  return { cls: 'wave-fwd', base: 1750 };
}

function lineupPlayers(side, compact = false) {
  const players = roster(side);
  const c = kit(side);
  const pattern = patternFor(side);
  const rowCounts = { 'wave-gk': 0, 'wave-def': 0, 'wave-mid': 0, 'wave-fwd': 0 };
  const style = state.lineupCardStyle === 'jerseys' ? 'jerseys' : 'cards';
  const pitchY = (p) => compact
    ? Math.max(10, Math.min(90, Math.round(10 + ((p.y - 15) / 74) * 80)))
    : p.y;

  return players.map((p, i) => {
    const num = jerseyNum(p, i + 1);
    const name = p.name || 'Player';
    const pos = normalizePos(p.pos || '');
    const photo = p.photo || p.img || p.image || '';
    const y = pitchY(p);
    const w = typeof waveInfo === 'function' ? waveInfo(p, i) : { cls: 'wave-mid', base: 400 };
    const delay = w.base + (rowCounts[w.cls]++) * 65;
    const cardIcon = p.red
      ? '<i class="card-indicator red" style="width:6px;height:9px;margin:0"></i>'
      : (p.yellow ? '<i class="card-indicator yellow" style="width:6px;height:9px;margin:0"></i>' : '');

    if (style === 'jerseys') {
      const cards = p.red ? '<i class="card-indicator red"></i>' : (p.yellow ? '<i class="card-indicator yellow"></i>' : '');
      return `<div class="pitch-player ${w.cls}" style="left:${p.x}%;top:${y}%;--i:${i};--wave-delay:${delay}ms">
      <div class="jersey-wrap">${jerseySvg(side, num, pattern, i)}</div>
      <div class="player-plate">#${esc(num)} ${esc(name)}${p.captain ? '<b class="captain">(C)</b>' : ''}${cards}</div>
    </div>`;
    }

    const capIcon = p.captain ? '<b class="fc-mini-cap">C</b>' : '';
    const nameWidth = compact ? 76 : 88;
    const nameFit = Math.max(6.5, Math.min(compact ? 9.5 : 11, nameWidth / Math.max(name.length * 0.58, 1)));
    return `<div class="pitch-player ${w.cls}" style="left:${p.x}%;top:${y}%;--i:${i};--wave-delay:${delay}ms;--team:${esc(c.primary)};--team2:${esc(c.secondary)}">
      <div class="fc-mini-card" style="--name-fit:${nameFit.toFixed(1)}px">
        <div class="fc-mini-top">
          <div class="fc-mini-id"><span class="fc-mini-num">#${esc(num)}</span><span class="fc-mini-pos">${esc(pos || 'XI')}</span></div>
          ${badge(side, 'fc-mini-crest')}
        </div>
        <div class="fc-mini-body">
          ${photo
            ? `<img class="fc-mini-photo" src="${esc(photo)}" alt="" loading="eager" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
            : `<div class="fc-mini-sil" aria-hidden="true"><svg viewBox="0 0 64 72" focusable="false"><circle cx="32" cy="18" r="12"/><path d="M10 70c0-15 9-24 22-24s22 9 22 24z"/></svg></div>`}
        </div>
        <div class="fc-mini-plate">
          <div class="fc-mini-name">${esc(name)}</div>
        </div>
        ${(capIcon || cardIcon) ? `<div class="fc-mini-tags">${capIcon}${cardIcon}</div>` : ''}
      </div>
    </div>`;
  }).join('');
}
function benchRows(side){
  return benchRoster(side).map(p=>`<div class="bench-row"><b>${esc(jerseyNum(p, ''))}</b><span>${esc(p.name||'—')}</span></div>`).join('')
    || '<div class="bench-row empty">No substitutes listed</div>';
}
function lineupTeam(side, compact = false) {
  const t = getTeam(side);
  const meta = skinMeta();
  const league = meta.leagueTag || t.name;
  const coach = managerName(side);
  const fullPitchPlayers = lineupPlayers(side, compact);
  return `<section class="team-panel${compact ? ' compact' : ''}" style="--team:${esc(t.primary)};--team2:${esc(t.secondary)}">
    <header class="lineup-head">
      <div class="lineup-id">${badge(side, 'lineup-crest')}<div>
        <h2>${esc(t.name || t.code)}</h2>
        <span>${esc(t.code)} · ${esc(league)}</span>
      </div></div>
      <div class="formation-pill">${esc(formationFor(side))} FORMATION</div>
    </header>
    <div class="lineup-body">
      <div class="pitch-wrap"><div class="pitch-3d">
        ${pitchMarks()}
        <div class="pitch-side-label">${esc(t.code)}</div>
        <div class="pitch-players">${fullPitchPlayers}</div>
      </div></div>
      <aside class="subs-column">
        <h4>Substitutes &amp; Staff</h4>
        <div class="subs-sub">${esc(t.code)} bench</div>
        <div class="bench-list">${benchRows(side)}</div>
        <div class="manager-bar"><span>Head coach</span><strong>${esc(coach || 'TBD')}</strong></div>
      </aside>
    </div>
  </section>`;
}
function lineupViewResolved(){
  const ao = state.activeOverlays?.lineup;
  if(ao === null) return null;
  if(ao === 'compare' || ao === 'both') return 'both';
  if(ao === 'home' || ao === 'away') return ao;
  const flag=state.activeOverlayTriggers?.lineup;
  if(!flag) return null;
  const flagView=isObj(flag)&&['home','away','both','compare'].includes(flag.view)?flag.view:null;
  const view=flagView||(['home','away','both'].includes(state.lineupView)?state.lineupView:'home');
  return view==='compare'?'both':view;
}
function gfxLineup(){
  const view=lineupViewResolved();
  if(!view) return '';
  const h=kit('home'), a=kit('away');
  if(view==='both'){
    return `<div class="gfx lineup-overlay show mode-both${overlayExitClass('lineup')}" style="--team-home:${esc(h.primary)};--team-away:${esc(a.primary)}">
      <div class="lineup-slate"><div class="body-split">${lineupTeam('home',true)}${lineupTeam('away',true)}</div></div>
    </div>`;
  }
  const c=kit(view);
  return `<div class="gfx lineup-overlay show mode-${view}${overlayExitClass('lineup')}" style="--team:${esc(c.primary)};--team2:${esc(c.secondary)}">
    <div class="lineup-slate">${lineupTeam(view)}</div>
  </div>`;
}

let showcaseTimer = null;
function groupSquadByLine(side){
  const xi = roster(side);
  const gk = [], def = [], mid = [], fwd = [];
  xi.forEach((p,i)=>{
    const pos = String(p.pos||'').toUpperCase();
    if (pos==='GK' || i===0) gk.push(p);
    else if (/CB|RB|LB|RWB|LWB|WB|DF/.test(pos) || p.y >= 65) def.push(p);
    else if (/DM|CM|AM|RM|LM|WM|MF/.test(pos) || p.y >= 35) mid.push(p);
    else fwd.push(p);
  });
  return { gk, def, mid, fwd, xi };
}
function plHeroCard(p,i){
  const num = jerseyNum(p, i + 1);
  const name = p.name || 'Player';
  const pos = String(p.pos || 'XI').toUpperCase();
  const cap = p.captain ? ' (C)' : '';
  const photo = p.photo || p.img || p.image || '';
  const center = photo
    ? `<img class="pl-hero-photo" src="${esc(photo)}" alt="" loading="eager" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
    : `<span class="big-num">${esc(num)}</span>`;
  return `<div class="pl-hero-card" style="--i:${i}">
    <div class="pl-hero-num">${esc(num)}</div>
    <div class="pl-hero-center">${center}</div>
    <div class="pl-hero-foot">
      <div class="pl-hero-pos">${esc(pos)}${cap}</div>
      <div class="pl-hero-name">#${esc(num)} ${esc(name)}</div>
    </div>
  </div>`;
}
function gfxLineupShowcase(cfg){
  if(!cfg || !cfg.active) return '';
  const side = cfg.side === 'away' ? 'away' : 'home';
  const step = Number(cfg.step) || 0;
  const c = kit(side);
  const g = groupSquadByLine(side);
  const code = abbrev(side);
  const teamName = state.teamNames?.[side] || getTeam(side).name || code;
  const coach = managerName(side) || 'Head Coach TBD';

  let body = '';
  let railLabel = '';
  if(step === 0){
    body = `<div class="pl-stage"><div class="pl-intro-wrap">
      <div class="pl-hero-card" style="height:640px;max-width:440px;--i:0">
        <div class="pl-hero-pos">MANAGER</div>
        <div class="pl-hero-center"><span style="font-size:120px;opacity:.18">👔</span></div>
        <div class="pl-hero-foot">
          <div class="pl-hero-pos">${esc(teamName)}</div>
          <div class="pl-hero-name">${esc(coach)}</div>
        </div>
      </div>
      <div class="pl-intro-right">
        ${Array.from({length:5},()=>`<div class="pl-intro-repeat">${esc(code)}</div>`).join('')}
        <div class="pl-intro-maincode">${esc(code)}</div>
      </div>
    </div></div>`;
  } else if(step >= 1 && step <= 4){
    const map=[null,{label:'Goalkeeper',list:g.gk},{label:'Defenders',list:g.def},{label:'Midfielders',list:g.mid},{label:'Forwards',list:g.fwd}];
    railLabel = map[step].label;
    const list = map[step].list.length ? map[step].list : (step===1 ? roster(side).slice(0,1) : []);
    body = `<div class="pl-stage"><div class="pl-card-row">${list.map(plHeroCard).join('') || `<div class="pl-hero-card"><div class="pl-hero-foot"><div class="pl-hero-pos">${esc(railLabel)}</div><div class="pl-hero-name">No players listed</div></div></div>`}</div></div>`;
  } else {
    const cards = g.xi.map((p,i)=>{
      const photo = p.photo || p.img || p.image || '';
      const inner = photo
        ? `<img class="pl-ov-photo" src="${esc(photo)}" alt="" loading="eager" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
        : `<div class="pl-ov-num">${esc(jerseyNum(p, i+1))}</div>`;
      return `
      <div class="pl-ov-card" style="left:${Number.isFinite(Number(p.x))?p.x:50}%;top:${Number.isFinite(Number(p.y))?p.y:50}%">
        ${inner}
        <div class="pl-ov-pos">${esc(String(p.pos||'XI').toUpperCase())}</div>
        <div class="pl-ov-name">#${esc(jerseyNum(p, i+1))} ${esc(p.name||'Player')}</div>
      </div>`;
    }).join('');
    body = `<div class="pl-overview">
      <aside class="pl-overview-subs">
        <h3>Substitutes</h3>
        <div class="bench-list">${benchRows(side)}</div>
        <div class="manager-bar"><span>Head Coach</span><strong>${esc(coach)}</strong></div>
      </aside>
      <div class="pl-overview-pitch">
        <svg class="pl-pitch-lines" viewBox="0 0 1000 700" preserveAspectRatio="none">
          <line x1="0" y1="350" x2="1000" y2="350" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
          <circle cx="500" cy="350" r="86" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
          <circle cx="500" cy="350" r="5" fill="rgba(255,255,255,0.75)"/>
          <rect x="240" y="0" width="520" height="128" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
          <rect x="370" y="0" width="260" height="48" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
          <rect x="240" y="572" width="520" height="128" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
          <rect x="370" y="652" width="260" height="48" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
        </svg>
        ${cards}
      </div>
    </div>`;
  }

  const rail = (step>=1 && step<=4)
    ? `<div class="pl-rail">${badge(side,'pl-rail-crest')}<div class="pl-rail-label">${esc(railLabel)}</div></div>`
    : '';
  return `<div class="gfx pl-showcase${overlayExitClass('lineup')}" style="--team:${esc(c.primary)};--team2:${esc(c.secondary)};--accent:${esc(c.primary)}">
    <div class="pl-wipe" data-step="${step}"></div>
    ${body}
    ${rail}
  </div>`;
}
function startLineupShowcase(side='home'){
  clearInterval(showcaseTimer);
  let step = 0;
  const push = ()=>sync.update({activeOverlayTriggers:{lineupShowcase:{active:true,side,step}}});
  push();
  showcaseTimer = setInterval(()=>{
    step++;
    if(step>5){ clearInterval(showcaseTimer); showcaseTimer=null; return; }
    push();
  }, 2600);
}
function stopLineupShowcase(){
  clearInterval(showcaseTimer);
  showcaseTimer = null;
  sync.update({activeOverlayTriggers:{lineupShowcase:null}});
}
function resetLineupShowcase(){}
function ensureLineupShowcase(){}
function gfxLineupLayer(){
  const view=lineupViewResolved();
  if(!view) return '';
  if(view === 'both') return gfxLineup();
  const scCfg = state.activeOverlayTriggers?.lineupShowcase;
  if(state.lineupDisplayMode === 'showcase' && scCfg?.active) return gfxLineupShowcase(scCfg);
  return gfxLineup();
}
function statValue(side,key){
  const s=state.stats||{}; const v=s[key]?.[side];
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}
function statMax(key){
  const max=Math.max(statValue('home',key), statValue('away',key), 1);
  return max;
}
function statBarRow(label, key) {
  const h = statValue('home', key);
  const a = statValue('away', key);
  const max = statMax(key);
  const hp = Math.max(0, Math.min(100, (h / max) * 100));
  const ap = Math.max(0, Math.min(100, (a / max) * 100));
  return `<div class="stat-row stat-row-bars">
    <span class="left"><span class="stat-num">${esc(h)}</span></span>
    <span class="label">${label}</span>
    <span class="right"><span class="stat-num">${esc(a)}</span></span>
    <div class="stat-bars">
      <div class="stat-bar home"><i style="width:${hp}%;background:${esc(teamColor('home'))}"></i></div>
      <div class="stat-bar-divider"></div>
      <div class="stat-bar away"><i style="width:${ap}%;background:${esc(teamColor('away'))}"></i></div>
    </div>
  </div>`;
}

function gfxStats() {
  if (!state.activeOverlayTriggers?.stats) return '';
  if (gfxPlayerStageLayer()) return '';
  const s = state.stats || {};
  const p = s.possession || { home: 50, away: 50 };
  const rawHome = Number(p.home) || 0;
  const rawAway = Number(p.away) || 0;
  const zeroZero = rawHome === 0 && rawAway === 0;
  const ph = zeroZero ? 50 : Math.max(0, Math.min(100, rawHome));
  const pa = zeroZero ? 50 : Math.max(0, Math.min(100, 100 - ph));
  const home = getTeam('home');
  const away = getTeam('away');
  const rows = [
    statBarRow('Shots', 'shots'),
    statBarRow('On Target', 'shotsOnTarget'),
    statBarRow('Corners', 'corners'),
    statBarRow('Fouls', 'fouls'),
    statBarRow('Offsides', 'offsides'),
  ].join('');
  return `<div class="gfx stats-overlay show"><div class="stats-card">
    <div class="stats-head"><h2>Match Stats</h2><span class="pill">${esc(state.period || 'LIVE')}</span></div>
    <div class="stats-teams">
      <span class="stats-team-label"><i class="stats-team-dot" style="background:${esc(home.primary)}"></i>${esc(home.code)} · ${esc(home.name)}</span>
      <span class="stats-team-label">${esc(away.name)} · ${esc(away.code)}<i class="stats-team-dot" style="background:${esc(away.primary)}"></i></span>
    </div>
    <div class="stats-poss">
      <span>${esc(ph)}%</span>
      <div class="poss-bar">
        <div class="poss-home" style="width:${ph}%;background:${esc(home.primary)}"></div>
        <div class="poss-away" style="width:${pa}%;background:${esc(away.primary)}"></div>
      </div>
      <span>${esc(pa)}%</span>
    </div>
    ${rows}
  </div></div>`;
}
function mediaNodeKey(node){
  return `${node.tagName}|${node.getAttribute('src')||''}`;
}
function preserveMediaNodes(el){
  const fresh=[...el.querySelectorAll('video,img')];
  if(!fresh.length||!preserveMediaNodes._old?.length) return;
  for(const node of fresh){
    if(preserveMediaNodes._old.includes(node)) continue;
    const key=mediaNodeKey(node);
    const idx=preserveMediaNodes._old.findIndex(o=>mediaNodeKey(o)===key);
    if(idx<0) continue;
    const [old]=preserveMediaNodes._old.splice(idx,1);
    const freshAttrs = node.getAttributeNames();
    for(const attr of freshAttrs){
      const v=node.getAttribute(attr);
      if(old.getAttribute(attr)!==v) old.setAttribute(attr,v);
    }
    for(const attr of old.getAttributeNames()){
      if(!freshAttrs.includes(attr)) old.removeAttribute(attr);
    }
    node.replaceWith(old);
    if(old.tagName==='VIDEO'&&old.paused) old.play?.().catch(()=>{});
  }
  preserveMediaNodes._old=[];
}
function setGfxLayer(name,selector,html){
  if(layerHtml[name]===html) return;
  const el=typeof selector==='string'?$(selector):selector;
  if(!el) return;
  preserveMediaNodes._old=[...el.querySelectorAll('video,img')];
  el.innerHTML=html;
  preserveMediaNodes(el);
  layerHtml[name]=html;
}
let lastSfxKey = '';
function maybePlaySfxForOverlay(){
  if(!IS_OBS) return;
  const t = state.activeOverlayTriggers || {};
  const candidates = [];
  if(t.goal && !overlayExiting('goal')) candidates.push(['goal', t.goal]);
  if(t.card && !overlayExiting('card')) candidates.push(['card', t.card]);
  if(t.substitution && !overlayExiting('substitution')) candidates.push(['sub', t.substitution]);
  if(t.replay) candidates.push(['wipe', t.replay]);
  if(t.liveWipe) candidates.push(['wipe', t.liveWipe]);
  if(t.highlightWipe) candidates.push(['wipe', t.highlightWipe]);
  if(!candidates.length){ lastSfxKey=''; return; }
  const [kind, payload] = candidates[0];
  // Use stable trigger identity/timestamp so refreshes or HTML diffs never re-trigger audio.
  const triggerId = payload?.id ?? payload?.ts ?? payload?.startedAt ?? payload?.triggeredAt ?? payload?.time ?? '';
  const key = [kind, triggerId, payload?.minute||'', payload?.side||'', payload?.player?.name||payload?.name||'', payload?.label||''].join('|');
  if(key && key !== lastSfxKey){
    lastSfxKey = key;
    playStinger(kind);
  }
}
function gfxLowerThirdLayer(){
  const t=state.activeOverlayTriggers||{};
  const overlay=t.lowerThird || (isObj(state.activeOverlays?.lowerThird)?state.activeOverlays.lowerThird:null);
  return overlay ? gfxLowerThird(overlay) : '';
}
function gfxPlayerCardLayer(){
  const card = state.activeOverlayTriggers?.playerCard;
  if(!isObj(card) || card.active === false || !isObj(card.player)) return '';
  const side = card.side === 'away' ? 'away' : 'home';
  const team = getTeam(side);
  const p = card.player;
  const raw = isObj(card.stats) ? card.stats : {};
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const nonNegInt = (v) => Math.max(0, Math.round(num(v)));
  const goals = nonNegInt(raw.goals);
  const assists = nonNegInt(raw.assists);
  const shots = nonNegInt(raw.shots);
  const sot = nonNegInt(raw.shotsOnTarget);
  const passes = nonNegInt(raw.passes);
  const passComp = nonNegInt(raw.passesCompleted);
  const xg = Math.max(0, num(raw.xg));
  const rating = clamp(num(raw.rating), 0, 10);
  const passPct = PC.playerPassPct
    ? PC.playerPassPct(raw)
    : (passes > 0 ? Math.min(100, Math.max(0, Math.round((passComp / passes) * 100))) : 0);
  const name = String(p.name || 'Player');
  const pos = String(p.pos || '').trim();
  const numStr = p.num != null && String(p.num).trim() !== '' ? String(p.num).trim() : '';
  const photo = String(p.photo || '').trim();
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'PC';
  const ratingTier = rating >= 8 ? 'is-elite' : rating >= 7 ? 'is-good' : rating >= 6 ? 'is-solid' : 'is-low';
  const minute = String(card.minute || '').trim();
  const exiting = !!card.exiting || overlayExiting('playerCard');
  const style = `--pcs-primary:${esc(team.primary)};--pcs-secondary:${esc(team.secondary)}`;
  return `<div class="gfx pc-spotlight show${exiting ? ' exiting' : ''}" data-started="${esc(card.startedAt || '')}" style="${style}">
    <div class="pcs-shell">
      <div class="pcs-photo-stage">
        <div class="pcs-photo-fallback"><span>${esc(numStr || initials)}</span></div>
        ${photo ? `<img class="pcs-photo" src="${esc(photo)}" alt="${esc(name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
        <div class="pcs-photo-fade"></div>
      </div>
      <div class="pcs-main">
        <div class="pcs-kicker-row">
          <div class="pcs-team">
            ${team.logoUrl ? `<img class="pcs-crest" src="${esc(team.logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
            <span class="pcs-team-code">${esc(team.code)}</span>
            <span class="pcs-team-name">${esc(team.name)}</span>
          </div>
          <div class="pcs-kicker-right">
            <span class="pcs-kicker">PLAYER SPOTLIGHT</span>
            ${minute ? `<span class="pcs-minute">${esc(minute)}</span>` : ''}
          </div>
        </div>
        <div class="pcs-id-row">
          ${numStr ? `<span class="pcs-num">#${esc(numStr)}</span>` : ''}
          <div class="pcs-name-wrap">
            <div class="pcs-name">${esc(name)}</div>
            ${pos ? `<div class="pcs-pos">${esc(pos)}</div>` : ''}
          </div>
          <div class="pcs-rating ${ratingTier}" title="Match rating">
            <span class="pcs-rating-label">Rating</span>
            <span class="pcs-rating-val">${rating.toFixed(1)}</span>
          </div>
        </div>
        <div class="pcs-stats">
          <div class="pcs-stat is-accent">
            <div class="pcs-stat-val">${goals}</div>
            <div class="pcs-stat-label">Goals</div>
            <div class="pcs-stat-sub">${assists} ${assists === 1 ? 'Assist' : 'Assists'}</div>
          </div>
          <div class="pcs-stat">
            <div class="pcs-stat-val pcs-stat-val-sm">${shots} / ${sot}</div>
            <div class="pcs-stat-label">Shots / SoT</div>
            <div class="pcs-stat-sub">${sot} on target</div>
          </div>
          <div class="pcs-stat">
            <div class="pcs-stat-val">${passPct}<small>%</small></div>
            <div class="pcs-stat-label">Pass %</div>
            <div class="pcs-stat-sub">${passes > 0 ? `${Math.min(passComp, passes)}/${passes} passes` : 'Pass accuracy'}</div>
          </div>
          <div class="pcs-stat">
            <div class="pcs-stat-val">${xg.toFixed(2)}</div>
            <div class="pcs-stat-label">xG</div>
            <div class="pcs-stat-sub">Expected goals</div>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}
function cmpMetricPack(raw){
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const int = (v) => Math.max(0, Math.round(num(v)));
  const passes = int(raw.passes), passComp = int(raw.passesCompleted);
  return {
    goals: int(raw.goals),
    assists: int(raw.assists),
    shots: int(raw.shots),
    sot: int(raw.shotsOnTarget),
    tackles: int(raw.tackles),
    passes,
    passPct: PC.playerPassPct
      ? PC.playerPassPct(raw)
      : (passes > 0 ? Math.min(100, Math.max(0, Math.round((passComp / passes) * 100))) : 0),
    xg: Math.max(0, num(raw.xg)),
    rating: clamp(num(raw.rating), 0, 10),
  };
}
function gfxPlayerCompareLayer(){
  const card = state.activeOverlayTriggers?.playerCompare;
  if(!isObj(card) || card.active === false) return '';
  if(!isObj(card.home) || !isObj(card.away) || !isObj(card.home.player) || !isObj(card.away.player)) return '';
  const homeTeam = getTeam('home');
  const awayTeam = getTeam('away');
  const buildSide = (key, team) => {
    const sideObj = card[key] || {};
    const p = sideObj.player || {};
    const st = cmpMetricPack(isObj(sideObj.stats) ? sideObj.stats : {});
    const name = String(p.name || 'Player');
    const numStr = p.num != null && String(p.num).trim() !== '' ? String(p.num).trim() : '';
    const photo = String(p.photo || '').trim();
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'PC';
    const tier = st.rating >= 8 ? 'is-elite' : st.rating >= 7 ? 'is-good' : st.rating >= 6 ? 'is-solid' : 'is-low';
    return { team, player: p, name, numStr, photo, initials, pos: String(p.pos || '').trim(), st, tier };
  };
  const H = buildSide('home', homeTeam);
  const A = buildSide('away', awayTeam);
  const rows = [
    { label: 'Goals', hv: H.st.goals, av: A.st.goals, ht: String(H.st.goals), at: String(A.st.goals) },
    { label: 'Assists', hv: H.st.assists, av: A.st.assists, ht: String(H.st.assists), at: String(A.st.assists) },
    { label: 'Shots (SoT)', hv: H.st.shots, av: A.st.shots, ht: `${H.st.shots} (${H.st.sot})`, at: `${A.st.shots} (${A.st.sot})` },
    { label: 'Pass %', hv: H.st.passPct, av: A.st.passPct, ht: `${H.st.passPct}%`, at: `${A.st.passPct}%` },
    { label: 'Tackles', hv: H.st.tackles, av: A.st.tackles, ht: String(H.st.tackles), at: String(A.st.tackles) },
    { label: 'xG', hv: H.st.xg, av: A.st.xg, ht: H.st.xg.toFixed(2), at: A.st.xg.toFixed(2) },
  ].map(r => {
    const maxV = Math.max(r.hv, r.av);
    const hw = maxV > 0 ? Math.round((r.hv / maxV) * 1000) / 10 : 0;
    const aw = maxV > 0 ? Math.round((r.av / maxV) * 1000) / 10 : 0;
    return `<div class="pcmp-row">
      <div class="pcmp-val home${r.hv > r.av ? ' is-lead' : ''}">${esc(r.ht)}</div>
      <div class="pcmp-bar home"><i style="width:${hw}%;background:${esc(H.team.primary)}"></i></div>
      <div class="pcmp-label">${esc(r.label)}</div>
      <div class="pcmp-bar away"><i style="width:${aw}%;background:${esc(A.team.primary)}"></i></div>
      <div class="pcmp-val away${r.av > r.hv ? ' is-lead' : ''}">${esc(r.at)}</div>
    </div>`;
  }).join('');
  const heroHtml = (s, side) => `<div class="pcmp-player ${side}" style="--pcs-primary:${esc(s.team.primary)};--pcs-secondary:${esc(s.team.secondary)}">
    <div class="pcmp-photo-box">
      <div class="pcmp-photo-fallback"><span>${esc(s.numStr || s.initials)}</span></div>
      ${s.photo ? `<img class="pcmp-photo" src="${esc(s.photo)}" alt="${esc(s.name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
    </div>
    <div class="pcmp-p-info">
      <div class="pcmp-p-team">
        ${s.team.logoUrl ? `<img class="pcmp-crest" src="${esc(s.team.logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
        <span class="pcmp-p-code">${esc(s.team.code)}</span>
      </div>
      <div class="pcmp-p-name">${esc(s.name)}</div>
      <div class="pcmp-p-meta">
        ${s.numStr ? `<span class="pcmp-p-num">#${esc(s.numStr)}</span>` : ''}
        ${s.pos ? `<span class="pcmp-p-pos">${esc(s.pos)}</span>` : ''}
        <div class="pcs-rating ${s.tier} pcmp-p-rating"><span class="pcs-rating-label">Rating</span><span class="pcs-rating-val">${s.st.rating.toFixed(1)}</span></div>
      </div>
    </div>
  </div>`;
  const sc = state.scores || {};
  const minute = String(card.minute || '').trim();
  const exiting = !!card.exiting || overlayExiting('playerCompare');
  const style = `--pcs-primary:${esc(homeTeam.primary)};--pcs-secondary:${esc(awayTeam.primary)};--pcmp-away:${esc(awayTeam.primary)}`;
  return `<div class="gfx pcmp-overlay show${exiting ? ' exiting' : ''}" style="${style}">
    <div class="pcmp-card" data-started="${esc(card.startedAt || '')}">
      <div class="pcmp-head">
        <span class="pcmp-tag">PLAYER COMPARISON</span>
        <div class="pcmp-scoreline">
          <span class="pcmp-sb-code">${esc(homeTeam.code)}</span>
          <span class="pcmp-score">${esc(sc.home ?? 0)} - ${esc(sc.away ?? 0)}</span>
          <span class="pcmp-sb-code">${esc(awayTeam.code)}</span>
          ${minute ? `<span class="pcmp-minute">${esc(minute)}</span>` : ''}
        </div>
      </div>
      <div class="pcmp-heroes">
        ${heroHtml(H, 'home')}
        <div class="pcmp-vs"><span>VS</span></div>
        ${heroHtml(A, 'away')}
      </div>
      <div class="pcmp-rows">${rows}</div>
    </div>
  </div>`;
}

/* ---- Match analytics cards (Momentum / xG & Shot Map / Top Performers) ---- */
function anRawPlayers(side, pool){
  const s = side === 'away' ? 'away' : 'home';
  const modern = pool === 'bench' ? state[s]?.bench : state[s]?.xi;
  const legacy = pool === 'bench' ? state.bench?.[s] : state.lineups?.[s];
  const raw = Array.isArray(modern) && modern.length ? modern : (Array.isArray(legacy) ? legacy : []);
  return pool === 'xi' ? raw.slice(0, 11) : raw;
}
function anCandidateList(){
  const out = [];
  for(const side of ['home', 'away']){
    ['xi', 'bench'].forEach(pool => {
      anRawPlayers(side, pool).forEach((p, i) => out.push({ side, pool, index: i, key: `${side}:${pool}:${i}`, player: p }));
    });
  }
  return out;
}
function anDisplayPlayer(raw, stats){
  const name = String(raw?.name || 'Player');
  const numStr = jerseyNum(raw || {}, '');
  const pos = String(raw?.pos || raw?.position || '').trim();
  const photo = String(raw?.photo || raw?.img || raw?.image || '').trim();
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'PC';
  return { name, numStr, pos, photo, initials, stats: stats || PC.normalizePlayerStats(raw?.stats) };
}
function analyticsScoreline(){
  const sc = state.scores || {};
  const h = getTeam('home'), a = getTeam('away');
  return `<div class="pcmp-scoreline">
    <span class="pcmp-sb-code">${esc(h.code)}</span>
    <span class="pcmp-score">${esc(sc.home ?? 0)} - ${esc(sc.away ?? 0)}</span>
    <span class="pcmp-sb-code">${esc(a.code)}</span>
  </div>`;
}
function gfxMomentumLayer(){
  const card = state.activeOverlayTriggers?.momentum;
  if(!isObj(card) || card.active === false) return '';
  const buckets = PC.normalizeMomentumBuckets(state.analytics?.momentum?.buckets || card.buckets);
  const home = getTeam('home'), away = getTeam('away');
  const n = buckets.length;
  const maxIdx = buckets.reduce((best, v, i) => Math.abs(v) > Math.abs(buckets[best]) ? i : best, 0);
  const cols = buckets.map((v, i) => {
    const mag = Math.min(100, Math.abs(v));
    const h = mag > 0 ? Math.max(6, Math.round(mag * 0.62)) : 0;
    const isPeak = i === maxIdx && mag >= 35;
    let bar = `<div class="mom-zero"></div>`;
    if(v > 0){
      bar = `<div class="mom-bar pos${isPeak ? ' is-peak' : ''}" style="height:${h}px;background:linear-gradient(180deg,color-mix(in srgb,${esc(home.primary)} 68%,#ffffff),${esc(home.primary)})"></div>`;
    } else if(v < 0){
      bar = `<div class="mom-bar neg${isPeak ? ' is-peak' : ''}" style="height:${h}px;background:linear-gradient(0deg,color-mix(in srgb,${esc(away.primary)} 68%,#ffffff),${esc(away.primary)})"></div>`;
    }
    return `<div class="mom-col" style="${i > 0 ? '' : 'border-left:0'}">${bar}</div>`;
  }).join('');
  const ticks = [[0, "0'"], [15, "15'"], [30, "30'"], [45, 'HT'], [60, "60'"], [75, "75'"], [90, "90'"]].map(([min, label], idx, arr) => {
    const pct = (min / 90) * 100;
    const shift = idx === 0 ? '0' : (idx === arr.length - 1 ? '-100%' : '-50%');
    return `<span class="mom-tick${label === 'HT' ? ' is-ht' : ''}" style="left:${pct}%"><i></i><b style="transform:translateX(${shift})">${esc(label)}</b></span>`;
  }).join('');
  const minute = String(card.minute || '').trim();
  const style = `--mom-home:${esc(home.primary)};--mom-away:${esc(away.primary)}`;
  return `<div class="gfx pcx-strip-wrap show${card.exiting || overlayExiting('momentum') ? ' exiting' : ''}">
    <div class="mom-card" data-started="${esc(card.startedAt || '')}" style="${style}">
      <div class="mom-head">
        <div class="mom-title-group">
          <span class="mom-title">MATCH MOMENTUM</span>
          <span class="mom-legend home"><i style="background:${esc(home.primary)}"></i>${esc(home.code)} <b>Home pressure</b></span>
        </div>
        <div class="mom-head-right">
          ${minute ? `<span class="mom-minute">${esc(minute)}</span>` : ''}
          <span class="mom-legend away">${esc(away.code)} <b>Away pressure</b><i style="background:${esc(away.primary)}"></i></span>
        </div>
      </div>
      <div class="mom-chart">
        <div class="mom-baseline"></div>
        <div class="mom-cols" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${cols}</div>
      </div>
      <div class="mom-axis">${ticks}</div>
    </div>
  </div>`;
}
function shotDots(inBoxCount, outBoxCount, mirror, color){
  const inCount = Math.min(30, Math.max(0, Math.round(Number(inBoxCount) || 0)));
  const outCount = Math.min(20, Math.max(0, Math.round(Number(outBoxCount) || 0)));
  const gx = (x) => Math.max(5, Math.min(95, (mirror ? 320 - x : x) / 320 * 100));
  const gy = (y) => Math.max(8, Math.min(92, y / 150 * 100));
  const dots = [];
  for(let i = 0; i < inCount; i++){
    const r = 4 + Math.sqrt(i + 0.5) * 12.5;
    const a = i * 2.399963 + 0.4;
    const x = Math.max(170, Math.min(306, 248 + Math.cos(a) * r * 1.45));
    const y = Math.max(28, Math.min(122, 75 + Math.sin(a) * r * 0.85));
    dots.push(`<i class="xg-dot in-box" style="left:${gx(x).toFixed(2)}%;top:${gy(y).toFixed(2)}%;background:${esc(color)}"></i>`);
  }
  for(let i = 0; i < outCount; i++){
    const r = 8 + Math.sqrt(i + 0.5) * 13;
    const a = i * 2.399963 + 1.9;
    const x = Math.max(22, Math.min(154, 92 + Math.cos(a) * r * 1.35));
    const y = Math.max(24, Math.min(126, 75 + Math.sin(a) * r * 0.95));
    dots.push(`<i class="xg-dot out-box" style="left:${gx(x).toFixed(2)}%;top:${gy(y).toFixed(2)}%;border-color:${esc(color)}"></i>`);
  }
  return dots.join('');
}
function gfxXgSummaryLayer(){
  const card = state.activeOverlayTriggers?.xgSummary;
  if(!isObj(card) || card.active === false) return '';
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const fallbackSide = (s) => {
    const raw = isObj(card[s]) ? card[s] : {};
    return { xg: Math.round(num(raw.xg) * 100) / 100, bigChances: Math.round(num(raw.bigChances)), shotsInBox: Math.round(num(raw.shotsInBox)) };
  };
  const liveXg = isObj(state.analytics?.xgSummary) ? PC.normalizeAnalytics(state.analytics).xgSummary : null;
  const H = liveXg ? liveXg.home : fallbackSide('home');
  const A = liveXg ? liveXg.away : fallbackSide('away');
  const home = getTeam('home'), away = getTeam('away');
  const pack = (side, d) => {
    const goals = Math.max(0, Number(state.scores?.[side]) || 0);
    const shots = Math.max(0, Math.round(Number(state.stats?.shots?.[side]) || 0));
    const sot = Math.max(0, Math.round(Number(state.stats?.shotsOnTarget?.[side]) || 0));
    const conv = shots > 0 ? Math.min(100, Math.round((goals / shots) * 100)) : 0;
    return { ...d, goals, shots, sot, conv };
  };
  const HP = pack('home', H), AP = pack('away', A);
  const totalXg = HP.xg + AP.xg;
  const homeShare = totalXg > 0 ? Math.round((HP.xg / totalXg) * 1000) / 10 : 50;
  const awayShare = totalXg > 0 ? Math.round((100 - homeShare) * 10) / 10 : 50;
  const metricRow = (label, hv, av, ht, at) => {
    const maxV = Math.max(hv, av);
    const hw = maxV > 0 ? Math.round((hv / maxV) * 1000) / 10 : 0;
    const aw = maxV > 0 ? Math.round((av / maxV) * 1000) / 10 : 0;
    return `<div class="pcmp-row xg-row">
      <div class="pcmp-val home${hv > av ? ' is-lead' : ''}">${esc(ht)}</div>
      <div class="pcmp-bar home"><i style="width:${hw}%;background:${esc(home.primary)}"></i></div>
      <div class="pcmp-label">${esc(label)}</div>
      <div class="pcmp-bar away"><i style="width:${aw}%;background:${esc(away.primary)}"></i></div>
      <div class="pcmp-val away${av > hv ? ' is-lead' : ''}">${esc(at)}</div>
    </div>`;
  };
  const pitchSvg = (mirror) => `<svg class="xg-pitch-lines" viewBox="0 0 320 150" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.6" transform="${mirror ? 'translate(320,0) scale(-1,1)' : ''}">
      <rect x="2" y="2" width="316" height="146" rx="3"></rect>
      <line x1="2" y1="2" x2="2" y2="148" stroke="rgba(255,255,255,.55)" stroke-width="3"></line>
      <path d="M 200 20 L 318 20 L 318 130 L 200 130 Z"></path>
      <path d="M 262 50 L 318 50 L 318 100 L 262 100 Z"></path>
      <circle cx="238" cy="75" r="2.6" fill="rgba(255,255,255,.45)" stroke="none"></circle>
      <path d="M 200 52 A 46 46 0 0 0 200 98"></path>
    </g>
  </svg>`;
  const minute = String(card.minute || '').trim();
  const style = `--xg-home:${esc(home.primary)};--xg-away:${esc(away.primary)}`;
  return `<div class="gfx pcx-center-wrap show${card.exiting || overlayExiting('xgSummary') ? ' exiting' : ''}">
    <div class="xg-card" data-started="${esc(card.startedAt || '')}" style="${style}">
      <div class="pcmp-head xg-head">
        <span class="pcmp-tag">xG &amp; SHOT SUMMARY</span>
        <div class="pcmp-scoreline">
          ${analyticsScoreline().replace(/^<div class="pcmp-scoreline">|<\/div>$/g, '')}
          ${minute ? `<span class="pcmp-minute">${esc(minute)}</span>` : ''}
        </div>
      </div>
      <div class="xg-hero">
        <div class="xg-team-side home">
          <div class="xg-team-meta">
            ${home.logoUrl ? `<img class="xg-crest" src="${esc(home.logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
            <div><div class="xg-code">${esc(home.code)}</div><div class="xg-team-name">${esc(home.name)}</div></div>
          </div>
          <div class="xg-big home" style="color:${esc(home.primary)}">${HP.xg.toFixed(2)}</div>
        </div>
        <div class="xg-center-badge"><span>xG</span><small>EXPECTED GOALS</small></div>
        <div class="xg-team-side away">
          <div class="xg-team-meta away">
            <div><div class="xg-code">${esc(away.code)}</div><div class="xg-team-name">${esc(away.name)}</div></div>
            ${away.logoUrl ? `<img class="xg-crest" src="${esc(away.logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
          </div>
          <div class="xg-big away" style="color:${esc(away.primary)}">${AP.xg.toFixed(2)}</div>
        </div>
      </div>
      <div class="xg-tug" title="xG share">
        <div class="xg-tug-home" style="width:${homeShare}%;background:${esc(home.primary)}"></div>
        <div class="xg-tug-away" style="width:${awayShare}%;background:${esc(away.primary)}"></div>
      </div>
      <div class="pcmp-rows xg-metrics">
        ${metricRow('Big Chances', HP.bigChances, AP.bigChances, String(HP.bigChances), String(AP.bigChances))}
        ${metricRow('Shots in Box', HP.shotsInBox, AP.shotsInBox, String(HP.shotsInBox), String(AP.shotsInBox))}
        ${metricRow('Conversion %', HP.conv, AP.conv, `${HP.conv}%`, `${AP.conv}%`)}
      </div>
      <div class="xg-maps">
        <div class="xg-map-panel">
          <div class="xg-map-head"><span>${esc(home.code)} SHOT MAP</span><span class="xg-map-tot">Shots ${HP.shots} · SoT ${HP.sot} · ${HP.goals} ${HP.goals === 1 ? 'goal' : 'goals'}</span></div>
          <div class="xg-pitch">
            ${pitchSvg(false)}
            ${shotDots(HP.shotsInBox, Math.max(0, HP.shots - HP.shotsInBox), false, home.primary)}
          </div>
        </div>
        <div class="xg-map-panel">
          <div class="xg-map-head"><span>${esc(away.code)} SHOT MAP</span><span class="xg-map-tot">Shots ${AP.shots} · SoT ${AP.sot} · ${AP.goals} ${AP.goals === 1 ? 'goal' : 'goals'}</span></div>
          <div class="xg-pitch">
            ${pitchSvg(true)}
            ${shotDots(AP.shotsInBox, Math.max(0, AP.shots - AP.shotsInBox), true, away.primary)}
          </div>
        </div>
      </div>
      <div class="xg-foot">
        <span class="xg-legend"><i class="in"></i> Shots in box</span>
        <span class="xg-legend"><i class="out"></i> Outside box</span>
        <span class="xg-note">Indicative map from match shot totals · Conversion = goals / shots</span>
      </div>
    </div>
  </div>`;
}
function gfxTopPerformersLayer(){
  const card = state.activeOverlayTriggers?.topPerformers;
  if(!isObj(card) || card.active === false) return '';
  const cfg = isObj(state.analytics?.motm) ? PC.normalizeAnalytics(state.analytics).motm : { mode: card.mode === 'manual' ? 'manual' : 'auto', manualKeys: card.manualKeys };
  const top = PC.rankTopPerformers(anCandidateList(), cfg);
  if(!top.length) return '';
  const podium = top.length >= 3
    ? [{ item: top[1], rank: 2 }, { item: top[0], rank: 1 }, { item: top[2], rank: 3 }]
    : top.map((item, i) => ({ item, rank: i + 1 }));
  const cardsHtml = podium.map(({ item, rank }) => {
    const d = anDisplayPlayer(item.player, item.stats);
    const team = getTeam(item.side);
    const passPct = PC.playerPassPct(item.stats);
    const first = rank === 1;
    const tier = item.stats.rating >= 8 ? 'is-elite' : item.stats.rating >= 7 ? 'is-good' : item.stats.rating >= 6 ? 'is-solid' : 'is-low';
    const style = `--motm-primary:${esc(team.primary)};--motm-secondary:${esc(team.secondary)}`;
    return `<div class="motm-player rank-${rank}${first ? ' is-first' : ''}" style="${style}">
      <div class="motm-photo-wrap">
        <div class="motm-fallback"><span>${esc(d.numStr || d.initials)}</span></div>
        ${d.photo ? `<img class="motm-photo" src="${esc(d.photo)}" alt="${esc(d.name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
        <div class="motm-photo-fade"></div>
        <div class="motm-badge ${first ? 'is-mvp' : ''}">${first ? '★ MOTM' : `#${rank} PICK`}</div>
        ${team.logoUrl ? `<img class="motm-crest" src="${esc(team.logoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
      </div>
      <div class="motm-body">
        <div class="motm-team-line"><span class="motm-tcode">${esc(team.code)}</span>${d.pos ? `<span class="motm-sep">·</span><span>${esc(d.pos)}</span>` : ''}${d.numStr ? `<span class="motm-sep">·</span><span>#${esc(d.numStr)}</span>` : ''}</div>
        <div class="motm-name">${esc(d.name)}</div>
        <div class="motm-rating-row">
          <span class="motm-rating-label">Match Rating</span>
          <div class="pcs-rating ${tier} motm-rating"><span class="pcs-rating-val">${item.stats.rating.toFixed(1)}</span></div>
        </div>
        <div class="motm-mini-stats">
          <div class="motm-ms"><b>${item.stats.goals}</b><span>Goals</span></div>
          <div class="motm-ms"><b>${item.stats.assists}</b><span>Assists</span></div>
          <div class="motm-ms"><b>${passPct}%</b><span>Pass</span></div>
        </div>
      </div>
    </div>`;
  }).join('');
  const minute = String(card.minute || '').trim();
  const subLabel = top[0] && top[0].player ? `MAN OF THE MATCH · ${anDisplayPlayer(top[0].player, top[0].stats).name}` : 'TOP RATED PLAYERS';
  return `<div class="gfx pcx-center-wrap show${card.exiting || overlayExiting('topPerformers') ? ' exiting' : ''}">
    <div class="motm-card" data-started="${esc(card.startedAt || '')}">
      <div class="pcmp-head motm-head-bar">
        <div class="motm-head-left"><span class="pcmp-tag">TOP PERFORMERS</span><span class="motm-sub">${esc(subLabel)}</span></div>
        <div class="pcmp-scoreline">
          ${analyticsScoreline().replace(/^<div class="pcmp-scoreline">|<\/div>$/g, '')}
          ${minute ? `<span class="pcmp-minute">${esc(minute)}</span>` : ''}
        </div>
      </div>
      <div class="motm-podium count-${podium.length}">${cardsHtml}</div>
    </div>
  </div>`;
}
function gfxPlayerStageLayer(){
  const t = state.activeOverlayTriggers || {};
  const candidates = [
    ['playerCompare', gfxPlayerCompareLayer],
    ['playerCard', gfxPlayerCardLayer],
    ['momentum', gfxMomentumLayer],
    ['xgSummary', gfxXgSummaryLayer],
    ['topPerformers', gfxTopPerformersLayer],
  ];
  for(const [key, render] of candidates){
    if(isObj(t[key]) && t[key].active !== false){
      const html = render();
      if(html) return html;
    }
  }
  return '';
}
function buildMatchTickerItems(){
  const t = state.ticker || {};
  const items = [];
  const homeCode = abbrev('home');
  const awayCode = abbrev('away');
  const log = Array.isArray(state.eventLog) ? state.eventLog : [];
  const keyEvents = log.filter(e => e && ['goal','yellow','red','doubleYellow','sub'].includes(e.type)).slice(0, 10).reverse();
  for(const e of keyEvents){
    const sideCode = e.side === 'away' ? awayCode : homeCode;
    const pName = (e.player && (e.player.name || e.player.label)) ? String(e.player.name || e.player.label) : '';
    const min = String(e.minute || '').trim();
    const minTxt = min ? `${min}  ` : '';
    if(e.type === 'goal'){
      items.push({ text: `GOAL  ${minTxt}${sideCode}  ${pName}`.trim() });
    } else if(e.type === 'yellow'){
      items.push({ text: `YELLOW CARD  ${minTxt}${sideCode}  ${pName}`.trim() });
    } else if(e.type === 'red' || e.type === 'doubleYellow'){
      items.push({ text: `RED CARD  ${minTxt}${sideCode}  ${pName}`.trim() });
    } else if(e.type === 'sub'){
      const detail = String(e.detail || '').trim();
      items.push({ text: `SUB  ${minTxt}${sideCode}  ${pName}${detail ? `  ${detail}` : ''}`.trim() });
    }
  }
  const st = isObj(state.stats) ? state.stats : {};
  const ph = Math.round(Number(st.possession?.home ?? 50));
  const pa = Math.round(Number(st.possession?.away ?? 50));
  const sh = Number(st.shots?.home ?? 0), sa = Number(st.shots?.away ?? 0);
  const sotSrc = isObj(st.shotsOnTarget) ? st.shotsOnTarget : (isObj(st.sot) ? st.sot : {});
  const sotH = Number(sotSrc.home ?? 0), sotA = Number(sotSrc.away ?? 0);
  const ch = Number(st.corners?.home ?? 0), ca = Number(st.corners?.away ?? 0);
  items.push({ text: `POSSESSION  ${homeCode} ${ph}% - ${pa}% ${awayCode}` });
  items.push({ text: `SHOTS  ${homeCode} ${sh} - ${sa} ${awayCode}` });
  items.push({ text: `ON TARGET  ${homeCode} ${sotH} - ${sotA} ${awayCode}` });
  items.push({ text: `CORNERS  ${homeCode} ${ch} - ${ca} ${awayCode}` });
  const note = String(t.customText || '').trim();
  if(note) items.push({ text: note });
  return items.filter(it => it.text).map((it, i) => ({ ...it, id: `${i}:${it.text}` }));
}

let matchTickerItems = [];
let matchTickerIdx = 0;
let matchTickerTimer = null;
let matchTickerSig = '';

function shouldTuckMatchTicker(){
  const t = state.activeOverlayTriggers || {};
  const lowerThirdActive = !!(t.lowerThird || (isObj(state.activeOverlays?.lowerThird) && state.activeOverlays.lowerThird));
  const goalActive = !!(t.goal && !overlayExiting('goal'));
  const promoTickerActive = !!(state.ticker?.visible || state.activeOverlays?.ticker);
  return lowerThirdActive || goalActive || promoTickerActive;
}

function stopMatchTickerRotation(){
  if(matchTickerTimer){ clearInterval(matchTickerTimer); matchTickerTimer = null; }
}

function paintMatchTicker(){
  const el = document.querySelector('#layer-ticker .match-ticker-text');
  if(!el) return;
  const item = matchTickerItems[matchTickerIdx] || matchTickerItems[0];
  if(!item){ el.textContent=''; el.dataset.tid=''; return; }
  if(el.dataset.tid === item.id && el.textContent === item.text) return;
  el.textContent = item.text;
  el.dataset.tid = item.id;
  el.classList.remove('is-entering');
  // restart animation
  void el.offsetWidth;
  el.classList.add('is-entering');
}

function syncMatchTickerDom(){
  const t = state.ticker || {};
  const enabled = !!t.matchEnabled;
  const root = document.querySelector('#layer-ticker .match-ticker');
  if(!enabled || !root){ stopMatchTickerRotation(); return; }
  const items = buildMatchTickerItems();
  const sig = items.map(i=>i.text).join('||');
  if(sig !== matchTickerSig){
    matchTickerSig = sig;
    matchTickerItems = items;
    if(matchTickerIdx >= matchTickerItems.length) matchTickerIdx = 0;
  } else {
    matchTickerItems = items;
  }
  if(!matchTickerItems.length){ stopMatchTickerRotation(); paintMatchTicker(); return; }
  paintMatchTicker();
  if(!matchTickerTimer && matchTickerItems.length > 1){
    matchTickerTimer = setInterval(()=>{
      if(!matchTickerItems.length) return;
      matchTickerIdx = (matchTickerIdx + 1) % matchTickerItems.length;
      paintMatchTicker();
    }, 5500);
  } else if(matchTickerTimer && matchTickerItems.length <= 1){
    stopMatchTickerRotation();
  }
}

function gfxMatchTicker(){
  const t = state.ticker || {};
  if(!t.matchEnabled) { matchTickerSig=''; matchTickerItems=[]; matchTickerIdx=0; stopMatchTickerRotation(); return ''; }
  const tucked = shouldTuckMatchTicker();
  // stable shell (no item text) so unrelated renders don't replace/flicker
  return `<div class="match-ticker${tucked ? ' is-tucked' : ''}" aria-hidden="true">
    <div class="match-ticker-inner">
      <span class="match-ticker-label">MATCH TICKER</span>
      <span class="match-ticker-track"><span class="match-ticker-text" data-tid=""></span></span>
    </div>
  </div>`;
}

function gfxTickerLayer(){
  return `${gfxTicker()}${gfxMatchTicker()}`;
}

function gfxTicker(){
  const t=state.ticker||{};
  const show = !!(t.visible || state.activeOverlays?.ticker);
  if(!show) return '';
  const r1=String(t.row1||'').trim();
  const r2=String(t.row2||'').trim();
  const r3=String(t.row3||'').trim();
  if(!r1 && !r2 && !r3) return '';
  const scroll = t.scroll !== false;
  const chan = state.assetsConfig?.channelLogoUrl || state.eventAssets?.competitionLogo || '';
  const logoHtml = chan
    ? `<img src="${esc(chan)}" alt="Channel logo" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
    : `<span class="strip-logo-fallback">${esc(state.channelName || 'LIVE')}</span>`;
  const row3Content = scroll
    ? `<div class="strip-marquee-track">
         <span class="strip-marquee-item">${esc(r3)}  \u00A0\u2022\u00A0 ${esc(r3)}  \u00A0\u2022\u00A0</span>
         <span class="strip-marquee-item" aria-hidden="true">${esc(r3)}  \u00A0\u2022\u00A0 ${esc(r3)}  \u00A0\u2022\u00A0</span>
       </div>`
    : `<span class="strip-static">${esc(r3)}</span>`;
  return `<div class="ticker-overlay show">
    <div class="strip-shell">
      <div class="strip-logo-box">${logoHtml}</div>
      <div class="strip-rows">
        <div class="strip-row r1">${esc(r1)}</div>
        <div class="strip-row r2">${esc(r2)}</div>
        <div class="strip-row r3">${row3Content}</div>
      </div>
      <div class="sponsor-badge-slot" data-slot="ticker"></div>
    </div>
  </div>`;
}
const SC_HTML_MAX = 20000;
const SC_DATA_URL_MAX = 2000000;
if (Array.isArray(PC.SC_TYPES) && !PC.SC_TYPES.includes('html')) PC.SC_TYPES.push('html');
function normalizeStudioSceneWithHtml(scene){
  const s = normalizeStudioScene(scene);
  if(!s || !isObj(scene) || !Array.isArray(scene.elements) || !Array.isArray(s.elements)) return s;
  if(s.elements.length !== scene.elements.length) return s;
  s.elements = s.elements.map((el,i)=>{
    const src = scene.elements[i];
    if(!isObj(src)) return el;
    if(src.type === 'html' || el.type === 'html'){
      el.type = 'html';
      el.html = String(src.html ?? src.text ?? el.html ?? '').slice(0, SC_HTML_MAX);
    }
    if((el.type === 'image' || el.type === 'logo') && typeof src.url === 'string' && src.url.startsWith('data:image/')){
      el.url = src.url.slice(0, SC_DATA_URL_MAX);
    }
    return el;
  });
  return s;
}
function resolveHtmlSnippet(str, eventData = {}){
  const src = String(str ?? '');
  const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let out = '', last = 0, m;
  while ((m = re.exec(src)) !== null) {
    out += src.slice(last, m.index);
    out += esc(resolveVarToken(m[1], eventData));
    last = m.index + m[0].length;
  }
  return out + src.slice(last);
}
function htmlLayerDoc(snippet, eventData){
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;}*,*::before,*::after{box-sizing:border-box;}</style></head><body>${resolveHtmlSnippet(snippet, eventData)}</body></html>`;
}
function htmlLayerBox(snippet, eventData){
  const doc = htmlLayerDoc(snippet, eventData);
  return `<div class="sc-html-box" style="position:relative;width:100%;height:100%;overflow:hidden;"><iframe srcdoc="${esc(doc)}" sandbox="allow-scripts" scrolling="no" title="HTML layer" style="position:absolute;inset:0;width:100%;height:100%;border:0;overflow:hidden;background:transparent;pointer-events:none;"></iframe></div>`;
}
function activeSlotOverrideScene(slot){ const sc = sceneForSlot(slot); return sc ? normalizeStudioSceneWithHtml(sc) : null; }

function gfxCustomScene(scene, eventData){
  const s = normalizeStudioSceneWithHtml(scene);
  if(!s) return '';
  const w = s.canvas.width, h = s.canvas.height;
  const bg = String(s.canvas.bg || 'transparent');
  const ev = isObj(eventData) ? eventData : getEventData();
  const els = [...(s.elements || [])].sort((a,b)=>(a.z||0)-(b.z||0)).map((e)=>{
    if(e.hidden) return '';
    const text = resolveTemplateVars(e.text || '', ev);
    let inner = '';
    if(e.type === 'html'){
      inner = htmlLayerBox(e.html || '', ev);
    } else if(e.type === 'image' || e.type === 'logo'){
      inner = e.url ? `<img src="${esc(e.url)}" alt="" style="width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : '';
    } else if(e.type === 'rect' || e.type === 'shape' || e.type === 'line'){
      inner = '';
    } else {
      const flex = e.textAlign === 'center' ? 'center' : (e.textAlign === 'right' ? 'flex-end' : 'flex-start');
      const hasClock = /\{\{\s*clock\s*\}\}/i.test(e.text || '');
      const clockAttr = hasClock ? ` data-sc-clock="${esc(e.text)}"` : '';
      inner = `<div class="sc-el-body" style="justify-content:${flex}"${clockAttr}>${text}</div>`;
    }
    const anim = (e.anim && e.anim !== 'none') ? ` anim-${esc(e.anim)}` : '';
    const style = [
      `left: ${e.x}px`, `top: ${e.y}px`, `width: ${e.w}px`, `height: ${e.h}px`, `z-index: ${e.z}`,
      `opacity:${e.opacity}`, `border-radius:${e.radius}px`, `background:${esc(e.bg)}`,
      `color:${esc(e.color)}`, `font-size:${e.fontSize}px`, `font-weight:${e.fontWeight}`, `text-align:${e.textAlign}`,
      e.borderWidth > 0 ? `border:${e.borderWidth}px solid ${esc(e.borderColor)}` : '',
      e.shadow ? 'box-shadow:0 8px 24px rgba(0,0,0,.35)' : ''
    ].filter(Boolean).join(';');
    return `<div class="sc-el type-${esc(e.type)}${anim}" style="${style}">${inner}</div>`;
  }).join('');
  return `<div class="studio-scene" style="width: ${w}px; height: ${h}px; position: relative; overflow: hidden; background:${esc(bg)};">${els}</div>`;
}
function activeStudioSceneResolved(){
  const raw = state.activeStudioScene;
  if(!raw) return null;
  return normalizeStudioSceneWithHtml(typeof raw === 'string' ? findSceneById(raw) : raw);
}
function studioAnchorStyle(anchor, w, h){
  const halfX = `calc((100% - ${w}px) / 2)`;
  const halfY = `calc((100% - ${h}px) / 2)`;
  switch(SC_ANCHORS.includes(anchor) ? anchor : 'center'){
    case 'top-left': return 'left:0;top:0;';
    case 'top-center': return `left:${halfX};top:0;`;
    case 'top-right': return 'right:0;top:0;';
    case 'bottom-left': return 'left:0;bottom:0;';
    case 'bottom-center': return `left:${halfX};bottom:0;`;
    case 'bottom-right': return 'right:0;bottom:0;';
    default: return `left:${halfX};top:${halfY};`;
  }
}
function gfxStudioLayer(){
  const s = activeStudioSceneResolved();
  if(!s) return '';
  const w = s.canvas.width, h = s.canvas.height;
  return `<div class="studio-scene-holder" style="position:absolute;${studioAnchorStyle(s.canvas.anchor,w,h)}width:${w}px;height:${h}px;">${gfxCustomScene(s, {})}</div>`;
}

function renderObs(){
  applySkin();
  if(!$('#obs-root')) return;
  const t = state.activeOverlayTriggers || {};
  const scorebugScene = activeSlotOverrideScene('scorebug');
  setGfxLayer('scorebug','#layer-scorebug', scorebugScene ? gfxCustomScene(scorebugScene, {}) : gfxScorebug());
  setGfxLayer('channelbug','#layer-channelbug',gfxChannelBugLayer());

  const goalScene = (!overlayExiting('goal') && t.goal) ? activeSlotOverrideScene('goal') : null;
  const cardScene = (!overlayExiting('card') && t.card) ? activeSlotOverrideScene('card') : null;
  const subScene  = (!overlayExiting('substitution') && t.substitution) ? activeSlotOverrideScene('sub') : null;
  let eventHtml = '';
  if (goalScene && t.goal) eventHtml = gfxCustomScene(goalScene, { ...(t.goal||{}), type:'goal' });
  else if (cardScene && t.card) eventHtml = gfxCustomScene(cardScene, { ...(t.card||{}), type:'card' });
  else if (subScene && t.substitution) eventHtml = gfxCustomScene(subScene, { ...(t.substitution||{}), type:'sub' });
  else eventHtml = gfxEvent();
  setGfxLayer('event','#layer-event', eventHtml);

  setGfxLayer('replay','#layer-replay',gfxReplayLayer());
  setGfxLayer('wipe','#layer-wipe',gfxWipeLayer());

  const gridGraphicHtml = gfxGridLayer();
  const studioHtml = gfxStudioLayer();
  setGfxLayer('grid','#layer-grid', gridGraphicHtml + studioHtml);

  setGfxLayer('pens','#layer-pens',(state.penalties?.visible || state.activeOverlayTriggers?.penalties) ? gfxPenalties() : '');
  const scCfg = state.activeOverlayTriggers?.lineupShowcase;
  const lineupHtml = (state.lineupDisplayMode === 'showcase' && scCfg?.active && lineupViewResolved() !== 'both')
    ? gfxLineupShowcase(scCfg)
    : gfxLineup();
  setGfxLayer('lineup', '#layer-lineup', lineupHtml);

  const playerStageHtml = gfxPlayerStageLayer();
  const statsScene = activeSlotOverrideScene('stats');
  const statsActive = !!state.activeOverlayTriggers?.stats && !playerStageHtml;
  setGfxLayer('stats','#layer-stats', statsActive ? (statsScene ? gfxCustomScene(statsScene, { type:'stats' }) : gfxStats()) : '');

  const ltScene = activeSlotOverrideScene('lowerThird');
  const ltOverlay = state.activeOverlayTriggers?.lowerThird || (isObj(state.activeOverlays?.lowerThird)?state.activeOverlays.lowerThird:null);
  const ltHtml = (ltOverlay && ltScene) ? gfxCustomScene(ltScene, { ...(ltOverlay||{}), type:'lowerThird' }) : gfxLowerThirdLayer();
  setGfxLayer('lowerthird','#layer-lowerthird', ltHtml);

  setGfxLayer('player','#layer-player', playerStageHtml);
  setGfxLayer('sponsor','#layer-sponsor',gfxSponsorBug());
  setGfxLayer('sponsorbug','#layer-sponsorbug',gfxSponsorBadgeLayer());
  setGfxLayer('ticker','#layer-ticker',gfxTickerLayer());
  syncMatchTickerDom();
  syncSponsorRotation(sponsorRotationConfig());
  paintSponsorBadges();
  maybePlaySfxForOverlay();
  scaleObs();
}

let _sfxCtx = null;
function sfxCtx(){
  if(_sfxCtx) return _sfxCtx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if(!Ctx) return null;
  _sfxCtx = new Ctx();
  return _sfxCtx;
}
function playStinger(type){
  if(!IS_OBS) return;
  const sfx = state.sfx || {};
  if(sfx.enabled !== true) return; // muted/off by default
  const vol = Math.max(0, Math.min(1, Number(sfx.volume ?? 0.5)));
  if(vol <= 0) return;
  const ctx = sfxCtx(); if(!ctx) return;
  try { if(ctx.state === 'suspended') ctx.resume().catch(()=>{}); } catch {}
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.connect(ctx.destination);
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(vol, now + 0.015);
  master.gain.setValueAtTime(vol, now + 0.55);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);

  const tone = (freq, start, dur, wave='sine', level=1, slideTo=null) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, now + start);
    if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + start + dur);
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, vol * level), now + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    o.connect(g); g.connect(master);
    o.start(now + start);
    o.stop(now + start + dur + 0.03);
  };

  const noiseWhoosh = (start, dur, level=0.35) => {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for(let i=0;i<bufferSize;i++) data[i] = (Math.random()*2-1);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(500, now + start);
    filter.frequency.exponentialRampToValueAtTime(3200, now + start + dur * 0.55);
    filter.frequency.exponentialRampToValueAtTime(700, now + start + dur);
    filter.Q.setValueAtTime(0.8, now + start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, vol * level), now + start + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start(now + start);
    src.stop(now + start + dur + 0.03);
  };

  if(type === 'goal'){
    // Short, punchy rising broadcast chord/swell (~0.65s)
    tone(220, 0.00, 0.62, 'sawtooth', 0.18, 330);
    tone(440, 0.00, 0.60, 'triangle', 0.28, 660);
    tone(554.37, 0.04, 0.56, 'sine', 0.22, 740);
    tone(659.25, 0.06, 0.54, 'sine', 0.20, 880);
    tone(880, 0.10, 0.45, 'sine', 0.12, 1320);
  } else if(type === 'card'){
    // Crisp low-mid alert tone (~0.25s)
    tone(280, 0.00, 0.22, 'square', 0.16, 220);
    tone(560, 0.00, 0.18, 'triangle', 0.18);
    tone(840, 0.02, 0.12, 'sine', 0.08);
  } else if(type === 'sub'){
    // Subtle two-note chime (~0.3s)
    tone(660, 0.00, 0.18, 'sine', 0.22);
    tone(990, 0.10, 0.20, 'sine', 0.20);
  } else if(type === 'wipe'){
    // Filtered noise whoosh sweep (~0.5s)
    noiseWhoosh(0.00, 0.50, 0.34);
    tone(180, 0.00, 0.20, 'triangle', 0.06, 120);
  }
}
// Backward-compatible alias for any existing callers.
function playSfx(kind){
  const map = { goal:'goal', yellow:'card', red:'card', doubleYellow:'card', card:'card', offside:'card', sub:'sub', substitution:'sub', wipe:'wipe', replay:'wipe', liveWipe:'wipe', highlightWipe:'wipe' };
  playStinger(map[kind] || 'card');
}

function getEventData(){
  if (isObj(window.__studioEventData)) return window.__studioEventData;
  const t = state.activeOverlayTriggers || {};
  return isObj(state.lastEvent) ? state.lastEvent : (t.goal || t.card || t.substitution || t.lowerThird || {});
}
function resolveTemplateVars(str, eventData = {}){
  const src = String(str ?? '');
  const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let out = '', last = 0, m;
  while ((m = re.exec(src)) !== null) {
    out += esc(src.slice(last, m.index));
    out += esc(resolveVarToken(m[1], eventData));
    last = m.index + m[0].length;
  }
  return out + esc(src.slice(last));
}
function resolveVarToken(key, eventData){
  const k = String(key || '').trim();
  const lk = k.toLowerCase();
  const cv = isObj(state.customVars) ? state.customVars : {};
  const home = getTeam('home') || {};
  const away = getTeam('away') || {};
  const ev = isObj(eventData) ? eventData : {};
  if (lk === 'clock') return fmtClock(getLiveClockSec());
  if (lk === 'period') return state.period || '';
  if (lk === 'home.name') return home.name || state.teamNames?.home || 'HOME';
  if (lk === 'away.name') return away.name || state.teamNames?.away || 'AWAY';
  if (lk === 'home.code' || lk === 'home.abbr') return home.code || abbrev('home');
  if (lk === 'away.code' || lk === 'away.abbr') return away.code || abbrev('away');
  if (lk === 'scores.home' || lk === 'score.home') return state.scores?.home ?? 0;
  if (lk === 'scores.away' || lk === 'score.away') return state.scores?.away ?? 0;
  if (lk === 'event.player') return ev.player?.name || ev.name || ev.scorer?.name || '';
  if (lk === 'event.minute') return ev.minute || minuteNow();
  if (lk === 'event.reason' || lk === 'event.detail') return ev.reason || ev.detail || ev.note || '';
  if (lk === 'event.type') return ev.type || ev.overlay || '';
  if (lk.startsWith('custom.')) {
    const name = lk.slice(7);
    for (const [ck, cvv] of Object.entries(cv)) if (String(ck).toLowerCase() === name) return cvv;
    return '';
  }
  if (lk.startsWith('event.')) {
    const name = k.slice(6);
    const v = ev[name]; return (v == null || isObj(v)) ? '' : v;
  }
  for (const [ck, cvv] of Object.entries(cv)) if (String(ck).toLowerCase() === lk) return cvv;
  return '';
}
function resolveBinding(text, eventData){ return resolveTemplateVars(text, eventData || getEventData()); }
function bindingValue(key){ return resolveVarToken(key, getEventData()); }
function studioScenes(){ return Array.isArray(state.studioScenes) ? state.studioScenes : []; }
function findSceneById(id){
  if (!id) return null;
  return studioScenes().find(s => s.id === id) || null;
}
function sceneForSlot(slot){
  const ov = isObj(state.slotOverrides) ? state.slotOverrides : {};
  const id = ov[slot];
  if (!id) return null;
  return findSceneById(id);
}

  document.documentElement.classList.add('is-obs');
  document.body.classList.add('is-obs', 'live-output');
  onSkinChange(() => {
    for (const k of Object.keys(layerHtml)) delete layerHtml[k];
    ['scorebug','channelbug','event','replay','wipe','grid','pens','lineup','stats','lowerthird','player','sponsor','sponsorbug','ticker'].forEach(name => {
      const id = name==='scorebug'?'#layer-scorebug' : name==='channelbug'?'#layer-channelbug' : name==='event'?'#layer-event' : name==='replay'?'#layer-replay' : name==='wipe'?'#layer-wipe' : name==='grid'?'#layer-grid' : name==='pens'?'#layer-pens' : name==='lineup'?'#layer-lineup' : name==='stats'?'#layer-stats' : name==='lowerthird'?'#layer-lowerthird' : name==='player'?'#layer-player' : name==='sponsor'?'#layer-sponsor' : name==='sponsorbug'?'#layer-sponsorbug' : '#layer-ticker';
      const el = $(id); if (el) el.innerHTML = '';
    });
  });
  PC.setRender(renderObs);
  PC.setClockHook((sec, text) => {
    $$('.starting-soon-slate .ss-time[data-target]').forEach(el => {
      const target = Number(el.dataset.target || 0);
      if(!target) return;
      const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      const nextText = remaining <= 0 ? 'STARTING NOW' : `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
      if(el.textContent !== nextText) el.textContent = nextText;
    });
    $$('#layer-grid [data-sc-clock]').forEach(el => {
      const html = resolveBinding(el.dataset.scClock || '');
      if (el.innerHTML !== html) el.innerHTML = html;
    });
    const meta = $('#layer-scorebug .sb-meta');
    if (meta) {
      const period = String(state.period || '').toUpperCase();
      const inAdded = !!state.clockRunning && ((period === '1ST' && sec >= 45 * 60) || (period === '2ND' && sec >= 90 * 60));
      meta.classList.toggle('added-phase', inAdded);
    }
  });
  PC.hydrateForPage();
  PC.registerServiceWorker();
  window.addEventListener('resize', scaleObs);
})();
