"use strict";
// ============================================================
//  Áudio: música de fundo e efeitos sonoros sintetizados (WebAudio)
//  Nada de arquivos de som: tudo é gerado na hora.
// ============================================================
const Som = (() => {
  let ac = null, master, musicBus, sfxBus, noiseBuf;
  const pref = JSON.parse(localStorage.getItem("geoconda_som") || '{"musica":true,"efeitos":true}');
  const savePref = () => localStorage.setItem("geoconda_som", JSON.stringify(pref));

  // Celulares só liberam o som dentro de um toque. No iPhone, além disso, a chave de silencioso
  // corta o WebAudio: marcar a sessão como "playback" e tocar um <audio> mudo faz o som sair mesmo assim.
  let audioMudo = null;
  function destravar() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    if (ac && ac.state !== "running") ac.resume();
    if (ac) { // um "clique" vazio dentro do gesto destrava o iOS
      const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource();
      s.buffer = b; s.connect(ac.destination); s.start(0);
    }
    if (!audioMudo) {
      audioMudo = new Audio("data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==");
      audioMudo.loop = true; audioMudo.setAttribute("playsinline", "");
    }
    audioMudo.play().catch(() => {});
  }
  ["touchend", "click", "pointerup", "keydown"].forEach(ev => document.addEventListener(ev, () => { if (ac) destravar(); }, { passive: true }));

  function init() {
    if (ac) { destravar(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ac.createGain(); master.gain.value = 0.9;
    master.connect(comp).connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = pref.musica ? 0.32 : 0; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = pref.efeitos ? 0.75 : 0; sfxBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    step = 0; nextT = ac.currentTime + 0.15; // começa a música pedida antes do primeiro clique
    setInterval(scheduler, 25);
    destravar();
  }

  // ---------- blocos básicos ----------
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function env(g, t, vol, a, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  // tom com envelope; f2 = frequência final (glissando); lp = filtro passa-baixa
  function tone({ f, f2, dur = 0.15, type = "sine", vol = 0.2, a = 0.005, at = 0, lp, bus, detune = 0 }) {
    const t = ac.currentTime + at + 0.001;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    env(g, t, vol, a, dur);
    let node = o;
    if (lp) { const fl = ac.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; node.connect(fl); node = fl; }
    node.connect(g).connect(bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise({ dur = 0.2, vol = 0.2, f = 1500, f2, q = 1, type = "lowpass", a = 0.003, at = 0, bus }) {
    const t = ac.currentTime + at + 0.001;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ac.createGain(); env(g, t, vol, a, dur);
    s.connect(fl).connect(g).connect(bus || sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  // evita metralhadora de sons iguais no mesmo instante
  const lastPlay = {};
  function can(name, gap) {
    const now = performance.now();
    if (lastPlay[name] && now - lastPlay[name] < gap) return false;
    lastPlay[name] = now; return true;
  }

  // ---------- efeitos ----------
  const fx = {
    clique()    { tone({ f: 1200, f2: 900, dur: 0.05, type: "triangle", vol: 0.12 }); },
    escolher()  { tone({ f: 660, dur: 0.06, type: "triangle", vol: 0.15 }); tone({ f: 990, dur: 0.08, type: "triangle", vol: 0.12, at: 0.04 }); },
    erro()      { tone({ f: 180, dur: 0.18, type: "square", vol: 0.08, lp: 900 }); tone({ f: 140, dur: 0.2, type: "square", vol: 0.08, lp: 900, at: 0.09 }); },
    plantar()   { noise({ dur: 0.18, vol: 0.35, f: 500, f2: 150 }); tone({ f: 260, f2: 520, dur: 0.16, type: "triangle", vol: 0.18, at: 0.02 }); tone({ f: 780, dur: 0.12, type: "sine", vol: 0.1, at: 0.12 }); },
    pa()        { noise({ dur: 0.25, vol: 0.3, f: 2500, f2: 400, type: "bandpass", q: 2 }); tone({ f: 400, f2: 150, dur: 0.2, type: "triangle", vol: 0.12 }); },
    tiro()      { if (!can("tiro", 45)) return; tone({ f: 380, f2: 160, dur: 0.09, type: "square", vol: 0.06, lp: 1400 }); noise({ dur: 0.05, vol: 0.12, f: 900 }); },
    tiroGelo()  { if (!can("tiroGelo", 45)) return; tone({ f: 1300, f2: 2400, dur: 0.1, type: "sine", vol: 0.08 }); noise({ dur: 0.08, vol: 0.08, f: 5000, type: "highpass" }); },
    esporo()    { if (!can("esporo", 45)) return; noise({ dur: 0.12, vol: 0.14, f: 1800, f2: 600, type: "bandpass", q: 3 }); },
    arremesso() { noise({ dur: 0.25, vol: 0.15, f: 400, f2: 1600, type: "bandpass", q: 2 }); tone({ f: 200, f2: 420, dur: 0.22, type: "triangle", vol: 0.1 }); },
    splat()     { if (!can("splat", 35)) return; noise({ dur: 0.1, vol: 0.22, f: 1400, f2: 300, type: "bandpass", q: 1.5 }); tone({ f: 220 + Math.random() * 80, f2: 90, dur: 0.08, type: "sine", vol: 0.12 }); },
    splatGelo() { if (!can("splatGelo", 35)) return; noise({ dur: 0.12, vol: 0.18, f: 6000, type: "highpass" }); tone({ f: 2200, f2: 1500, dur: 0.1, type: "sine", vol: 0.06 }); },
    escudo()    { if (!can("escudo", 50)) return; tone({ f: 320, dur: 0.09, type: "square", vol: 0.06, lp: 1800 }); noise({ dur: 0.08, vol: 0.2, f: 2200, type: "bandpass", q: 6 }); },
    escudoQuebra() { noise({ dur: 0.4, vol: 0.4, f: 1800, f2: 300, type: "bandpass", q: 2 }); tone({ f: 200, f2: 70, dur: 0.3, type: "square", vol: 0.08, lp: 900 }); },
    abobora()   { noise({ dur: 0.25, vol: 0.35, f: 900, f2: 150 }); tone({ f: 160, f2: 60, dur: 0.2, type: "sine", vol: 0.25 }); },
    mordida()   { if (!can("mordida", 160)) return; noise({ dur: 0.07, vol: 0.18, f: 700, type: "bandpass", q: 2 }); tone({ f: 140 + Math.random() * 40, f2: 90, dur: 0.06, type: "square", vol: 0.05, lp: 600 }); },
    plantaMorre() { noise({ dur: 0.3, vol: 0.2, f: 1200, f2: 200 }); tone({ f: 500, f2: 120, dur: 0.35, type: "triangle", vol: 0.14 }); },
    lesmaMorre() { if (!can("lesmaMorre", 60)) return; tone({ f: 520 + Math.random() * 120, f2: 140, dur: 0.22, type: "sine", vol: 0.16 }); noise({ dur: 0.18, vol: 0.2, f: 800, f2: 200, type: "bandpass", q: 1 }); },
    gema()      { [0, 0.05, 0.1].forEach((at, i) => tone({ f: [1318, 1760, 2637][i], dur: 0.18, type: "sine", vol: 0.09, at })); },
    gemaPega()  { tone({ f: 988, f2: 1976, dur: 0.12, type: "triangle", vol: 0.14 }); tone({ f: 2637, dur: 0.2, type: "sine", vol: 0.08, at: 0.06 }); },
    explosao()  { noise({ dur: 1.1, vol: 0.8, f: 2500, f2: 60, a: 0.004 }); tone({ f: 110, f2: 28, dur: 0.9, type: "sine", vol: 0.6 }); tone({ f: 70, f2: 30, dur: 0.6, type: "square", vol: 0.12, lp: 300 }); },
    pavio()     { noise({ dur: 0.5, vol: 0.12, f: 5000, type: "highpass" }); },
    armado()    { tone({ f: 880, dur: 0.07, type: "square", vol: 0.05, lp: 2000 }); tone({ f: 1320, dur: 0.1, type: "square", vol: 0.05, lp: 2000, at: 0.09 }); },
    engolir()   { noise({ dur: 0.35, vol: 0.3, f: 600, f2: 120 }); tone({ f: 300, f2: 70, dur: 0.4, type: "triangle", vol: 0.22 }); tone({ f: 90, dur: 0.15, type: "sine", vol: 0.2, at: 0.3 }); },
    pulo()      { tone({ f: 240, f2: 760, dur: 0.25, type: "triangle", vol: 0.14 }); noise({ dur: 0.2, vol: 0.08, f: 3000, type: "highpass" }); },
    filhotes()  { [0, 0.07, 0.14].forEach(at => tone({ f: 900 + Math.random() * 300, f2: 500, dur: 0.1, type: "sine", vol: 0.1, at })); },
    rolo()      { tone({ f: 55, dur: 1.3, type: "sawtooth", vol: 0.18, lp: 260, a: 0.05 }); noise({ dur: 1.3, vol: 0.25, f: 300, a: 0.05 }); tone({ f: 82, f2: 110, dur: 1.2, type: "square", vol: 0.05, lp: 300 }); },
    corneta(grande) {
      const d = grande ? 1.4 : 0.8;
      [[220, 0], [277, 0], [330, 0.02]].forEach(([f, at]) => tone({ f, dur: d, type: "sawtooth", vol: grande ? 0.09 : 0.06, lp: 1100, a: 0.06, at }));
      if (grande) { [0, 0.25, 0.5, 0.62].forEach(at => { tone({ f: 120, f2: 45, dur: 0.25, type: "sine", vol: 0.5, at }); noise({ dur: 0.15, vol: 0.2, f: 2000, at }); }); }
    },
    vitoria() {
      [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [988, 0.6], [1047, 0.72]].forEach(([f, at]) => { tone({ f, dur: 0.3, type: "triangle", vol: 0.16, at }); tone({ f: f / 2, dur: 0.3, type: "square", vol: 0.04, lp: 1200, at }); });
      tone({ f: 1568, dur: 0.9, type: "sine", vol: 0.08, at: 0.84 });
    },
    derrota() {
      [[392, 0], [370, 0.3], [349, 0.6], [330, 0.9]].forEach(([f, at]) => tone({ f, dur: 0.4, type: "triangle", vol: 0.15, at, detune: -8 }));
      tone({ f: 98, f2: 60, dur: 1.4, type: "sawtooth", vol: 0.1, lp: 400, at: 1.1 });
    },
    desbloqueio() { [784, 988, 1175, 1568].forEach((f, i) => tone({ f, dur: 0.4, type: "triangle", vol: 0.13, at: i * 0.09 })); noise({ dur: 0.8, vol: 0.06, f: 7000, type: "highpass", at: 0.3 }); },
  };

  // ---------- música (sequenciador com antecipação) ----------
  // Lá menor, clima de aventura no brejo. 8 compassos de 16 passos.
  const CHORDS = [ // [baixo, notas do acorde]
    [45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]],
    [45, [57, 60, 64]], [41, [57, 60, 65]], [43, [55, 59, 62]], [40, [56, 59, 64]],
  ];
  const MELODY = [ // [passo, nota midi, duração em passos], um array por compasso
    [[0, 69, 2], [2, 72, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
    [[0, 72, 2], [2, 69, 2], [4, 65, 4], [8, 69, 2], [10, 72, 2], [12, 74, 4]],
    [[0, 76, 3], [3, 79, 1], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 76, 4]],
    [[0, 74, 2], [2, 71, 2], [4, 67, 4], [8, 71, 2], [10, 74, 2], [12, 74, 4]],
    [[0, 81, 4], [4, 79, 2], [6, 76, 2], [8, 72, 4], [12, 76, 2], [14, 79, 2]],
    [[0, 77, 4], [4, 76, 2], [6, 72, 2], [8, 69, 4], [12, 72, 4]],
    [[0, 71, 2], [2, 74, 2], [4, 79, 4], [8, 77, 2], [10, 74, 2], [12, 71, 4]],
    [[0, 68, 2], [2, 71, 2], [4, 76, 4], [8, 74, 2], [10, 71, 2], [12, 68, 4]],
  ];
  const ARP = [0, 1, 2, 1, 0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1];
  let modo = "parado"; // parado | menu | calmo | batalha | horda
  let step = 0, nextT = 0, bpm = 100;

  function scheduler() {
    if (!ac || modo === "parado") return;
    const sp = 60 / bpm / 4;
    while (nextT < ac.currentTime + 0.12) { playStep(step, nextT, sp); nextT += sp; step = (step + 1) % 128; }
  }
  function at(t) { return t - ac.currentTime; }
  function playStep(s, t, sp) {
    const bar = Math.floor(s / 16), st = s % 16, [bass, ch] = CHORDS[bar];
    const B = musicBus, menu = modo === "menu", hord = modo === "horda", calmo = modo === "calmo";
    // baixo: pulsando nas colcheias, oitava no contratempo
    if (st % 4 === 0 || (!menu && st % 4 === 2 && st !== 2))
      tone({ f: mtof(bass + (st % 8 === 4 ? 12 : 0)), dur: sp * 1.6, type: "triangle", vol: menu ? 0.28 : 0.36, at: at(t), bus: B });
    // arpejo dedilhado
    if (!menu || st % 2 === 0)
      tone({ f: mtof(ch[ARP[st]] + 12), dur: sp * 1.3, type: "sine", vol: menu ? 0.07 : 0.06, at: at(t), bus: B });
    // pad suave no início do compasso
    if (st === 0) ch.forEach(n => tone({ f: mtof(n), dur: sp * 15, type: "triangle", vol: 0.035, a: 0.3, at: at(t), lp: 900, bus: B }));
    // melodia
    if (!calmo) for (const [p, n, len] of MELODY[bar]) if (p === st) {
      const v = menu ? 0.07 : hord ? 0.11 : 0.09;
      tone({ f: mtof(n), dur: sp * len * 0.95, type: "square", vol: v, a: 0.01, lp: menu ? 1400 : 2200, at: at(t), bus: B });
      tone({ f: mtof(n), dur: sp * len * 0.95, type: "triangle", vol: v * 0.8, detune: 7, at: at(t), bus: B });
    }
    // bateria
    if (!menu) {
      if (st % 8 === 0 || (hord && st % 4 === 0)) { tone({ f: 130, f2: 40, dur: 0.18, type: "sine", vol: 0.5, at: at(t), bus: B }); }
      if (st % 8 === 4) noise({ dur: 0.12, vol: calmo ? 0.08 : 0.14, f: 1800, type: "bandpass", q: 0.8, at: at(t), bus: B });
      if (!calmo && (st % 2 === 0 || hord)) noise({ dur: 0.03, vol: st % 4 === 2 ? 0.06 : 0.035, f: 8000, type: "highpass", at: at(t), bus: B });
    }
  }

  function musica(novoModo) {
    if (novoModo === modo) return;
    if (!ac) { modo = novoModo; bpm = novoModo === "menu" ? 88 : 100; return; }
    const antes = modo;
    modo = novoModo;
    bpm = novoModo === "menu" ? 88 : novoModo === "horda" ? 112 : 100;
    if (antes === "parado" && novoModo !== "parado") { step = 0; nextT = ac.currentTime + 0.1; }
  }

  return {
    init,
    play(nome, ...a) { if (ac && pref.efeitos && fx[nome]) fx[nome](...a); },
    musica,
    get modo() { return modo; },
    get musicaOn() { return pref.musica; },
    get efeitosOn() { return pref.efeitos; },
    alternarMusica() { pref.musica = !pref.musica; savePref(); if (musicBus) musicBus.gain.setTargetAtTime(pref.musica ? 0.32 : 0, ac.currentTime, 0.1); },
    alternarEfeitos() { pref.efeitos = !pref.efeitos; savePref(); if (sfxBus) sfxBus.gain.setTargetAtTime(pref.efeitos ? 0.75 : 0, ac.currentTime, 0.05); },
    suspender() { if (ac && ac.state === "running") ac.suspend(); if (audioMudo) audioMudo.pause(); },
    retomar() { if (ac && ac.state !== "running") { ac.resume(); nextT = Math.max(nextT, ac.currentTime + 0.1); } },
    abafar(sim) { if (musicBus && pref.musica) musicBus.gain.setTargetAtTime(sim ? 0.1 : 0.32, ac.currentTime, 0.2); },
  };
})();
