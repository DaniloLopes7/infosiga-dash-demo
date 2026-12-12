/* app.js — FRONT
 * Estado único, filtros, URL e renderização das abas (AGENTS.md §5).
 */
"use strict";

var ESTADO_PADRAO = Object.freeze({
  aba: "panorama",
  filtros: Object.freeze({
    municipio: null, ano: null, ano_inicio: 2019, ano_fim: 2025, incluir_notificacoes: true,
    gravidade_vitima: "fatal",
    turno: null, mes: null, temporada: "todas", tipo_dia: "todos", tipo_via: null, tipo_sinistro: null, envolvido: "todos", so_fatais: false
  })
});

function copiarPadrao() { return { aba: ESTADO_PADRAO.aba, filtros: Object.assign({}, ESTADO_PADRAO.filtros) }; }
var estado = copiarPadrao();
var ABAS = ["panorama", "mapa", "priorizacao", "sobre"];
var listaRankingAberta = { periodos: false, perfis: false };
var municipiosExpandidos = false;

// ---------- URL ----------
var CHAVES_INT = ["municipio", "ano", "ano_inicio", "ano_fim", "turno", "mes", "tipo_via", "tipo_sinistro"];
var CHAVES_TXT = { gravidade_vitima: ["fatal", "fatal_grave"], temporada: ["todas", "verao", "resto"], tipo_dia: ["todos", "util", "fds"], envolvido: ["todos", "moto", "pedestre", "bicicleta", "pesado"] };
var CHAVES_BOOL = ["incluir_notificacoes", "so_fatais"];

function lerUrl() {
  var q = new URLSearchParams(location.search);
  if (ABAS.indexOf(q.get("aba")) >= 0) estado.aba = q.get("aba");
  CHAVES_INT.forEach(function (k) { if (q.has(k)) { var v = parseInt(q.get(k), 10); if (!isNaN(v)) estado.filtros[k] = v; } });
  Object.keys(CHAVES_TXT).forEach(function (k) { if (CHAVES_TXT[k].indexOf(q.get(k)) >= 0) estado.filtros[k] = q.get(k); });
  CHAVES_BOOL.forEach(function (k) { if (q.has(k)) estado.filtros[k] = q.get(k) === "1" || q.get(k) === "true"; });
  var nMun = DADOS.meta.dicionarios.municipio.length;
  if (estado.filtros.municipio !== null && (estado.filtros.municipio < 0 || estado.filtros.municipio >= nMun)) estado.filtros.municipio = null;
}

function gravarUrl() {
  var q = new URLSearchParams(location.search), f = estado.filtros, p = ESTADO_PADRAO.filtros;
  ["aba"].concat(CHAVES_INT, Object.keys(CHAVES_TXT), CHAVES_BOOL).forEach(function (k) { q.delete(k); });
  if (estado.aba !== ESTADO_PADRAO.aba) q.set("aba", estado.aba);
  Object.keys(p).forEach(function (k) {
    if (f[k] === p[k] || f[k] === null) return;
    q.set(k, typeof f[k] === "boolean" ? (f[k] ? "1" : "0") : String(f[k]));
  });
  var s = q.toString();
  try {
    history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash);
  } catch (e) {
    // Alguns navegadores bloqueiam replaceState em file:// (origem opaca); os filtros seguem funcionando sem atualizar a URL.
  }
}

// ---------- montagem dos controles ----------
function opcoes(sel, lista, todos) {
  sel.innerHTML = (todos ? '<option value="">' + esc(todos) + "</option>" : "") +
    lista.map(function (o) { return '<option value="' + esc(o.v) + '">' + esc(o.t) + "</option>"; }).join("");
}
function dicOpcoes(campo, semND) {
  var nd = IDX.nd[campo];
  return DADOS.meta.dicionarios[campo].map(function (d, i) { return { v: i, t: d.rotulo }; }).filter(function (o) { return !semND || o.v !== nd; });
}

function montarControles() {
  opcoes(el("f-municipio"), dicOpcoes("municipio"), "RMBS · todos os municípios");
  var anos = DADOS.meta.anos || [];
  var fim = DADOS.meta.cobertura && DADOS.meta.cobertura.fim ? DADOS.meta.cobertura.fim.split("-") : ["2026", "10"];
  var mesFim = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][parseInt(fim[1], 10) - 1];
  var listaAno = [
    { v: "2019-2025", t: "2019–2025 (anos completos)" },
    { v: "2019-" + anos[anos.length - 1], t: "2019–" + anos[anos.length - 1] + " (até " + mesFim + "/" + fim[0] + ")" },
    { v: anos[0] + "-" + anos[anos.length - 1], t: anos[0] + "–" + anos[anos.length - 1] + " (só óbitos)" }
  ].concat(anos.slice().reverse().map(function (a) { return { v: String(a), t: String(a) + (a === (DADOS.meta.cobertura || {}).ano_incompleto ? " (até " + mesFim + ")" : "") }; }));
  opcoes(el("f-ano"), listaAno);
  opcoes(el("f-turno"), dicOpcoes("turno", true), "Todos");
  opcoes(el("f-mes"), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return { v: m, t: nomeMes(m) }; }), "Todos");
  opcoes(el("f-tipo-via"), dicOpcoes("tipo_via", true), "Todas");
  opcoes(el("f-tipo-sinistro"), dicOpcoes("tipo_sinistro", true), "Todos");

  function intOuNull(v) { return v === "" ? null : parseInt(v, 10); }
  function ligar(id, fn) { el(id).addEventListener("change", function (e) { fn(e.target); mudouFiltro(); }); }
  ligar("f-municipio", function (t) { estado.filtros.municipio = intOuNull(t.value); });
  ligar("f-ano", function (t) {
    var v = t.value;
    if (v.indexOf("-") > 0) { var p = v.split("-"); estado.filtros.ano = null; estado.filtros.ano_inicio = +p[0]; estado.filtros.ano_fim = +p[1]; }
    else estado.filtros.ano = +v;
  });
  ligar("f-notificacoes", function (t) { estado.filtros.incluir_notificacoes = t.checked; });
  ligar("f-gravidade-vitima", function (t) { estado.filtros.gravidade_vitima = t.value; });
  ligar("f-turno", function (t) { estado.filtros.turno = intOuNull(t.value); });
  ligar("f-mes", function (t) { estado.filtros.mes = intOuNull(t.value); });
  ligar("f-temporada", function (t) { estado.filtros.temporada = t.value; });
  ligar("f-tipo-dia", function (t) { estado.filtros.tipo_dia = t.value; });
  ligar("f-tipo-via", function (t) { estado.filtros.tipo_via = intOuNull(t.value); });
  ligar("f-tipo-sinistro", function (t) { estado.filtros.tipo_sinistro = intOuNull(t.value); });
  ligar("f-envolvido", function (t) { estado.filtros.envolvido = t.value; });
  ligar("f-so-fatais", function (t) { estado.filtros.so_fatais = t.checked; });
  // leva os filtros globais atuais para o gerador de boletins
  el("link-boletim").addEventListener("click", function () {
    var f = estado.filtros, q = new URLSearchParams();
    ["municipio", "ano", "ano_inicio", "ano_fim", "tipo_via"].forEach(function (k) { if (f[k] !== null) q.set(k, f[k]); });
    if (f.ano !== null) { q.delete("ano_inicio"); q.delete("ano_fim"); }
    q.set("incluir_notificacoes", f.incluir_notificacoes ? "1" : "0");
    q.set("gravidade_vitima", f.gravidade_vitima);
    this.href = "boletim.html?" + q.toString();
  });
  el("f-limpar").addEventListener("click", function () {
    var aba = estado.aba; estado = copiarPadrao(); estado.aba = aba; mudouFiltro();
  });
  var btMun = el("mun-ver-todos");
  if (btMun) btMun.addEventListener("click", function () {
    municipiosExpandidos = !municipiosExpandidos; renderizar(estado.aba);
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-aba]"), function (bt) {
    bt.addEventListener("click", function () { estado.aba = bt.getAttribute("data-aba"); mudouFiltro(); });
  });
}

/** Coloca nos controles os valores do estado. */
function sincronizarControles() {
  var f = estado.filtros;
  el("f-municipio").value = f.municipio === null ? "" : String(f.municipio);
  el("f-ano").value = f.ano !== null ? String(f.ano) : f.ano_inicio + "-" + f.ano_fim;
  if (el("f-ano").selectedIndex < 0) el("f-ano").selectedIndex = 0;
  el("f-notificacoes").checked = f.incluir_notificacoes;
  el("f-gravidade-vitima").value = f.gravidade_vitima;
  el("f-turno").value = f.turno === null ? "" : String(f.turno);
  el("f-mes").value = f.mes === null ? "" : String(f.mes);
  el("f-temporada").value = f.temporada;
  el("f-tipo-dia").value = f.tipo_dia;
  el("f-tipo-via").value = f.tipo_via === null ? "" : String(f.tipo_via);
  el("f-tipo-sinistro").value = f.tipo_sinistro === null ? "" : String(f.tipo_sinistro);
  el("f-envolvido").value = f.envolvido;
  el("f-so-fatais").checked = f.so_fatais;
  var nAtivos = 0;
  ["f-turno", "f-mes", "f-temporada", "f-tipo-dia", "f-tipo-via", "f-tipo-sinistro", "f-envolvido"].forEach(function (id) {
    var s = el(id), ativo = s.selectedIndex > 0;
    s.classList.toggle("ativo", ativo); if (ativo) nAtivos++;
  });
  if (f.so_fatais) nAtivos++;
  el("mapa-n-filtros").textContent = nAtivos ? nAtivos + (nAtivos === 1 ? " ativo" : " ativos") : "";
}

function mudouFiltro() {
  gravarUrl();
  renderizar(estado.aba);
}

// ---------- renderização ----------
function renderizar(aba) {
  sincronizarControles();
  document.body.setAttribute("data-aba", aba);
  ABAS.forEach(function (a) { el("aba-" + a).hidden = a !== aba; });
  Array.prototype.forEach.call(document.querySelectorAll("[data-aba]"), function (bt) {
    if (bt.getAttribute("data-aba") === aba) bt.setAttribute("aria-current", "page"); else bt.removeAttribute("aria-current");
  });
  var f = estado.filtros;
  var rotP = rotuloPeriodo(f);
  var contexto = (f.municipio !== null ? decodificar("municipio", f.municipio) : "RMBS") + " · " + rotP;
  Array.prototype.forEach.call(document.querySelectorAll("[data-rot-periodo]"), function (n) { n.textContent = rotP; });
  Array.prototype.forEach.call(document.querySelectorAll("[data-rot-filtro]"), function (n) { n.textContent = contexto; });
  if (el("mapa-contexto")) el("mapa-contexto").textContent = contexto;
  el("aviso-pre-2019").hidden = periodoDe(f)[0] >= 2019;

  var r = aplicarFiltros(estado);
  renderMapaVidro(r.S, r.V);
  var extra = {};
  if (aba === "panorama") renderPanorama(r.S, r.V);
  else if (aba === "mapa") renderMapa(r.S, r.V);
  else if (aba === "priorizacao") extra.ranking = renderPriorizacao();
  else renderSobre();
  atualizarMapa(r.S, f, extra);
}

// ===================== PANORAMA =====================
function renderPanorama(S, V) {
  var f = estado.filtros;
  var ind = calcularIndicadores(S, V, f);
  var ins = calcularInsights(S, V, f);

  // KPIs (contadores segmentados)
  function kpi(id, valor, variacao) {
    var c = el(id);
    if (!c) return;
    var n = c.querySelector(".n");
    if (n) n.textContent = valor;
    var vv = c.querySelector(".v");
    if (!vv) return;
    if (variacao === null || variacao === undefined) { vv.textContent = ""; vv.className = "v"; return; }
    vv.textContent = fmtVar(variacao);
    vv.className = "v " + (variacao > 0 ? "sobe" : (variacao < 0 ? "cai" : ""));
  }
  var va = ind.variacao_ano || {};
  kpi("card-sinistros", ind.valido_sinistros ? fmtNum(ind.total_sinistros) : "—", va.sinistros);
  kpi("card-obitos", fmtNum(ind.total_obitos), va.obitos);
  kpi("card-pct-fatais", ind.pct_fatais === null ? "—" : fmtPct(ind.pct_fatais), null);
  kpi("card-letalidade", ind.letalidade === null ? "—" : fmtDec(ind.letalidade), va.letalidade);
  renderStatusMunicipios(S);
  var notas = [];
  if (!ind.valido_sinistros) notas.push("Antes de 2019 só há registros fatais: sinistros, % fatais e letalidade aparecem como “—”.");
  if (ind.nota_variacao) notas.push("Variação " + ind.nota_variacao + ".");
  if (ind.letalidade !== null) notas.push("Letalidade = óbitos por 100 sinistros · base: " + (f.incluir_notificacoes ? "com notificações" : "sem notificações") + ".");
  if (ind.obitos_100mil !== null) notas.push(fmtDec(ind.obitos_100mil) + " óbitos por 100 mil hab./ano.");
  el("kpi-nota").textContent = notas.join(" ");

  // Destaques
  var fr = gerarDestaques(ins, f, "panorama"), rp = riscoMotoAuto(V);
  if (rp && fr.length > 1) fr.splice(1, 0, "Comparada ao automóvel, a moto é muito mais perigosa: morrem <b>" + fmtDec(rp.moto) + " a cada 100 motociclistas</b> envolvidos em sinistros, contra " + fmtDec(rp.auto) + " a cada 100 ocupantes de automóvel (<b>" + fmtDec(rp.razao) + "× mais</b>).");
  el("destaques").innerHTML = fr.map(function (t) { return "<li>" + t + "</li>"; }).join("");

  // Óbitos por município (I08) — cartões selecionáveis em grade
  var todos = filtrarSinistros(Object.assign({}, f, { municipio: null }));
  var grupos = agruparPor(todos, "municipio");
  var porMun = DADOS.meta.dicionarios.municipio.map(function (m, ix) {
    var g = grupos.filter(function (x) { return x.idx === ix; })[0] || { obitos: 0, sinistros: 0 };
    return { idx: ix, rotulo: m.rotulo, obitos: g.obitos, pop: m.populacao };
  }).sort(function (a, b) { return b.obitos - a.obitos; });
  var maxOb = porMun.length ? porMun[0].obitos : 0;
  var nAnos = periodoDe(f)[1] - periodoDe(f)[0] + 1;
  var totOb = porMun.reduce(function (s, x) { return s + x.obitos; }, 0);
  var anos = DADOS.meta.anos, indiceAno = {};
  anos.forEach(function (a, k) { indiceAno[a] = k; });
  var Sfull = filtrarSinistros(Object.assign({}, f, { municipio: null }), { ignorarAno: true });
  var series = {};
  Sfull.forEach(function (i) {
    var m = SC.municipio[i]; if (m === null) return;
    if (!series[m]) { series[m] = []; for (var k = 0; k < anos.length; k++) series[m].push(0); }
    var k = indiceAno[SC.ano[i]];
    if (k !== undefined) series[m][k] += SC.n_obitos[i];
  });
  var mostrar = municipiosExpandidos ? porMun : porMun.slice(0, 4);
  el("graf-obitos-municipio").innerHTML = mostrar.map(function (x) {
    var taxa = x.pop ? x.obitos / nAnos / x.pop * 100000 : null;
    var pctOb = totOb ? x.obitos / totOb * 100 : 0;
    return '<button type="button" class="cartao-mun" data-mun="' + x.idx + '" aria-pressed="' + (f.municipio === x.idx) + '"' + (taxa !== null ? ' title="' + fmtDec(taxa) + ' óbitos por 100 mil hab./ano"' : "") + ">" +
      '<span class="l1"><span class="nome">' + esc(x.rotulo) + '</span><span class="num">' + fmtNum(x.obitos) + "</span></span>" +
      '<span class="mini"><canvas width="300" height="146" data-serie="' + x.idx + '"></canvas></span>' +
      '<span class="l3"><span class="st"><i style="background:' + corSeveridade(x.obitos, maxOb) + '"></i>' + (taxa !== null ? fmtDec(taxa) + "/100 mil" : "sem pop.") + "</span>" +
      '<span class="tag">' + fmtPct(pctOb) + " dos óbitos</span></span></button>";
  }).join("");
  Array.prototype.forEach.call(el("graf-obitos-municipio").querySelectorAll("[data-mun]"), function (bt) {
    bt.addEventListener("click", function () {
      var novo = +bt.getAttribute("data-mun");
      estado.filtros.municipio = estado.filtros.municipio === novo ? null : novo;
      mudouFiltro();
    });
  });
  Array.prototype.forEach.call(el("graf-obitos-municipio").querySelectorAll("canvas[data-serie]"), function (cv) {
    desenharSparkline(cv, series[+cv.getAttribute("data-serie")] || []);
  });
  var btTodos = el("mun-ver-todos");
  if (btTodos) btTodos.textContent = municipiosExpandidos ? "Ver menos" : "Ver todos";

  renderEvolucao(f);
  renderModoVitima(V, f);
  renderLetalidadeMunicipio(todos);
  renderTipoVia(S, ins);
  renderFaixaEtaria(V, f);
  renderSexo(V, f);
  renderAdministracao(S);
}

/** I07: óbitos por ano (2015–2026) + série de motociclistas. Aplica município e notificações; destaca o período escolhido. */
function renderEvolucao(f) {
  var anos = DADOS.meta.anos;
  var S = filtrarSinistros(f, { ignorarAno: true });
  var V = filtrarVitimas(f, { ignorarAno: true });
  var porAno = {}, moto = {};
  anos.forEach(function (a) { porAno[a] = 0; moto[a] = 0; });
  S.forEach(function (i) { porAno[SC.ano[i]] = (porAno[SC.ano[i]] || 0) + SC.n_obitos[i]; });
  V.forEach(function (i) { if (VC.gravidade[i] === IDX.fatal && VC.modo_vitima[i] === IDX.moto) moto[VC.ano[i]] = (moto[VC.ano[i]] || 0) + VC.n[i]; });
  var per = periodoDe(f), inc = (DADOS.meta.cobertura || {}).ano_incompleto;
  var total = 0, totalMoto = 0;
  anos.forEach(function (a) { if (a >= per[0] && a <= per[1]) { total += porAno[a]; totalMoto += moto[a]; } });
  el("evol-total").textContent = fmtNum(total);
  el("evol-unid").textContent = "óbitos";
  el("evol-sub").textContent = (f.municipio !== null ? decodificar("municipio", f.municipio) : "RMBS") + " · " + rotuloPeriodo(f) + " · " + fmtNum(totalMoto) + " motociclistas";

  // variação: último ano completo do período vs. anterior
  var alvo = f.ano !== null ? f.ano : Math.min(per[1], inc ? inc - 1 : per[1]);
  var v = el("evol-var");
  if (alvo > anos[0] && porAno[alvo - 1] && alvo !== inc) {
    var d = (porAno[alvo] - porAno[alvo - 1]) / porAno[alvo - 1] * 100;
    v.textContent = fmtVar(d); v.className = "var" + (d < 0 ? " cai" : ""); v.title = alvo + " vs. " + (alvo - 1);
  } else { v.textContent = ""; v.className = "var"; }

  // linha de óbitos + linha de motociclistas
  var W = 340, H = 120, padX = 8, padY = 14, n = anos.length;
  var maxAll = Math.max(Math.max.apply(null, anos.map(function (a) { return porAno[a]; })),
    Math.max.apply(null, anos.map(function (a) { return moto[a]; }))) || 1;
  function X(k) { return padX + k * (W - 2 * padX) / (n - 1); }
  function Y(val) { return H - padY - val / maxAll * (H - 2 * padY); }
  var ptsOb = anos.map(function (a, k) { return X(k).toFixed(1) + "," + Y(porAno[a]).toFixed(1); });
  var ptsMoto = anos.map(function (a, k) { return X(k).toFixed(1) + "," + Y(moto[a]).toFixed(1); });
  var i0 = anos.indexOf(per[0]), i1 = anos.indexOf(per[1]), faixa = "";
  if (i0 >= 0 && i1 >= 0) {
    var x0 = X(i0) - 2, x1 = X(i1) + 2;
    faixa = '<rect x="' + x0.toFixed(1) + '" y="' + padY + '" width="' + (x1 - x0).toFixed(1) + '" height="' + (H - 2 * padY) + '" fill="rgba(236,236,238,.05)" rx="4"/>';
  }
  var incIdx = anos.indexOf(inc), obLinha, tracejado = "";
  if (incIdx > 0) {
    obLinha = ptsOb.slice(0, incIdx).join(" ");
    tracejado = '<polyline points="' + ptsOb.slice(incIdx - 1, incIdx + 1).join(" ") + '" fill="none" stroke="' + COR.azulClaro + '" stroke-width="2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>';
  } else { obLinha = ptsOb.join(" "); }
  el("graf-evolucao-anual").innerHTML = '<svg class="linha-svg" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Óbitos por ano de ' + anos[0] + " a " + anos[n - 1] + '">' +
    faixa +
    '<polyline points="' + obLinha + '" fill="none" stroke="' + COR.azulClaro + '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>' +
    tracejado +
    '<polyline points="' + ptsMoto.join(" ") + '" fill="none" stroke="' + COR.ambar + '" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>' +
    '<text x="' + padX + '" y="' + (H - 2) + '" fill="#8e9097" font-size="9">' + anos[0] + "</text>" +
    '<text x="' + (W - 2) + '" y="' + (H - 2) + '" fill="#8e9097" font-size="9" text-anchor="end">' + anos[n - 1] + "</text>" +
    "</svg>" +
    '<div class="leg"><span><i style="border-color:' + COR.azulClaro + '"></i>óbitos</span><span><i class="ambar"></i>motociclistas</span>' + (inc ? '<span><i class="trac"></i>' + inc + " até out.</span>" : "") + "</div>";
}

/** Desenha o mini gráfico de óbitos por ano de um município. */
function desenharSparkline(cv, vals) {
  if (!cv || !vals.length) return;
  var w = cv.width, h = cv.height, pad = 8, ctx = cv.getContext && cv.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  var max = Math.max.apply(null, vals.concat([1]));
  var n = vals.length;
  function x(k) { return n === 1 ? w / 2 : pad + k * (w - 2 * pad) / (n - 1); }
  function y(v) { return h - pad - v / max * (h - 2 * pad); }
  ctx.beginPath();
  ctx.moveTo(x(0), h - pad);
  vals.forEach(function (v, k) { ctx.lineTo(x(k), y(v)); });
  ctx.lineTo(x(n - 1), h - pad);
  ctx.closePath();
  ctx.fillStyle = "rgba(127,166,240,.14)";
  ctx.fill();
  ctx.beginPath();
  vals.forEach(function (v, k) { if (k) ctx.lineTo(x(k), y(v)); else ctx.moveTo(x(k), y(v)); });
  ctx.lineWidth = 2; ctx.strokeStyle = COR.azulClaro; ctx.lineJoin = "round"; ctx.stroke();
}

/** Contadores "Municípios críticos" e "Em atenção" (letalidade vs. média do filtro). */
function renderStatusMunicipios(S) {
  var nc = el("n-criticos"), na = el("n-atencao");
  if (!nc && !na) return;
  if (periodoDe(estado.filtros)[0] < 2019) { if (nc) nc.textContent = "—"; if (na) na.textContent = "—"; return; }
  var media = S.length ? somar(S, "n_obitos") / S.length * 100 : 0;
  var crit = 0, aten = 0;
  letalidadePor(S, "municipio").forEach(function (g) {
    if (g.sinistros < 30 || media === 0) return;
    if (g.letalidade >= media * 1.5) crit++;
    else if (g.letalidade > media) aten++;
  });
  if (nc) nc.textContent = fmtNum(crit);
  if (na) na.textContent = fmtNum(aten);
}

/** Óbitos a cada 100 pessoas envolvidas, por meio de transporte (todas as gravidades).
 *  Responde "quem corre mais risco de morrer"; diferente da letalidade, que é por sinistro.
 *  Só devolve a comparação moto × automóvel com ao menos 300 envolvidos em cada grupo. */
function riscoMotoAuto(V) {
  var env = {}, ob = {};
  V.forEach(function (i) {
    var m = VC.modo_vitima[i];
    env[m] = (env[m] || 0) + VC.n[i];
    if (VC.gravidade[i] === IDX.fatal) ob[m] = (ob[m] || 0) + VC.n[i];
  });
  function taxa(m) { return env[m] >= 300 ? (ob[m] || 0) / env[m] * 100 : null; }
  var mo = taxa(IDX.moto), au = taxa(IDX.automovel);
  if (mo === null || au === null || !au) return null;
  return { moto: mo, auto: au, razao: mo / au, ped: taxa(IDX.pedestre) };
}

/** I01–I03: óbitos (ou óbitos + graves) por meio de transporte. */
function renderModoVitima(V, f) {
  var gravs = gravidadesBase(f);
  el("tit-modo").textContent = f.gravidade_vitima === "fatal_grave" ? "Vítimas fatais e graves por meio de transporte" : "Vítimas fatais por meio de transporte";
  var r = vitimasPor(V, "modo_vitima", gravs);
  if (!r.total) { el("graf-modo-vitima").innerHTML = vazio("Nenhuma vítima com estes filtros. Notificações não têm dados de vítimas."); return; }
  var nd = IDX.nd.modo_vitima;
  var itens = Object.keys(r.mapa).map(Number).map(function (ix) {
    return { ix: ix, rotulo: decodificar("modo_vitima", ix), n: r.mapa[ix], cinza: ix === nd };
  }).sort(function (a, b) { return (a.cinza - b.cinza) || (b.n - a.n); });
  var max = Math.max.apply(null, itens.map(function (x) { return x.n; }));
  el("graf-modo-vitima").innerHTML = barrasHorizontais(itens.map(function (x) {
    var p = x.n / r.total * 100;
    return { rotulo: x.rotulo, valor: x.n, texto: fmtDec(p, 0) + "%", cinza: x.cinza, dica: fmtNum(x.n) + " pessoas (" + fmtPct(p) + ")" };
  }), { max: max }) + (f.gravidade_vitima === "fatal_grave" ? '<p class="nota">Cuidado com ciclistas nesta base: no Infosiga, feridos de bicicleta quase nunca são registrados como ciclistas (só os mortos). A parcela de ciclistas aparece menor do que é na realidade.</p>' : "");
}

/** I09: letalidade por município, sem "Não informado". */
function renderLetalidadeMunicipio(S) {
  var f = estado.filtros;
  if (periodoDe(f)[0] < 2019) { el("graf-letalidade-municipio").innerHTML = vazio("Letalidade só a partir de 2019 (antes não há sinistros não fatais)."); return; }
  var l = letalidadePor(S, "municipio").filter(function (g) { return g.sinistros > 0; }).sort(function (a, b) { return b.letalidade - a.letalidade; });
  var max = l.length ? l[0].letalidade : 0;
  el("graf-letalidade-municipio").innerHTML = barrasHorizontais(l.map(function (g) {
    var sel = f.municipio === g.idx;
    return { rotulo: decodificar("municipio", g.idx), valor: g.letalidade, texto: fmtDec(g.letalidade), cor: sel ? COR.azulClaro : corSeveridade(g.letalidade, max), dica: fmtNum(g.obitos) + " óbitos em " + fmtNum(g.sinistros) + " sinistros" + (g.sinistros < 30 ? " (poucos casos)" : "") };
  }));
}

/** I06: rodovia × urbana. */
function renderTipoVia(S, ins) {
  var f = estado.filtros;
  if (periodoDe(f)[0] < 2019) { el("graf-tipo-via").innerHTML = vazio("Letalidade só a partir de 2019."); return; }
  var l = letalidadePor(S, "tipo_via");
  if (!l.length) { el("graf-tipo-via").innerHTML = vazio(); return; }
  var max = Math.max.apply(null, l.map(function (g) { return g.letalidade || 0; }));
  var html = '<div class="comp-via"><div class="barras">' + barrasHorizontais(l.map(function (g) {
    return { rotulo: decodificar("tipo_via", g.idx), valor: g.letalidade, texto: fmtDec(g.letalidade), cor: g.idx === IDX.rodovia ? COR.vermelho : COR.azul, dica: fmtNum(g.obitos) + " óbitos em " + fmtNum(g.sinistros) + " sinistros" };
  }), { max: max }) + "</div>";
  var i6 = ins.I06;
  if (i6 && i6.razao) {
    html += '<div class="razao">Rodovia é <b>' + fmtDec(i6.razao) + "×</b> mais letal. Tem " + fmtPct(i6.pct_sinistros_rodovia) + " dos sinistros e " + fmtPct(i6.pct_obitos_rodovia) + " dos óbitos.</div>";
  }
  if (l.excluidos) html += '<p class="nota">' + fmtNum(l.excluidos) + " registros sem informação de via foram excluídos da taxa.</p>";
  el("graf-tipo-via").innerHTML = html + "</div>";
}

/** I04: perfil por faixa etária, empilhado por modo. */
function renderFaixaEtaria(V, f) {
  var gravs = gravidadesBase(f);
  el("rot-faixa-base").textContent = f.gravidade_vitima === "fatal_grave" ? "óbitos + graves" : "óbitos";
  var faixas = DADOS.meta.dicionarios.faixa_etaria, modos = DADOS.meta.dicionarios.modo_vitima;
  var m = {}, tot = {}, totalGeral = 0;
  V.forEach(function (i) {
    if (gravs.indexOf(VC.gravidade[i]) < 0) return;
    var fx = VC.faixa_etaria[i], md = VC.modo_vitima[i];
    m[fx + "|" + md] = (m[fx + "|" + md] || 0) + VC.n[i];
    tot[fx] = (tot[fx] || 0) + VC.n[i]; totalGeral += VC.n[i];
  });
  if (!totalGeral) { el("graf-faixa-etaria").innerHTML = vazio("Nenhuma vítima com estes filtros."); return; }
  var max = Math.max.apply(null, Object.keys(tot).map(function (k) { return tot[k]; }));
  // modos com cor própria: os 4 maiores; o resto vira "Outros"
  var totModo = {};
  Object.keys(m).forEach(function (k) { var md = +k.split("|")[1]; totModo[md] = (totModo[md] || 0) + m[k]; });
  var principais = Object.keys(totModo).map(Number).filter(function (x) { return x !== IDX.nd.modo_vitima; }).sort(function (a, b) { return totModo[b] - totModo[a]; }).slice(0, 4);
  var html = '<div class="empilhadas">';
  faixas.forEach(function (fx, fi) {
    if (!tot[fi]) return;
    var segs = "", resto = tot[fi];
    principais.forEach(function (md, k) {
      var v = m[fi + "|" + md] || 0; resto -= v;
      if (v) segs += '<div style="width:' + (v / max * 100).toFixed(2) + "%;background:" + COR_MODO[k] + '" title="' + esc(modos[md].rotulo) + ": " + fmtNum(v) + '"></div>';
    });
    if (resto > 0) segs += '<div style="width:' + (resto / max * 100).toFixed(2) + '%;background:#4a5466" title="Outros/não informado: ' + fmtNum(resto) + '"></div>';
    html += '<div class="emp-l"><span class="rot-b' + (fi === IDX.nd.faixa_etaria ? " cinza" : "") + '">' + esc(fx.rotulo) + '</span><div class="pilha">' + segs + '</div><span class="v">' + fmtNum(tot[fi]) + "</span></div>";
  });
  html += '</div><div class="leg-cores">' + principais.map(function (md, k) { return '<span><i style="background:' + COR_MODO[k] + '"></i>' + esc(modos[md].rotulo) + "</span>"; }).join("") + '<span><i style="background:#4a5466"></i>Outros</span></div>';
  // I04 — idosos entre pedestres
  var ped = 0, pedIdosos = 0, pedSemIdade = 0;
  V.forEach(function (i) {
    if (VC.gravidade[i] !== IDX.fatal || VC.modo_vitima[i] !== IDX.pedestre) return;
    ped += VC.n[i];
    if (VC.faixa_etaria[i] === IDX.idoso) pedIdosos += VC.n[i];
    if (VC.faixa_etaria[i] === IDX.nd.faixa_etaria) pedSemIdade += VC.n[i];
  });
  if (ped >= 30) html += '<p class="nota"><b style="color:#edf1f7">' + fmtPct(pedIdosos / ped * 100) + "</b> dos pedestres mortos têm 60 anos ou mais (" + fmtNum(pedIdosos) + " de " + fmtNum(ped) + ")" + (pedSemIdade ? "; " + fmtNum(pedSemIdade) + " sem idade informada" : "") + ".</p>";
  el("graf-faixa-etaria").innerHTML = html;
}

/** I05: sexo das vítimas, barra única 100%. */
function renderSexo(V, f) {
  var r = vitimasPor(V, "sexo", gravidadesBase(f));
  if (!r.total) { el("graf-sexo").innerHTML = vazio("Nenhuma vítima com estes filtros."); return; }
  var cores = [COR.azulClaro, COR.ambar, COR.cinza];
  var dic = DADOS.meta.dicionarios.sexo;
  var segs = "", leg = "";
  dic.forEach(function (s, ix) {
    var v = r.mapa[ix] || 0; if (!v) return;
    var p = v / r.total * 100;
    segs += '<div style="width:' + p.toFixed(2) + "%;background:" + cores[ix % 3] + '" title="' + esc(s.rotulo) + ": " + fmtNum(v) + '"></div>';
    leg += '<span><i style="background:' + cores[ix % 3] + '"></i>' + esc(s.rotulo) + " " + fmtPct(p) + "</span>";
  });
  el("graf-sexo").innerHTML = '<div class="barra-100" role="img" aria-label="Distribuição por sexo">' + segs + '</div><div class="leg-cores">' + leg + "</div>";
}

/** I16: administração da via. Contagem inclui "Não informado" (cinza); a taxa não. */
function renderAdministracao(S) {
  var g = agruparPor(S, "administracao").sort(function (a, b) { return b.obitos - a.obitos; });
  if (!g.length) { el("graf-administracao").innerHTML = vazio(); return; }
  var nd = IDX.nd.administracao, totOb = somar(S, "n_obitos"), totS = S.length;
  var max = Math.max.apply(null, g.map(function (x) { return x.obitos; })) || 1;
  var valido = periodoDe(estado.filtros)[0] >= 2019;
  var html = '<div class="tab-adm"><span class="cabc">Administração</span><span class="cabc n">Óbitos</span><span class="cabc n">Letal.</span>';
  g.forEach(function (x) {
    var cinza = x.idx === nd || x.idx === null;
    html += '<span class="nome' + (cinza ? " cinza" : "") + '" title="' + fmtPct(x.sinistros / totS * 100) + " dos sinistros · " + fmtPct(totOb ? x.obitos / totOb * 100 : 0) + ' dos óbitos">' + esc(decodificar("administracao", x.idx)) +
      '<span class="mini"><span style="display:block;height:3px;border-radius:2px;width:' + (x.obitos / max * 100).toFixed(1) + "%;background:" + (cinza ? COR.cinza : COR.vermelho) + '"></span></span></span>' +
      '<span class="n">' + fmtNum(x.obitos) + "</span>" +
      '<span class="n' + (cinza ? " cinza" : "") + '">' + (cinza || !valido ? "—" : fmtDec(x.sinistros ? x.obitos / x.sinistros * 100 : null)) + "</span>";
  });
  html += "</div>";
  var ndG = g.filter(function (x) { return x.idx === nd; })[0];
  if (ndG) html += '<p class="nota">' + fmtNum(ndG.sinistros) + " registros sem informação de administração foram excluídos da taxa. Trate como hipótese a investigar.</p>";
  el("graf-administracao").innerHTML = html;
}

/** Rodapé do mapa: pico de risco (I10) e fatores do modelo de IA. */
function renderMapaVidro(S, V) {
  var ins = calcularInsights(S, V, estado.filtros);
  var picoT = el("pico-titulo"), picoR = el("pico-razao"), picoG = el("pico-grade");
  if (picoT) {
    if (ins.I10) {
      picoT.textContent = DADOS.meta.dicionarios.dia_semana[ins.I10.d].rotulo + " · " + ins.I10.h + "h";
      var totalOb = somar(S, "n_obitos");
      picoR.textContent = fmtNum(ins.I10.v) + " óbitos" + (totalOb ? " · " + fmtPct(ins.I10.v / totalOb * 100) + " do total" : "");
    } else { picoT.textContent = "—"; picoR.textContent = ""; }
  }
  if (picoG) {
    var grade = heatmapHoraDia(S), mx = 0;
    grade.forEach(function (l) { l.forEach(function (v) { if (v > mx) mx = v; }); });
    if (!mx) picoG.innerHTML = '<div class="vazio">Nenhum óbito com hora informada.</div>';
    else {
      var dias = DADOS.meta.dicionarios.dia_semana;
      picoG.innerHTML = '<div style="display:grid;grid-template-columns:18px repeat(24,minmax(0,1fr));gap:2px;align-items:center">' +
        grade.map(function (l, d) {
          return '<span style="font-size:9px;color:#8e9097">' + esc(dias[d].rotulo) + "</span>" + l.map(function (v) {
            return '<div style="height:6px;border-radius:1px;background:' + corCalor(mx ? v / mx : 0) + '" title="' + esc(dias[d].rotulo) + " " + v + (v === 1 ? " óbito" : " óbitos") + '"></div>';
          }).join("");
        }).join("") + "</div>";
    }
  }

  var M = DADOS.modelo || { status: "ausente" };
  var imp = (M.shap_global && M.shap_global.length) ? M.shap_global
    : (M.importancias || []).map(function (x) { return { rotulo: x.rotulo, media_abs: x.importancia }; });
  var auc = null;
  if (M.modelos && M.modelos.length) {
    var m = M.modelos.filter(function (x) { return x.nome === M.modelo_escolhido; })[0] || M.modelos[0];
    if (m && m.metricas && m.metricas.roc_auc) auc = m.metricas.roc_auc.media;
  }
  if (el("fat-auc")) el("fat-auc").textContent = auc !== null ? "ROC-AUC " + fmtDec(auc, 2) : "";
  if (el("fat-v") && el("fat-r")) {
    if (imp.length) { el("fat-v").textContent = fmtDec(imp[0].media_abs, 2); el("fat-r").textContent = imp[0].rotulo; }
    else { el("fat-v").textContent = "—"; el("fat-r").textContent = "modelo indisponível"; }
  }
  if (el("fat-barras")) el("fat-barras").innerHTML = imp.length ? barrasHorizontais(imp.slice(0, 4).map(function (x) {
    return { rotulo: x.rotulo, valor: x.media_abs, texto: fmtDec(x.media_abs, 2), cor: COR.ambar };
  }), { max: imp[0].media_abs || 1 }) : "";
}

// ===================== MAPA =====================
function renderMapa(S, V) {
  var f = estado.filtros;
  var ob = somar(S, "n_obitos"), valido = periodoDe(f)[0] >= 2019;
  el("mapa-kpi-sin").querySelector(".n").textContent = valido ? fmtNum(S.length) : "—";
  el("mapa-kpi-ob").querySelector(".n").textContent = fmtNum(ob);
  el("mapa-kpi-let").querySelector(".n").textContent = valido && S.length ? fmtDec(ob / S.length * 100) : "—";
  el("mapa-kpi-fat").querySelector(".n").textContent = fmtNum(somar(S, "fatal"));

  var ins = calcularInsights(S, V, f);
  ins._obitos_sinistros = ob;
  el("destaques-mapa").innerHTML = gerarDestaques(ins, f, "mapa").map(function (t) { return "<li>" + t + "</li>"; }).join("");

  // I10 — heatmap 7 × 24
  var g = heatmapHoraDia(S), max = 0;
  g.forEach(function (l) { l.forEach(function (v) { if (v > max) max = v; }); });
  if (!max) el("graf-hora-dia").innerHTML = vazio("Nenhum óbito com hora informada neste filtro.");
  else {
    var dias = DADOS.meta.dicionarios.dia_semana;
    el("graf-hora-dia").innerHTML = '<div class="heat" role="img" aria-label="Óbitos por hora e dia da semana">' + g.map(function (l, d) {
      return '<div class="heat-l"><span>' + esc(dias[d].rotulo) + "</span>" + l.map(function (v, h) {
        return '<div style="background:' + corCalor(v / max) + '" title="' + esc(dias[d].rotulo) + " " + h + "h: " + v + (v === 1 ? " óbito" : " óbitos") + '"></div>';
      }).join("") + "</div>";
    }).join("") + '</div><div class="eixo-horas"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div>';
  }

  var semTaxa = !valido ? vazio("Letalidade só a partir de 2019.") : null;

  // I11 — letalidade por turno
  if (semTaxa) el("graf-letalidade-turno").innerHTML = semTaxa;
  else {
    var lt = letalidadePor(S, "turno");
    var mx = Math.max.apply(null, lt.map(function (x) { return x.letalidade || 0; }));
    el("graf-letalidade-turno").innerHTML = barrasHorizontais(lt.map(function (x) {
      return { rotulo: decodificar("turno", x.idx).split(" (")[0], valor: x.letalidade, texto: fmtDec(x.letalidade), cor: corSeveridade(x.letalidade, mx), dica: decodificar("turno", x.idx) + " · " + fmtNum(x.obitos) + " óbitos em " + fmtNum(x.sinistros) + " sinistros" };
    })) + (lt.excluidos ? '<p class="nota">' + fmtNum(lt.excluidos) + " registros sem informação de turno foram excluídos.</p>" : "");
  }

  // I13 — fim de semana × dias úteis
  if (semTaxa) el("graf-letalidade-diatipo").innerHTML = semTaxa;
  else {
    var fds = letalidadeSe(S, function (i) { return SC.dia_semana[i] >= 5; }), ut = letalidadeSe(S, function (i) { return SC.dia_semana[i] <= 4; });
    var it = [{ r: "Fim de semana", x: fds }, { r: "Dias úteis", x: ut }].filter(function (o) { return o.x.sinistros; });
    var m2 = Math.max.apply(null, it.map(function (o) { return o.x.letalidade; }).concat([0]));
    el("graf-letalidade-diatipo").innerHTML = barrasHorizontais(it.map(function (o) {
      return { rotulo: o.r, valor: o.x.letalidade, texto: fmtDec(o.x.letalidade), cor: o.x.letalidade === m2 ? COR.vermelho : COR.azul, dica: fmtNum(o.x.obitos) + " óbitos em " + fmtNum(o.x.sinistros) + " sinistros" };
    }));
  }

  // I12 — matriz via × turno
  if (semTaxa) el("graf-via-turno").innerHTML = semTaxa;
  else {
    var mt = matrizViaTurno(S);
    var mxl = Math.max.apply(null, mt.celulas.map(function (c) { return c.letalidade || 0; }));
    var html = '<div class="matriz"><span></span>' + mt.turnos.map(function (t) { return '<span class="cabc">' + esc(decodificar("turno", t).split(" (")[0]) + "</span>"; }).join("");
    mt.vias.forEach(function (v) {
      html += '<span class="lin">' + esc(decodificar("tipo_via", v)) + "</span>";
      mt.turnos.forEach(function (t) {
        var c = mt.celulas.filter(function (x) { return x.via === v && x.turno === t; })[0];
        html += '<div class="cel" style="background:' + corLetalidade(c.letalidade, mxl) + '" title="' + fmtNum(c.obitos) + " óbitos em " + fmtNum(c.sinistros) + ' sinistros">' + (c.letalidade === null ? "—" : fmtDec(c.letalidade)) + "<small>" + fmtNum(c.sinistros) + " sin.</small></div>";
      });
    });
    html += "</div>" + (mt.excluidos ? '<p class="nota">' + fmtNum(mt.excluidos) + " registros sem via ou turno informados foram excluídos.</p>" : "");
    el("graf-via-turno").innerHTML = html;
  }

  // I14 — sazonalidade
  var mes = [], k;
  for (k = 1; k <= 12; k++) mes.push(0);
  S.forEach(function (i) { mes[SC.mes[i] - 1] += SC.n_obitos[i]; });
  var mxm = Math.max.apply(null, mes);
  if (!mxm) el("graf-sazonalidade").innerHTML = vazio("Nenhum óbito neste filtro.");
  else {
    var verao = letalidadeSe(S, function (i) { return SC.verao[i] === 1; }), resto = letalidadeSe(S, function (i) { return SC.verao[i] === 0; });
    el("graf-sazonalidade").innerHTML = '<div class="saz" role="img" aria-label="Óbitos por mês">' + mes.map(function (v, ix) {
      var m = ix + 1;
      return '<div class="' + (m === 12 || m <= 2 ? "verao" : "") + '" style="height:' + (v / mxm * 100).toFixed(1) + '%" title="' + nomeMes(m) + ": " + v + ' óbitos"></div>';
    }).join("") + '</div><div class="eixo-meses">' + "JFMAMJJASOND".split("").map(function (c) { return "<span>" + c + "</span>"; }).join("") + "</div>" +
      (valido ? '<div class="mini-cards"><div class="mini-card"><div class="n" style="color:' + COR.ambar + '">' + fmtDec(verao.letalidade) + '</div><div class="r">letalidade no verão</div></div><div class="mini-card"><div class="n">' + fmtDec(resto.letalidade) + '</div><div class="r">no resto do ano</div></div></div>' : "") +
      '<p class="nota">Verão = dezembro a fevereiro e semana de Carnaval. O verão aumenta o volume, o que não quer dizer mais gravidade por sinistro.</p>';
  }

  // I15 — letalidade por tipo e envolvidos
  if (semTaxa) el("graf-letalidade-tipo").innerHTML = semTaxa;
  else {
    var lts = letalidadePor(S, "tipo_sinistro").map(function (x) { return { rotulo: decodificar("tipo_sinistro", x.idx), x: x }; });
    [["Com pedestre", "env_pedestre"], ["Com bicicleta", "env_bicicleta"], ["Com pesado", "env_pesado"], ["Com moto", "env_moto"]].forEach(function (e) {
      lts.push({ rotulo: e[0], x: letalidadeSe(S, function (i) { return SC[e[1]][i] === 1; }) });
    });
    lts = lts.filter(function (o) { return o.x.sinistros; });
    var m3 = Math.max.apply(null, lts.map(function (o) { return o.x.letalidade || 0; }));
    el("graf-letalidade-tipo").innerHTML = barrasHorizontais(lts.map(function (o) {
      return { rotulo: o.rotulo, valor: o.x.letalidade, texto: fmtDec(o.x.letalidade), cor: corSeveridade(o.x.letalidade, m3), dica: fmtNum(o.x.obitos) + " óbitos em " + fmtNum(o.x.sinistros) + " sinistros" };
    }), { larga: true }) + notaMotoI15(S, V);
  }
}

/** Explica por que "Com moto" aparece perto da média: metade dos sinistros envolve moto. */
function notaMotoI15(S, V) {
  var nMoto = 0, obMoto = 0, ob = 0;
  S.forEach(function (i) { ob += SC.n_obitos[i]; if (SC.env_moto[i] === 1) { nMoto++; obMoto += SC.n_obitos[i]; } });
  if (!S.length || nMoto < 30) return "";
  var t = '<p class="nota"><b>Por que “com moto” fica perto da média?</b> ' + fmtPct(nMoto / S.length * 100) + " dos sinistros envolvem moto, então eles praticamente <i>são</i> a média" +
    (ob ? " e concentram " + fmtPct(obMoto / ob * 100) + " dos óbitos" : "") + ". Isso não quer dizer que a moto seja segura.";
  var rp = riscoMotoAuto(V);
  if (rp) t += " Por pessoa, morrem " + fmtDec(rp.moto) + " a cada 100 motociclistas envolvidos, contra " + fmtDec(rp.auto) + " a cada 100 ocupantes de automóvel (" + fmtDec(rp.razao) + "× mais).";
  return t + "</p>";
}

// ===================== PRIORIZAÇÃO =====================
function renderPriorizacao() {
  var M = DADOS.modelo || { status: "ausente" };
  var f = estado.filtros;
  var temModelo = M.status === "ok" || M.status === "fraco";
  var escolhido = (M.modelos || []).filter(function (x) { return x.nome === M.modelo_escolhido; })[0] || null;
  el("rot-modelo").textContent = escolhido ? escolhido.rotulo : "";

  // importância (SHAP global; se não houver, importâncias)
  var imp = (M.shap_global && M.shap_global.length) ? M.shap_global.map(function (x) { return { r: x.rotulo, v: x.media_abs }; })
    : (M.importancias || []).map(function (x) { return { r: x.rotulo, v: x.importancia }; });
  var topoV = el("shap-topo-v"), topoR = el("shap-topo-r");
  if (topoV && topoR) {
    if (imp.length) { topoV.textContent = fmtDec(imp[0].v, 2); topoR.textContent = imp[0].r; }
    else { topoV.textContent = "—"; topoR.textContent = temModelo ? "" : "modelo ausente"; }
  }
  if (!temModelo || !imp.length) {
    el("graf-importancia").innerHTML = vazio("Modelo indisponível. O ranking abaixo usa só indicadores.");
    el("nota-metricas").textContent = "";
  } else {
    el("graf-importancia").innerHTML = barrasHorizontais(imp.slice(0, 8).map(function (x) {
      return { rotulo: x.r, valor: x.v, texto: fmtDec(x.v, 2), cor: COR.ambar };
    }), { larga: true });
    var mt = escolhido ? escolhido.metricas : null;
    el("nota-metricas").textContent = mt ? "ROC-AUC " + fmtDec(mt.roc_auc.media, 2) + " · Recall " + fmtDec(mt.recall_fatal.media, 2) + " · validação cruzada 5×" + (M.status === "fraco" ? " · desempenho fraco" : "") : "";
  }

  // fatores em linguagem simples
  var cats = (M.shap_categorias || []).slice().sort(function (a, b) { return b.shap_medio - a.shap_medio; });
  el("lista-fatores").innerHTML = temModelo && cats.length ? cats.map(function (c) {
    return "<li><b>" + esc(c.rotulo) + "</b>: " + esc(c.explicacao) + "</li>";
  }).join("") + (M.regras_arvore || []).slice(0, 3).map(function (r) { return '<li style="color:#a0abbd">' + esc(r.texto) + "</li>"; }).join("")
    : '<li style="color:#a0abbd">Sem explicações do modelo neste momento.</li>';

  // métricas
  var mods = M.modelos || [];
  if (!mods.length) el("tabela-metricas").innerHTML = vazio("Sem métricas: modelo ausente.");
  else {
    var nomes = [["roc_auc", "ROC-AUC"], ["pr_auc", "PR-AUC"], ["recall_fatal", "Recall (fatal)"], ["precisao_fatal", "Precisão (fatal)"], ["f1_fatal", "F1 (fatal)"]];
    var cols = mods.slice(0, 2);
    var html = '<div class="grade" style="grid-template-columns:minmax(0,1fr) repeat(' + cols.length + ',72px)"><span class="cabc">Métrica</span>' + cols.map(function (m) { return '<span class="cabc r">' + esc(m.rotulo.replace("Árvore de decisão", "Árvore")) + "</span>"; }).join("");
    nomes.forEach(function (n) {
      html += '<span class="sub">' + n[1] + "</span>" + cols.map(function (m) {
        var v = m.metricas && m.metricas[n[0]];
        var dest = m.nome === M.modelo_escolhido ? " linha-destacada" : "";
        return '<span class="n r' + dest + '">' + (v ? fmtDec(v.media, 2) + '<small style="color:#a0abbd;font-weight:400"> ±' + fmtDec(v.dp, 2) + "</small>" : "—") + "</span>";
      }).join("");
    });
    html += "</div>";
    if (M.linha_base) html += '<p class="nota">Linha de base: chute aleatório acerta ' + fmtPct(M.linha_base.taxa_fatal * 100) + " dos fatais (precisão). Acurácia não é usada como métrica principal.</p>";
    el("tabela-metricas").innerHTML = html;
  }

  // matriz de confusão
  var mc = escolhido && escolhido.matriz_confusao;
  el("rot-matriz").textContent = escolhido ? escolhido.rotulo + " · limiar " + fmtDec(escolhido.limiar, 2) : "";
  el("matriz-confusao").innerHTML = !mc ? vazio("Sem matriz de confusão.") :
    '<div class="matriz-conf"><span></span><span class="cabc">Previsto não fatal</span><span class="cabc">Previsto fatal</span>' +
    '<span class="lin">Real não fatal</span><div class="c" style="background:rgba(65,123,227,.22)"><b>' + fmtNum(mc.vn) + '</b><small>verdadeiro negativo</small></div><div class="c" style="background:rgba(224,160,64,.18)"><b>' + fmtNum(mc.fp) + '</b><small>falso alarme</small></div>' +
    '<span class="lin">Real fatal</span><div class="c" style="background:rgba(239,107,97,.22)"><b>' + fmtNum(mc.fn) + '</b><small>fatal não detectado</small></div><div class="c" style="background:rgba(65,123,227,.38)"><b>' + fmtNum(mc.vp) + "</b><small>fatal detectado</small></div></div>";

  // rankings
  var rk = M.ranking || { municipios: [], periodos: [], perfis: [] };
  var rm = (rk.municipios || []).slice().sort(function (a, b) { return a.posicao - b.posicao; });
  function corScore(s) { return s >= 70 ? COR.vermelho : (s >= 40 ? COR.ambar : COR.azulClaro); }
  if (!rm.length) el("ranking-municipios").innerHTML = vazio("Ranking indisponível.");
  else {
    el("ranking-municipios").innerHTML = '<div class="grade grade-rank"><span class="cabc">#</span><span class="cabc">Município</span><span class="cabc r">Score</span><span class="cabc r">Letal.</span>' +
      rm.map(function (x) {
        var hl = f.municipio === x.municipio ? " hl" : "";
        return '<span class="pos' + hl + '">' + x.posicao + '</span><span class="' + hl.trim() + '" title="' + fmtNum(x.obitos) + " óbitos · " + fmtNum(x.sinistros) + ' sinistros">' + esc(decodificar("municipio", x.municipio)) + '</span><span class="n r' + hl + '" style="color:' + corScore(x.score) + '">' + x.score + '</span><span class="n r sub' + hl + '">' + fmtDec(x.letalidade) + "</span>";
      }).join("") + "</div>";
  }
  function listaRank(id, itens, chave, rotulo, extra) {
    if (!itens.length) { el(id).innerHTML = vazio("Ranking indisponível."); return; }
    var aberto = listaRankingAberta[chave], mostrar = aberto ? itens : itens.slice(0, 5);
    var cab3 = extra.cab3 || "Score";
    el(id).innerHTML = '<div class="grade grade-rank"><span class="cabc">#</span><span class="cabc">' + rotulo + '</span><span class="cabc r">' + cab3 + '</span><span class="cabc r">' + extra.cab + "</span>" +
      mostrar.map(function (x, k) {
        var c3 = extra.val3 ? '<span class="n r">' + extra.val3(x) + "</span>" : '<span class="n r" style="color:' + corScore(x.score) + '">' + x.score + "</span>";
        return '<span class="pos">' + (extra.val3 ? k + 1 : x.posicao) + "</span><span>" + extra.nome(x) + "</span>" + c3 + '<span class="n r sub">' + extra.val(x) + "</span>";
      }).join("") + "</div>" + (itens.length > 5 ? '<button type="button" class="ver-mais" data-ver="' + chave + '">' + (aberto ? "Mostrar menos" : "Ver todos (" + itens.length + ")") + "</button>" : "") +
      (extra.nota ? '<p class="nota">' + extra.nota + "</p>" : "");
    var b = el(id).querySelector("[data-ver]");
    if (b) b.addEventListener("click", function () { listaRankingAberta[chave] = !listaRankingAberta[chave]; renderPriorizacao(); });
  }
  var dias = DADOS.meta.dicionarios.dia_semana;
  listaRank("ranking-periodos", (rk.periodos || []).slice().sort(function (a, b) { return a.posicao - b.posicao; }), "periodos", "Dia · turno",
    { cab: "Óbitos", nome: function (x) { return esc(decodificar("dia_semana", x.dia_semana)) + " · " + esc(decodificar("turno", x.turno).split(" (")[0]); }, val: function (x) { return fmtNum(x.obitos); } });
  // Perfis: ordenados por óbitos. A nota do BACK usa "letalidade por pessoa", que fica perto de 100%
  // para ciclistas (feridos de bicicleta quase nunca são registrados como ciclistas) e distorce a ordem.
  listaRank("ranking-perfis", (rk.perfis || []).slice().sort(function (a, b) { return (b.obitos - a.obitos) || (a.posicao - b.posicao); }), "perfis", "Perfil",
    { cab: "% óbitos", cab3: "Óbitos", val3: function (x) { return fmtNum(x.obitos); },
      nota: "Ordenado pelo número de óbitos. A nota de prioridade calculada para perfis não é mostrada: ela usa a letalidade por pessoa, que fica distorcida para ciclistas (feridos de bicicleta raramente são registrados como ciclistas, o que faz a taxa parecer perto de 100%).", nome: function (x) { return esc(decodificar("modo_vitima", x.modo_vitima)) + " · " + esc(decodificar("faixa_etaria", x.faixa_etaria)); }, val: function (x) { return fmtPct(x.pct_obitos); } });

  // nota do método
  var metodo = M.metodo_ranking === "modelo" ? '<span class="selo">Ranking com modelo de IA</span>' : '<span class="selo alerta">Ranking só por indicadores (sem modelo)</span>';
  var aviso = M.status === "ausente" ? "<p>O modelo ainda não está disponível. O ranking usa apenas óbitos e letalidade.</p>" :
    (M.status === "fraco" ? "<p>O modelo teve desempenho fraco (ROC-AUC abaixo de 0,65). As métricas aparecem por transparência, mas o ranking usa só indicadores.</p>" : "");
  el("nota-metodo").innerHTML = metodo + aviso + (rk.descricao_score ? "<p>" + esc(rk.descricao_score) + "</p>" : "") +
    "<p>Período fixo 2019–2025. O filtro de município só destaca a linha no ranking.</p>" +
    ((M.limitacoes || []).length ? '<ul class="destaques">' + M.limitacoes.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>" : "");

  return rm;
}

// ===================== SOBRE =====================
function renderSobre() {
  var m = DADOS.meta, c = m.cobertura || {}, q = m.qualidade || {};
  var url = (m.fonte || "").match(/https?:\/\/\S+/);
  var nomeFonte = (m.fonte || "").replace(/\s*—?\s*https?:\/\/\S+/, "");
  el("sobre-fonte").innerHTML =
    "<p><b>Fonte:</b> " + esc(nomeFonte) + (url ? ' — <a href="' + esc(url[0]) + '" target="_blank" rel="noopener">dados abertos</a>' : "") + "</p>" +
    "<p><b>Recorte:</b> Região Metropolitana da Baixada Santista (9 municípios).</p>" +
    "<p><b>Cobertura:</b> " + esc(c.inicio) + " a " + esc(c.fim) + ". Sinistros não fatais a partir de " + esc(c.inicio_nao_fatais) + "; " + esc(c.ano_incompleto) + " incompleto.</p>" +
    "<p><b>Dados gerados em:</b> " + esc((m.gerado_em || "").replace("T", " ")) + " · contrato v" + esc(m.versao_contrato) + (m.mock ? ' · <span style="color:#e0a040">dados fictícios</span>' : "") + "</p>";
  el("sobre-notas").innerHTML = (m.notas || []).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") || '<li style="color:#a0abbd">Sem notas.</li>';
  var tot = DADOS.sinistros.n;
  el("sobre-qualidade").innerHTML = '<div class="grade" style="grid-template-columns:minmax(0,1fr) auto">' +
    '<span class="sub">Sinistros na base</span><span class="n r">' + fmtNum(tot) + "</span>" +
    '<span class="sub">Coordenadas válidas</span><span class="n r">' + fmtPct(q.pct_coord_validas) + "</span>" +
    '<span class="sub">Sem coordenada</span><span class="n r">' + fmtNum(q.n_sem_coord) + "</span>" +
    '<span class="sub">Sem hora</span><span class="n r">' + fmtNum(q.n_sem_hora) + "</span>" +
    "</div>" + ((m.checagens && m.checagens.por_ano || []).length ?
      '<div class="grade" style="grid-template-columns:44px repeat(3,minmax(0,1fr));margin-top:14px"><span class="cabc">Ano</span><span class="cabc r">Sinistros</span><span class="cabc r">Óbitos</span><span class="cabc r">Fatais</span>' +
      m.checagens.por_ano.map(function (r) {
        return '<span class="n sub">' + r.ano + '</span><span class="n r">' + (r.ano < c.inicio_nao_fatais ? "—" : fmtNum(r.sinistros)) + '</span><span class="n r">' + fmtNum(r.obitos) + '</span><span class="n r">' + fmtNum(r.sinistros_fatais) + "</span>";
      }).join("") + '</div><p class="nota">Antes de ' + esc(c.inicio_nao_fatais) + " só há registros fatais: o total de sinistros aparece como “—”.</p>" : "");
}

// ===================== início =====================
function iniciar() {
  if (!carregarDados()) {
    var painel = document.querySelector(".painel");
    if (painel) painel.innerHTML = '<div class="cartao"><div class="cab"><span class="t">Dados não encontrados</span></div><p class="nota">Não foi possível carregar data/data.js nem data/data.mock.js.</p></div>';
    return;
  }
  el("faixa-mock").hidden = DADOS.meta.mock !== true;
  el("fonte-status").innerHTML = DADOS.meta.mock ? '<span class="ilustrativo">dados fictícios</span>' : "dados de " + esc((DADOS.meta.cobertura || {}).inicio) + " a " + esc((DADOS.meta.cobertura || {}).fim);
  lerUrl();
  montarControles();
  iniciarMapa();
  renderizar(estado.aba);
  if (/[?&]debug=1/.test(location.search)) autoteste();
}

document.addEventListener("DOMContentLoaded", iniciar);
