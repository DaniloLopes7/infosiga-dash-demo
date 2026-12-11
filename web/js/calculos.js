/* calculos.js — FRONT
 * Filtragem e indicadores calculados no navegador (AGENTS.md §4 e §4.1).
 * Funções globais (sem módulos) para funcionar via file://.
 */
"use strict";

var DADOS = null;      // window.INFOSIGA_DATA depois de carregarDados()
var SC = null;         // atalho para DADOS.sinistros.colunas
var VC = null;         // atalho para DADOS.vitimas.colunas
var IDX = {};          // índices úteis dos dicionários, achados pelo código (nunca fixos no código)

function carregarDados() {
  DADOS = window.INFOSIGA_DATA || null;
  if (!DADOS || !DADOS.meta || !DADOS.sinistros) return false;
  SC = DADOS.sinistros.colunas;
  VC = (DADOS.vitimas && DADOS.vitimas.colunas) || { n: [] };
  var d = DADOS.meta.dicionarios;
  function achar(campo, codigo) {
    var lista = d[campo] || [];
    for (var i = 0; i < lista.length; i++) if (lista[i].codigo === codigo) return i;
    return -1;
  }
  IDX = {
    nd: {},
    fatal: achar("gravidade", "FATAL"),
    grave: achar("gravidade", "GRAVE"),
    notificacao: achar("tipo_registro", "NOTIFICACAO"),
    pedestre: achar("modo_vitima", "PEDESTRE"),
    moto: achar("modo_vitima", "MOTOCICLETA"),
    bicicleta: achar("modo_vitima", "BICICLETA"),
    automovel: achar("modo_vitima", "AUTOMOVEL"),
    idoso: achar("faixa_etaria", "60+"),
    masculino: achar("sexo", "MASCULINO"),
    rodovia: achar("tipo_via", "ESTRADAS E RODOVIAS"),
    urbana: achar("tipo_via", "VIAS URBANAS"),
    madrugada: achar("turno", "MADRUGADA"),
    tarde: achar("turno", "TARDE"),
    atropelamento: achar("tipo_sinistro", "ATROPELAMENTO"),
    colisao: achar("tipo_sinistro", "COLISAO"),
    concessionaria: achar("administracao", "CONCESSIONÁRIA")
  };
  Object.keys(d).forEach(function (campo) { IDX.nd[campo] = achar(campo, "NAO DISPONIVEL"); });
  return true;
}

/** Texto de uma categoria. Nunca mostrar o código bruto da fonte. */
function decodificar(campo, idx) {
  if (idx === null || idx === undefined) return "Não informado";
  var lista = DADOS.meta.dicionarios[campo];
  if (!lista || !lista[idx]) return "—";
  return lista[idx].rotulo;
}

// ---------- formatação pt-BR ----------
function fmtNum(v) { return v === null || v === undefined || isNaN(v) ? "—" : Math.round(v).toLocaleString("pt-BR"); }
function fmtDec(v, casas) {
  if (v === null || v === undefined || isNaN(v) || !isFinite(v)) return "—";
  return v.toLocaleString("pt-BR", { minimumFractionDigits: casas === undefined ? 1 : casas, maximumFractionDigits: casas === undefined ? 1 : casas });
}
function fmtPct(v) { return v === null || v === undefined || isNaN(v) || !isFinite(v) ? "—" : fmtDec(v, 1) + "%"; }
function fmtVar(v) { return v === null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + fmtDec(v, 1) + "%"; }

// ---------- período ----------
function periodoDe(f) {
  if (f.ano !== null && f.ano !== undefined) return [f.ano, f.ano];
  return [f.ano_inicio, f.ano_fim];
}
function rotuloPeriodo(f) {
  var p = periodoDe(f);
  return p[0] === p[1] ? String(p[0]) : p[0] + "–" + p[1];
}

/**
 * Filtra sinistros. opts: {anoIni, anoFim, mesMax, mapa (aplica filtros da aba Mapa), ignorarAno}
 * Devolve uma lista de índices de linha.
 */
function filtrarSinistros(f, opts) {
  opts = opts || {};
  var per = periodoDe(f);
  var a0 = opts.anoIni !== undefined ? opts.anoIni : per[0];
  var a1 = opts.anoFim !== undefined ? opts.anoFim : per[1];
  var n = DADOS.sinistros.n, out = [];
  var mapa = !!opts.mapa;
  var env = { moto: SC.env_moto, pedestre: SC.env_pedestre, bicicleta: SC.env_bicicleta, pesado: SC.env_pesado }[f.envolvido];
  for (var i = 0; i < n; i++) {
    var ano = SC.ano[i];
    if (!opts.ignorarAno && (ano < a0 || ano > a1)) continue;
    if (opts.mesMax && SC.mes[i] > opts.mesMax) continue;
    if (f.municipio !== null && SC.municipio[i] !== f.municipio) continue;
    if (!f.incluir_notificacoes && SC.tipo_registro[i] === IDX.notificacao) continue;
    if (mapa) {
      if (f.turno !== null && SC.turno[i] !== f.turno) continue;
      if (f.mes !== null && SC.mes[i] !== f.mes) continue;
      if (f.temporada === "verao" && SC.verao[i] !== 1) continue;
      if (f.temporada === "resto" && SC.verao[i] !== 0) continue;
      if (f.tipo_dia === "util" && SC.dia_semana[i] > 4) continue;
      if (f.tipo_dia === "fds" && SC.dia_semana[i] < 5) continue;
      if (f.tipo_via !== null && SC.tipo_via[i] !== f.tipo_via) continue;
      if (f.tipo_sinistro !== null && SC.tipo_sinistro[i] !== f.tipo_sinistro) continue;
      if (env && env[i] !== 1) continue;
      if (f.so_fatais && SC.fatal[i] !== 1) continue;
    }
    out.push(i);
  }
  return out;
}

/** Filtra vítimas agregadas: só município e ano (vítimas não têm turno, mês, dia nem envolvidos). */
function filtrarVitimas(f, opts) {
  opts = opts || {};
  var per = periodoDe(f);
  var a0 = opts.anoIni !== undefined ? opts.anoIni : per[0];
  var a1 = opts.anoFim !== undefined ? opts.anoFim : per[1];
  var n = (VC.n || []).length, out = [];
  for (var i = 0; i < n; i++) {
    if (!opts.ignorarAno && (VC.ano[i] < a0 || VC.ano[i] > a1)) continue;
    if (f.municipio !== null && VC.municipio[i] !== f.municipio) continue;
    out.push(i);
  }
  return out;
}

/** {S, V} com os filtros do estado e o escopo da aba (§5.2). */
function aplicarFiltros(est) {
  est = est || estado;
  var f = est.filtros;
  return {
    S: filtrarSinistros(f, { mapa: est.aba === "mapa" }),
    V: filtrarVitimas(f)
  };
}

// ---------- agregações ----------
function somar(S, campo) { var s = 0; for (var k = 0; k < S.length; k++) s += SC[campo][S[k]] || 0; return s; }
function contarSe(S, campo, valor) { var s = 0; for (var k = 0; k < S.length; k++) if (SC[campo][S[k]] === valor) s++; return s; }

/** Agrupa sinistros por um campo: [{idx, sinistros, obitos, fatais}] (inclui "Não informado"). */
function agruparPor(S, campo) {
  var m = {};
  for (var k = 0; k < S.length; k++) {
    var i = S[k], v = SC[campo][i];
    var key = v === null ? "null" : v;
    if (!m[key]) m[key] = { idx: v, sinistros: 0, obitos: 0, fatais: 0 };
    m[key].sinistros++; m[key].obitos += SC.n_obitos[i]; m[key].fatais += SC.fatal[i];
  }
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return (a.idx === null ? 99 : a.idx) - (b.idx === null ? 99 : b.idx); });
}

/** Letalidade por categoria, já SEM "Não informado" (regra 1). A lista traz .excluidos (nº de sinistros fora). */
function letalidadePor(S, campo) {
  var nd = IDX.nd[campo] === undefined ? -1 : IDX.nd[campo];
  var grupos = agruparPor(S, campo), excl = 0, out = [];
  grupos.forEach(function (g) {
    if (g.idx === null || g.idx === nd) { excl += g.sinistros; return; }
    g.letalidade = g.sinistros ? g.obitos / g.sinistros * 100 : null;
    out.push(g);
  });
  out.excluidos = excl;
  return out;
}

/** Letalidade de um subconjunto definido por um teste por linha. */
function letalidadeSe(S, teste) {
  var sin = 0, ob = 0;
  for (var k = 0; k < S.length; k++) { var i = S[k]; if (teste(i)) { sin++; ob += SC.n_obitos[i]; } }
  return { sinistros: sin, obitos: ob, letalidade: sin ? ob / sin * 100 : null };
}

/** Soma de pessoas em V por um campo, só com as gravidades pedidas. */
function vitimasPor(V, campo, gravs, filtroExtra) {
  var m = {}, total = 0;
  for (var k = 0; k < V.length; k++) {
    var i = V[k];
    if (gravs.indexOf(VC.gravidade[i]) < 0) continue;
    if (filtroExtra && !filtroExtra(i)) continue;
    var v = VC[campo][i];
    m[v] = (m[v] || 0) + VC.n[i]; total += VC.n[i];
  }
  return { mapa: m, total: total };
}

function gravidadesBase(f) {
  return f.gravidade_vitima === "fatal_grave" ? [IDX.fatal, IDX.grave] : [IDX.fatal];
}

function populacaoDe(f) {
  var lista = DADOS.meta.dicionarios.municipio, soma = 0;
  for (var i = 0; i < lista.length; i++) {
    if (f.municipio !== null && i !== f.municipio) continue;
    if (lista[i].populacao === null || lista[i].populacao === undefined) return null;
    soma += lista[i].populacao;
  }
  return soma || null;
}

/** Indicadores da §4. */
function calcularIndicadores(S, V, f) {
  f = f || estado.filtros;
  var per = periodoDe(f);
  var valido = per[0] >= 2019;
  var tot = S.length, ob = somar(S, "n_obitos"), fat = somar(S, "fatal");
  var pop = populacaoDe(f), nAnos = per[1] - per[0] + 1;
  var r = {
    total_sinistros: valido ? tot : null,
    total_obitos: ob,
    sinistros_fatais: fat,
    pct_fatais: valido && tot ? fat / tot * 100 : null,
    letalidade: valido && tot ? ob / tot * 100 : null,
    obitos_100mil: pop ? ob / nAnos / pop * 100000 : null,
    variacao_ano: null,
    nota_variacao: null,
    valido_sinistros: valido
  };
  if (f.ano !== null && f.ano > DADOS.meta.anos[0]) {
    var incompleto = DADOS.meta.cobertura && DADOS.meta.cobertura.ano_incompleto === f.ano;
    var mesMax = incompleto ? parseInt(String(DADOS.meta.cobertura.fim).split("-")[1], 10) : undefined;
    var mapa = estado.aba === "mapa";
    var atual = incompleto ? filtrarSinistros(f, { mapa: mapa, mesMax: mesMax }) : S;
    var ant = filtrarSinistros(f, { mapa: mapa, anoIni: f.ano - 1, anoFim: f.ano - 1, mesMax: mesMax });
    function v(a, b) { return b ? (a - b) / b * 100 : null; }
    var obA = somar(atual, "n_obitos"), obB = somar(ant, "n_obitos");
    r.variacao_ano = {
      sinistros: f.ano - 1 >= 2019 ? v(atual.length, ant.length) : null,
      obitos: v(obA, obB),
      letalidade: f.ano - 1 >= 2019 && atual.length && ant.length ? v(obA / atual.length, obB / ant.length) : null
    };
    r.nota_variacao = incompleto ? "jan–" + nomeMes(mesMax).toLowerCase().slice(0, 3) + "/" + f.ano + " vs. jan–" + nomeMes(mesMax).toLowerCase().slice(0, 3) + "/" + (f.ano - 1) : "vs. " + (f.ano - 1);
  }
  return r;
}

function nomeMes(m) { return ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"][m - 1]; }

/** Insights da §4.1 com os filtros atuais. Valores em % ou óbitos/100 sinistros. */
function calcularInsights(S, V, f) {
  f = f || estado.filtros;
  var I = {};
  var fat = vitimasPor(V, "modo_vitima", [IDX.fatal]);
  var totOb = fat.total;
  function pctModo(ix) { return totOb ? (fat.mapa[ix] || 0) / totOb * 100 : null; }
  I.I01 = pctModo(IDX.moto);
  I.I02 = pctModo(IDX.pedestre);
  I.I03 = pctModo(IDX.bicicleta);
  I.I03_auto = pctModo(IDX.automovel);
  I.n_obitos_vitimas = totOb;
  var ped = vitimasPor(V, "faixa_etaria", [IDX.fatal], function (i) { return VC.modo_vitima[i] === IDX.pedestre; });
  I.I04 = ped.total ? (ped.mapa[IDX.idoso] || 0) / ped.total * 100 : null;
  var sx = vitimasPor(V, "sexo", [IDX.fatal]);
  I.I05 = sx.total ? (sx.mapa[IDX.masculino] || 0) / sx.total * 100 : null;
  var rod = letalidadeSe(S, function (i) { return SC.tipo_via[i] === IDX.rodovia; });
  var urb = letalidadeSe(S, function (i) { return SC.tipo_via[i] === IDX.urbana; });
  I.I06 = { rodovia: rod.letalidade, urbana: urb.letalidade, razao: rod.letalidade && urb.letalidade ? rod.letalidade / urb.letalidade : null,
    pct_sinistros_rodovia: S.length ? rod.sinistros / S.length * 100 : null,
    pct_obitos_rodovia: somar(S, "n_obitos") ? rod.obitos / somar(S, "n_obitos") * 100 : null };
  var porMun = agruparPor(S, "municipio").sort(function (a, b) { return b.obitos - a.obitos; });
  I.I08 = porMun.length ? { idx: porMun[0].idx, obitos: porMun[0].obitos } : null;
  var letMun = letalidadePor(S, "municipio").filter(function (g) { return g.sinistros >= 30; }).sort(function (a, b) { return b.letalidade - a.letalidade; });
  I.I09 = letMun.length ? { maior: letMun[0], menor: letMun[letMun.length - 1] } : null;
  // I10: pico dia × hora (óbitos em sinistros fatais)
  var grade = heatmapHoraDia(S), pico = null;
  for (var d = 0; d < 7; d++) for (var h = 0; h < 24; h++) if (!pico || grade[d][h] > pico.v) pico = { d: d, h: h, v: grade[d][h] };
  I.I10 = pico && pico.v > 0 ? pico : null;
  var turnos = letalidadePor(S, "turno");
  function letT(ix) { for (var k = 0; k < turnos.length; k++) if (turnos[k].idx === ix) return turnos[k].letalidade; return null; }
  I.I11 = { madrugada: letT(IDX.madrugada), tarde: letT(IDX.tarde) };
  var mat = matrizViaTurno(S), maxC = null;
  mat.celulas.forEach(function (c) { if (c.sinistros >= 10 && (!maxC || c.letalidade > maxC.letalidade)) maxC = c; });
  I.I12 = maxC;
  I.I13 = { fds: letalidadeSe(S, function (i) { return SC.dia_semana[i] >= 5; }).letalidade, util: letalidadeSe(S, function (i) { return SC.dia_semana[i] <= 4; }).letalidade };
  I.I14 = { verao: letalidadeSe(S, function (i) { return SC.verao[i] === 1; }).letalidade, resto: letalidadeSe(S, function (i) { return SC.verao[i] === 0; }).letalidade };
  I.I15 = { atropelamento: letalidadeSe(S, function (i) { return SC.tipo_sinistro[i] === IDX.atropelamento; }).letalidade,
    colisao: letalidadeSe(S, function (i) { return SC.tipo_sinistro[i] === IDX.colisao; }).letalidade };
  var conc = letalidadeSe(S, function (i) { return SC.administracao[i] === IDX.concessionaria; });
  var obT = somar(S, "n_obitos");
  I.I16 = { pct_sinistros: S.length ? conc.sinistros / S.length * 100 : null, pct_obitos: obT ? conc.obitos / obT * 100 : null, obitos: conc.obitos, letalidade: conc.letalidade };
  var noMapa = 0; for (var k = 0; k < S.length; k++) if (SC.lat[S[k]] !== null) noMapa++;
  I.I17 = { no_mapa: noMapa, sem_coord: S.length - noMapa };
  return I;
}

/** Grade 7 × 24 com óbitos de sinistros fatais. */
function heatmapHoraDia(S) {
  var g = [];
  for (var d = 0; d < 7; d++) { g.push([]); for (var h = 0; h < 24; h++) g[d].push(0); }
  for (var k = 0; k < S.length; k++) {
    var i = S[k];
    if (SC.fatal[i] !== 1 || SC.hora[i] === null) continue;
    g[SC.dia_semana[i]][SC.hora[i]] += SC.n_obitos[i];
  }
  return g;
}

/** Letalidade tipo de via × turno, sem "Não informado". */
function matrizViaTurno(S) {
  var vias = [IDX.urbana, IDX.rodovia], turnos = [];
  DADOS.meta.dicionarios.turno.forEach(function (t, ix) { if (ix !== IDX.nd.turno) turnos.push(ix); });
  var m = {}, excl = 0;
  for (var k = 0; k < S.length; k++) {
    var i = S[k], v = SC.tipo_via[i], t = SC.turno[i];
    if (vias.indexOf(v) < 0 || turnos.indexOf(t) < 0) { excl++; continue; }
    var key = v + "|" + t;
    if (!m[key]) m[key] = { via: v, turno: t, sinistros: 0, obitos: 0 };
    m[key].sinistros++; m[key].obitos += SC.n_obitos[i];
  }
  var cel = [];
  vias.forEach(function (v) { turnos.forEach(function (t) {
    var c = m[v + "|" + t] || { via: v, turno: t, sinistros: 0, obitos: 0 };
    c.letalidade = c.sinistros ? c.obitos / c.sinistros * 100 : null;
    cel.push(c);
  }); });
  return { vias: vias, turnos: turnos, celulas: cel, excluidos: excl };
}

/** Frases de #destaques e #destaques-mapa a partir dos valores filtrados. */
function gerarDestaques(ins, f, tipo) {
  var suf = " (" + (f.municipio !== null ? decodificar("municipio", f.municipio) + ", " : "RMBS, ") + rotuloPeriodo(f) + ")";
  var poucos = "Poucos casos neste filtro para afirmar um padrão.";
  var frases = [];
  if (tipo === "mapa") {
    var obMapa = ins._obitos_sinistros || 0;
    if (obMapa < 30) return [poucos];
    var dias = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
    if (ins.I10) frases.push("O horário com mais mortes é <b>" + dias[ins.I10.d] + ", " + ins.I10.h + "h–" + (ins.I10.h + 1) + "h</b>" + suf + ".");
    if (ins.I12) frases.push("A combinação mais letal é <b>" + decodificar("tipo_via", ins.I12.via).toLowerCase() + " + " + decodificar("turno", ins.I12.turno).split(" (")[0].toLowerCase() + "</b>: " + fmtDec(ins.I12.letalidade) + " óbitos a cada 100 sinistros.");
    if (ins.I11 && ins.I11.madrugada && ins.I11.tarde) frases.push("De madrugada a letalidade é <b>" + fmtDec(ins.I11.madrugada / ins.I11.tarde) + "×</b> a da tarde.");
    return frases.length ? frases : [poucos];
  }
  if (!ins.n_obitos_vitimas || ins.n_obitos_vitimas < 30) return [poucos];
  frases.push("Motociclistas são <b>" + fmtPct(ins.I01) + "</b> dos óbitos" + suf + ".");
  frases.push("Pedestres são <b>" + fmtPct(ins.I02) + "</b>; ciclistas, <b>" + fmtPct(ins.I03) + "</b>" + (ins.I03 > ins.I03_auto ? ", mais que ocupantes de automóvel (" + fmtPct(ins.I03_auto) + ")" : "") + ".");
  if (ins.I06 && ins.I06.razao) frases.push("Em rodovia, um sinistro é <b>" + fmtDec(ins.I06.razao) + "× mais letal</b> que em via urbana (" + fmtDec(ins.I06.rodovia) + " × " + fmtDec(ins.I06.urbana) + " óbitos/100 sinistros).");
  if (ins.I04 !== null) frases.push("<b>" + fmtPct(ins.I04) + "</b> dos pedestres mortos têm 60 anos ou mais.");
  return frases;
}

/** ?debug=1: compara totais por ano e insights com meta.checagens. */
function autoteste() {
  var ch = DADOS.meta.checagens || {};
  var base = { municipio: null, ano: null, ano_inicio: 2015, ano_fim: 2026, incluir_notificacoes: true };
  var linhas = [], ok = true;
  (ch.por_ano || []).forEach(function (r) {
    var S = filtrarSinistros(base, { anoIni: r.ano, anoFim: r.ano });
    var c = { ano: r.ano, sinistros: S.length, obitos: somar(S, "n_obitos"), sinistros_fatais: somar(S, "fatal") };
    var bate = c.sinistros === r.sinistros && c.obitos === r.obitos && c.sinistros_fatais === r.sinistros_fatais;
    if (!bate) ok = false;
    linhas.push({ ano: r.ano, ref_sinistros: r.sinistros, front_sinistros: c.sinistros, ref_obitos: r.obitos, front_obitos: c.obitos, ref_fatais: r.sinistros_fatais, front_fatais: c.sinistros_fatais, ok: bate ? "✔" : "✘" });
  });
  console.groupCollapsed("[autoteste] totais por ano: " + (ok ? "OK" : "DIVERGÊNCIA"));
  console.table(linhas);
  console.groupEnd();
  var padrao = { municipio: null, ano: null, ano_inicio: 2019, ano_fim: 2025, incluir_notificacoes: true, gravidade_vitima: "fatal" };
  var S = filtrarSinistros(padrao), V = filtrarVitimas(padrao);
  var I = calcularInsights(S, V, padrao);
  // I07: variação dos óbitos de motociclistas 2024 vs. 2021 (AGENTS.md §4.2)
  var moto = {};
  filtrarVitimas(padrao, { ignorarAno: true }).forEach(function (i) {
    if (VC.gravidade[i] === IDX.fatal && VC.modo_vitima[i] === IDX.moto) moto[VC.ano[i]] = (moto[VC.ano[i]] || 0) + VC.n[i];
  });
  var i07 = moto[2021] ? ((moto[2024] || 0) - moto[2021]) / moto[2021] * 100 : null;
  // Valores comparados = AGENTS.md §9.3 (o que o BACK grava em meta.checagens.insights[i].valor)
  var rodMadr = letalidadeSe(S, function (i) { return SC.tipo_via[i] === IDX.rodovia && SC.turno[i] === IDX.madrugada; }).letalidade;
  var obDez = 0; S.forEach(function (i) { if (SC.mes[i] === 12) obDez += SC.n_obitos[i]; });
  var plano = { I01: I.I01, I02: I.I02, I03: I.I03, I04: I.I04, I05: I.I05, I06: I.I06.rodovia, I07: i07, I08: I.I08 && I.I08.obitos,
    I09: I.I09 && I.I09.maior.letalidade, I10: I.I10 && I.I10.v, I11: I.I11.madrugada, I12: rodMadr, I13: I.I13.fds, I14: obDez,
    I15: I.I15.atropelamento, I16: I.I16.pct_obitos, I17: I.I17.no_mapa };
  var tab = [], okI = true;
  var refs = {};
  (ch.insights || []).forEach(function (x) { refs[x.id] = x.valor; });
  Object.keys(plano).forEach(function (k) {
    var ref = refs[k], v = plano[k];
    var bate = ref === undefined ? "sem referência" : (Math.abs(ref - v) <= 0.5 ? "✔" : "✘");
    if (bate === "✘") okI = false;
    tab.push({ id: k, front: v === null || v === undefined ? null : +(+v).toFixed(2), referencia: ref === undefined ? null : ref, ok: bate });
  });
  console.groupCollapsed("[autoteste] insights (2019–2025, RMBS): " + (okI ? "OK" : "DIVERGÊNCIA"));
  console.table(tab);
  console.groupEnd();
  return ok && okI;
}
