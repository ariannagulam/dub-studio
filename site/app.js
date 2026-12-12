// DUB/STUDIO — інтерфейс, кімнати, студія, фінал
(function () {
  const E = window.DubEngine, Clips = window.DubClips, LANGS = { ...window.DUB_LANGS };
  const REPO = 'https://github.com/ariannagulam/dub-studio';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = s => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
  const COLORS = ['#ff3b30', '#7b5cff', '#00d1a0', '#ffb800', '#ff4fd8', '#2fa8ff', '#b4ff39', '#ff8a3d'];
  const store = { get(k, d) { try { const v = localStorage.getItem('dub.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('dub.' + k, JSON.stringify(v)); } catch {} } };

  const S = {
    me: { id: null, name: store.get('name', ''), color: store.get('color', COLORS[0]) },
    ws: null, connected: false, publicRooms: [], userClips: [], clipsVersion: -1,
    privClips: [], received: [], privErr: '',
    mode: null, room: null, takes: {}, round: -1, rec: null, screen: null, prevScreen: 'home',
    lib: { lang: store.get('lang', 'uk'), genre: 'all', q: '' }, pendingJoin: new URLSearchParams(location.search).get('room')
  };

  // ---------- Загальне ----------
  function show(name) {
    if (S.screen && S.screen !== name && S.screen !== 'name') S.prevScreen = S.screen;
    S.screen = name;
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + name));
    stopThumbAnim();
    if (name !== 'room') roomPlayer && roomPlayer.stop();
    if (name !== 'studio') studioPlayer && studioPlayer.stop();
    if (name !== 'final') finalPlayer && finalPlayer.stop();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }
  let toastT;
  function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
  function setMe() { $('meName').textContent = S.me.name || 'Гравець'; $('meColor').style.background = S.me.color; }


  // степери
  const limits = { maxPlayers: [1, 8], localPlayers: [1, 8], roomMax: [1, 8] };
  document.querySelectorAll('.stepper').forEach(st => st.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const out = $(st.dataset.for), [mn, mx] = limits[st.dataset.for];
    let v = Math.min(mx, Math.max(mn, (+out.value || +out.textContent) + (+b.dataset.d)));
    if (st.dataset.for === 'roomMax' && S.room) v = Math.max(v, S.room.players.length);
    out.value = v; out.textContent = v;
    st.dispatchEvent(new CustomEvent('change', { detail: v }));
  }));
  function segValue(seg) { return seg.querySelector('.on')?.dataset.v; }
  document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !b.dataset.v) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    seg.dispatchEvent(new CustomEvent('change', { detail: b.dataset.v }));
  }));

  // ---------- Бібліотека даних ----------
  const allDefs = () => [...S.privClips, ...S.received, ...S.userClips, ...Clips.builtin.map(d => ({ ...d, type: 'canvas', mini: true }))];
  const getDef = id => allDefs().find(d => d.id === id) || null;
  const resolve = (id, lang) => { const d = getDef(id); return d ? Clips.resolve(d, lang) : null; };
  const defTitle = (d, lang) => d.type === 'video' ? Clips.resolve(d, lang).title : (d.title[lang] || d.title.en);
  const defLangs = d => d.type === 'video' ? Object.keys(d.langs || {}) : Object.keys(d.title);
  // справжні кліпи з фільмів: library/manifest.json (збирає GitHub Actions)
  async function loadUserClips() {
    try { S.userClips = (await (await fetch('library/manifest.json', { cache: 'no-cache' })).json()).map(c => ({ ...c, type: 'video' })); } catch { S.userClips = []; }
    S.userClips.forEach(c => Object.keys(c.langs || {}).forEach(l => { if (!LANGS[l]) LANGS[l] = Clips.langName(l); }));
    fillLangs();
    if (S.screen === 'lib') renderLib();
    if (S.screen === 'home') renderHome();
  }
  function fillLangs() {
    document.querySelectorAll('.langSel').forEach(sel => { const v = sel.value || S.lib.lang; sel.innerHTML = Object.entries(LANGS).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join(''); sel.value = LANGS[v] ? v : 'uk'; });
    $('libLang').innerHTML = Object.keys(LANGS).map(k => `<button data-v="${k}" title="${esc(LANGS[k])}">${k.toUpperCase()}</button>`).join('');
  }

  // мініатюра
  function drawThumb(cv, def, t) {
    const c = cv.getContext('2d');
    if (def.type === 'video') { c.fillStyle = '#111'; c.fillRect(0, 0, cv.width, cv.height); return; }
    def.render(c, t, cv.width, cv.height, null);
  }
  const thumbT = def => def.lines[0] ? def.lines[0].start + 0.6 : 2;
  let thumbAnim = null;
  function startThumbAnim(cv, def) {
    stopThumbAnim(); const t0 = performance.now();
    const loop = () => {
      const t = ((performance.now() - t0) / 1000 + 1) % def.duration;
      const line = def.lines.find(l => t >= l.start && t <= l.end);
      def.render(cv.getContext('2d'), t, cv.width, cv.height, line ? line.role : null);
      thumbAnim = requestAnimationFrame(loop);
    };
    thumbAnim = requestAnimationFrame(loop);
  }
  function stopThumbAnim() { if (thumbAnim) cancelAnimationFrame(thumbAnim); thumbAnim = null; }

  // ---------- Мережа (P2P, без власного сервера) ----------
  function connect() {
    DubNet.onMessage = onMsg;
    DubNet.onStatus = on => setNet(on);
    DubNet.init();
  }
  function setNet(on) { S.connected = on; const n = $('net'); n.textContent = on ? 'онлайн' : 'офлайн'; n.classList.toggle('on', on); if (S.screen === 'home') renderHome(); }
  function send(m) { if (DubNet.send(m)) return true; toast('Немає з’єднання — перевір інтернет'); return false; }
  function sendName() { if (S.connected && S.me.name) DubNet.send({ type: 'name', name: S.me.name, color: S.me.color }); }

  function onMsg(m) {
    switch (m.type) {
      case 'hello':
        S.me.id = m.id; sendName();
        if (S.pendingJoin && S.me.name) { send({ type: 'join', code: S.pendingJoin }); S.pendingJoin = null; }
        break;
      case 'lobby': S.publicRooms = m.rooms || []; if (S.screen === 'home') renderHome(); break;
      case 'room': S.mode = 'net'; onRoom(m.room); break;
      case 'take': onTake(m); break;
      case 'needClip': sendClipTo(m.from, m.clipId); break;
      case 'clipMeta': onClipMeta(m); break;
      case 'clipPart': onClipPart(m); break;
      case 'left': if (S.mode === 'net') { S.room = null; S.mode = null; S.takes = {}; S.rec = null; document.body.classList.remove('is-host'); show('home'); renderHome(); } break;
      case 'error': toast(m.text); break;
      case 'status': if (S.screen === 'studio' && m.state === 'recording' && !(studioPlayer && studioPlayer.playing)) flashStage(`${nameOf(m.by)} записує репліку…`, 4000); break;
    }
  }

  // ---------- Стан кімнати (мережа або локально) ----------
  const isHost = () => S.mode === 'local' || (S.room && S.room.host === S.me.id);
  const people = () => S.room ? [...S.room.players, ...(S.room.spectators || [])] : [];
  const player = id => people().find(p => p.id === id);
  const nameOf = id => player(id)?.name || 'Гравець';
  const colorOf = id => player(id)?.color || '#666';
  let clipMemo = { k: null, v: null };
  const curClip = () => {
    if (!S.room || !S.room.clipId) return null;
    const k = S.room.clipId + '|' + S.room.lang + '|' + S.userClips.length + '|' + S.privClips.length + '|' + S.received.length;
    if (clipMemo.k !== k) clipMemo = { k, v: resolve(S.room.clipId, S.room.lang) };
    return clipMemo.v;
  };
  const myTurn = () => S.room && S.room.phase === 'studio' && (S.mode === 'local' || S.room.assign[S.room.turn] === S.me.id);

  function action(type, data = {}) {
    if (S.mode === 'net') return send({ type, ...data });
    const r = { ...S.room, takes: { ...S.room.takes } };
    if (type === 'settings') Object.assign(r, data);
    if (type === 'start') { r.phase = 'studio'; r.turn = 0; r.takes = {}; r.skipped = []; r.round++; r.assign = DubNet.cast(data.roles || Array.from({ length: data.lineCount }, (_, i) => 'l' + i), r.players.map(p => p.id)); }
    if (type === 'take') { r.takes[data.line] = data.by; r.turn++; if (r.turn >= r.assign.length) r.phase = 'final'; }
    if (type === 'skip') { r.skipped = [...r.skipped, r.turn]; r.turn++; if (r.turn >= r.assign.length) r.phase = 'final'; }
    if (type === 'toLobby') { r.phase = 'lobby'; r.takes = {}; r.assign = []; r.turn = 0; }
    onRoom(r);
  }

  function onRoom(room) {
    const prev = S.room; S.room = room;
    needClip(room);
    if (S.mode === 'net') { const meP = room.players.concat(room.spectators || []).find(p => p.id === S.me.id); if (meP && meP.color !== S.me.color) { S.me.color = meP.color; setMe(); } }
    if (room.round !== S.round) { S.round = room.round; if (room.phase !== 'final') S.takes = {}; }
    document.body.classList.toggle('is-host', isHost());
    if (room.phase === 'lobby') {
      S.rec = null;
      if (S.screen !== 'lib') show('room');
      renderRoom(); if (S.screen === 'lib') renderLib();
    } else if (room.phase === 'studio') {
      if (S.screen !== 'studio') { show('studio'); enterStudio(); }
      const turnChanged = !prev || prev.turn !== room.turn || prev.phase !== 'studio' || prev.round !== room.round;
      if (turnChanged) { S.rec = null; if (myTurn() && S.mode === 'net') { toast('Твоя черга!'); ding(); } }
      renderStudio();
    } else if (room.phase === 'final') {
      if (S.screen !== 'final') { show('final'); enterFinal(); } else renderFinal();
    }
  }

  async function onTake(m) {
    if (!S.room) return;
    if (m.round > S.round) { S.round = m.round; S.takes = {}; }
    if (m.round < S.round) return;
    try {
      const wav = E.unb64(m.wav);
      const buffer = await E.decode(E.ctx(), wav);
      S.takes[m.line] = { t0: m.t0, buffer, wav, by: m.by };
    } catch (e) { console.warn('Не вдалося декодувати дубль', e); return; }
    if (S.screen === 'studio') {
      renderStudio();
      const clip = curClip(), line = clip && clip.lines[m.line];
      if (line && !(S.rec && S.rec.state === 'rec')) {
        flashStage(`Щойно записав(-ла) ${nameOf(m.by)}`, 0);
        await studioPlayer.play(Math.max(0, line.start - 0.6), line.end + 0.6, { takes: [S.takes[m.line]] });
        flashStage('');
      }
    }
    if (S.screen === 'final') renderFinal();
  }

  // ---------- Екран імені ----------
  $('colorPick').innerHTML = COLORS.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Колір ${c}"></button>`).join('');
  function markColor() { $('colorPick').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === S.me.color)); }
  $('colorPick').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.me.color = b.dataset.c; markColor(); });
  $('nameForm').addEventListener('submit', e => {
    e.preventDefault();
    S.me.name = $('nameInput').value.trim().slice(0, 24) || 'Гравець';
    store.set('name', S.me.name); store.set('color', S.me.color); setMe(); sendName();
    if (S.pendingJoin && S.connected) { send({ type: 'join', code: S.pendingJoin }); S.pendingJoin = null; }
    show(S.room ? (S.prevScreen || 'room') : 'home'); renderHome();
  });
  $('meBtn').addEventListener('click', () => { $('nameInput').value = S.me.name; markColor(); show('name'); });
  $('logo').addEventListener('click', e => { e.preventDefault(); if (!S.room) show('home'); });

  // ---------- Лобі ----------
  let privacy = 'private';
  $('privacySeg').addEventListener('change', e => (privacy = e.detail));
  $('createForm').addEventListener('submit', e => {
    e.preventDefault();
    const lang = $('createLang').value; S.lib.lang = lang; store.set('lang', lang);
    send({ type: 'create', name: $('roomName').value, max: +$('maxPlayers').value || 4, isPublic: privacy === 'public', lang });
  });
  $('joinForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('joinCode').value.trim().toUpperCase();
    if (code.length < 4) return toast('Введи код кімнати');
    send({ type: 'join', code });
  });
  $('joinCode').addEventListener('input', e => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));

  function renderLocalNames() {
    const n = +$('localPlayers').value || 2, box = $('localNames');
    const old = [...box.querySelectorAll('input')].map(i => i.value);
    box.innerHTML = Array.from({ length: n }, (_, i) => `<input maxlength="20" aria-label="Гравець ${i + 1}" value="${esc(old[i] ?? (i === 0 ? S.me.name || 'Гравець 1' : 'Гравець ' + (i + 1)))}">`).join('');
  }
  document.querySelector('[data-for="localPlayers"]').addEventListener('change', renderLocalNames);
  $('localBtn').addEventListener('click', () => {
    const names = [...$('localNames').querySelectorAll('input')].map((i, k) => i.value.trim() || 'Гравець ' + (k + 1));
    S.mode = 'local'; S.takes = {}; S.round = 0;
    onRoom({
      code: 'LOCAL', name: 'Гра на одному пристрої', isPublic: false, max: names.length, host: 'p0',
      players: names.map((n, i) => ({ id: 'p' + i, name: n, color: COLORS[(COLORS.indexOf(S.me.color) + i) % COLORS.length] })), spectators: [],
      clipId: null, lang: S.lib.lang, phase: 'lobby', turn: 0, assign: [], takes: {}, skipped: [], round: 0
    });
  });

  function renderHome() {
    const list = S.publicRooms;
    $('pubCount').textContent = list.length;
    if (!S.connected) { $('pubList').innerHTML = `<div class="empty"><strong>Підключаємось до мережі кімнат…</strong>Якщо це триває довго, перевір інтернет. Гра на одному пристрої працює й без нього.</div>`; return; }
    if (!list.length) { $('pubList').innerHTML = `<div class="empty"><strong>Поки що порожньо</strong>Створи публічну кімнату, і її побачать усі, хто зараз у DUB/STUDIO.</div>`; return; }
    const phase = { lobby: 'набір гравців', studio: 'йде запис', final: 'слухають результат' };
    $('pubList').innerHTML = list.map(r => {
      const d = r.clipId ? getDef(r.clipId) : null;
      return `<div class="pub"><canvas width="240" height="135" data-clip="${esc(r.clipId || '')}"></canvas>
        <div><b>${esc(r.name)}</b><div class="meta">${d ? esc(defTitle(d, r.lang)) + ' · ' : ''}${esc(LANGS[r.lang] || r.lang)} · ведучий ${esc(r.host)}</div>
        <div class="meta">${r.players}/${r.max} гравців · ${phase[r.phase] || ''}</div></div>
        <button class="btn ${r.phase === 'lobby' && r.players < r.max ? 'primary' : ''}" data-join="${esc(r.code)}">${r.phase === 'lobby' && r.players < r.max ? 'Приєднатись' : 'Дивитись'}</button></div>`;
    }).join('');
    $('pubList').querySelectorAll('canvas').forEach(cv => { const d = getDef(cv.dataset.clip); if (d && d.type === 'video' && d.poster) { const im = new Image(); im.onload = () => cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); im.src = d.poster; } else if (d) drawThumb(cv, d, thumbT(d)); else { const c = cv.getContext('2d'); c.fillStyle = '#16161d'; c.fillRect(0, 0, 240, 135); c.fillStyle = '#ff3b30'; c.fillRect(0, 128, 240, 7); } });
  }
  $('pubList').addEventListener('click', e => { const b = e.target.closest('[data-join]'); if (b) send({ type: 'join', code: b.dataset.join }); });

  // ---------- Кімната ----------
  let roomPlayer = null, roomPreviewClip = null;
  function renderRoom() {
    const r = S.room; if (!r) return;
    const local = S.mode === 'local';
    $('roomTitle').textContent = r.name;
    $('roomType').textContent = local ? 'Локальна гра' : r.isPublic ? 'Публічна кімната' : 'Приватна кімната';
    $('codeBox').style.display = local ? 'none' : '';
    $('roomCode').textContent = r.code;
    $('slotCount').textContent = `${r.players.length}/${r.max}`;
    const slots = r.players.map(p => `<li><span class="sw" style="background:${esc(p.color)}"></span>${esc(p.name)}${p.id === r.host && !local ? '<span class="tag host">ведучий</span>' : ''}${p.id === S.me.id ? '<span class="tag">ти</span>' : ''}</li>`);
    for (let i = r.players.length; i < r.max; i++) slots.push(`<li class="free"><span class="sw" style="background:#2b2b36"></span>Вільне місце</li>`);
    (r.spectators || []).forEach(p => slots.push(`<li><span class="sw" style="background:${esc(p.color)}"></span>${esc(p.name)}<span class="tag">глядач</span></li>`));
    $('slots').innerHTML = slots.join('');
    $('roomMax').value = r.max; $('roomMax').textContent = r.max;
    $('roomPrivacy').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'public') === r.isPublic));
    document.querySelector('#s-room .host-only').style.display = local ? 'none' : '';
    $('leaveBtn').textContent = local ? 'Завершити гру' : 'Вийти з кімнати';
    const host = isHost(), d = r.clipId ? getDef(r.clipId) : null;
    $('roomLang').disabled = !host;
    [...$('roomLang').options].forEach(o => (o.disabled = !!d && !defLangs(d).includes(o.value)));
    $('roomLang').value = r.lang;
    $('openLib').textContent = host ? (d ? 'Змінити сцену' : 'Обрати сцену') : 'Переглянути бібліотеку';
    $('startBtn').style.display = host ? '' : 'none';
    $('startBtn').disabled = !d || !r.players.length;
    $('waitHost').textContent = host ? (d ? `Репліки роздадуться по черзі між ${r.players.length} гравц${r.players.length === 1 ? 'ем' : 'ями'}.` : 'Обери сцену в бібліотеці.') : 'Чекаємо, поки ведучий обере сцену й почне.';
    // обрана сцена
    const clip = curClip();
    if (!clip) { $('picked').innerHTML = `<div class="picked-empty">${r.clipId ? 'Отримую сцену від ведучого…' : 'Сцену ще не обрано'}</div>`; roomPreviewClip = null; return; }
    const key = clip.id + clip.title;
    if (roomPreviewClip !== key) {
      roomPreviewClip = key;
      const roles = [...new Set(clip.lines.map(l => l.role))];
      $('picked').innerHTML = `<div><canvas id="roomCanvas" width="640" height="360"></canvas><button class="btn small" id="roomPrev" style="margin-top:10px">▶ Попередній перегляд</button></div>
        <div><h3>${esc(clip.title)}</h3><div class="muted">${fmt(clip.duration)} · ${clip.lines.length} реплік · ${clip.type === 'canvas' ? 'мінісцена DUB' : clip.genre === 'film' ? 'фільм' : 'мультфільм'}${clip.mt ? ' · субтитри: машинний переклад' : ''}</div>${clip.credit ? `<div class="muted cr">${esc(clip.credit)}</div>` : ''}
        <span class="lbl">Хто кого озвучує</span><div class="cast" id="castBox"></div>
        <ul class="lines-preview">${clip.lines.slice(0, 6).map(l => `<li>${l.role ? `<b>${esc(l.role)}:</b> ` : ''}${esc(l.text)}</li>`).join('')}</ul></div>`;
      roomPlayer = new E.Player($('roomCanvas')); roomPlayer.burnSubs = true; roomPlayer.setClip(clip);
      roomPlayer.credit = null; roomPlayer.ready.then(() => roomPlayer.frame(thumbT(clip)));
      $('roomPrev').onclick = () => { if (roomPlayer.playing) { roomPlayer.stop(); $('roomPrev').textContent = '▶ Попередній перегляд'; } else { $('roomPrev').textContent = '■ Стоп'; roomPlayer.play(0, clip.duration).then(() => ($('roomPrev').textContent = '▶ Попередній перегляд')); } };
    }
    const cb = $('castBox');
    if (cb) {
      const roleKeys = clip.lines.map(l => l.roleKey), ids = r.players.map(p => p.id);
      const who = ids.length ? DubNet.cast(roleKeys, ids) : [];
      const chars = [...new Set(roleKeys)];
      cb.innerHTML = chars.map(c => {
        const label = clip.lines.find(l => l.roleKey === c).role || c;
        const ps = [...new Set(who.filter((_, i) => roleKeys[i] === c))];
        return `<span style="--c:${esc(ps[0] ? colorOf(ps[0]) : '#555')}">${esc(label)} → ${esc(ps.map(nameOf).join(', ') || '—')}</span>`;
      }).join('');
    }
  }
  $('codeBox').addEventListener('click', async () => {
    const link = `${location.origin}${location.pathname}?room=${S.room.code}`;
    try { await navigator.clipboard.writeText(`Заходь у DUB/STUDIO: код ${S.room.code} · ${link}`); $('copyHint').textContent = 'скопійовано з посиланням'; } catch { $('copyHint').textContent = link; }
    setTimeout(() => ($('copyHint').textContent = 'натисни, щоб скопіювати'), 2500);
  });
  document.querySelector('[data-for="roomMax"]').addEventListener('change', e => action('settings', { max: e.detail }));
  $('roomPrivacy').addEventListener('change', e => action('settings', { isPublic: e.detail === 'public' }));
  $('roomLang').addEventListener('change', e => { S.lib.lang = e.target.value; store.set('lang', S.lib.lang); action('settings', { lang: e.target.value }); roomPreviewClip = null; });
  $('openLib').addEventListener('click', () => { if (S.room && S.room.lang) S.lib.lang = S.room.lang; show('lib'); renderLib(); });
  $('startBtn').addEventListener('click', () => { const c = curClip(); if (c) { E.ctx(); action('start', { lineCount: c.lines.length, roles: c.lines.map(l => l.roleKey) }); } });
  $('leaveBtn').addEventListener('click', leave);
  function leave() {
    if (S.mode === 'net') send({ type: 'leave' });
    S.room = null; S.mode = null; S.takes = {}; S.rec = null; document.body.classList.remove('is-host');
    show('home'); renderHome();
  }

  // ---------- Бібліотека ----------
  $('libLang').addEventListener('change', e => { S.lib.lang = e.detail; store.set('lang', e.detail); renderLib(); });
  $('libGenre').addEventListener('change', e => { S.lib.genre = e.detail; renderLib(); });
  $('libSearch').addEventListener('input', e => { S.lib.q = e.target.value.trim().toLowerCase(); renderLib(); });
  $('libBack').addEventListener('click', () => { show(S.room ? 'room' : 'home'); if (S.room) renderRoom(); });

  function renderLib() {
    const { lang, genre, q } = S.lib;
    $('libLang').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === lang));
    const sel = S.room && S.room.clipId;
    const defs = allDefs().filter(d => {
      if (!defLangs(d).includes(lang)) return false;
      if (genre === 'mini' && !d.mini) return false;
      if (genre === 'user' && !d.user) return false;
      if ((genre === 'cartoon' || genre === 'film') && (d.mini || d.user || d.genre !== genre)) return false;
      if (q) { const all = d.type === 'video' ? [d.film, ...Object.values(d.title || {})].join(' ') : Object.values(d.title).join(' '); if (!all.toLowerCase().includes(q)) return false; }
      return true;
    });
    const cards = defs.map(d => {
      const r = Clips.resolve(d, lang);
      const genreLbl = d.mini ? 'мінісцена DUB' : d.user ? 'свій фрагмент' : d.genre === 'film' ? 'фільм' : 'мультфільм';
      return `<button class="clip ${sel === d.id ? 'sel' : ''} ${d.mini ? 'mini' : ''}" data-id="${esc(d.id)}">
        <div class="th">${d.type === 'video' ? `<img src="${esc(d.poster)}" alt="" loading="lazy"><video muted playsinline preload="none" src="${esc(d.src)}"></video>` : `<canvas width="480" height="270"></canvas>`}
        <span class="gen ${d.genre === 'film' ? 'film' : ''} ${d.mini ? 'minig' : ''} ${d.user ? 'user' : ''}">${genreLbl}</span><span class="dur">${fmt(d.duration)}</span></div>
        <div class="info"><b>${esc(r.title)}</b><small>${r.lines.length} реплік · ${defLangs(d).map(x => x.toUpperCase()).join(' ')}${r.mt ? ' · машинний переклад' : ''}</small>${d.credit ? `<small class="cr">${esc(d.credit)}</small>` : ''}</div></button>`;
    });
    if (genre !== 'mini') cards.push(`<button class="clip add" id="addClip"><span>Свій фрагмент</span></button>`);
    const realCount = S.userClips.length;
    $('libNote').textContent = realCount
      ? `${realCount} сцен із фільмів: голоси вирізано, музика й звуки залишились. Наведи курсор, щоб побачити рух.`
      : 'Сцени з фільмів ще збираються на GitHub (кілька хвилин після першого запуску). Поки що доступні мінісцени DUB/STUDIO.';
    $('libGrid').innerHTML = cards.join('') || '<div class="empty"><strong>Нічого не знайдено</strong>Спробуй іншу мову чи фільтр.</div>';
    const add = $('addClip'); if (add) add.addEventListener('click', openUpload);
    $('libGrid').querySelectorAll('.clip[data-id]').forEach(card => {
      const d = getDef(card.dataset.id), cv = card.querySelector('canvas'), v = card.querySelector('video');
      if (cv) drawThumb(cv, d, thumbT(d));
      card.addEventListener('mouseenter', () => { if (cv) startThumbAnim(cv, d); if (v) { v.preload = 'auto'; v.classList.add('on'); v.play().catch(() => {}); } });
      card.addEventListener('mouseleave', () => { if (cv) { stopThumbAnim(); drawThumb(cv, d, thumbT(d)); } if (v) { v.pause(); v.classList.remove('on'); } });
      card.addEventListener('click', () => pickClip(d));
    });
  }
  // ---------- Приватна бібліотека: приватний репозиторій GitHub, доступ за ключем ----------
  const PRIV_REPO = 'https://github.com/ariannagulam/dub-studio-private';
  const PRIV_API = 'https://api.github.com/repos/ariannagulam/dub-studio-private/contents/';
  const privToken = () => store.get('ghToken', '');
  async function privFetch(path, raw = true) {
    const r = await fetch(PRIV_API + path.split('/').map(encodeURIComponent).join('/'), {
      headers: { Authorization: 'Bearer ' + privToken(), Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }, cache: 'no-store'
    });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'ключ не підходить' : r.status === 404 ? 'не знайдено' : 'HTTP ' + r.status);
    return r;
  }
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  async function loadPrivate() {
    if (!privToken()) { S.privClips = []; return; }
    try {
      let list = [];
      try { list = await (await privFetch('library/manifest.json')).json(); } catch (e) { if (!/не знайдено/.test(e.message)) throw e; }
      S.privClips = list.map(c => ({ ...c, type: 'video', private: true, srcPath: c.src, posterPath: c.poster, src: null, poster: BLANK }));
      S.privClips.forEach(c => Object.keys(c.langs || {}).forEach(l => { if (!LANGS[l]) LANGS[l] = Clips.langName(l); }));
      S.privErr = '';
      fillLangs(); if (S.screen === 'lib') renderLib();
      for (const d of S.privClips) {
        privFetch(d.posterPath).then(r => r.blob()).then(b => { d.poster = URL.createObjectURL(b); if (S.screen === 'lib') renderLib(); }).catch(() => {});
      }
    } catch (e) { S.privClips = []; S.privErr = e.message; }
  }
  async function ensureSrc(d) {
    if (!d || !d.private || d.src) return d;
    toast('Завантажую сцену…');
    d.blob = await (await privFetch(d.srcPath)).blob();
    d.src = URL.createObjectURL(d.blob);
    return d;
  }
  function openUpload() {
    $('upGo').href = `${PRIV_REPO}/upload/main/uploads`;
    renderPrivBox(); $('upDlg').showModal(); checkUploads();
  }
  function renderPrivBox() {
    const has = !!privToken();
    $('privKeyBox').style.display = has ? 'none' : '';
    $('privOk').innerHTML = has ? (S.privErr ? `<span style="color:var(--red)">Приватна бібліотека: ${esc(S.privErr)}</span>` : `Приватна бібліотека підключена · сцен: ${S.privClips.length}`) + ' <button id="privForget">змінити ключ</button>' : '';
    const f = $('privForget'); if (f) f.onclick = () => { store.set('ghToken', ''); S.privClips = []; renderPrivBox(); renderLib(); };
  }
  $('privSave').addEventListener('click', async () => {
    const t = $('privToken').value.trim(); if (!t) return;
    store.set('ghToken', t); $('privToken').value = '';
    await loadPrivate(); renderPrivBox(); checkUploads(); renderLib();
    toast(S.privErr ? 'Не вдалося: ' + S.privErr : 'Приватну бібліотеку підключено');
  });
  async function checkUploads() {
    const box = $('upQueue'); box.innerHTML = '';
    if (!privToken()) return;
    try {
      const list = await (await privFetch('uploads', false)).json();
      if (!Array.isArray(list)) return;
      const vids = list.filter(f => /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(f.name));
      const errs = list.filter(f => /\.error\.txt$/i.test(f.name));
      box.innerHTML = vids.map(f => `<div>Обробляється: ${esc(f.name)}</div>`).join('') +
        errs.map(f => `<div class="err">Не вдалося: ${esc(f.name.replace(/\.error\.txt$/i, ''))} — причина у файлі в приватному репозиторії</div>`).join('');
    } catch { }
  }
  $('upClose').addEventListener('click', () => $('upDlg').close());
  $('upRefresh').addEventListener('click', async () => { await loadPrivate(); renderPrivBox(); checkUploads(); renderLib(); });

  // ---------- Передача приватної сцени гравцям кімнати (напряму, без збереження деінде) ----------
  const PART = 256 * 1024;
  async function sendClipTo(peer, clipId) {
    const d = S.privClips.find(x => x.id === clipId); if (!d) return;
    try { await ensureSrc(d); } catch { return; }
    const buf = await d.blob.arrayBuffer(), n = Math.ceil(buf.byteLength / PART);
    const { src, blob, poster, srcPath, posterPath, ...meta } = d;
    DubNet.sendTo(peer, { type: 'clipMeta', clip: meta, n, mime: d.blob.type || 'video/mp4' });
    for (let i = 0; i < n; i++) {
      DubNet.sendTo(peer, { type: 'clipPart', id: clipId, i, data: buf.slice(i * PART, (i + 1) * PART) });
      await new Promise(r => setTimeout(r, 15));
    }
  }
  const incoming = {}, requested = {};
  function onClipMeta(m) { if (m.clip && m.clip.id) incoming[m.clip.id] = { meta: m.clip, n: m.n | 0, mime: m.mime, parts: [] , got: 0 }; }
  function onClipPart(m) {
    const inc = incoming[m.id]; if (!inc || inc.parts[m.i]) return;
    inc.parts[m.i] = m.data; inc.got++;
    if (S.screen !== 'home') flashStage(inc.got < inc.n ? `Отримую сцену від ведучого… ${Math.round(inc.got / inc.n * 100)}%` : '', 0);
    if (inc.got < inc.n) return;
    const blob = new Blob(inc.parts, { type: inc.mime });
    S.received = S.received.filter(x => x.id !== m.id);
    S.received.push({ ...inc.meta, type: 'video', private: true, src: URL.createObjectURL(blob), poster: BLANK });
    delete incoming[m.id];
    clipMemo = { k: null, v: null }; roomPreviewClip = null;
    if (S.room) {
      if (S.room.phase === 'lobby') renderRoom();
      if (S.room.phase === 'studio') { studioClipKey = null; enterStudio(); renderStudio(); }
      if (S.room.phase === 'final') { finalKey = null; enterFinal(); }
    }
  }
  function needClip(room) {
    if (S.mode !== 'net' || !room.clipId || getDef(room.clipId) || requested[room.clipId] || room.host === S.me.id) return;
    requested[room.clipId] = true; send({ type: 'needClip', clipId: room.clipId });
    setTimeout(() => { if (!getDef(room.clipId)) requested[room.clipId] = false; }, 20000);
  }

  async function pickClip(d) {
    if (!S.room) { toast('Спершу створи кімнату або почни локальну гру'); return; }
    if (!isHost()) { toast('Сцену обирає ведучий'); return; }
    const lang = S.lib.lang;
    if (d.private) { try { await ensureSrc(d); } catch (e) { return toast('Не вдалося завантажити сцену: ' + e.message); } }
    action('settings', { clipId: d.id, lang });
    roomPreviewClip = null; show('room'); renderRoom();
  }

  // ---------- Студія ----------
  let studioPlayer = new E.Player($('stage')), studioClipKey = null;
  function enterStudio() {
    const clip = curClip(); if (!clip) return;
    const key = clip.id + clip.title;
    if (key !== studioClipKey) { studioPlayer.setClip(clip); studioClipKey = key; }
    studioPlayer.onTime = t => studioTime(t);
    buildTimeline();
  }
  function buildTimeline() {
    const clip = curClip(); if (!clip) return;
    const tl = $('timeline');
    tl.querySelectorAll('.seg-l').forEach(x => x.remove());
    clip.lines.forEach((l, i) => {
      const el = document.createElement('div'); el.className = 'seg-l'; el.dataset.i = i;
      el.style.left = (l.start / clip.duration * 100) + '%'; el.style.width = ((l.end - l.start) / clip.duration * 100) + '%';
      tl.appendChild(el);
    });
  }
  const curLine = () => { const c = curClip(); return c && S.room ? c.lines[S.room.turn] : null; };
  const takesExcept = idx => Object.entries(S.takes).filter(([k]) => +k !== idx).map(([, v]) => v);

  function renderKaraoke(roleEl, lineEl, nextEl, line, t, color, nextLine) {
    if (!line) { roleEl.textContent = ''; lineEl.innerHTML = ''; if (nextEl) nextEl.textContent = ''; return; }
    if (lineEl.dataset.key !== line.idx + line.text) {
      lineEl.dataset.key = line.idx + line.text;
      lineEl.innerHTML = E.wordTiming(line).map(w => `<span class="w" data-s="${w.s}" data-e="${w.e}">${esc(w.w)}</span>`).join(' ');
    }
    roleEl.textContent = line.role || line.who || ''; roleEl.style.color = color;
    lineEl.style.setProperty('--kc', color);
    lineEl.querySelectorAll('.w').forEach(w => { const s = +w.dataset.s, e = +w.dataset.e; w.style.setProperty('--p', Math.max(0, Math.min(1, (t - s) / (e - s)))); });
    if (nextEl) nextEl.textContent = nextLine ? `Далі${nextLine.role ? ' · ' + nextLine.role : ''}: ${nextLine.text}` : '';
  }

  function studioTime(t) {
    const clip = curClip(); if (!clip) return;
    $('tlHead').style.left = (t / clip.duration * 100) + '%';
    const active = clip.lines.find(l => t >= l.start - 0.05 && t <= l.end + 0.3);
    const show = active || curLine();
    const idx = show ? show.idx : -1;
    renderKaraoke($('kRole'), $('kLine'), $('kNext'), show && { ...show, who: nameOf(S.room.assign[idx]) }, active ? t : -1, colorOf(S.room.assign[idx]), clip.lines[idx + 1]);
  }

  function renderStudio() {
    const r = S.room, clip = curClip(); if (!r || !clip) return;
    if (!$('timeline').querySelector('.seg-l')) buildTimeline();
    $('timeline').querySelectorAll('.seg-l').forEach(el => {
      const i = +el.dataset.i; el.style.background = colorOf(r.assign[i]); el.style.color = colorOf(r.assign[i]);
      el.classList.toggle('cur', i === r.turn); el.classList.toggle('done', !!S.takes[i] || r.takes[i] != null);
    });
    const line = curLine();
    if (!studioPlayer.playing) { studioPlayer.frame(line ? line.start : 0); studioTime(-1); }
    // черга
    $('queue').innerHTML = clip.lines.map((l, i) => {
      const done = S.takes[i] || r.takes[i] != null, skipped = r.skipped.includes(i);
      const st = i === r.turn ? 'зараз' : done ? 'записано' : skipped ? 'пропущено' : 'чекає';
      return `<li class="${i === r.turn ? 'cur' : ''} ${done ? 'done' : ''}" style="--c:${esc(colorOf(r.assign[i]))}"><span class="n">${i + 1}</span><span><span class="who">${esc(nameOf(r.assign[i]))}</span>${l.role ? ' · ' + esc(l.role) : ''}<span class="tx">${esc(l.text)}</span></span><span class="st">${st}</span></li>`;
    }).join('');
    renderTurn();
  }

  function renderTurn() {
    const r = S.room, line = curLine(); if (!r || !line) return;
    const mine = myTurn(), who = r.assign[r.turn];
    $('turnCard').classList.toggle('mine', mine);
    $('turnLbl').textContent = `Репліка ${r.turn + 1} з ${r.assign.length}${line.role ? ' · ' + line.role : ''}`;
    if (mine) {
      $('turnTitle').textContent = S.mode === 'local' ? `Черга: ${nameOf(who)}` : 'Твоя черга!';
      $('turnHint').textContent = S.rec?.state === 'review' ? 'Послухай дубль. Сподобалось — далі, ні — перезапиши.' : S.rec?.state === 'rec' ? 'Говори, коли слова заповнюються кольором.' : 'Після відліку 3-2-1 читай репліку за підсвіткою. У навушниках звучатиме чистіше.';
    } else {
      $('turnTitle').textContent = `Озвучує ${nameOf(who)}`;
      $('turnHint').textContent = 'Поки чекаєш, можна переглянути фрагмент.';
    }
    $('meterWrap').classList.toggle('on', S.rec?.state === 'rec');
    const b = [];
    if (mine && !S.rec) b.push(`<button class="btn primary" data-a="rec">● Записати репліку</button>`, `<button class="btn" data-a="preview">▶ Переглянути фрагмент</button>`, `<button class="btn ghost" data-a="skip">Пропустити</button>`);
    else if (mine && S.rec.state === 'rec') b.push(`<button class="btn primary" data-a="stop">■ Зупинити</button>`);
    else if (mine && S.rec.state === 'review') b.push(`<button class="btn lime" data-a="ok">Готово, далі →</button>`, `<button class="btn" data-a="listen">▶ Прослухати дубль</button>`, `<button class="btn ghost" data-a="retake">↺ Перезаписати</button>`);
    else { b.push(`<button class="btn" data-a="preview">▶ Переглянути фрагмент</button>`); if (isHost()) b.push(`<button class="btn ghost" data-a="skip">Пропустити репліку</button>`); }
    $('turnActions').innerHTML = b.join('');
  }
  $('turnActions').addEventListener('click', e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    const line = curLine(); if (!line) return;
    if (a === 'rec' || a === 'retake') { S.rec = null; record(); }
    if (a === 'stop') studioPlayer.stop();
    if (a === 'preview') studioPlayer.play(Math.max(0, line.start - 1.5), line.end + 0.8, { takes: takesExcept(line.idx) });
    if (a === 'listen') studioPlayer.play(Math.max(0, line.start - 1), line.end + 0.8, { takes: [...takesExcept(line.idx), S.rec.take] });
    if (a === 'skip') { studioPlayer.stop(); action('skip'); }
    if (a === 'ok') confirmTake();
  });

  let meterRaf = 0;
  async function record() {
    const line = curLine(), clip = curClip(); if (!line) return;
    if (!navigator.mediaDevices?.getUserMedia) return toast('Браузер не дає доступу до мікрофона (потрібен https або localhost)');
    try { await E.mic.open(); } catch (err) { return toast('Немає доступу до мікрофона — дозволь його в браузері'); }
    S.rec = { state: 'rec' }; renderTurn();
    if (S.mode === 'net') send({ type: 'status', state: 'recording' });
    const meter = () => { $('meter').style.width = Math.min(100, E.mic.level * 160) + '%'; meterRaf = requestAnimationFrame(meter); }; meter();
    let started = false;
    const from = Math.max(0, line.start - 2.6), to = Math.min(clip.duration, line.end + 0.7);
    studioPlayer.onTime = t => {
      studioTime(t);
      const left = line.start - t;
      $('countdown').textContent = left > 0 && left <= 2.4 ? Math.ceil(left / 0.8) : '';
      if (!started && t >= line.start - 0.45) { E.mic.start(); started = true; $('recBadge').classList.add('on'); }
    };
    await studioPlayer.play(from, to, { takes: takesExcept(line.idx) });
    studioPlayer.onTime = t => studioTime(t);
    cancelAnimationFrame(meterRaf); $('countdown').textContent = ''; $('recBadge').classList.remove('on');
    const res = E.mic.stop();
    if (!res || !S.room || S.room.phase !== 'studio' || curLine()?.idx !== line.idx) { S.rec = null; renderTurn(); return; }
    const ac = E.ctx(), lat = (ac.outputLatency || ac.baseLatency || 0);
    const t0 = studioPlayer.clipTimeOfCtx(res.firstCtx) - lat;
    const wav = E.encodeWav(res.pcm, res.rate);
    const buffer = await E.decode(ac, wav);
    S.rec = { state: 'review', take: { t0, buffer, wav } };
    renderTurn();
    studioPlayer.play(Math.max(0, line.start - 1), line.end + 0.8, { takes: [...takesExcept(line.idx), S.rec.take] });
  }
  function confirmTake() {
    const line = curLine(); if (!line || !S.rec?.take) return;
    studioPlayer.stop();
    const tk = S.rec.take, who = S.room.assign[S.room.turn];
    S.takes[line.idx] = { ...tk, by: who };
    S.rec = null;
    if (S.mode === 'net') send({ type: 'take', line: line.idx, t0: tk.t0, wav: E.b64(tk.wav) });
    else action('take', { line: line.idx, by: who });
  }
  function flashStage(text, ms) {
    $('stageMsg').innerHTML = text ? `<span>${esc(text)}</span>` : '';
    if (ms) setTimeout(() => { if ($('stageMsg').textContent === text) $('stageMsg').innerHTML = ''; }, ms);
  }
  function ding() { try { const ac = E.ctx(), o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.type = 'triangle'; g.gain.setValueAtTime(0.12, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.4); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.4); } catch {} }

  // ---------- Фінал ----------
  let finalPlayer = new E.Player($('finalStage')), finalKey = null;
  const allTakes = () => Object.values(S.takes);
  function enterFinal() {
    const clip = curClip(); if (!clip) return;
    const key = clip.id + clip.title;
    if (key !== finalKey) { finalPlayer.setClip(clip); finalKey = key; }
    finalPlayer.onTime = t => finalTime(t);
    finalPlayer.ready.then(() => finalPlayer.frame(thumbT(clip)));
    $('finalTitle').textContent = clip.title;
    $('finalCredit').textContent = clip.credit || '';
    finalPlayer.credit = clip.credit || null;
    $('saveStatus').textContent = '';
    renderFinal();
  }
  function finalTime(t) {
    const clip = curClip(); if (!clip) return;
    $('finalBar').style.width = (t / clip.duration * 100) + '%';
    const line = clip.lines.find(l => t >= l.start - 0.05 && t <= l.end + 0.3);
    renderKaraoke($('fRole'), $('fLine'), null, line && { ...line, who: nameOf(S.room.assign[line.idx]) }, t, line ? colorOf(S.room.assign[line.idx]) : '#fff');
  }
  function renderFinal() {
    const r = S.room, clip = curClip(); if (!r || !clip) return;
    document.querySelector('#s-final .final-host').style.display = isHost() ? 'block' : 'none';
    $('finalLeave').textContent = S.mode === 'local' ? 'Завершити гру' : 'Вийти в лобі';
    $('credits').innerHTML = clip.lines.map((l, i) => {
      const tk = S.takes[i], skipped = r.skipped.includes(i);
      return `<li class="${tk ? 'done' : ''}" style="--c:${esc(colorOf(r.assign[i]))}"><span class="n">${i + 1}</span><span><span class="who">${esc(nameOf(r.assign[i]))}</span>${l.role ? ' · ' + esc(l.role) : ''}<span class="tx">${esc(l.text)}</span></span>${tk ? `<button data-line="${i}">▶</button>` : `<span class="st">${skipped ? 'пропущено' : 'немає'}</span>`}</li>`;
    }).join('');
  }
  function playFinal(from = 0) {
    const clip = curClip(); if (!clip) return;
    finalPlayer.burnSubs = false;
    $('finalPlay').classList.add('hide');
    finalPlayer.play(from, clip.duration, { takes: allTakes() }).then(() => $('finalPlay').classList.remove('hide'));
  }
  $('finalPlay').addEventListener('click', () => playFinal(0));
  $('finalStage').addEventListener('click', () => { if (finalPlayer.playing) { finalPlayer.stop(); $('finalPlay').classList.remove('hide'); } });
  $('finalProg').addEventListener('click', e => { const clip = curClip(); if (!clip) return; const rect = e.currentTarget.getBoundingClientRect(); playFinal((e.clientX - rect.left) / rect.width * clip.duration); });
  $('credits').addEventListener('click', e => {
    const b = e.target.closest('[data-line]'); if (!b) return;
    const l = curClip().lines[+b.dataset.line];
    $('finalPlay').classList.add('hide');
    finalPlayer.play(Math.max(0, l.start - 0.6), l.end + 0.6, { takes: allTakes() }).then(() => $('finalPlay').classList.remove('hide'));
  });
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const fileBase = () => {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `DUB-STUDIO ${curClip().title.replace(/[^\p{L}\p{N} _-]/gu, '').trim()} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
  };
  $('saveVideo').addEventListener('click', async () => {
    if (!window.MediaRecorder || !$('finalStage').captureStream) return toast('Цей браузер не вміє записувати відео — збережи аудіо');
    const btns = [$('saveVideo'), $('saveAudio')]; btns.forEach(b => (b.disabled = true));
    $('finalPlay').classList.add('hide');
    try {
      finalPlayer.burnSubs = $('burnSubs').checked;
      finalPlayer.subColor = '#ff3b30';
      const blob = await E.exportVideo(finalPlayer, allTakes(), p => ($('saveStatus').textContent = `Записую відео… ${Math.round(p * 100)}%`));
      download(blob, `${fileBase()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
      $('saveStatus').textContent = 'Відео збережено в «Завантаження»';
    } catch (err) { console.error(err); $('saveStatus').textContent = 'Не вдалося зберегти відео: ' + err.message; }
    finally { finalPlayer.burnSubs = false; btns.forEach(b => (b.disabled = false)); $('finalPlay').classList.remove('hide'); }
  });
  $('saveAudio').addEventListener('click', async () => {
    $('saveStatus').textContent = 'Зводжу звук…';
    try { const blob = await E.exportAudio(curClip(), allTakes()); download(blob, `${fileBase()}.wav`); $('saveStatus').textContent = 'Аудіо збережено в «Завантаження»'; }
    catch (err) { console.error(err); $('saveStatus').textContent = 'Не вдалося зберегти аудіо: ' + err.message; }
  });
  $('againBtn').addEventListener('click', () => { const c = curClip(); finalPlayer.stop(); action('start', { lineCount: c.lines.length, roles: c.lines.map(l => l.roleKey) }); });
  $('toRoomBtn').addEventListener('click', () => { finalPlayer.stop(); action('toLobby'); });
  $('finalLeave').addEventListener('click', () => { finalPlayer.stop(); leave(); });

  // ---------- Старт ----------
  setMe(); markColor(); renderLocalNames(); fillLangs(); loadUserClips(); loadPrivate();
  connect();
  if (!S.me.name) { show('name'); } else { show('home'); renderHome(); }
  if (S.pendingJoin) $('joinCode').value = S.pendingJoin;
})();
