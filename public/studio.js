/* PitchCast Pro — Studio page (Figma-style Visual CMS).
 * Extracted from index.html. Uses window.PitchCast (shared.js) for state/sync/clock.
 * Draft-only: edits live in studioDraft until "Show on OBS" (or Save/slot override actions).
 */
(function () {
  'use strict';
  const PC = window.PitchCast;
  const {
    $, $$, esc, fmtClock, isObj, hasOwn, clamp, scNum,
    getTeam, abbrev, channelLogoUrl, getLiveClockSec,
    normalizeStudioScene, normalizeCustomVars, normalizeCustomLabels, normalizeSlotOverrides,
    makeSceneId, sync, toast, defaultState,
    setRender, hydrateForPage, startClockLoop,
  } = PC;
  Object.defineProperty(globalThis, 'state', { configurable: true, get: () => PC.state, set: (v) => { PC.state = v; } });

  // Standalone studio page: no director tab gating.
  const IS_OBS = false;
  const IS_PHONE = false;
  function minuteNow(){ return `${Math.floor((Number(state.clockSeconds)||0)/60)+1}'`; }
  // (legacy template/asset-library helpers removed: no matching DOM/callers in studio page)

/* ============================================================
   VISUAL CMS — FIGMA-STYLE STUDIO (pixel-locked 1920x1080 JSON canvas).
   Edits live in local draft (studioDraft) and NEVER go to OBS
   until "Show on OBS" is clicked (or saved + assigned to a slot).
   ============================================================ */
const SC_TYPES = ['heading','text','score','image','shape','ticker','rect','title','badge','logo','line','html'];
const SC_HTML_MAX = 20000;
const SC_DATA_URL_MAX = 2000000;
if (Array.isArray(PC.SC_TYPES) && !PC.SC_TYPES.includes('html')) PC.SC_TYPES.push('html');
const SC_ANIMS = ['none','fade','slide-up','slide-left','slide-right','slide-down','pop','zoom','flip'];
const SC_ANCHORS = ['center','top-left','top-center','top-right','bottom-left','bottom-center','bottom-right'];
const SLOT_OVERRIDE_KEYS = ['scorebug','goal','card','sub','lowerThird','stats'];
const SLOT_LABELS = { scorebug:'Scorebug', goal:'Goal Graphic', card:'Yellow / Red Card', sub:'Substitution', lowerThird:'Lower Third', stats:'Stats Card' };
const ANIM_LABELS = { none:'None', fade:'Fade', 'slide-left':'Slide Left', 'slide-right':'Slide Right', 'slide-up':'Slide Up', 'slide-down':'Slide Down', pop:'Pop / Zoom', zoom:'Pop / Zoom', flip:'Flip' };
const DUR_PRESETS = [
  { label:'Fast (0.3s)', ms:300 },
  { label:'Normal (0.5s)', ms:500 },
  { label:'Smooth (0.8s)', ms:800 },
  { label:'Dramatic (1.2s)', ms:1200 },
];
const FG_TOOLS = { v:'v', r:'r', t:'t', i:'i', l:'l', b:'b', h:'h' };
const FG_HOTKEY_GUARD = 'input, textarea, select, [contenteditable="true"]';
const FG_BINDING_CHIPS = [
  { label:'Home Name', token:'{{home.name}}' },
  { label:'Away Name', token:'{{away.name}}' },
  { label:'Home Score', token:'{{scores.home}}' },
  { label:'Away Score', token:'{{scores.away}}' },
  { label:'Clock', token:'{{clock}}' },
  { label:'Period', token:'{{period}}' },
  { label:'Player Name', token:'{{event.player}}' },
  { label:'Jersey #', token:'{{event.number}}' },
  { label:'Minute', token:'{{event.minute}}' },
  { label:'Custom Field', token:'{{custom.*}}' },
];
let ggDraft = { id:'', name:'Studio scene', canvas:{ width:1920, height:1080, bg:'transparent', anchor:'center' }, elements:[] };
let studioDraft = ggDraft; // required draft-only scene state (never synced until explicit Show/Save)
let ggSelected = null;
let fgTool = 'v';
let scIsDragging = false;   // drag-lock flag: WS updates never snap elements back mid-drag
let scDrag = null;
let scDraw = null;
let scSnap = false;
let scZoom = 1;
let scZoomMode = 'fit'; // 'fit' | 'manual'
let scPan = { x: 0, y: 0 };
let scSpaceDown = false;
let scPanning = null;
let fgSideTab = 'layers';
let fgTreeDragIdx = null;
let studioHistory = [];
let studioHistoryIndex = -1;
const STUDIO_HISTORY_MAX = 30;
let cvDraft = null;
let cvDraftKey = '';

function studioToast(msg){
  let el = $('#fg-toast');
  if(!el){ el = document.createElement('div'); el.id='fg-toast'; el.className='fg-toast'; document.body.appendChild(el); }
  el.textContent = String(msg||'');
  el.classList.add('show');
  clearTimeout(studioToast._t);
  studioToast._t = setTimeout(()=>el.classList.remove('show'), 1800);
}

function sanitizePastedHtml(html){
  return String(html || '')
    .replace(/<script[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script[^>]*\/?\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src|action|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '$1="#"');
}

function addHtmlSnippetLayer(snippet, name){
  const clean = sanitizePastedHtml(snippet).trim().slice(0, SC_HTML_MAX);
  if(!clean) return false;
  const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
  // Auto-fit to artboard so the user sees it immediately; they can resize after.
  addSceneElement('html', {
    name: String(name || 'Stitch / HTML Design').slice(0, 60),
    html: clean,
    x: 0, y: 0, w: cw, h: ch,
    bg: 'transparent', anim: 'fade', animDur: 500,
  });
  return true;
}

function looksLikeHtmlSnippet(text){
  const t = String(text || '').trim();
  if (!t) return false;
  if (/<svg\b[\s\S]*<\/svg>/i.test(t)) return false; // SVG handled separately
  return /<(div|section|article|header|footer|main|aside|nav|span|p|h[1-6]|img|figure|button|a|ul|ol|li|table|style|link|canvas|iframe|html|body|!doctype)\b/i.test(t);
}

function openPasteDesignModal(prefill=''){
  const modal = $('#fg-paste-modal');
  const input = $('#fg-paste-input');
  const status = $('#fg-paste-status');
  if (status) status.textContent = '';
  if (input) { input.value = String(prefill || ''); }
  modal?.classList.add('show');
  modal?.setAttribute('aria-hidden','false');
  setTimeout(() => input?.focus(), 30);
}
function closePasteDesignModal(){
  const modal = $('#fg-paste-modal');
  modal?.classList.remove('show');
  modal?.setAttribute('aria-hidden','true');
  const status = $('#fg-paste-status'); if (status) status.textContent = '';
}

async function importPastedDesignText(raw){
  const text = String(raw || '').trim();
  const status = $('#fg-paste-status');
  if(!text){ if(status) status.textContent = 'Paste an SVG, image, image URL, or HTML/CSS snippet first.'; return false; }

  // 1) SVG (Figma "Copy as SVG")
  const svgMatch = text.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (svgMatch) {
    const svg = sanitizeSvgMarkup(svgMatch[0]);
    if (!/<svg\b[\s\S]*<\/svg>/i.test(svg)) { if(status) status.textContent = 'Could not read that SVG.'; return false; }
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    addCenteredImageLayer(url, svgNaturalSize(svg), 'Figma SVG');
    studioToast('Imported Figma SVG as an image layer');
    if (status) status.textContent = 'SVG imported as a crisp, resizable image layer.';
    return true;
  }

  // 2) Image/data URL
  const dataImg = text.match(/data:image\/[a-z0-9.+-]+;[^\s"'<>]+/i);
  const urlMatch = text.match(PASTED_IMAGE_URL_RE);
  const imgUrl = dataImg ? dataImg[0] : (urlMatch ? urlMatch[0].replace(/&amp;/g,'&') : '');
  if (imgUrl) {
    const dims = await imageNaturalSize(imgUrl);
    const name = imgUrl.startsWith('data:') ? 'Pasted image' : (decodeURIComponent((imgUrl.split('/').pop() || 'Image URL').split('?')[0]).replace(/\.[^.]+$/, '').slice(0, 60) || 'Image URL');
    addCenteredImageLayer(imgUrl, dims, name);
    studioToast(`Imported image: ${name}`);
    if (status) status.textContent = 'Image imported as a resizable layer.';
    return true;
  }

  // 3) HTML/CSS snippet (Google Stitch / Figma-to-code / generic)
  if (looksLikeHtmlSnippet(text)) {
    const ok = addHtmlSnippetLayer(text, 'Stitch / HTML Design');
    if (ok) {
      studioToast('Imported HTML/CSS design as a sandboxed layer');
      if (status) status.textContent = 'HTML/CSS imported as a sandboxed layer that auto-fits the artboard.';
      return true;
    }
  }

  if (status) status.textContent = 'Did not recognize that. Paste Figma SVG, an image, or an HTML/CSS snippet.';
  return false;
}

async function importPastedDesignFile(file){
  if(!file) return false;
  const status = $('#fg-paste-status');
  const name = (file.name || 'pasted-image').replace(/\.[^.]+$/, '').slice(0, 60) || 'Pasted image';
  const type = String(file.type || '').toLowerCase();

  // SVG file
  if (type.includes('svg') || /\.svg$/i.test(file.name||'')) {
    try {
      const svg = sanitizeSvgMarkup(await file.text());
      if (!/<svg\b[\s\S]*<\/svg>/i.test(svg)) throw new Error('Invalid SVG');
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      addCenteredImageLayer(url, svgNaturalSize(svg), name || 'Figma SVG');
      studioToast('Imported SVG design');
      if (status) status.textContent = 'SVG imported as a crisp, resizable image layer.';
      return true;
    } catch (err) {
      if (status) status.textContent = 'Could not import that SVG file.';
      return false;
    }
  }

  // Raster image: upload to /api/assets, fallback to data URL
  let url = '';
  try {
    const fd = new FormData();
    fd.append('file', file, file.name || 'pasted-image.png');
    const r = await fetch('/api/assets', { method:'POST', body:fd });
    const data = await r.json().catch(() => null);
    url = (r.ok && (data?.asset?.url || data?.url)) || '';
  } catch (_) {}
  let measureUrl = '';
  if (!url) {
    try { url = await fileToDataUrl(file); } catch (_) {}
  } else if (typeof URL.createObjectURL === 'function') {
    measureUrl = URL.createObjectURL(file);
  }
  if (!url) { if (status) status.textContent = 'Image import failed.'; return false; }
  const dims = await imageNaturalSize(measureUrl || url);
  if (measureUrl) URL.revokeObjectURL?.(measureUrl);
  addCenteredImageLayer(url, dims, name);
  studioToast(`Imported image: ${name}`);
  if (status) status.textContent = 'Image imported as a resizable layer.';
  return true;
}
function studioScenes(){ return Array.isArray(state.studioScenes) ? state.studioScenes : []; }
function normalizeStudioSceneWithHtml(scene){
  const s = normalizeStudioScene(scene);
  if (!s || !isObj(scene) || !Array.isArray(scene.elements) || !Array.isArray(s.elements)) return s;
  if (s.elements.length !== scene.elements.length) return s;
  s.elements = s.elements.map((el, i) => {
    const src = scene.elements[i];
    if (!isObj(src)) return el;
    if (src.type === 'html' || el.type === 'html') {
      el.type = 'html';
      el.html = String(src.html ?? src.text ?? el.html ?? '').slice(0, SC_HTML_MAX);
    }
    if ((el.type === 'image' || el.type === 'logo') && typeof src.url === 'string' && src.url.startsWith('data:image/')) {
      el.url = src.url.slice(0, SC_DATA_URL_MAX);
    }
    return el;
  });
  return s;
}
function normalizeSceneElement(el, i){
  const raw = isObj(el) ? el : {};
  const num = (v, fb) => Number.isFinite(Number(v)) ? Number(v) : fb;
  const legacyPct = [raw.x,raw.y,raw.w,raw.h].every(v => num(v,0) >= 0 && num(v,0) <= 100) && num(raw.w,0) > 0 && num(raw.w,0) <= 100;
  const x = legacyPct ? Math.round(num(raw.x,0) * 19.2) : Math.round(num(raw.x, 100));
  const y = legacyPct ? Math.round(num(raw.y,0) * 10.8) : Math.round(num(raw.y, 100));
  const w = legacyPct ? Math.round(num(raw.w,20) * 19.2) : Math.round(num(raw.w, 320));
  const h = legacyPct ? Math.round(num(raw.h,12) * 10.8) : Math.round(num(raw.h, 80));
  const opacityRaw = num(raw.opacity, 1);
  const opacity = opacityRaw > 1 ? Math.max(0, Math.min(1, opacityRaw/100)) : Math.max(0, Math.min(1, opacityRaw));
  const type = SC_TYPES.includes(raw.type) ? raw.type : 'text';
  return {
    id: String(raw.id || `el_${i+1}`).slice(0,80),
    name: String(raw.name || raw.label || `Layer ${i+1}`).slice(0,60),
    type,
    x: Math.max(0, Math.min(1920, x)),
    y: Math.max(0, Math.min(1080, y)),
    w: Math.max(4, Math.min(1920, w)),
    h: Math.max(2, Math.min(1080, h)),
    z: Math.max(0, Math.min(999, Math.floor(num(raw.z, i+1)))),
    hidden: !!raw.hidden,
    locked: !!raw.locked,
    opacity,
    text: String(raw.text ?? raw.content ?? raw.label ?? '').slice(0,400),
    html: type === 'html' ? String(raw.html ?? raw.text ?? raw.content ?? '').slice(0, SC_HTML_MAX) : '',
    url: String(raw.url || '').slice(0, String(raw.url || '').startsWith('data:') ? SC_DATA_URL_MAX : 1000),
    bg: String(raw.bg || 'transparent').slice(0,60),
    color: String(raw.color || '#ffffff').slice(0,60),
    fontSize: Math.max(8, Math.min(240, Math.round(num(raw.fontSize, 32)))),
    fontWeight: Math.max(100, Math.min(900, Math.round(num(raw.fontWeight, 700)))),
    textAlign: ['left','center','right'].includes(raw.textAlign) ? raw.textAlign : 'left',
    radius: Math.max(0, Math.min(200, Math.round(num(raw.radius, 0)))),
    borderWidth: Math.max(0, Math.min(40, Math.round(num(raw.borderWidth, 0)))),
    borderColor: String(raw.borderColor || '#38bdf8').slice(0,60),
    shadow: !!raw.shadow,
    anim: SC_ANIMS.includes(raw.anim) ? raw.anim : 'fade',
    animDur: Math.max(100, Math.min(5000, Math.round(num(raw.animDur ?? raw.animDuration ?? 500, 500)))),
  };
}

/* ---- Safe {{...}} template resolver (values esc()'d, never raw HTML) ---- */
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
/* HTML embed bindings: keep snippet markup raw, escape only substituted values. */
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
function htmlLayerBox(snippet, eventData, editor){
  const doc = htmlLayerDoc(snippet, eventData);
  const pe = editor ? 'pointer-events:none;' : '';
  return `<div class="sc-html-box" style="position:relative;width:100%;height:100%;overflow:hidden;${pe}"><iframe srcdoc="${esc(doc)}" sandbox="allow-scripts" scrolling="no" title="HTML layer" style="position:absolute;inset:0;width:100%;height:100%;border:0;overflow:hidden;background:transparent;${pe}"></iframe></div>`;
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
// Back-compat alias
function resolveBinding(text, eventData){ return resolveTemplateVars(text, eventData || getEventData()); }
function bindingValue(key){ return resolveVarToken(key, getEventData()); }

function slotLabel(key){
  const labels = isObj(state.customLabels) ? state.customLabels : {};
  const def = { scorebug:'Scorebug', goal:'Goal', card:'Card', sub:'Sub', lowerThird:'Lower Third', stats:'Stats' };
  return (labels[key] && String(labels[key]).trim()) ? String(labels[key]).trim() : (def[key] || key);
}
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

function ggFormToDraft(){
  const name = $('#sc-name'); if (name) ggDraft.name = name.value.trim() || 'Studio scene';
  const w = $('#sc-cw'); const h = $('#sc-ch');
  ggDraft.canvas = ggDraft.canvas || { width:1920, height:1080, bg:'transparent', anchor:'center' };
  if (w) ggDraft.canvas.width = scNum(w.value, 1920, 100, 1920);
  if (h) ggDraft.canvas.height = scNum(h.value, 1080, 60, 1080);
  const bg = $('#sc-bg'); if (bg) ggDraft.canvas.bg = bg.value || 'transparent';
  const anchor = $('#sc-anchor'); if (anchor) ggDraft.canvas.anchor = anchor.value || 'center';
  ggDraft.canvas.width = scNum(ggDraft.canvas.width, 1920, 100, 1920);
  ggDraft.canvas.height = scNum(ggDraft.canvas.height, 1080, 60, 1080);
}

function studioCloneDraft(d){ return JSON.parse(JSON.stringify(normalizeStudioSceneWithHtml(d || ggDraft))); }
function studioHistorySnapshot(){
  const snap = studioCloneDraft(ggDraft);
  const last = studioHistory[studioHistoryIndex];
  const s = JSON.stringify(snap);
  if (last && JSON.stringify(last) === s) return;
  studioHistory = studioHistory.slice(0, studioHistoryIndex + 1);
  studioHistory.push(snap);
  if (studioHistory.length > STUDIO_HISTORY_MAX) studioHistory.shift();
  studioHistoryIndex = studioHistory.length - 1;
  updateStudioHistoryButtons();
}
function resetStudioHistory(){
  studioHistory = [studioCloneDraft(ggDraft)];
  studioHistoryIndex = 0;
  updateStudioHistoryButtons();
}
function updateStudioHistoryButtons(){
  const u = $('#sc-undo'), r = $('#sc-redo');
  if (u) u.disabled = studioHistoryIndex <= 0;
  if (r) r.disabled = studioHistoryIndex >= studioHistory.length - 1;
}
function undoScene(){
  if (studioHistoryIndex <= 0) return;
  studioHistoryIndex -= 1;
  loadSceneDraft(studioCloneDraft(studioHistory[studioHistoryIndex]), false, { keepHistory:true, skipFit:true });
  updateStudioHistoryButtons();
}
function redoScene(){
  if (studioHistoryIndex >= studioHistory.length - 1) return;
  studioHistoryIndex += 1;
  loadSceneDraft(studioCloneDraft(studioHistory[studioHistoryIndex]), false, { keepHistory:true, skipFit:true });
  updateStudioHistoryButtons();
}
function studioUndo(){ return undoScene(); }
function studioRedo(){ return redoScene(); }

function currentCanvasOffset(scale, cw, ch, vp){
  if (scZoomMode === 'fit') {
    return { x: Math.max(24, (vp.clientWidth - cw * scale) / 2), y: Math.max(24, (vp.clientHeight - ch * scale) / 2) };
  }
  return { x: scPan.x, y: scPan.y };
}
function fitScenePreview(forceFit = false){
  const vp = $('#sc-viewport'), canvas = $('#sc-canvas'), wrap = $('#sc-canvas-wrap');
  if (!vp || !canvas || !wrap) return;
  const cw = (ggDraft.canvas?.width) || 1920;
  const ch = (ggDraft.canvas?.height) || 1080;
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  wrap.style.width = cw + 'px'; wrap.style.height = ch + 'px';
  const availW = Math.max(200, (vp.clientWidth || 800) - 96);
  const availH = Math.max(160, (vp.clientHeight || 420) - 96);
  const fit = Math.min(availW / cw, availH / ch, 2);
  if (forceFit || scZoomMode === 'fit') {
    scZoom = fit; scZoomMode = 'fit'; scPan = { x: 0, y: 0 };
  }
  const scale = Math.max(0.1, Math.min(4, scZoom));
  canvas.style.transformOrigin = 'top left';
  canvas.style.transform = `scale(${scale})`;
  canvas.dataset.scale = String(scale);
  const off = currentCanvasOffset(scale, cw, ch, vp);
  wrap.style.transform = `translate(${Math.round(off.x)}px, ${Math.round(off.y)}px)`;
  wrap.dataset.offX = String(Math.round(off.x));
  wrap.dataset.offY = String(Math.round(off.y));
  updateZoomUi();
  updateStudioStatusBar();
}
function scCanvasScale(){
  const canvas = $('#sc-canvas');
  return Math.max(0.05, Number(canvas?.dataset?.scale || scZoom || 0.5));
}
function setStudioZoom(next, opts = {}){
  scZoom = scNum(next, 1, 0.1, 4);
  scZoomMode = 'manual';
  fitScenePreview(false);
}
function zoomStudioBy(factor, anchorEvent){
  const vp = $('#sc-viewport');
  if (!vp) return;
  const prev = scCanvasScale();
  const next = Math.max(0.1, Math.min(4, prev * factor));
  const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
  const prevOff = currentCanvasOffset(prev, cw, ch, vp);
  const ratio = next / prev;
  if (anchorEvent) {
    const vr = vp.getBoundingClientRect();
    const px = anchorEvent.clientX - vr.left;
    const py = anchorEvent.clientY - vr.top;
    scPan = { x: px - (px - prevOff.x) * ratio, y: py - (py - prevOff.y) * ratio };
  } else {
    scPan = { x: prevOff.x + (cw * (next - prev)) / 2, y: prevOff.y + (ch * (next - prev)) / 2 };
  }
  scZoom = next;
  scZoomMode = 'manual';
  fitScenePreview(false);
}
function updateZoomUi(){
  const pct = Math.round((scCanvasScale() || 1) * 100);
  const label = scZoomMode === 'fit' ? `Fit ${pct}%` : `${pct}%`;
  const readout = $('#sc-zoom-readout'); if (readout) readout.textContent = label;
  const top = $('#sc-zoom-top'); if (top) top.textContent = label;
}
function updateStudioLiveStatus(){
  const pill = $('#sc-status-live');
  if (!pill) return;
  const live = !!(state.activeStudioScene && (state.activeStudioScene.id ? state.activeStudioScene.id === ggDraft.id : state.activeStudioScene.name === ggDraft.name || state.activeStudioScene === ggDraft.id));
  pill.classList.toggle('live', live);
  pill.classList.toggle('draft', !live);
  pill.textContent = live ? 'LIVE ON OBS' : 'DRAFT — NOT LIVE';
}
function updateStudioStatusBar(){
  const cw = ggDraft?.canvas?.width || 1920;
  const ch = ggDraft?.canvas?.height || 1080;
  const badge = $('#fg-artboard-badge'); if (badge) badge.textContent = `${cw} × ${ch}`;
  const count = $('#fg-layer-count'); if (count) count.textContent = String((ggDraft.elements || []).length);
  updateZoomUi();
  updateStudioLiveStatus();
}

/* ---- Editor canvas DOM ---- */
function hexOr(v, fb){ return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v||'').trim()) ? String(v).trim() : fb; }
function sceneNodeHtml(el, i, editor){
  const e = normalizeSceneElement(el, i);
  if (editor && e.hidden) return '';
  const style = [
    `left:${e.x}px`, `top:${e.y}px`, `width:${e.w}px`, `height:${e.h}px`,
    `z-index:${e.z}`, `--sc-el-z:${e.z}`, `opacity:${e.opacity}`,
    `border-radius:${e.radius}px`,
    e.borderWidth > 0 ? `border:${e.borderWidth}px solid ${esc(e.borderColor)}` : '',
    e.shadow ? 'box-shadow:0 8px 24px rgba(0,0,0,.35)' : '',
    `background:${esc(e.bg)}`, `color:${esc(e.color)}`,
    `font-size:${e.fontSize}px`, `font-weight:${e.fontWeight}`, `text-align:${e.textAlign}`
  ].filter(Boolean).join(';');
  const text = resolveTemplateVars(e.text || '', getEventData());
  let inner = '';
  if (e.type === 'html') {
    inner = htmlLayerBox(e.html || '', getEventData(), editor);
  } else if (e.type === 'image' || e.type === 'logo') {
    inner = e.url ? `<img src="${esc(e.url)}" alt="" draggable="false" referrerpolicy="no-referrer">` : `<div class="sc-ph">Image / Logo</div>`;
  } else if (e.type === 'rect' || e.type === 'shape' || e.type === 'line') {
    inner = '';
  } else {
    const flex = e.textAlign === 'center' ? 'center' : (e.textAlign === 'right' ? 'flex-end' : 'flex-start');
    inner = `<div class="sc-el-body" style="justify-content:${flex}">${text || (editor ? `<span class="sc-ph">${esc(e.type)}</span>` : '')}</div>`;
  }
  return `<div class="sc-el type-${esc(e.type)}${e.locked ? ' locked' : ''}" data-sc-idx="${i}" style="${style}">${inner}</div>`;
}
function sceneCanvasHtml(scene, editor){
  const s = normalizeStudioSceneWithHtml(scene);
  if (!s) return '';
  if (editor) return (ggDraft.elements || []).map((el, i) => sceneNodeHtml(el, i, true)).join('');
  return s.elements.map((el, i) => sceneNodeHtml(el, i, false)).join('');
}
function renderSelectionBox(){
  const canvas = $('#sc-canvas'); if (!canvas) return;
  canvas.querySelector('.fg-selection')?.remove();
  const el = selectedEl();
  if (!el || el.hidden) return;
  const sel = document.createElement('div');
  sel.className = 'fg-selection';
  sel.style.left = el.x + 'px'; sel.style.top = el.y + 'px';
  sel.style.width = el.w + 'px'; sel.style.height = el.h + 'px';
  sel.innerHTML = `<div class="fg-sel-label">${esc(el.name || el.type)}</div>` +
    (el.locked ? '' : ['nw','n','ne','e','se','s','sw','w'].map(h => `<div class="sc-handle" data-handle="${h}"></div>`).join(''));
  canvas.appendChild(sel);
}
function positionSelectionBox(){
  const el = selectedEl(), sel = $('#sc-canvas .fg-selection');
  if (!el || !sel) return;
  sel.style.left = el.x + 'px'; sel.style.top = el.y + 'px';
  sel.style.width = el.w + 'px'; sel.style.height = el.h + 'px';
}
function hideGuides(){
  const gv = $('#sc-guide-v'), gh = $('#sc-guide-h');
  if (gv) gv.style.display = 'none';
  if (gh) gh.style.display = 'none';
}
function renderSceneCanvas(){
  // Drag-lock: never rebuild while a pointer drag / pan / draw is active.
  if (scIsDragging || scDrag || scDraw || scPanning) return;
  const root = $('#sc-canvas'); if (!root) return;
  ggFormToDraft();
  const bg = String(ggDraft.canvas?.bg || 'transparent');
  const transparent = bg === 'transparent';
  root.className = 'sc-canvas' + (transparent ? ' checker' : '');
  root.style.setProperty('--sc-bg', transparent ? 'transparent' : bg);
  root.style.background = transparent ? '' : bg;
  root.innerHTML = sceneCanvasHtml(ggDraft, true) +
    `<div class="sc-guide sc-guide-v" id="sc-guide-v"></div><div class="sc-guide sc-guide-h" id="sc-guide-h"></div>` +
    `<div class="fg-draw-preview" id="fg-draw-preview" style="display:none"></div>`;
  const emptyOverlay = $('#sc-empty-overlay');
  if (emptyOverlay) emptyOverlay.classList.toggle('show', (ggDraft.elements || []).length === 0);
  renderSelectionBox();
  fitScenePreview();
  renderLayerTree();
  updateStudioStatusBar();
}
function selectedEl(){ return (ggSelected != null && ggDraft.elements) ? ggDraft.elements[ggSelected] : null; }
function clampElToCanvas(el){
  const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
  el.w = Math.max(4, Math.min(cw, Math.round(el.w)));
  el.h = Math.max(2, Math.min(ch, Math.round(el.h)));
  el.x = Math.max(0, Math.min(cw - el.w, Math.round(el.x)));
  el.y = Math.max(0, Math.min(ch - el.h, Math.round(el.y)));
}
function syncInspectorFromSelection(){
  const el = selectedEl(); if (!el) return;
  const set = (id, val) => { const n = $('#' + id); if (n && document.activeElement !== n) n.value = String(val); };
  set('sc-el-name', el.name || ''); set('sc-el-text', el.text || ''); set('sc-el-url', el.url || '');
  set('sc-el-html', el.html || '');
  set('sc-el-x', el.x); set('sc-el-y', el.y); set('sc-el-w', el.w); set('sc-el-h', el.h);
  set('sc-el-opacity', Math.round(el.opacity * 100)); set('sc-el-z', el.z);
  set('sc-el-bg', el.bg || 'transparent'); set('sc-el-color', el.color || '#ffffff');
  set('sc-el-fs', el.fontSize); set('sc-el-fw', el.fontWeight); set('sc-el-radius', el.radius);
  set('sc-el-bw', el.borderWidth); set('sc-el-bc', el.borderColor || '#38bdf8');
  set('sc-el-anim', el.anim || 'fade');
  set('sc-el-animdur', String(Number(el.animDur || 500)));
  const bgp = $('#sc-el-bg-picker'); if (bgp) bgp.value = hexOr(el.bg, '#2c2c2c');
  const cp = $('#sc-el-color-picker'); if (cp) cp.value = hexOr(el.color, '#ffffff');
  const bcp = $('#sc-el-bc-picker'); if (bcp) bcp.value = hexOr(el.borderColor, '#0d99ff');
  const sh = $('#sc-el-shadow'); if (sh) sh.checked = !!el.shadow;
  $$('[data-fg-align]').forEach(b => b.classList.toggle('active', b.dataset.fgAlign === (el.textAlign || 'left')));
}
function fgSelectOptions(arr, cur){
  return arr.map(v => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(v)}</option>`).join('');
}
function renderSceneInspector(force = false){
  const box = $('#sc-inspector'); if (!box) return;
  if (!force && box.contains(document.activeElement)) return;
  const el = selectedEl();
  if (!el) {
    const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
    const bg = String(ggDraft.canvas?.bg || 'transparent');
    box.innerHTML = `
      <div class="fg-insp-title"><span>Canvas</span><small>Artboard</small></div>
      <div class="fg-sec">
        <div class="fg-sec-head">Frame</div>
        <div class="fg-grid-2">
          <div class="fg-field"><label>W (max 1920)</label><input id="sc-cw" class="fg-input" type="number" min="100" max="1920" value="${cw}"></div>
          <div class="fg-field"><label>H (max 1080)</label><input id="sc-ch" class="fg-input" type="number" min="60" max="1080" value="${ch}"></div>
        </div>
        <div class="fg-field"><label>Quick preset</label>
          <div class="fg-preset-row">
            <button type="button" class="fg-btn" data-sc-preset="1920x1080">1920×1080</button>
            <button type="button" class="fg-btn" data-sc-preset="1280x720">1280×720</button>
            <button type="button" class="fg-btn" data-sc-preset="800x140">800×140</button>
            <button type="button" class="fg-btn" data-sc-preset="420x420">420×420</button>
          </div>
        </div>
      </div>
      <div class="fg-sec">
        <div class="fg-sec-head">Anchor on OBS</div>
        <select id="sc-anchor" class="fg-select">${SC_ANCHORS.map(a => `<option value="${a}"${ggDraft.canvas?.anchor === a ? ' selected' : ''}>${a.replace('-', ' ')}</option>`).join('')}</select>
      </div>
      <div class="fg-sec">
        <div class="fg-sec-head">Background fill</div>
        <div class="fg-color-line">
          <input id="sc-bg-picker" class="fg-swatch" type="color" value="${esc(hexOr(bg, '#1e1e1e'))}" title="Background color">
          <input id="sc-bg" class="fg-input" value="${esc(bg)}" placeholder="transparent or #hex">
        </div>
        <button type="button" class="fg-btn" data-sc-bg="transparent" style="align-self:flex-start">Transparent</button>
      </div>
      <div class="fg-empty-hint">Draft mode — edits stay in <code>studioDraft</code> until you press <strong>Show on OBS</strong> or <strong>Save Scene</strong> + assign a slot override.</div>`;
    return;
  }
  const isText = ['text','title','heading','badge','score','ticker'].includes(el.type);
  const isImage = ['image','logo'].includes(el.type);
  const isHtml = el.type === 'html';
  box.innerHTML = `
    <div class="fg-insp-title"><span>${esc(el.type)}</span><small>${esc(el.name || 'Layer')}</small></div>
    <div class="fg-sec">
      <div class="fg-sec-head">Align</div>
      <div class="fg-align-row">
        <button type="button" class="fg-align-btn" data-align="left" title="Align left">⇤</button>
        <button type="button" class="fg-align-btn" data-align="centerH" title="Center horizontally">↔</button>
        <button type="button" class="fg-align-btn" data-align="right" title="Align right">⇥</button>
        <button type="button" class="fg-align-btn" data-align="top" title="Align top">⇡</button>
        <button type="button" class="fg-align-btn" data-align="centerV" title="Center vertically">↕</button>
        <button type="button" class="fg-align-btn" data-align="bottom" title="Align bottom">⇣</button>
      </div>
    </div>
    <div class="fg-sec">
      <div class="fg-sec-head">Frame</div>
      <div class="fg-field"><label>Name</label><input id="sc-el-name" class="fg-input" value="${esc(el.name || '')}"></div>
      <div class="fg-grid-2">
        <div class="fg-field"><label>X</label><input id="sc-el-x" class="fg-input" type="number" step="1" value="${el.x}"></div>
        <div class="fg-field"><label>Y</label><input id="sc-el-y" class="fg-input" type="number" step="1" value="${el.y}"></div>
        <div class="fg-field"><label>W</label><input id="sc-el-w" class="fg-input" type="number" min="4" step="1" value="${el.w}"></div>
        <div class="fg-field"><label>H</label><input id="sc-el-h" class="fg-input" type="number" min="2" step="1" value="${el.h}"></div>
        <div class="fg-field"><label>Opacity %</label><input id="sc-el-opacity" class="fg-input" type="number" min="0" max="100" step="1" value="${Math.round(el.opacity * 100)}"></div>
        <div class="fg-field"><label>Radius</label><input id="sc-el-radius" class="fg-input" type="number" min="0" max="200" value="${el.radius}"></div>
        <div class="fg-field"><label>Z-Index</label><input id="sc-el-z" class="fg-input" type="number" min="0" max="999" value="${el.z}"></div>
      </div>
    </div>
    ${isText ? `
    <div class="fg-sec">
      <div class="fg-sec-head">Typography</div>
      <div class="fg-field"><label>Content (supports {{...}})</label><textarea id="sc-el-text" class="fg-textarea" rows="3" placeholder="{{home.name}} vs {{away.name}}">${esc(el.text || '')}</textarea></div>
      <div class="fg-field"><label>Insert data</label><div class="fg-token-chips">${FG_BINDING_CHIPS.map(t => `<button type="button" class="fg-chip" data-fg-token="${esc(t.token)}" title="Inserts ${esc(t.token)}">${esc(t.label)}</button>`).join('')}</div></div>
      <div class="fg-grid-2">
        <div class="fg-field"><label>Font size</label><input id="sc-el-fs" class="fg-input" type="number" min="8" max="240" value="${el.fontSize}"></div>
        <div class="fg-field"><label>Weight</label><select id="sc-el-fw" class="fg-select">${fgSelectOptions([400,500,600,700,800,900], el.fontWeight)}</select></div>
      </div>
      <div class="fg-field"><label>Color</label><div class="fg-color-line"><input id="sc-el-color-picker" class="fg-swatch" type="color" value="${esc(hexOr(el.color, '#ffffff'))}"><input id="sc-el-color" class="fg-input" value="${esc(el.color || '#ffffff')}"></div></div>
      <div class="fg-field"><label>Text align</label><div class="fg-seg">${['left','center','right'].map(a => `<button type="button" data-fg-align="${a}" class="${el.textAlign === a ? 'active' : ''}">${a}</button>`).join('')}</div></div>
    </div>` : ''}
    ${isImage ? `
    <div class="fg-sec">
      <div class="fg-sec-head">Image / Logo</div>
      <div class="fg-field"><label>URL</label><input id="sc-el-url" class="fg-input" value="${esc(el.url || '')}" placeholder="/assets/logo.png"></div>
      <button type="button" class="fg-btn" id="sc-el-channel-logo" style="align-self:flex-start">Use channel logo</button>
    </div>` : ''}
    ${isHtml ? `
    <div class="fg-sec">
      <div class="fg-sec-head">HTML / CSS Embed</div>
      <div class="fg-field"><label>Custom HTML snippet (supports {{...}})</label><textarea id="sc-el-html" class="fg-textarea" rows="8" spellcheck="false" style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.45;resize:vertical" placeholder="<div style='color:#fff'>{{home.name}}</div>">${esc(el.html || '')}</textarea></div>
      <div class="fg-field"><label>Insert data</label><div class="fg-token-chips">${FG_BINDING_CHIPS.map(t => `<button type="button" class="fg-chip" data-fg-token="${esc(t.token)}" title="Inserts ${esc(t.token)}">${esc(t.label)}</button>`).join('')}</div></div>
    </div>` : ''}
    <div class="fg-sec">
      <div class="fg-sec-head">Fill / Stroke / Effects</div>
      <div class="fg-field"><label>Fill</label><div class="fg-color-line"><input id="sc-el-bg-picker" class="fg-swatch" type="color" value="${esc(hexOr(el.bg, '#2c2c2c'))}"><input id="sc-el-bg" class="fg-input" value="${esc(el.bg || 'transparent')}" placeholder="transparent or #hex"></div></div>
      <div class="fg-grid-2">
        <div class="fg-field"><label>Border width</label><input id="sc-el-bw" class="fg-input" type="number" min="0" max="40" value="${el.borderWidth}"></div>
        <div class="fg-field"><label>Border color</label><div class="fg-color-line"><input id="sc-el-bc-picker" class="fg-swatch" type="color" value="${esc(hexOr(el.borderColor, '#0d99ff'))}"><input id="sc-el-bc" class="fg-input" value="${esc(el.borderColor || '#38bdf8')}"></div></div>
      </div>
      <label class="fg-toggle"><input type="checkbox" id="sc-el-shadow"${el.shadow ? ' checked' : ''}> Drop shadow</label>
      <div class="fg-field"><label>Enter Animation</label><select id="sc-el-anim" class="fg-select">${SC_ANIMS.map(a => `<option value="${esc(a)}"${(el.anim||'fade')===a?' selected':''}>${esc(ANIM_LABELS[a] || a)}</option>`).join('')}</select></div>
      <div class="fg-field"><label>Duration</label><select id="sc-el-animdur" class="fg-select">${DUR_PRESETS.map(d => `<option value="${d.ms}"${Number(el.animDur||500)===d.ms?' selected':''}>${esc(d.label)}</option>`).join('')}${DUR_PRESETS.some(d=>d.ms===Number(el.animDur||500))?'':`<option value="${Number(el.animDur||500)}" selected>Custom (${Math.round((Number(el.animDur||500))/100)/10}s)</option>`}</select></div>
      <button type="button" class="fg-btn" id="sc-el-preview-anim" style="align-self:flex-start">▶ Preview Animation</button>
    </div>
    <div class="fg-actions">
      <button type="button" class="fg-btn" id="sc-el-dup">Duplicate (Ctrl+D)</button>
      <button type="button" class="fg-btn" id="sc-el-delete" style="color:#ff9aa5;border-color:rgba(255,77,94,.35)">Delete (Del)</button>
    </div>`;
}

function renderCmsCustomVars(){
  const box = $('#cv-list'); if (!box) return;
  const stateKey = JSON.stringify(state.customVars || {});
  if (cvDraftKey !== stateKey && !box.contains(document.activeElement)) {
    cvDraft = normalizeCustomVars(state.customVars || defaultState().customVars);
    cvDraftKey = stateKey;
  }
  if (!cvDraft) cvDraft = normalizeCustomVars(state.customVars || defaultState().customVars);
  if (box.contains(document.activeElement)) return;
  const entries = Object.entries(cvDraft);
  box.innerHTML = entries.length ? entries.map(([k, v], i) => `<div class="fg-cv-row">
      <input class="fg-input" data-cv-key="${i}" value="${esc(k)}" placeholder="key (e.g. title)" aria-label="Field name">
      <input class="fg-input" data-cv-val="${i}" value="${esc(v)}" placeholder="value" aria-label="Field value">
      <button type="button" class="fg-btn" data-cv-remove="${i}" title="Remove field" style="padding:2px 0">×</button>
    </div>`).join('') : '<div class="fg-status-note">No custom fields yet.</div>';
}

function renderSceneList(){
  const box = $('#sc-saved-list'); if (!box) return;
  const list = studioScenes();
  box.innerHTML = list.length ? list.map((s, i) => `<div class="fg-saved-row">
      <div class="fg-saved-title"><span>${esc(s.name || 'Scene')}</span><small>${(s.elements || []).length} layers · ${esc(s.canvas?.width || 1920)}×${esc(s.canvas?.height || 1080)}</small></div>
      <div class="fg-saved-acts">
        <button type="button" class="fg-btn" data-sc-show="${esc(s.id)}">Show</button>
        <button type="button" class="fg-btn" data-sc-load="${i}">Load</button>
        <button type="button" class="fg-btn" data-sc-delete="${esc(s.id)}" title="Delete scene" style="flex:0 0 28px;color:#ff9aa5">×</button>
      </div>
    </div>`).join('') : '<div class="fg-status-note">No saved scenes yet. Press “Save Scene”.</div>';
}

function fgLayerIcon(type){
  return ({ rect:'▭', shape:'▭', line:'—', text:'T', title:'H', heading:'H', badge:'B', score:'#', ticker:'≋', image:'◧', logo:'◧', html:'&lt;&gt;' })[type] || '◇';
}
function renderLayerTree(){
  const box = $('#sc-layer-tree'); if (!box) return;
  const els = (ggDraft.elements || []).slice().sort((a,b) => (b.z || 0) - (a.z || 0));
  const count = $('#fg-layer-count'); if (count) count.textContent = String(els.length);
  if (!els.length){ box.innerHTML = '<div class="fg-status-note" style="padding:6px 4px">No layers yet. Pick R / T / I / L / B and draw on the canvas.</div>'; return; }
  box.innerHTML = els.map((el) => {
    const i = (ggDraft.elements || []).findIndex(x => x.id === el.id);
    const sel = i === ggSelected;
    return `<div class="fg-layer-row${sel ? ' selected' : ''}" draggable="true" data-layer-idx="${i}" data-layer-id="${esc(el.id)}">
      <span class="fg-layer-icon" title="${esc(el.type)}">${fgLayerIcon(el.type)}</span>
      <span class="fg-layer-name" data-layer-select="${i}" title="Double-click to rename">${esc(el.name || el.type || 'Layer')}</span>
      <span class="fg-layer-z">${esc(el.z ?? i + 1)}</span>
      <button type="button" class="fg-layer-act${el.hidden ? ' off' : ''}" data-layer-toggle="hidden" data-layer-idx="${i}" title="${el.hidden ? 'Show layer' : 'Hide layer'}">${el.hidden ? '◌' : '◉'}</button>
      <button type="button" class="fg-layer-act${el.locked ? ' off' : ''}" data-layer-toggle="locked" data-layer-idx="${i}" title="${el.locked ? 'Unlock layer' : 'Lock layer'}">${el.locked ? '🔒' : '🔓'}</button>
      <button type="button" class="fg-layer-act" data-layer-move="up" data-layer-idx="${i}" title="Bring forward (])">▲</button>
      <button type="button" class="fg-layer-act" data-layer-move="down" data-layer-idx="${i}" title="Send backward ([)">▼</button>
    </div>`;
  }).join('');
}

function renderSlotOverrides(){
  const box = $('#sc-slot-overrides'); if (!box) return;
  const scenes = studioScenes();
  const ov = normalizeSlotOverrides(state.slotOverrides);
  const slots = [
    { k:'scorebug', label: 'Scorebug' },
    { k:'goal', label: 'Goal Graphic' },
    { k:'card', label: 'Yellow / Red Card' },
    { k:'sub', label: 'Substitution' },
    { k:'stats', label: 'Stats Card' },
    { k:'lowerThird', label: 'Lower Third' },
  ];
  const draftName = esc(ggDraft.name || 'Current scene');
  box.innerHTML = `
    <div class="fg-slot-row" style="gap:6px">
      <label style="font-size:11px;color:#d8d8d8;font-weight:700">Replace a match event graphic</label>
      <select class="fg-select" id="sc-slot-target">
        ${slots.map(s => `<option value="${esc(s.k)}">${esc(s.label)}</option>`).join('')}
        <option value="none">Standalone Overlay (None)</option>
      </select>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="fg-btn fg-btn-primary" id="sc-save-use-event" title="Save this scene and use it for the selected event">Save &amp; Use for Event</button>
        <button type="button" class="fg-btn" id="sc-reset-event-default" title="Use the built-in default graphic for the selected event">Reset Event to Default</button>
      </div>
      <div class="fg-status-note" id="sc-slot-status">Saves “${draftName}” and assigns it to the selected event.</div>
    </div>
    <div style="height:1px;background:#3a3a3a;margin:8px 0"></div>
    <div class="fg-status-note" style="margin-bottom:6px;color:#bdbdbd">Current assignments</div>
  ` + slots.map(s => {
    const opts = `<option value="">Built-in Default</option>` + scenes.map(sc => `<option value="${esc(sc.id)}"${ov[s.k] === sc.id ? ' selected' : ''}>${esc(sc.name || sc.id)}</option>`).join('');
    return `<div class="fg-slot-row"><label>${esc(s.label)}</label><select class="fg-select" data-slot-override="${esc(s.k)}">${opts}</select></div>`;
  }).join('');
}
function renderCustomLabels(){
  const labels = normalizeCustomLabels(state.customLabels);
  const set = (id, v) => { const el = $('#' + id); if (el && document.activeElement !== el) el.value = v; };
  set('lbl-scorebug', labels.scorebug); set('lbl-goal', labels.goal); set('lbl-card', labels.card);
  set('lbl-sub', labels.sub); set('lbl-lowerThird', labels.lowerThird);
}

function footballStarterScene(){
  return {
    name:'Football Lower Third',
    canvas:{ width:1920, height:1080, bg:'transparent', anchor:'bottom-center' },
    elements:[
      { id:makeSceneId(), name:'Bar', type:'rect', x:48,y:900,w:1824,h:120,z:1, bg:'#0b1220', color:'#fff', radius:10, opacity:0.96, borderWidth:0, borderColor:'#0d99ff', shadow:true, anim:'slide-up', text:'', url:'', fontSize:32,fontWeight:700,textAlign:'left' },
      { id:makeSceneId(), name:'Accent', type:'rect', x:48,y:900,w:10,h:120,z:2, bg:'#0d99ff', color:'#fff', radius:10, opacity:1, anim:'slide-up', text:'', url:'', fontSize:32,fontWeight:700,textAlign:'left' },
      { id:makeSceneId(), name:'Title', type:'title', x:84,y:916,w:1200,h:52,z:3, bg:'transparent', color:'#ffffff', radius:0, opacity:1, anim:'fade', text:'{{home.name}} vs {{away.name}} · {{clock}}', url:'', fontSize:40,fontWeight:800,textAlign:'left' },
      { id:makeSceneId(), name:'Sub', type:'text', x:84,y:968,w:1200,h:34,z:4, bg:'transparent', color:'#93c5fd', radius:0, opacity:1, anim:'fade', text:'{{event.player}}', url:'', fontSize:24,fontWeight:600,textAlign:'left' },
      { id:makeSceneId(), name:'Badge', type:'badge', x:1710,y:932,w:126,h:56,z:5, bg:'#0d99ff', color:'#06101e', radius:8, opacity:1, anim:'pop', text:'{{period}}', url:'', fontSize:28,fontWeight:900,textAlign:'center' }
    ]
  };
}

function loadSceneDraft(d, selectFirst, opts = {}){
  d = d || {};
  ggDraft = normalizeStudioSceneWithHtml(d) || normalizeStudioSceneWithHtml({ id:makeSceneId(), name:'Studio scene', canvas:{width:1920,height:1080,bg:'transparent',anchor:'center'}, elements:[] });
  studioDraft = ggDraft;
  ggSelected = (selectFirst && ggDraft.elements.length) ? (ggDraft.elements.length - 1) : (opts.keepSelection ? ggSelected : null);
  if (ggSelected != null && !ggDraft.elements[ggSelected]) ggSelected = null;
  const name = $('#sc-name'); if (name && document.activeElement !== name) name.value = ggDraft.name;
  renderSceneCanvas(); renderSceneInspector(true); renderSceneList(); renderLayerTree();
  if (!opts.keepHistory) resetStudioHistory();
  if (opts.forceFit) fitScenePreview(true);
  else fitScenePreview(Boolean(opts.skipFit)); // skipFit keeps current zoom when undoing/redoing
  updateStudioStatusBar();
}
function triggerStudioScene(){
  ggFormToDraft();
  if (!ggDraft.id) ggDraft.id = makeSceneId();
  const scene = normalizeStudioSceneWithHtml(ggDraft);
  // Explicit operator action: publish to OBS as ad-hoc active scene
  sync.update({ activeStudioScene: scene });
  const s = $('#cms-template-status'); if (s) s.textContent = `“${scene.name}” is live on OBS.`;
  setTimeout(updateStudioStatusBar, 0);
}
function hideStudioScene(){
  sync.update({ activeStudioScene:null });
  const s = $('#cms-template-status'); if (s) s.textContent = 'Scene hidden from OBS.';
  setTimeout(updateStudioStatusBar, 0);
}
function saveStudioScene(){
  ggFormToDraft();
  if (!ggDraft.id) ggDraft.id = makeSceneId();
  const scene = normalizeStudioSceneWithHtml(ggDraft);
  sync.update({ studioScenes:[...studioScenes().filter(s => s.id !== scene.id), scene] });
  const s = $('#cms-template-status'); if (s) s.textContent = `Saved “${scene.name}”.`;
  renderSceneList(); renderSlotOverrides();
}
function exportScene(){
  ggFormToDraft();
  const scene = normalizeStudioSceneWithHtml(ggDraft);
  const data = JSON.stringify({ kind:'studioScene', version:2, scene }, null, 2);
  try {
    const blob = new Blob([data], { type:'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'pitchcast-scene.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const s = $('#cms-template-status'); if (s) s.textContent = 'Scene exported.';
  } catch (err) { const s = $('#cms-template-status'); if (s) s.textContent = `Export failed: ${err.message}`; }
}
async function importSceneFile(file){
  if (!file) return;
  const status = $('#cms-template-status');
  try {
    const parsed = JSON.parse(await file.text());
    const scene = parsed && parsed.kind === 'studioScene' && isObj(parsed.scene) ? parsed.scene : parsed;
    if (!isObj(scene)) throw new Error('Not a scene file');
    loadSceneDraft(normalizeStudioSceneWithHtml(scene), true);
    if (status) status.textContent = 'Scene imported into draft — press Save Scene or Show on OBS.';
  } catch (err) { if (status) status.textContent = `Import failed: ${err.message}`; }
}

/* Compatibility wrappers: old grid helpers keep working but now target the canvas. */
function gridDefault(type, i){
  const map = { title:'heading', logo:'image', text:'text', image:'image', shape:'shape', score:'score', heading:'heading', ticker:'ticker' };
  const t = map[type] || 'text';
  const spots = [[80, 90, 880, 130], [960, 90, 880, 130], [80, 300, 880, 130], [960, 300, 880, 130]];
  const [x, y, w, h] = spots[i % spots.length];
  return normalizeSceneElement({ type:t, content:t === 'shape' ? '' : (t === 'image' ? (type === 'logo' ? channelLogoUrl() : '') : 'Your text'), x, y, w, h, fontSize:36, color:'#ffffff', bg:t === 'shape' ? '#0d99ff' : 'transparent', anim:'fade' }, i);
}
function moveGgElement(index, col, row){
  const el = ggDraft.elements?.[index]; if (!el) return;
  el.x = Math.max(0, Math.min(ggDraft.canvas.width - el.w, Math.round(((Number(col) - 1) / 12) * ggDraft.canvas.width)));
  el.y = Math.max(0, Math.min(ggDraft.canvas.height - el.h, Math.round(((Number(row) - 1) / 6) * ggDraft.canvas.height)));
  ggSelected = index;
  renderSceneCanvas(); renderSceneInspector(true);
}
function loadGridDraft(d, selectFirst){ return loadSceneDraft(d, selectFirst); }
function triggerGridDraft(){ triggerStudioScene(); }
function renderGcEditor(){ return renderSceneCanvas(); }
function renderGgElementEditor(){ return renderSceneInspector(true); }

/* ---- Tools & element creation ---- */
function setFgTool(tool){
  fgTool = FG_TOOLS[tool] ? tool : 'v';
  $$('#fg-tools .fg-tool').forEach(b => b.classList.toggle('active', b.dataset.tool === fgTool));
  const vp = $('#sc-viewport');
  if (vp){
    vp.classList.toggle('tool-hand', fgTool === 'h');
    vp.classList.toggle('tool-draw', ['r','t','i','l','b'].includes(fgTool));
  }
  renderSceneCanvas();
}
function addSceneElement(type, opts = {}){
  ggFormToDraft();
  const els = ggDraft.elements || (ggDraft.elements = []);
  const z = (els.reduce((m, e) => Math.max(m, Number(e.z) || 0), 0) || 0) + 1;
  const cw = ggDraft.canvas.width, ch = ggDraft.canvas.height;
  const cx = Math.round(cw / 2), cy = Math.round(ch / 2);
  const base = {
    id: makeSceneId(), name: `${type} ${z}`, type,
    x: Math.max(0, cx - 160 + (els.length * 16) % 80), y: Math.max(0, cy - 50 + (els.length * 12) % 60),
    w: Math.min(320, cw), h: Math.min(100, ch), z, hidden:false, locked:false, opacity:1,
    text:'', url:'', bg:'transparent', color:'#ffffff', fontSize:32, fontWeight:700,
    textAlign:'left', radius:0, borderWidth:0, borderColor:'#0d99ff', shadow:false, anim:'fade'
  };
  if (type === 'rect' || type === 'shape'){ base.bg='#2c2c2c'; base.w=Math.min(400,cw); base.h=Math.min(160,ch); base.radius=8; }
  if (type === 'title' || type === 'heading'){ base.text='{{home.name}} vs {{away.name}}'; base.fontSize=64; base.fontWeight=800; base.w=Math.min(900,cw); base.h=Math.min(90,ch); }
  if (type === 'text'){ base.text='Sample text'; base.fontSize=32; base.w=Math.min(500,cw); base.h=Math.min(70,ch); }
  if (type === 'badge'){ base.text='LIVE'; base.bg='#0d99ff'; base.color='#ffffff'; base.fontWeight=800; base.textAlign='center'; base.w=Math.min(180,cw); base.h=Math.min(64,ch); base.radius=32; }
  if (type === 'image' || type === 'logo'){ base.w=Math.min(180,cw); base.h=Math.min(180,ch); }
  if (type === 'line'){ base.bg='#0d99ff'; base.w=Math.min(600,cw); base.h=Math.max(6,Math.min(6,ch)); }
  if (type === 'score'){ base.text='{{scores.home}} - {{scores.away}}'; base.fontSize=96; base.fontWeight=900; base.textAlign='center'; base.w=Math.min(700,cw); base.h=Math.min(140,ch); }
  if (type === 'html'){
    base.name = 'HTML Embed';
    base.text = '';
    base.bg = 'transparent';
    base.w = Math.min(480, cw); base.h = Math.min(240, ch);
    base.html = '<div style="color:#fff;font:700 28px system-ui;text-shadow:0 2px 8px #000">{{home.name}} vs {{away.name}}</div>';
  }
  Object.assign(base, opts);
  const el = normalizeSceneElement(base, els.length);
  clampElToCanvas(el);
  els.push(el);
  ggSelected = els.length - 1;
  renderSceneCanvas(); renderSceneInspector(true);
  updateStudioStatusBar();
  studioHistorySnapshot();
}

/* ---- Figma "Copy as SVG" + image file paste (draft only) ---- */
function sanitizeSvgMarkup(svg){
  return String(svg || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
}
function svgNaturalSize(svg){
  const src = String(svg || '');
  const vb = src.match(/\bviewBox\s*=\s*["']\s*([+-]?[\d.]+(?:e[+-]?\d+)?)[\s,]+([+-]?[\d.]+(?:e[+-]?\d+)?)[\s,]+([+-]?[\d.]+(?:e[+-]?\d+)?)[\s,]+([+-]?[\d.]+(?:e[+-]?\d+)?)\s*["']/i);
  if (vb) {
    const w = parseFloat(vb[3]), h = parseFloat(vb[4]);
    if (w > 0 && h > 0) return { w, h };
  }
  const open = src.match(/<svg\b[^>]*>/i)?.[0] || '';
  const w = parseFloat(open.match(/\bwidth\s*=\s*["']\s*([\d.]+)/i)?.[1] || 0);
  const h = parseFloat(open.match(/\bheight\s*=\s*["']\s*([\d.]+)/i)?.[1] || 0);
  return w > 0 && h > 0 ? { w, h } : { w: 0, h: 0 };
}
function fileToDataUrl(file){
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(fr.error || new Error('FileReader failed'));
    fr.readAsDataURL(file);
  });
}
function imageNaturalSize(url){
  return new Promise(resolve => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve({ w: img.naturalWidth || 0, h: img.naturalHeight || 0 });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = url;
  });
}
const PASTED_IMAGE_URL_RE = /https?:\/\/[^\s"'<>]+?\.(?:png|jpe?g|webp|svg|gif)(?:\?[^\s"'<>]*)?/i;
function addCenteredImageLayer(url, dims, name){
  const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
  const ratio = dims?.w > 0 && dims?.h > 0 ? (dims.w / dims.h) : 1;
  const maxW = Math.min(720, Math.round(cw * 0.6)), maxH = Math.min(540, Math.round(ch * 0.6));
  let w = maxW, h = Math.round(maxW / ratio);
  if (h > maxH) { h = maxH; w = Math.round(maxH * ratio); }
  w = Math.max(8, Math.min(cw, Math.round(w)));
  h = Math.max(8, Math.min(ch, Math.round(h)));
  addSceneElement('image', {
    name: String(name || 'Pasted image').slice(0, 60), url,
    x: Math.round((cw - w) / 2), y: Math.round((ch - h) / 2), w, h
  });
}
async function handleStudioPaste(e){
  const active = document.activeElement;
  if (active && active.closest && active.closest(FG_HOTKEY_GUARD)) return;
  const cd = e.clipboardData;
  if (!cd) return;
  const text = String(cd.getData('text/plain') || cd.getData('text/html') || '');
  const svgMatch = text.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (svgMatch) {
    e.preventDefault();
    const svg = sanitizeSvgMarkup(svgMatch[0]);
    if (!/<svg\b[\s\S]*<\/svg>/i.test(svg)) return;
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    addCenteredImageLayer(url, svgNaturalSize(svg), 'Figma SVG');
    const s = $('#cms-template-status');
    if (s) s.textContent = 'Pasted Figma SVG into draft — press Show on OBS to publish.';
    studioToast('Imported Figma SVG (paste)');
    return;
  }
  let files = Array.from(cd.files || []).filter(f => f && String(f.type || '').toLowerCase().startsWith('image/'));
  if (!files.length && cd.items) {
    files = Array.from(cd.items)
      .filter(item => item?.kind === 'file' && String(item.type || '').toLowerCase().startsWith('image/'))
      .map(item => { try { return item.getAsFile(); } catch (_) { return null; } })
      .filter(Boolean);
  }
  if (files.length) {
    e.preventDefault();
    const file = files[0];
    let url = '';
    try {
      const fd = new FormData();
      fd.append('file', file, file.name || 'pasted-image.png');
      const r = await fetch('/api/assets', { method:'POST', body:fd });
      const data = await r.json().catch(() => null);
      url = (r.ok && (data?.asset?.url || data?.url)) || '';
    } catch (_) {}
    let measureUrl = '';
    if (!url) {
      try { url = await fileToDataUrl(file); } catch (_) {}
    } else if (typeof URL.createObjectURL === 'function') {
      measureUrl = URL.createObjectURL(file);
    }
    if (!url) {
      const s = $('#cms-template-status'); if (s) s.textContent = 'Image paste failed.';
      studioToast('Image paste failed');
      return;
    }
    const dims = await imageNaturalSize(measureUrl || url);
    if (measureUrl) URL.revokeObjectURL?.(measureUrl);
    const name = file.name ? String(file.name).replace(/\.[^.]+$/, '') : 'Pasted image';
    addCenteredImageLayer(url, dims, name);
    const s = $('#cms-template-status');
    if (s) s.textContent = `Pasted ${name} into draft — press Show on OBS to publish.`;
    studioToast(`Imported image: ${name}`);
    return;
  }
  // HTML/CSS snippet (Google Stitch / code paste) — sandboxed HTML layer auto-fit to artboard
  if (looksLikeHtmlSnippet(text)) {
    e.preventDefault();
    const ok = addHtmlSnippetLayer(text, 'Stitch / HTML Design');
    if (ok) {
      const s = $('#cms-template-status');
      if (s) s.textContent = 'Pasted HTML/CSS design into draft as a sandboxed layer — press Show on OBS to publish.';
      studioToast('Imported HTML/CSS design (paste)');
    }
    return;
  }
  const urlMatch = text.match(PASTED_IMAGE_URL_RE);
  if (urlMatch) {
    e.preventDefault();
    const url = urlMatch[0].replace(/&amp;/g, '&');
    const dims = await imageNaturalSize(url);
    const name = decodeURIComponent((url.split('/').pop() || 'Image URL').split('?')[0]).replace(/\.[^.]+$/, '').slice(0, 60) || 'Image URL';
    addCenteredImageLayer(url, dims, name);
    const s = $('#cms-template-status');
    if (s) s.textContent = `Pasted image URL (${name}) into draft — press Show on OBS to publish.`;
    studioToast(`Imported image URL: ${name}`);
  }
}

function updateSelectedFromInspector(){
  const el = selectedEl(); if (!el) return;
  const get = (id) => $('#' + id);
  const val = (id) => get(id)?.value;
  if (get('sc-el-name')) el.name = String(val('sc-el-name') || el.name).slice(0,60);
  if (get('sc-el-text')) el.text = String(val('sc-el-text') || '').slice(0,400);
  if (get('sc-el-html')) el.html = String(val('sc-el-html') || '').slice(0, SC_HTML_MAX);
  if (get('sc-el-url')) el.url = String(val('sc-el-url') || '').slice(0,1000);
  if (get('sc-el-x')) el.x = Number(val('sc-el-x')) || 0;
  if (get('sc-el-y')) el.y = Number(val('sc-el-y')) || 0;
  if (get('sc-el-w')) el.w = scNum(val('sc-el-w'), el.w, 4, 1920);
  if (get('sc-el-h')) el.h = scNum(val('sc-el-h'), el.h, 2, 1080);
  if (get('sc-el-opacity')) el.opacity = Math.max(0, Math.min(1, (Number(val('sc-el-opacity')) || 0) / 100));
  if (get('sc-el-z')) el.z = Math.max(0, Math.min(999, Math.floor(Number(val('sc-el-z')) || 0)));
  if (get('sc-el-bg')) el.bg = String(val('sc-el-bg') || 'transparent').slice(0,60);
  if (get('sc-el-color')) el.color = String(val('sc-el-color') || '#ffffff').slice(0,60);
  if (get('sc-el-fs')) el.fontSize = scNum(val('sc-el-fs'), 32, 8, 240);
  if (get('sc-el-fw')) el.fontWeight = scNum(val('sc-el-fw'), 700, 100, 900);
  if (get('sc-el-radius')) el.radius = scNum(val('sc-el-radius'), 0, 0, 200);
  if (get('sc-el-bw')) el.borderWidth = scNum(val('sc-el-bw'), 0, 0, 40);
  if (get('sc-el-bc')) el.borderColor = String(val('sc-el-bc') || '#0d99ff').slice(0,60);
  if (get('sc-el-shadow')) el.shadow = !!get('sc-el-shadow').checked;
  if (get('sc-el-anim')) el.anim = SC_ANIMS.includes(val('sc-el-anim')) ? val('sc-el-anim') : 'fade';
  if (get('sc-el-animdur')) el.animDur = Math.max(100, Math.min(5000, Math.round(Number(val('sc-el-animdur')) || 500)));
  clampElToCanvas(el);
}
function alignSelected(mode){
  const el = selectedEl(); if (!el || el.locked) return;
  const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
  if (mode === 'left') el.x = 0;
  if (mode === 'centerH') el.x = Math.round((cw - el.w) / 2);
  if (mode === 'right') el.x = Math.round(cw - el.w);
  if (mode === 'top') el.y = 0;
  if (mode === 'centerV') el.y = Math.round((ch - el.h) / 2);
  if (mode === 'bottom') el.y = Math.round(ch - el.h);
  clampElToCanvas(el);
  renderSceneCanvas(); renderSceneInspector(true);
  updateStudioStatusBar();
  studioHistorySnapshot();
}
function nudgeZ(dir){
  const el = selectedEl(); if (!el) return;
  const els = ggDraft.elements || [];
  const sorted = els.slice().sort((a, b) => (a.z || 0) - (b.z || 0));
  const pos = sorted.findIndex(x => x.id === el.id);
  const swapWith = dir > 0 ? pos + 1 : pos - 1;
  if (swapWith < 0 || swapWith >= sorted.length) { el.z = (el.z || 0) + dir; }
  else { const tmp = sorted[pos].z; sorted[pos].z = sorted[swapWith].z; sorted[swapWith].z = tmp; }
  sorted.sort((a, b) => (a.z || 0) - (b.z || 0)).forEach((x, i) => x.z = i + 1);
  renderSceneCanvas(); renderSceneInspector(true);
  studioHistorySnapshot();
}
function duplicateSelected(){
  const el = selectedEl(); if (!el) return;
  const copy = normalizeSceneElement({ ...el, id: makeSceneId(), name: (el.name || 'Layer') + ' copy', x: (el.x || 0) + 16, y: (el.y || 0) + 16, z: (ggDraft.elements.length || 0) + 1 }, ggDraft.elements.length);
  clampElToCanvas(copy);
  ggDraft.elements.push(copy);
  ggSelected = ggDraft.elements.length - 1;
  renderSceneCanvas(); renderSceneInspector(true);
  updateStudioStatusBar();
  studioHistorySnapshot();
}
function deleteSelected(){
  if (ggSelected == null) return;
  const el = ggDraft.elements[ggSelected];
  if (el && el.locked) return;
  ggDraft.elements.splice(ggSelected, 1);
  ggSelected = null;
  renderSceneCanvas(); renderSceneInspector(true);
  updateStudioStatusBar();
  studioHistorySnapshot();
}

function exportFullPack(){
  ggFormToDraft();
  const pack = {
    kind:'pitchcastStudioPack', version:1,
    sportProfile: String(state.sportProfile || 'football'),
    customVars: normalizeCustomVars(state.customVars || {}),
    customLabels: normalizeCustomLabels(state.customLabels || {}),
    studioScenes: studioScenes().map(s => normalizeStudioSceneWithHtml(s)).filter(Boolean),
    slotOverrides: normalizeSlotOverrides(state.slotOverrides || {}),
  };
  try {
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type:'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'pitchcast-studio-pack.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const s = $('#sc-pack-status'); if (s) s.textContent = 'Pack exported.';
  } catch (err){ const s = $('#sc-pack-status'); if (s) s.textContent = `Export failed: ${err.message}`; }
}
async function importFullPack(file){
  if (!file) return;
  const status = $('#sc-pack-status');
  try {
    const parsed = JSON.parse(await file.text());
    const pack = isObj(parsed) ? parsed : null;
    if (!pack) throw new Error('Invalid pack file');
    const patch = {};
    if (typeof pack.sportProfile === 'string') patch.sportProfile = pack.sportProfile.slice(0,60) || 'football';
    if (isObj(pack.customVars)) patch.customVars = normalizeCustomVars(pack.customVars);
    if (isObj(pack.customLabels)) patch.customLabels = normalizeCustomLabels(pack.customLabels);
    if (Array.isArray(pack.studioScenes)) patch.studioScenes = pack.studioScenes.map(normalizeStudioSceneWithHtml).filter(Boolean).slice(0,40);
    if (isObj(pack.slotOverrides)) patch.slotOverrides = normalizeSlotOverrides(pack.slotOverrides);
    if (!Object.keys(patch).length) throw new Error('No pack fields found');
    sync.update(patch);
    if (status) status.textContent = 'Pack imported and synced.';
    setTimeout(() => { renderSlotOverrides(); renderCustomLabels(); renderCmsCustomVars(); renderSceneList(); }, 50);
  } catch (err){ if (status) status.textContent = `Import failed: ${err.message}`; }
}

function fitStudioCanvas(){ return fitScenePreview(true); }
function setActiveTab(tabName){
  // Standalone studio page: keep as a no-op for compatibility with old calls.
  if (tabName && tabName !== 'studio') { window.location.href = '/'; return; }
  requestAnimationFrame(() => {
    fitStudioCanvas();
    renderSlotOverrides();
    renderCustomLabels();
    updateStudioStatusBar();
  });
}
window.__setTab = setActiveTab;

/* ---- Smart pink alignment guides ---- */
function applySmartGuides(el, x, y){
  const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
  const threshold = Math.max(6, 8 / scCanvasScale());
  const vLines = [cw / 2], hLines = [ch / 2];
  for (const o of (ggDraft.elements || [])) {
    if (o === el || o.hidden) continue;
    vLines.push(o.x, o.x + o.w / 2, o.x + o.w);
    hLines.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  let gx = null, gy = null;
  for (const line of vLines) {
    let best = null, delta = threshold + 1;
    for (const a of [x, x + el.w / 2, x + el.w]) {
      const d = Math.abs(a - line);
      if (d <= threshold && d < delta) { delta = d; best = a; }
    }
    if (best !== null) { x += (line - best); gx = line; break; }
  }
  for (const line of hLines) {
    let best = null, delta = threshold + 1;
    for (const a of [y, y + el.h / 2, y + el.h]) {
      const d = Math.abs(a - line);
      if (d <= threshold && d < delta) { delta = d; best = a; }
    }
    if (best !== null) { y += (line - best); gy = line; break; }
  }
  const gv = $('#sc-guide-v'), gh = $('#sc-guide-h');
  if (gv){ gv.style.display = gx != null ? 'block' : 'none'; if (gx != null) gv.style.left = gx + 'px'; }
  if (gh){ gh.style.display = gy != null ? 'block' : 'none'; if (gy != null) gh.style.top = gy + 'px'; }
  return { x, y };
}
function liveUpdateNode(el, idx){
  const node = $(`#sc-canvas .sc-el[data-sc-idx="${idx}"]`);
  if (node) {
    node.style.left = el.x + 'px'; node.style.top = el.y + 'px';
    node.style.width = el.w + 'px'; node.style.height = el.h + 'px';
  }
  positionSelectionBox();
  syncInspectorFromSelection();
  updateStudioStatusBar();
}
function canvasPointFromEvent(e){
  const canvas = $('#sc-canvas');
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect(), scale = scCanvasScale();
  return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
}

function previewSelectedAnimation(){
  const el = selectedEl();
  if (!el) { studioToast('Select a layer first'); return; }
  if (el.anim === 'none') { studioToast('Set an animation (Enter Animation) first'); return; }
  const idx = ggSelected;
  const node = document.querySelector(`#sc-canvas .sc-el[data-sc-idx="${idx}"]`);
  if (!node) return;
  const anim = el.anim;
  const dur = Number(el.animDur || 500);
  node.classList.add('anim-preview');
  node.style.setProperty('--sc-prev-anim', `anim-${anim}`);
  node.style.setProperty('--sc-prev-dur', `${dur}ms`);
  const cleanup = () => {
    node.classList.remove('anim-preview');
    node.style.removeProperty('--sc-prev-anim');
    node.style.removeProperty('--sc-prev-dur');
  };
  if (node.animate) {
    try {
      const a = node.animate([[0,1],[1,1]], {duration: dur, easing:'linear'});
      if (a.onfinish) a.onfinish = cleanup; else setTimeout(cleanup, dur + 50);
    } catch (_) { setTimeout(cleanup, dur + 50); }
  } else {
    setTimeout(cleanup, dur + 50);
  }
}

function wireVisualCms(){
  setFgTool('v');

  /* ---- Toolbar actions ---- */
  $('#sc-back-match')?.addEventListener('click', (e) => { /* <a href="/"> handles navigation */ });
  $$('#fg-tools .fg-tool').forEach(b => b.addEventListener('click', () => setFgTool(b.dataset.tool)));
  $('#fg-add-html')?.addEventListener('click', () => addSceneElement('html'));
  document.addEventListener('paste', handleStudioPaste);
  $('#sc-undo')?.addEventListener('click', undoScene);
  $('#sc-redo')?.addEventListener('click', redoScene);
  $('#sc-zoom-in')?.addEventListener('click', e => zoomStudioBy(1.2, e));
  $('#sc-zoom-out')?.addEventListener('click', e => zoomStudioBy(1 / 1.2, e));
  $('#sc-zoom-fit')?.addEventListener('click', () => fitScenePreview(true));
  $('#sc-zoom-top')?.addEventListener('click', () => fitScenePreview(true));
  $('#sc-save')?.addEventListener('click', saveStudioScene);
  $('#sc-show')?.addEventListener('click', triggerStudioScene);
  $('#sc-hide')?.addEventListener('click', hideStudioScene);

  $('#fg-paste-design')?.addEventListener('click', () => openPasteDesignModal());
  $('#fg-paste-close')?.addEventListener('click', closePasteDesignModal);
  $('#fg-paste-cancel')?.addEventListener('click', closePasteDesignModal);
  $('#fg-paste-backdrop')?.addEventListener('click', closePasteDesignModal);
  $('#fg-paste-apply')?.addEventListener('click', async () => {
    const ok = await importPastedDesignText($('#fg-paste-input')?.value || '');
    if (ok) closePasteDesignModal();
  });
  $('#fg-paste-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ok = await importPastedDesignFile(file);
    e.target.value = '';
    if (ok) closePasteDesignModal();
  });
  $('#sc-export')?.addEventListener('click', exportScene);
  $('#sc-import-file')?.addEventListener('change', e => { importSceneFile(e.target.files?.[0]); e.target.value = ''; });
  $('#sc-name')?.addEventListener('change', () => { ggFormToDraft(); updateStudioStatusBar(); studioHistorySnapshot(); });

  /* ---- Left sidebar tabs ---- */
  $$('.fg-side-tab').forEach(btn => btn.addEventListener('click', () => {
    fgSideTab = btn.dataset.sideTab || 'layers';
    $$('.fg-side-tab').forEach(b => b.classList.toggle('active', b === btn));
    $$('.fg-side-content').forEach(p => p.classList.toggle('hidden', p.dataset.sidePane !== fgSideTab));
  }));
  $('#fg-new-scene')?.addEventListener('click', () => {
    loadSceneDraft({ id: makeSceneId(), name: 'Studio scene', canvas:{ width:1920, height:1080, bg:'transparent', anchor:'center' }, elements:[] }, false, { forceFit:true });
    $('#sc-name')?.focus(); $('#sc-name')?.select();
  });

  /* ---- Inspector events (delegated) ---- */
  const inspector = $('#sc-inspector');
  inspector?.addEventListener('input', e => {
    const t = e.target;
    if (['sc-el-bg-picker','sc-el-color-picker','sc-el-bc-picker'].includes(t.id)) {
      const mirror = { 'sc-el-bg-picker':'sc-el-bg', 'sc-el-color-picker':'sc-el-color', 'sc-el-bc-picker':'sc-el-bc' }[t.id];
      const m = $('#' + mirror); if (m) m.value = t.value;
    }
    if (selectedEl() && ['sc-el-x','sc-el-y','sc-el-w','sc-el-h','sc-el-opacity','sc-el-z','sc-el-radius','sc-el-bw','sc-el-fs','sc-el-fw','sc-el-name','sc-el-text','sc-el-html','sc-el-color','sc-el-bg'].includes(t.id)) {
      updateSelectedFromInspector();
      if (t.id === 'sc-el-html' && selectedEl().type === 'html') {
        // Update only this iframe's srcdoc so typing never reloads other canvas media.
        const iframe = $(`#sc-canvas .sc-el[data-sc-idx="${ggSelected}"] iframe`);
        if (iframe) iframe.srcdoc = htmlLayerDoc(selectedEl().html || '', getEventData());
        updateStudioStatusBar();
        return;
      }
      const node = $('#sc-canvas .sc-el.selected');
      if (node && !['sc-el-text','sc-el-name'].includes(t.id)) {
        const el = selectedEl();
        node.style.left = el.x + 'px'; node.style.top = el.y + 'px';
        node.style.width = el.w + 'px'; node.style.height = el.h + 'px';
        node.style.opacity = String(el.opacity);
        node.style.background = el.bg; node.style.color = el.color;
        node.style.fontSize = el.fontSize + 'px'; node.style.fontWeight = String(el.fontWeight);
        node.style.borderRadius = el.radius + 'px'; node.style.textAlign = el.textAlign;
        positionSelectionBox();
      }
      renderSceneCanvas(); // text/names must refresh resolved binding preview
      updateStudioStatusBar();
      return;
    }
    if (['sc-cw','sc-ch','sc-bg','sc-bg-picker','sc-anchor'].includes(t.id)) {
      if (t.id === 'sc-bg-picker') { const b = $('#sc-bg'); if (b) b.value = t.value; }
      ggFormToDraft();
      renderSceneCanvas();
    }
  });
  inspector?.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'sc-el-border-toggle') return;
    if (selectedEl()) {
      updateSelectedFromInspector();
      renderSceneCanvas(); renderSceneInspector(true);
      studioHistorySnapshot();
      return;
    }
    ggFormToDraft();
    renderSceneCanvas();
    studioHistorySnapshot();
  });
  inspector?.addEventListener('click', e => {
    const align = e.target.closest('[data-align]');
    if (align){ alignSelected(align.dataset.align); return; }
    if (e.target.closest('#sc-el-delete')){ deleteSelected(); return; }
    if (e.target.closest('#sc-el-dup')){ duplicateSelected(); return; }
    if (e.target.closest('#sc-el-preview-anim')){ previewSelectedAnimation(); return; }
    if (e.target.closest('#sc-el-channel-logo')){
      const el = selectedEl(); const url = channelLogoUrl();
      if (el && url){ el.url = url; renderSceneCanvas(); renderSceneInspector(true); studioHistorySnapshot(); }
      return;
    }
    const fgAlign = e.target.closest('[data-fg-align]');
    if (fgAlign && selectedEl()){
      selectedEl().textAlign = fgAlign.dataset.fgAlign;
      renderSceneCanvas(); renderSceneInspector(true); studioHistorySnapshot();
      return;
    }
    const preset = e.target.closest('[data-sc-preset]');
    if (preset){
      const [w, h] = preset.dataset.scPreset.split('x').map(Number);
      ggDraft.canvas.width = w; ggDraft.canvas.height = h;
      ggFormToDraft(); renderSceneCanvas(); renderSceneInspector(true); fitScenePreview(true); studioHistorySnapshot();
      return;
    }
    const bgBtn = e.target.closest('[data-sc-bg]');
    if (bgBtn){
      ggDraft.canvas.bg = bgBtn.dataset.scBg;
      ggFormToDraft(); renderSceneCanvas(); renderSceneInspector(true); studioHistorySnapshot();
      return;
    }
    const chip = e.target.closest('[data-fg-token]');
    if (chip && selectedEl()){
      const ta = selectedEl().type === 'html' ? $('#sc-el-html') : $('#sc-el-text');
      if (!ta) return;
      let token = chip.dataset.fgToken;
      const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? start;
      let selStart = start + token.length, selEnd = selStart;
      if (token === '{{custom.*}}'){ token = '{{custom.key}}'; selStart = start + 9; selEnd = start + 12; }
      ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
      ta.focus(); ta.setSelectionRange(selStart, selEnd);
      updateSelectedFromInspector(); renderSceneCanvas(); studioHistorySnapshot();
    }
  });

  /* ---- Layer tree: select, rename, eye, lock, reorder ---- */
  const tree = $('#sc-layer-tree');
  tree?.addEventListener('click', e => {
    const tog = e.target.closest('[data-layer-toggle]');
    if (tog){
      const i = Number(tog.dataset.layerIdx), el = ggDraft.elements[i]; if (!el) return;
      const k = tog.dataset.layerToggle; el[k] = !el[k];
      if (k === 'locked' && el.locked && ggSelected === i) { /* keep selection visible but non-draggable */ }
      renderSceneCanvas(); renderSceneInspector(true); studioHistorySnapshot(); return;
    }
    const mv = e.target.closest('[data-layer-move]');
    if (mv){
      ggSelected = Number(mv.dataset.layerIdx);
      nudgeZ(mv.dataset.layerMove === 'up' ? 1 : -1); return;
    }
    const sel = e.target.closest('[data-layer-select]');
    if (sel){
      ggSelected = Number(sel.dataset.layerSelect);
      renderSceneCanvas(); renderSceneInspector(true);
    }
  });
  tree?.addEventListener('dblclick', e => {
    const name = e.target.closest('[data-layer-select]'); if (!name) return;
    const i = Number(name.dataset.layerSelect), el = ggDraft.elements[i]; if (!el) return;
    name.innerHTML = `<input class="fg-layer-rename" value="${esc(el.name || '')}" maxlength="60">`;
    const input = name.querySelector('input');
    input.focus(); input.select();
    const commit = () => {
      if (!input.isConnected) return;
      const val = input.value.trim();
      if (val) el.name = val.slice(0, 60);
      renderLayerTree(); renderSelectionBox(); renderSceneInspector(true); studioHistorySnapshot();
    };
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter'){ ev.preventDefault(); input.blur(); }
      if (ev.key === 'Escape'){ input.value = el.name || ''; input.blur(); }
    });
    input.addEventListener('blur', commit);
  });
  tree?.addEventListener('dragstart', e => {
    const row = e.target.closest('.fg-layer-row'); if (!row) return;
    fgTreeDragIdx = Number(row.dataset.layerIdx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(fgTreeDragIdx));
  });
  tree?.addEventListener('dragover', e => {
    if (fgTreeDragIdx == null) return;
    const row = e.target.closest('.fg-layer-row'); if (!row) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    const before = e.clientY < r.top + r.height / 2;
    $$('.fg-layer-row', tree).forEach(x => x.classList.remove('drop-before','drop-after'));
    row.classList.add(before ? 'drop-before' : 'drop-after');
  });
  tree?.addEventListener('drop', e => {
    const row = e.target.closest('.fg-layer-row'); if (!row || fgTreeDragIdx == null) return;
    e.preventDefault();
    const from = fgTreeDragIdx;
    const targetZ = Number($(`.fg-layer-row[data-layer-idx="${Number(row.dataset.layerIdx)}"] .fg-layer-z`)?.textContent || 0);
    const els = ggDraft.elements || [];
    const [moved] = els.splice(from, 1);
    if (!moved) return;
    const sorted = els.slice().sort((a, b) => (a.z || 0) - (b.z || 0));
    const r = row.getBoundingClientRect();
    const after = e.clientY >= r.top + r.height / 2; // tree is descending z: "after" = lower z
    let pos = sorted.findIndex(x => (x.z || 0) === targetZ);
    if (pos < 0) pos = sorted.length;
    sorted.splice(after ? pos + 1 : pos, 0, moved);
    sorted.slice().reverse().forEach((x, i) => x.z = i + 1); // top row gets highest z
    fgTreeDragIdx = null;
    renderSceneCanvas(); studioHistorySnapshot();
  });
  tree?.addEventListener('dragend', () => {
    fgTreeDragIdx = null;
    $$('.fg-layer-row', tree).forEach(x => x.classList.remove('drop-before','drop-after'));
  });

  /* ---- Saved scenes, slot overrides, custom vars / labels / pack ---- */
  $('#sc-saved-list')?.addEventListener('click', e => {
    const show = e.target.closest?.('[data-sc-show]');
    if (show){ sync.update({ activeStudioScene: show.dataset.scShow }); const s = $('#cms-template-status'); if (s) s.textContent = 'Scene sent to OBS.'; return; }
    const load = e.target.closest?.('[data-sc-load]');
    if (load){ loadSceneDraft(studioScenes()[Number(load.dataset.scLoad)], true, { forceFit:true }); return; }
    const del = e.target.closest?.('[data-sc-delete]');
    if (del){
      const id = del.dataset.scDelete;
      sync.update({ studioScenes: studioScenes().filter(s => s.id !== id), ...(state.activeStudioScene === id ? { activeStudioScene:null } : {}) });
      renderSceneList(); renderSlotOverrides();
    }
  });
  $('#sc-slot-overrides')?.addEventListener('change', e => {
    const sel = e.target.closest('[data-slot-override]'); if (!sel) return;
    const key = sel.dataset.slotOverride;
    const next = normalizeSlotOverrides(state.slotOverrides);
    next[key] = sel.value || null;
    sync.update({ slotOverrides: next });
    studioToast(next[key] ? `Assigned scene to ${SLOT_LABELS[key] || key}` : `${SLOT_LABELS[key] || key} reset to built-in default`);
  });
  $('#sc-slot-overrides')?.addEventListener('click', e => {
    const useBtn = e.target.closest('#sc-save-use-event');
    const resetBtn = e.target.closest('#sc-reset-event-default');
    if (!useBtn && !resetBtn) return;
    const key = String($('#sc-slot-target')?.value || 'none');
    const status = $('#sc-slot-status');
    if (resetBtn) {
      if (key === 'none') {
        sync.update({ activeStudioScene: null });
        if (status) status.textContent = 'Standalone overlay cleared.';
        studioToast('Standalone overlay cleared');
        return;
      }
      const next = normalizeSlotOverrides(state.slotOverrides);
      next[key] = null;
      sync.update({ slotOverrides: next });
      if (status) status.textContent = `${SLOT_LABELS[key] || key} will use the built-in default graphic.`;
      studioToast(`${SLOT_LABELS[key] || key}: using built-in default`);
      renderSlotOverrides();
      // restore selection
      const sel = $('#sc-slot-target'); if (sel) sel.value = key;
      return;
    }
    // Save & Use for Event
    ggFormToDraft();
    if (!ggDraft.id) ggDraft.id = makeSceneId();
    const scene = normalizeStudioSceneWithHtml(ggDraft);
    const scenes = [...studioScenes().filter(s => s.id !== scene.id), scene];
    if (key === 'none') {
      sync.update({ studioScenes: scenes, activeStudioScene: scene });
      if (status) status.textContent = `Saved “${scene.name}” as a standalone overlay.`;
      studioToast('Saved and showing as standalone overlay');
    } else {
      const next = normalizeSlotOverrides(state.slotOverrides);
      next[key] = scene.id;
      sync.update({ studioScenes: scenes, slotOverrides: next });
      if (status) status.textContent = `Saved “${scene.name}” and assigned to ${SLOT_LABELS[key] || key}.`;
      studioToast(`Saved & assigned to ${SLOT_LABELS[key] || key}`);
    }
    renderSceneList();
    renderSlotOverrides();
    const sel = $('#sc-slot-target'); if (sel) sel.value = key;
  });
  $('#sc-save-labels')?.addEventListener('click', () => {
    const labels = normalizeCustomLabels({
      scorebug: $('#lbl-scorebug')?.value, goal: $('#lbl-goal')?.value, card: $('#lbl-card')?.value,
      sub: $('#lbl-sub')?.value, lowerThird: $('#lbl-lowerThird')?.value
    });
    sync.update({ customLabels: labels });
    const s = $('#sc-labels-status'); if (s) s.textContent = 'Labels saved.';
    renderSlotOverrides();
  });
  $('#cv-list')?.addEventListener('change', e => {
    const keyIdx = e.target.dataset.cvKey, valIdx = e.target.dataset.cvVal;
    if (keyIdx === undefined && valIdx === undefined) return;
    const entries = Object.entries(cvDraft || {});
    if (keyIdx !== undefined && entries[Number(keyIdx)]){
      const newKey = e.target.value.trim().slice(0,40) || entries[Number(keyIdx)][0];
      const next = {}; entries.forEach(([k, v], i) => { next[i === Number(keyIdx) ? newKey : k] = v; }); cvDraft = next;
    } else if (valIdx !== undefined && entries[Number(valIdx)]){
      const key = entries[Number(valIdx)][0]; cvDraft = { ...cvDraft, [key]: e.target.value.slice(0,200) };
    }
    renderCmsCustomVars();
  });
  $('#cv-list')?.addEventListener('click', e => {
    const idx = e.target.dataset.cvRemove; if (idx === undefined) return;
    cvDraft = Object.fromEntries(Object.entries(cvDraft || {}).filter((_, i) => i !== Number(idx)));
    renderCmsCustomVars();
  });
  $('#cv-add')?.addEventListener('click', () => {
    let n = 1; while (hasOwn(cvDraft || {}, `key${n}`)) n++;
    cvDraft = { ...(cvDraft || {}), [`key${n}`]: '' }; renderCmsCustomVars();
  });
  $('#cv-update')?.addEventListener('click', () => {
    const clean = normalizeCustomVars(cvDraft || {}); cvDraft = clean; cvDraftKey = JSON.stringify(clean);
    sync.update({ customVars: clean });
    const s = $('#cv-status'); if (s) s.textContent = `Updated live: ${Object.keys(clean).length} variable(s).`;
  });
  $('#sc-pack-export')?.addEventListener('click', exportFullPack);
  $('#sc-pack-import')?.addEventListener('change', e => { importFullPack(e.target.files?.[0]); e.target.value = ''; });

  /* ---- Studio-only keyboard shortcuts ---- */
  document.addEventListener('keydown', e => {
    if (e.target && e.target.closest && e.target.closest(FG_HOTKEY_GUARD)) return;

    const k = String(e.key || '').toLowerCase();
    const meta = e.ctrlKey || e.metaKey;
    if (e.code === 'Space') {
      e.preventDefault(); scSpaceDown = true;
      $('#sc-viewport')?.classList.add('panning'); return;
    }
    if (meta && k === 'z' && !e.shiftKey) { e.preventDefault(); undoScene(); return; }
    if (meta && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redoScene(); return; }
    const el = selectedEl();
    if (meta && k === 'd') { e.preventDefault(); if (el) duplicateSelected(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && el) { e.preventDefault(); deleteSelected(); return; }

    const step = e.shiftKey ? 10 : 1;
    if (el && !el.locked && e.key.startsWith('Arrow')){
      e.preventDefault();
      if (e.key === 'ArrowLeft') el.x -= step;
      if (e.key === 'ArrowRight') el.x += step;
      if (e.key === 'ArrowUp') el.y -= step;
      if (e.key === 'ArrowDown') el.y += step;
      clampElToCanvas(el);
      renderSceneCanvas(); syncInspectorFromSelection(); updateStudioStatusBar(); studioHistorySnapshot();
      return;
    }
    if (e.key === ']' && el) { e.preventDefault(); nudgeZ(1); return; }
    if (e.key === '[' && el) { e.preventDefault(); nudgeZ(-1); return; }
    if (!meta && !e.altKey && FG_TOOLS[k]) { e.preventDefault(); setFgTool(k); return; }
    if (e.key === 'Escape') { ggSelected = null; setFgTool('v'); renderSceneCanvas(); renderSceneInspector(true); }
  });
  document.addEventListener('keyup', e => {
    if (e.code === 'Space') { scSpaceDown = false; if (!scPanning) $('#sc-viewport')?.classList.remove('panning'); }
  });

  /* ---- Infinite canvas: wheel zoom, pan, draw, drag, resize ---- */
  const viewport = $('#sc-viewport');
  viewport?.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    zoomStudioBy(e.deltaY < 0 ? 1.1 : (1 / 1.1), e);
  }, { passive:false });

  viewport?.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return;
    const wantPan = e.button === 1 || scSpaceDown || fgTool === 'h';
    if (wantPan) {
      e.preventDefault();
      const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
      const off = currentCanvasOffset(scCanvasScale(), cw, ch, viewport);
      scPanning = { startX: e.clientX, startY: e.clientY, offX: off.x, offY: off.y };
      scZoomMode = 'manual'; scPan = { x: off.x, y: off.y };
      viewport.classList.add('panning', 'active');
      viewport.setPointerCapture?.(e.pointerId);
      return;
    }
    if (['r','t','i','l','b'].includes(fgTool)) {
      e.preventDefault();
      const pt = canvasPointFromEvent(e);
      const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
      const start = { x: Math.max(0, Math.min(cw, pt.x)), y: Math.max(0, Math.min(ch, pt.y)) };
      scDraw = { tool: fgTool, start, end: start };
      const prev = $('#fg-draw-preview');
      if (prev){ prev.style.display = 'block'; prev.style.left = start.x + 'px'; prev.style.top = start.y + 'px'; prev.style.width = '0px'; prev.style.height = '0px'; }
      viewport.setPointerCapture?.(e.pointerId);
      return;
    }
    // Select / Move / Resize
    const handle = e.target.closest('.sc-handle');
    const node = e.target.closest('.sc-el');
    if (!node && !handle) {
      ggSelected = null; renderSelectionBox(); renderSceneCanvas(); renderSceneInspector(true);
      return;
    }
    const idx = handle ? ggSelected : Number(node?.dataset?.scIdx);
    const el = ggDraft.elements?.[idx];
    if (!Number.isFinite(idx) || !el) return;
    ggSelected = idx;
    renderSceneInspector(true); renderLayerTree(); renderSelectionBox();
    if (el.locked) return;
    e.preventDefault();
    scIsDragging = true;
    const pt = canvasPointFromEvent(e);
    const mode = handle ? handle.dataset.handle : 'move';
    scDrag = { idx, mode, startX: pt.x, startY: pt.y, orig: { x:el.x, y:el.y, w:el.w, h:el.h }, grabDX: pt.x - el.x, grabDY: pt.y - el.y };
    viewport.setPointerCapture?.(e.pointerId);
  });

  viewport?.addEventListener('pointermove', e => {
    if (scPanning) {
      scPan.x = scPanning.offX + (e.clientX - scPanning.startX);
      scPan.y = scPanning.offY + (e.clientY - scPanning.startY);
      fitScenePreview(false);
      return;
    }
    if (scDraw) {
      const pt = canvasPointFromEvent(e);
      const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
      scDraw.end = { x: Math.max(0, Math.min(cw, pt.x)), y: Math.max(0, Math.min(ch, pt.y)) };
      const x = Math.min(scDraw.start.x, scDraw.end.x), y = Math.min(scDraw.start.y, scDraw.end.y);
      const w = Math.abs(scDraw.end.x - scDraw.start.x), h = Math.abs(scDraw.end.y - scDraw.start.y);
      const prev = $('#fg-draw-preview');
      if (prev){ prev.style.left = x + 'px'; prev.style.top = y + 'px'; prev.style.width = w + 'px'; prev.style.height = h + 'px'; }
      return;
    }
    if (!scDrag) return;
    const el = ggDraft.elements?.[scDrag.idx]; if (!el) return;
    const pt = canvasPointFromEvent(e);
    const dx = pt.x - scDrag.startX, dy = pt.y - scDrag.startY;
    const snap = v => scSnap ? Math.round(v / 10) * 10 : Math.round(v);
    const m = scDrag.mode;
    let { x, y, w, h } = scDrag.orig;
    if (m === 'move') {
      x = snap(scDrag.orig.x + dx); y = snap(scDrag.orig.y + dy);
      const guided = applySmartGuides(el, x, y);
      x = guided.x; y = guided.y;
    } else {
      hideGuides();
      if (m.includes('e')) w = snap(scDrag.orig.w + dx);
      if (m.includes('s')) h = snap(scDrag.orig.h + dy);
      if (m.includes('w')) { x = snap(scDrag.orig.x + dx); w = snap(scDrag.orig.w - dx); }
      if (m.includes('n')) { y = snap(scDrag.orig.y + dy); h = snap(scDrag.orig.h - dy); }
      if (w < 8) { w = 8; if (m.includes('w')) x = scDrag.orig.x + scDrag.orig.w - 8; }
      if (h < 4) { h = 4; if (m.includes('n')) y = scDrag.orig.y + scDrag.orig.h - 4; }
    }
    el.x = x; el.y = y; el.w = w; el.h = h;
    clampElToCanvas(el);
    liveUpdateNode(el, scDrag.idx);
  });

  const endViewportPointer = () => {
    if (scPanning) {
      scPanning = null;
      $('#sc-viewport')?.classList.remove('active');
      if (!scSpaceDown && fgTool !== 'h') $('#sc-viewport')?.classList.remove('panning');
      return;
    }
    if (scDraw) {
      const d = scDraw; scDraw = null;
      const prev = $('#fg-draw-preview'); if (prev) prev.style.display = 'none';
      const cw = ggDraft.canvas?.width || 1920, ch = ggDraft.canvas?.height || 1080;
      let x = Math.min(d.start.x, d.end.x), y = Math.min(d.start.y, d.end.y);
      let w = Math.abs(d.end.x - d.start.x), h = Math.abs(d.end.y - d.start.y);
      if (w < 10 && h < 10) {
        const defaults = { r:[400,160], t:[500,70], i:[180,180], l:[600,6], b:[180,64] }[d.tool] || [320,100];
        w = Math.min(defaults[0], cw); h = Math.min(defaults[1], ch);
        x = Math.max(0, Math.min(cw - w, Math.round(x - w / 2)));
        y = Math.max(0, Math.min(ch - h, Math.round(y - h / 2)));
      }
      const type = { r:'rect', t:'text', i:'image', l:'line', b:'badge' }[d.tool] || 'rect';
      addSceneElement(type, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
      setFgTool('v');
      return;
    }
    if (!scDrag) return;
    scDrag = null; scIsDragging = false;
    hideGuides();
    renderSceneCanvas(); renderSceneInspector(true); updateStudioStatusBar(); studioHistorySnapshot();
  };
  viewport?.addEventListener('pointerup', endViewportPointer);
  viewport?.addEventListener('pointercancel', endViewportPointer);
  viewport?.addEventListener('lostpointercapture', endViewportPointer);

  window.addEventListener('resize', () => {
    fitScenePreview();
  });

  renderCmsCustomVars(); renderSceneList(); renderSlotOverrides(); renderCustomLabels();
  loadSceneDraft(footballStarterScene(), false); // local draft only
}


  // ---- Render hook: keep server-synced lists/status fresh without overwriting draft ----
  function renderStudioFromState(){
    // Never rebuild the canvas/inspector during an active pointer interaction.
    if (scIsDragging || scDrag || scDraw || scPanning) return;
    renderSceneList();
    renderSlotOverrides();
    renderCustomLabels();
    renderCmsCustomVars();
    updateStudioStatusBar();
    // If no draft has been initialized yet, load the starter scene.
    if (!ggDraft || !Array.isArray(ggDraft.elements)) {
      loadSceneDraft(footballStarterScene(), false, { forceFit:true });
    }
  }

  function bootStudio(){
    wireVisualCms();
    // Start on a local draft (never auto-published). If the server already has scenes,
    // keep the draft as the starter scene; operator can Load/Show saved scenes explicitly.
    loadSceneDraft(footballStarterScene(), false, { forceFit:true });
    setRender(renderStudioFromState);
    hydrateForPage();
    // Ensure fit after layout settles.
    requestAnimationFrame(() => { fitScenePreview(true); updateStudioStatusBar(); });
    window.addEventListener('resize', () => fitScenePreview());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootStudio);
  else bootStudio();
})();
