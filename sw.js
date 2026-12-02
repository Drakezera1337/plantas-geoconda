// Service worker: guarda todos os arquivos do jogo no aparelho (funciona sem internet).
// Ao mudar qualquer arquivo do jogo, aumente VERSAO para os celulares baixarem a versão nova.
const VERSAO = "geoconda-v7";
const ARQUIVOS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "js/dados.js",
  "js/audio.js",
  "js/jogo.js",
  "icones/icon-192.png",
  "icones/icon-512.png",
  "icones/apple-touch-icon.png",
  "assets/abobora.png",
  "assets/besouro.png",
  "assets/boca.png",
  "assets/bulbo.png",
  "assets/casco.png",
  "assets/catapulta.png",
  "assets/cogumelo.png",
  "assets/cristal.png",
  "assets/dupla.png",
  "assets/escudo.png",
  "assets/espinho.png",
  "assets/esporo.png",
  "assets/explosao.png",
  "assets/filhote.png",
  "assets/fundo.jpg",
  "assets/gelo.png",
  "assets/gema.png",
  "assets/gigante.png",
  "assets/lesma.png",
  "assets/mae.png",
  "assets/muralha.png",
  "assets/pa.png",
  "assets/pimenta.png",
  "assets/rolo.png",
  "assets/saltadora.png",
  "assets/semente.png",
  "assets/tiro.png",
  "assets/tiro_gelo.png",
  "assets/tripla.png",
  "assets/veloz.png",
  "assets/solar.png",
  "assets/rei.png",
  "assets/melancia.png",
  "assets/fumaca.png",
  "assets/fogo.png",
  "assets/fantasma.png",
  "assets/escavadora.png",
  "assets/cuspideira.png",
  "assets/curandeira.png",
  "assets/cipo.png",
  "assets/cebola.png",
  "assets/bomba.png"
];

self.addEventListener("install", e => {
  // cache: "reload" ignora o cache do navegador, para não guardar arquivos velhos
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("geoconda-v") && k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Código e página: busca primeiro na internet (pega atualizações) e usa o guardado se estiver offline.
// Imagens: usa o guardado primeiro (não mudam e carregam na hora).
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const ehCodigo = e.request.mode === "navigate" || /\.(html|js|webmanifest)$|\/$/.test(new URL(e.request.url).pathname);
  const daRede = () => fetch(ehCodigo ? new Request(e.request.url, { cache: "no-cache" }) : e.request).then(resp => {
    if (resp.ok) { const copia = resp.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); }
    return resp;
  });
  const doCache = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(ehCodigo
    ? daRede().catch(() => doCache())
    : doCache().then(r => r || daRede()));
});
