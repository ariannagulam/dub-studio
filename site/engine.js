// DUB/STUDIO — рушій: синтез звуку сцен, малювання персонажів, плеєр, запис мікрофона, експорт
(function () {
  const E = (window.DubEngine = {});

  // ---------- AudioContext ----------
  let ctx = null;
  E.ctx = () => {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };

  // ---------- Синтезатор для мальованих кліпів ----------
  // Створює набір функцій, що планують звуки в «часі кліпу» (секунди від початку ролика)
  E.makeSynth = function (ac, out, from, to, ctxStart) {
    const at = t => ctxStart + (t - from);
    const inRange = (t, d = 0) => t + d >= from && t < to;
    const nodes = [];
    let noiseBuf = null;
    const noise = () => {
      if (noiseBuf) return noiseBuf;
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return noiseBuf;
    };
    const env = (g, t0, dur, vol, a = 0.01, rel = 0.08) => {
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + a);
      g.gain.setValueAtTime(vol, Math.max(t0 + a, t0 + dur - rel));
      g.gain.linearRampToValueAtTime(0, t0 + dur);
    };
    const S = {
      // тон: t, частота, тривалість, {type, vol, slide (кінцева частота), a, rel}
      tone(t, f, dur, o = {}) {
        if (!inRange(t, dur)) return;
        const st = Math.max(at(t), ac.currentTime), skip = Math.max(0, from - t);
        const osc = ac.createOscillator(), g = ac.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(f, st);
        if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, st + Math.max(0.02, dur - skip));
        env(g, st, Math.max(0.02, dur - skip), o.vol ?? 0.15, o.a ?? 0.01, o.rel ?? Math.min(0.1, dur / 2));
        osc.connect(g).connect(out); osc.start(st); osc.stop(st + dur - skip + 0.05);
        nodes.push(osc);
      },
      // шум: удари, сплески, грім
      noise(t, dur, o = {}) {
        if (!inRange(t, dur)) return;
        const st = Math.max(at(t), ac.currentTime), skip = Math.max(0, from - t);
        const src = ac.createBufferSource(); src.buffer = noise(); src.loop = true;
        const f = ac.createBiquadFilter(); f.type = o.filter || 'lowpass'; f.frequency.value = o.freq || 1200; f.Q.value = o.q || 0.7;
        if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, st + dur - skip);
        const g = ac.createGain();
        env(g, st, Math.max(0.02, dur - skip), o.vol ?? 0.2, o.a ?? 0.005, o.rel ?? dur * 0.7);
        src.connect(f).connect(g).connect(out); src.start(st, Math.random()); src.stop(st + dur - skip + 0.05);
        nodes.push(src);
      },
      // фон на весь відрізок: дощ, хвилі, гул (lfo — хвилеподібна гучність)
      ambient(o = {}) {
        const st = at(from), dur = to - from;
        const src = ac.createBufferSource(); src.buffer = noise(); src.loop = true;
        const f = ac.createBiquadFilter(); f.type = o.filter || 'lowpass'; f.frequency.value = o.freq || 800; f.Q.value = o.q || 0.5;
        const g = ac.createGain(); g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(o.vol ?? 0.08, st + 0.3);
        g.gain.setValueAtTime(o.vol ?? 0.08, st + dur - 0.3); g.gain.linearRampToValueAtTime(0, st + dur);
        src.connect(f).connect(g).connect(out);
        if (o.lfo) {
          const l = ac.createOscillator(), lg = ac.createGain();
          l.frequency.value = o.lfo; lg.gain.value = (o.vol ?? 0.08) * 0.8;
          l.connect(lg).connect(g.gain); l.start(st); l.stop(st + dur); nodes.push(l);
        }
        src.start(st); src.stop(st + dur + 0.05); nodes.push(src);
      },
      // гудіння осцилятора на весь відрізок
      drone(f, o = {}) {
        const st = at(from), dur = to - from;
        const osc = ac.createOscillator(), g = ac.createGain();
        osc.type = o.type || 'sine'; osc.frequency.value = f;
        g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(o.vol ?? 0.04, st + 0.4);
        g.gain.setValueAtTime(o.vol ?? 0.04, st + dur - 0.3); g.gain.linearRampToValueAtTime(0, st + dur);
        osc.connect(g).connect(out); osc.start(st); osc.stop(st + dur + 0.05); nodes.push(osc);
      },
      // секвенсор: pattern — масив нот (Гц або 0), bpm, кроки по 1/8
      seq(pattern, bpm, o = {}) {
        const step = 60 / bpm / 2, start = o.start || 0, end = Math.min(to, o.end ?? 1e9);
        for (let i = 0, t = start; t < end; i++, t += step) {
          const n = pattern[i % pattern.length];
          if (n) S.tone(t, n, step * (o.len || 0.9), { type: o.type || 'triangle', vol: o.vol ?? 0.06, a: 0.005, rel: step * 0.5 });
        }
      },
      drums(pattern, bpm, o = {}) { // 'k' бочка, 's' малий, 'h' хай-хет
        const step = 60 / bpm / 2, start = o.start || 0, end = Math.min(to, o.end ?? 1e9), v = o.vol ?? 1;
        for (let i = 0, t = start; t < end; i++, t += step) {
          const n = pattern[i % pattern.length];
          if (n === 'k') S.tone(t, 120, 0.18, { slide: 40, vol: 0.35 * v, type: 'sine' });
          if (n === 's') S.noise(t, 0.12, { freq: 2500, filter: 'bandpass', vol: 0.18 * v });
          if (n === 'h') S.noise(t, 0.04, { freq: 8000, filter: 'highpass', vol: 0.06 * v });
        }
      },
      stopAll() { nodes.forEach(n => { try { n.stop(); } catch {} }); }
    };
    return S;
  };

  // ---------- Малювання ----------
  const D = (E.draw = {});
  D.rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); };
  D.circle = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };
  D.grad = (c, y0, y1, stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
  D.rand = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  D.vignette = (c, W, H, a = 0.55) => {
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  };
  D.grain = (c, W, H, t, a = 0.06) => {
    const r = D.rand(((t * 24) | 0) + 7);
    c.fillStyle = `rgba(255,255,255,${a})`;
    for (let i = 0; i < 180; i++) c.fillRect(r() * W, r() * H, 1.5, 1.5);
  };

  // Персонаж. spec: {body, skin, head:'round'|'box'|'cat'|'dragon', hat, eye, scale}
  D.char = function (c, x, y, s, spec, talk, t, opt = {}) {
    const bob = Math.sin(t * 2.2 + (spec.phase || 0)) * 3 * s + (talk ? Math.sin(t * 9) * 1.5 * s : 0);
    const mouth = talk ? (0.25 + Math.abs(Math.sin(t * 17 + Math.sin(t * 7) * 2)) * 0.75) : 0.05;
    const blink = (Math.sin(t * 0.9 + (spec.phase || 0) * 3) > 0.985) ? 0.15 : 1;
    const flip = opt.flip ? -1 : 1;
    c.save(); c.translate(x, y + bob); c.scale(s * flip, s);
    // тінь
    c.save(); c.scale(1, 0.25); D.circle(c, 0, (110 - bob / s) * 4, 60); c.fillStyle = 'rgba(0,0,0,.35)'; c.fill(); c.restore();
    // тіло
    c.fillStyle = spec.body;
    if (spec.head === 'dragon') { D.rr(c, -70, -10, 140, 120, 50); c.fill(); }
    else { D.rr(c, -45, 0, 90, 105, spec.head === 'box' ? 10 : 36); c.fill(); }
    if (spec.belly) { c.fillStyle = spec.belly; D.rr(c, -25, 20, 50, 70, 25); c.fill(); }
    // руки
    c.strokeStyle = spec.body; c.lineWidth = 16; c.lineCap = 'round';
    const wave = talk ? Math.sin(t * 6) * 0.5 : Math.sin(t * 1.5) * 0.1;
    c.beginPath(); c.moveTo(-40, 25); c.lineTo(-62, 70 + wave * 30); c.stroke();
    c.beginPath(); c.moveTo(40, 25); c.lineTo(66, 55 - wave * 40); c.stroke();
    // голова
    const hy = -45;
    c.fillStyle = spec.skin;
    if (spec.head === 'box') { D.rr(c, -50, hy - 45, 100, 85, 12); c.fill(); }
    else if (spec.head === 'dragon') { D.rr(c, -55, hy - 55, 130, 90, 40); c.fill(); }
    else { D.circle(c, 0, hy, 48); c.fill(); }
    if (spec.head === 'cat') {
      c.beginPath(); c.moveTo(-42, hy - 22); c.lineTo(-30, hy - 70); c.lineTo(-8, hy - 42); c.fill();
      c.beginPath(); c.moveTo(42, hy - 22); c.lineTo(30, hy - 70); c.lineTo(8, hy - 42); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 2;
      [[-20, 10], [20, -10]].forEach(([dx]) => { c.beginPath(); c.moveTo(dx * 1.4, hy + 8); c.lineTo(dx * 3.2, hy + 2); c.stroke(); c.beginPath(); c.moveTo(dx * 1.4, hy + 12); c.lineTo(dx * 3.2, hy + 16); c.stroke(); });
    }
    if (spec.head === 'dragon') {
      c.fillStyle = spec.horn || '#ffd166';
      c.beginPath(); c.moveTo(-30, hy - 50); c.lineTo(-45, hy - 95); c.lineTo(-10, hy - 55); c.fill();
      c.beginPath(); c.moveTo(20, hy - 52); c.lineTo(20, hy - 100); c.lineTo(42, hy - 50); c.fill();
    }
    // очі
    const ex = spec.head === 'dragon' ? 10 : 0;
    const eye = (dx) => {
      c.fillStyle = spec.eyeWhite || '#fff';
      c.save(); c.translate(ex + dx, hy - 8); c.scale(1, blink);
      if (spec.eye === 'visor') { D.rr(c, -14, -6, 28, 12, 6); c.fillStyle = spec.eyeColor || '#6ff'; c.fill(); }
      else { D.circle(c, 0, 0, 11); c.fill(); c.fillStyle = spec.eyeColor || '#111'; D.circle(c, 3, 1, 5.5); c.fill(); }
      c.restore();
    };
    if (spec.eye === 'patch') { eye(-18); c.fillStyle = '#111'; D.circle(c, ex + 18, hy - 8, 12); c.fill(); c.strokeStyle = '#111'; c.lineWidth = 3; c.beginPath(); c.moveTo(-45, hy - 30); c.lineTo(45, hy - 10); c.stroke(); }
    else if (spec.eye === 'one') { c.fillStyle = '#fff'; D.circle(c, ex, hy - 10, 18); c.fill(); c.fillStyle = spec.eyeColor || '#111'; D.circle(c, ex + 4, hy - 9, 8); c.fill(); }
    else { eye(-18); eye(18); }
    // рот
    c.fillStyle = spec.mouth || '#2a0d12';
    const mw = spec.head === 'dragon' ? 34 : 18, my = spec.head === 'dragon' ? hy + 18 : hy + 20;
    if (spec.head === 'box') { D.rr(c, -20, my - 4, 40, 4 + mouth * 14, 3); c.fill(); }
    else { c.beginPath(); c.ellipse(ex, my, mw, 3 + mouth * 13, 0, 0, Math.PI * 2); c.fill(); }
    // головні убори
    if (spec.hat === 'fedora') { c.fillStyle = spec.hatColor || '#222'; D.rr(c, -70, hy - 48, 140, 12, 6); c.fill(); D.rr(c, -40, hy - 85, 80, 42, 10); c.fill(); c.fillStyle = '#b5121b'; c.fillRect(-40, hy - 56, 80, 8); }
    if (spec.hat === 'chef') { c.fillStyle = '#fff'; D.rr(c, -38, hy - 72, 76, 32, 6); c.fill(); [-24, 0, 24].forEach(dx => { D.circle(c, dx, hy - 82, 20); c.fill(); }); }
    if (spec.hat === 'antenna') { c.strokeStyle = '#ccc'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, hy - 45); c.lineTo(0, hy - 78); c.stroke(); c.fillStyle = (Math.sin(t * 6) > 0) ? '#ff3b30' : '#661111'; D.circle(c, 0, hy - 82, 8); c.fill(); }
    if (spec.hat === 'helmet') { c.fillStyle = '#c9ced6'; c.beginPath(); c.arc(0, hy - 5, 52, Math.PI, 0); c.fill(); c.fillStyle = '#ff3b30'; c.beginPath(); c.moveTo(-4, hy - 57); c.quadraticCurveTo(-30, hy - 100, -50, hy - 80); c.lineTo(4, hy - 52); c.fill(); }
    if (spec.hat === 'pirate') { c.fillStyle = '#16161a'; c.beginPath(); c.moveTo(-75, hy - 30); c.quadraticCurveTo(0, hy - 120, 75, hy - 30); c.quadraticCurveTo(0, hy - 55, -75, hy - 30); c.fill(); c.fillStyle = '#fff'; D.circle(c, 0, hy - 62, 8); c.fill(); }
    if (spec.hat === 'beanie') { c.fillStyle = spec.hatColor || '#111'; c.beginPath(); c.arc(0, hy - 10, 50, Math.PI, 0); c.fill(); c.fillRect(-52, hy - 14, 104, 12); }
    if (spec.hat === 'mask') { c.fillStyle = 'rgba(10,10,12,.92)'; D.rr(c, -46, hy - 22, 92, 26, 10); c.fill(); }
    if (spec.hat === 'antlers') { c.strokeStyle = '#8be9fd'; c.lineWidth = 5; [[-1], [1]].forEach(([k]) => { c.beginPath(); c.moveTo(k * 20, hy - 42); c.lineTo(k * 35, hy - 80); c.lineTo(k * 50, hy - 85); c.stroke(); c.fillStyle = '#8be9fd'; D.circle(c, k * 50, hy - 86, 6); c.fill(); }); }
    if (spec.hat === 'ears') { c.fillStyle = spec.skin; [-1, 1].forEach(k => { D.circle(c, k * 42, hy - 40, 26); c.fill(); }); c.fillStyle = '#ffb3c1'; [-1, 1].forEach(k => { D.circle(c, k * 42, hy - 40, 14); c.fill(); }); }
    if (spec.beak) { c.fillStyle = '#ffb000'; c.beginPath(); c.moveTo(-10, hy + 2); c.lineTo(30, hy + 10 + mouth * 6); c.lineTo(-6, hy + 22); c.fill(); }
    c.restore();
  };

  // Субтитри на канвасі (для експорту з «вшитими» субтитрами)
  D.subs = function (c, W, H, line, t, color) {
    if (!line) return;
    const words = E.wordTiming(line);
    const fs = Math.round(H * 0.052);
    c.font = `700 ${fs}px Manrope, system-ui, sans-serif`;
    const widths = words.map(w => c.measureText(w.w + ' ').width);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = (W - total) / 2; const y = H - fs * 1.4;
    c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x - fs * 0.5, y - fs * 1.1, total + fs, fs * 1.6);
    words.forEach((w, i) => {
      const p = Math.max(0, Math.min(1, (t - w.s) / (w.e - w.s)));
      c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(w.w, x, y);
      if (p > 0) {
        c.save(); c.beginPath(); c.rect(x, y - fs, widths[i] * p, fs * 1.4); c.clip();
        c.fillStyle = color || '#ff3b30'; c.fillText(w.w, x, y); c.restore();
      }
      x += widths[i];
    });
  };

  // ---------- Караоке: таймінг слів ----------
  E.wordTiming = function (line) {
    // точний таймінг кожного слова, якщо його дав Whisper
    if (Array.isArray(line.words) && line.words.length) return line.words.map(w => ({ w: w.w, s: w.s, e: w.e }));
    const ws = line.text.split(/\s+/).filter(Boolean);
    const weights = ws.map(w => w.replace(/[^\p{L}\p{N}]/gu, '').length + 1.5);
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const span = (line.end - line.start) * 0.94;
    let t = line.start;
    return ws.map((w, i) => { const d = span * weights[i] / sum; const o = { w, s: t, e: t + d }; t += d; return o; });
  };

  // ---------- WAV ----------
  E.encodeWav = function (f32, srcRate, dstRate = 24000) {
    const ratio = srcRate / dstRate, n = Math.floor(f32.length / ratio);
    const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    wstr(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); wstr(8, 'WAVE'); wstr(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, dstRate, true); v.setUint32(28, dstRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    wstr(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      let s = 0; const a = Math.floor(i * ratio), b = Math.min(f32.length, Math.floor((i + 1) * ratio));
      for (let j = a; j < b; j++) s += f32[j]; s /= Math.max(1, b - a);
      s = Math.max(-1, Math.min(1, s)); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return buf;
  };
  E.encodeWavStereo = function (ab) { // AudioBuffer -> WAV (для збереження аудіо)
    const ch = Math.min(2, ab.numberOfChannels), n = ab.length, rate = ab.sampleRate;
    const buf = new ArrayBuffer(44 + n * 2 * ch), v = new DataView(buf);
    const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    wstr(0, 'RIFF'); v.setUint32(4, 36 + n * 2 * ch, true); wstr(8, 'WAVE'); wstr(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2 * ch, true); v.setUint16(32, 2 * ch, true); v.setUint16(34, 16, true);
    wstr(36, 'data'); v.setUint32(40, n * 2 * ch, true);
    const data = [...Array(ch)].map((_, i) => ab.getChannelData(i));
    let o = 44;
    for (let i = 0; i < n; i++) for (let k = 0; k < ch; k++) { const s = Math.max(-1, Math.min(1, data[k][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return buf;
  };
  E.b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  E.unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  E.decode = async (ac, arrBuf) => await ac.decodeAudioData(arrBuf.slice(0));

  // ---------- Мікрофон ----------
  const Mic = (E.mic = { stream: null, src: null, proc: null, rec: null, level: 0 });
  Mic.open = async function () {
    const ac = E.ctx();
    if (Mic.stream && Mic.stream.active) return true;
    Mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    Mic.src = ac.createMediaStreamSource(Mic.stream);
    Mic.proc = ac.createScriptProcessor(2048, 1, 1);
    const mute = ac.createGain(); mute.gain.value = 0;
    Mic.src.connect(Mic.proc); Mic.proc.connect(mute).connect(ac.destination);
    Mic.proc.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0);
      let peak = 0; for (let i = 0; i < d.length; i += 8) peak = Math.max(peak, Math.abs(d[i]));
      Mic.level = Mic.level * 0.7 + peak * 0.3;
      if (Mic.rec) {
        if (Mic.rec.firstCtx == null) Mic.rec.firstCtx = (e.playbackTime || ac.currentTime) - d.length / ac.sampleRate;
        Mic.rec.chunks.push(new Float32Array(d));
      }
    };
    return true;
  };
  Mic.start = () => { Mic.rec = { chunks: [], firstCtx: null }; };
  Mic.stop = () => {
    const r = Mic.rec; Mic.rec = null; if (!r || !r.chunks.length) return null;
    const len = r.chunks.reduce((a, c) => a + c.length, 0), out = new Float32Array(len);
    let o = 0; r.chunks.forEach(c => { out.set(c, o); o += c.length; });
    return { pcm: out, firstCtx: r.firstCtx, rate: E.ctx().sampleRate };
  };

  // ---------- Плеєр ----------
  // clip: {type:'canvas'|'video', render, audio, duration, lines, src}
  E.Player = class {
    constructor(canvas) {
      this.cv = canvas; this.c = canvas.getContext('2d');
      this.video = null; this.raf = 0; this.playing = false; this.synth = null; this.srcs = [];
      this.onTime = null; this.burnSubs = false; this.subColor = '#ff3b30';
    }
    setClip(clip) {
      this.stop(); this.clip = clip;
      if (this.video) { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); this.video = null; this.vNode = null; }
      if (clip.type === 'video') {
        const v = document.createElement('video');
        v.src = clip.src; v.preload = 'auto'; v.playsInline = true; v.crossOrigin = 'anonymous';
        this.video = v;
        this.ready = new Promise(res => { v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', res, { once: true }); });
        v.addEventListener('seeked', () => !this.playing && this.frame(v.currentTime));
      } else this.ready = Promise.resolve();
      this.ready.then(() => this.frame(0));
    }
    activeLine(t) { return this.clip.lines.find(l => t >= l.start && t <= l.end) || null; }
    frame(t) {
      const { c, cv, clip } = this; const W = cv.width, H = cv.height;
      const line = clip && this.activeLine(t);
      if (!clip) return;
      if (clip.type === 'video') {
        c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
        const v = this.video;
        if (v && v.videoWidth) {
          const k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
          c.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
        }
      } else clip.render(c, t, W, H, line ? (line.roleKey ?? line.role) : null);
      if (this.burnSubs && line) D.subs(c, W, H, line, t, this.subColor);
      if (this.burnSubs && this.credit) { c.font = `600 ${Math.round(H * 0.022)}px Manrope, system-ui, sans-serif`; c.fillStyle = 'rgba(255,255,255,.7)'; c.textAlign = 'right'; c.fillText(this.credit, W - H * 0.03, H * 0.05); c.textAlign = 'left'; }
    }
    // Відтворення відрізка [from, to]. takes: [{t0, buffer}]; muteScene — тільки голоси
    async play(from, to, opt = {}) {
      this.stop();
      const ac = E.ctx(); await this.ready;
      to = Math.min(to, this.clip.duration);
      const master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
      if (opt.extraOut) master.connect(opt.extraOut);
      this.master = master;
      const scene = ac.createGain(); scene.gain.value = opt.sceneVol ?? 1; scene.connect(master);
      const voice = ac.createGain(); voice.gain.value = 1.6; voice.connect(master);
      const lead = 0.12, ctxStart = ac.currentTime + lead;
      this.ctxStart = ctxStart; this.from = from; this.to = to;
      if (this.clip.type === 'canvas') {
        this.synth = E.makeSynth(ac, scene, from, to, ctxStart);
        try { this.clip.audio(this.synth, from, to); } catch (e) { console.warn(e); }
      } else if (this.video) {
        const v = this.video;
        if (!this.vNode) { try { this.vNode = ac.createMediaElementSource(v); } catch (e) { this.vNode = null; } }
        if (this.vNode) { this.vNode.disconnect(); this.vNode.connect(scene); }
        v.currentTime = from;
        setTimeout(() => v.play().catch(() => {}), lead * 1000);
      }
      for (const tk of opt.takes || []) {
        if (!tk || !tk.buffer) continue;
        const end = tk.t0 + tk.buffer.duration;
        if (end < from || tk.t0 > to) continue;
        const s = ac.createBufferSource(); s.buffer = tk.buffer; s.connect(voice);
        const offset = Math.max(0, from - tk.t0);
        s.start(ctxStart + Math.max(0, tk.t0 - from), offset, Math.max(0.01, Math.min(tk.buffer.duration - offset, to - Math.max(from, tk.t0))));
        this.srcs.push(s);
      }
      this.playing = true;
      return new Promise(resolve => {
        this.resolve = resolve;
        const tick = () => {
          if (!this.playing) return;
          let t = from + Math.max(0, ac.currentTime - ctxStart);
          if (this.clip.type === 'video' && this.video && !this.video.paused) t = this.video.currentTime;
          this.t = t;
          this.frame(t);
          this.onTime && this.onTime(t);
          if (t >= to) { this.stop(); return; }
          this.raf = requestAnimationFrame(tick);
        };
        this.raf = requestAnimationFrame(tick);
      });
    }
    clipTimeOfCtx(ct) { return this.from + (ct - this.ctxStart); }
    stop() {
      cancelAnimationFrame(this.raf);
      const was = this.playing; this.playing = false;
      if (this.synth) { this.synth.stopAll(); this.synth = null; }
      this.srcs.forEach(s => { try { s.stop(); } catch {} }); this.srcs = [];
      if (this.video) this.video.pause();
      if (this.master) { const m = this.master; setTimeout(() => { try { m.disconnect(); } catch {} }, 60); this.master = null; }
      if (was && this.resolve) { const r = this.resolve; this.resolve = null; r(); }
    }
  };

  // ---------- Експорт ----------
  // Відео: записуємо канвас + мікс у реальному часі
  E.exportVideo = async function (player, takes, onProgress) {
    const ac = E.ctx();
    const dest = ac.createMediaStreamDestination();
    const stream = new MediaStream([...player.cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
    const mime = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4e6 } : undefined);
    const parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const done = new Promise(r => (rec.onstop = r));
    rec.start(250);
    const prevOn = player.onTime;
    player.onTime = t => { prevOn && prevOn(t); onProgress && onProgress(t / player.clip.duration); };
    await player.play(0, player.clip.duration, { takes, extraOut: dest });
    player.onTime = prevOn;
    await new Promise(r => setTimeout(r, 200));
    rec.stop(); await done;
    const type = (mime || 'video/webm').split(';')[0];
    return new Blob(parts, { type });
  };
  // Аудіо: швидкий офлайн-рендер (WAV)
  E.exportAudio = async function (clip, takes) {
    const rate = 44100, dur = clip.duration + 0.3;
    const oc = new OfflineAudioContext(2, Math.ceil(rate * dur), rate);
    const scene = oc.createGain(); scene.connect(oc.destination);
    const voice = oc.createGain(); voice.gain.value = 1.6; voice.connect(oc.destination);
    if (clip.type === 'canvas') clip.audio(E.makeSynth(oc, scene, 0, clip.duration, 0), 0, clip.duration);
    else {
      try {
        const ab = await (await fetch(clip.src)).arrayBuffer();
        const b = await oc.decodeAudioData(ab);
        const s = oc.createBufferSource(); s.buffer = b; s.connect(scene); s.start(0);
      } catch (e) { console.warn('Не вдалося декодувати звук відео', e); }
    }
    for (const tk of takes) {
      if (!tk || !tk.buffer) continue;
      const s = oc.createBufferSource(); s.buffer = tk.buffer; s.connect(voice);
      s.start(Math.max(0, tk.t0), Math.max(0, -tk.t0));
    }
    const out = await oc.startRendering();
    return new Blob([E.encodeWavStereo(out)], { type: 'audio/wav' });
  };
})();
