// DUB/STUDIO — вбудована бібліотека: оригінальні анімовані сцени зі звуком без реплік
// Кожна сцена має субтитри п'ятьма мовами. Свої відеокліпи додаються через «+ Свій кліп».
(function () {
  const { draw: D } = window.DubEngine;
  const CHAR = { uk: 'Персонаж', en: 'Character', de: 'Figur', pl: 'Postać', es: 'Personaje', fr: 'Personnage', it: 'Personaggio', ru: 'Персонаж', nl: 'Personage', pt: 'Personagem', cs: 'Postava' };
  const LANGS = (window.DUB_LANGS = { uk: 'Українська', en: 'English', de: 'Deutsch', pl: 'Polski', es: 'Español' });

  // допоміжне: малюємо в координатах 1280×720
  const scene = fn => (c, t, W, H, role) => { c.save(); c.scale(W / 1280, H / 720); fn(c, t, role); c.restore(); };
  const stars = (c, t, n, speed, seed) => {
    const r = D.rand(seed);
    for (let i = 0; i < n; i++) {
      const x = (r() * 1400 - t * speed * (0.3 + r())) % 1400, y = r() * 720, s = r() * 2.2 + 0.4;
      c.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; c.fillRect((x + 1400) % 1400 - 60, y, s, s);
    }
  };
  // ноти
  const N = { C3: 130.8, D3: 146.8, E3: 164.8, F3: 174.6, G3: 196, A3: 220, B3: 246.9, C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, G4: 392, A4: 440, B4: 493.9, C5: 523.3, D5: 587.3, E5: 659.3, G5: 784, A2: 110, G2: 98, F2: 87.3, E2: 82.4, D2: 73.4, Bb2: 116.5, Eb3: 155.6, Ab3: 207.7, Bb3: 233.1 };

  const CLIPS = [
    // 1 ─────────────────────────────────────────────
    {
      id: 'space', genre: 'cartoon', duration: 16,
      title: { uk: 'Космічна доставка', en: 'Space Delivery', de: 'Weltraum-Lieferung', pl: 'Kosmiczna dostawa', es: 'Entrega espacial' },
      roles: {
        r: { uk: 'Робот-кур’єр', en: 'Robot courier', de: 'Roboter-Kurier', pl: 'Robot-kurier', es: 'Robot repartidor' },
        a: { uk: 'Прибулець', en: 'Alien', de: 'Alien', pl: 'Kosmita', es: 'Alienígena' }
      },
      lines: [
        { role: 'r', start: 1.5, end: 4.0, text: { uk: 'Доставка! Одна піца з метеоритним сиром.', en: 'Delivery! One pizza with meteorite cheese.', de: 'Lieferung! Eine Pizza mit Meteoritenkäse.', pl: 'Dostawa! Jedna pizza z meteorytowym serem.', es: '¡Entrega! Una pizza con queso de meteorito.' } },
        { role: 'a', start: 4.6, end: 7.0, text: { uk: 'Я замовляв її три світлові роки тому!', en: 'I ordered it three light-years ago!', de: 'Ich habe sie vor drei Lichtjahren bestellt!', pl: 'Zamówiłem ją trzy lata świetlne temu!', es: '¡La pedí hace tres años luz!' } },
        { role: 'r', start: 7.6, end: 10.4, text: { uk: 'Вибачте, на Юпітері були жахливі затори.', en: 'Sorry, the traffic on Jupiter was terrible.', de: 'Entschuldigung, auf dem Jupiter war Stau.', pl: 'Przepraszam, na Jowiszu były straszne korki.', es: 'Perdón, había un atasco horrible en Júpiter.' } },
        { role: 'a', start: 11.0, end: 13.6, text: { uk: 'Гаразд. Але чайових — нуль кредитів.', en: 'Fine. But the tip is zero credits.', de: 'Na gut. Aber Trinkgeld gibt es null Credits.', pl: 'Dobra. Ale napiwek to zero kredytów.', es: 'Vale. Pero la propina es cero créditos.' } },
        { role: 'r', start: 14.0, end: 15.6, text: { uk: 'Як завжди…', en: 'As always…', de: 'Wie immer…', pl: 'Jak zawsze…', es: 'Como siempre…' } }
      ],
      render: scene((c, t, role) => {
        c.fillStyle = D.grad(c, 0, 720, ['#07051a', '#1b0f3d', '#3a1250']); c.fillRect(0, 0, 1280, 720);
        stars(c, t, 160, 30, 3);
        // планета
        const g = c.createRadialGradient(1040, 170, 10, 1060, 190, 150); g.addColorStop(0, '#ffb37a'); g.addColorStop(1, '#a02d5c');
        c.fillStyle = g; D.circle(c, 1060, 190, 120); c.fill();
        c.strokeStyle = 'rgba(255,220,180,.6)'; c.lineWidth = 6; c.beginPath(); c.ellipse(1060, 190, 200, 38, -0.3, 0, Math.PI * 2); c.stroke();
        // корпус корабля і шлюз
        c.fillStyle = '#23263a'; c.beginPath(); c.moveTo(0, 520); c.lineTo(1280, 470); c.lineTo(1280, 720); c.lineTo(0, 720); c.fill();
        c.fillStyle = '#2f3450'; c.fillRect(720, 170, 360, 330);
        c.fillStyle = '#0d0f1a'; c.fillRect(760, 205, 280, 295);
        const open = Math.min(1, Math.max(0, (t - 0.8) * 1.5));
        c.fillStyle = '#3d4466'; c.fillRect(760, 205, 140 * (1 - open), 295); c.fillRect(900 + 140 * open, 205, 140 * (1 - open), 295);
        c.fillStyle = '#7bffda'; c.fillRect(720, 160, 360, 8);
        for (let i = 0; i < 6; i++) { c.fillStyle = (Math.sin(t * 3 + i) > 0) ? '#ff3b30' : '#55202a'; c.fillRect(740 + i * 60, 520, 26, 8); }
        // герої
        D.char(c, 420, 400, 1.15, { body: '#c9d1e0', skin: '#e3e8f2', head: 'box', eye: 'visor', eyeColor: '#38f9d7', hat: 'antenna', belly: '#ff3b30', phase: 0 }, role === 'r', t);
        // піца
        c.save(); c.translate(530, 470 + Math.sin(t * 2.2) * 3); c.fillStyle = '#f2c14e'; c.beginPath(); c.moveTo(0, 0); c.lineTo(70, -10); c.lineTo(40, 30); c.fill(); c.fillStyle = '#c0392b'; D.circle(c, 38, 5, 6); c.fill(); c.restore();
        if (open > 0.5) D.char(c, 900, 390, 1.1, { body: '#3ddc84', skin: '#62f29b', head: 'round', eye: 'one', eyeColor: '#5a189a', hat: 'antlers', mouth: '#1b4332', phase: 2 }, role === 'a', t, { flip: true });
        D.vignette(c, 1280, 720, 0.5);
      }),
      audio(S) {
        S.drone(55, { type: 'sawtooth', vol: 0.02 }); S.drone(82.5, { vol: 0.03 });
        S.tone(0.5, 880, 0.18, { vol: 0.12 }); S.tone(0.72, 660, 0.3, { vol: 0.12 });
        S.noise(0.8, 0.7, { freq: 400, sweep: 3000, vol: 0.12 });
        S.seq([N.A4, 0, N.E5, 0, N.C5, 0, N.E5, N.G5, N.A4, 0, N.E5, 0, N.D5, 0, N.C5, 0], 110, { type: 'square', vol: 0.025, start: 1.2 });
        S.seq([N.A2, 0, 0, 0, N.A2, 0, N.G2, 0, N.F2, 0, 0, 0, N.G2, 0, 0, 0], 110, { type: 'triangle', vol: 0.09, start: 1.2 });
        S.noise(13.8, 0.9, { freq: 300, sweep: 4000, filter: 'bandpass', vol: 0.15 });
        S.tone(15.7, 220, 0.25, { slide: 110, type: 'square', vol: 0.05 });
      }
    },
    // 2 ─────────────────────────────────────────────
    {
      id: 'noir', genre: 'film', duration: 17,
      title: { uk: 'Дощове алібі', en: 'Rainy Alibi', de: 'Regen-Alibi', pl: 'Deszczowe alibi', es: 'Coartada bajo la lluvia' },
      roles: {
        d: { uk: 'Детектив', en: 'Detective', de: 'Detektiv', pl: 'Detektyw', es: 'Detective' },
        i: { uk: 'Інформатор', en: 'Informant', de: 'Informant', pl: 'Informator', es: 'Informante' }
      },
      lines: [
        { role: 'd', start: 1.2, end: 4.0, text: { uk: 'Ти був біля порту тієї ночі. Не заперечуй.', en: 'You were at the docks that night. Don’t deny it.', de: 'Du warst in der Nacht am Hafen. Leugne es nicht.', pl: 'Byłeś w porcie tamtej nocy. Nie zaprzeczaj.', es: 'Estabas en el puerto esa noche. No lo niegues.' } },
        { role: 'i', start: 4.6, end: 7.2, text: { uk: 'Я лише годував котів, клянуся мамою!', en: 'I was just feeding cats, I swear!', de: 'Ich habe nur Katzen gefüttert, ich schwöre!', pl: 'Tylko karmiłem koty, przysięgam!', es: '¡Solo daba de comer a los gatos, lo juro!' } },
        { role: 'd', start: 7.8, end: 10.8, text: { uk: 'О третій ночі? З мішком діамантів?', en: 'At three a.m.? With a bag of diamonds?', de: 'Um drei Uhr nachts? Mit einem Sack Diamanten?', pl: 'O trzeciej w nocy? Z workiem diamentów?', es: '¿A las tres de la mañana? ¿Con un saco de diamantes?' } },
        { role: 'i', start: 11.4, end: 14.0, text: { uk: 'Це були… дуже багаті коти.', en: 'They were… very rich cats.', de: 'Das waren… sehr reiche Katzen.', pl: 'To były… bardzo bogate koty.', es: 'Eran… gatos muy ricos.' } },
        { role: 'd', start: 14.6, end: 16.5, text: { uk: 'Ходімо. Розкажеш це судді.', en: 'Let’s go. Tell it to the judge.', de: 'Komm mit. Erzähl das dem Richter.', pl: 'Idziemy. Opowiesz to sędziemu.', es: 'Vámonos. Cuéntaselo al juez.' } }
      ],
      render: scene((c, t, role) => {
        const flash = (t > 0.3 && t < 0.45) || (t > 10.9 && t < 11.05) ? 1 : 0;
        c.fillStyle = flash ? '#d8d8e0' : D.grad(c, 0, 720, ['#0b0c10', '#1a1c22', '#24262d']); c.fillRect(0, 0, 1280, 720);
        // цегла
        c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 2;
        for (let y = 40; y < 560; y += 36) for (let x = (y / 36 % 2) * 40; x < 1280; x += 80) c.strokeRect(x, y, 80, 36);
        // вікно з червоним неоном
        c.fillStyle = '#120708'; c.fillRect(880, 90, 260, 160);
        c.fillStyle = `rgba(255,40,50,${0.6 + Math.sin(t * 13) * 0.08 * (Math.sin(t * 2) > 0.8 ? 4 : 1)})`;
        c.font = '800 54px Unbounded, sans-serif'; c.fillText('HOTEL', 905, 190);
        // ліхтар
        c.fillStyle = '#15161a'; c.fillRect(170, 120, 14, 460); c.fillRect(170, 120, 90, 10);
        const lg = c.createRadialGradient(255, 150, 5, 255, 400, 330); lg.addColorStop(0, 'rgba(255,240,200,.35)'); lg.addColorStop(1, 'rgba(255,240,200,0)');
        c.fillStyle = lg; c.beginPath(); c.moveTo(235, 140); c.lineTo(80, 600); c.lineTo(460, 600); c.lineTo(275, 140); c.fill();
        // тротуар і калюжі
        c.fillStyle = '#101114'; c.fillRect(0, 560, 1280, 160);
        c.fillStyle = 'rgba(255,40,50,.12)'; c.beginPath(); c.ellipse(1000, 640, 180, 18, 0, 0, Math.PI * 2); c.fill();
        D.char(c, 470, 400, 1.15, { body: '#3b3a36', skin: '#d9c3a5', head: 'round', hat: 'fedora', hatColor: '#1c1b19', phase: 1 }, role === 'd', t);
        D.char(c, 820, 410, 1.0, { body: '#5a5f66', skin: '#c9b39a', head: 'round', hat: 'beanie', hatColor: '#7a1016', phase: 3 }, role === 'i', t, { flip: true });
        // дощ
        const r = D.rand(11); c.strokeStyle = 'rgba(200,210,230,.35)'; c.lineWidth = 1.5; c.beginPath();
        for (let i = 0; i < 220; i++) { const x = r() * 1400, sp = 900 + r() * 500, y = (r() * 720 + t * sp) % 760 - 20; c.moveTo(x - y * 0.12, y); c.lineTo(x - y * 0.12 - 5, y + 22); }
        c.stroke();
        // знебарвлення: кадр у ч/б, крім червоного неону
        D.vignette(c, 1280, 720, 0.7); D.grain(c, 1280, 720, t, 0.08);
      }),
      audio(S) {
        S.ambient({ freq: 3000, filter: 'highpass', vol: 0.06 });
        S.ambient({ freq: 500, vol: 0.05, lfo: 0.3 });
        S.noise(0.3, 2.2, { freq: 180, vol: 0.4, rel: 2 }); S.noise(10.9, 2.5, { freq: 150, vol: 0.45, rel: 2.2 });
        const bass = [N.D2, 0, 0, N.D2, 0, 0, N.F2, 0, N.G2, 0, 0, N.Ab3 / 2, 0, 0, N.G2, 0];
        S.seq(bass, 72, { type: 'sine', vol: 0.12, start: 1, len: 1.6 });
        [[2.5, N.F4], [3.3, N.A4], [6.5, N.D4], [9.2, N.Ab3], [12.2, N.F4], [12.9, N.E4], [15.5, N.D4]].forEach(([tt, f]) => S.tone(tt, f, 1.4, { type: 'triangle', vol: 0.05, rel: 1.1 }));
        S.tone(16.4, N.D3, 0.6, { type: 'sine', vol: 0.08 });
      }
    },
    // 3 ─────────────────────────────────────────────
    {
      id: 'chef', genre: 'cartoon', duration: 16,
      title: { uk: 'Кіт-шеф', en: 'Chef Cat', de: 'Koch-Kater', pl: 'Kot szef kuchni', es: 'Gato chef' },
      roles: {
        m: { uk: 'Миша-критик', en: 'Mouse critic', de: 'Maus-Kritikerin', pl: 'Mysz-krytyk', es: 'Ratona crítica' },
        k: { uk: 'Кіт-шеф', en: 'Chef Cat', de: 'Koch-Kater', pl: 'Kot szef', es: 'Gato chef' }
      },
      lines: [
        { role: 'm', start: 1.0, end: 3.6, text: { uk: 'Шефе, у моєму супі плаває риба!', en: 'Chef, there’s a fish swimming in my soup!', de: 'Chef, in meiner Suppe schwimmt ein Fisch!', pl: 'Szefie, w mojej zupie pływa ryba!', es: '¡Chef, hay un pez nadando en mi sopa!' } },
        { role: 'k', start: 4.2, end: 6.8, text: { uk: 'Звісно. Я ж кіт. Це фірмова страва.', en: 'Of course. I’m a cat. It’s the house special.', de: 'Natürlich. Ich bin ein Kater. Spezialität des Hauses.', pl: 'Oczywiście. Jestem kotem. To danie firmowe.', es: 'Claro. Soy un gato. Es la especialidad.' } },
        { role: 'm', start: 7.4, end: 10.0, text: { uk: 'Я миша! Мені обіцяли сирне меню!', en: 'I’m a mouse! You promised a cheese menu!', de: 'Ich bin eine Maus! Versprochen war ein Käsemenü!', pl: 'Jestem myszą! Obiecano mi serowe menu!', es: '¡Soy una ratona! ¡Me prometieron un menú de queso!' } },
        { role: 'k', start: 10.6, end: 13.0, text: { uk: 'Сир закінчився. Я його… випадково з’їв.', en: 'We’re out of cheese. I… accidentally ate it.', de: 'Der Käse ist alle. Ich habe ihn… aus Versehen gegessen.', pl: 'Ser się skończył. Ja go… przypadkiem zjadłem.', es: 'Se acabó el queso. Me lo… comí sin querer.' } },
        { role: 'm', start: 13.6, end: 15.6, text: { uk: 'Одна зірка. І то з жалю.', en: 'One star. And that’s out of pity.', de: 'Ein Stern. Und das aus Mitleid.', pl: 'Jedna gwiazdka. I to z litości.', es: 'Una estrella. Y por lástima.' } }
      ],
      render: scene((c, t, role) => {
        c.fillStyle = '#1d3b47'; c.fillRect(0, 0, 1280, 720);
        // плитка
        for (let y = 0; y < 460; y += 64) for (let x = 0; x < 1280; x += 64) { c.fillStyle = ((x + y) / 64) % 2 ? '#24505e' : '#1f4552'; c.fillRect(x, y, 62, 62); }
        // полиця, каструлі
        c.fillStyle = '#5b3a29'; c.fillRect(80, 150, 460, 16);
        [[130, '#c0c6cc'], [250, '#e85d3f'], [380, '#c0c6cc']].forEach(([x, col], i) => { c.fillStyle = col; D.rr(c, x, 95, 90, 55, 8); c.fill(); c.fillRect(x - 15, 100, 15, 8); });
        // стіл
        c.fillStyle = '#e9e2d0'; c.fillRect(0, 520, 1280, 200); c.fillStyle = '#c8bfa8'; c.fillRect(0, 520, 1280, 12);
        // плита з парою
        c.fillStyle = '#2b2b30'; c.fillRect(900, 430, 300, 90); c.fillStyle = '#ff6b3d'; c.fillRect(940, 500, 80, 6); c.fillRect(1080, 500, 80, 6);
        c.fillStyle = '#8a9099'; D.rr(c, 950, 370, 200, 70, 10); c.fill();
        for (let i = 0; i < 5; i++) { const p = (t * 0.6 + i / 5) % 1; c.fillStyle = `rgba(255,255,255,${0.25 * (1 - p)})`; D.circle(c, 990 + i * 30 + Math.sin(t * 2 + i) * 15, 360 - p * 200, 18 + p * 30); c.fill(); }
        D.char(c, 330, 420, 0.8, { body: '#9aa3ad', skin: '#b8c0c9', head: 'round', hat: 'ears', eyeColor: '#111', phase: 2 }, role === 'm', t);
        // тарілка супу з рибою
        c.fillStyle = '#fff'; c.beginPath(); c.ellipse(470, 540, 90, 22, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e8b04b'; c.beginPath(); c.ellipse(470, 535, 70, 14, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ff8c42'; c.save(); c.translate(460 + Math.sin(t * 3) * 20, 528); c.beginPath(); c.ellipse(0, 0, 20, 8, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(18, 0); c.lineTo(32, -9); c.lineTo(32, 9); c.fill(); c.restore();
        D.char(c, 760, 380, 1.15, { body: '#ffffff', skin: '#f2994a', head: 'cat', hat: 'chef', eyeColor: '#2d6a4f', mouth: '#5c1d0e', phase: 0 }, role === 'k', t, { flip: true });
        D.vignette(c, 1280, 720, 0.4);
      }),
      audio(S) {
        S.ambient({ freq: 5000, filter: 'highpass', vol: 0.035, lfo: 2.5 });
        S.seq([N.C4, N.E4, N.G4, N.E4, N.F4, N.A4, N.C5, N.A4, N.G4, N.B4, N.D5, N.B4, N.C5, 0, N.G4, 0], 140, { type: 'square', vol: 0.025, start: 0.5 });
        S.seq([N.C3, 0, N.G2 * 2, 0, N.F3, 0, N.C3, 0, N.G2 * 2, 0, N.D3, 0, N.C3, 0, N.G2 * 2, 0], 140, { type: 'triangle', vol: 0.08, start: 0.5 });
        S.drums(['k', 0, 'h', 0, 's', 0, 'h', 0], 140, { start: 0.5, vol: 0.6 });
        S.tone(4.0, 1400, 0.6, { type: 'triangle', vol: 0.08, slide: 1350 }); S.tone(4.0, 2100, 0.5, { type: 'sine', vol: 0.05 });
        S.tone(13.2, 300, 0.4, { slide: 150, type: 'sawtooth', vol: 0.05 });
      }
    },
    // 4 ─────────────────────────────────────────────
    {
      id: 'dragon', genre: 'cartoon', duration: 17,
      title: { uk: 'Дракон на співбесіді', en: 'Dragon Job Interview', de: 'Drache im Vorstellungsgespräch', pl: 'Smok na rozmowie o pracę', es: 'Dragón en una entrevista' },
      roles: {
        k: { uk: 'Лицар', en: 'Knight', de: 'Ritter', pl: 'Rycerz', es: 'Caballero' },
        d: { uk: 'Дракон', en: 'Dragon', de: 'Drache', pl: 'Smok', es: 'Dragón' }
      },
      lines: [
        { role: 'k', start: 1.0, end: 3.6, text: { uk: 'Отже, чому ви хочете працювати в замку?', en: 'So, why do you want to work at the castle?', de: 'Also, warum möchten Sie im Schloss arbeiten?', pl: 'Więc dlaczego chcesz pracować w zamku?', es: 'Bueno, ¿por qué quiere trabajar en el castillo?' } },
        { role: 'd', start: 4.2, end: 7.0, text: { uk: 'Я відмінно опалюю приміщення взимку.', en: 'I’m excellent at heating rooms in winter.', de: 'Ich heize Räume im Winter hervorragend.', pl: 'Świetnie ogrzewam pomieszczenia zimą.', es: 'Caliento las salas de maravilla en invierno.' } },
        { role: 'k', start: 7.6, end: 10.0, text: { uk: 'А минулого разу ви спалили конюшню.', en: 'Last time you burned down the stables.', de: 'Letztes Mal haben Sie den Stall abgebrannt.', pl: 'Ostatnio spaliłeś stajnię.', es: 'La última vez quemó los establos.' } },
        { role: 'd', start: 10.6, end: 13.6, text: { uk: 'То був тимбілдинг. Коні були в захваті.', en: 'That was team building. The horses loved it.', de: 'Das war Teambuilding. Die Pferde waren begeistert.', pl: 'To był team building. Konie były zachwycone.', es: 'Fue team building. A los caballos les encantó.' } },
        { role: 'k', start: 14.2, end: 16.4, text: { uk: 'Ми вам передзвонимо.', en: 'We’ll call you back.', de: 'Wir melden uns bei Ihnen.', pl: 'Oddzwonimy do pana.', es: 'Ya le llamaremos.' } }
      ],
      render: scene((c, t, role) => {
        c.fillStyle = D.grad(c, 0, 720, ['#2b1a4a', '#7a2e5a', '#f08a4b']); c.fillRect(0, 0, 1280, 720);
        // замок
        c.fillStyle = '#2a2236';
        c.fillRect(120, 160, 300, 400); c.fillRect(80, 100, 90, 460); c.fillRect(370, 100, 90, 460);
        for (let x = 80; x < 460; x += 30) c.fillRect(x, 85, 18, 20);
        c.fillStyle = '#ffcf6b'; [[110, 180], [400, 180], [240, 260], [300, 260]].forEach(([x, y]) => c.fillRect(x, y, 20, 34));
        c.fillStyle = '#ff3b30'; c.beginPath(); c.moveTo(125, 100); c.lineTo(125, 40); c.lineTo(175, 55); c.lineTo(125, 70); c.fill();
        // земля
        c.fillStyle = '#1a2e1f'; c.beginPath(); c.moveTo(0, 560); c.quadraticCurveTo(640, 500, 1280, 560); c.lineTo(1280, 720); c.lineTo(0, 720); c.fill();
        // стіл співбесіди
        c.fillStyle = '#6b4226'; c.fillRect(470, 500, 260, 20); c.fillRect(490, 520, 14, 80); c.fillRect(696, 520, 14, 80);
        c.fillStyle = '#f5f0e1'; c.save(); c.translate(560, 492); c.rotate(-0.08); c.fillRect(0, 0, 60, 8); c.restore();
        D.char(c, 560, 390, 0.95, { body: '#8d99ae', skin: '#f1c9a5', head: 'round', hat: 'helmet', phase: 1 }, role === 'k', t);
        D.char(c, 960, 360, 1.25, { body: '#2a9d8f', skin: '#34c3b1', belly: '#e9c46a', head: 'dragon', horn: '#f4a261', eyeColor: '#e63946', mouth: '#5c0f14', phase: 0 }, role === 'd', t, { flip: true });
        // вогник із ніздрів
        if (t > 13.8 && t < 14.6) { const p = (t - 13.8) / 0.8; c.fillStyle = `rgba(255,${120 + p * 80},40,${1 - p})`; D.circle(c, 870 - p * 140, 300, 20 + p * 50); c.fill(); }
        D.vignette(c, 1280, 720, 0.45);
      }),
      audio(S) {
        S.drone(N.D3 / 2, { type: 'sawtooth', vol: 0.02 }); S.drone(N.A2, { type: 'triangle', vol: 0.03 });
        S.seq([N.D4, N.F4, N.A4, N.F4, N.G4, N.E4, N.D4, 0, N.C4, N.E4, N.G4, N.E4, N.F4, N.D4, N.A3, 0], 100, { type: 'triangle', vol: 0.05, start: 0.3, len: 0.5 });
        S.noise(13.8, 1.2, { freq: 260, vol: 0.4, sweep: 90 }); S.tone(13.8, 120, 1.0, { slide: 60, type: 'sawtooth', vol: 0.12 });
        S.tone(16.5, N.D4, 0.4, { type: 'triangle', vol: 0.06 });
      }
    },
    // 5 ─────────────────────────────────────────────
    {
      id: 'heist', genre: 'film', duration: 16,
      title: { uk: 'Пограбування о 3:00', en: 'The 3 A.M. Heist', de: 'Der Coup um 3 Uhr', pl: 'Skok o 3:00', es: 'El golpe de las 3:00' },
      roles: {
        a: { uk: 'Ватажок', en: 'Leader', de: 'Anführerin', pl: 'Szefowa', es: 'Líder' },
        b: { uk: 'Новачок', en: 'Rookie', de: 'Neuling', pl: 'Nowy', es: 'Novato' }
      },
      lines: [
        { role: 'a', start: 1.0, end: 3.4, text: { uk: 'Лазери вимкнено. У нас дев’яносто секунд.', en: 'Lasers are off. We have ninety seconds.', de: 'Laser sind aus. Wir haben neunzig Sekunden.', pl: 'Lasery wyłączone. Mamy dziewięćdziesiąt sekund.', es: 'Láseres apagados. Tenemos noventa segundos.' } },
        { role: 'b', start: 4.0, end: 6.6, text: { uk: 'Чекай… я забув код від сейфа.', en: 'Wait… I forgot the safe code.', de: 'Warte… ich habe den Tresorcode vergessen.', pl: 'Czekaj… zapomniałem kodu do sejfu.', es: 'Espera… olvidé el código de la caja fuerte.' } },
        { role: 'a', start: 7.2, end: 9.6, text: { uk: 'Ти ж його набив собі на руці!', en: 'You literally tattooed it on your arm!', de: 'Du hast ihn dir doch auf den Arm tätowiert!', pl: 'Przecież wytatuowałeś go sobie na ręce!', es: '¡Si te lo tatuaste en el brazo!' } },
        { role: 'b', start: 10.2, end: 12.8, text: { uk: 'На лівій. А тату я робив на правій.', en: 'On the left one. The tattoo is on the right.', de: 'Auf dem linken. Das Tattoo ist rechts.', pl: 'Na lewej. A tatuaż zrobiłem na prawej.', es: 'En el izquierdo. El tatuaje está en el derecho.' } },
        { role: 'a', start: 13.4, end: 15.5, text: { uk: 'Біжимо. Просто біжимо.', en: 'Run. Just run.', de: 'Lauf. Einfach laufen.', pl: 'Uciekamy. Po prostu uciekamy.', es: 'Corre. Solo corre.' } }
      ],
      render: scene((c, t, role) => {
        const alarm = t > 13 ? (Math.sin(t * 12) > 0 ? 1 : 0) : 0;
        c.fillStyle = alarm ? '#3a0a0e' : '#0a0f14'; c.fillRect(0, 0, 1280, 720);
        // підлога в перспективі
        c.strokeStyle = 'rgba(80,140,170,.18)'; c.lineWidth = 1.5;
        for (let i = -10; i <= 10; i++) { c.beginPath(); c.moveTo(640 + i * 30, 380); c.lineTo(640 + i * 200, 720); c.stroke(); }
        for (let y = 400; y < 720; y += (y - 370) * 0.25) { c.beginPath(); c.moveTo(0, y); c.lineTo(1280, y); c.stroke(); }
        // сейф
        c.fillStyle = '#39424e'; D.rr(c, 900, 120, 300, 300, 16); c.fill();
        c.strokeStyle = '#7d8a99'; c.lineWidth = 10; D.circle(c, 1050, 270, 80); c.stroke();
        c.save(); c.translate(1050, 270); c.rotate(t * 0.8); c.strokeStyle = '#c9d4e0'; c.lineWidth = 8; for (let i = 0; i < 3; i++) { c.rotate(Math.PI * 2 / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 70); c.stroke(); } c.restore();
        // лазери: вимикаються на 0.8 с, вмикаються з тривогою
        const on = t < 0.8 || t > 13;
        if (on) { c.strokeStyle = 'rgba(255,40,60,.85)'; c.lineWidth = 3; c.shadowColor = '#ff2840'; c.shadowBlur = 14; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(0, 200 + i * 55); c.lineTo(1280, 120 + i * 70 + Math.sin(t + i) * 10); c.stroke(); } c.shadowBlur = 0; }
        D.char(c, 380, 410, 1.05, { body: '#15171c', skin: '#d1a17e', head: 'round', hat: 'mask', eyeWhite: '#fff', phase: 0 }, role === 'a', t);
        D.char(c, 690, 420, 0.98, { body: '#1d2129', skin: '#9c6b4e', head: 'round', hat: 'beanie', hatColor: '#0b0b0d', phase: 2 }, role === 'b', t, { flip: true });
        // промінь ліхтарика
        c.fillStyle = 'rgba(200,230,255,.08)'; c.beginPath(); c.moveTo(440, 440); c.lineTo(1000, 180 + Math.sin(t) * 40); c.lineTo(1000, 360 + Math.sin(t) * 40); c.fill();
        D.vignette(c, 1280, 720, 0.75); D.grain(c, 1280, 720, t, 0.05);
      }),
      audio(S) {
        S.ambient({ freq: 120, vol: 0.06 });
        S.tone(0.0, 520, 0.8, { type: 'sawtooth', vol: 0.03 }); S.tone(0.8, 400, 0.25, { slide: 60, type: 'square', vol: 0.06 });
        S.seq([N.E2, N.E2, 0, N.E2, N.G2, 0, N.E2, 0, N.E2, N.E2, 0, N.E2, N.Bb2, 0, N.A2, 0], 124, { type: 'sawtooth', vol: 0.05, start: 1, end: 13, len: 0.5 });
        S.drums(['k', 0, 'h', 'h', 0, 'k', 'h', 0], 124, { start: 1, end: 13, vol: 0.5 });
        for (let tt = 13; tt < 16; tt += 0.5) S.tone(tt, 900, 0.45, { slide: 600, type: 'square', vol: 0.05 });
        S.drums(['k', 'h', 'k', 'h'], 170, { start: 13, vol: 0.8 });
      }
    },
    // 6 ─────────────────────────────────────────────
    {
      id: 'pirates', genre: 'cartoon', duration: 16,
      title: { uk: 'Капітан і папуга', en: 'Captain and Parrot', de: 'Kapitän und Papagei', pl: 'Kapitan i papuga', es: 'El capitán y el loro' },
      roles: {
        c: { uk: 'Капітан', en: 'Captain', de: 'Kapitän', pl: 'Kapitan', es: 'Capitán' },
        p: { uk: 'Папуга', en: 'Parrot', de: 'Papagei', pl: 'Papuga', es: 'Loro' }
      },
      lines: [
        { role: 'c', start: 1.0, end: 3.4, text: { uk: 'Земля на обрії! Скарб уже наш!', en: 'Land ho! The treasure is ours!', de: 'Land in Sicht! Der Schatz gehört uns!', pl: 'Ziemia na horyzoncie! Skarb jest nasz!', es: '¡Tierra a la vista! ¡El tesoro es nuestro!' } },
        { role: 'p', start: 4.0, end: 6.2, text: { uk: 'Капітане, це хмара. Знову.', en: 'Captain, that’s a cloud. Again.', de: 'Kapitän, das ist eine Wolke. Schon wieder.', pl: 'Kapitanie, to chmura. Znowu.', es: 'Capitán, es una nube. Otra vez.' } },
        { role: 'c', start: 6.8, end: 9.4, text: { uk: 'Тоді чому вона схожа на острів?', en: 'Then why does it look like an island?', de: 'Warum sieht sie dann aus wie eine Insel?', pl: 'To czemu wygląda jak wyspa?', es: '¿Entonces por qué parece una isla?' } },
        { role: 'p', start: 10.0, end: 12.8, text: { uk: 'Бо ми пливемо колами вже тиждень.', en: 'Because we’ve been sailing in circles for a week.', de: 'Weil wir seit einer Woche im Kreis segeln.', pl: 'Bo od tygodnia pływamy w kółko.', es: 'Porque llevamos una semana navegando en círculos.' } },
        { role: 'c', start: 13.4, end: 15.5, text: { uk: '…Ніхто не повинен про це дізнатися.', en: '…Nobody must ever find out.', de: '…Davon darf niemand erfahren.', pl: '…Nikt nie może się o tym dowiedzieć.', es: '…Nadie debe enterarse de esto.' } }
      ],
      render: scene((c, t, role) => {
        c.fillStyle = D.grad(c, 0, 420, ['#ff7a59', '#ffb36b', '#ffe0a3']); c.fillRect(0, 0, 1280, 420);
        c.fillStyle = '#fff3c4'; D.circle(c, 980, 330, 70); c.fill();
        // хмара-«острів»
        c.fillStyle = 'rgba(255,255,255,.85)'; [[220, 250, 60], [290, 230, 80], [370, 250, 60], [300, 270, 70]].forEach(([x, y, r]) => { D.circle(c, x + Math.sin(t * 0.3) * 20, y, r); c.fill(); });
        // море
        for (let i = 0; i < 6; i++) {
          c.fillStyle = ['#1f6f8b', '#1a5f7a', '#165269', '#124659', '#0e3a4a', '#0a2e3b'][i];
          c.beginPath(); c.moveTo(0, 720);
          for (let x = 0; x <= 1280; x += 40) c.lineTo(x, 400 + i * 22 + Math.sin(x * 0.012 + t * (1.2 + i * 0.2) + i) * 8);
          c.lineTo(1280, 720); c.fill();
        }
        // палуба
        const roll = Math.sin(t * 1.1) * 0.02;
        c.save(); c.translate(640, 600); c.rotate(roll); c.translate(-640, -600);
        c.fillStyle = '#6b3e1f'; c.fillRect(-20, 540, 1320, 200); c.fillStyle = '#82502a'; for (let x = 0; x < 1280; x += 90) c.fillRect(x, 540, 84, 180);
        c.fillStyle = '#4a2a14'; c.fillRect(-20, 520, 1320, 24);
        c.fillStyle = '#3b2210'; c.fillRect(1080, 0, 26, 540);
        c.fillStyle = '#f7ecd9'; c.beginPath(); c.moveTo(1106, 40); c.quadraticCurveTo(1250 + Math.sin(t) * 10, 180, 1106, 330); c.fill();
        D.char(c, 470, 410, 1.15, { body: '#7b1e1e', skin: '#e0ac7e', head: 'round', hat: 'pirate', eye: 'patch', phase: 0 }, role === 'c', t);
        D.char(c, 780, 300, 0.7, { body: '#2ecc71', skin: '#27ae60', belly: '#f1c40f', head: 'round', beak: true, eyeColor: '#111', phase: 2 }, role === 'p', t, { flip: true });
        c.fillStyle = '#4a2a14'; c.fillRect(700, 370, 160, 14);
        c.restore();
        // чайки
        c.strokeStyle = '#3a2a2a'; c.lineWidth = 3;
        for (let i = 0; i < 3; i++) { const x = (t * 60 + i * 300) % 1400 - 60, y = 120 + i * 40 + Math.sin(t * 2 + i) * 10, w = Math.sin(t * 8 + i) * 8; c.beginPath(); c.moveTo(x - 18, y - w); c.quadraticCurveTo(x - 8, y - 10, x, y); c.quadraticCurveTo(x + 8, y - 10, x + 18, y - w); c.stroke(); }
        D.vignette(c, 1280, 720, 0.35);
      }),
      audio(S) {
        S.ambient({ freq: 700, vol: 0.09, lfo: 0.18 });
        [2.2, 5.0, 9.8, 12.0].forEach(tt => { S.tone(tt, 1800, 0.15, { slide: 1200, vol: 0.04 }); S.tone(tt + 0.2, 1700, 0.15, { slide: 1100, vol: 0.035 }); });
        S.seq([N.D4, 0, N.D4, N.F4, N.A4, 0, N.A4, 0, N.G4, 0, N.E4, N.C4, N.D4, 0, 0, 0], 120, { type: 'sawtooth', vol: 0.025, start: 0.4 });
        S.seq([N.D3, 0, N.A2, 0, N.D3, 0, N.A2, 0, N.C3, 0, N.G2, 0, N.D3, 0, N.A2, 0], 120, { type: 'triangle', vol: 0.08, start: 0.4 });
        S.noise(15.2, 0.8, { freq: 900, vol: 0.2, sweep: 200 });
      }
    }
  ];

  // Клип під конкретну мову
  window.DubClips = {
    langName(code) { try { return new Intl.DisplayNames(['uk'], { type: 'language' }).of(code).replace(/^./, c => c.toUpperCase()); } catch { return code.toUpperCase(); } },
    builtin: CLIPS,
    resolve(def, lang) {
      if (def.type === 'video') {
        const langs = Object.keys(def.langs || {});
        const L = def.langs[lang] ? lang : (def.langs.en ? 'en' : langs[0]);
        const lines = (def.langs[L] || { lines: [] }).lines;
        return {
          id: def.id, type: 'video', src: def.src, poster: def.poster, genre: def.genre, duration: def.duration,
          title: (def.title && (def.title[L] || def.title.en)) || def.film, film: def.film, credit: def.credit, mt: !!(def.langs[L] || {}).mt, langs, lang: L,
          lines: lines.map((l, i) => ({ idx: i, roleKey: 's' + (l.speaker || 0), role: l.role || `${CHAR[L] || CHAR.en} ${(l.speaker || 0) + 1}`, start: l.start, end: l.end, text: l.text, words: l.words }))
        };
      }
      const L = def.title[lang] ? lang : 'en';
      return {
        id: def.id, type: 'canvas', genre: def.genre, duration: def.duration, render: def.render, audio: def.audio,
        title: def.title[L], langs: Object.keys(def.title),
        lines: def.lines.map((l, i) => ({ idx: i, roleKey: l.role, role: def.roles[l.role][L], start: l.start, end: l.end, text: l.text[L] }))
      };
    }
  };
})();
