"use strict";
// ============================================================
//  Dados do jogo: plantas, inimigos e níveis
//  (para balancear, basta mexer nos números daqui)
// ============================================================

// h = altura do desenho na grama; startCd = recarga no início do nível (segundos)
const PLANTS = {
  cristal:   { name: "Cristalina",    cost: 50,  cd: 7.5, hp: 300,  h: 76, desc: "Gera uma gema a cada 12 segundos. Plante várias logo no começo!" },
  semente:   { name: "Atiradora",     cost: 100, cd: 7.5, hp: 300,  h: 76, desc: "Atira sementes nas lesmas da sua fileira." },
  muralha:   { name: "Cacto-Muro",    cost: 50,  cd: 25,  hp: 4000, h: 84, startCd: 12, desc: "Segura as lesmas por muito tempo e espeta quem morde." },
  pimenta:   { name: "Pimenta-Bum",   cost: 150, cd: 35,  hp: 9999, h: 70, startCd: 20, desc: "Explode na hora e acaba com tudo numa área 3x3." },
  cogumelo:  { name: "Cogumelo",      cost: 25,  cd: 7.5, hp: 300,  h: 58, desc: "Baratinho! Solta esporos, mas só alcança 3 casas." },
  gelo:      { name: "Lírio-Gelo",    cost: 175, cd: 7.5, hp: 300,  h: 76, startCd: 8, desc: "Atira gelo: as lesmas atingidas andam e comem na metade da velocidade." },
  bulbo:     { name: "Bulbo-Mina",    cost: 25,  cd: 30,  hp: 300,  h: 50, startCd: 15, desc: "Leva 12 segundos para se armar. Depois explode a primeira lesma que encostar." },
  dupla:     { name: "Gêmea",         cost: 200, cd: 7.5, hp: 300,  h: 76, startCd: 8, desc: "Atira duas sementes de cada vez." },
  boca:      { name: "Boca-de-Lodo",  cost: 150, cd: 7.5, hp: 300,  h: 84, desc: "Engole uma lesma inteira de uma vez. Depois mastiga por 25 segundos." },
  tripla:    { name: "Trigêmea",      cost: 325, cd: 7.5, hp: 300,  h: 80, startCd: 10, desc: "Atira na sua fileira e nas duas vizinhas ao mesmo tempo." },
  catapulta: { name: "Abóbora-Lança", cost: 300, cd: 7.5, hp: 300,  h: 78, startCd: 10, desc: "Arremessa abóboras por cima dos escudos, com dano em área." },
  espinho:   { name: "Cardo-Espinho", cost: 100, cd: 7.5, hp: 1e9,  h: 34, desc: "Fica rente ao chão e machuca quem passa por cima. Não pode ser comido." },
};
const START_PLANTS = ["cristal", "semente"];
const SHOOTERS = ["semente", "gelo", "dupla", "cogumelo", "tripla"];

// cost = "peso" do inimigo na montagem das ondas
const ENEMIES = {
  lesma:     { name: "Lesma do Pântano",  hp: 200,  speed: 14, dmg: 50,  size: 1.0,  cost: 1,  desc: "A lesma comum. Lenta, mas nunca desiste." },
  casco:     { name: "Lesma de Casco",    hp: 560,  speed: 14, dmg: 50,  size: 1.05, cost: 2,  desc: "Carrega um casco duro: aguenta quase 3 vezes mais." },
  veloz:     { name: "Lesma Veloz",       hp: 260,  speed: 30, dmg: 40,  size: 0.85, cost: 2,  desc: "Rápida como um raio. Não deixe passar!" },
  besouro:   { name: "Lesma-Besouro",     hp: 1100, speed: 12, dmg: 60,  size: 1.15, cost: 4,  desc: "Armadura de besouro: muito resistente." },
  escudo:    { name: "Lesma Escudeira",   hp: 220,  speed: 13, dmg: 50,  size: 1.05, cost: 3,  shield: 900, desc: "O escudo de madeira bloqueia tiros retos. Abóboras, explosões e a Boca-de-Lodo ignoram o escudo." },
  saltadora: { name: "Lesma Saltadora",   hp: 340,  speed: 26, dmg: 50,  size: 1.0,  cost: 2,  desc: "Pula por cima da primeira planta que encontrar e depois fica lenta." },
  mae:       { name: "Lesma-Mãe",         hp: 1300, speed: 9,  dmg: 70,  size: 1.25, cost: 6,  desc: "Quando é derrotada, solta 3 filhotes rápidos." },
  filhote:   { name: "Filhote",           hp: 90,   speed: 24, dmg: 30,  size: 0.6,  cost: 1 },
  gigante:   { name: "Lesma Gigante",     hp: 3000, speed: 8,  dmg: 400, size: 1.5,  cost: 10, desc: "Enorme! Esmaga qualquer planta em segundos. Use explosões!" },
};

// pool = chance relativa de cada inimigo aparecer; novo = inimigo apresentado no nível; premio = planta liberada ao vencer
const LEVELS = [
  { name: "O Primeiro Broto",     waves: 4,  pool: { lesma: 1 },                                         novo: "lesma",     premio: "muralha",
    dica: "Plante Cristalinas para gerar gemas e Atiradoras para defender!" },
  { name: "Cascos no Caminho",    waves: 5,  pool: { lesma: 3, casco: 1.2 },                             novo: "casco",     premio: "pimenta" },
  { name: "Correria no Pântano",  waves: 5,  pool: { lesma: 3, casco: 1.2, veloz: 1 },                   novo: "veloz",     premio: "cogumelo" },
  { name: "Armaduras Brilhantes", waves: 6,  pool: { lesma: 3, casco: 1.5, veloz: 1, besouro: 0.7 },     novo: "besouro",   premio: "gelo" },
  { name: "A Muralha de Madeira", waves: 6,  pool: { lesma: 2, casco: 1.5, veloz: 1, escudo: 1.2 },      novo: "escudo",    premio: "bulbo" },
  { name: "Pulo do Gato",         waves: 7,  pool: { lesma: 2, casco: 1.5, escudo: 1, saltadora: 1.3 },  novo: "saltadora", premio: "dupla" },
  { name: "Família Gosmenta",     waves: 7,  pool: { lesma: 2, casco: 1.5, veloz: 1, besouro: 0.8, mae: 0.6 }, novo: "mae", premio: "boca" },
  { name: "Passos Pesados",       waves: 8,  pool: { lesma: 2, casco: 1.5, besouro: 1, saltadora: 1, gigante: 0.25 }, novo: "gigante", premio: "tripla" },
  { name: "Neblina do Brejo",     waves: 8,  pool: { lesma: 2, casco: 1.5, escudo: 1.2, veloz: 1, mae: 0.6, besouro: 0.8 }, premio: "catapulta" },
  { name: "Cerco Total",          waves: 9,  pool: { lesma: 2, casco: 1.5, escudo: 1.2, saltadora: 1, besouro: 1, gigante: 0.3 }, premio: "espinho" },
  { name: "A Grande Migração",    waves: 9,  pool: { lesma: 2, casco: 2, veloz: 1.2, escudo: 1.2, mae: 0.8, besouro: 1.2, gigante: 0.4 } },
  { name: "A Rainha do Pântano",  waves: 10, pool: { lesma: 2, casco: 2, veloz: 1, escudo: 1.3, saltadora: 1, mae: 1, besouro: 1.3, gigante: 0.5 }, final: true },
];
const DECK_MAX = 8;

// Balanceamento das ondas (orçamento = (1 + onda*porOnda) * (1 + nível*porNivel), x horda nas grandes)
const BAL = { porOnda: 0.9, porNivel: 0.08, horda: 1.8, espaco: 2.0, espacoHorda: 1.0, nivel1: 0.8 };
