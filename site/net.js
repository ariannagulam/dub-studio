// DUB/STUDIO — мережа без власного сервера.
// Кімната живе в браузері ведучого; гравці під'єднуються напряму (WebRTC через PeerJS) за кодом кімнати.
// Код перетворюється на адресу вузла "dubstudio1-room-<КОД>", тож працює з будь-якої мережі, не лише в одній Wi-Fi.
// Список публічних кімнат тримає «реєстр» — браузер одного з гравців у лобі; якщо він іде, реєстр перебирає інший.
(function () {
  const NS = 'dubstudio1';
  const LOBBY_ID = NS + '-lobby';
  const roomPeerId = code => `${NS}-room-${code}`;
  const COLORS = ['#ff3b30', '#7b5cff', '#00d1a0', '#ffb800', '#ff4fd8', '#2fa8ff', '#b4ff39', '#ff8a3d'];
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);

  // Налаштування сервера-«комутатора» PeerJS (лише знайомить браузери; звук іде напряму між ними).
  // ?peer=host:port — для власного PeerServer.
  const qp = new URLSearchParams(location.search).get('peer');
  const PEER_OPTS = {
    debug: 0,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] }
  };
  if (qp) { const [host, port] = qp.split(':'); Object.assign(PEER_OPTS, { host, port: +port || 9000, path: '/', secure: location.protocol === 'https:' && host !== 'localhost' }); }

  const Net = (window.DubNet = { connected: false, onMessage: () => {}, onStatus: () => {} });

  // Кастинг: кожен персонаж -> свій гравець. Якщо гравців більше, ніж персонажів,
  // репліки персонажа чергуються між «його» гравцями; якщо менше — гравець бере кількох персонажів.
  Net.cast = function (roles, players) {
    const chars = [...new Set(roles)], C = chars.length || 1, n = players.length;
    const groups = chars.map((_, c) => players.filter((_, p) => p % C === c));
    const used = chars.map(() => 0);
    return roles.map(r => {
      const c = Math.max(0, chars.indexOf(r));
      if (n <= C) return players[c % n];
      const g = groups[c]; return g[used[c]++ % g.length];
    });
  };
  let me = null;            // мій вузол
  let myName = 'Гравець', myColor = COLORS[0];
  let hostRoom = null;      // кімната, якщо я ведучий
  let roomPeer = null;      // вузол кімнати (тільки у ведучого)
  let guestConn = null;     // з'єднання з ведучим (якщо я гість)
  const deliver = m => { try { Net.onMessage(m); } catch (e) { console.error(e); } };

  // ---------- Кімната (логіка, що раніше була на сервері) ----------
  class HostRoom {
    constructor(code, opts) {
      Object.assign(this, {
        code, name: clean(opts.name, 40) || ('Студія ' + myName), isPublic: !!opts.isPublic,
        max: Math.min(8, Math.max(1, opts.max | 0 || 4)), host: me.id, players: [], spectators: [],
        clipId: clean(opts.clipId, 60) || null, lang: clean(opts.lang, 8) || 'uk', phase: 'lobby',
        turn: 0, assign: [], takes: {}, skipped: [], round: 0
      });
      this.clients = new Map(); // id -> {name,color,send}
    }
    view() {
      const p = id => { const c = this.clients.get(id); return c ? { id, name: c.name, color: c.color } : null; };
      return {
        code: this.code, name: this.name, isPublic: this.isPublic, max: this.max, host: this.host,
        players: this.players.map(p).filter(Boolean), spectators: this.spectators.map(p).filter(Boolean),
        clipId: this.clipId, lang: this.lang, phase: this.phase, turn: this.turn, assign: this.assign,
        takes: Object.fromEntries(Object.keys(this.takes).map(k => [k, this.takes[k].by])), skipped: this.skipped, round: this.round
      };
    }
    summary() { return { code: this.code, name: this.name, clipId: this.clipId, lang: this.lang, players: this.players.length, max: this.max, phase: this.phase, host: this.clients.get(this.host)?.name || '' }; }
    each(fn, except) { for (const [id, c] of this.clients) if (id !== except && (this.players.includes(id) || this.spectators.includes(id))) fn(c, id); }
    broadcast(m, except) { this.each(c => c.send(m), except); }
    push() { this.broadcast({ type: 'room', room: this.view() }); Lobby.announce(this); }
    uniqueColor(id) {
      const c = this.clients.get(id), used = [...this.players, ...this.spectators].filter(x => x !== id).map(x => this.clients.get(x)?.color);
      if (used.includes(c.color)) c.color = COLORS.find(x => !used.includes(x)) || c.color;
    }
    addClient(id, send) { if (!this.clients.has(id)) this.clients.set(id, { name: 'Гравець', color: COLORS[0], send }); }
    remove(id) {
      const wasPlayer = this.players.includes(id);
      this.players = this.players.filter(x => x !== id); this.spectators = this.spectators.filter(x => x !== id);
      this.clients.delete(id);
      if (wasPlayer && this.phase === 'studio') {
        if (!this.players.length) this.phase = 'final';
        else this.assign = this.assign.map((x, i) => (x === id && !this.takes[i]) ? this.players[i % this.players.length] : x);
      }
      this.push();
    }
    advance() { this.turn++; if (this.turn >= this.assign.length) this.phase = 'final'; }
    handle(id, m) {
      const c = this.clients.get(id); if (!c || !m || typeof m.type !== 'string') return;
      const isHost = id === this.host;
      switch (m.type) {
        case 'name':
          c.name = clean(m.name, 24) || 'Гравець';
          if (/^#[0-9a-f]{6}$/i.test(m.color || '')) c.color = m.color;
          if (this.players.includes(id) || this.spectators.includes(id)) { this.uniqueColor(id); this.push(); }
          break;
        case 'join':
          if (this.players.includes(id) || this.spectators.includes(id)) return this.push();
          if (this.phase === 'lobby') {
            if (this.players.length >= this.max) { c.send({ type: 'error', text: 'Кімната заповнена' }); c.send({ type: 'closed', quiet: true }); return; }
            this.players.push(id);
          } else this.spectators.push(id);
          this.uniqueColor(id); this.push();
          for (const [line, t] of Object.entries(this.takes)) c.send({ type: 'take', line: +line, by: t.by, t0: t.t0, wav: t.wav, round: this.round });
          break;
        case 'settings':
          if (!isHost || this.phase !== 'lobby') return;
          if ('clipId' in m) this.clipId = clean(m.clipId, 60) || null;
          if ('lang' in m) this.lang = clean(m.lang, 8) || this.lang;
          if ('max' in m) this.max = Math.min(8, Math.max(this.players.length, m.max | 0));
          if ('isPublic' in m) { this.isPublic = !!m.isPublic; if (!this.isPublic) Lobby.unannounce(this.code); }
          if ('name' in m) this.name = clean(m.name, 40) || this.name;
          this.push(); break;
        case 'start':
          if (!isHost || !this.clipId) return;
          while (this.spectators.length && this.players.length < this.max) this.players.push(this.spectators.shift());
          this.phase = 'studio'; this.turn = 0; this.takes = {}; this.skipped = []; this.round++;
          {
            const n = Math.max(1, Math.min(80, m.lineCount | 0)), order = [...this.players];
            const roles = Array.isArray(m.roles) && m.roles.length === n ? m.roles.map(r => clean(r, 12)) : Array.from({ length: n }, (_, i) => 'l' + i);
            this.assign = Net.cast(roles, order);
          }
          this.push(); break;
        case 'take':
          if (this.phase !== 'studio' || m.line !== this.turn || this.assign[this.turn] !== id) return;
          if (typeof m.wav !== 'string' || m.wav.length > 15e6) return;
          this.takes[m.line] = { by: id, t0: +m.t0 || 0, wav: m.wav };
          this.broadcast({ type: 'take', line: m.line, by: id, t0: this.takes[m.line].t0, wav: m.wav, round: this.round }, id);
          this.advance(); this.push(); break;
        case 'skip':
          if (this.phase !== 'studio' || !(isHost || this.assign[this.turn] === id)) return;
          this.skipped.push(this.turn); this.advance(); this.push(); break;
        case 'status': this.broadcast({ type: 'status', by: id, state: clean(m.state, 20) }, id); break;
        case 'needClip': if (id !== this.host) deliver({ type: 'needClip', from: id, clipId: clean(m.clipId, 60) }); break;
        case 'toLobby':
          if (!isHost) return;
          this.phase = 'lobby'; this.takes = {}; this.assign = []; this.turn = 0;
          while (this.spectators.length && this.players.length < this.max) this.players.push(this.spectators.shift());
          this.push(); break;
        case 'leave': this.remove(id); break;
      }
    }
    close() { this.broadcast({ type: 'closed' }, me.id); Lobby.unannounce(this.code); }
  }

  // ---------- Реєстр публічних кімнат ----------
  const Lobby = {
    reg: null, regConns: new Set(), rooms: new Map(), conn: null, timer: null, connTimer: null, last: [],
    start() { if (this.started) return; this.started = true; this.tryClaim(); setInterval(() => this.tick(), 4000); },
    tryClaim() {
      if (this.reg || !me) return;
      const p = new Peer(LOBBY_ID, PEER_OPTS);
      p.on('open', () => {
        this.reg = p; if (this.conn) { try { this.conn.close(); } catch {} this.conn = null; }
        p.on('connection', c => {
          this.regConns.add(c);
          c.on('open', () => c.send({ type: 'lobby', rooms: this.list() }));
          c.on('data', d => this.onReg(d));
          c.on('close', () => this.regConns.delete(c));
        });
        this.publish();
      });
      p.on('error', e => {
        try { p.destroy(); } catch {}
        if (this.reg === p) this.reg = null;
        if (e.type === 'unavailable-id') this.connectReg();
        else setTimeout(() => this.tryClaim(), 3000 + Math.random() * 3000);
      });
      p.on('disconnected', () => { if (this.reg === p) { try { p.reconnect(); } catch {} } });
    },
    connectReg() {
      if (this.reg || !me || !me.open) { setTimeout(() => this.tryClaim(), 2000); return; }
      const c = me.connect(LOBBY_ID, { reliable: true });
      this.conn = c;
      clearTimeout(this.connTimer);
      this.connTimer = setTimeout(() => { if (!c.open) { try { c.close(); } catch {} this.conn = null; this.tryClaim(); } }, 9000);
      c.on('open', () => { clearTimeout(this.connTimer); if (hostRoom && hostRoom.isPublic) this.announce(hostRoom); });
      c.on('data', d => { if (d && d.type === 'lobby') { this.last = d.rooms || []; deliver({ type: 'lobby', rooms: this.last }); } });
      const lost = () => { if (this.conn === c) { this.conn = null; setTimeout(() => this.tryClaim(), 800 + Math.random() * 3000); } };
      c.on('close', lost); c.on('error', lost);
    },
    onReg(d) {
      if (!d) return;
      if (d.type === 'announce' && d.room && d.room.code) { this.rooms.set(String(d.room.code).slice(0, 8), { ...d.room, seen: Date.now() }); this.publish(); }
      if (d.type === 'unannounce') { this.rooms.delete(d.code); this.publish(); }
    },
    list() {
      const now = Date.now();
      for (const [k, r] of this.rooms) if (now - r.seen > 15000) this.rooms.delete(k);
      return [...this.rooms.values()].map(({ seen, ...r }) => ({
        code: clean(r.code, 8), name: clean(r.name, 40), clipId: clean(r.clipId, 60), lang: clean(r.lang, 8),
        players: r.players | 0, max: r.max | 0, phase: clean(r.phase, 10), host: clean(r.host, 24)
      }));
    },
    publish() { const rooms = this.list(); this.regConns.forEach(c => c.open && c.send({ type: 'lobby', rooms })); this.last = rooms; deliver({ type: 'lobby', rooms }); },
    send(d) { if (this.reg) this.onReg(d); else if (this.conn && this.conn.open) this.conn.send(d); },
    announce(room) { if (room.isPublic) this.send({ type: 'announce', room: room.summary() }); },
    unannounce(code) { this.send({ type: 'unannounce', code }); },
    tick() { if (this.reg) this.publish(); if (hostRoom && hostRoom.isPublic) this.announce(hostRoom); if (!this.reg && !this.conn && me && me.open) this.tryClaim(); }
  };

  // ---------- Публічний API для app.js ----------
  Net.init = function () {
    if (!window.Peer) { Net.onStatus(false, 'Не завантажилась бібліотека PeerJS'); return; }
    me = new Peer(`${NS}-u-${rnd(10).toLowerCase()}`, PEER_OPTS);
    me.on('open', id => { Net.connected = true; Net.onStatus(true); deliver({ type: 'hello', id }); Lobby.start(); });
    me.on('disconnected', () => { Net.connected = false; Net.onStatus(false); setTimeout(() => { try { me.reconnect(); } catch {} }, 1500); });
    me.on('error', e => {
      if (e.type === 'peer-unavailable' && pendingJoin) { deliver({ type: 'error', text: 'Кімнату з таким кодом не знайдено' }); pendingJoin = null; return; }
      if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') { Net.connected = false; Net.onStatus(false); }
      console.warn('peer', e.type, e);
    });
    me.on('open', () => { if (me._reopened) Net.onStatus(true); me._reopened = true; Net.connected = true; Net.onStatus(true); });
  };

  let pendingJoin = null;
  function createRoom(m, attempt = 0) {
    const code = rnd(5);
    const p = new Peer(roomPeerId(code), PEER_OPTS);
    p.on('open', () => {
      roomPeer = p;
      hostRoom = new HostRoom(code, m);
      hostRoom.addClient(me.id, msg => deliver(structuredClone(msg)));
      hostRoom.handle(me.id, { type: 'name', name: myName, color: myColor });
      hostRoom.players.push(me.id);
      hostRoom.push();
      p.on('connection', conn => {
        conn.on('open', () => hostRoom && hostRoom.addClient(conn.peer, msg => conn.open && conn.send(msg)));
        conn.on('data', d => hostRoom && hostRoom.handle(conn.peer, d));
        conn.on('close', () => hostRoom && hostRoom.clients.has(conn.peer) && hostRoom.remove(conn.peer));
        conn.on('error', () => hostRoom && hostRoom.clients.has(conn.peer) && hostRoom.remove(conn.peer));
      });
    });
    p.on('error', e => {
      try { p.destroy(); } catch {}
      if (e.type === 'unavailable-id' && attempt < 5) createRoom(m, attempt + 1);
      else deliver({ type: 'error', text: 'Не вдалося створити кімнату. Перевір інтернет.' });
    });
  }
  function joinRoom(code) {
    leaveCurrent(true);
    pendingJoin = code;
    const c = me.connect(roomPeerId(code), { reliable: true });
    guestConn = c;
    const t = setTimeout(() => { if (!c.open && pendingJoin === code) { pendingJoin = null; try { c.close(); } catch {} deliver({ type: 'error', text: 'Кімната не відповідає. Перевір код або спробуй ще раз.' }); } }, 12000);
    c.on('open', () => { clearTimeout(t); pendingJoin = null; c.send({ type: 'name', name: myName, color: myColor }); c.send({ type: 'join', code }); });
    c.on('data', d => { if (d && d.type === 'closed') { guestConn = null; try { c.close(); } catch {} if (!d.quiet) deliver({ type: 'error', text: 'Ведучий закрив кімнату' }); deliver({ type: 'left' }); return; } deliver(d); });
    c.on('close', () => { if (guestConn === c) { guestConn = null; deliver({ type: 'error', text: 'Зв’язок із ведучим втрачено' }); deliver({ type: 'left' }); } });
  }
  function leaveCurrent(silent) {
    if (hostRoom) { hostRoom.close(); hostRoom = null; const p = roomPeer; roomPeer = null; setTimeout(() => { try { p.destroy(); } catch {} }, 400); }
    if (guestConn) { const c = guestConn; guestConn = null; try { c.send({ type: 'leave' }); } catch {} setTimeout(() => { try { c.close(); } catch {} }, 300); }
    if (!silent) deliver({ type: 'left' });
  }

  Net.send = function (m) {
    if (!me || !me.open) return false;
    switch (m.type) {
      case 'name':
        myName = clean(m.name, 24) || 'Гравець'; if (m.color) myColor = m.color;
        if (hostRoom) hostRoom.handle(me.id, m); else if (guestConn && guestConn.open) guestConn.send(m);
        return true;
      case 'create': leaveCurrent(true); createRoom(m); return true;
      case 'join': {
        const code = clean(m.code, 8).toUpperCase();
        if (hostRoom && hostRoom.code === code) { hostRoom.push(); return true; }
        joinRoom(code); return true;
      }
      case 'leave': leaveCurrent(false); return true;
      case 'lobby': deliver({ type: 'lobby', rooms: Lobby.last }); return true;
      default:
        if (hostRoom) hostRoom.handle(me.id, m);
        else if (guestConn && guestConn.open) guestConn.send(m);
        else return false;
        return true;
    }
  };
  // ведучий надсилає гравцю дані напряму (приватна сцена)
  Net.sendTo = function (id, msg) { const c = hostRoom && hostRoom.clients.get(id); if (c) { c.send(msg); return true; } return false; };
  window.addEventListener('beforeunload', () => { if (hostRoom) hostRoom.close(); });
})();
