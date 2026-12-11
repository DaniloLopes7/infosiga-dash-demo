/* mapa.js — FRONT
 * Mapa de fundo (Leaflet + Leaflet.heat, I17). Tiles OSM em tons escuros; sem rede, fica só a camada de dados sobre fundo neutro.
 */
"use strict";

var MAPA = { mapa: null, pontos: null, calor: null, marcas: null, camada: "pontos", centros: null, ultimoMun: undefined };

function iniciarMapa() {
  if (!window.L) { el("mapa").innerHTML = '<div class="vazio" style="padding:120px 20px;text-align:center">Biblioteca do mapa não carregou.</div>'; return; }
  var b = DADOS.meta.bbox || { lat_min: -24.4, lat_max: -23.7, lon_min: -47.2, lon_max: -45.9 };
  var limites = L.latLngBounds([b.lat_min, b.lon_min], [b.lat_max, b.lon_max]);
  var m = L.map("mapa", { zoomControl: false, preferCanvas: true, minZoom: 8, maxZoom: 16, zoomSnap: 0.25, attributionControl: true, maxBounds: limites.pad(0.6) });
  m.fitBounds(limites, paddingMapa());
  // Base Esri "World Dark Gray": aceita páginas abertas via file:// (o servidor do OSM bloqueia sem Referer).
  var esri = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/";
  L.tileLayer(esri + "World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16, maxNativeZoom: 16,
    attribution: "Base: Esri, HERE, Garmin, &copy; colaboradores do OpenStreetMap"
  }).addTo(m);
  m.createPane("rotulos").style.zIndex = 380;
  m.getPane("rotulos").style.pointerEvents = "none";
  L.tileLayer(esri + "World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16, maxNativeZoom: 16, pane: "rotulos", opacity: 0.85
  }).addTo(m);
  m.attributionControl.setPrefix(false);
  MAPA.mapa = m;
  MAPA.renderer = L.canvas({ padding: 0.3 });
  m.createPane("comuns").style.zIndex = 390;
  MAPA.pontos = L.layerGroup().addTo(m);
  MAPA.marcas = L.layerGroup().addTo(m);
  MAPA.centros = calcularCentros();
  // enquadramento inicial: extensão dos municípios com dados (mais justo que o bbox inteiro)
  var cs = MAPA.centros.filter(Boolean);
  MAPA.limites = cs.length >= 2 ? L.latLngBounds(cs).pad(0.12) : limites;
  m.fitBounds(MAPA.limites, paddingMapa());

  // o tamanho do mapa muda com o layout (telas menores empilham): avisa o Leaflet
  window.addEventListener("resize", function () { m.invalidateSize(); });
  setTimeout(function () { m.invalidateSize(); m.fitBounds(MAPA.limites, paddingMapa()); }, 0);

  el("zoom-mais").addEventListener("click", function () { m.zoomIn(); });
  el("zoom-menos").addEventListener("click", function () { m.zoomOut(); });
  var zc = el("zoom-centro");
  if (zc) zc.addEventListener("click", function () { m.flyToBounds(MAPA.limites, { duration: 0.5 }); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-camada]"), function (bt) {
    bt.addEventListener("click", function () { MAPA.camada = bt.getAttribute("data-camada"); renderizar(estado.aba); });
  });
}

/** Centro de cada município = média das coordenadas dos seus sinistros (sem posições fixas no código). */
function calcularCentros() {
  var n = DADOS.meta.dicionarios.municipio.length, soma = [];
  for (var i = 0; i < n; i++) soma.push({ lat: 0, lon: 0, n: 0 });
  for (var k = 0; k < DADOS.sinistros.n; k++) {
    var la = SC.lat[k], lo = SC.lon[k], mu = SC.municipio[k];
    if (la === null || lo === null || mu === null || !soma[mu]) continue;
    soma[mu].lat += la; soma[mu].lon += lo; soma[mu].n++;
  }
  return soma.map(function (s) { return s.n ? [s.lat / s.n, s.lon / s.n] : null; });
}

/**
 * Redesenha o mapa. S = índices filtrados. extra: {ranking (aba priorização)}
 */
function atualizarMapa(S, f, extra) {
  if (!MAPA.mapa) return;
  extra = extra || {};
  var calor = MAPA.camada === "calor";
  Array.prototype.forEach.call(document.querySelectorAll("[data-camada]"), function (bt) {
    bt.setAttribute("aria-pressed", String(bt.getAttribute("data-camada") === MAPA.camada));
  });
  MAPA.pontos.clearLayers();
  if (MAPA.calor) { MAPA.mapa.removeLayer(MAPA.calor); MAPA.calor = null; }

  var noMapa = 0, semCoord = 0, pts = [], fatais = [], comuns = [];
  for (var k = 0; k < S.length; k++) {
    var i = S[k];
    if (SC.lat[i] === null || SC.lon[i] === null) { semCoord++; continue; }
    noMapa++;
    if (calor) pts.push([SC.lat[i], SC.lon[i], f.so_fatais ? Math.max(1, SC.n_obitos[i]) : 1]);
    else if (SC.fatal[i] === 1) fatais.push(i); else comuns.push(i);
  }

  if (calor && window.L.heatLayer) {
    MAPA.calor = L.heatLayer(pts, {
      radius: 22, blur: 18, minOpacity: 0.25, maxZoom: 13,
      max: Math.max(1, pts.length / 80),
      gradient: { 0.2: "rgba(224,160,64,.35)", 0.45: "#e0a040", 0.7: "#ef6b61", 1.0: "#c9372c" }
    }).addTo(MAPA.mapa);
  } else if (!calor) {
    // não fatais primeiro (pequenos, azuis), fatais por cima (maiores, vermelhos com brilho)
    var r = MAPA.renderer;
    MAPA.pontos.addLayer(new CamadaPontos(comuns));
    fatais.forEach(function (i) {
      L.circleMarker([SC.lat[i], SC.lon[i]], { renderer: r, radius: 5, stroke: false, fillColor: COR.vermelho, fillOpacity: 0.14, interactive: false }).addTo(MAPA.pontos);
      L.circleMarker([SC.lat[i], SC.lon[i]], { renderer: r, radius: 3, color: "rgba(16,22,31,.85)", weight: 1, fillColor: COR.vermelho, fillOpacity: 1 })
        .bindTooltip(dicaSinistro(i), { className: "dica", direction: "top", offset: [0, -4] })
        .addTo(MAPA.pontos);
    });
  }

  desenharMarcas(f, extra);

  // contagem e avisos (I17)
  var p = periodoDe(f), msg = "<b>" + fmtNum(noMapa) + "</b> sinistros no mapa · <b>" + fmtNum(semCoord) + "</b> sem coordenada";
  if (p[0] <= 2025 && p[1] >= 2025) msg += ' · <span class="alerta">Em 2025, 41% dos sinistros não têm coordenada: o mapa mostra só parte deles.</span>';
  if (!S.length) msg = "Nenhum sinistro com estes filtros";
  var contagem = el("mapa-contagem");
  if (contagem) { contagem.innerHTML = msg; contagem.title = contagem.textContent; }

  // enquadramento ao trocar de município
  if (MAPA.ultimoMun !== f.municipio) {
    MAPA.ultimoMun = f.municipio;
    var c = f.municipio !== null ? MAPA.centros[f.municipio] : null;
    if (c) MAPA.mapa.flyTo(c, 12, { duration: 0.6 });
    else MAPA.mapa.flyToBounds(MAPA.limites, Object.assign(paddingMapa(), { duration: 0.6 }));
  }
}

function dicaSinistro(i) {
  var partes = [
    "<b>" + esc(decodificar("municipio", SC.municipio[i])) + "</b> · " + String(SC.mes[i]).padStart(2, "0") + "/" + SC.ano[i],
    esc(decodificar("tipo_sinistro", SC.tipo_sinistro[i])) + " · " + esc(decodificar("tipo_via", SC.tipo_via[i])),
    SC.n_obitos[i] + (SC.n_obitos[i] === 1 ? " óbito" : " óbitos") + (SC.hora[i] !== null ? " · " + SC.hora[i] + "h" : "")
  ];
  return partes.join("<br>");
}

/** Camada leve em canvas para muitos pontos não fatais (dezenas de milhares) sem criar um objeto por ponto. */
var CamadaPontos = window.L ? L.Layer.extend({
  initialize: function (indices) { this._idx = indices; },
  onAdd: function (map) {
    this._map = map;
    this._c = L.DomUtil.create("canvas", "leaflet-zoom-hide");
    this._c.style.pointerEvents = "none";
    map.getPane("comuns").appendChild(this._c);
    map.on("moveend zoomend resize", this._desenhar, this);
    this._desenhar();
  },
  onRemove: function (map) {
    map.off("moveend zoomend resize", this._desenhar, this);
    L.DomUtil.remove(this._c);
  },
  _desenhar: function () {
    var map = this._map, tam = map.getSize(), dpr = window.devicePixelRatio || 1, c = this._c;
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    c.width = tam.x * dpr; c.height = tam.y * dpr; c.style.width = tam.x + "px"; c.style.height = tam.y + "px";
    var ctx = c.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "rgba(65, 123, 227, 0.55)";
    var r = map.getZoom() >= 13 ? 3 : 2.2;
    for (var k = 0; k < this._idx.length; k++) {
      var i = this._idx[k];
      var p = map.latLngToContainerPoint([SC.lat[i], SC.lon[i]]);
      if (p.x < -4 || p.y < -4 || p.x > tam.x + 4 || p.y > tam.y + 4) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
    }
  }
}) : null;

/** Município selecionado (halo + ponto + rótulo) e, na Priorização, os 5 primeiros do ranking numerados. */
function desenharMarcas(f, extra) {
  MAPA.marcas.clearLayers();
  var centros = MAPA.centros;
  if (extra.ranking && extra.ranking.length) {
    extra.ranking.slice(0, 5).forEach(function (it) {
      var c = centros[it.municipio];
      if (!c) return;
      var cor = it.score >= 70 ? COR.vermelho : COR.ambar;
      L.circleMarker(c, { radius: 26, stroke: false, fillColor: cor, fillOpacity: 0.22, interactive: false }).addTo(MAPA.marcas);
      L.marker(c, { icon: L.divIcon({ className: "", html: '<div class="marcador-rank" style="background:' + cor + '">' + it.posicao + "</div>", iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false })
        .bindTooltip(esc(decodificar("municipio", it.municipio)) + " · score " + it.score, { className: "rotulo-mun", direction: "right", offset: [12, 0], permanent: it.municipio === f.municipio || extra.ranking.length <= 5 || it.posicao <= 5 })
        .addTo(MAPA.marcas);
    });
    return;
  }
  if (f.municipio !== null && centros[f.municipio]) {
    var c = centros[f.municipio];
    L.circleMarker(c, { radius: 30, stroke: false, fillColor: COR.azul, fillOpacity: 0.18, interactive: false }).addTo(MAPA.marcas);
    L.circleMarker(c, { radius: 6, color: "rgba(16,22,31,.8)", weight: 3, fillColor: COR.azulClaro, fillOpacity: 1, interactive: false })
      .bindTooltip(esc(decodificar("municipio", f.municipio)), { permanent: true, className: "rotulo-mun", direction: "right", offset: [12, 0] })
      .addTo(MAPA.marcas);
  }
}

/** Folga do enquadramento para os chips (topo) e o rodapé de vidro sobre o mapa. */
function paddingMapa() {
  return window.innerWidth > 1080 ? { paddingTopLeft: [40, 110], paddingBottomRight: [40, 190] } : { padding: [24, 150] };
}
