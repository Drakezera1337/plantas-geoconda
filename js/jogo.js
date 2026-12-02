"use strict";
// ============================================================
//  Plantas Geoconda — lógica, desenho e telas
//  Depende de: dados.js (PLANTS, ENEMIES, LEVELS) e audio.js (Som)
// ============================================================
const cv = document.getElementById("c"), ctx = cv.getContext("2d");
const W = 1000, H = 600;
const ROWS = 5, COLS = 9, GX = 143, GY = 122, CW = 84, CH = 96; // alinhado com as faixas do assets/fundo.jpg
const overlay = document.getElementById("overlay");
const PLANT_ORDER = Object.keys(PLANTS);

// ---------- Progresso salvo ----------
const prog = JSON.parse(localStorage.getItem("geoconda_prog") || '{"feitos":0}');
const saveProg = () => localStorage.setItem("geoconda_prog", JSON.stringify(prog));
function plantasLiberadas() {
  const s = new Set(START_PLANTS);
  for (let i = 0; i < prog.feitos && i < LEVELS.length; i++) if (LEVELS[i].premio) s.add(LEVELS[i].premio);
  return PLANT_ORDER.filter(id => s.has(id));
}

// ---------- Tamanho / tela cheia ----------
let scale = 1, pseudoFs = false; // pseudoFs: "tela cheia" só na janela, se o navegador recusar a real
// celular/tela baixa: usa o layout de tela cheia (sem título), para o jogo ocupar o máximo possível
const ehToque = matchMedia("(pointer: coarse)").matches;
let ultimoTam = "";
function fit() {
  ultimoTam = innerWidth + "x" + innerHeight;
  const compacto = ehToque || innerHeight < 560;
  const fs = !!document.fullscreenElement || pseudoFs || compacto;

  document.body.classList.toggle("fs", fs);
  const fsReal = !!document.fullscreenElement || pseudoFs;
  document.getElementById("fsBtn").textContent = fsReal ? "✕ Sair da tela cheia" : "⛶ Tela cheia";
  const availW = fs ? innerWidth : innerWidth * 0.98;
  const availH = fs ? innerHeight : innerHeight - 90;
  const cssW = Math.max(320, Math.min(availW, availH * W / H));
  const cssH = cssW * H / W;
  cv.style.width = cssW + "px"; cv.style.height = cssH + "px";
  document.getElementById("wrap").style.width = cssW + "px";
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
  scale = cv.width / W;
  document.documentElement.style.setProperty("--ui", Math.max(0.6, Math.min(1.4, cssW / 1000)));
}
function toggleFullscreen() {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  if (pseudoFs) { pseudoFs = false; fit(); return; }
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  const fallback = () => { pseudoFs = true; fit(); };
  const travarDeitado = () => { try { screen.orientation.lock("landscape").catch(() => {}); } catch {} };
  try { const p = req ? req.call(el) : null; if (p && p.then) p.then(travarDeitado, fallback); else if (!req) fallback(); }
  catch { fallback(); }
  // alguns navegadores embutidos aceitam o pedido mas não entram em tela cheia
  setTimeout(() => { if (!document.fullscreenElement && !pseudoFs) fallback(); }, 600);
}
addEventListener("resize", fit);
// ao girar, alguns celulares só atualizam o tamanho depois do aviso: confere de novo em seguida
addEventListener("orientationchange", () => [100, 300, 700].forEach(t => setTimeout(fit, t)));
if (window.visualViewport) visualViewport.addEventListener("resize", fit);
setInterval(() => { if (innerWidth + "x" + innerHeight !== ultimoTam) fit(); }, 400);
document.addEventListener("fullscreenchange", fit);
document.getElementById("fsBtn").addEventListener("click", e => { e.currentTarget.blur(); toggleFullscreen(); });
fit();

// ---------- Imagens (geradas no ChatGPT, em assets/) ----------
const IMG = {};
[...PLANT_ORDER, ...Object.keys(ENEMIES), "gema", "rolo", "tiro", "tiro_gelo", "esporo", "abobora", "explosao", "pa"].forEach(n => {
  const i = new Image(); i.onload = () => IMG[n] = i; i.src = "assets/" + n + ".png";
});
{ const i = new Image(); i.onload = () => IMG.fundo = i; i.src = "assets/fundo.jpg"; }

// desenha a imagem com a base (pés) em (x, y), altura h; sx/sy esticam para animar
function sprite(img, x, y, h, sx = 1, sy = 1, rot = 0) {
  const w = h * img.width / img.height;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sx, sy);
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
}
// se a imagem ainda não existir, desenha uma bolinha com a inicial
function spriteOu(nome, x, y, h, sx, sy, rot, cor = "#7a6") {
  if (IMG[nome]) return sprite(IMG[nome], x, y, h, sx, sy, rot);
  circle(x, y - h * 0.45, h * 0.4, cor);
  ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.round(h * 0.35)}px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif`; ctx.textAlign = "center";
  ctx.fillText(nome[0].toUpperCase(), x, y - h * 0.32);
}

// ============================================================
//  Estado da partida
// ============================================================
let S = null;

function iniciarNivel(lvl, deck) {
  const L = LEVELS[lvl];
  S = {
    lvl, L, deck, gems: 150, t: 0,
    grid: Array.from({ length: ROWS }, () => Array(COLS).fill(null)),
    enemies: [], shots: [], lobs: [], drops: [], fx: [], acidos: [],
    mowers: Array.from({ length: ROWS }, (_, r) => ({ r, x: GX - 60, active: false, used: false })),
    cds: deck.map(id => PLANTS[id].startCd || 0), sel: -1, shovel: false, paused: false, over: false,
    wave: 0, totalWaves: L.waves, queue: [], nextWaveT: lvl === 0 ? 25 : 20, skyT: 4, hordaAtiva: false,
    msg: "", msgT: 0, killed: 0, hover: null,
  };
  esconderTela();
  Som.musica("calmo");
  toast(L.dica || `Nível ${lvl + 1}: ${L.name}`, 4);
}

function ehHorda(n) {
  const T = S.totalWaves;
  if (n === T) return true;
  if (T >= 12) return n === Math.round(T / 2) || n === Math.round(T * 0.75); // fases longas: 3 hordas
  return T >= 6 && n === Math.ceil(T / 2);
}

function montarOnda(n) {
  const L = S.L, big = ehHorda(n);
  // "orçamento" de inimigos da onda: cresce com a onda e com o nível; hordas valem quase o dobro
  // fases longas espalham o mesmo crescimento por mais ondas (duram mais sem ficar impossíveis)
  const ne = n * 10 / Math.max(10, S.totalWaves);
  const nivel = S.lvl < 12 ? 1 + S.lvl * BAL.porNivel : BAL.base2 + (S.lvl - 12) * BAL.porNivel2;
  let budget = (1 + ne * BAL.porOnda) * nivel * (big ? BAL.horda : 1) * (S.lvl === 0 ? BAL.nivel1 : 1);
  const list = [];
  if (L.novo && n === Math.min(2, S.totalWaves) && L.novo !== "lesma") { list.push(L.novo); budget -= ENEMIES[L.novo].cost; }
  const pool = Object.entries(L.pool);
  while (budget >= 1 && list.length < 45) {
    const ok = pool.filter(([t]) => ENEMIES[t].cost <= budget + 0.5 && (ENEMIES[t].cost < 10 || n >= 3) && !(t === "rei" && (list.includes("rei") || n < 5)));
    if (!ok.length) break;
    let roll = Math.random() * ok.reduce((s, [, w]) => s + w, 0), type = ok[0][0];
    for (const [t, w] of ok) { roll -= w; if (roll <= 0) { type = t; break; } }
    list.push(type); budget -= ENEMIES[type].cost;
  }
  if (L.chefes && n === S.totalWaves) list.push(...L.chefes);
  return list.map((type, i) => ({ type, delay: (big ? BAL.espacoHorda : BAL.espaco) * i + Math.random() * 1.2 }));
}

function criarInimigo(type, r = Math.floor(Math.random() * ROWS), x = W + 20 + Math.random() * 30) {
  const d = ENEMIES[type];
  const z = { type, r, x, jy: 0, hp: d.hp, max: d.hp, shield: d.shield || 0, shieldMax: d.shield || 0,
    speed: d.speed, dmg: d.dmg, slow: 0, eating: false, wob: Math.random() * 6, hit: 0, jumped: false, jump: null,
    cav: type === "escavadora", preso: 0, timer: 2 + Math.random() * 2, invis: 0, enjoo: 0 };
  S.enemies.push(z); return z;
}

function toast(m, t = 3) { S.msg = m; S.msgT = t; }

// ============================================================
//  Entrada
// ============================================================
const CARD = { x: 108, y: 8, w: 72, h: 84, gap: 5 };
const shovelX = () => CARD.x + S.deck.length * (CARD.w + CARD.gap) + 6;
function cell(mx, my) {
  const c = Math.floor((mx - GX) / CW), r = Math.floor((my - GY) / CH);
  return (c >= 0 && c < COLS && r >= 0 && r < ROWS) ? { r, c } : null;
}
function mousePos(e) {
  const b = cv.getBoundingClientRect();
  return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height };
}
const emJogo = () => S && !S.over && overlay.classList.contains("hide");

cv.addEventListener("pointermove", e => { if (S) S.hover = mousePos(e); });
cv.addEventListener("contextmenu", e => { e.preventDefault(); if (S) { S.sel = -1; S.shovel = false; } });
cv.addEventListener("pointerdown", e => {
  Som.init();
  if (!emJogo() || e.button === 2) return;
  const { x, y } = mousePos(e); S.hover = { x, y };
  S.toque = ehToque || e.pointerType !== "mouse";
  // botões do canto: pausa e som
  if (x > W - 60 && y > 12 && y < 50) { pausar(!S.paused); return; }
  if (x > W - 60 && y > 54 && y < 86) { Som.alternarMusica(); return; }
  if (x > W - 60 && y > 89 && y < 119) { trocarVel(); return; }
  // sóis
  for (let i = S.drops.length - 1; i >= 0; i--) {
    const d = S.drops[i];
    if (!d.collect && Math.hypot(d.x - x, d.y - y) < (S.toque ? 46 : 32)) { d.collect = true; Som.play("gemaPega"); return; }
  }
  if (S.paused) { if (S.toque) pausar(false); return; } // no celular, tocar na tela continua
  // cartas
  for (let i = 0; i < S.deck.length; i++) {
    const cx = CARD.x + i * (CARD.w + CARD.gap);
    if (x > cx && x < cx + CARD.w && y > CARD.y && y < CARD.y + CARD.h) { escolher(i); return; }
  }
  const sx = shovelX();
  if (x > sx && x < sx + 64 && y > CARD.y && y < CARD.y + CARD.h) { S.shovel = !S.shovel; S.sel = -1; Som.play("clique"); return; }
  const c = cell(x, y);
  if (!c) return;
  if (S.shovel) {
    const p = S.grid[c.r][c.c];
    if (p) { S.gems += Math.floor(PLANTS[p.id].cost / 2); S.grid[c.r][c.c] = null; Som.play("pa"); }
    S.shovel = false; return;
  }
  if (S.sel >= 0) {
    if (!S.grid[c.r][c.c]) plantar(S.sel, c.r, c.c);
    else Som.play("erro");
  }
});
function escolher(i) {
  const P = PLANTS[S.deck[i]];
  if (S.cds[i] > 0) { toast("Recarregando...", 1.2); Som.play("erro"); return; }
  if (S.gems < P.cost) { toast("Sóis insuficientes!", 1.2); Som.play("erro"); return; }
  S.sel = S.sel === i ? -1 : i; S.shovel = false; Som.play("escolher");
}
function plantar(i, r, c) {
  const id = S.deck[i], P = PLANTS[id];
  if (S.gems < P.cost || S.cds[i] > 0) return;
  S.gems -= P.cost; S.cds[i] = P.cd; S.sel = -1;
  S.grid[r][c] = { id, hp: P.hp, max: P.hp, t: id === "cristal" ? 5 + Math.random() * 2 : Math.random() * 1.2, r, c, fuse: 1.0, chew: 0, armed: false, anim: 0 };
  Som.play("plantar");
  if (id === "pimenta") Som.play("pavio");
}
// velocidade do jogo (fica salva no aparelho)
const VELS = [1, 1.5, 2];
let velIdx = Math.max(0, VELS.indexOf(+localStorage.getItem("geoconda_vel")));
function trocarVel() { velIdx = (velIdx + 1) % VELS.length; localStorage.setItem("geoconda_vel", VELS[velIdx]); Som.play("clique"); if (S) toast("Velocidade " + textoVel(), 1); }
const textoVel = () => String(VELS[velIdx]).replace(".", ",") + "x";
function pausar(v) {
  if (!S || S.over) return;
  S.paused = v; Som.abafar(v);
  if (v) telaPausa(); else esconderTela();
}
// coleta automática de sóis (pode ser desligada na pausa)
let coletaAuto = localStorage.getItem("geoconda_coleta") !== "0";
function telaPausa() {
  mostrarTela(`
    <h2>⏸ Pausado</h2>
    <p>Nível ${S.lvl + 1}: ${S.L.name} · onda ${S.wave}/${S.totalWaves}</p>
    <div><button id="bCont" class="big">▶ Continuar</button></div>
    <div class="row">
      <button id="bColeta" class="small ${coletaAuto ? "" : "dim"}">☀ Coleta automática: ${coletaAuto ? "ligada" : "desligada"}</button>
      <button id="bReini" class="small">↻ Reiniciar nível</button>
    </div>
    <div class="row">
      <button id="bMus" class="small"></button><button id="bSfx" class="small"></button>
      <button id="bSair" class="small dim">⌂ Sair para o mapa</button>
    </div>
    <p class="hint">${ehToque ? "" : "P ou Espaço também continuam"}</p>`);
  atualizarBotoesSom();
  on("bCont", () => pausar(false));
  on("bColeta", () => { coletaAuto = !coletaAuto; localStorage.setItem("geoconda_coleta", coletaAuto ? "1" : "0"); telaPausa(); });
  on("bReini", () => { if (confirm("Reiniciar o nível do começo?")) iniciarNivel(S.lvl, S.deck); });
  on("bMus", () => { Som.alternarMusica(); atualizarBotoesSom(); });
  on("bSfx", () => { Som.alternarEfeitos(); atualizarBotoesSom(); });
  on("bSair", () => { if (confirm("Sair do nível? O progresso desta partida será perdido.")) telaMapa(); });
}
// celular em pé ou app minimizado: pausa o jogo (e o som, quando sai do app)
addEventListener("resize", () => { if (ehToque && innerHeight > innerWidth && emJogo() && !S.paused) pausar(true); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (emJogo() && !S.paused) pausar(true); Som.suspender(); }
  else Som.retomar();
});
document.addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (k === "f") { toggleFullscreen(); return; }
  if (k === "m") { Som.init(); Som.alternarMusica(); atualizarBotoesSom(); return; }
  if (e.key === "Escape" && pseudoFs) { pseudoFs = false; fit(); }
  if (S && S.paused && !S.over && (k === "p" || k === " ")) { e.preventDefault(); pausar(false); return; }
  if (!emJogo()) return;
  if (e.key >= "1" && e.key <= "9" && +e.key <= S.deck.length) escolher(+e.key - 1);
  if (e.key === "Escape") { S.sel = -1; S.shovel = false; }
  if (k === "p" || k === " ") { e.preventDefault(); pausar(!S.paused); }
  if (k === "s") { S.shovel = !S.shovel; S.sel = -1; }
  if (k === "v") trocarVel();
});

// ============================================================
//  Lógica
// ============================================================
const rowY = r => GY + r * CH + CH / 2;
const vivo = z => z.hp > 0;
// dá para mirar? (escavadora debaixo da terra e fantasma invisível não podem ser atingidos por tiros)
const alvo_ = z => z.hp > 0 && !z.cav && !(z.invis > 0);
function inimigoNaFrente(r, x, alcance = W) {
  return S.enemies.some(z => z.r === r && alvo_(z) && z.x > x - 10 && z.x < Math.min(W + 10, x + alcance));
}
// dano: escudo absorve tiros retos; "fura" ignora o escudo (abóbora, explosão, espinho)
function ferir(z, dmg, fura = false, semFlash = false) {
  if (!vivo(z)) return;
  if (z.shield > 0 && !fura) {
    z.shield -= dmg; z.hit = 0.08;
    if (z.shield <= 0) { z.shield = 0; Som.play("escudoQuebra"); S.fx.push({ type: "lascas", x: z.x - 20, y: rowY(z.r), t: 0, life: 0.7 }); }
    else Som.play("escudo");
    return;
  }
  z.hp -= dmg; if (!semFlash) z.hit = 0.1;
}
function explodir(x, y, r, raio, colunas, dmg) {
  for (const z of S.enemies) if (vivo(z) && !z.cav && Math.abs(z.r - r) <= raio && Math.abs(z.x - x) < colunas * CW) { z.shield = 0; ferir(z, dmg, true); }
  S.fx.push({ type: "boom", x, y, t: 0, life: 0.7, s: raio ? 1 : 0.6 });
  Som.play("explosao");
}

function update(dt) {
  if (S.over || S.paused) return;
  S.t += dt; S.msgT -= dt;
  S.cds = S.cds.map(v => Math.max(0, v - dt));

  // sóis do céu
  S.skyT -= dt;
  if (S.skyT <= 0) {
    S.skyT = 10 + Math.random() * 3;
    S.drops.push({ x: GX + 40 + Math.random() * (COLS * CW - 80), y: 70, ty: GY + 40 + Math.random() * (ROWS * CH - 80), v: 25, life: 10, val: 25 });
  }

  // ondas: a próxima chega no tempo ou mais cedo se o jardim ficar limpo
  if (S.wave < S.totalWaves) {
    S.nextWaveT -= dt;
    if (S.wave > 0 && !S.queue.length && !S.enemies.length) S.nextWaveT = Math.min(S.nextWaveT, 4);
    if (S.nextWaveT <= 0) {
      S.wave++;
      S.queue.push(...montarOnda(S.wave));
      S.nextWaveT = ehHorda(S.wave + 1) ? 30 : 24;
      if (ehHorda(S.wave)) { toast(S.wave === S.totalWaves ? "⚠ Última horda!" : "⚠ Uma grande horda se aproxima!"); Som.play("corneta", true); Som.musica("horda"); S.hordaAtiva = true; }
      else { toast("Onda " + S.wave, 2); Som.play("corneta", false); if (Som.modo !== "horda") Som.musica("batalha"); }
    }
  }
  if (S.hordaAtiva && !S.queue.length && S.enemies.length <= 2) { S.hordaAtiva = false; Som.musica("batalha"); }
  for (let i = S.queue.length - 1; i >= 0; i--) {
    S.queue[i].delay -= dt;
    if (S.queue[i].delay <= 0) { criarInimigo(S.queue[i].type); S.queue.splice(i, 1); }
  }

  atualizarPlantas(dt);
  atualizarTiros(dt);
  atualizarInimigos(dt);
  if (S.over) return;

  // rolos de pedra
  for (const m of S.mowers) if (m.active) {
    m.x += 500 * dt;
    for (const z of S.enemies) if (z.r === m.r && vivo(z) && Math.abs(z.x - m.x) < 40) { z.hp = 0; z.esmagado = true; }
    if (m.x > W + 60) m.active = false;
  }
  // mortes
  for (let i = S.enemies.length - 1; i >= 0; i--) {
    const z = S.enemies[i];
    if (vivo(z)) continue;
    S.enemies.splice(i, 1); S.killed++;
    if (!z.engolido) { S.fx.push({ type: "poof", x: z.x, y: rowY(z.r), t: 0, life: 0.6, s: ENEMIES[z.type].size }); Som.play("lesmaMorre"); }
    if (z.type === "gigante" || z.type === "rei") S.drops.push({ x: z.x, y: rowY(z.r) - 20, ty: rowY(z.r) + 10, v: 30, life: 10, val: 50 });
    if (z.type === "mae" && !z.engolido) {
      Som.play("filhotes");
      for (let k = 0; k < 3; k++) {
        const r = Math.max(0, Math.min(ROWS - 1, z.r + (k - 1)));
        const f = criarInimigo("filhote", r, Math.max(GX, z.x + (k - 1) * 18));
        f.jy = 30; f.jump = { t: 0, x0: f.x, x1: f.x - 20, pouso: true };
      }
    }
  }
  // sóis
  for (let i = S.drops.length - 1; i >= 0; i--) {
    const d = S.drops[i];
    if (d.collect) {
      d.x += (56 - d.x) * dt * 7; d.y += (40 - d.y) * dt * 7;
      if (Math.hypot(d.x - 56, d.y - 40) < 14) { S.gems += d.val; S.drops.splice(i, 1); }
      continue;
    }
    if (d.y < d.ty) d.y += d.v * dt * 3;
    else {
      // coleta automática: o sol pousa, brilha um instante e voa sozinho para o contador
      d.pousado = (d.pousado || 0) + dt;
      if (coletaAuto && d.pousado > 0.6) { d.collect = true; Som.play("gemaPega"); }
      else if (!coletaAuto) { d.life -= dt; if (d.life <= 0) S.drops.splice(i, 1); }
    }
  }
  for (let i = S.fx.length - 1; i >= 0; i--) { S.fx[i].t += dt; if (S.fx[i].t > S.fx[i].life) S.fx.splice(i, 1); }
  // ácido das cuspideiras voando até a planta
  for (let i = S.acidos.length - 1; i >= 0; i--) {
    const a = S.acidos[i]; a.x -= 320 * dt;
    if (a.x <= a.tx) {
      const p = S.grid[a.r][a.c];
      if (p && p.id !== "espinho") { p.hp -= a.dmg; if (p.hp <= 0) { S.grid[a.r][a.c] = null; Som.play("plantaMorre"); } }
      S.fx.push({ type: "spark", x: a.x, y: a.y, t: 0, life: 0.35, kind: "acido" }); Som.play("splat");
      S.acidos.splice(i, 1);
    }
  }

  if (S.wave >= S.totalWaves && !S.queue.length && !S.enemies.length) fimDeNivel(true);
}

function atualizarPlantas(dt) {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const p = S.grid[r][c]; if (!p) continue;
    const id = p.id, px = GX + c * CW + CW / 2, py = rowY(r);
    p.t += dt; p.anim = Math.max(0, p.anim - dt);
    switch (id) {
      case "cristal":
        if (p.t > 12) { p.t = 0; p.anim = 0.3; S.drops.push({ x: px + 15, y: py - 10, ty: py + 15, v: 30, life: 10, val: 25 }); Som.play("gema"); }
        break;
      case "solar":
        if (p.t > 12) {
          p.t = 0; p.anim = 0.3; Som.play("gema");
          S.drops.push({ x: px - 12, y: py - 14, ty: py + 12, v: 30, life: 10, val: 25 }, { x: px + 20, y: py - 8, ty: py + 18, v: 30, life: 10, val: 25 });
        }
        break;
      case "fumaca":
        if (p.t > 2 && inimigoNaFrente(r, px, 4 * CW + 20)) {
          p.t = 0; p.anim = 0.25;
          for (const z of S.enemies) if (z.r === r && alvo_(z) && z.x > px - 10 && z.x < px + 4 * CW + 20) ferir(z, 25, true);
          S.fx.push({ type: "fumaca", x: px + 20, y: py - 6, t: 0, life: 0.6, len: 4 * CW });
          Som.play("esporo");
        }
        break;
      case "fogo":
        if (p.t > 2 && inimigoNaFrente(r, px)) {
          p.t = 0; p.anim = 0.2;
          S.shots.push({ r, x: px + 28, y: py - 20, ty: py - 16, dmg: 45, kind: "fogo" });
          Som.play("pavio");
        }
        break;
      case "cipo":
        if (p.t > 7) {
          let z = null;
          for (const e of S.enemies) if (e.r === r && alvo_(e) && !e.jump && e.preso <= 0 && e.x > px - 10 && e.x < px + 3 * CW + 20 && (!z || e.x < z.x)) z = e;
          if (z) {
            p.t = 0; p.anim = 0.4;
            z.preso = (z.type === "gigante" || z.type === "rei") ? 1.5 : 4; z.eating = false;
            ferir(z, 50, true);
            S.fx.push({ type: "laco", x: px + 18, y: py - 30, x2: z.x, y2: rowY(r) - 10, t: 0, life: 0.45 });
            Som.play("mordida");
          }
        }
        break;
      case "melancia": {
        if (p.t > 3.5) {
          let z = null;
          for (const e of S.enemies) if (e.r === r && alvo_(e) && e.x > px && e.x < W && (!z || e.x < z.x)) z = e;
          if (z) {
            p.t = 0; p.anim = 0.35;
            const prev = z.speed * (CW / 40) * (z.slow > 0 ? 0.5 : 1) * (z.eating || z.preso > 0 ? 0 : 0.9);
            S.lobs.push({ r, x0: px, y0: py - 40, tx: Math.max(px + 30, z.x - prev), ty: py - 10, t: 0, dur: 0.9, dmg: 100, kind: "melancia" });
            Som.play("arremesso");
          }
        }
        break;
      }
      case "semente": case "gelo": case "dupla":
        if (p.t > 1.5 && inimigoNaFrente(r, px)) {
          p.t = 0; p.anim = 0.15;
          const kind = id === "gelo" ? "gelo" : "semente";
          S.shots.push({ r, x: px + 25, y: py - 14, ty: py - 14, dmg: 20, kind });
          if (id === "dupla") S.shots.push({ r, x: px - 8, y: py - 14, ty: py - 14, dmg: 20, kind });
          Som.play(kind === "gelo" ? "tiroGelo" : "tiro");
        }
        break;
      case "cogumelo":
        if (p.t > 1.5 && inimigoNaFrente(r, px, 3 * CW + 20)) {
          p.t = 0; p.anim = 0.15;
          S.shots.push({ r, x: px + 18, y: py - 4, ty: py - 4, dmg: 20, kind: "esporo", maxX: px + 3 * CW + 20 });
          Som.play("esporo");
        }
        break;
      case "tripla":
        if (p.t > 1.5 && [r - 1, r, r + 1].some(rr => rr >= 0 && rr < ROWS && inimigoNaFrente(rr, px))) {
          p.t = 0; p.anim = 0.15;
          for (const rr of [r - 1, r, r + 1]) if (rr >= 0 && rr < ROWS) S.shots.push({ r: rr, x: px + 25, y: py - 14, ty: rowY(rr) - 14, dmg: 20, kind: "semente" });
          Som.play("tiro");
        }
        break;
      case "catapulta": {
        if (p.t > 3) {
          let alvo = null;
          for (const z of S.enemies) if (z.r === r && alvo_(z) && z.x > px && z.x < W && (!alvo || z.x < alvo.x)) alvo = z;
          if (alvo) {
            p.t = 0; p.anim = 0.35;
            const prev = alvo.speed * (CW / 40) * (alvo.slow > 0 ? 0.5 : 1) * (alvo.eating ? 0 : 0.9);
            S.lobs.push({ r, x0: px, y0: py - 40, tx: Math.max(px + 30, alvo.x - prev), ty: py - 10, t: 0, dur: 0.9, dmg: 80 });
            Som.play("arremesso");
          }
        }
        break;
      }
      case "bulbo":
        if (!p.armed && p.t > 12) { p.armed = true; Som.play("armado"); }
        if (p.armed) {
          const z = S.enemies.find(z => z.r === r && vivo(z) && !z.cav && !z.jump && Math.abs(z.x - px) < CW * 0.6);
          if (z) { explodir(px, py, 0, 0, 0.9, 1800); S.grid[r][c] = null; }
        }
        break;
      case "boca":
        if (p.chew > 0) { p.chew -= dt; break; }
        {
          const z = S.enemies.find(z => z.r === r && vivo(z) && !z.cav && !z.jump && z.x > px - 10 && z.x < px + CW * 1.4);
          if (z) {
            p.anim = 0.5;
            if (z.type === "gigante" || z.type === "rei") { ferir(z, 1500, true); p.chew = 30; Som.play("engolir"); }
            else { z.hp = 0; z.engolido = true; p.chew = 25; Som.play("engolir"); }
          }
        }
        break;
      case "espinho":
        for (const z of S.enemies) if (z.r === r && vivo(z) && !z.cav && !z.jump && Math.abs(z.x - 20 - px) < CW / 2) {
          ferir(z, 30 * dt, true, true);
          if (z.type === "gigante" || z.type === "rei") { p.hp -= dt; if (p.hp < 1e9 - 3) S.grid[r][c] = null; } // gigantes esmagam o espinho em 3 s
        }
        break;
      case "pimenta":
        p.fuse -= dt;
        if (p.fuse <= 0) { explodir(px, py, 1, 1, 1.5, 1800); S.grid[r][c] = null; }
        break;
    }
  }
}

function atualizarTiros(dt) {
  for (let i = S.shots.length - 1; i >= 0; i--) {
    const s = S.shots[i]; s.x += 420 * dt; s.y += (s.ty - s.y) * Math.min(1, dt * 12);
    let hit = null;
    for (const z of S.enemies) if (z.r === s.r && alvo_(z) && z.jy < 40 && Math.abs(z.x - s.x) < 22 * ENEMIES[z.type].size + 4) { hit = z; break; }
    if (hit) {
      const tinhaEscudo = hit.shield > 0;
      ferir(hit, s.dmg);
      if (!tinhaEscudo) {
        if (s.kind === "gelo") { hit.slow = 4; Som.play("splatGelo"); } else Som.play("splat");
      }
      if (s.kind === "fogo") { // queima também quem está logo atrás
        for (const z of S.enemies) if (z !== hit && z.r === s.r && alvo_(z) && z.x >= hit.x - 10 && z.x < hit.x + CW * 1.1) ferir(z, 25, true);
        S.fx.push({ type: "splash", x: s.x + 20, y: s.y + 10, t: 0, life: 0.4 });
      }
      S.fx.push({ type: "spark", x: s.x, y: s.y, t: 0, life: 0.3, kind: s.kind });
      S.shots.splice(i, 1);
    } else if (s.x > W + 20 || (s.maxX && s.x > s.maxX)) S.shots.splice(i, 1);
  }
  for (let i = S.lobs.length - 1; i >= 0; i--) {
    const l = S.lobs[i]; l.t += dt / l.dur;
    if (l.t >= 1) {
      for (const z of S.enemies) if (z.r === l.r && alvo_(z) && Math.abs(z.x - l.tx) < (l.kind === "melancia" ? 70 : 48)) { ferir(z, l.dmg, true); if (l.kind === "melancia") z.slow = 4; }
      S.fx.push({ type: l.kind === "melancia" ? "gelada" : "splash", x: l.tx, y: l.ty + 10, t: 0, life: 0.5 });
      Som.play(l.kind === "melancia" ? "splatGelo" : "abobora");
      S.lobs.splice(i, 1);
    }
  }
}

// poderes especiais dos inimigos novos
function habilidades(z, dt, lento) {
  if (z.jump) return;
  z.timer -= dt;
  switch (z.type) {
    case "fantasma": // some por 2 s a cada 5 s
      z.invis = Math.max(0, z.invis - dt);
      if (z.timer <= 0) { z.timer = 5; z.invis = 2; }
      break;
    case "curandeira":
      if (z.timer <= 0 && !z.cav) {
        z.timer = 4;
        let curou = false;
        for (const o of S.enemies) if (vivo(o) && o.hp < o.max && Math.abs(o.r - z.r) <= 1 && Math.abs(o.x - z.x) < CW * 1.6) { o.hp = Math.min(o.max, o.hp + 150); curou = true; }
        if (curou) { S.fx.push({ type: "cura", x: z.x, y: rowY(z.r), t: 0, life: 0.8 }); Som.play("gemaPega"); }
      }
      break;
    case "cuspideira": { // para a 3 casas da planta e cospe ácido
      const c0 = Math.floor((z.x - 20 - GX) / CW);
      let alvoC = -1;
      for (let c = Math.min(COLS - 1, c0); c >= 0 && c >= c0 - 3; c--) { const p = S.grid[z.r][c]; if (p && p.id !== "espinho" && z.x - (GX + c * CW + CW / 2) < 3 * CW + 10 && z.x > GX + c * CW + CW) { alvoC = c; break; } }
      z.cuspindo = alvoC >= 0;
      if (alvoC >= 0 && z.timer <= 0) {
        z.timer = 2.2 / lento;
        S.acidos.push({ r: z.r, c: alvoC, x: z.x - 30, y: rowY(z.r) - 20, tx: GX + alvoC * CW + CW / 2 + 10, dmg: 60 });
        Som.play("esporo");
      }
      break;
    }
    case "rei": // chama lesmas
      if (z.timer <= 0 && z.x < W - 40) {
        z.timer = 9;
        for (const rr of [z.r - 1, z.r + 1]) if (rr >= 0 && rr < ROWS) { const f = criarInimigo(Math.random() < 0.6 ? "lesma" : "casco", rr, z.x + 30); f.jy = 30; f.jump = { t: 0, x0: f.x, x1: f.x - 10, pouso: true }; }
        Som.play("corneta", false);
      }
      break;
  }
}

function plantaBloqueia(p) {
  return p && p.id !== "pimenta" && p.id !== "espinho" && !(p.id === "bulbo" && p.armed);
}
function atualizarInimigos(dt) {
  for (const z of S.enemies) {
    if (!vivo(z)) continue;
    z.wob += dt * 4; z.hit = Math.max(0, z.hit - dt); z.slow = Math.max(0, z.slow - dt);
    const lento = z.slow > 0 ? 0.5 : 1;
    habilidades(z, dt, lento);
    if (!vivo(z)) continue;
    if (z.preso > 0) { z.preso -= dt; z.eating = false; continue; } // laçada pelo cipó
    // escavadora: anda por baixo da terra e sai perto da casa
    if (z.cav) {
      z.x -= z.speed * lento * dt * (CW / 40);
      if (z.x < GX + CW * 1.6) { z.cav = false; z.speed = 13; S.fx.push({ type: "poof", x: z.x, y: rowY(z.r), t: 0, life: 0.6, s: 1 }); Som.play("pulo"); }
      continue;
    }
    // salto em andamento (saltadora ou filhotes nascendo)
    if (z.jump) {
      z.jump.t += dt / (z.jump.pouso ? 0.35 : 0.7);
      const k = Math.min(1, z.jump.t);
      z.x = z.jump.x0 + (z.jump.x1 - z.jump.x0) * k;
      z.jy = z.jump.pouso ? 30 * (1 - k) + Math.sin(Math.PI * k) * 20 : Math.sin(Math.PI * k) * 80;
      if (k >= 1) { if (!z.jump.pouso) { z.jumped = true; z.speed = 11; } z.jump = null; z.jy = 0; }
      continue;
    }
    const c = Math.floor((z.x - 20 - GX) / CW);
    const p = (c >= 0 && c < COLS) ? S.grid[z.r][c] : null;
    if (plantaBloqueia(p) && z.x - 20 < GX + c * CW + CW - 10) {
      if (z.type === "saltadora" && !z.jumped) {
        z.jump = { t: 0, x0: z.x, x1: GX + c * CW - 14 }; z.eating = false; Som.play("pulo"); continue;
      }
      if (z.type === "bomba") { // explode na planta
        p.hp -= 2500; z.hp = 0; z.engolido = true;
        S.fx.push({ type: "boom", x: z.x - 20, y: rowY(z.r) + 10, t: 0, life: 0.6, s: 0.45 }); Som.play("explosao");
        if (p.hp <= 0) { S.grid[z.r][c] = null; Som.play("plantaMorre"); }
        continue;
      }
      if (p.id === "cebola" && z.type !== "gigante" && z.type !== "rei") { // fedor: muda de fileira
        z.enjoo += dt; p.hp -= z.dmg * dt * lento;
        if (z.enjoo > 0.5) {
          const opcoes = [z.r - 1, z.r + 1].filter(rr => rr >= 0 && rr < ROWS);
          z.r = opcoes[Math.floor(Math.random() * opcoes.length)]; z.enjoo = 0; z.eating = false;
          S.fx.push({ type: "poof", x: z.x, y: rowY(z.r), t: 0, life: 0.5, s: 0.7 }); Som.play("pulo");
        }
        if (p.hp <= 0) { S.grid[z.r][c] = null; Som.play("plantaMorre"); }
        continue;
      }
      z.eating = true;
      p.hp -= z.dmg * dt * lento;
      if (p.id === "muralha") ferir(z, 12 * dt, true, true);
      Som.play("mordida");
      if (p.hp <= 0) { S.grid[z.r][c] = null; Som.play("plantaMorre"); }
    } else if (!(z.type === "cuspideira" && z.cuspindo)) {
      z.eating = false; z.x -= z.speed * lento * dt * (CW / 40);
    }
    if (z.x < GX - 10) {
      const m = S.mowers[z.r];
      if (!m.used) { m.active = true; m.used = true; Som.play("rolo"); }
      else if (z.x < GX - 70) { fimDeNivel(false); return; }
    }
  }
}

// ============================================================
//  Desenho
// ============================================================
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function circle(x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

function drawGem(x, y, s, glow) {
  ctx.save();
  if (glow) { ctx.shadowColor = "#fd4"; ctx.shadowBlur = 18; }
  spriteOu("gema", x, y + s * 1.1, s * 2.3, 1, 1, 0, "#ffc21a");
  ctx.restore();
}

function drawPlant(id, x, y, p, alpha = 1) {
  const t = S ? S.t : performance.now() / 1000, P = PLANTS[id];
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
  if (p && p.hp < p.max * 0.35 && id !== "pimenta") ctx.globalAlpha = alpha * (0.7 + 0.3 * Math.sin(t * 10));
  if (id !== "espinho") { ctx.fillStyle = "#0003"; ctx.beginPath(); ctx.ellipse(0, 32, 26, 8, 0, 0, Math.PI * 2); ctx.fill(); }
  const breathe = Math.sin(t * 3 + x * 0.1) * 0.03;
  let sx = 1 - breathe, sy = 1 + breathe, h = P.h, base = 36, rot = Math.sin(t * 1.5 + x) * 0.03;
  if (p && p.anim > 0 && SHOOTERS.includes(id)) { sx *= 1.08; sy *= 0.92; } // recuo do tiro
  switch (id) {
    case "pimenta": if (p) { const g = 1 + (1 - p.fuse) * 0.5 + Math.sin(t * 40) * 0.05; sx *= g; sy *= g; } break;
    case "cristal": if (p && p.t > 10) { ctx.shadowColor = "#fd6"; ctx.shadowBlur = 20 + Math.sin(t * 8) * 8; } break;
    case "muralha": if (p && p.hp < p.max * 0.5) ctx.filter = p.hp < p.max * 0.25 ? "brightness(0.7) sepia(0.5)" : "brightness(0.85) sepia(0.25)"; break;
    case "bulbo":
      if (p && !p.armed) { base = 46; sy *= 0.75; ctx.filter = "brightness(0.8)"; }
      else if (p) { ctx.shadowColor = "#f42"; ctx.shadowBlur = 10 + Math.sin(t * 9) * 8; }
      break;
    case "boca":
      if (p && p.chew > 0) { const m = Math.sin(t * 6) * 0.06; sx *= 1 + m; sy *= 1 - m; rot = 0; }
      if (p && p.anim > 0) { sx *= 1.2; sy *= 0.85; rot = 0.15; }
      break;
    case "catapulta": if (p && p.anim > 0) rot = -0.25 * (p.anim / 0.35); break;
    case "espinho": sx = 1; sy = 1 + breathe * 0.5; rot = 0; base = 40; break;
  }
  spriteOu(id, 0, base, h, sx, sy, rot, "#5a4");
  if (id === "boca" && p && p.chew > 0) { // barrinha de digestão
    ctx.filter = "none"; ctx.shadowBlur = 0;
    ctx.fillStyle = "#0007"; ctx.fillRect(-20, 40, 40, 4);
    ctx.fillStyle = "#c8f"; ctx.fillRect(-20, 40, 40 * (1 - p.chew / 25), 4);
  }
  ctx.restore();
}

function drawEnemy(z) {
  const d = ENEMIES[z.type], y = rowY(z.r) + 10 - z.jy, s = d.size;
  if (z.cav) { // monte de terra andando
    const yy = rowY(z.r) + 30, bal = Math.sin(z.wob * 3) * 2;
    ctx.fillStyle = "#5b3a1e"; ctx.beginPath(); ctx.ellipse(z.x, yy, 30, 13 + bal, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#7a5230"; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(z.x - 22 + i * 11, yy - 6 - Math.abs(Math.sin(z.wob * 2 + i)) * 6, 4, 0, 7); ctx.fill(); }
    if (z.hp < z.max) { ctx.fillStyle = "#0008"; ctx.fillRect(z.x - 22, yy - 30, 44, 5); ctx.fillStyle = "#e33"; ctx.fillRect(z.x - 22, yy - 30, 44 * z.hp / z.max, 5); }
    return;
  }
  ctx.save();
  if (z.invis > 0) ctx.globalAlpha = 0.22 + Math.sin(z.wob * 6) * 0.08;
  const squish = 1 + Math.sin(z.wob * (z.eating ? 3 : 1)) * 0.06;
  ctx.save(); ctx.translate(z.x, y); ctx.scale(s, s);
  ctx.fillStyle = "#0003"; ctx.beginPath(); ctx.ellipse(0, 24 + z.jy / s, 34 * Math.max(0.4, 1 - z.jy / 120), 8, 0, 0, Math.PI * 2); ctx.fill();
  const chew = z.eating ? Math.sin(z.wob * 3) * 0.08 : 0;
  if (z.hit > 0) ctx.filter = "brightness(1.9)";
  else if (z.slow > 0) ctx.filter = "hue-rotate(160deg) saturate(0.7) brightness(1.15)";
  // escudeira sem escudo vira lesma comum; saltadora depois do pulo perde o impulso
  const nome = z.type === "escudo" && z.shield <= 0 ? "lesma" : z.type;
  const rot = z.jump && !z.jump.pouso ? -0.3 + z.jump.t * 0.6 : (z.eating ? -0.08 + chew : 0);
  spriteOu(nome, 0, 28, 82, squish + chew, 1 / squish - chew, rot, "#8a5");
  ctx.filter = "none";
  if (z.slow > 0) { ctx.fillStyle = "#bfe6ff44"; ctx.beginPath(); ctx.ellipse(0, -10, 34, 34, 0, 0, Math.PI * 2); ctx.fill(); }
  if (z.preso > 0) { // laço de cipó
    ctx.strokeStyle = "#3f8a24"; ctx.lineWidth = 5;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, -2 - i * 12, 34 - i * 3, 9, 0, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.restore();
  ctx.restore();
  // barras de vida e escudo
  const top = y - 62 * s;
  if (z.shield > 0 && z.shield < z.shieldMax) {
    ctx.fillStyle = "#0008"; ctx.fillRect(z.x - 22, top - 6, 44, 4);
    ctx.fillStyle = "#c9a46a"; ctx.fillRect(z.x - 22, top - 6, 44 * z.shield / z.shieldMax, 4);
  }
  if (z.hp < z.max) {
    ctx.fillStyle = "#0008"; ctx.fillRect(z.x - 22, top, 44, 5);
    ctx.fillStyle = "#e33"; ctx.fillRect(z.x - 22, top, 44 * Math.max(0, z.hp / z.max), 5);
  }
}

// A 1ª faixa de grama do fundo começa em ~19% da altura da imagem; encaixamos ela em GY.
function drawBg() {
  if (!IMG.fundo) { ctx.fillStyle = "#3d7a2a"; ctx.fillRect(0, 0, W, H); return; }
  const im = IMG.fundo, k = W / im.width;
  ctx.drawImage(im, 0, GY - im.height * 0.1855 * k, W, im.height * k);
}
function drawBoard() {
  drawBg();
  for (let c = 0; c < COLS; c += 2) { ctx.fillStyle = "rgba(255,255,210,0.06)"; ctx.fillRect(GX + c * CW, GY, CW, ROWS * CH); }
  const tg = ctx.createLinearGradient(0, 0, 0, GY);
  tg.addColorStop(0, "rgba(0,0,0,0.45)"); tg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = tg; ctx.fillRect(0, 0, W, GY);
  // no celular não existe "passar o mouse": com uma carta escolhida, as casas livres piscam de leve
  if (S.toque && S.sel >= 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.10 + 0.06 * Math.sin(S.t * 6)})`;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!S.grid[r][c]) ctx.fillRect(GX + c * CW + 3, GY + r * CH + 3, CW - 6, CH - 6);
  }
  if (S.hover && (S.sel >= 0 || S.shovel) && !S.toque) {
    const c = cell(S.hover.x, S.hover.y);
    if (c) {
      const livre = !S.grid[c.r][c.c];
      ctx.fillStyle = S.shovel ? "#f005" : livre ? "#fff3" : "#f003";
      ctx.fillRect(GX + c.c * CW, GY + c.r * CH, CW, CH);
      if (S.sel >= 0 && livre) drawPlant(S.deck[S.sel], GX + c.c * CW + CW / 2, rowY(c.r), null, 0.45);
    }
  }
}

function drawHUD() {
  ctx.textAlign = "center";
  // banco de sóis
  rr(8, 8, 94, 84, 10); ctx.fillStyle = "#2a1e10dd"; ctx.fill();
  drawGem(55, 34, 17, true);
  ctx.fillStyle = "#fff"; ctx.font = "bold 20px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillText(S.gems, 55, 82);
  // cartas
  S.deck.forEach((id, i) => {
    const P = PLANTS[id], x = CARD.x + i * (CARD.w + CARD.gap), y = CARD.y;
    const ok = S.gems >= P.cost && S.cds[i] <= 0;
    rr(x, y, CARD.w, CARD.h, 8); ctx.fillStyle = S.sel === i ? "#fff6c0" : "#e8dcb0"; ctx.fill();
    if (S.sel === i) { ctx.strokeStyle = "#ffd700"; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, CARD.w, CARD.h - 30); ctx.clip();
    const k = Math.min(0.54, 42 / P.h * 0.95 + 0.02);
    ctx.translate(x + CARD.w / 2, y + 52 - 36 * k); ctx.scale(k, k); drawPlant(id, 0, 0, null);
    ctx.restore();
    ctx.fillStyle = "#3a2a10"; ctx.font = "bold 10px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillText(P.name, x + CARD.w / 2, y + CARD.h - 19);
    spriteOu("gema", x + CARD.w / 2 - 17, y + CARD.h - 3, 14, 1, 1, 0, "#ffc21a");
    ctx.font = "bold 14px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillStyle = "#0a4a6a"; ctx.fillText(P.cost, x + CARD.w / 2 + 8, y + CARD.h - 5);
    ctx.fillStyle = "#3338"; ctx.font = "10px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.textAlign = "left"; ctx.fillText(i + 1, x + 5, y + 12); ctx.textAlign = "center";
    if (!ok) {
      ctx.fillStyle = "#0007"; rr(x, y, CARD.w, CARD.h, 8); ctx.fill();
      if (S.cds[i] > 0) { ctx.fillStyle = "#0008"; ctx.fillRect(x, y, CARD.w, CARD.h * S.cds[i] / P.cd); }
    }
  });
  // pá
  const sx = shovelX();
  rr(sx, CARD.y, 64, CARD.h, 8); ctx.fillStyle = S.shovel ? "#c9a06a" : "#7a5a3a"; ctx.fill();
  spriteOu("pa", sx + 32, CARD.y + 64, 52, 1, 1, S.shovel ? -0.3 : 0, "#975");
  ctx.font = "bold 11px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText("Pá (S)", sx + 32, CARD.y + 78);
  // nível e progresso das ondas
  const px = 806, pw = 126;
  ctx.font = "bold 12px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillStyle = "#ffe9a8";
  ctx.fillText(`Nível ${S.lvl + 1}`, px + pw / 2, 24);
  ctx.fillStyle = "#0008"; rr(px, 32, pw, 14, 7); ctx.fill();
  if (S.wave) { ctx.fillStyle = "#d23"; rr(px, 32, Math.max(14, pw * S.wave / S.totalWaves), 14, 7); ctx.fill(); }
  for (let n = 1; n <= S.totalWaves; n++) if (ehHorda(n)) spriteOu("lesma", px + pw * n / S.totalWaves - 4, 50, 18, 1, 1, 0, "#8a5");
  ctx.fillStyle = "#fff"; ctx.font = "bold 12px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif";
  ctx.fillText(S.wave === 0 ? `1ª onda em ${Math.ceil(S.nextWaveT)}s` : `Onda ${S.wave}/${S.totalWaves}`, px + pw / 2, 68);
  // pausa e música
  rr(W - 58, 12, 46, 38, 8); ctx.fillStyle = "#0007"; ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "bold 18px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillText(S.paused ? "▶" : "❚❚", W - 35, 38);
  rr(W - 58, 54, 46, 32, 8); ctx.fillStyle = "#0007"; ctx.fill();
  ctx.fillStyle = Som.musicaOn ? "#fff" : "#f88"; ctx.font = "bold 17px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillText(Som.musicaOn ? "♪" : "♪̸", W - 35, 76);
  if (!Som.musicaOn) { ctx.strokeStyle = "#f88"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W - 46, 80); ctx.lineTo(W - 24, 60); ctx.stroke(); }
  rr(W - 58, 90, 46, 28, 8); ctx.fillStyle = velIdx ? "#e0a020dd" : "#0007"; ctx.fill();
  ctx.fillStyle = velIdx ? "#3a2400" : "#fff"; ctx.font = "bold 14px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillText("▶" + textoVel(), W - 35, 109);
  // mensagens
  if (S.msgT > 0) {
    ctx.globalAlpha = Math.min(1, S.msgT);
    ctx.font = "bold 30px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillStyle = "#000a"; ctx.fillText(S.msg, W / 2 + 2, H / 2 + 2);
    ctx.fillStyle = "#ffeb6a"; ctx.fillText(S.msg, W / 2, H / 2);
    ctx.globalAlpha = 1;
  }
  if (S.paused) {
    ctx.fillStyle = "#0008"; ctx.fillRect(0, GY, W, H - GY);
  }
}

function draw() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, W, H);
  if (!S) { drawBg(); return; }
  drawBoard();
  for (const m of S.mowers) if (!m.used || m.active) {
    const y = rowY(m.r) + 10;
    spriteOu("rolo", m.x, y + 26, 56, 1, 1, m.active ? Math.sin(S.t * 30) * 0.03 : Math.sin(S.t * 2 + m.r) * 0.03, "#888");
  }
  // espinhos ficam por baixo de tudo
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const p = S.grid[r][c]; if (p && p.id === "espinho") drawPlant(p.id, GX + c * CW + CW / 2, rowY(r), p); }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) { const p = S.grid[r][c]; if (p && p.id !== "espinho") drawPlant(p.id, GX + c * CW + CW / 2, rowY(r), p); }
    for (const z of S.enemies) if (z.r === r) drawEnemy(z);
  }
  for (const s of S.shots) {
    if (s.kind === "fogo") {
      const g = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, 16);
      g.addColorStop(0, "#fff6a0"); g.addColorStop(0.45, "#ffa21a"); g.addColorStop(1, "#ff3a0a00");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, 16, 0, 7); ctx.fill();
      ctx.fillStyle = "#ff6a1a88"; ctx.beginPath(); ctx.arc(s.x - 14, s.y + Math.sin(s.x * 0.2) * 3, 7, 0, 7); ctx.fill();
      continue;
    }
    const nome = s.kind === "gelo" ? "tiro_gelo" : s.kind === "esporo" ? "esporo" : "tiro";
    spriteOu(nome, s.x, s.y + 12, s.kind === "esporo" ? 20 : 24, 1, 1, s.x * 0.05, s.kind === "gelo" ? "#bfe6ff" : s.kind === "esporo" ? "#b8f" : "#8de04a");
  }
  for (const a of S.acidos) { circle(a.x, a.y, 9, "#a6e02a"); circle(a.x + 10, a.y - 2, 5, "#c6f03a99"); }
  for (const l of S.lobs) {
    const k = Math.min(1, l.t), x = l.x0 + (l.tx - l.x0) * k, y = l.y0 + (l.ty - l.y0) * k - Math.sin(Math.PI * k) * 130;
    if (l.kind === "melancia") {
      ctx.save(); ctx.translate(x, y); ctx.rotate(k * 8);
      ctx.fillStyle = "#6ec8f0"; ctx.beginPath(); ctx.ellipse(0, 0, 18, 15, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "#2a7aa8"; ctx.lineWidth = 3; for (const o of [-8, 0, 8]) { ctx.beginPath(); ctx.ellipse(o, 0, 3, 14, 0, 0, 7); ctx.stroke(); }
      ctx.fillStyle = "#fff8"; ctx.beginPath(); ctx.arc(-6, -6, 4, 0, 7); ctx.fill(); ctx.restore();
      continue;
    }
    spriteOu("abobora", x, y + 14, 28, 1, 1, k * 8, "#f80");
  }
  for (const f of S.fx) {
    const k = f.t / f.life;
    ctx.globalAlpha = 1 - k;
    if (f.type === "boom") { const sc = (0.6 + k * 0.8) * f.s; spriteOu("explosao", f.x, f.y + 140 * sc, 280 * sc, 1, 1, 0, "#f82"); }
    else if (f.type === "spark") circle(f.x, f.y, 5 + k * 12, f.kind === "gelo" ? "#dff" : f.kind === "esporo" ? "#d9f" : f.kind === "acido" ? "#c6f03a" : "#cf8");
    else if (f.type === "splash") for (let i = 0; i < 8; i++) circle(f.x + Math.cos(i * 0.8) * k * 50, f.y + Math.sin(i * 0.8) * k * 22 - k * 10, 8 * (1 - k) + 2, i % 2 ? "#f90" : "#fc4");
    else if (f.type === "lascas") for (let i = 0; i < 7; i++) { ctx.fillStyle = "#a4733c"; ctx.fillRect(f.x + Math.cos(i) * k * 50, f.y - 20 + Math.sin(i * 2) * k * 30 + k * k * 40, 8, 4); }
    else if (f.type === "fumaca") for (let i = 0; i < 9; i++) circle(f.x + (i / 8) * f.len * Math.min(1, k * 2.5), f.y + Math.sin(i * 1.7) * 10, 14 + 8 * Math.sin(i + k * 4), "#b48ce0aa");
    else if (f.type === "laco") { ctx.strokeStyle = "#3f8a24"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.quadraticCurveTo((f.x + f.x2) / 2, f.y - 40, f.x2, f.y2); ctx.stroke(); }
    else if (f.type === "cura") { ctx.strokeStyle = "#6f6"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(f.x, f.y, 30 + k * 90, (30 + k * 90) * 0.6, 0, 0, 7); ctx.stroke(); ctx.fillStyle = "#8f8"; ctx.font = "bold 22px Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"; ctx.fillText("+", f.x, f.y - 40 - k * 30); }
    else if (f.type === "gelada") for (let i = 0; i < 10; i++) circle(f.x + Math.cos(i * 0.63) * k * 70, f.y + Math.sin(i * 0.63) * k * 30 - k * 10, 8 * (1 - k) + 2, i % 2 ? "#bfefff" : "#7fd0ff");
    else if (f.type === "poof") for (let i = 0; i < 7; i++) circle(f.x + Math.cos(i) * k * 40 * f.s, f.y + Math.sin(i * 2) * k * 30 * f.s, (10 * (1 - k) + 2) * f.s, "#cde9a0");
    ctx.globalAlpha = 1;
  }
  for (const d of S.drops) {
    const blink = d.life < 3 && !d.collect ? (Math.sin(S.t * 15) > 0 ? 1 : 0.3) : 1;
    ctx.globalAlpha = blink; drawGem(d.x, d.y + Math.sin(S.t * 3 + d.x) * 3, d.val > 25 ? 22 : 16, true); ctx.globalAlpha = 1;
  }
  drawHUD();
}

// ============================================================
//  Telas (menu, mapa, introdução do nível, fim)
// ============================================================
const img = (n, cls = "") => `<img class="${cls}" src="assets/${n}.png" alt="">`;
function mostrarTela(html) { overlay.innerHTML = html; overlay.classList.remove("hide"); overlay.scrollTop = 0; }
function esconderTela() { overlay.classList.add("hide"); }
function on(id, fn) { const el = document.getElementById(id); if (el) el.addEventListener("click", () => { Som.init(); Som.play("clique"); fn(); }); }
function atualizarBotoesSom() {
  const m = document.getElementById("bMus"), e = document.getElementById("bSfx");
  if (m) m.textContent = "Música: " + (Som.musicaOn ? "ligada" : "desligada");
  if (e) e.textContent = "Efeitos: " + (Som.efeitosOn ? "ligados" : "desligados");
}

function telaMenu() {
  S = null;
  Som.musica("menu");
  mostrarTela(`
    <div class="logo">${img("cristal")}<h2>Plantas Geoconda</h2>${img("lesma", "flip")}</div>
    <p>As <b>Lesmas do Pântano</b> querem invadir o jardim! Plante defesas nas fileiras e não deixe nenhuma chegar até a casa.</p>
    <p>Vença os níveis para <b>liberar novas plantas</b> e enfrentar <b>inimigos novos</b>.</p>
    <div><button id="bJogar" class="big">▶ Jogar</button></div>
    <div class="row">
      <button id="bMus" class="small"></button><button id="bSfx" class="small"></button>
      <button id="bReset" class="small dim">Apagar progresso</button>
    </div>
    <p class="hint">${ehToque ? "Toque numa carta e depois na grama para plantar. Os sóis são coletados sozinhos (dá para desligar na pausa)." : "Teclas: 1–8 escolhem a planta · S pá · P pausa · V velocidade · M música · F tela cheia · Esc cancela"}</p>`);
  atualizarBotoesSom();
  on("bJogar", telaMapa);
  on("bMus", () => { Som.alternarMusica(); atualizarBotoesSom(); });
  on("bSfx", () => { Som.alternarEfeitos(); atualizarBotoesSom(); });
  on("bReset", () => { if (confirm("Apagar todo o progresso dos níveis?")) { prog.feitos = 0; saveProg(); telaMenu(); } });
}

function telaMapa() {
  S = null;
  Som.musica("menu");
  const lib = plantasLiberadas();
  const botoes = LEVELS.map((L, i) => {
    const feito = i < prog.feitos, aberto = i <= prog.feitos;
    const icone = L.novo ? img(L.novo, "flip") : L.final ? img("gigante", "flip") : img("casco", "flip");
    return `<button class="lvl ${feito ? "feito" : ""} ${aberto ? "" : "trancado"}" data-lvl="${i}" ${aberto ? "" : "disabled"}>
      <span class="num">${aberto ? i + 1 : "🔒"}</span>${icone}<span class="nome">${L.name}</span>${feito ? '<span class="ok">✔</span>' : ""}</button>`;
  }).join("");
  mostrarTela(`
    <h2>Escolha o nível</h2>
    <div class="mapa">${botoes}</div>
    <p class="hint">Plantas liberadas: ${lib.length} de ${PLANT_ORDER.length}</p>
    <div class="plist">${lib.map(id => img(id)).join("")}</div>
    <button id="bVoltar" class="small">← Menu</button>`);
  overlay.querySelectorAll(".lvl:not([disabled])").forEach(b => b.addEventListener("click", () => { Som.init(); Som.play("escolher"); telaIntro(+b.dataset.lvl); }));
  on("bVoltar", telaMenu);
}

function cartaHTML(id, extra = "") {
  const P = PLANTS[id];
  return `<div class="carta ${extra}" data-id="${id}">${img(id)}<b>${P.name}</b><span>☀️ ${P.cost}</span></div>`;
}

function telaIntro(lvl) {
  S = null;
  const L = LEVELS[lvl], lib = plantasLiberadas();
  const precisaEscolher = lib.length > DECK_MAX;
  let deck = precisaEscolher ? (JSON.parse(localStorage.getItem("geoconda_deck") || "null") || lib.slice(0, DECK_MAX)) : lib.slice();
  deck = deck.filter(id => lib.includes(id)).slice(0, DECK_MAX);
  const novo = L.novo && L.novo !== "lesma" ? `
    <div class="novo">${img(L.novo, "flip")}<div><small>NOVO INIMIGO</small><b>${ENEMIES[L.novo].name}</b><p>${ENEMIES[L.novo].desc}</p></div></div>` : "";
  mostrarTela(`
    <h2>Nível ${lvl + 1}: ${L.name}</h2>
    <p>${L.waves} ondas${L.final ? " — <b>a batalha final!</b>" : ""}</p>
    ${novo}
    ${precisaEscolher ? `<p><b>Escolha até ${DECK_MAX} plantas</b> para levar (<span id="cnt"></span>):</p>` : "<p>Suas plantas:</p>"}
    <div class="cartas ${precisaEscolher ? "escolha" : ""}">${lib.map(id => cartaHTML(id, deck.includes(id) ? "on" : "")).join("")}</div>
    <div class="row"><button id="bVoltar" class="small">← Níveis</button><button id="bComecar" class="big">Começar!</button></div>`);
  const atualizar = () => {
    overlay.querySelectorAll(".carta").forEach(c => c.classList.toggle("on", deck.includes(c.dataset.id)));
    const cnt = document.getElementById("cnt"); if (cnt) cnt.textContent = `${deck.length}/${DECK_MAX}`;
  };
  if (precisaEscolher) overlay.querySelectorAll(".carta").forEach(c => c.addEventListener("click", () => {
    const id = c.dataset.id;
    if (deck.includes(id)) deck = deck.filter(d => d !== id);
    else if (deck.length < DECK_MAX) deck.push(id);
    else { Som.play("erro"); return; }
    Som.play("escolher"); atualizar();
  }));
  atualizar();
  on("bVoltar", telaMapa);
  on("bComecar", () => {
    if (!deck.length) { Som.play("erro"); return; }
    deck.sort((a, b) => PLANT_ORDER.indexOf(a) - PLANT_ORDER.indexOf(b));
    if (precisaEscolher) localStorage.setItem("geoconda_deck", JSON.stringify(deck));
    iniciarNivel(lvl, deck);
  });
}

function fimDeNivel(venceu) {
  if (S.over) return;
  S.over = true;
  Som.musica("parado");
  const lvl = S.lvl, L = S.L;
  if (!venceu) {
    Som.play("derrota");
    setTimeout(() => {
      mostrarTela(`
        <h2>💀 As lesmas invadiram a casa!</h2>
        <p>Você chegou até a onda <b>${S.wave}</b> de ${S.totalWaves} no nível ${lvl + 1}.</p>
        <p>Lesmas derrotadas: <b>${S.killed}</b></p>
        <div class="row"><button id="bMapa" class="small">← Níveis</button><button id="bDeNovo" class="big">Tentar de novo</button></div>`);
      on("bMapa", telaMapa); on("bDeNovo", () => telaIntro(lvl));
    }, 1600);
    return;
  }
  Som.play("vitoria");
  const primeiraVez = lvl >= prog.feitos;
  if (primeiraVez) { prog.feitos = lvl + 1; saveProg(); }
  setTimeout(() => {
    if (L.final) {
      mostrarTela(`
        <div class="logo">${img("cristal")}<h2>🌻 Você salvou o jardim!</h2>${img("rei", "flip")}</div>
        <p>O Rei Lesma foi derrotado e as lesmas voltaram para o brejo de vez. Parabéns, jardineiro(a)!</p>
        <p>Lesmas derrotadas neste nível: <b>${S.killed}</b></p>
        <div class="row"><button id="bMapa" class="big">Voltar aos níveis</button></div>`);
      on("bMapa", telaMapa); Som.musica("menu"); return;
    }
    const premio = primeiraVez && L.premio ? `
      <div class="novo premio">${img(L.premio)}<div><small>NOVA PLANTA LIBERADA!</small><b>${PLANTS[L.premio].name} — ☀️ ${PLANTS[L.premio].cost}</b><p>${PLANTS[L.premio].desc}</p></div></div>` : "";
    mostrarTela(`
      <h2>🌻 Nível ${lvl + 1} concluído!</h2>
      <p>Lesmas derrotadas: <b>${S.killed}</b></p>
      ${premio}
      <div class="row"><button id="bMapa" class="small">← Níveis</button><button id="bProx" class="big">Próximo nível ▶</button></div>`);
    if (premio) Som.play("desbloqueio");
    Som.musica("menu");
    on("bMapa", telaMapa); on("bProx", () => telaIntro(lvl + 1));
  }, 1800);
}

// ============================================================
//  Laço principal
// ============================================================
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (innerWidth + "x" + innerHeight !== ultimoTam) fit(); // garantia: tela mudou sem aviso
  // velocidade 1x / 1,5x / 2x: avança em passos pequenos para não pular colisões
  let resto = dt * VELS[velIdx];
  while (resto > 1e-6 && S && overlay.classList.contains("hide")) { const h = Math.min(resto, 1 / 40); update(h); resto -= h; }
  draw();
  requestAnimationFrame(loop);
}
document.addEventListener("pointerdown", () => Som.init(), { once: true });
telaMenu();
requestAnimationFrame(loop);

// ---------- App instalável (PWA): guarda o jogo no aparelho para abrir até sem internet ----------
if ("serviceWorker" in navigator && location.protocol === "https:") { // só no site publicado (não atrapalha testes locais)
  const tinhaVersao = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // chegou versão nova do jogo: recarrega sozinho (só se não estiver no meio de uma partida)
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (tinhaVersao && !emJogo()) location.reload(); });
}
