// Verifica web/data/data.js do jeito que o FRONT vai usá-lo (AGENTS.md §2.2 e §3).
// Uso: node src/verificar_contrato.js   (na raiz do repositório). Sai com código 1 se algo falhar.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const arquivo = path.join(__dirname, "..", "web", "data", "data.js");
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(arquivo, "utf8"), ctx); // igual a um <script>, sem fetch
const D = ctx.window.INFOSIGA_DATA;

let falhas = 0;
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FALHA"} ${msg}`); if (!cond) falhas++; };
const perto = (a, b, tol = 0.05) => a !== null && b !== null && Math.abs(a - b) <= tol;
const r1 = (x) => Math.round(x * 10) / 10;

// --- Estrutura
ok(D && D.meta && D.sinistros && D.vitimas && D.modelo, "window.INFOSIGA_DATA tem meta, sinistros, vitimas, modelo");
ok(D.meta.mock === false, "meta.mock === false (faixa de dados fictícios não aparece)");
ok(D.meta.versao_contrato === "1.0", "versao_contrato 1.0");
for (const t of ["sinistros", "vitimas"]) {
  const n = D[t].n;
  ok(Object.values(D[t].colunas).every((a) => a.length === n), `${t}: todas as colunas têm n=${n}`);
}
const dic = D.meta.dicionarios;
ok(dic.municipio[7].rotulo === "Santos" && dic.municipio[7].cod_ibge === 3548500, "dicionário municipio[7] = Santos");
ok(dic.administracao[1].codigo === "CONCESSIONÁRIA", "administracao[1] = CONCESSIONÁRIA (com acento)");
const decodificar = (campo, idx) => (idx === null ? "—" : dic[campo][idx].rotulo);
ok(decodificar("turno", 0) === "Madrugada (0h–6h)", "decodificar('turno', 0)");

// --- Totais por ano (o que o autoteste do FRONT faz)
const S = D.sinistros.colunas;
const nS = D.sinistros.n;
for (const ref of D.meta.checagens.por_ano) {
  let n = 0, ob = 0, fat = 0;
  for (let i = 0; i < nS; i++) if (S.ano[i] === ref.ano) { n++; ob += S.n_obitos[i]; fat += S.fatal[i]; }
  ok(n === ref.sinistros && ob === ref.obitos && fat === ref.sinistros_fatais,
     `por_ano ${ref.ano}: ${n} sinistros, ${ob} óbitos, ${fat} fatais`);
}

// --- Insights recalculados no "navegador" (filtro padrão 2019–2025)
const ins = Object.fromEntries(D.meta.checagens.insights.map((x) => [x.id, x.valor]));
const idxS = [...Array(nS).keys()].filter((i) => S.ano[i] >= 2019 && S.ano[i] <= 2025);
const V = D.vitimas.colunas;
const FATAL = 0, MOTO = 1, PED = 0, ND_VIA = 2;
let obF = 0, obMoto = 0;
for (let i = 0; i < D.vitimas.n; i++) {
  if (V.ano[i] < 2019 || V.ano[i] > 2025 || V.gravidade[i] !== FATAL) continue;
  obF += V.n[i]; if (V.modo_vitima[i] === MOTO) obMoto += V.n[i];
}
ok(perto(r1(obMoto / obF * 100), ins.I01), `I01 motociclistas ${r1(obMoto / obF * 100)}% = ${ins.I01}`);

function letalidadePor(idx, campo, ndIdx) {
  const acc = {};
  for (const i of idx) {
    const k = S[campo][i]; if (k === ndIdx) continue;
    (acc[k] ||= { s: 0, o: 0 }); acc[k].s++; acc[k].o += S.n_obitos[i];
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, r1(v.o / v.s * 100)]));
}
const lv = letalidadePor(idxS, "tipo_via", ND_VIA);
ok(perto(lv[1], ins.I06), `I06 letalidade rodovia ${lv[1]} = ${ins.I06}`);
const lt = letalidadePor(idxS, "turno", 4);
ok(perto(lt[0], ins.I11), `I11 letalidade madrugada ${lt[0]} = ${ins.I11}`);
let tot = 0, ob = 0;
for (const i of idxS) { tot++; ob += S.n_obitos[i]; }
ok(perto(r1(ob / tot * 100), 3.2), `letalidade 2019–2025 com notificações ${r1(ob / tot * 100)} ≈ 3,17`);
const semNotif = idxS.filter((i) => S.tipo_registro[i] !== 2);
const obSN = semNotif.reduce((a, i) => a + S.n_obitos[i], 0);
ok(perto(Math.round(obSN / semNotif.length * 10000) / 100, 4.37, 0.01), `letalidade sem notificações ${(obSN / semNotif.length * 100).toFixed(2)} = 4,37`);

// --- Mapa: coordenadas
const comCoord = idxS.filter((i) => S.lat[i] !== null).length;
ok(comCoord === ins.I17, `I17 ${comCoord} sinistros no mapa = ${ins.I17}`);
const bb = D.meta.bbox;
ok(S.lat.every((v, i) => v === null || (v >= bb.lat_min && v <= bb.lat_max && S.lon[i] >= bb.lon_min && S.lon[i] <= bb.lon_max)),
   "todas as coordenadas não nulas estão dentro do bbox");

// --- Modelo
const M = D.modelo;
ok(["ok", "fraco", "ausente"].includes(M.status), `modelo.status = ${M.status}`);
if (M.status !== "ausente") {
  ok(M.modelos.length === 2 && M.modelos.some((m) => m.nome === M.modelo_escolhido), "modelos e modelo_escolhido");
  const ordenado = (arr, k) => arr.every((x, i) => i === 0 || arr[i - 1][k] >= x[k]);
  ok(ordenado(M.importancias, "importancia") && ordenado(M.shap_global, "media_abs"), "importâncias e SHAP em ordem decrescente");
  for (const k of ["municipios", "periodos", "perfis"]) {
    const r = M.ranking[k];
    ok(r.length > 0 && r.every((x, i) => x.posicao === i + 1 && x.score >= 0 && x.score <= 100), `ranking.${k}: ${r.length} itens, posições 1..n, score 0–100`);
  }
  ok(M.ranking.municipios.length === 9, "ranking traz os 9 municípios");
  const proibidas = ["n_obitos", "n_graves", "tipo_registro", "administracao"];
  ok(!M.variaveis.some((v) => proibidas.includes(v.variavel)), "modelo não usa variáveis que vazam o desfecho");
}

const mb = fs.statSync(arquivo).size / 1048576;
ok(mb < 5, `data.js com ${mb.toFixed(2)} MB (< 5 MB)`);
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo: data.js segue o contrato.");
process.exit(falhas ? 1 : 0);
