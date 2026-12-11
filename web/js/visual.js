/* visual.js — FRONT
 * Gráficos desenhados com HTML/CSS (mesmo visual do artefato: barras finas, grade de calor, matrizes).
 */
"use strict";

var COR = {
  azul: "#417be3", azulClaro: "#7fa6f0", ambar: "#e0a040", vermelho: "#ef6b61", vermelhoEsc: "#c9372c",
  cinza: "#5d6d7e", trilho: "#232c3c", barraAno: "#26385a",
  // paleta fixa de gravidade (AGENTS.md §5.5), usada onde a gravidade é o assunto
  fatal: "#C0392B", grave: "#E67E22", leve: "#F1C40F", neutro: "#5D6D7E"
};

function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function el(id) { return document.getElementById(id); }
function vazio(msg) { return '<div class="vazio">' + esc(msg || "Nenhum sinistro com estes filtros.") + "</div>"; }

/** Cor por severidade (mesma regra do artefato: vermelho ≥ alto, âmbar ≥ médio, azul abaixo). */
function corSeveridade(v, max) {
  if (!max) return COR.azul;
  var r = v / max;
  return r >= 0.66 ? COR.vermelho : (r >= 0.4 ? COR.ambar : COR.azul);
}

/**
 * Barras horizontais. itens: [{rotulo, valor, texto, cor, cinza}]
 * opts: {larga, max}
 */
function barrasHorizontais(itens, opts) {
  opts = opts || {};
  if (!itens.length) return vazio(opts.vazio);
  var max = opts.max || Math.max.apply(null, itens.map(function (x) { return x.valor || 0; })) || 1;
  return itens.map(function (x) {
    var w = Math.max(0, Math.min(100, (x.valor || 0) / max * 100));
    return '<div class="barra-l' + (opts.larga ? " larga" : "") + (x.cinza ? " cinza" : "") + '" title="' + esc(x.dica || "") + '">' +
      '<span class="rot-b">' + esc(x.rotulo) + "</span>" +
      '<div class="trilho-b"><div style="width:' + w.toFixed(1) + "%;" + (x.cor && !x.cinza ? "background:" + x.cor : "") + '"></div></div>' +
      '<span class="v">' + esc(x.texto) + "</span></div>";
  }).join("");
}

/** Cor da grade de calor (vermelho com opacidade, como no artefato). */
function corCalor(v) { return "rgba(239, 107, 97, " + (0.08 + Math.max(0, Math.min(1, v)) * 0.82).toFixed(2) + ")"; }

/** Cor de letalidade para a matriz via × turno: azul (baixo) → âmbar → vermelho (alto). */
function corLetalidade(v, max) {
  if (v === null) return "#1a2130";
  var r = max ? Math.min(1, v / max) : 0;
  if (r < 0.33) return "rgba(65, 123, 227, " + (0.35 + r * 1.2).toFixed(2) + ")";
  if (r < 0.66) return "rgba(224, 160, 64, " + (0.45 + (r - 0.33) * 1.2).toFixed(2) + ")";
  return "rgba(239, 107, 97, " + (0.6 + (r - 0.66) * 1.1).toFixed(2) + ")";
}

/** Paleta categórica para modos de vítima (distinguíveis também por luminosidade). */
var COR_MODO = ["#7fa6f0", "#ef6b61", "#e0a040", "#3f5f9e", "#9b7fd6", "#5fc29a", "#8a96a8", "#4a5466"];
