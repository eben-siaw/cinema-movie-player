'use strict';
/* CINEMA: personal movie player.
   Movie files + metadata live in IndexedDB. Settings + playlists live in localStorage. Nothing leaves this device. */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
const pad = n => String(n).padStart(2, '0');
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); };
const dateStr = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const clean = n => n.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim() || n;
const jget = (k, f) => { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };

/* ---------- icons ---------- */
const IC = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  library: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 3v18M17 3v18M2 9h5M2 15h5M17 9h5M17 15h5"/>',
  continue: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  playlists: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  recent: '<path d="M1 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L1 10"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>',
  volume: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  pip: '<rect x="2" y="4" width="20" height="14" rx="2"/><rect x="12" y="11" width="7" height="5" rx="1" fill="currentColor"/>',
  cc: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>',
  next: '<path d="M5 4l10 8-10 8z" fill="currentColor"/><path d="M19 5v14"/>',
  prev: '<path d="M19 4L9 12l10 8z" fill="currentColor"/><path d="M5 5v14"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;

/* ---------- state + storage ---------- */
const DEF = { speed: 1, autoplay: true, remember: true, theme: 'dark' };
const TITLES = { home: 'Home', library: 'My Library', continue: 'Continue Watching', playlists: 'Playlists', recent: 'Recently Watched', settings: 'Settings' };
const S = { movies: [], pl: jget('cinema.pl', []), set: { ...DEF, ...jget('cinema.set', {}) }, view: 'home', plId: null, ready: false, cur: null, q: [], url: null, subs: [], sub: -1 };
const savePl = () => jset('cinema.pl', S.pl);
const saveSet = () => jset('cinema.set', S.set);
const get = id => S.movies.find(m => m.id === id);
const plOf = id => S.pl.find(p => p.id === id);
const applyTheme = () => { document.documentElement.dataset.theme = S.set.theme; };

const DB = new Promise((ok, bad) => {
  const r = indexedDB.open('cinema', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('movies', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => bad(r.error);
});
const idb = (stores, mode, fn) => DB.then(db => new Promise((ok, bad) => {
  const t = db.transaction(stores, mode);
  const r = fn(t);
  t.oncomplete = () => ok(r && r.result);
  t.onerror = t.onabort = () => bad(t.error);
}));
const putMovie = m => idb('movies', 'readwrite', t => t.objectStore('movies').put(m)).catch(() => {});

async function usage() {
  try {
    const u = (await navigator.storage.estimate()).usage;
    $('#usage').textContent = u > 1e9 ? (u / 1e9).toFixed(1) + ' GB stored' : Math.round(u / 1e6) + ' MB stored';
  } catch { /* not supported */ }
}

/* ---------- feedback: toast, dialog, hud ---------- */
function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, type === 'err' ? 6500 : 3200);
}
function hud(text) {
  const h = $('#hud');
  h.textContent = text;
  h.classList.remove('show');
  void h.offsetWidth;
  h.classList.add('show');
}
const dlg = $('#dlg');
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close('x'); });
function ask({ title, text = '', input, ok = 'OK', danger }) {
  return new Promise(res => {
    if (dlg.open) dlg.close();
    dlg.returnValue = '';
    dlg.innerHTML = `<form method="dialog" class="box"><h3>${esc(title)}</h3>${text ? `<p class="sub">${esc(text)}</p>` : ''}${input !== undefined ? `<input name="v" value="${esc(input)}" maxlength="120" required autocomplete="off">` : ''}<div class="row end"><button type="button" class="btn ghost" onclick="this.closest('dialog').close('x')">Cancel</button><button value="ok" class="btn ${danger ? 'danger' : 'solid'}">${esc(ok)}</button></div></form>`;
    dlg.onclose = () => {
      if (dlg.open) return; // a stale close event from a dialog we just replaced
      res(dlg.returnValue === 'ok' ? (input !== undefined ? dlg.querySelector('[name=v]').value.trim() : true) : null);
    };
    dlg.showModal();
  });
}

/* ---------- card + page builders ---------- */
const hue = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
const bg = m => m.thumb
  ? `background-image:url('${m.thumb}')`
  : `background-image:linear-gradient(135deg,hsl(${hue(m.title)} 55% 28%),hsl(${(hue(m.title) + 70) % 360} 65% 12%))`;
const pct = m => (m.done || !m.duration ? 0 : Math.min(100, (m.progress / m.duration) * 100));
const byAdded = () => [...S.movies].sort((a, b) => b.added - a.added);
const cont = () => S.movies.filter(m => m.progress > 5 && !m.done).sort((a, b) => b.watchedAt - a.watchedAt);
const recent = () => S.movies.filter(m => m.watchedAt).sort((a, b) => b.watchedAt - a.watchedAt);
const ph = (t, right = '') => `<div class="ph"><h1>${t}</h1><div class="row">${right}</div></div>`;
const section = (t, body, extra = '') => `<section class="sec"><div class="sec-h"><h2>${t}</h2>${extra}</div>${body}</section>`;
const importBtn = (t = 'Import Movie') => `<button class="btn solid" data-a="import">${ic('plus')} ${t}</button>`;
const empty = (h, p, btn = '') => `<div class="empty"><h3>${h}</h3><p>${p}</p>${btn}</div>`;
const grid = (l, k) => `<div class="grid">${l.map(m => card(m, k)).join('')}</div>`;
const rail = (l, k) => `<div class="rail">${l.map(m => card(m, k)).join('')}</div>`;

function card(m, k) {
  const p = pct(m);
  return `<article class="card" data-id="${m.id}" tabindex="0" aria-label="Play ${esc(m.title)}">
    <div class="thumb" style="${bg(m)}">
      <button class="ibtn info" data-a="info" title="Details" aria-label="Details">${ic('info')}</button>
      <span class="pbtn">${ic('play')}</span>
      ${m.done ? '<span class="badge">Watched</span>' : ''}
      ${p ? `<div class="bar"><i style="width:${p}%"></i></div>` : ''}
    </div>
    <div class="meta"><h4>${esc(m.title)}</h4>
      <p>${k === 'cont' ? fmt(m.duration - m.progress) + ' left' : (m.duration ? fmt(m.duration) : '')}</p>
      ${k === 'cont' ? '<button class="btn mini solid" data-a="play">Continue</button>' : ''}
    </div></article>`;
}
function plCard(p) {
  const m = get(p.items[0]);
  return `<article class="card" data-a="openpl" data-id="${p.id}" tabindex="0"><div class="thumb" style="${bg(m || { title: p.name })}"><span class="pbtn">${ic('playlists')}</span></div><div class="meta"><h4>${esc(p.name)}</h4><p>${p.items.length} movie${p.items.length === 1 ? '' : 's'}</p></div></article>`;
}
function hero(m, resume) {
  const bits = [m.duration ? fmt(m.duration) : '', resume ? Math.round(pct(m)) + '% watched' : 'Added ' + dateStr(m.added)].filter(Boolean).join(' · ');
  return `<section class="hero"><div class="hero-bg" style="${bg(m)}"></div><div class="hero-in" data-id="${m.id}">
    <span class="eyebrow">${resume ? 'Pick up where you left off' : 'Featured'}</span><h1>${esc(m.title)}</h1><p>${bits}</p>
    <div class="row"><button class="btn solid" data-a="play">${ic('play')} ${resume ? 'Resume' : 'Play Now'}</button><button class="btn glass" data-a="info">View Details</button></div></div></section>`;
}
const welcome = () => `<section class="welcome"><div class="stage"><div class="orb o1"></div><div class="orb o2"></div><div class="screen">${ic('play')}</div></div>
  <h1>Your personal cinema starts here.</h1>
  <p>Import movies from your own device and watch them in a beautiful player. Everything stays on this device and nothing is uploaded.</p>
  <button class="btn solid big" data-a="import">${ic('plus')} Import Your First Movie</button>
  <small>MP4, WebM and Ogg play in every modern browser. You can also drag and drop files anywhere.</small></section>`;
const skeleton = () => `<div class="ph"><div class="sk" style="width:220px;height:36px;aspect-ratio:auto"></div></div><div class="grid">${'<div class="sk"></div>'.repeat(8)}</div>`;

function plDetail(p) {
  const items = p.items.map(get).filter(Boolean), avail = S.movies.filter(m => !p.items.includes(m.id));
  return `<div class="ph"><div><button class="btn ghost mini" data-a="plback">${ic('back')} Playlists</button><h1 style="margin-top:10px">${esc(p.name)}</h1><p class="sub">${items.length} movie${items.length === 1 ? '' : 's'}</p></div>
    <div class="row">${items.length ? `<button class="btn solid" data-a="playpl" data-id="${p.id}">${ic('play')} Play All</button>` : ''}
    <button class="btn ghost" data-a="renamepl" data-id="${p.id}">${ic('edit')} Rename</button>
    <button class="btn danger-ghost" data-a="delpl" data-id="${p.id}">${ic('trash')} Delete</button></div></div>
    ${avail.length ? `<div class="addrow"><select id="plAdd" data-id="${p.id}" aria-label="Add a movie"><option value="">Add a movie…</option>${avail.map(m => `<option value="${m.id}">${esc(m.title)}</option>`).join('')}</select></div>` : ''}
    ${items.length ? `<ul class="list">${items.map((m, i) => `<li class="li" data-id="${m.id}"><span class="n">${i + 1}</span><div class="mini-thumb" style="${bg(m)}"></div>
      <div class="grow"><b>${esc(m.title)}</b><small>${m.duration ? fmt(m.duration) : ''}</small></div>
      <button class="ibtn" data-a="playfrom" data-pl="${p.id}" title="Play from here" aria-label="Play from here">${ic('play')}</button>
      <button class="ibtn" data-a="unpl" data-pl="${p.id}" title="Remove from playlist" aria-label="Remove from playlist">${ic('x')}</button></li>`).join('')}</ul>`
      : empty('This playlist is empty', 'Use “Add a movie” above to fill it.')}`;
}

const PAGES = {
  home() {
    if (!S.movies.length) return welcome();
    const c = cont(), f = c[0] || byAdded()[0];
    return hero(f, !!c[0])
      + (c.length ? section('Continue Watching', rail(c, 'cont')) : '')
      + section('My Movie Collection', grid([...S.movies].sort((a, b) => a.title.localeCompare(b.title))), importBtn())
      + section('Recently Added', rail(byAdded().slice(0, 10)));
  },
  library() { return ph('My Library', importBtn()) + (S.movies.length ? grid(byAdded()) : empty('Your library is empty', 'Import a few movies to get started.', importBtn())); },
  continue() { const c = cont(); return ph('Continue Watching') + (c.length ? grid(c, 'cont') : empty('Nothing in progress', 'Movies you start watching appear here so you can pick them up again.')); },
  recent() { const r = recent().slice(0, 60); return ph('Recently Watched') + (r.length ? grid(r) : empty('Nothing watched yet', 'Movies you play will show up here.')); },
  playlists() {
    const p = plOf(S.plId);
    if (p) return plDetail(p);
    const nb = `<button class="btn solid" data-a="newpl">${ic('plus')} New Playlist</button>`;
    return ph('Playlists', nb) + (S.pl.length ? `<div class="grid">${S.pl.map(plCard).join('')}</div>` : empty('No playlists yet', 'Group movies into playlists and play them back to back.', nb));
  },
  settings() {
    const s = S.set, sw = (k, t, d) => `<label class="srow"><span><b>${t}</b><small>${d}</small></span><input type="checkbox" class="sw" data-set="${k}" ${s[k] ? 'checked' : ''}></label>`;
    return ph('Settings') + `<div class="setlist">
      <label class="srow"><span><b>Default playback speed</b><small>Applied whenever a movie opens.</small></span><select data-set="speed">${[0.5, 0.75, 1, 1.25, 1.5, 2].map(x => `<option value="${x}" ${x === s.speed ? 'selected' : ''}>${x}x</option>`).join('')}</select></label>
      ${sw('autoplay', 'Autoplay next video', 'Move on to the next movie when a playlist item ends.')}
      ${sw('remember', 'Remember playback position', 'Resume movies where you stopped.')}
      <label class="srow"><span><b>Theme</b><small>Dark is the cinematic default.</small></span><select data-set="theme"><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option></select></label>
      <div class="srow"><span><b>Clear library</b><small>Deletes every imported movie from this browser and empties your playlists. Your original files are untouched.</small></span><button class="btn danger-ghost" data-a="clear">Clear library</button></div>
      <div class="srow"><span><b>Reset settings</b><small>Restore every setting to its default. Your library is kept.</small></span><button class="btn ghost" data-a="reset">Reset</button></div></div>`;
  }
};

function render(anim) {
  const v = $('#view');
  v.innerHTML = S.ready ? PAGES[S.view]() : skeleton();
  if (anim) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
  $$('.nav-i').forEach(a => a.classList.toggle('on', a.dataset.v === S.view));
  $('#crumb').textContent = TITLES[S.view];
}
function go(v) { S.view = v; S.plId = null; document.body.classList.remove('nav-open'); render(true); scrollTo(0, 0); }

/* ---------- importing ---------- */
function probe(f) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(f), v = document.createElement('video');
    let end = false, d = 0;
    const done = (fn, x) => { if (end) return; end = true; clearTimeout(t1); URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); fn(x); };
    const t1 = setTimeout(() => done(bad, 0), 20000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onerror = () => done(bad, 0);
    v.onloadedmetadata = () => {
      d = isFinite(v.duration) ? v.duration : 0;
      v.currentTime = Math.min(Math.max(d * 0.1, 1), 30);
      setTimeout(() => done(ok, { duration: d, thumb: '' }), 5000); // seek never completed: keep the movie, skip the thumbnail
    };
    v.onseeked = () => {
      let thumb = '';
      try {
        const w = 640, h = Math.round(w * v.videoHeight / v.videoWidth) || 360, c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        thumb = c.toDataURL('image/jpeg', 0.75);
      } catch { /* frame not capturable */ }
      done(ok, { duration: d, thumb });
    };
    v.src = url;
  });
}

async function importFiles(list) {
  const files = [...list];
  if (!files.length) return;
  const vids = files.filter(f => f.type.startsWith('video/') || /\.(mp4|m4v|webm|ogv|ogg|mov|mkv)$/i.test(f.name));
  if (vids.length < files.length) toast(`${files.length - vids.length} file${files.length - vids.length > 1 ? 's were' : ' was'} skipped because ${files.length - vids.length > 1 ? 'they aren’t' : 'it isn’t'} a video.`, 'warn');
  let n = 0;
  for (const [i, f] of vids.entries()) {
    $('#busy').textContent = `Importing ${i + 1} of ${vids.length}…`;
    $('#busy').hidden = false;
    let meta;
    try { meta = await probe(f); } catch {
      toast(`“${f.name}” can’t be played here. Its format or codec isn’t supported by this browser.`, 'err');
      continue;
    }
    const m = { id: uid(), title: clean(f.name), fileName: f.name, size: f.size, duration: meta.duration, thumb: meta.thumb, added: Date.now(), progress: 0, watchedAt: 0, done: false };
    try { await idb(['movies', 'files'], 'readwrite', t => { t.objectStore('movies').put(m); t.objectStore('files').put(f, m.id); }); } catch {
      toast(`Couldn’t save “${f.name}”. Browser storage may be full or blocked.`, 'err');
      continue;
    }
    S.movies.push(m); n++;
    render();
  }
  $('#busy').hidden = true;
  if (n) toast(`${n} movie${n > 1 ? 's' : ''} added to your library`, 'ok');
  usage();
}

async function removeMovie(id) {
  if (S.cur && S.cur.id === id) act.close();
  await idb(['movies', 'files'], 'readwrite', t => { t.objectStore('movies').delete(id); t.objectStore('files').delete(id); }).catch(() => {});
  S.movies = S.movies.filter(m => m.id !== id);
  S.pl.forEach(p => { p.items = p.items.filter(x => x !== id); });
  savePl(); render(); usage();
  toast('Removed from your library');
}

/* ---------- playlists ---------- */
function createPl(name) { const p = { id: uid(), name, items: [] }; S.pl.push(p); savePl(); render(); return p; }
function addToPl(pid, mid) {
  const p = plOf(pid);
  if (!p) return;
  if (p.items.includes(mid)) return toast(`Already in “${p.name}”`, 'warn');
  p.items.push(mid); savePl(); toast(`Added to “${p.name}”`, 'ok');
}

/* ---------- details modal ---------- */
function details(id) {
  const m = get(id);
  if (!m) return;
  const p = pct(m);
  dlg.returnValue = '';
  dlg.onclose = null;
  dlg.innerHTML = `<div class="box" data-id="${id}"><div class="det-th" style="${bg(m)}"></div><h3>${esc(m.title)}</h3>
    <dl><dt>Duration</dt><dd>${m.duration ? fmt(m.duration) : 'Unknown'}</dd><dt>Date added</dt><dd>${dateStr(m.added)}</dd><dt>File name</dt><dd>${esc(m.fileName)}</dd>
    <dt>Progress</dt><dd>${m.done ? 'Watched' : p ? Math.round(p) + '%' : 'Not started'}</dd></dl>
    <select id="addpl" aria-label="Add to playlist"><option value="">Add to playlist…</option>${S.pl.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}<option value="__new">New playlist…</option></select>
    <div class="row"><button class="btn solid" data-a="play">${ic('play')} ${p ? 'Resume' : 'Play'}</button><button class="btn ghost" data-a="edit">${ic('edit')} Edit title</button><button class="btn danger-ghost" data-a="remove">${ic('trash')} Remove</button><button class="btn ghost" data-a="closedlg">Close</button></div></div>`;
  if (!dlg.open) dlg.showModal();
}

/* ---------- player ---------- */
const P = $('#player'), vid = $('#v'), seek = $('#seek'), vol = $('#vol');
let idleT, lastSave = 0, drag = false, wasIdle = false;

async function openMovie(id, queue) {
  if (!get(id)) return;
  S.q = queue && queue.length ? queue : [id];
  P.hidden = false;
  document.body.classList.add('noscroll');
  await loadMovie(id);
  P.focus();
}
async function loadMovie(id) {
  endMedia();
  const m = get(id);
  S.cur = m;
  const i = S.q.indexOf(id);
  $('#pTitle').textContent = m.title;
  $('#pQ').textContent = S.q.length > 1 ? `${i + 1} of ${S.q.length}` : '';
  $('[data-a=prev]').disabled = i <= 0;
  $('[data-a=next]').disabled = i < 0 || i >= S.q.length - 1;
  $('#pErr').hidden = true;
  setLoad(true);
  m.watchedAt = Date.now();
  putMovie(m);
  let f;
  try { f = await idb('files', 'readonly', t => t.objectStore('files').get(id)); } catch { /* handled below */ }
  if (S.cur !== m) return; // closed or switched while loading
  if (!f) return fail('This movie’s file is missing from browser storage. Remove it from your library and import it again.');
  S.url = URL.createObjectURL(f);
  vid.src = S.url;
  vid.defaultPlaybackRate = vid.playbackRate = S.set.speed;
  $('#speed').value = S.set.speed;
  vid.play().catch(() => {});
}
function endMedia() {
  if (S.cur) saveProg();
  vid.pause();
  if (S.url) { vid.removeAttribute('src'); vid.load(); URL.revokeObjectURL(S.url); S.url = null; }
  S.subs.forEach(s => { URL.revokeObjectURL(s.url); s.tr.remove(); });
  S.subs = []; S.sub = -1;
  $('#cues').textContent = '';
  $('#subMenu').hidden = true;
  paintCC();
}
function fail(msg) { setLoad(false); $('#pErrMsg').textContent = msg; $('#pErr').hidden = false; P.classList.remove('idle'); }
const setLoad = on => { $('#pLoad').hidden = !on; };

function saveProg() {
  const m = S.cur;
  if (!m || vid.readyState < 1 || !isFinite(vid.duration)) return;
  const t = vid.currentTime, d = vid.duration;
  if (!m.duration) m.duration = d;
  if (S.set.remember) {
    if (vid.ended || t > d * 0.97) { m.done = true; m.progress = 0; }
    else { m.progress = t; if (t >= 5) m.done = false; }
  }
  m.watchedAt = Date.now();
  putMovie(m);
}

function paintTime() {
  const d = vid.duration || 0, t = vid.currentTime || 0;
  $('#time').textContent = `${fmt(t)} / ${fmt(d)}`;
  if (!drag) { const p = d ? t / d * 100 : 0; seek.value = p * 10; seek.style.setProperty('--p', p + '%'); }
}
const paintPlay = () => { $('#ppBtn').innerHTML = ic(vid.paused ? 'play' : 'pause'); poke(); };
const paintCC = () => $('#ccBtn').classList.toggle('on', S.sub >= 0);
function poke() {
  P.classList.remove('idle');
  clearTimeout(idleT);
  if (!vid.paused) idleT = setTimeout(() => { if (!$('#subMenu').matches(':hover') && $('#subMenu').hidden) P.classList.add('idle'); }, 2800);
}

vid.onloadedmetadata = () => {
  const m = S.cur;
  if (!m) return;
  if (!m.duration && isFinite(vid.duration)) { m.duration = vid.duration; putMovie(m); }
  if (S.set.remember && m.progress > 5 && !m.done && m.progress < vid.duration - 5) { vid.currentTime = m.progress; hud('Resumed at ' + fmt(m.progress)); }
  paintTime();
};
vid.onplay = paintPlay;
vid.onpause = () => { paintPlay(); saveProg(); };
vid.onplaying = vid.oncanplay = () => setLoad(false);
vid.onwaiting = () => setLoad(true);
vid.ontimeupdate = () => { paintTime(); if (Date.now() - lastSave > 5000) { lastSave = Date.now(); saveProg(); } };
vid.ondurationchange = paintTime;
vid.onvolumechange = () => {
  $('#muteBtn').innerHTML = ic(vid.muted || !vid.volume ? 'mute' : 'volume');
  vol.value = vid.muted ? 0 : vid.volume;
  vol.style.setProperty('--p', vol.value * 100 + '%');
};
vid.onerror = () => {
  if (!vid.getAttribute('src')) return;
  fail(vid.error && vid.error.code === 4
    ? 'Your browser can’t play this format or codec. MP4 (H.264 + AAC) and WebM play almost everywhere.'
    : 'Something went wrong while playing this video. The file may be damaged.');
};
vid.onended = () => {
  saveProg();
  const i = S.q.indexOf(S.cur.id);
  if (S.set.autoplay && i >= 0 && i < S.q.length - 1) loadMovie(S.q[i + 1]);
};
vid.addEventListener('pointerdown', () => { wasIdle = P.classList.contains('idle'); });
vid.addEventListener('click', () => { if (wasIdle && matchMedia('(hover:none)').matches) return; act.toggle(); });
vid.ondblclick = () => act.fs();
['mousemove', 'pointerdown', 'touchstart'].forEach(ev => P.addEventListener(ev, poke, { passive: true }));
seek.addEventListener('pointerdown', () => { drag = true; });
addEventListener('pointerup', () => { drag = false; });
seek.oninput = () => {
  if (!vid.duration) return;
  vid.currentTime = seek.value / 1000 * vid.duration;
  seek.style.setProperty('--p', seek.value / 10 + '%');
};
vol.oninput = () => { vid.volume = +vol.value; vid.muted = vid.volume === 0; };

const skip = d => { vid.currentTime = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + d)); hud((d > 0 ? '+' : '−') + Math.abs(d) + 's'); };
const volStep = d => { vid.muted = false; vid.volume = Math.max(0, Math.min(1, +(vid.volume + d).toFixed(2))); hud('Volume ' + Math.round(vid.volume * 100) + '%'); };
const step = d => { const n = S.q[S.q.indexOf(S.cur.id) + d]; if (n) loadMovie(n); };

/* ---------- subtitles ---------- */
async function addSub(file) {
  try {
    let txt = (await file.text()).replace(/^\uFEFF/, '').replace(/\r/g, '');
    if (!txt.startsWith('WEBVTT')) txt = 'WEBVTT\n\n' + txt.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'); // SRT -> WebVTT
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/vtt' }));
    const tr = document.createElement('track');
    tr.kind = 'subtitles'; tr.label = file.name.replace(/\.[^.]+$/, ''); tr.src = url;
    vid.appendChild(tr);
    tr.track.oncuechange = paintCues;
    S.subs.push({ name: tr.label, url, tr });
    selectSub(S.subs.length - 1);
  } catch { hud('Couldn’t read that subtitle file'); }
}
function selectSub(i) {
  S.sub = i;
  S.subs.forEach((s, j) => { s.tr.track.mode = j === i ? 'hidden' : 'disabled'; }); // we draw cues ourselves so they can sit above the controls
  paintCues(); paintCC();
  hud(i >= 0 ? 'Subtitles: ' + S.subs[i].name : 'Subtitles off');
}
function paintCues() {
  const s = S.subs[S.sub], cs = s ? [...(s.tr.track.activeCues || [])] : [];
  $('#cues').innerHTML = cs.map(c => esc(c.text.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '')).replace(/\n/g, '<br>')).join('<br>');
}
function subMenu() {
  $('#subMenu').innerHTML = `<button data-a="sub" data-i="-1" class="${S.sub < 0 ? 'on' : ''}">Off</button>`
    + S.subs.map((s, i) => `<button data-a="sub" data-i="${i}" class="${S.sub === i ? 'on' : ''}">${esc(s.name)}</button>`).join('')
    + `<button data-a="subload">${ic('plus')} Load subtitle file…</button>`;
}

/* ---------- actions (single click dispatcher) ---------- */
const act = {
  nav: (_, el) => go(el.dataset.v),
  menu: () => document.body.classList.toggle('nav-open'),
  import: () => $('#file').click(),
  play: id => { if (dlg.open) dlg.close(); openMovie(id); },
  info: id => details(id),
  closedlg: () => dlg.close(),
  edit: async id => {
    const m = get(id), t = await ask({ title: 'Edit title', input: m.title, ok: 'Save' });
    if (t) { m.title = t; putMovie(m); render(); }
    details(id);
  },
  remove: async id => {
    const m = get(id);
    if (await ask({ title: `Remove “${m.title}”?`, text: 'This deletes the imported copy from this browser. Your original file is not affected.', ok: 'Remove', danger: true })) removeMovie(id);
    else if (S.view !== 'x') details(id);
  },
  newpl: async () => { const n = await ask({ title: 'New playlist', input: '', ok: 'Create' }); if (n) createPl(n); },
  openpl: id => { S.plId = id; render(true); },
  plback: () => { S.plId = null; render(true); },
  renamepl: async id => { const p = plOf(id), n = await ask({ title: 'Rename playlist', input: p.name, ok: 'Save' }); if (n) { p.name = n; savePl(); render(); } },
  delpl: async id => {
    const p = plOf(id);
    if (await ask({ title: `Delete “${p.name}”?`, text: 'The movies stay in your library.', ok: 'Delete', danger: true })) { S.pl = S.pl.filter(x => x !== p); S.plId = null; savePl(); render(true); }
  },
  playpl: id => { const p = plOf(id); if (p && p.items.length) openMovie(p.items[0], [...p.items]); },
  playfrom: (id, el) => openMovie(id, [...plOf(el.dataset.pl).items]),
  unpl: (id, el) => { const p = plOf(el.dataset.pl); p.items = p.items.filter(x => x !== id); savePl(); render(); },
  clear: async () => {
    if (!await ask({ title: 'Clear your library?', text: 'This removes every imported movie from this browser and empties your playlists. Your original files are not touched.', ok: 'Clear everything', danger: true })) return;
    await idb(['movies', 'files'], 'readwrite', t => { t.objectStore('movies').clear(); t.objectStore('files').clear(); }).catch(() => {});
    S.movies = []; S.pl.forEach(p => { p.items = []; }); savePl(); render(); usage();
    toast('Library cleared');
  },
  reset: async () => {
    if (!await ask({ title: 'Reset settings?', text: 'Playback and theme settings return to their defaults. Your library is kept.', ok: 'Reset' })) return;
    S.set = { ...DEF }; saveSet(); applyTheme(); render(); toast('Settings reset');
  },
  // player
  toggle: () => (vid.paused ? vid.play().catch(() => {}) : vid.pause()),
  skip: (_, el) => skip(+el.dataset.s),
  prev: () => step(-1),
  next: () => step(1),
  mute: () => { vid.muted = !vid.muted; },
  fs: () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (P.requestFullscreen) P.requestFullscreen().catch(() => {});
    else if (vid.webkitEnterFullscreen) vid.webkitEnterFullscreen(); // iPhone Safari
  },
  pip: async () => {
    try { document.pictureInPictureElement ? await document.exitPictureInPicture() : await vid.requestPictureInPicture(); }
    catch { hud('Picture in picture isn’t available for this video'); }
  },
  cc: () => { const m = $('#subMenu'); if (m.hidden) { subMenu(); m.hidden = false; } else m.hidden = true; },
  sub: (_, el) => { selectSub(+el.dataset.i); $('#subMenu').hidden = true; },
  subload: () => $('#subfile').click(),
  close: () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    endMedia();
    S.cur = null; P.hidden = true;
    document.body.classList.remove('noscroll');
    render(); usage();
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el) { act[el.dataset.a]?.(el.dataset.id || el.closest('[data-id]')?.dataset.id, el, e); return; }
  const c = e.target.closest('.card[data-id]');
  if (c) act.play(c.dataset.id);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.set) {
    const k = t.dataset.set;
    S.set[k] = t.type === 'checkbox' ? t.checked : k === 'speed' ? parseFloat(t.value) : t.value;
    saveSet();
    if (k === 'theme') applyTheme();
    toast('Setting saved');
  } else if (t.id === 'plAdd' && t.value) { addToPl(t.dataset.id, t.value); render(); }
  else if (t.id === 'addpl' && t.value) {
    const id = t.closest('[data-id]').dataset.id;
    let pid = t.value;
    if (pid === '__new') {
      const n = await ask({ title: 'New playlist', input: '', ok: 'Create' });
      if (!n) return details(id);
      pid = createPl(n).id;
    }
    addToPl(pid, id);
    details(id);
  } else if (t.id === 'speed') { vid.playbackRate = +t.value; hud(t.value + 'x'); }
});
$('#file').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
$('#subfile').onchange = e => { [...e.target.files].forEach(addSub); e.target.value = ''; };

/* keyboard */
addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches?.('.card')) { e.target.click(); return; }
  if (!S.cur || dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'range')) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const map = {
    ' ': act.toggle, k: act.toggle, ArrowLeft: () => skip(-10), ArrowRight: () => skip(10),
    ArrowUp: () => volStep(0.1), ArrowDown: () => volStep(-0.1), f: act.fs, m: act.mute,
    c: () => S.subs.length && selectSub(S.sub >= 0 ? -1 : S.subs.length - 1),
    Escape: () => { if ($('#subMenu').hidden) { if (!document.fullscreenElement) act.close(); } else $('#subMenu').hidden = true; }
  };
  if (map[k]) { e.preventDefault(); map[k](); poke(); }
});

/* drag and drop */
let dragN = 0;
addEventListener('dragenter', e => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  dragN++;
  $('#dropMsg').textContent = S.cur ? 'Drop a subtitle file (.srt or .vtt)' : 'Drop movies to import';
  document.body.classList.add('dragging');
});
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove('dragging'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  dragN = 0; document.body.classList.remove('dragging');
  const fs = [...e.dataTransfer.files];
  if (S.cur) fs.filter(f => /\.(vtt|srt)$/i.test(f.name)).forEach(addSub);
  else importFiles(fs);
});

/* progress safety nets: save when the tab hides or closes */
addEventListener('pagehide', saveProg);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveProg(); });

/* ---------- boot ---------- */
$('.nav').innerHTML = Object.entries(TITLES).map(([k, t]) => `<button class="nav-i" data-a="nav" data-v="${k}">${ic(k)}<span>${t}</span></button>`).join('');
$$('[data-ic]').forEach(el => el.insertAdjacentHTML('afterbegin', ic(el.dataset.ic)));
$('[data-a=pip]').disabled = !document.pictureInPictureEnabled;
vid.onvolumechange();
applyTheme();
render(true);
(async () => {
  try { S.movies = await idb('movies', 'readonly', t => t.objectStore('movies').getAll()); }
  catch { toast('Browser storage is unavailable, so imported movies can’t be saved.', 'err'); }
  S.ready = true;
  render(true);
  usage();
  navigator.storage?.persist?.();
})();
