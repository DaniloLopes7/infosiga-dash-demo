/* boletim.js — Gerador de boletins em PDF (Fatec Rubens Lara · Centro Paula Souza).
 * Lê window.INFOSIGA_DATA (o mesmo data.js do painel), reaproveita as funções de js/calculos.js
 * e monta um documento A4 pronto para "Salvar como PDF" pelo navegador (window.print).
 * Funciona via file://, sem fetch e sem bibliotecas externas.
 */
"use strict";

// calculos.js lê "estado" em calcularIndicadores(); usamos o escopo do Mapa para que o filtro de tipo de via valha.
var estado = { aba: "mapa", filtros: null };

var SECOES = [
  { id: "resumo", titulo: "Resumo executivo", pergunta: "O que é preciso saber em uma página?", essencial: true },
  { id: "guia", titulo: "Como ler este boletim", pergunta: "O que significa cada número?", essencial: true },
  { id: "evolucao", titulo: "Evolução ao longo dos anos", pergunta: "A situação está melhorando ou piorando?", essencial: true },
  { id: "municipios", titulo: "Comparação entre municípios", pergunta: "Onde se morre mais, em volume e em proporção?", essencial: true },
  { id: "vitimas", titulo: "Quem são as vítimas", pergunta: "Quem morre no trânsito da região?", essencial: true },
  { id: "onde", titulo: "Onde acontecem", pergunta: "Em que tipo de via e em que pontos?", essencial: false },
  { id: "quando", titulo: "Quando acontecem", pergunta: "Em que horários, dias e meses?", essencial: false },
  { id: "como", titulo: "Como acontecem", pergunta: "Que tipo de sinistro mata mais?", essencial: false },
  { id: "ia", titulo: "Priorização com inteligência artificial", pergunta: "Por onde começar a agir?", essencial: false },
  { id: "metodo", titulo: "Notas metodológicas e qualidade dos dados", pergunta: "De onde vêm os números e quais são os limites?", essencial: true }
];

var DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
var DIAS_LONGO = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
var MESES_C = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
var MIN_OBITOS = 30;   // abaixo disso, não afirmamos padrões (AGENTS.md §4.2)
var MIN_SIN = 30;
var MIN_SIN_FRASE = 100; // base mínima de sinistros para citar uma combinação ou categoria numa frase      // categorias com menos sinistros que isso aparecem em cinza nas taxas

var cfg = {
  modo: "intervalo", ano: 2025, ano_inicio: 2019, ano_fim: 2025,
  municipio: null, tipo_via: null, gravidade_vitima: "fatal", incluir_notificacoes: true,
  secoes: SECOES.map(function (s) { return s.id; }),
  titulo: "", edicao: "", autor: "", destino: "", apresentacao: "", quebra: false
};

// ======================================================================
// utilidades
// ======================================================================
function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function $(id) { return document.getElementById(id); }
function rotSemHora(campo, idx) { return decodificar(campo, idx).split(" (")[0]; }
function anoCompleto() { var c = DADOS.meta.cobertura || {}; return c.ano_incompleto ? c.ano_incompleto - 1 : DADOS.meta.anos[DADOS.meta.anos.length - 1]; }
function mesFim() { return parseInt(String((DADOS.meta.cobertura || {}).fim || "-12").split("-")[1], 10) || 12; }
function anoIncompleto() { return (DADOS.meta.cobertura || {}).ano_incompleto || null; }
function inicioNaoFatais() { return (DADOS.meta.cobertura || {}).inicio_nao_fatais || 2019; }
function hoje() { return new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }); }
function hojeCurto() { return new Date().toLocaleDateString("pt-BR"); }

/** Filtro no formato de calculos.js. */
function filtroDe(c, extra) {
  var f = {
    municipio: c.municipio, ano: c.modo === "ano" ? c.ano : null, ano_inicio: c.ano_inicio, ano_fim: c.ano_fim,
    incluir_notificacoes: c.incluir_notificacoes, gravidade_vitima: c.gravidade_vitima,
    turno: null, mes: null, temporada: "todas", tipo_dia: "todos", tipo_via: c.tipo_via, tipo_sinistro: null, envolvido: "todos", so_fatais: false
  };
  return Object.assign(f, extra || {});
}
function sinistrosDe(f, opts) { return filtrarSinistros(f, Object.assign({ mapa: true }, opts || {})); }
function vitimasDe(f, opts) {
  var V = filtrarVitimas(f, opts);
  if (f.tipo_via === null) return V;
  return V.filter(function (i) { return VC.tipo_via[i] === f.tipo_via; });
}
function rotuloPer(c) {
  var p = c.modo === "ano" ? [c.ano, c.ano] : [c.ano_inicio, c.ano_fim];
  var inc = anoIncompleto(), t = p[0] === p[1] ? String(p[0]) : p[0] + "–" + p[1];
  if (inc && p[1] >= inc) t += " (até " + MESES_C[mesFim() - 1].toLowerCase() + "/" + inc + ")";
  return t;
}
function rotuloRecorte(c) { return c.municipio !== null ? decodificar("municipio", c.municipio) : "Baixada Santista (9 municípios)"; }
function rotuloRecorteCurto(c) { return c.municipio !== null ? decodificar("municipio", c.municipio) : "RMBS"; }

function classeVar(v, bomQuandoCai) {
  if (v === null || v === undefined || !isFinite(v)) return "igual";
  if (Math.abs(v) < 0.5) return "igual";
  return (v > 0) === !!bomQuandoCai ? "sobe" : "desce";
}
function textoVar(v) {
  if (v === null || v === undefined || !isFinite(v)) return "";
  if (Math.abs(v) < 0.5) return "estável";
  return (v > 0 ? "▲ " : "▼ ") + fmtDec(Math.abs(v)) + "%";
}

// ======================================================================
// componentes visuais (HTML/CSS, imprimem bem)
// ======================================================================
/** itens: [{rotulo, valor, texto, cor, realce, cinza}] */
function barras(itens, opts) {
  opts = opts || {};
  if (!itens.length) return '<div class="poucos">Sem registros neste recorte.</div>';
  var max = opts.max || Math.max.apply(null, itens.map(function (x) { return x.valor || 0; })) || 1;
  return '<div class="barras' + (opts.largo ? " rot-largo" : "") + '">' + itens.map(function (x) {
    var w = Math.max(0, Math.min(100, (x.valor || 0) / max * 100));
    return '<div class="linha' + (x.realce ? " realce" : "") + (x.cinza ? " cinza" : "") + '"><span class="rot">' + esc(x.rotulo) + "</span>" +
      '<div class="trilho"><div style="width:' + w.toFixed(1) + "%;" + (x.cor && !x.cinza ? "background:" + x.cor : "") + '"></div></div>' +
      '<span class="val">' + esc(x.texto) + "</span></div>";
  }).join("") + "</div>";
}
function corPorValor(v, max) {
  if (!max || v === null) return "#5d6d78";
  var r = v / max;
  return r >= 0.66 ? "#b20000" : (r >= 0.4 ? "#c98a1b" : "#5d6d78");
}
function bloco(titulo, sub, corpo) {
  return '<div class="bloco">' + (titulo ? '<p class="tb">' + esc(titulo) + "</p>" : "") + (sub ? '<p class="sb">' + sub + "</p>" : "") + corpo + "</div>";
}
function explica(oque, comoLer) {
  return '<div class="explica"><div><span class="t">O que é</span>' + oque + '</div><div><span class="t">Como ler</span>' + comoLer + "</div></div>";
}
function leitura(paragrafos, titulo) {
  if (!paragrafos.length) return "";
  return '<div class="leitura"><span class="t">' + esc(titulo || "O que os dados mostram") + "</span>" + paragrafos.map(function (p) { return "<p>" + p + "</p>"; }).join("") + "</div>";
}
function poucos(msg) { return '<div class="poucos">' + (msg || "Poucos casos neste recorte para afirmar um padrão. Os números aparecem, mas devem ser lidos com cautela.") + "</div>"; }
function alerta(msg) { return '<div class="alerta">' + msg + "</div>"; }

/** Barras por categoria de sinistro: modo "letal" (óbitos/100 sinistros, sem "Não informado") ou "obitos". */
function barrasCategoria(S, campo, modo, opts) {
  opts = opts || {};
  var nd = IDX.nd[campo];
  if (modo === "letal") {
    var g = letalidadePor(S, campo).filter(function (x) { return x.sinistros > 0; });
    if (opts.ordenar) g.sort(function (a, b) { return b.letalidade - a.letalidade; });
    var max = Math.max.apply(null, g.map(function (x) { return x.sinistros >= MIN_SIN ? x.letalidade : 0; }).concat([0.01]));
    var html = barras(g.map(function (x) {
      var pouco = x.sinistros < MIN_SIN;
      return { rotulo: opts.curto ? rotSemHora(campo, x.idx) : decodificar(campo, x.idx), valor: x.letalidade, texto: fmtDec(x.letalidade) + (pouco ? " *" : ""), cor: corPorValor(x.letalidade, max), cinza: pouco, realce: opts.realce === x.idx };
    }), { max: max, largo: opts.largo });
    var notas = [];
    if (g.excluidos || letalidadePor(S, campo).excluidos) notas.push(fmtNum(letalidadePor(S, campo).excluidos) + " registros sem informação foram excluídos da taxa.");
    if (g.some(function (x) { return x.sinistros < MIN_SIN; })) notas.push("* menos de " + MIN_SIN + " sinistros: taxa instável.");
    return { html: html + (notas.length ? '<p class="nota">' + notas.join(" ") + "</p>" : ""), grupos: g };
  }
  var a = agruparPor(S, campo).filter(function (x) { return x.obitos > 0 || x.sinistros > 0; });
  if (opts.ordenar) a.sort(function (x, y) { return y.obitos - x.obitos; });
  var maxO = Math.max.apply(null, a.map(function (x) { return x.obitos; }).concat([1]));
  return {
    html: barras(a.map(function (x) {
      var cinza = x.idx === nd || x.idx === null;
      return { rotulo: opts.curto ? rotSemHora(campo, x.idx) : decodificar(campo, x.idx), valor: x.obitos, texto: fmtNum(x.obitos), cor: "#5d6d78", cinza: cinza, realce: opts.realce === x.idx };
    }), { max: maxO, largo: opts.largo }),
    grupos: a
  };
}

// ======================================================================
// contexto: tudo o que as seções usam, calculado uma vez
// ======================================================================
function montarContexto() {
  var c = cfg, f = filtroDe(c);
  estado.filtros = f;
  var per = periodoDe(f);
  var S = sinistrosDe(f), V = vitimasDe(f);
  var ind = calcularIndicadores(S, V, f);
  var ins = calcularInsights(S, V, f);
  var gravs = gravidadesBase(f);
  var ctx = {
    c: c, f: f, per: per, S: S, V: V, ind: ind, ins: ins, gravs: gravs,
    valido: per[0] >= inicioNaoFatais(),
    obitos: somar(S, "n_obitos"),
    nAnos: per[1] - per[0] + 1,
    inclui2025: per[0] <= 2025 && per[1] >= 2025,
    incluiIncompleto: anoIncompleto() !== null && per[1] >= anoIncompleto(),
    recorte: rotuloRecorte(c), recorteCurto: rotuloRecorteCurto(c), periodo: rotuloPer(c),
    via: c.tipo_via !== null ? decodificar("tipo_via", c.tipo_via) : null
  };
  ctx.sufixo = " (" + ctx.recorteCurto + ", " + ctx.periodo + (ctx.via ? ", vias: " + ctx.via.toLowerCase() : "") + ")";
  ctx.poucos = ctx.obitos < MIN_OBITOS;
  ctx.poucasVitimas = (ins.n_obitos_vitimas || 0) < MIN_OBITOS;
  // bases mínimas para afirmar um padrão em frases (evita "87% de 8 casos")
  var ped = vitimasPor(V, "faixa_etaria", [IDX.fatal], function (i) { return VC.modo_vitima[i] === IDX.pedestre; });
  ctx.okI04 = ins.I04 !== null && ped.total >= MIN_OBITOS;
  var celulas = ctx.valido ? matrizViaTurno(S).celulas.filter(function (c) { return c.sinistros >= MIN_SIN_FRASE && c.obitos >= 5; }) : [];
  celulas.sort(function (a, b) { return b.letalidade - a.letalidade; });
  ctx.I12 = celulas[0] || null;
  ctx.okConc = !!(ins.I16 && ins.I16.obitos >= 5 && ins.I16.pct_sinistros !== null && ins.I16.pct_sinistros / 100 * S.length >= MIN_SIN_FRASE);
  return ctx;
}

// ======================================================================
// CAPA
// ======================================================================
function htmlCapa(ctx) {
  var c = ctx.c, ind = ctx.ind;
  var titulo = c.titulo.trim() || "Boletim de Segurança Viária";
  var filtros = [];
  filtros.push("<b>Recorte:</b> " + esc(ctx.recorte));
  filtros.push("<b>Tipo de via:</b> " + esc(ctx.via || "todas"));
  filtros.push("<b>Notificações:</b> " + (c.incluir_notificacoes ? "incluídas" : "excluídas"));
  filtros.push("<b>Vítimas:</b> " + (c.gravidade_vitima === "fatal" ? "óbitos" : "óbitos e feridos graves"));
  var k3 = ctx.valido
    ? { n: fmtDec(ind.letalidade), r: "óbitos a cada 100 sinistros", e: "letalidade no período" }
    : { n: fmtNum(ind.sinistros_fatais), r: "sinistros fatais", e: "antes de 2019 só há registros fatais" };
  return '<section class="folha capa"><div class="capa-in">' +
    (DADOS.meta.mock ? '<div class="capa-mock">DADOS FICTÍCIOS</div>' : "") +
    '<div class="capa-logos"><img class="fatec" src="assets/logos/fatec-rubens-lara.png" alt="Fatec Baixada Santista Rubens Lara"><img class="cps" src="assets/logos/cps.svg" alt="Centro Paula Souza"></div>' +
    '<div class="capa-faixa"></div>' +
    '<div class="capa-corpo">' +
      '<p class="kicker">Observatório Viário · Infosiga-SP' + (c.edicao.trim() ? " · " + esc(c.edicao.trim()) : "") + "</p>" +
      "<h1>" + esc(titulo) + "</h1>" +
      '<p class="subt">Sinistros de trânsito e vítimas na Região Metropolitana da Baixada Santista: números, padrões e prioridades, explicados em linguagem simples.</p>' +
      '<div class="capa-periodo"><div><span class="r">Período</span><span class="v">' + esc(ctx.periodo) + '</span></div><div><span class="r">Recorte</span><span class="v">' + esc(c.municipio !== null ? ctx.recorte : "RMBS · 9 municípios") + "</span></div></div>" +
      '<div class="capa-kpis">' +
        '<div><span class="n">' + fmtNum(ind.total_obitos) + '</span><span class="r">vidas perdidas</span><span class="e">óbitos registrados no período</span></div>' +
        '<div><span class="n">' + (ctx.valido ? fmtNum(ind.total_sinistros) : "—") + '</span><span class="r">sinistros registrados</span><span class="e">' + (ctx.valido ? "colisões, atropelamentos, choques e outros" : "não fatais só a partir de 2019") + "</span></div>" +
        '<div><span class="n">' + k3.n + '</span><span class="r">' + k3.r + '</span><span class="e">' + k3.e + "</span></div>" +
      "</div>" +
      '<div class="capa-filtros">' + filtros.join(" · ") + (c.destino.trim() ? "<br><b>Destinado a:</b> " + esc(c.destino.trim()) : "") + "</div>" +
      destaquesCapa(ctx) +
    "</div>" +
    '<div class="capa-rodape"><div><b>Faculdade de Tecnologia Rubens Lara — Fatec Baixada Santista</b><br>Centro Estadual de Educação Tecnológica Paula Souza' +
      (c.autor.trim() ? "<br>Elaborado por: " + esc(c.autor.trim()) : "") + "</div>" +
      '<div class="dir">Gerado em ' + esc(hoje()) + "<br>Fonte: Infosiga-SP (dados abertos do Governo do Estado de São Paulo)</div></div>" +
  "</div></section>";
}

/** Três frases curtas para a capa, só quando há casos suficientes. */
function destaquesCapa(ctx) {
  var ins = ctx.ins, L = [];
  if (!ctx.poucasVitimas) {
    L.push("<b>" + fmtPct(ins.I01) + "</b> das vítimas fatais estavam de moto; " + fmtPct(ins.I02) + " a pé e " + fmtPct(ins.I03) + " de bicicleta.");
    if (ctx.okI04) L.push("<b>" + fmtPct(ins.I04) + "</b> dos pedestres mortos tinham 60 anos ou mais.");
  }
  if (ctx.valido && !ctx.poucos && ctx.c.tipo_via === null && ins.I06 && ins.I06.razao) L.push("Em rodovia, um sinistro é <b>" + fmtDec(ins.I06.razao) + "× mais letal</b> que em via urbana.");
  else if (ctx.valido && !ctx.poucos && ins.I11 && ins.I11.madrugada && ins.I11.tarde) L.push("De madrugada, a letalidade é <b>" + fmtDec(ins.I11.madrugada / ins.I11.tarde) + "×</b> a da tarde.");
  if (!L.length) return "";
  return '<div class="capa-destaques"><p class="t">Destaques desta edição</p><ul>' + L.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul></div>";
}

// ======================================================================
// SEÇÕES
// ======================================================================
function cabSecao(num, s) {
  return '<div class="cab-secao"><span class="num">' + String(num).padStart(2, "0") + '</span><div class="tt"><h2>' + esc(s.titulo) + '</h2><p class="pergunta">' + esc(s.pergunta) + "</p></div></div>";
}

function avisosGerais(ctx) {
  var a = [];
  if (!ctx.valido) a.push("<b>Atenção:</b> antes de " + inicioNaoFatais() + " o Infosiga registra apenas sinistros <b>fatais</b>. Por isso, neste período o total de sinistros e as taxas (letalidade, % de fatais) não podem ser calculados com segurança e aparecem como “—”. Os óbitos são confiáveis em todos os anos.");
  if (ctx.incluiIncompleto) a.push("<b>Atenção:</b> " + anoIncompleto() + " está incompleto (dados até " + MESES_C[mesFim() - 1].toLowerCase() + "/" + anoIncompleto() + "). Totais desse ano não devem ser comparados diretamente com anos completos.");
  return a.map(alerta).join("");
}

// ---------- 1. Resumo ----------
function secResumo(ctx, num, s) {
  var ind = ctx.ind, ins = ctx.ins, c = ctx.c, v = ind.variacao_ano;
  var pop = populacaoDe(ctx.f);
  function kpi(n, r, e, varTxt, destaque) {
    return '<div class="kpi' + (destaque ? " destaque" : "") + '"><span class="n">' + n + '</span><span class="r">' + r + "</span>" + (e ? '<span class="e">' + e + "</span>" : "") + (varTxt || "") + "</div>";
  }
  function varHtml(x) { return v && x !== null && x !== undefined ? '<span class="var ' + classeVar(x, false) + '">' + textoVar(x) + " " + esc(ind.nota_variacao) + "</span>" : ""; }
  var html = cabSecao(num, s);
  if (c.apresentacao.trim()) html += '<div class="apresentacao"><span class="t">Apresentação</span>' + esc(c.apresentacao.trim()) + "</div>";
  html += avisosGerais(ctx);
  html += '<div class="kpis">' +
    kpi(fmtNum(ind.total_obitos), "Óbitos", "pessoas que morreram em sinistros", varHtml(v && v.obitos), true) +
    kpi(ctx.valido ? fmtNum(ind.total_sinistros) : "—", "Sinistros", ctx.valido ? "registros de sinistros de trânsito" : "não fatais só desde 2019", varHtml(v && v.sinistros)) +
    kpi(ctx.valido ? fmtDec(ind.letalidade) : "—", "Letalidade", "óbitos a cada 100 sinistros", varHtml(v && v.letalidade)) +
    kpi(ind.obitos_100mil !== null ? fmtDec(ind.obitos_100mil) : "—", "Óbitos / 100 mil hab.", pop ? "média por ano · população: Censo 2022" : "população não disponível") +
  "</div>";

  // Achados principais
  var A = [];
  var mediaAno = ind.total_obitos / ctx.nAnos;
  if (ctx.nAnos > 1) A.push("Foram <b>" + fmtNum(ind.total_obitos) + " óbitos</b> no trânsito" + esc(ctx.sufixo) + ", uma média de <b>" + fmtDec(mediaAno, 0) + " por ano</b>" + (ctx.incluiIncompleto ? " (o último ano está incompleto)" : "") + ".");
  else if (v && v.obitos !== null) A.push("Foram <b>" + fmtNum(ind.total_obitos) + " óbitos</b> no trânsito" + esc(ctx.sufixo) + ": " + (Math.abs(v.obitos) < 0.5 ? "praticamente o mesmo número" : (v.obitos > 0 ? "<b>" + fmtDec(v.obitos) + "% a mais</b>" : "<b>" + fmtDec(-v.obitos) + "% a menos</b>")) + " que no período de comparação (" + esc(ind.nota_variacao) + ").");
  else A.push("Foram <b>" + fmtNum(ind.total_obitos) + " óbitos</b> no trânsito" + esc(ctx.sufixo) + ".");
  if (!ctx.poucasVitimas) {
    A.push("<b>Motociclistas são " + fmtPct(ins.I01) + " dos mortos</b>; pedestres, " + fmtPct(ins.I02) + "; ciclistas, " + fmtPct(ins.I03) + (ins.I03 > ins.I03_auto ? " — mais do que ocupantes de automóvel (" + fmtPct(ins.I03_auto) + ")" : "") + ". Juntos, os usuários mais vulneráveis (a pé, de moto ou de bicicleta) somam <b>" + fmtPct((ins.I01 || 0) + (ins.I02 || 0) + (ins.I03 || 0)) + "</b> das mortes.");
    if (ctx.okI04) A.push("<b>" + fmtPct(ins.I04) + " dos pedestres mortos tinham 60 anos ou mais.</b> Os idosos são o grupo mais exposto entre quem anda a pé.");
  }
  if (ctx.valido && !ctx.poucos) {
    if (ctx.c.tipo_via === null && ins.I06 && ins.I06.razao) A.push("Um sinistro em <b>rodovia é " + fmtDec(ins.I06.razao) + "× mais letal</b> que em via urbana (" + fmtDec(ins.I06.rodovia) + " contra " + fmtDec(ins.I06.urbana) + " óbitos por 100 sinistros). As rodovias têm " + fmtPct(ins.I06.pct_sinistros_rodovia) + " dos sinistros, mas " + fmtPct(ins.I06.pct_obitos_rodovia) + " das mortes.");
    if (ins.I11 && ins.I11.madrugada && ins.I11.tarde) A.push("De <b>madrugada</b> (0h–6h), a letalidade é <b>" + fmtDec(ins.I11.madrugada / ins.I11.tarde) + "× a da tarde</b> (" + fmtDec(ins.I11.madrugada) + " contra " + fmtDec(ins.I11.tarde) + " óbitos por 100 sinistros).");
    if (c.municipio === null && ins.I09) A.push("<b>" + esc(decodificar("municipio", ins.I09.maior.idx)) + "</b> tem a maior letalidade da região (" + fmtDec(ins.I09.maior.letalidade) + " óbitos por 100 sinistros); " + esc(decodificar("municipio", ins.I09.menor.idx)) + ", a menor (" + fmtDec(ins.I09.menor.letalidade) + ").");
  }
  html += "<h3>Principais achados</h3>";
  if (ctx.poucos) html += poucos();
  html += '<ol class="achados">' + A.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ol>";

  // Pontos de atenção (hipóteses)
  var P = [];
  if (ctx.valido && !ctx.poucos && ctx.I12) P.push("<b>" + esc(decodificar("tipo_via", ctx.I12.via)) + " + " + esc(rotSemHora("turno", ctx.I12.turno).toLowerCase()) + "</b> é a combinação mais letal entre as que têm pelo menos " + MIN_SIN_FRASE + " sinistros: " + fmtDec(ctx.I12.letalidade) + " óbitos a cada 100 sinistros (" + fmtNum(ctx.I12.sinistros) + " sinistros).");
  if (!ctx.poucos && ins.I10) P.push("O horário com mais mortes é <b>" + DIAS_LONGO[ins.I10.d] + ", das " + ins.I10.h + "h às " + (ins.I10.h + 1) + "h</b> (" + fmtNum(ins.I10.v) + " óbitos no período).");
  if (ctx.valido && !ctx.poucos && ctx.okConc) P.push("Vias administradas por <b>concessionárias</b> concentram " + fmtPct(ins.I16.pct_obitos) + " dos óbitos com apenas " + fmtPct(ins.I16.pct_sinistros) + " dos sinistros — uma hipótese a investigar com os responsáveis por essas vias.");
  var M = DADOS.modelo;
  if (M && M.status !== "ausente" && M.ranking && M.ranking.municipios && M.ranking.municipios.length && c.municipio === null) {
    var t = M.ranking.municipios[0];
    P.push("No ranking de prioridade (" + (M.metodo_ranking === "modelo" ? "com inteligência artificial" : "por indicadores") + ", 2019–2025), <b>" + esc(decodificar("municipio", t.municipio)) + "</b> aparece em 1º lugar (nota " + t.score + " de 100).");
  }
  if (P.length) html += leitura(P, "Pontos de atenção (para investigar)");
  html += '<p class="nota">Associação não é causa: os padrões indicam onde e quando os sinistros graves se concentram, não o porquê. Use-os para orientar fiscalização, engenharia e campanhas, sempre confirmando com estudos locais.</p>';
  return html;
}

// ---------- 2. Guia ----------
function secGuia(ctx, num, s) {
  var incl = SECOES.filter(function (x) { return cfg.secoes.indexOf(x.id) >= 0; });
  var html = cabSecao(num, s);
  html += "<p>Este boletim resume os registros oficiais de sinistros de trânsito do <b>Infosiga-SP</b> para " + esc(ctx.recorte) + ", no período <b>" + esc(ctx.periodo) + "</b>. Todos os números foram calculados automaticamente a partir dos dados abertos, com as mesmas regras do painel interativo do projeto.</p>";
  html += "<h3>Conteúdo</h3><ul class=\"sumario\">" + incl.map(function (x, i) { return "<li><b>" + String(i + 1).padStart(2, "0") + "</b>" + esc(x.titulo) + "</li>"; }).join("") + "</ul>";
  html += "<h3>Palavras-chave</h3>";
  html += '<dl class="glossario">' +
    "<dt>Sinistro</dt><dd>Qualquer ocorrência de trânsito registrada: colisão, atropelamento, choque contra objeto, tombamento etc. O termo substitui “acidente”, porque a maioria desses eventos é evitável.</dd>" +
    "<dt>Óbito</dt><dd>Pessoa que morreu em decorrência do sinistro (no local ou depois, conforme o registro do Infosiga).</dd>" +
    "<dt>Sinistro fatal</dt><dd>Sinistro com pelo menos uma morte.</dd>" +
    "<dt>Letalidade</dt><dd><b>Óbitos a cada 100 sinistros.</b> Mede a gravidade: quanto maior, mais chance de um sinistro terminar em morte. É a melhor medida para comparar lugares, horários e tipos de via de tamanhos diferentes.</dd>" +
    "<dt>Óbitos por 100 mil hab.</dt><dd>Taxa que leva em conta o tamanho da população (Censo IBGE 2022). Permite comparar municípios grandes e pequenos.</dd>" +
    "<dt>Notificação</dt><dd>Registro simplificado, quase sempre sem dados das vítimas. Conta como sinistro, mas não aparece nos gráficos de vítimas.</dd>" +
    "<dt>“Não informado”</dt><dd>Campo vazio no registro. Aparece em cinza nas contagens e fica fora das taxas, para não distorcer a comparação.</dd>" +
    "<dt>RMBS</dt><dd>Região Metropolitana da Baixada Santista: Bertioga, Cubatão, Guarujá, Itanhaém, Mongaguá, Peruíbe, Praia Grande, Santos e São Vicente.</dd>" +
  "</dl>";
  html += leitura([
    "Cada seção começa com uma pergunta e duas caixas: <b>O que é</b> (o que o gráfico mede) e <b>Como ler</b> (como interpretar).",
    "As caixas vermelhas, como esta, trazem a <b>conclusão em linguagem simples</b>, com os números do recorte escolhido.",
    "Barras em <b>vermelho</b> indicam os valores mais altos; em <b>âmbar</b>, valores intermediários; em <b>cinza claro</b>, dados sem informação ou com poucos casos."
  ], "Como este boletim está organizado");
  return html;
}

// ---------- 3. Evolução ----------
function secEvolucao(ctx, num, s) {
  var anos = DADOS.meta.anos.slice(), f = ctx.f, inc = anoIncompleto();
  var fSemAno = Object.assign({}, f, { ano: null });
  var serie = anos.map(function (a) {
    var S = sinistrosDe(fSemAno, { anoIni: a, anoFim: a });
    return { ano: a, sinistros: S.length, obitos: somar(S, "n_obitos") };
  });
  var moto = {};
  vitimasDe(fSemAno, { ignorarAno: true }).forEach(function (i) {
    if (VC.gravidade[i] === IDX.fatal && VC.modo_vitima[i] === IDX.moto) moto[VC.ano[i]] = (moto[VC.ano[i]] || 0) + VC.n[i];
  });
  function colunas(campo, filtroAno) {
    var lista = serie.filter(filtroAno);
    var max = Math.max.apply(null, lista.map(function (x) { return x[campo]; }).concat([1]));
    return '<div class="colunas">' + lista.map(function (x) {
      var sel = x.ano >= ctx.per[0] && x.ano <= ctx.per[1];
      return '<div class="c' + (sel ? " sel" : "") + (x.ano === inc ? " inc" : "") + '"><span class="v">' + fmtNum(x[campo]) + '</span><div class="b" style="height:' + (x[campo] / max * 100).toFixed(1) + '%"></div></div>';
    }).join("") + '</div><div class="eixo-anos">' + lista.map(function (x) { return "<span>" + x.ano + "</span>"; }).join("") + "</div>";
  }
  var legenda = '<div class="legenda"><span><i style="background:#b20000"></i>período do boletim</span><span><i style="background:#c3cbd1"></i>demais anos</span>' + (inc ? '<span><i style="background:repeating-linear-gradient(45deg,#c3cbd1,#c3cbd1 2px,#e3e7ea 2px,#e3e7ea 4px)"></i>' + inc + " incompleto (até " + MESES_C[mesFim() - 1].toLowerCase() + ")</span>" : "") + "</div>";
  var html = cabSecao(num, s);
  html += explica("Número de óbitos e de sinistros registrados em cada ano, com os mesmos filtros de recorte do boletim (município, tipo de via, notificações).",
    "Compare a altura das colunas. As vermelhas são os anos do período escolhido. Uma coluna listrada indica ano incompleto: não compare com anos inteiros.");
  html += '<div class="duas-col">' +
    bloco("Óbitos por ano", ctx.recorteCurto + (ctx.via ? " · vias: " + esc(ctx.via.toLowerCase()) : "") + " · todos os anos", colunas("obitos", function () { return true; })) +
    bloco("Sinistros por ano", "desde " + inicioNaoFatais() + " (antes só há registros fatais)", colunas("sinistros", function (x) { return x.ano >= inicioNaoFatais(); })) +
    "</div>" + legenda;

  // tabela
  var linhas = serie.filter(function (x) { return x.ano >= ctx.per[0] && x.ano <= ctx.per[1]; });
  html += bloco("Números do período", "", '<table class="tab"><thead><tr><th>Ano</th><th class="n">Sinistros</th><th class="n">Óbitos</th><th class="n">Letalidade</th><th class="n">Óbitos de motociclistas</th></tr></thead><tbody>' +
    linhas.map(function (x) {
      var ok = x.ano >= inicioNaoFatais();
      return "<tr><td>" + x.ano + (x.ano === inc ? " *" : "") + '</td><td class="n">' + (ok ? fmtNum(x.sinistros) : "—") + '</td><td class="n">' + fmtNum(x.obitos) + '</td><td class="n">' + (ok && x.sinistros ? fmtDec(x.obitos / x.sinistros * 100) : "—") + '</td><td class="n">' + fmtNum(moto[x.ano] || 0) + "</td></tr>";
    }).join("") + "</tbody></table>" + (linhas.some(function (x) { return x.ano === inc; }) ? '<p class="nota">* ano incompleto (até ' + MESES_C[mesFim() - 1].toLowerCase() + ").</p>" : ""));

  // leitura
  var P = [];
  var completos = serie.filter(function (x) { return x.ano !== inc && x.ano >= ctx.per[0] && x.ano <= ctx.per[1]; });
  if (completos.length >= 2) {
    var a = completos[0], b = completos[completos.length - 1];
    var d = a.obitos ? (b.obitos - a.obitos) / a.obitos * 100 : null;
    P.push("Entre " + a.ano + " e " + b.ano + ", os óbitos " + (d === null ? "variaram" : Math.abs(d) < 0.5 ? "ficaram estáveis" : (d > 0 ? "<b>subiram " + fmtDec(d) + "%</b>" : "<b>caíram " + fmtDec(-d) + "%</b>")) + " (de " + fmtNum(a.obitos) + " para " + fmtNum(b.obitos) + ").");
    var pico = completos.slice().sort(function (x, y) { return y.obitos - x.obitos; })[0], vale = completos.slice().sort(function (x, y) { return x.obitos - y.obitos; })[0];
    P.push("O ano com mais mortes foi <b>" + pico.ano + "</b> (" + fmtNum(pico.obitos) + "); o com menos, " + vale.ano + " (" + fmtNum(vale.obitos) + ").");
    if (moto[a.ano] && moto[b.ano] !== undefined && moto[a.ano] >= 10) {
      var dm = (moto[b.ano] - moto[a.ano]) / moto[a.ano] * 100;
      P.push("Os óbitos de <b>motociclistas</b> foram de " + fmtNum(moto[a.ano]) + " para " + fmtNum(moto[b.ano]) + " (" + (dm > 0 ? "+" : "") + fmtDec(dm) + "%).");
    }
  } else if (ctx.ind.variacao_ano && ctx.ind.variacao_ano.obitos !== null) {
    var vo = ctx.ind.variacao_ano.obitos;
    P.push("Em " + ctx.per[0] + " foram <b>" + fmtNum(ctx.obitos) + " óbitos</b>, " + (Math.abs(vo) < 0.5 ? "praticamente o mesmo" : (vo > 0 ? fmtDec(vo) + "% a mais" : fmtDec(-vo) + "% a menos")) + " que no período de comparação (" + esc(ctx.ind.nota_variacao) + ").");
  }
  if (ctx.poucos) P.push("Com poucos óbitos por ano, pequenas variações absolutas viram grandes variações percentuais: leia as tendências com cautela.");
  html += leitura(P);
  return html;
}

// ---------- 4. Municípios ----------
function secMunicipios(ctx, num, s) {
  var dic = DADOS.meta.dicionarios.municipio, fBase = Object.assign({}, ctx.f, { municipio: null });
  var SR = sinistrosDe(fBase), obR = somar(SR, "n_obitos"), letR = SR.length ? obR / SR.length * 100 : null;
  var linhas = dic.map(function (d, m) {
    var S = sinistrosDe(Object.assign({}, fBase, { municipio: m }));
    var ob = somar(S, "n_obitos"), fat = somar(S, "fatal");
    return { m: m, sinistros: S.length, obitos: ob, fatais: fat, letalidade: S.length ? ob / S.length * 100 : null,
      taxa: d.populacao ? ob / ctx.nAnos / d.populacao * 100000 : null, pop: d.populacao };
  });
  linhas.forEach(function (x) {
    x.status = !ctx.valido || x.sinistros < MIN_SIN || letR === null ? null : (x.letalidade >= 1.5 * letR ? "critico" : (x.letalidade > letR ? "atencao" : "ok"));
  });
  var porOb = linhas.slice().sort(function (a, b) { return b.obitos - a.obitos; });
  var html = cabSecao(num, s);
  html += explica("Óbitos, letalidade e taxa por habitante de cada um dos 9 municípios, no mesmo período e com os mesmos filtros (exceto o de município, para permitir a comparação).",
    "O <b>volume</b> (óbitos) depende do tamanho da cidade. Para comparar cidades diferentes, olhe a <b>letalidade</b> (gravidade de cada sinistro) e a <b>taxa por 100 mil habitantes</b> (risco para a população).");
  var selo = { critico: '<span class="selo critico">crítico</span>', atencao: '<span class="selo atencao">atenção</span>', ok: '<span class="selo ok">abaixo da média</span>' };
  html += bloco("Quadro comparativo", "ordenado por número de óbitos" + (ctx.c.municipio !== null ? " · em destaque: " + esc(ctx.recorte) : ""),
    '<table class="tab"><thead><tr><th>Município</th><th class="n">Sinistros</th><th class="n">Óbitos</th><th class="n">Letalidade</th><th class="n">Óbitos/100 mil hab./ano</th><th>Situação</th></tr></thead><tbody>' +
    porOb.map(function (x) {
      return '<tr' + (x.m === ctx.c.municipio ? ' class="realce"' : "") + "><td>" + esc(dic[x.m].rotulo) + '</td><td class="n">' + (ctx.valido ? fmtNum(x.sinistros) : "—") + '</td><td class="n">' + fmtNum(x.obitos) + '</td><td class="n">' + (ctx.valido ? fmtDec(x.letalidade) : "—") + '</td><td class="n">' + (x.taxa !== null ? fmtDec(x.taxa) : "—") + "</td><td>" + (x.status ? selo[x.status] : "—") + "</td></tr>";
    }).join("") +
    '<tr><td><b>RMBS</b></td><td class="n"><b>' + (ctx.valido ? fmtNum(SR.length) : "—") + '</b></td><td class="n"><b>' + fmtNum(obR) + '</b></td><td class="n"><b>' + (ctx.valido ? fmtDec(letR) : "—") + '</b></td><td class="n"><b>' + (populacaoDe(fBase) ? fmtDec(obR / ctx.nAnos / populacaoDe(fBase) * 100000) : "—") + "</b></td><td></td></tr>" +
    '</tbody></table><p class="nota">Situação: <b>crítico</b> = letalidade pelo menos 1,5× a média da RMBS; <b>atenção</b> = acima da média; municípios com menos de ' + MIN_SIN + " sinistros ficam sem classificação. A taxa por habitante usa a população do Censo 2022 e é uma média anual" + (ctx.incluiIncompleto ? " (o ano incompleto puxa a média para baixo)" : "") + ".</p>");

  var porTaxa = linhas.filter(function (x) { return x.taxa !== null; }).sort(function (a, b) { return b.taxa - a.taxa; });
  var maxT = porTaxa.length ? porTaxa[0].taxa : 1;
  var colA = bloco("Óbitos por 100 mil habitantes (por ano)", "risco para quem vive no município", barras(porTaxa.map(function (x) {
    return { rotulo: dic[x.m].rotulo, valor: x.taxa, texto: fmtDec(x.taxa), cor: corPorValor(x.taxa, maxT), realce: x.m === ctx.c.municipio };
  }), { max: maxT }));
  var colB = "";
  if (ctx.valido) {
    var porLet = linhas.filter(function (x) { return x.sinistros > 0; }).sort(function (a, b) { return b.letalidade - a.letalidade; });
    var maxL = porLet.length ? porLet[0].letalidade : 1;
    colB = bloco("Letalidade (óbitos/100 sinistros)", "gravidade de cada sinistro", barras(porLet.map(function (x) {
      return { rotulo: dic[x.m].rotulo, valor: x.letalidade, texto: fmtDec(x.letalidade), cor: corPorValor(x.letalidade, maxL), realce: x.m === ctx.c.municipio, cinza: x.sinistros < MIN_SIN };
    }), { max: maxL }));
  } else {
    colB = bloco("Óbitos", "volume no período", barras(porOb.map(function (x) { return { rotulo: dic[x.m].rotulo, valor: x.obitos, texto: fmtNum(x.obitos), realce: x.m === ctx.c.municipio }; })));
  }
  html += '<div class="duas-col">' + colA + colB + "</div>";

  var P = [];
  if (porOb[0] && porOb[0].obitos) {
    var empate = porOb.filter(function (x) { return x.obitos === porOb[0].obitos; });
    P.push((empate.length > 1 ? "<b>" + empate.map(function (x) { return esc(dic[x.m].rotulo); }).join(" e ") + "</b> empatam com o maior número de óbitos" : "<b>" + esc(dic[porOb[0].m].rotulo) + "</b> tem o maior número de óbitos") + " (" + fmtNum(porOb[0].obitos) + "), o que reflete em parte o tamanho da população.");
  }
  if (porTaxa.length) P.push("Considerando a população, o maior risco está em <b>" + esc(dic[porTaxa[0].m].rotulo) + "</b> (" + fmtDec(porTaxa[0].taxa) + " óbitos por 100 mil habitantes ao ano) e o menor em " + esc(dic[porTaxa[porTaxa.length - 1].m].rotulo) + " (" + fmtDec(porTaxa[porTaxa.length - 1].taxa) + ").");
  var crit = linhas.filter(function (x) { return x.status === "critico"; });
  if (crit.length) P.push("Com letalidade crítica (≥ 1,5× a média regional de " + fmtDec(letR) + "): <b>" + crit.map(function (x) { return esc(dic[x.m].rotulo); }).join(", ") + "</b>. Municípios do litoral sul têm mais trechos de rodovia, onde os sinistros são mais graves.");
  if (ctx.c.municipio !== null) {
    var sel = linhas[ctx.c.municipio], pos = porOb.indexOf(sel) + 1;
    P.push(esc(dic[sel.m].rotulo) + " ocupa a <b>" + pos + "ª posição</b> em número de óbitos entre os 9 municípios" + (sel.taxa !== null ? ", com " + fmtDec(sel.taxa) + " óbitos por 100 mil habitantes ao ano" : "") + ".");
  }
  html += leitura(P);
  return html;
}

// ---------- 5. Vítimas ----------
function secVitimas(ctx, num, s) {
  var V = ctx.V, g = ctx.gravs, base = ctx.c.gravidade_vitima === "fatal" ? "óbitos" : "óbitos e feridos graves";
  var html = cabSecao(num, s);
  html += explica("Perfil das pessoas que " + (ctx.c.gravidade_vitima === "fatal" ? "morreram" : "morreram ou ficaram gravemente feridas") + ": meio de transporte, idade e sexo.",
    "Cada barra mostra a parcela do total de " + base + ". “Não informado” aparece em cinza. Registros do tipo notificação quase nunca trazem dados de vítimas e não entram aqui.");
  var modo = vitimasPor(V, "modo_vitima", g), tot = modo.total;
  if (tot < MIN_OBITOS) html += poucos();
  var itens = Object.keys(modo.mapa).map(function (k) { return { idx: +k, n: modo.mapa[k] }; }).sort(function (a, b) { return b.n - a.n; });
  var maxM = itens.length ? itens[0].n : 1;
  html += bloco("Por meio de transporte", "parcela dos " + fmtNum(tot) + " " + base, barras(itens.map(function (x) {
    return { rotulo: decodificar("modo_vitima", x.idx), valor: x.n, texto: fmtPct(tot ? x.n / tot * 100 : null) + " · " + fmtNum(x.n), cor: corPorValor(x.n, maxM), cinza: x.idx === IDX.nd.modo_vitima };
  }), { max: maxM }));

  var faixa = vitimasPor(V, "faixa_etaria", g), sexo = vitimasPor(V, "sexo", g);
  var nF = DADOS.meta.dicionarios.faixa_etaria.length, maxF = 1;
  for (var i = 0; i < nF; i++) maxF = Math.max(maxF, faixa.mapa[i] || 0);
  var colA = bloco("Por faixa etária", base, barras(DADOS.meta.dicionarios.faixa_etaria.map(function (d, i) {
    var n = faixa.mapa[i] || 0;
    return { rotulo: d.rotulo, valor: n, texto: fmtPct(faixa.total ? n / faixa.total * 100 : null), cor: "#5d6d78", cinza: i === IDX.nd.faixa_etaria };
  }), { max: maxF }));
  var maxS = 1; DADOS.meta.dicionarios.sexo.forEach(function (d, i) { maxS = Math.max(maxS, sexo.mapa[i] || 0); });
  var colB = bloco("Por sexo", base, barras(DADOS.meta.dicionarios.sexo.map(function (d, i) {
    var n = sexo.mapa[i] || 0;
    return { rotulo: d.rotulo, valor: n, texto: fmtPct(sexo.total ? n / sexo.total * 100 : null), cor: i === IDX.masculino ? "#3f4f5a" : "#b20000", cinza: i === IDX.nd.sexo };
  }), { max: maxS }));
  html += '<div class="duas-col">' + colA + colB + "</div>";

  // pedestres por idade
  var ped = vitimasPor(V, "faixa_etaria", g, function (k) { return VC.modo_vitima[k] === IDX.pedestre; });
  if (ped.total) {
    var maxP = 1; for (var j = 0; j < nF; j++) maxP = Math.max(maxP, ped.mapa[j] || 0);
    if (ped.total < MIN_OBITOS) html += poucos("Só " + fmtNum(ped.total) + " pedestres neste recorte: as porcentagens abaixo mudam muito com um único caso.");
    html += bloco("Pedestres por faixa etária", "parcela dos " + fmtNum(ped.total) + " pedestres entre os " + base, barras(DADOS.meta.dicionarios.faixa_etaria.map(function (d, i) {
      var n = ped.mapa[i] || 0;
      return { rotulo: d.rotulo, valor: n, texto: fmtPct(n / ped.total * 100) + " · " + fmtNum(n), cor: i === IDX.idoso ? "#b20000" : "#5d6d78", cinza: i === IDX.nd.faixa_etaria };
    }), { max: maxP }));
  }

  var P = [];
  if (tot >= MIN_OBITOS && itens.length) {
    P.push("O grupo com mais " + base + " é o de <b>" + esc(decodificar("modo_vitima", itens[0].idx).toLowerCase()) + "s</b>: " + fmtPct(itens[0].n / tot * 100) + " do total" + (itens[1] ? ", seguido por " + esc(decodificar("modo_vitima", itens[1].idx).toLowerCase()) + "s (" + fmtPct(itens[1].n / tot * 100) + ")" : "") + ".");
    var vuln = (modo.mapa[IDX.moto] || 0) + (modo.mapa[IDX.pedestre] || 0) + (modo.mapa[IDX.bicicleta] || 0);
    P.push("Pedestres, motociclistas e ciclistas — que não têm a proteção de uma carroceria — somam <b>" + fmtPct(vuln / tot * 100) + "</b>. Ciclistas (" + fmtPct((modo.mapa[IDX.bicicleta] || 0) / tot * 100) + ") " + ((modo.mapa[IDX.bicicleta] || 0) > (modo.mapa[IDX.automovel] || 0) ? "superam os" : "ficam abaixo dos") + " ocupantes de automóvel (" + fmtPct((modo.mapa[IDX.automovel] || 0) / tot * 100) + "), uma característica marcante da Baixada Santista.");
    if (sexo.total) P.push("<b>" + fmtPct((sexo.mapa[IDX.masculino] || 0) / sexo.total * 100) + "</b> das vítimas são homens.");
    if (ped.total >= MIN_OBITOS) P.push("Entre os pedestres, <b>" + fmtPct((ped.mapa[IDX.idoso] || 0) / ped.total * 100) + " tinham 60 anos ou mais</b>" + ((ped.mapa[IDX.nd.faixa_etaria] || 0) ? " (" + fmtNum(ped.mapa[IDX.nd.faixa_etaria]) + " sem idade informada)" : "") + ". Travessias mais curtas, tempo de semáforo adequado e iluminação ajudam esse público.");
  }
  html += leitura(P);
  return html;
}

// ---------- 6. Onde ----------
function secOnde(ctx, num, s) {
  var S = ctx.S, ins = ctx.ins;
  var html = cabSecao(num, s);
  html += explica("Gravidade dos sinistros conforme o tipo de via e quem a administra, e um mapa com a concentração dos registros.",
    "Nas barras, compare a <b>letalidade</b>: quanto maior, mais grave é cada sinistro naquele tipo de via. No mapa, as áreas mais escuras têm mais sinistros e os pontos vermelhos são sinistros fatais.");
  if (ctx.valido && ctx.c.tipo_via === null) {
    var r = ins.I06;
    html += '<div class="compara"><div class="lado-c forte"><span class="n">' + fmtDec(r.rodovia) + '</span><span class="r">Rodovias</span><span class="e">óbitos/100 sinistros</span></div>' +
      '<div class="x">' + (r.razao ? fmtDec(r.razao) + "×" : "—") + "<small>mais letal</small></div>" +
      '<div class="lado-c"><span class="n">' + fmtDec(r.urbana) + '</span><span class="r">Vias urbanas</span><span class="e">óbitos/100 sinistros</span></div></div>';
  } else if (ctx.c.tipo_via !== null) {
    html += '<p class="nota">A comparação rodovia × via urbana não aparece porque o boletim está filtrado em vias do tipo “' + esc(ctx.via.toLowerCase()) + "”.</p>";
  }
  var adm = barrasCategoria(S, "administracao", ctx.valido ? "letal" : "obitos", { ordenar: true });
  var admOb = barrasCategoria(S, "administracao", "obitos", { ordenar: true });
  html += '<div class="duas-col">' +
    bloco("Óbitos por administração da via", "quem é responsável pela via", admOb.html) +
    (ctx.valido ? bloco("Letalidade por administração", "óbitos/100 sinistros", adm.html) : "") + "</div>";

  html += bloco("Onde se concentram os sinistros", "cada quadradinho soma os sinistros com coordenada; pontos vermelhos = sinistros fatais", '<img class="mapa-dens" alt="Mapa de concentração dos sinistros" src="' + mapaDensidade(S) + '">' +
    '<div class="legenda"><span><i style="background:#dfe5ea"></i>poucos sinistros</span><span><i style="background:#3f4f5a"></i>muitos sinistros</span><span><i style="background:#b20000;border-radius:50%"></i>sinistro fatal</span></div>');
  var notaMapa = fmtNum(ins.I17.no_mapa) + " sinistros no mapa · " + fmtNum(ins.I17.sem_coord) + " sem coordenada válida.";
  if (ctx.inclui2025) notaMapa += " <b>Em 2025, 41% dos sinistros não têm coordenada</b>: o mapa mostra só parte deles.";
  html += '<p class="nota">' + notaMapa + " Mapa esquemático, sem ruas ao fundo: a forma do litoral aparece pelos próprios registros. O enquadramento cobre 99% dos pontos; registros isolados nas bordas podem ficar de fora.</p>";

  var P = [];
  if (ctx.valido && !ctx.poucos && ctx.c.tipo_via === null && ins.I06.razao) P.push("Nas rodovias, cada sinistro é <b>" + fmtDec(ins.I06.razao) + "× mais letal</b> que nas vias urbanas. Elas concentram " + fmtPct(ins.I06.pct_sinistros_rodovia) + " dos sinistros, mas <b>" + fmtPct(ins.I06.pct_obitos_rodovia) + " das mortes</b>. Velocidades mais altas explicam boa parte dessa diferença.");
  if (ctx.valido && !ctx.poucos && ctx.okConc) P.push("Vias de <b>concessionárias</b> (rodovias pedagiadas) têm " + fmtPct(ins.I16.pct_sinistros) + " dos sinistros e " + fmtPct(ins.I16.pct_obitos) + " dos óbitos (letalidade " + fmtDec(ins.I16.letalidade) + "). É uma hipótese a investigar com os responsáveis, não uma conclusão.");
  if (ctx.poucos) P.push("Poucos casos neste recorte para afirmar um padrão.");
  html += leitura(P);
  return html;
}

/** Mapa de densidade em canvas, devolvido como imagem (imprime bem em qualquer navegador). */
function mapaDensidade(S) {
  var bb = DADOS.meta.bbox || { lat_min: -24.4, lat_max: -23.7, lon_min: -47.2, lon_max: -45.9 };
  var pts = [];
  for (var k = 0; k < S.length; k++) { var i = S[k]; if (SC.lat[i] !== null && SC.lon[i] !== null) pts.push(i); }
  // recorta a área aos pontos (com folga), para municípios isolados ficarem grandes
  var la0 = bb.lat_max, la1 = bb.lat_min, lo0 = bb.lon_max, lo1 = bb.lon_min;
  if (pts.length) {
    var las = pts.map(function (i) { return SC.lat[i]; }).sort(function (a, b) { return a - b; });
    var los = pts.map(function (i) { return SC.lon[i]; }).sort(function (a, b) { return a - b; });
    var q = function (l, p) { return l[Math.min(l.length - 1, Math.max(0, Math.round((l.length - 1) * p)))]; };
    la0 = q(las, 0.005); la1 = q(las, 0.995); lo0 = q(los, 0.005); lo1 = q(los, 0.995);
  }
  if (!pts.length) { la0 = bb.lat_min; la1 = bb.lat_max; lo0 = bb.lon_min; lo1 = bb.lon_max; }
  var padLa = Math.max(0.01, (la1 - la0) * 0.06), padLo = Math.max(0.01, (lo1 - lo0) * 0.06);
  la0 -= padLa; la1 += padLa; lo0 -= padLo; lo1 += padLo;
  var coslat = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
  var W = 1600, H = Math.round(W * (la1 - la0) / ((lo1 - lo0) * coslat));
  H = Math.max(500, Math.min(1100, H));
  var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  var cx = cv.getContext("2d");
  cx.fillStyle = "#ffffff"; cx.fillRect(0, 0, W, H);
  function px(i) { return [(SC.lon[i] - lo0) / (lo1 - lo0) * W, (la1 - SC.lat[i]) / (la1 - la0) * H]; }
  var cel = 12, nx = Math.ceil(W / cel), ny = Math.ceil(H / cel), grade = new Float32Array(nx * ny), max = 0;
  pts.forEach(function (i) {
    var p = px(i);
    if (p[0] < 0 || p[0] >= W || p[1] < 0 || p[1] >= H) return;   // pontos isolados fora do recorte do mapa
    var gx = Math.floor(p[0] / cel), gy = Math.floor(p[1] / cel);
    grade[gy * nx + gx]++; if (grade[gy * nx + gx] > max) max = grade[gy * nx + gx];
  });
  var lmax = Math.log(1 + max) || 1;
  for (var gy = 0; gy < ny; gy++) for (var gx = 0; gx < nx; gx++) {
    var v = grade[gy * nx + gx]; if (!v) continue;
    var t = Math.log(1 + v) / lmax;
    // de cinza-azulado claro (#dfe5ea) a grafite (#3f4f5a)
    var r = Math.round(223 + (63 - 223) * t), g = Math.round(229 + (79 - 229) * t), b = Math.round(234 + (90 - 234) * t);
    cx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
    cx.fillRect(gx * cel, gy * cel, cel - 1, cel - 1);
  }
  // fatais
  cx.fillStyle = "rgba(178,0,0,0.85)"; cx.strokeStyle = "#ffffff"; cx.lineWidth = 1.2;
  pts.forEach(function (i) { if (SC.fatal[i] !== 1) return; var p = px(i); cx.beginPath(); cx.arc(p[0], p[1], 4.2, 0, Math.PI * 2); cx.fill(); cx.stroke(); });
  // rótulos dos municípios na mediana dos pontos
  var porMun = {};
  pts.forEach(function (i) { (porMun[SC.municipio[i]] = porMun[SC.municipio[i]] || []).push(i); });
  cx.font = "600 26px 'Inter Tight', Arial, sans-serif"; cx.textAlign = "center"; cx.textBaseline = "middle";
  Object.keys(porMun).forEach(function (m) {
    var l = porMun[m]; if (l.length < 15) return;
    var la = l.map(function (i) { return SC.lat[i]; }).sort(function (a, b) { return a - b; }), lo = l.map(function (i) { return SC.lon[i]; }).sort(function (a, b) { return a - b; });
    var x = (lo[l.length >> 1] - lo0) / (lo1 - lo0) * W, y = (la1 - la[l.length >> 1]) / (la1 - la0) * H - 34;
    var txt = decodificar("municipio", +m);
    cx.lineWidth = 7; cx.strokeStyle = "rgba(255,255,255,0.92)"; cx.strokeText(txt, x, y);
    cx.fillStyle = "#1f2a30"; cx.fillText(txt, x, y);
  });
  // escala aproximada (10 km)
  var kmPx = W / ((lo1 - lo0) * 111.32 * coslat), bar = 10 * kmPx;
  if (bar < W * 0.4) {
    cx.fillStyle = "#1f2a30"; cx.fillRect(30, H - 40, bar, 6);
    cx.font = "600 22px 'Inter Tight', Arial, sans-serif"; cx.textAlign = "left"; cx.fillText("10 km", 30, H - 60);
  }
  cx.textAlign = "right"; cx.font = "600 22px 'Inter Tight', Arial, sans-serif"; cx.fillStyle = "#5f6b73"; cx.fillText("N ↑", W - 30, 40);
  return cv.toDataURL("image/png");
}

// ---------- 7. Quando ----------
function secQuando(ctx, num, s) {
  var S = ctx.S, ins = ctx.ins, modo = ctx.valido ? "letal" : "obitos";
  var html = cabSecao(num, s);
  html += explica("Distribuição dos sinistros e das mortes pelas horas do dia, dias da semana e meses do ano.",
    "Na grade de calor, cada quadrado é uma hora de um dia da semana: quanto mais vermelho, mais óbitos. Nas barras e na matriz, compare a letalidade (óbitos a cada 100 sinistros).");
  if (!ctx.valido) html += alerta("Antes de " + inicioNaoFatais() + " só há registros fatais: as taxas não são calculadas e os gráficos mostram o número de óbitos.");

  var t = barrasCategoria(S, "turno", modo, {});
  var matriz = "";
  if (ctx.valido) {
    var mt = matrizViaTurno(S), maxC = Math.max.apply(null, mt.celulas.map(function (c) { return c.letalidade || 0; }).concat([0.01]));
    matriz = '<table class="matriz"><thead><tr><th></th>' + mt.turnos.map(function (tt) { return "<th>" + esc(rotSemHora("turno", tt)) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      mt.vias.map(function (v) {
        return '<tr><th class="l">' + esc(decodificar("tipo_via", v)) + "</th>" + mt.turnos.map(function (tt) {
          var c = mt.celulas.filter(function (x) { return x.via === v && x.turno === tt; })[0];
          if (!c || c.letalidade === null) return '<td style="background:#eef1f3;color:#5f6b73">—</td>';
          var r = c.letalidade / maxC, bg = "rgba(178,0,0," + (0.12 + r * 0.88).toFixed(2) + ")", cor = r > 0.45 ? "#fff" : "#1f2a30";
          return '<td style="background:' + bg + ";color:" + cor + '">' + fmtDec(c.letalidade) + "<small>" + fmtNum(c.sinistros) + " sin.</small></td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
  }
  html += '<div class="duas-col">' + bloco(ctx.valido ? "Letalidade por turno" : "Óbitos por turno", ctx.valido ? "óbitos/100 sinistros" : "", t.html) +
    (ctx.valido ? bloco("Tipo de via × turno", "óbitos/100 sinistros · quanto mais escuro, mais letal", matriz) : "") + "</div>";

  // grade de calor
  var gr = heatmapHoraDia(S), maxH = 0;
  gr.forEach(function (l) { l.forEach(function (v) { maxH = Math.max(maxH, v); }); });
  var calor = '<div class="calor"><span></span>' + Array.from({ length: 24 }, function (_, h) { return '<span class="h">' + (h % 3 === 0 ? h + "h" : "") + "</span>"; }).join("");
  for (var d = 0; d < 7; d++) {
    calor += '<span class="d">' + DIAS[d] + "</span>";
    for (var h = 0; h < 24; h++) {
      var v = gr[d][h], r = maxH ? v / maxH : 0;
      calor += '<span class="q" style="background:' + (v ? "rgba(178,0,0," + (0.1 + r * 0.9).toFixed(2) + ")" : "#f1f3f5") + ";color:" + (r > 0.45 ? "#fff" : "#5b2420") + '">' + (v && r >= 0.5 ? v : "") + "</span>";
    }
  }
  calor += "</div>";
  html += bloco("Óbitos por dia da semana e hora", "somente sinistros fatais com hora registrada; os números aparecem nas células mais altas", calor);

  // meses
  var porMes = []; for (var m = 1; m <= 12; m++) porMes.push({ m: m, ob: 0, sin: 0 });
  S.forEach(function (i) { porMes[SC.mes[i] - 1].ob += SC.n_obitos[i]; porMes[SC.mes[i] - 1].sin++; });
  var maxMes = Math.max.apply(null, porMes.map(function (x) { return x.ob; }).concat([1]));
  var colMes = '<div class="colunas" style="height:34mm">' + porMes.map(function (x) {
    var ver = x.m === 12 || x.m <= 2;
    return '<div class="c' + (ver ? " sel" : "") + '"><span class="v">' + fmtNum(x.ob) + '</span><div class="b" style="height:' + (x.ob / maxMes * 100).toFixed(1) + '%"></div></div>';
  }).join("") + '</div><div class="eixo-anos">' + MESES_C.map(function (x) { return "<span>" + x + "</span>"; }).join("") + '</div><div class="legenda"><span><i style="background:#b20000"></i>verão (dez–fev)</span><span><i style="background:#c3cbd1"></i>demais meses</span></div>';
  var fdsUtil = "";
  if (ctx.valido) {
    fdsUtil = '<div class="compara"><div class="lado-c' + (ins.I13.fds > ins.I13.util ? " forte" : "") + '"><span class="n">' + fmtDec(ins.I13.fds) + '</span><span class="r">Fim de semana</span><span class="e">sábado e domingo</span></div><div class="x">×<small>óbitos/100 sin.</small></div><div class="lado-c' + (ins.I13.util > ins.I13.fds ? " forte" : "") + '"><span class="n">' + fmtDec(ins.I13.util) + '</span><span class="r">Dias úteis</span><span class="e">segunda a sexta</span></div></div>' +
      '<div class="compara"><div class="lado-c' + (ins.I14.verao > ins.I14.resto ? " forte" : "") + '"><span class="n">' + fmtDec(ins.I14.verao) + '</span><span class="r">Verão</span><span class="e">dez–fev e Carnaval</span></div><div class="x">×<small>óbitos/100 sin.</small></div><div class="lado-c' + (ins.I14.resto > ins.I14.verao ? " forte" : "") + '"><span class="n">' + fmtDec(ins.I14.resto) + '</span><span class="r">Resto do ano</span><span class="e">demais períodos</span></div></div>';
  }
  html += '<div class="duas-col">' + bloco("Óbitos por mês", "soma do período", colMes) + (fdsUtil ? bloco("Comparações de calendário", "letalidade", fdsUtil) : "") + "</div>";

  var P = [];
  if (!ctx.poucos) {
    if (ins.I10) P.push("O pico de mortes ocorre <b>" + DIAS_LONGO[ins.I10.d] + ", entre " + ins.I10.h + "h e " + (ins.I10.h + 1) + "h</b>. Noites e madrugadas de fim de semana concentram as células mais escuras da grade.");
    if (ctx.valido && ins.I11.madrugada && ins.I11.tarde) P.push("De madrugada, a letalidade é <b>" + fmtDec(ins.I11.madrugada / ins.I11.tarde) + "× a da tarde</b>. Menos trânsito, mais velocidade, menos visibilidade e consumo de álcool são fatores associados.");
    if (ctx.valido && ctx.I12) P.push("Entre as combinações com pelo menos " + MIN_SIN_FRASE + " sinistros, a pior é <b>" + esc(decodificar("tipo_via", ctx.I12.via).toLowerCase()) + " de " + esc(rotSemHora("turno", ctx.I12.turno).toLowerCase()) + "</b>: " + fmtDec(ctx.I12.letalidade) + " óbitos a cada 100 sinistros (" + fmtNum(ctx.I12.sinistros) + " sinistros).");
    var mm = porMes.slice().sort(function (a, b) { return b.ob - a.ob; })[0];
    var media = (porMes.reduce(function (a, x) { return a + x.ob; }, 0) - mm.ob) / 11;
    P.push("<b>" + esc(nomeMes(mm.m)) + "</b> é o mês com mais óbitos (" + fmtNum(mm.ob) + ", contra média de " + fmtDec(media, 0) + " nos outros meses)." +
      (ctx.valido && ins.I14.verao !== null ? (ins.I14.verao > ins.I14.resto * 1.1 ? " No verão a letalidade também é maior." : " Mas a letalidade no verão (" + fmtDec(ins.I14.verao) + ") não é maior que no resto do ano (" + fmtDec(ins.I14.resto) + "): a temporada aumenta o <b>volume</b> de sinistros, não a gravidade de cada um.") : ""));
  } else P.push("Poucos casos neste recorte para afirmar um padrão.");
  html += leitura(P);
  return html;
}

// ---------- 8. Como ----------
function secComo(ctx, num, s) {
  var S = ctx.S, ins = ctx.ins;
  var html = cabSecao(num, s);
  html += explica("Gravidade conforme o tipo de sinistro (colisão, atropelamento, choque) e conforme quem estava envolvido (moto, pedestre, bicicleta, ônibus ou caminhão).",
    "Compare cada barra com a <b>média geral</b>. Um sinistro pode ter mais de um tipo de envolvido; por isso as barras de envolvidos não somam 100%.");
  if (!ctx.valido) {
    html += alerta("Antes de " + inicioNaoFatais() + " só há registros fatais: as taxas não são calculadas. Abaixo, o número de óbitos.");
    html += bloco("Óbitos por tipo de sinistro", "", barrasCategoria(S, "tipo_sinistro", "obitos", { ordenar: true }).html);
    return html;
  }
  var tipo = barrasCategoria(S, "tipo_sinistro", "letal", { ordenar: true });
  var media = ctx.ind.letalidade;
  var env = [["env_pedestre", "Com pedestre"], ["env_bicicleta", "Com bicicleta"], ["env_pesado", "Com ônibus ou caminhão"], ["env_moto", "Com moto"]].map(function (e) {
    var r = letalidadeSe(S, function (i) { return SC[e[0]][i] === 1; });
    return { rotulo: e[1], valor: r.letalidade, sinistros: r.sinistros };
  }).sort(function (a, b) { return (b.valor || 0) - (a.valor || 0); });
  var maxE = Math.max.apply(null, env.map(function (x) { return x.valor || 0; }).concat([media || 0.01]));
  var itensE = env.map(function (x) { return { rotulo: x.rotulo, valor: x.valor, texto: fmtDec(x.valor) + (x.sinistros < MIN_SIN ? " *" : ""), cor: corPorValor(x.valor, maxE), cinza: x.sinistros < MIN_SIN }; });
  itensE.push({ rotulo: "Média geral", valor: media, texto: fmtDec(media), cor: "#8b979f", realce: true });
  html += '<div class="duas-col">' + bloco("Letalidade por tipo de sinistro", "óbitos/100 sinistros", tipo.html) +
    bloco("Letalidade por envolvido", "óbitos/100 sinistros", barras(itensE, { max: maxE, largo: true })) + "</div>";
  var volume = agruparPor(S, "tipo_sinistro").sort(function (a, b) { return b.obitos - a.obitos; });
  html += bloco("Óbitos por tipo de sinistro", "volume no período", barrasCategoria(S, "tipo_sinistro", "obitos", { ordenar: true }).html);

  var P = [];
  if (!ctx.poucos) {
    if (ins.I15.atropelamento) P.push("Os <b>atropelamentos</b> são os mais letais: " + fmtDec(ins.I15.atropelamento) + " óbitos a cada 100, contra " + fmtDec(ins.I15.colisao) + " nas colisões.");
    var moto = env.filter(function (x) { return x.rotulo === "Com moto"; })[0];
    if (moto && moto.valor !== null) P.push("Sinistros com moto têm letalidade de " + fmtDec(moto.valor) + " (média: " + fmtDec(media) + "). " + (Math.abs(moto.valor - media) / media < 0.15 ? "A moto concentra óbitos pelo <b>grande volume</b> de sinistros, não por ser mais letal em cada um." : (moto.valor > media ? "Ou seja, eles são mais graves que a média." : "Ou seja, a moto concentra óbitos pelo volume, não por gravidade maior.")));
    var pes = env.filter(function (x) { return x.rotulo === "Com ônibus ou caminhão"; })[0];
    if (pes && pes.valor !== null && pes.valor > media * 1.5) P.push("Sinistros com <b>ônibus ou caminhão</b> são " + fmtDec(pes.valor / media) + "× mais letais que a média: o peso do veículo pesa no resultado.");
    if (volume[0]) P.push("Em volume, " + esc(decodificar("tipo_sinistro", volume[0].idx).toLowerCase()) + " é o tipo que mais mata (" + fmtNum(volume[0].obitos) + " óbitos).");
  } else P.push("Poucos casos neste recorte para afirmar um padrão.");
  html += leitura(P);
  return html;
}

// ---------- 9. IA ----------
function secIA(ctx, num, s) {
  var M = DADOS.modelo || { status: "ausente" };
  var html = cabSecao(num, s);
  if (M.status === "ausente" || !M.ranking) {
    html += poucos("O modelo de inteligência artificial ainda não foi gerado para estes dados. Esta seção ficará disponível quando o modelo for treinado.");
    return html;
  }
  var dic = DADOS.meta.dicionarios;
  html += alerta("Esta seção usa resultados <b>pré-calculados para 2019–2025 e toda a RMBS</b>. Ela <b>não muda</b> com os filtros do boletim" + (ctx.c.municipio !== null ? "; o município escolhido aparece destacado" : "") + ".");
  var esc_ = M.modelos.filter(function (m) { return m.nome === M.modelo_escolhido; })[0] || M.modelos[0];
  html += explica("Um modelo de aprendizado de máquina (" + esc(esc_ ? esc_.rotulo : "") + ") aprendeu, com " + fmtNum(M.n_amostras) + " sinistros, quais circunstâncias aparecem com mais frequência nos sinistros fatais: tipo de via, horário, dia, mês, município, tipo de sinistro e veículos envolvidos.",
    "Use o modelo para <b>ordenar prioridades</b>, não para prever um sinistro específico. A nota de 0 a 100 combina número de óbitos, letalidade" + (M.metodo_ranking === "modelo" ? " e risco estimado pelo modelo" : "") + ": quanto maior, mais prioritário.");
  if (M.metodo_ranking !== "modelo") html += alerta("O modelo teve desempenho fraco; os rankings abaixo usam <b>só indicadores</b> (óbitos e letalidade), sem o modelo.");

  // fatores
  var fat = (M.shap_categorias || []).filter(function (x) { return x.shap_medio > 0; }).slice(0, 7);
  if (fat.length) html += bloco("Circunstâncias que mais aumentam a chance de um sinistro ser fatal", "segundo o modelo; ao lado, a % real de sinistros fatais nessa circunstância",
    '<ul class="fatores">' + fat.map(function (x) { return '<li><span class="tx"><b>' + esc(x.rotulo_variavel || x.variavel) + ": " + esc(x.rotulo) + "</b> — " + esc(x.explicacao) + '</span><span class="tf">' + (x.taxa_fatal !== undefined ? fmtPct(x.taxa_fatal) : "—") + "<small>fatais · " + fmtNum(x.n) + " sin.</small></span></li>"; }).join("") + "</ul>");
  if ((M.regras_arvore || []).length) html += bloco("Combinações de maior risco", "regras simples extraídas de uma árvore de decisão (grupos com pelo menos 200 sinistros)",
    '<ul class="fatores">' + M.regras_arvore.slice(0, 4).map(function (r) { return '<li><span class="tx">' + esc(r.texto) + '</span><span class="tf">' + fmtNum(r.n) + "<small>sinistros</small></span></li>"; }).join("") + "</ul>");

  // rankings
  var rm = M.ranking.municipios || [];
  html += bloco("Ranking de prioridade — municípios", esc(M.ranking.descricao_score || ""),
    '<table class="tab"><thead><tr><th>#</th><th>Município</th><th class="n">Óbitos</th><th class="n">Letalidade</th><th class="n">Óbitos/100 mil hab./ano</th><th>Nota de prioridade</th></tr></thead><tbody>' +
    rm.map(function (r) { return "<tr" + (r.municipio === ctx.c.municipio ? ' class="realce"' : "") + "><td>" + r.posicao + "º</td><td>" + esc(decodificar("municipio", r.municipio)) + '</td><td class="n">' + fmtNum(r.obitos) + '</td><td class="n">' + fmtDec(r.letalidade) + '</td><td class="n">' + (r.obitos_100mil !== null && r.obitos_100mil !== undefined ? fmtDec(r.obitos_100mil) : "—") + '</td><td><span class="score" style="width:' + (r.score * 0.28).toFixed(1) + 'mm"></span>' + r.score + "</td></tr>"; }).join("") + "</tbody></table>");
  var rp = (M.ranking.periodos || []).slice(0, 8), rf = (M.ranking.perfis || []).slice(0, 8);
  html += '<div class="duas-col">' +
    bloco("Períodos mais críticos", "dia da semana × turno · top 8", '<table class="tab"><thead><tr><th>#</th><th>Quando</th><th class="n">Óbitos</th><th class="n">Nota</th></tr></thead><tbody>' +
      rp.map(function (r) { return "<tr><td>" + r.posicao + "º</td><td>" + esc(decodificar("dia_semana", r.dia_semana)) + " · " + esc(rotSemHora("turno", r.turno).toLowerCase()) + '</td><td class="n">' + fmtNum(r.obitos) + '</td><td class="n">' + r.score + "</td></tr>"; }).join("") + "</tbody></table>") +
    bloco("Perfis de vítima mais críticos", "meio de transporte × idade · top 8", '<table class="tab"><thead><tr><th>#</th><th>Perfil</th><th class="n">Óbitos</th><th class="n">Nota</th></tr></thead><tbody>' +
      rf.map(function (r) { return "<tr><td>" + r.posicao + "º</td><td>" + esc(decodificar("modo_vitima", r.modo_vitima)) + ", " + esc(decodificar("faixa_etaria", r.faixa_etaria)) + (r.faixa_etaria === IDX.idoso ? "" : " anos") + '</td><td class="n">' + fmtNum(r.obitos) + '</td><td class="n">' + r.score + "</td></tr>"; }).join("") + "</tbody></table>") +
  "</div>";

  // qualidade do modelo
  if (esc_) {
    var mt = esc_.metricas || {};
    function mv(k) { return mt[k] ? fmtDec(mt[k].media, 2) : "—"; }
    html += bloco("Qualidade do modelo", "validação cruzada em 5 partes (" + fmtNum(M.n_amostras) + " sinistros, " + fmtNum(M.n_fatais) + " fatais)",
      '<table class="tab"><thead><tr><th>Medida</th><th class="n">Valor</th><th>O que significa</th></tr></thead><tbody>' +
      "<tr><td>ROC-AUC</td><td class=\"n\">" + mv("roc_auc") + "</td><td>Capacidade de separar fatais de não fatais (0,5 = sorteio; 1 = perfeito).</td></tr>" +
      "<tr><td>Recall (fatais)</td><td class=\"n\">" + (mt.recall_fatal ? fmtPct(mt.recall_fatal.media * 100) : "—") + "</td><td>Dos sinistros que foram fatais, quantos o modelo apontou como de alto risco.</td></tr>" +
      "<tr><td>Precisão (fatais)</td><td class=\"n\">" + (mt.precisao_fatal ? fmtPct(mt.precisao_fatal.media * 100) : "—") + "</td><td>Dos apontados como alto risco, quantos foram de fato fatais (a média geral é " + fmtPct((M.linha_base.taxa_fatal || 0) * (M.linha_base.taxa_fatal < 1 ? 100 : 1)) + ").</td></tr>" +
      "<tr><td>PR-AUC</td><td class=\"n\">" + mv("pr_auc") + "</td><td>Qualidade geral para achar os casos raros (fatais); comparar com a taxa de fatais.</td></tr>" +
      "</tbody></table>");
  }
  var lim = (M.limitacoes || []).filter(function (x) { return /causa|Faltam|ordenar/.test(x); });
  if (lim.length) html += leitura(lim.map(esc), "Limites do modelo");
  return html;
}

// ---------- 10. Método ----------
function secMetodo(ctx, num, s) {
  var meta = DADOS.meta, q = meta.qualidade || {}, c = ctx.c;
  var html = cabSecao(num, s);
  html += "<h3>Fonte dos dados</h3><p>" + esc(meta.fonte || "Infosiga-SP") + ". Recorte: os 9 municípios da RMBS, de " + esc((meta.cobertura || {}).inicio || "") + " a " + esc((meta.cobertura || {}).fim || "") + ". Base processada em " + esc(String(meta.gerado_em || "").slice(0, 10).split("-").reverse().join("/")) + ".</p>";
  html += "<h3>Filtros usados neste boletim</h3>";
  html += '<table class="tab"><tbody>' +
    "<tr><td>Período</td><td>" + esc(ctx.periodo) + "</td></tr>" +
    "<tr><td>Recorte</td><td>" + esc(ctx.recorte) + "</td></tr>" +
    "<tr><td>Tipo de via</td><td>" + esc(ctx.via || "Todas") + "</td></tr>" +
    "<tr><td>Notificações</td><td>" + (c.incluir_notificacoes ? "Incluídas" : "Excluídas (a letalidade fica maior, pois o total de sinistros diminui)") + "</td></tr>" +
    "<tr><td>Base dos gráficos de vítimas</td><td>" + (c.gravidade_vitima === "fatal" ? "Óbitos" : "Óbitos e feridos graves") + "</td></tr>" +
    "<tr><td>Registros analisados</td><td>" + fmtNum(ctx.S.length) + " sinistros · " + fmtNum(ctx.V.reduce(function (a, i) { return a + VC.n[i]; }, 0)) + " pessoas envolvidas</td></tr>" +
    "</tbody></table>";
  html += "<h3>Como os indicadores são calculados</h3>";
  html += '<table class="tab"><thead><tr><th>Indicador</th><th>Fórmula</th></tr></thead><tbody>' +
    "<tr><td>Sinistros</td><td>Número de registros (só a partir de 2019).</td></tr>" +
    "<tr><td>Óbitos</td><td>Soma das vítimas fatais de cada sinistro.</td></tr>" +
    "<tr><td>Letalidade</td><td>Óbitos ÷ sinistros × 100. Categorias “Não informado” ficam fora.</td></tr>" +
    "<tr><td>Óbitos por 100 mil hab.</td><td>Óbitos ÷ anos do período ÷ população (Censo 2022) × 100.000.</td></tr>" +
    "<tr><td>Variação</td><td>(valor do ano − valor do ano anterior) ÷ valor do ano anterior × 100. Para " + (anoIncompleto() || "o ano incompleto") + ", compara-se o mesmo intervalo de meses do ano anterior.</td></tr>" +
    "</tbody></table>";
  html += "<h3>Limitações e cuidados</h3><ul>" + (meta.notas || []).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>";
  html += "<h3>Qualidade dos dados</h3><ul>" +
    "<li>" + fmtDec(q.pct_coord_validas) + "% dos sinistros têm coordenada válida (" + fmtNum(q.n_sem_coord) + " sem coordenada e " + fmtNum(q.n_fora_bbox) + " fora da área da RMBS).</li>" +
    "<li>" + fmtNum(q.n_sem_hora) + " sinistros sem hora registrada.</li>" +
    "<li>" + fmtNum(q.n_sem_pessoas) + " sinistros sem nenhuma pessoa associada (quase todos notificações).</li></ul>";
  html += leitura([
    "Fatec Rubens Lara. <i>" + esc(c.titulo.trim() || "Boletim de Segurança Viária") + "</i> — " + esc(ctx.recorte) + ", " + esc(ctx.periodo) + ". Observatório Viário, Faculdade de Tecnologia Rubens Lara / Centro Paula Souza, " + new Date().getFullYear() + ". Dados: Infosiga-SP.",
  ], "Como citar");
  if (DADOS.meta.mock) html += alerta("<b>DADOS FICTÍCIOS:</b> este boletim foi gerado com dados de desenvolvimento e não deve ser divulgado.");
  return html;
}

var GERADORES = { resumo: secResumo, guia: secGuia, evolucao: secEvolucao, municipios: secMunicipios, vitimas: secVitimas, onde: secOnde, quando: secQuando, como: secComo, ia: secIA, metodo: secMetodo };

// ======================================================================
// montagem
// ======================================================================
function cssStr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ") + '"'; }

function atualizarPagina(ctx) {
  var tit = cfg.titulo.trim() || "Boletim de Segurança Viária";
  var fonte = "font-family: 'Inter Tight', Arial, sans-serif; font-size: 7.5pt; color: #5f6b73;";
  $("estilo-pagina").textContent =
    "@page { @top-left { content: " + cssStr("Fatec Rubens Lara · Centro Paula Souza") + "; " + fonte + " }" +
    " @top-right { content: " + cssStr(tit + " · " + ctx.recorteCurto + " · " + ctx.periodo) + "; " + fonte + " }" +
    " @bottom-left { content: " + cssStr("Fonte: Infosiga-SP · gerado em " + hojeCurto()) + "; " + fonte + " }" +
    " @bottom-right { content: \"Página \" counter(page) \" de \" counter(pages); " + fonte + " } }" +
    " @page capa { margin: 0; @top-left { content: none } @top-right { content: none } @bottom-left { content: none } @bottom-right { content: none } }";
  var nome = ["Boletim", "Seguranca_Viaria", ctx.recorteCurto, ctx.periodo.split(" ")[0]].join("_")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_–-]+/g, "_").replace(/–/g, "-");
  document.title = nome;
}

function gerar() {
  var ctx = montarContexto();
  var html = htmlCapa(ctx), n = 0;
  SECOES.forEach(function (s) {
    if (cfg.secoes.indexOf(s.id) < 0) return;
    n++;
    var corpo;
    try { corpo = GERADORES[s.id](ctx, n, s); }
    catch (e) { console.error(e); corpo = cabSecao(n, s) + poucos("Não foi possível montar esta seção com os filtros escolhidos."); }
    html += '<section class="folha secao" data-secao="' + s.id + '">' + corpo + "</section>";
  });
  $("documento").innerHTML = html;
  $("documento").classList.toggle("quebra-secao", !!cfg.quebra);
  $("contagem-secoes").textContent = "capa + " + n + " seç" + (n === 1 ? "ão" : "ões");
  atualizarPagina(ctx);
}

// ======================================================================
// controles
// ======================================================================
function opcoesSelect(sel, lista, valor) {
  sel.innerHTML = lista.map(function (o) { return '<option value="' + esc(o.v) + '"' + (String(o.v) === String(valor) ? " selected" : "") + ">" + esc(o.t) + "</option>"; }).join("");
}

function lerUrlBoletim() {
  var q = new URLSearchParams(location.search);
  function int(k) { var v = parseInt(q.get(k), 10); return isNaN(v) ? null : v; }
  var anos = DADOS.meta.anos;
  if (int("ano") !== null && anos.indexOf(int("ano")) >= 0) { cfg.modo = "ano"; cfg.ano = int("ano"); }
  if (int("ano_inicio") !== null && anos.indexOf(int("ano_inicio")) >= 0) cfg.ano_inicio = int("ano_inicio");
  if (int("ano_fim") !== null && anos.indexOf(int("ano_fim")) >= 0) cfg.ano_fim = int("ano_fim");
  var m = int("municipio");
  if (m !== null && m >= 0 && m < DADOS.meta.dicionarios.municipio.length) cfg.municipio = m;
  var tv = int("tipo_via");
  if (tv !== null && tv !== IDX.nd.tipo_via && DADOS.meta.dicionarios.tipo_via[tv]) cfg.tipo_via = tv;
  if (q.has("incluir_notificacoes")) cfg.incluir_notificacoes = q.get("incluir_notificacoes") === "1" || q.get("incluir_notificacoes") === "true";
  if (q.get("gravidade_vitima") === "fatal_grave") cfg.gravidade_vitima = "fatal_grave";
  if (q.get("quebra") === "1") cfg.quebra = true;
  if (q.has("secoes")) {
    var ids = q.get("secoes").split(",").filter(function (x) { return GERADORES[x]; });
    if (ids.length) cfg.secoes = ids;
  }
}

function montarControles() {
  var anos = DADOS.meta.anos, inc = anoIncompleto();
  var opAnos = anos.map(function (a) { return { v: a, t: a + (a < inicioNaoFatais() ? " (só óbitos)" : "") + (a === inc ? " (até " + MESES_C[mesFim() - 1].toLowerCase() + ")" : "") }; });
  opcoesSelect($("b-ano"), opAnos, cfg.ano);
  opcoesSelect($("b-ano-ini"), opAnos, cfg.ano_inicio);
  opcoesSelect($("b-ano-fim"), opAnos, cfg.ano_fim);
  opcoesSelect($("b-municipio"), [{ v: "", t: "Toda a RMBS (9 municípios)" }].concat(DADOS.meta.dicionarios.municipio.map(function (d, i) { return { v: i, t: d.rotulo }; })), cfg.municipio === null ? "" : cfg.municipio);
  opcoesSelect($("b-tipo-via"), [{ v: "", t: "Todas as vias" }].concat(DADOS.meta.dicionarios.tipo_via.map(function (d, i) { return { v: i, t: d.rotulo }; }).filter(function (o) { return o.v !== IDX.nd.tipo_via; })), cfg.tipo_via === null ? "" : cfg.tipo_via);
  $("b-gravidade").value = cfg.gravidade_vitima;
  $("b-notificacoes").checked = cfg.incluir_notificacoes;
  document.querySelector('input[name="b-modo"][value="' + cfg.modo + '"]').checked = true;
  $("lista-secoes").innerHTML = SECOES.map(function (s) {
    return '<label class="check"><input type="checkbox" value="' + s.id + '"' + (cfg.secoes.indexOf(s.id) >= 0 ? " checked" : "") + "><span>" + esc(s.titulo) + "<small>" + esc(s.pergunta) + "</small></span></label>";
  }).join("");
  if (DADOS.meta.mock) $("aviso-mock").hidden = false;

  function ler() {
    cfg.modo = document.querySelector('input[name="b-modo"]:checked').value;
    cfg.ano = +$("b-ano").value;
    cfg.ano_inicio = +$("b-ano-ini").value;
    cfg.ano_fim = +$("b-ano-fim").value;
    if (cfg.ano_fim < cfg.ano_inicio) { var t = cfg.ano_fim; cfg.ano_fim = cfg.ano_inicio; cfg.ano_inicio = t; $("b-ano-ini").value = cfg.ano_inicio; $("b-ano-fim").value = cfg.ano_fim; }
    cfg.municipio = $("b-municipio").value === "" ? null : +$("b-municipio").value;
    cfg.tipo_via = $("b-tipo-via").value === "" ? null : +$("b-tipo-via").value;
    cfg.gravidade_vitima = $("b-gravidade").value;
    cfg.incluir_notificacoes = $("b-notificacoes").checked;
    cfg.secoes = Array.prototype.map.call(document.querySelectorAll("#lista-secoes input:checked"), function (x) { return x.value; });
    cfg.titulo = $("b-titulo").value; cfg.edicao = $("b-edicao").value; cfg.autor = $("b-autor").value;
    cfg.destino = $("b-destino").value; cfg.apresentacao = $("b-apresentacao").value;
    cfg.quebra = $("b-quebra").checked;
    sincronizar();
    agendar();
  }
  var timer = null;
  function agendar() { clearTimeout(timer); timer = setTimeout(gerar, 180); }
  $("b-quebra").checked = cfg.quebra;
  document.querySelectorAll(".opcoes select, .opcoes input[type=checkbox], .opcoes input[type=radio]").forEach(function (x) { x.addEventListener("change", ler); });
  document.querySelectorAll(".opcoes input[type=text], .opcoes textarea").forEach(function (x) { x.addEventListener("input", ler); });
  document.querySelectorAll("[data-atalho]").forEach(function (b) {
    b.addEventListener("click", function () {
      var a = b.getAttribute("data-atalho"), ult = anoCompleto();
      document.querySelector('input[name="b-modo"][value="' + (a === "ultimo" ? "ano" : "intervalo") + '"]').checked = true;
      if (a === "ultimo") $("b-ano").value = ult;
      else if (a === "2023-2025") { $("b-ano-ini").value = ult - 2; $("b-ano-fim").value = ult; }
      else { var p = a.split("-"); $("b-ano-ini").value = p[0]; $("b-ano-fim").value = p[1]; }
      ler();
    });
  });
  $("sec-todas").addEventListener("click", function () { document.querySelectorAll("#lista-secoes input").forEach(function (x) { x.checked = true; }); ler(); });
  $("sec-essencial").addEventListener("click", function () {
    document.querySelectorAll("#lista-secoes input").forEach(function (x) { x.checked = SECOES.filter(function (s) { return s.id === x.value; })[0].essencial; }); ler();
  });
  $("b-gerar").addEventListener("click", function () {
    if (!cfg.secoes.length && !confirm("Nenhuma seção marcada: o PDF terá só a capa. Continuar?")) return;
    gerar();
    // espera o navegador montar as imagens (mapa) antes de abrir a janela de impressão
    setTimeout(function () { window.print(); }, 250);
  });
  sincronizar();
}

function sincronizar() {
  $("campo-ano").hidden = cfg.modo !== "ano";
  $("campo-intervalo").hidden = cfg.modo !== "intervalo";
  var per = cfg.modo === "ano" ? [cfg.ano, cfg.ano] : [cfg.ano_inicio, cfg.ano_fim], av = [];
  if (per[0] < inicioNaoFatais()) av.push("Antes de " + inicioNaoFatais() + " só há registros fatais: total de sinistros e taxas aparecem como “—”.");
  if (anoIncompleto() && per[1] >= anoIncompleto()) av.push(anoIncompleto() + " vai só até " + MESES_C[mesFim() - 1].toLowerCase() + ".");
  $("aviso-periodo").innerHTML = av.map(esc).join("<br>");
  $("aviso-periodo").hidden = !av.length;
  var q = new URLSearchParams();
  if (cfg.municipio !== null) q.set("municipio", cfg.municipio);
  if (cfg.modo === "ano") q.set("ano", cfg.ano); else { q.set("ano_inicio", cfg.ano_inicio); q.set("ano_fim", cfg.ano_fim); }
  if (!cfg.incluir_notificacoes) q.set("incluir_notificacoes", "0");
  $("link-voltar").href = "index.html?" + q.toString();
}

function iniciar() {
  if (!carregarDados()) {
    $("documento").innerHTML = '<section class="folha"><p>Os dados não foram encontrados. Gere <code>web/data/data.js</code> com o pipeline (python src/pipeline.py).</p></section>';
    return;
  }
  var ult = anoCompleto();
  cfg.ano = ult; cfg.ano_fim = Math.min(cfg.ano_fim, ult);
  lerUrlBoletim();
  montarControles();
  gerar();
}

document.addEventListener("DOMContentLoaded", iniciar);
