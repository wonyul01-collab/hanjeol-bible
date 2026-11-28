/* 한절 — 한 화면에 한 절, 넘기며 읽는 성경
 * Data stays on the device (localStorage). No login, no ads, no paywall.
 */
'use strict';
(() => {
// Capacitor (Galaxy app) bridge — absent on the web, where everything falls back to browser APIs
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const P = (window.Capacitor && window.Capacitor.Plugins) || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'hanjeol.v1';
const ABBR = ['창','출','레','민','신','수','삿','룻','삼상','삼하','왕상','왕하','대상','대하','스','느','에','욥','시','잠','전','아','사','렘','애','겔','단','호','욜','암','옵','욘','미','나','합','습','학','슥','말',
  '마','막','눅','요','행','롬','고전','고후','갈','엡','빌','골','살전','살후','딤전','딤후','딛','몬','히','약','벧전','벧후','요일','요이','요삼','유','계'];
const ALIAS = { '요한1서': 61, '요한2서': 62, '요한3서': 63, '요한이서': 62, '요한삼서': 63, '요1': 61, '요2': 62, '요3': 63, '시편': 18, '계시록': 65 };
// 오늘의 말씀 후보 (책 번호 0부터, 장·절 1부터)
const TODAY = [[18,23,1],[42,3,16],[19,3,5],[22,41,10],[49,4,13],[44,8,28],[23,29,11],[39,11,28],[5,1,9],[18,46,1],[22,40,31],[49,4,6],
  [44,12,2],[47,2,20],[48,2,8],[45,13,4],[57,11,1],[18,119,105],[39,6,33],[42,14,6],[58,1,5],[59,5,7],[24,3,22],[18,37,5],[19,16,9],
  [42,16,33],[44,15,13],[51,5,16],[18,121,1],[18,34,8],[39,5,14],[45,10,13],[22,26,3],[61,4,18],[43,1,8],[18,1,1],[18,91,1],[46,5,17],
  [57,12,1],[39,7,7],[42,15,5],[18,139,14],[33,1,7],[18,27,1],[44,5,8],[50,3,23],[22,43,2],[40,11,24],[18,103,2],[54,1,7],[58,1,2],[18,18,2],
  [49,4,19],[47,5,22],[45,16,13],[61,1,9],[18,62,1],[22,55,8],[42,11,25],[39,22,37]];

/* ---------- 상태 ---------- */
let BIBLE = null, KJV = null, N = 0;
let gb, gc, gv, start; // 전역 번호 ↔ 책·장·절
const defaults = () => ({ v: 1, set: { font: 1, kjv: false, auto: true, rate: 1, hint: false }, mode: 'seq', seqPos: 0, todayPos: null, todayKey: '',
  saved: {}, days: {}, read: '' });
let S = load();
let readBits;
function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.v === 1) return Object.assign(defaults(), o, { set: Object.assign(defaults().set, o.set) }); } catch (e) {}
  return defaults();
}
let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
function saveNow() {
  S.read = bitsToB64(readBits);
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('저장 공간이 가득 찼습니다. 설정에서 기록을 내보내 주세요.'); }
}
function bitsToB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s); }
function b64ToBits(b, n) { const u = new Uint8Array(Math.ceil(n / 8)); if (!b) return u; try { const s = atob(b); for (let i = 0; i < s.length && i < u.length; i++) u[i] = s.charCodeAt(i); } catch (e) {} return u; }
const isRead = g => (readBits[g >> 3] >> (g & 7)) & 1;
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function today() { const k = dayKey(); return S.days[k] || (S.days[k] = { n: 0, s: 0 }); }

/* ---------- 본문 ---------- */
const text = g => BIBLE.text[gb[g]][gc[g]][gv[g]];
const ref = g => `${BIBLE.books[gb[g]]} ${gc[g] + 1}:${gv[g] + 1}`;
const shortRef = g => `${ABBR[gb[g]]} ${gc[g] + 1}:${gv[g] + 1}`;
const chLen = (b, c) => BIBLE.text[b][c].length;
const gOf = (b, c, v) => start[b][c] + v;
function enText(g) { try { return KJV ? KJV.text[gb[g]][gc[g]][gv[g]] || '' : ''; } catch (e) { return ''; } }

function index() {
  N = 0; start = BIBLE.text.map(bk => bk.map(ch => { const s = N; N += ch.length; return s; }));
  gb = new Uint8Array(N); gc = new Uint8Array(N); gv = new Uint8Array(N);
  BIBLE.text.forEach((bk, b) => bk.forEach((ch, c) => ch.forEach((_, v) => { const g = start[b][c] + v; gb[g] = b; gc[g] = c; gv[g] = v; })));
  readBits = b64ToBits(S.read, N);
}

async function fetchJSON(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total || !onProgress) return res.json();
  const rd = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got / total); }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(all));
}

/* ---------- 읽기 흐름(피드) ---------- */
let randomList = [], savedList = [];
let k = 0; // 지금 흐름 안의 자리
function todayVerse(d = new Date()) {
  const n = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5) + d.getFullYear() * 7;
  const [b, c, v] = TODAY[n % TODAY.length];
  return gOf(b, c - 1, v - 1);
}
function feedGet(i) {
  if (i < 0) return null;
  if (S.mode === 'random') { while (randomList.length <= i) randomList.push(Math.floor(Math.random() * N)); return randomList[i]; }
  if (S.mode === 'saved') return i < savedList.length ? savedList[i] : null;
  return i < N ? i : null; // seq, today 는 성경 순서 그대로
}
function feedEnd(i) { return S.mode === 'saved' ? i === savedList.length : (S.mode !== 'random' && i === N); }
function setMode(m, at) {
  stopSpeak();
  S.mode = m;
  if (m === 'seq') k = at != null ? at : S.seqPos;
  else if (m === 'today') {
    const tv = todayVerse();
    if (S.todayKey !== dayKey()) { S.todayKey = dayKey(); S.todayPos = tv; }
    k = at != null ? at : (S.todayPos ?? tv);
  } else if (m === 'random') { randomList = at != null ? [at] : []; k = 0; }
  else if (m === 'saved') { savedList = sortedSaved('all', 'bible').map(x => x.g); k = at || 0; }
  $$('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  save(); render();
}

/* ---------- 화면 그리기 ---------- */
const stage = $('#stage');
let slides = [];
function slideHTML(i) {
  if (feedEnd(i)) {
    const msg = S.mode === 'saved' ? ['저장한 구절을 모두 넘겼습니다', '「통독」을 누르면 읽던 자리로 돌아갑니다.'] : ['성경 66권을 끝까지 넘겼습니다', '「기록」에서 안 읽은 책을 골라 이어 읽을 수 있습니다.'];
    return `<div class="slide end"><div class="body"><h2>${msg[0]}</h2><p class="note">${msg[1]}</p></div></div>`;
  }
  const g = feedGet(i); if (g == null) return null;
  const sv = S.saved[g] || {};
  const b = gb[g], c = gc[g], v = gv[g], len = chLen(b, c);
  const isToday = S.mode === 'today' && g === todayVerse();
  const en = S.set.kjv ? enText(g) : '';
  return `<div class="slide${sv.hl ? ' hl-' + sv.hl : ''}${isToday ? ' today-card' : ''}" data-g="${g}">
    <div class="ref">${esc(ref(g))}${isRead(g) ? '<span class="chip">읽음</span>' : ''}</div>
    <div class="body">
      <p class="ko"><mark>${esc(text(g))}</mark></p>
      ${en ? `<p class="en" lang="en">${esc(en)}</p>` : ''}
      ${sv.note ? `<div class="memo">${esc(sv.note)}</div>` : ''}
      <button class="ctx" data-act="chapter">${c + 1}장 전체 보기</button>
    </div>
    <div class="foot"><span>${c + 1}장 ${v + 1}/${len}절</span><div class="bar"><i style="width:${((v + 1) / len * 100).toFixed(1)}%"></i></div></div>
  </div>`;
}
function render() {
  stage.innerHTML = '';
  slides = [-1, 0, 1].map(d => {
    const h = slideHTML(k + d); if (!h) return null;
    const w = document.createElement('div'); w.innerHTML = h; const el = w.firstElementChild;
    el.style.transform = `translateY(${d * 100}%)`; stage.appendChild(el); return el;
  });
  const g = curG();
  updateRail(g); updateWhere(g); markLater(g);
  if (S.mode === 'seq' && g != null) S.seqPos = k;
  if (S.mode === 'today' && g != null) S.todayPos = k;
  save();
}
const curG = () => feedEnd(k) ? null : feedGet(k);
function updateWhere(g) {
  const w = $('#whereText');
  if (S.mode === 'saved') { w.textContent = `저장한 구절 ${Math.min(k + 1, savedList.length)}/${savedList.length}`; return; }
  if (g == null) { w.textContent = '끝'; return; }
  w.textContent = `${BIBLE.books[gb[g]]} ${gc[g] + 1}장`;
}

/* 읽음 표시: 한 절이 1.2초 이상 화면에 있으면 읽음 */
let readT = 0, lastCounted = -1;
function markLater(g) {
  clearTimeout(readT); if (g == null) return;
  readT = setTimeout(() => {
    if (!isRead(g)) readBits[g >> 3] |= 1 << (g & 7);
    if (g !== lastCounted) { lastCounted = g; today().n++; }
    save();
  }, 1200);
}
/* 말씀 본 시간: 읽기 화면이 보이고 최근 60초 안에 손을 댄 동안만 센다 */
let lastTouch = Date.now();
setInterval(() => {
  if (document.hidden || !$('#v-read').classList.contains('on') || !BIBLE) return;
  if (Date.now() - lastTouch < 60000 || speaking) { today().s += 5; save(); }
}, 5000);

/* ---------- 넘기기(손가락·휠·키보드) ---------- */
let drag = null, anim = false, lastTap = 0, hintDone = S.set.hint;
function setY(dy, withAnim) {
  slides.forEach((el, i) => { if (!el) return; el.style.transition = withAnim ? 'transform .26s cubic-bezier(.2,.8,.2,1)' : 'none'; el.style.transform = `translateY(calc(${(i - 1) * 100}% + ${dy}px))`; });
}
function go(dir) {
  if (anim) return;
  const target = slides[1 + dir];
  if (!target) { setY(0, true); if (dir > 0 && S.mode !== 'random') toast('마지막입니다'); return; }
  anim = true; const H = stage.clientHeight;
  setY(-dir * H, true);
  setTimeout(() => { anim = false; k += dir; render(); if (speaking && S.set.auto) speakCur(); else stopSpeak(); }, 270);
  if (!hintDone) { hintDone = S.set.hint = true; $('#hint').classList.add('gone'); save(); }
}
stage.addEventListener('pointerdown', e => {
  lastTouch = Date.now();
  if (e.target.closest('button')) return;
  drag = { y: e.clientY, x: e.clientX, t: performance.now(), dy: 0, id: e.pointerId };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', e => {
  if (!drag || anim) return;
  let dy = e.clientY - drag.y;
  if ((dy > 0 && !slides[0]) || (dy < 0 && !slides[2])) dy *= 0.3; // 끝에서는 덜 끌림
  drag.dy = dy; setY(dy, false);
});
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null;
  const dt = performance.now() - d.t, H = stage.clientHeight, vel = d.dy / Math.max(dt, 1);
  if (Math.abs(d.dy) < 8 && dt < 300) { setY(0, false); tap(e); return; }
  if (d.dy < -H * 0.18 || (vel < -0.45 && d.dy < -30)) go(1);
  else if (d.dy > H * 0.18 || (vel > 0.45 && d.dy > 30)) go(-1);
  else setY(0, true);
}
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
function tap(e) {
  const now = Date.now();
  if (now - lastTap < 320) { lastTap = 0; heart(true, e.clientX, e.clientY); } else lastTap = now;
}
let wheelAcc = 0, wheelLock = 0;
stage.addEventListener('wheel', e => {
  e.preventDefault(); lastTouch = Date.now();
  if (Date.now() < wheelLock) return;
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 40) { go(wheelAcc > 0 ? 1 : -1); wheelAcc = 0; wheelLock = Date.now() + 450; }
}, { passive: false });
document.addEventListener('keydown', e => {
  if (!$('#v-read').classList.contains('on') || $('#sheet').classList.contains('on') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  lastTouch = Date.now();
  if (['ArrowDown', 'PageDown', ' ', 'j'].includes(e.key)) { e.preventDefault(); go(1); }
  else if (['ArrowUp', 'PageUp', 'k'].includes(e.key)) { e.preventDefault(); go(-1); }
  else if (e.key === 'h') heart();
});
stage.addEventListener('click', e => { const b = e.target.closest('[data-act="chapter"]'); if (b) openChapter(); });

/* ---------- 오른쪽 단추 ---------- */
const ICON = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  hl: '<svg viewBox="0 0 24 24"><path d="M4 20h7M14.5 4.5l5 5L10 19l-5 1 1-5z"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M5 4h10l4 4v12H5zM9 12h6M9 16h4"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M5 9v6h4l5 4V5L9 9zM17.5 8.5a5 5 0 0 1 0 7"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',
};
const rail = document.createElement('div'); rail.className = 'rail';
rail.innerHTML = `<button data-r="heart" aria-label="마음"><i>${ICON.heart}</i><span>마음</span></button>
<button data-r="hl" aria-label="형광펜"><i>${ICON.hl}</i><span>형광펜</span></button>
<button data-r="note" aria-label="메모"><i>${ICON.note}</i><span>메모</span></button>
<button data-r="play" aria-label="듣기"><i>${ICON.play}</i><span>듣기</span></button>
<button data-r="share" aria-label="공유"><i>${ICON.share}</i><span>공유</span></button>
<button data-r="more" aria-label="더 보기"><i>${ICON.more}</i><span>더 보기</span></button>`;
$('#v-read').appendChild(rail);
rail.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; lastTouch = Date.now();
  const g = curG(); if (g == null) return;
  ({ heart: () => heart(), hl: openHL, note: openNote, play: toggleSpeak, share: () => shareCard(g), more: openMore })[b.dataset.r]();
});
function updateRail(g) {
  rail.style.display = g == null ? 'none' : '';
  const sv = (g != null && S.saved[g]) || {};
  rail.querySelector('[data-r="heart"]').classList.toggle('on', !!sv.heart);
  rail.querySelector('[data-r="hl"]').classList.toggle('hl-on', !!sv.hl);
  rail.querySelector('[data-r="note"]').classList.toggle('note-on', !!sv.note);
  rail.querySelector('[data-r="play"]').classList.toggle('speaking', speaking);
}
function patchSaved(g, p) {
  const sv = Object.assign(S.saved[g] || {}, p, { t: Date.now() });
  for (const key of ['heart', 'hl', 'note']) if (!sv[key]) delete sv[key];
  if (!sv.heart && !sv.hl && !sv.note) delete S.saved[g]; else S.saved[g] = sv;
  save();
}
function refreshCur() { const keep = anim; anim = false; render(); anim = keep; }
function heart(onlyOn, x, y) {
  const g = curG(); if (g == null) return;
  const on = !!(S.saved[g] || {}).heart;
  if (onlyOn && on) { burst(x, y); return; }
  patchSaved(g, { heart: on ? 0 : 1 });
  if (!on) burst(x, y);
  updateRail(g); toast(on ? '마음을 뺐습니다' : '마음에 담았습니다 · 「저장」에서 다시 봅니다');
}
function burst(x, y) {
  const r = stage.getBoundingClientRect();
  const el = document.createElement('div'); el.className = 'burst'; el.innerHTML = ICON.heart;
  el.style.left = ((x ?? r.left + r.width / 2) - r.left) + 'px'; el.style.top = ((y ?? r.top + r.height / 2) - r.top) + 'px';
  $('#v-read').appendChild(el); setTimeout(() => el.remove(), 750);
}

/* ---------- 아래에서 올라오는 판 ---------- */
function sheet(title, html, onOpen) {
  $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = html;
  $('#sheet').classList.add('on'); $('#scrim').classList.add('on');
  onOpen && onOpen($('#sheetBody'));
}
function closeSheet() { $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on'); }
$('#sheetClose').onclick = closeSheet; $('#scrim').onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function openHL() {
  const g = curG(); const cur = (S.saved[g] || {}).hl;
  const cols = [['y', '노랑', 'rgba(255,209,102,.35)'], ['g', '초록', 'rgba(94,224,160,.32)'], ['b', '파랑', 'rgba(127,178,255,.35)'], ['p', '보라', 'rgba(196,181,253,.36)']];
  sheet('형광펜 — ' + ref(g), `<div class="colors">${cols.map(c => `<button data-c="${c[0]}" class="${cur === c[0] ? 'sel' : ''}" style="background:${c[2]}">${c[1]}</button>`).join('')}
    <button data-c="" style="background:var(--btn)">지우기</button></div><p class="note">색으로 나눠 두면 「저장」에서 모아 볼 수 있습니다.</p>`, body => {
    body.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; patchSaved(g, { hl: b.dataset.c }); closeSheet(); refreshCur(); toast(b.dataset.c ? '형광펜을 칠했습니다' : '형광펜을 지웠습니다'); };
  });
}
function openNote() {
  const g = curG(); const cur = (S.saved[g] || {}).note || '';
  sheet('메모 — ' + ref(g), `<p class="note" style="font-family:var(--serif);color:var(--text)">${esc(text(g))}</p>
    <textarea id="noteText" placeholder="이 말씀에서 받은 마음, 설교 메모, 기도 제목을 적어 두세요">${esc(cur)}</textarea>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="noteSave">저장</button>${cur ? '<button class="btn" id="noteDel">메모 지우기</button>' : ''}</div>
    <p class="note">메모는 적는 동안에도 자동으로 저장됩니다. 판을 닫아도 사라지지 않습니다.</p>`, body => {
    const ta = $('#noteText', body); setTimeout(() => ta.focus(), 260);
    ta.oninput = () => patchSaved(g, { note: ta.value.trim() });
    $('#noteSave', body).onclick = () => { patchSaved(g, { note: ta.value.trim() }); closeSheet(); refreshCur(); toast('메모를 저장했습니다'); };
    const d = $('#noteDel', body); if (d) d.onclick = () => { patchSaved(g, { note: '' }); closeSheet(); refreshCur(); toast('메모를 지웠습니다'); };
  });
}
function openChapter(g = curG()) {
  const b = gb[g], c = gc[g];
  const vs = BIBLE.text[b][c];
  sheet(`${BIBLE.books[b]} ${c + 1}장`, `<div class="chapter">${vs.map((t, v) => `<p data-v="${v}" class="${v === gv[g] ? 'cur' : ''}"><sup>${v + 1}</sup>${esc(t)}</p>`).join('')}</div>
    <p class="note">절을 누르면 그 절부터 넘겨 읽습니다.</p>`, body => {
    const cur = $('.cur', body); if (cur) setTimeout(() => cur.scrollIntoView({ block: 'center' }), 280);
    body.onclick = e => { const p = e.target.closest('p[data-v]'); if (!p) return; closeSheet(); jump(gOf(b, c, +p.dataset.v)); };
  });
}
function openMore() {
  const g = curG();
  sheet(ref(g), `<div class="menu-list">
    <button data-m="chapter">${ICON.book}${gc[g] + 1}장 전체 보기</button>
    <button data-m="copy">${ICON.copy}구절 글로 복사</button>
    <button data-m="share">${ICON.share}이미지 카드로 보내기</button>
    <button data-m="send">${ICON.share}부모님께 한절 보내기</button>
    <button data-m="report">${ICON.flag}본문 오류 알리기</button></div>`, body => {
    body.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m;
      if (m === 'chapter') { openChapter(g); return; }
      if (m === 'send') { sendApp(); return; }
      closeSheet();
      if (m === 'copy') copy(`${text(g)}\n— ${ref(g)} (개역한글)`, '구절을 복사했습니다');
      if (m === 'share') shareCard(g);
      if (m === 'report') copy(`[한절 본문 오류 신고]\n위치: ${ref(g)} (개역한글)\n지금 본문: ${text(g)}\n바른 본문: \n기기: ${navigator.userAgent}`, '신고 내용을 복사했습니다. 「바른 본문」을 적어 보내 주세요');
    };
  });
}
async function copy(s, msg) {
  try { await navigator.clipboard.writeText(s); toast(msg); }
  catch (e) { const t = document.createElement('textarea'); t.value = s; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast(msg); }
}

/* ---------- 책·장 고르기 ---------- */
$('#whereBtn').onclick = () => {
  const g = curG() ?? S.seqPos;
  const bookBtn = b => {
    const done = BIBLE.text[b].every((ch, c) => chapterDone(b, c));
    return `<button data-b="${b}" class="${b === gb[g] ? 'cur' : ''}${done ? ' read' : ''}">${esc(BIBLE.books[b])}</button>`;
  };
  sheet('어디를 읽을까요', `<div class="label">구약 39권</div><div class="grid-books">${[...Array(39).keys()].map(bookBtn).join('')}</div>
    <div class="label">신약 27권</div><div class="grid-books">${[...Array(27).keys()].map(i => bookBtn(i + 39)).join('')}</div>`, body => {
    body.onclick = e => { const b = e.target.closest('[data-b]'); if (b) pickChapter(+b.dataset.b, g); };
  });
};
function chapterDone(b, c) { const s = start[b][c], n = chLen(b, c); for (let i = 0; i < n; i++) if (!isRead(s + i)) return false; return true; }
function pickChapter(b, g) {
  const n = BIBLE.text[b].length;
  sheet(`${BIBLE.books[b]} — ${n}장`, `<div class="grid-ch">${[...Array(n).keys()].map(c => `<button data-c="${c}" class="${b === gb[g] && c === gc[g] ? 'cur' : ''}${chapterDone(b, c) ? ' read' : ''}">${c + 1}</button>`).join('')}</div>
    <p class="note">초록색은 다 읽은 장입니다.</p>`, body => {
    body.onclick = e => { const c = e.target.closest('[data-c]'); if (!c) return; closeSheet(); jump(gOf(b, +c.dataset.c, 0)); };
  });
}
function jump(g) { show('read'); setMode('seq', g); }

/* ---------- 읽기 방식 ---------- */
$$('.modes button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

/* ---------- 듣기 ---------- */
let speaking = false, voice = null;
function pickVoice() { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /ko/i.test(v.lang) && /Google|Natural|Neural|Yuna|SunHi/i.test(v.name)) || vs.find(v => /ko/i.test(v.lang)) || null; }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function toggleSpeak() {
  if (!NATIVE && !('speechSynthesis' in window)) { toast('이 기기는 읽어 주기를 지원하지 않습니다'); return; }
  if (speaking) { stopSpeak(); toast('듣기를 멈췄습니다'); return; }
  speaking = true; speakCur();
  if (!NATIVE && !voice) toast('한국어 목소리가 없으면 기기 설정에서 한국어 음성을 내려받아 주세요');
}
let speakSeq = 0;
function speakCur() {
  const g = curG(); if (g == null) { stopSpeak(); return; }
  if (NATIVE) { // Galaxy: Android TTS engine (Samsung/Google Korean voice)
    const my = ++speakSeq;
    P.TextToSpeech.stop().catch(() => {}).then(() => P.TextToSpeech.speak({ text: text(g), lang: 'ko-KR', rate: +S.set.rate || 1, category: 'playback' }))
      .then(() => { if (!speaking || my !== speakSeq) return; if (S.set.auto && slides[2]) go(1); else stopSpeak(); })
      .catch(() => { if (my === speakSeq) { stopSpeak(); toast('기기 설정 > 일반 > 텍스트 음성 변환에서 한국어를 켜 주세요'); } });
    updateRail(g); return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text(g));
  u.lang = 'ko-KR'; if (voice) u.voice = voice; u.rate = +S.set.rate || 1;
  u.onend = () => { if (!speaking) return; if (S.set.auto) { if (slides[2]) go(1); else stopSpeak(); } else stopSpeak(); };
  speechSynthesis.speak(u); updateRail(g);
}
function stopSpeak() {
  speaking = false; speakSeq++;
  if (NATIVE) P.TextToSpeech.stop().catch(() => {}); else try { speechSynthesis.cancel(); } catch (e) {}
  if (BIBLE) updateRail(curG());
}

/* ---------- 이미지 카드 공유 ---------- */
async function shareCard(g) {
  toast('카드를 만드는 중입니다');
  try { await document.fonts.load('600 60px "Noto Serif KR"'); await document.fonts.load('700 34px "Noto Sans KR"'); } catch (e) {}
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  x.fillStyle = '#0b0d12'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#d9264a'; x.fillRect(96, 150, 72, 8);
  const body = text(g), pad = 96, maxW = W - pad * 2;
  let size = 68, lines;
  const wrap = sz => {
    x.font = `600 ${sz}px "Noto Serif KR", serif`;
    const out = []; let line = '';
    for (const word of body.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (x.measureText(t).width <= maxW) { line = t; continue; }
      if (line) out.push(line);
      line = word;
      while (x.measureText(line).width > maxW) { let i = line.length; while (i > 1 && x.measureText(line.slice(0, i)).width > maxW) i--; out.push(line.slice(0, i)); line = line.slice(i); }
    }
    if (line) out.push(line); return out;
  };
  for (;;) { lines = wrap(size); if (lines.length * size * 1.6 < 820 || size <= 38) break; size -= 4; }
  x.fillStyle = '#e6e8ee'; x.textBaseline = 'top';
  const top = 230 + Math.max(0, (820 - lines.length * size * 1.6) / 2);
  lines.forEach((l, i) => x.fillText(l, pad, top + i * size * 1.6));
  x.font = '700 38px "Noto Sans KR", sans-serif'; x.fillStyle = '#ff4d6d'; x.fillText(ref(g), pad, 1110);
  x.font = '600 28px "Noto Sans KR", sans-serif'; x.fillStyle = '#8b93a7'; x.fillText('개역한글 · 한절 — 넘기며 읽는 성경', pad, 1170);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const file = new File([blob], `hanjeol_${shortRef(g).replace(/[\s:]/g, '_')}.png`, { type: 'image/png' });
  if (NATIVE) { // Galaxy: write to cache and open the Android share sheet (KakaoTalk etc.)
    try {
      const data = cv.toDataURL('image/png').split(',')[1];
      const name = `card_${gb[g]}_${gc[g]}_${gv[g]}.png`;
      await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
      const { uri } = await P.Filesystem.getUri({ path: name, directory: 'CACHE' });
      await P.Share.share({ title: ref(g), text: `${body}\n— ${ref(g)}`, files: [uri], dialogTitle: '말씀 카드 보내기' });
      return;
    } catch (e) { if (/cancel/i.test(String(e && e.message))) return; }
  }
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: `${body}\n— ${ref(g)}` }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob);
  sheet('말씀 카드', `<img src="${url}" alt="${esc(ref(g))} 말씀 카드" style="width:100%;border-radius:12px;border:1px solid var(--line)">
    <p class="note">휴대폰은 그림을 길게 눌러 저장하거나 공유하세요. 컴퓨터는 오른쪽 단추로 「이미지 복사」 뒤 카톡에 붙여 넣으면 됩니다.</p>
    <div class="row"><button class="btn primary" id="cardSave">그림 파일로 받기</button><button class="btn" id="cardCopy">구절 글로 복사</button></div>`, el => {
    $('#cardSave', el).onclick = () => { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); };
    $('#cardCopy', el).onclick = () => copy(`${body}\n— ${ref(g)} (개역한글)`, '구절을 복사했습니다');
  });
}

/* ---------- 화면 바꾸기 ---------- */
function show(v) {
  $$('.view').forEach(el => el.classList.toggle('on', el.id === 'v-' + v));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#top').classList.toggle('hide-modes', v !== 'read');
  if (v !== 'read') stopSpeak();
  if (v === 'saved') drawSaved();
  if (v === 'log') drawLog();
  if (v === 'set') drawSet();
  if (v === 'search') setTimeout(() => $('#q').focus(), 50);
  if (v === 'read') { render(); stage.focus({ preventScroll: true }); }
}
$$('#tabs button').forEach(b => b.onclick = () => show(b.dataset.v));

/* ---------- 찾기 ---------- */
function findBook(s) {
  s = s.replace(/\s/g, '');
  if (ALIAS[s] != null) return ALIAS[s];
  let i = BIBLE.books.indexOf(s); if (i >= 0) return i;
  i = ABBR.indexOf(s); if (i >= 0) return i;
  i = BIBLE.books.findIndex(n => n.startsWith(s)); return i;
}
function parseRef(q) {
  const m = q.trim().match(/^([1-3]?\s*[가-힣]+)\s*(\d+)\s*(?:장|:|편|\.)?\s*(?:(\d+)\s*절?)?$/);
  if (!m) return null;
  const b = findBook(m[1]); if (b < 0) return null;
  const c = +m[2] - 1; if (c < 0 || c >= BIBLE.text[b].length) return { err: `${BIBLE.books[b]}은 ${BIBLE.text[b].length}장까지 있습니다` };
  const v = m[3] ? +m[3] - 1 : 0; if (v < 0 || v >= chLen(b, c)) return { err: `${BIBLE.books[b]} ${c + 1}장은 ${chLen(b, c)}절까지 있습니다` };
  return { g: gOf(b, c, v) };
}
$('#searchForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#q').value.trim(), out = $('#results'), info = $('#searchInfo');
  if (!q) { out.innerHTML = ''; return; }
  const r = parseRef(q);
  if (r && r.g != null) { jump(r.g); toast(`${ref(r.g)}로 왔습니다`); return; }
  if (r && r.err) { info.textContent = r.err; out.innerHTML = ''; return; }
  const terms = q.split(/\s+/).filter(Boolean);
  const hits = []; let total = 0;
  for (let g = 0; g < N; g++) { const t = text(g); if (terms.every(w => t.includes(w))) { total++; if (hits.length < 300) hits.push(g); } }
  const rx = new RegExp(terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  info.textContent = total ? `「${q}」이(가) 들어간 구절 ${total.toLocaleString()}개${total > 300 ? ' — 앞의 300개를 보여 줍니다' : ''}` : '';
  out.innerHTML = total ? hits.map(g => `<li data-g="${g}"><div class="r">${esc(ref(g))}</div><div class="t">${esc(text(g)).replace(rx, m => `<em>${m}</em>`)}</div></li>`).join('')
    : `<li class="empty">「${esc(q)}」이(가) 들어간 구절이 없습니다. 개역한글 말투(예: 「사랑하사」「하시니라」)로 바꾸거나 낱말을 줄여 보세요.</li>`;
};
$('#results').onclick = e => { const li = e.target.closest('li[data-g]'); if (li) jump(+li.dataset.g); };

/* ---------- 저장 ---------- */
let sf = 'all', ss = 'bible';
function sortedSaved(f, s) {
  let arr = Object.entries(S.saved).map(([g, v]) => ({ g: +g, ...v }));
  if (f !== 'all') arr = arr.filter(x => x[f]);
  arr.sort(s === 'bible' ? (a, b) => a.g - b.g : (a, b) => b.t - a.t);
  return arr;
}
function drawSaved() {
  if (!BIBLE) return;
  const arr = sortedSaved(sf, ss);
  $('#savedList').innerHTML = arr.length ? arr.map(x => `<li data-g="${x.g}"><div class="r">${esc(ref(x.g))}
      ${x.heart ? '<span class="chip danger">마음</span>' : ''}${x.hl ? '<span class="chip warn">형광펜</span>' : ''}${x.note ? '<span class="chip info">메모</span>' : ''}</div>
      <div class="t">${esc(text(x.g))}</div>${x.note ? `<div class="m">${esc(x.note)}</div>` : ''}</li>`).join('')
    : `<li class="empty">아직 저장한 구절이 없습니다. 읽다가 마음에 닿는 구절을 두 번 누르면 여기에 모입니다.</li>`;
  $('#scrollSaved').style.display = arr.length ? '' : 'none';
}
$('#savedFilter').onclick = e => { const b = e.target.closest('button'); if (!b) return; sf = b.dataset.f; $$('#savedFilter button').forEach(x => x.classList.toggle('on', x === b)); drawSaved(); };
$('#savedSort').onclick = e => { const b = e.target.closest('button'); if (!b) return; ss = b.dataset.s; $$('#savedSort button').forEach(x => x.classList.toggle('on', x === b)); drawSaved(); };
$('#savedList').onclick = e => { const li = e.target.closest('li[data-g]'); if (li) jump(+li.dataset.g); };
$('#scrollSaved').onclick = () => {
  const arr = sortedSaved(sf, ss); show('read');
  S.mode = 'saved'; savedList = arr.map(x => x.g); k = 0;
  $$('.modes button').forEach(b => b.classList.remove('on')); render();
};

/* ---------- 기록 ---------- */
function streak() {
  let n = 0; const d = new Date();
  if (!(S.days[dayKey(d)] || {}).n) d.setDate(d.getDate() - 1);
  while ((S.days[dayKey(d)] || {}).n) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function drawLog() {
  if (!BIBLE) return;
  let readN = 0; for (let g = 0; g < N; g++) readN += isRead(g);
  const t = today(), wd = ['일', '월', '화', '수', '목', '금', '토'];
  const week = [...Array(7).keys()].reverse().map(i => { const d = new Date(); d.setDate(d.getDate() - i); return `<div class="${(S.days[dayKey(d)] || {}).n ? 'done' : ''}">${i ? wd[d.getDay()] : '오늘'}<i></i></div>`; }).join('');
  $('#stats').innerHTML = `<div class="stat"><b>${streak()}일</b><span>연속으로 읽은 날</span></div>
    <div class="stat"><b>${t.n.toLocaleString()}절</b><span>오늘 읽은 구절</span></div>
    <div class="stat"><b>${Math.round(t.s / 60)}분</b><span>오늘 말씀과 보낸 시간</span></div>
    <div class="stat"><b>${Object.keys(S.saved).length}개</b><span>저장한 구절</span></div>
    <div class="stat week">${week}</div>`;
  const pct = readN / N * 100;
  $('#totalBar').style.width = pct.toFixed(2) + '%';
  $('#totalText').textContent = `31,103절 중 ${readN.toLocaleString()}절 읽음 (${pct.toFixed(1)}%) · 하루 85절이면 1년에 한 번 다 읽습니다.`;
  $('#bookProgress').innerHTML = BIBLE.books.map((name, b) => {
    const s = start[b][0], e = b === 65 ? N : start[b + 1][0]; let r = 0; for (let g = s; g < e; g++) r += isRead(g);
    const p = r / (e - s) * 100;
    return `<li data-b="${b}" class="${r === e - s ? 'done' : ''}"><div class="n">${esc(name)}<span>${Math.floor(p)}%</span></div><div class="bar"><i style="width:${p.toFixed(1)}%"></i></div></li>`;
  }).join('');
}
$('#bookProgress').onclick = e => {
  const li = e.target.closest('li[data-b]'); if (!li) return; const b = +li.dataset.b;
  const s = start[b][0], en = b === 65 ? N : start[b + 1][0]; let g = s; while (g < en && isRead(g)) g++;
  jump(g < en ? g : s);
};

/* ---------- 설정 ---------- */
const FONT = [22, 26, 31, 37];
function applyFont() { document.documentElement.style.setProperty('--verse', FONT[S.set.font] + 'px'); }
function drawSet() {
  $$('#fontSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.set.font));
  $$('#rateSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === +S.set.rate));
  $('#optKjv').checked = S.set.kjv; $('#optAuto').checked = S.set.auto;
  $('#notifyPanel').hidden = !NATIVE;
  $('#optNotify').checked = !!S.set.notify;
  $$('#notifySeg button').forEach(b => b.classList.toggle('on', b.dataset.v === (S.set.notifyAt || '07:00')));
}
$('#optNotify').onchange = e => setNotify(e.target.checked);
$('#notifySeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.set.notifyAt = b.dataset.v; drawSet(); save(); if (S.set.notify) setNotify(true); };
$('#fontSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.set.font = +b.dataset.v; applyFont(); drawSet(); save(); };
$('#rateSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.set.rate = +b.dataset.v; drawSet(); save(); };
$('#optAuto').onchange = e => { S.set.auto = e.target.checked; save(); };
$('#optKjv').onchange = async e => {
  S.set.kjv = e.target.checked; save();
  if (S.set.kjv && !KJV) { toast('영어 본문을 불러오는 중입니다'); try { KJV = await fetchJSON('data/kjv.json'); toast('영어 KJV를 함께 보여 줍니다'); } catch (err) { S.set.kjv = false; e.target.checked = false; toast('영어 본문을 불러오지 못했습니다. 인터넷 연결 뒤 다시 켜 주세요'); } }
};
$('#exportBtn').onclick = () => {
  saveNow();
  const json = JSON.stringify(S);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  sheet('기록 내보내기', `<p class="note">아래 단추로 파일을 받거나, 글을 복사해 메모장·카톡 「나와의 채팅」에 붙여 두세요. 새 기기에서는 「기록 가져오기」로 그 파일을 고르면 됩니다.</p>
    <div class="row"><button class="btn primary" id="bkFile">파일로 받기</button><button class="btn" id="bkCopy">글로 복사</button></div>
    <p class="note">저장한 구절 ${Object.keys(S.saved).length}개 · 기록한 날 ${Object.keys(S.days).length}일 · 크기 ${(json.length / 1024).toFixed(0)}KB</p>`, body => {
    $('#bkFile', body).onclick = async () => {
      if (NATIVE) {
        try {
          const name = `hanjeol_backup_${dayKey()}.json`;
          await P.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
          const { uri } = await P.Filesystem.getUri({ path: name, directory: 'CACHE' });
          await P.Share.share({ title: '한절 기록', files: [uri], dialogTitle: '기록 파일 보관하기(카톡 나와의 채팅·드라이브)' });
        } catch (e) { toast('공유를 닫았습니다. 「글로 복사」도 쓸 수 있습니다'); }
        return;
      }
      const a = document.createElement('a'); a.href = url; a.download = `hanjeol_backup_${dayKey()}.json`; a.click(); toast('파일 받기를 눌렀습니다. 안 받아지면 「글로 복사」를 쓰세요'); };
    $('#bkCopy', body).onclick = () => copy(json, '기록을 글로 복사했습니다. 안전한 곳에 붙여 두세요');
  });
};
function importText(s) {
  try {
    const o = JSON.parse(s); if (!o || o.v !== 1) throw 0;
    S = Object.assign(defaults(), o, { set: Object.assign(defaults().set, o.set) }); readBits = b64ToBits(S.read, N);
    saveNow(); applyFont(); drawSet(); toast('기록을 가져왔습니다'); return true;
  } catch (err) { toast('한절 기록이 아닙니다. 「기록 내보내기」로 만든 파일이나 글을 넣어 주세요'); return false; }
}
$('#importFile').onchange = async e => { const f = e.target.files[0]; if (f) importText(await f.text()); e.target.value = ''; };
$('#pasteBtn').onclick = () => sheet('복사해 둔 기록 붙여 넣기', `<textarea id="pasteText" placeholder="「글로 복사」해 둔 기록을 여기에 붙여 넣으세요"></textarea>
  <div class="row" style="margin-top:10px"><button class="btn primary" id="pasteGo">가져오기</button></div>`, el => {
  $('#pasteGo', el).onclick = () => { if (importText($('#pasteText', el).value.trim())) closeSheet(); };
});
$('#resetRead').onclick = () => {
  const b = $('#resetRead');
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 지웁니다'; setTimeout(() => { b.dataset.sure = ''; b.textContent = '읽은 기록 지우기'; }, 3000); return; }
  readBits.fill(0); S.days = {}; S.seqPos = 0; saveNow(); b.dataset.sure = ''; b.textContent = '읽은 기록 지우기'; toast('읽은 기록을 지웠습니다');
};

/* ---------- 매일 아침 말씀 알림 (갤럭시 앱 전용) ---------- */
async function scheduleDaily() {
  if (!NATIVE || !P.LocalNotifications) return;
  const LN = P.LocalNotifications;
  try {
    const pend = await LN.getPending(); if (pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
    if (!S.set.notify) return;
    const [hh, mm] = (S.set.notifyAt || '07:00').split(':').map(Number);
    const list = [];
    for (let i = 0; i < 30; i++) { // each day its own verse, refreshed whenever the app opens
      const d = new Date(); d.setDate(d.getDate() + i); d.setHours(hh, mm, 0, 0);
      if (d <= new Date()) continue;
      const g = todayVerse(d);
      list.push({ id: 1000 + i, title: `오늘의 말씀 · ${ref(g)}`, body: text(g), largeBody: text(g), schedule: { at: d, allowWhileIdle: true }, extra: { g } });
    }
    await LN.schedule({ notifications: list });
  } catch (e) { console.warn('notify', e); }
}
async function setNotify(on) {
  if (on && NATIVE) {
    const p = await P.LocalNotifications.requestPermissions().catch(() => ({ display: 'denied' }));
    if (p.display !== 'granted') { toast('휴대폰 설정 > 알림에서 한절 알림을 허용해 주세요'); S.set.notify = false; drawSet(); save(); return; }
  }
  S.set.notify = on; save(); await scheduleDaily();
  toast(on ? `매일 ${S.set.notifyAt || '07:00'}에 오늘의 말씀을 보내 드립니다` : '말씀 알림을 껐습니다');
}
if (NATIVE && P.LocalNotifications) P.LocalNotifications.addListener('localNotificationActionPerformed', a => {
  const g = a && a.notification && a.notification.extra && a.notification.extra.g;
  if (g != null && BIBLE) { show('read'); setMode('seq', g); }
});

/* ---------- 보내기·선물 받기·아이콘 만들기 ---------- */
const SITE = 'https://wonyul01-collab.github.io/hanjeol-bible/';
// Korean subject particle: 큰아들 → 큰아들이, 철수 → 철수가
const iga = n => { const c = n.charCodeAt(n.length - 1); return n + ((c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28) ? '이' : '가'); };
const UA = navigator.userAgent;
const IN_KAKAO = /KAKAOTALK/i.test(UA), IS_IOS = /iPhone|iPad|iPod/i.test(UA), IS_ANDROID = /Android/i.test(UA);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
window.addEventListener('appinstalled', () => toast('홈 화면에 한절 아이콘을 만들었습니다'));

async function sendApp() {
  const g = curG() ?? todayVerse();
  sheet('부모님께 한절 보내기', `<p class="note">받으시는 분 화면에 「<b id="fromPreview">○○</b> 보내 드린 말씀입니다」라고 나옵니다.</p>
    <input id="fromName" class="searchbar-input" style="width:100%;font-size:17px;padding:12px;border-radius:10px;background:var(--input);border:1px solid var(--line);color:var(--text)" placeholder="보내는 사람 (예: 큰아들, 막내딸)" maxlength="12" value="${esc(S.set.fromName || '')}">
    <p class="note">함께 보낼 말씀: <b>${esc(ref(g))}</b></p>
    <div class="row"><button class="btn primary" id="doSend">카톡으로 보내기</button><button class="btn" id="doCopy">링크 복사</button></div>`, el => {
    const inp = $('#fromName', el), pv = $('#fromPreview', el);
    const upd = () => { pv.textContent = inp.value.trim() ? iga(inp.value.trim()) : '사랑하는 분이'; }; upd(); inp.oninput = upd;
    const link = () => {
      const name = inp.value.trim(); S.set.fromName = name; save();
      const q = new URLSearchParams({ v: `${gb[g] + 1}-${gc[g] + 1}-${gv[g] + 1}` }); if (name) q.set('from', name);
      return `${SITE}?${q}`;
    };
    const msg = () => `${inp.value.trim() ? iga(inp.value.trim()) + ' ' : ''}보내 드리는 오늘의 말씀이에요.\n「${text(g)}」 — ${ref(g)}\n\n누르면 바로 열려요. 큰 글씨로 한 절씩 넘겨 보세요(무료·가입 없음).`;
    $('#doSend', el).onclick = async () => {
      const url = link();
      try { if (NATIVE) { await P.Share.share({ title: '한절 — 오늘의 말씀', text: msg(), url, dialogTitle: '부모님께 보내기' }); return; }
        if (navigator.share) { await navigator.share({ title: '한절 — 오늘의 말씀', text: msg(), url }); return; } } catch (e) { if (/abort|cancel/i.test(String(e && (e.name || e.message)))) return; }
      copy(`${msg()}\n${url}`, '보낼 글과 링크를 복사했습니다. 카톡 대화방에 붙여 넣으세요');
    };
    $('#doCopy', el).onclick = () => copy(`${msg()}\n${link()}`, '보낼 글과 링크를 복사했습니다. 카톡 대화방에 붙여 넣으세요');
  });
}

async function installApp() {
  if (STANDALONE || NATIVE) { toast('이미 앱으로 쓰고 계십니다'); return; }
  if (IN_KAKAO) {
    if (IS_ANDROID) { location.href = 'intent://' + location.href.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end'; return; }
    sheet('사파리로 열어 주세요', `<ol class="steps"><li>오른쪽 아래 <b>⋯ 또는 공유 단추</b>를 누릅니다</li><li><b>「Safari로 열기」</b>를 누릅니다</li><li>열린 화면에서 다시 이 단추를 누릅니다</li></ol>`);
    return;
  }
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; if (r && r.outcome === 'accepted') toast('홈 화면에 한절 아이콘을 만들었습니다'); return; }
  if (IS_IOS) { sheet('아이폰 홈 화면에 아이콘 만들기', `<ol class="steps"><li>화면 아래 <b>공유 단추(네모에 위쪽 화살표)</b>를 누릅니다</li><li>아래로 내려 <b>「홈 화면에 추가」</b>를 누릅니다</li><li>오른쪽 위 <b>「추가」</b>를 누르면 끝입니다</li></ol>`); return; }
  sheet('홈 화면에 아이콘 만들기', `<ol class="steps"><li>오른쪽 위 <b>⋮ (점 세 개)</b>를 누릅니다</li><li><b>「홈 화면에 추가」</b> 또는 <b>「앱 설치」</b>를 누릅니다</li><li><b>「추가」</b>를 누르면 끝입니다</li></ol>`);
}

function showGift(fromName, g) {
  if (S.set.font < 2) { S.set.font = 2; applyFont(); save(); } // 어르신 기본: 더 크게
  $('#giftFrom').textContent = `${fromName ? iga(fromName) : '사랑하는 분이'} 보내 드린 말씀입니다`;
  $('#giftVerse').textContent = text(g); $('#giftRef').textContent = ref(g);
  $('#giftInstall').hidden = STANDALONE || NATIVE;
  $('#gift').hidden = false;
  $('#giftRead').onclick = () => { $('#gift').hidden = true; setMode('seq', g); };
  $('#giftInstall').onclick = installApp;
}
$('#sendApp').onclick = sendApp;
$('#installApp').onclick = installApp;

/* ---------- 알림 문구 ---------- */
let toastT = 0;
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }

/* ---------- 시작 ---------- */
async function boot() {
  applyFont();
  if (hintDone) $('#hint').classList.add('gone');
  try {
    BIBLE = await fetchJSON('data/krv.json', p => { $('#loadBar').style.width = (p * 100).toFixed(0) + '%'; });
  } catch (e) {
    $('#loadingText').innerHTML = '성경 본문을 불러오지 못했습니다.<br>인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = '다시 시도'; b.onclick = () => location.reload();
    $('#loading > div').appendChild(b); return;
  }
  index();
  scheduleDaily();
  if (ABBR.length !== 66 || BIBLE.books.length !== 66) console.warn('book table mismatch');
  if (S.set.kjv) fetchJSON('data/kjv.json').then(d => { KJV = d; render(); }).catch(() => {});
  $('#loading').classList.add('gone');
  // deep link: #v23-49-15 = book 23 (1-based), chapter 49, verse 15
  const dl = location.hash.match(/^#v(\d{1,2})-(\d{1,3})-(\d{1,3})$/);
  // gift link: ?v=23-49-15&from=큰아들
  const qp = new URLSearchParams(location.search), qv = (qp.get('v') || '').match(/^(\d{1,2})-(\d{1,3})-(\d{1,3})$/);
  const okRef = m => m && BIBLE.text[m[1] - 1] && BIBLE.text[m[1] - 1][m[2] - 1] && +m[3] >= 1 && +m[3] <= chLen(m[1] - 1, m[2] - 1);
  if (okRef(qv)) { const g = gOf(qv[1] - 1, qv[2] - 1, qv[3] - 1); setMode('seq', g); showGift((qp.get('from') || '').slice(0, 12), g); }
  else if (okRef(dl)) setMode('seq', gOf(dl[1] - 1, dl[2] - 1, dl[3] - 1));
  else setMode(S.mode === 'saved' ? 'seq' : S.mode);
  stage.focus({ preventScroll: true });
}
document.addEventListener('visibilitychange', () => { if (document.hidden && BIBLE) saveNow(); });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
})();
