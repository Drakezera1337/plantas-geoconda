// Service worker: guarda todos os arquivos do jogo no aparelho (funciona sem internet).
// Ao mudar qualquer arquivo do jogo, aumente VERSAO para os celulares baixarem a versão nova.
const VERSAO = "geoconda-v1";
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
  "assets/veloz.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// primeiro o que está guardado; se não tiver, busca na rede e guarda
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(resp => {
    if (resp.ok && new URL(e.request.url).origin === location.origin) {
      const copia = resp.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia));
    }
    return resp;
  })));
});
