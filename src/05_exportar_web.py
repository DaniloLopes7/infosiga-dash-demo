"""B3/B4 — Junta meta, sinistros, vitimas e modelo em web/data/data.js (window.INFOSIGA_DATA).

Entrada: web/data/meta.json, sinistros.json, vitimas.json (03) e modelo.json (04, opcional).
Se modelo.json não existir, exporta `modelo.status = "ausente"` (AGENTS.md §3.5).
Também valida o contrato antes de gravar: se algo estiver fora do formato, nada é gravado.
"""
from __future__ import annotations

import json
import sys

from comum import DICIONARIOS, DIR_WEB_DATA, VERSAO_CONTRATO, ler_json

CAMPOS_SINISTROS = ["id", "ano", "mes", "dia_semana", "hora", "turno", "municipio", "tipo_via",
                    "tipo_sinistro", "tipo_registro", "administracao", "info_incompleta", "fatal",
                    "n_obitos", "n_graves", "n_leves", "env_moto", "env_pedestre", "env_bicicleta",
                    "env_pesado", "verao", "lat", "lon"]
CAMPOS_VITIMAS = ["ano", "municipio", "tipo_via", "gravidade", "modo_vitima", "sexo", "faixa_etaria", "n"]
LIMITE_MB = 5.0


def modelo_ausente() -> dict:
    return {
        "status": "ausente", "metodo_ranking": "indicadores", "alvo": "fatal", "periodo": None,
        "n_amostras": 0, "n_fatais": 0, "validacao": None, "variaveis": [], "modelos": [],
        "modelo_escolhido": None, "linha_base": {"taxa_fatal": None}, "importancias": [],
        "shap_global": [], "shap_categorias": [], "regras_arvore": [],
        "ranking": {"municipios": [], "periodos": [], "perfis": [], "descricao_score": ""},
        "limitacoes": ["O modelo ainda não foi gerado (rode src/04_modelo.py)."],
    }


def validar_tabela(nome: str, tab: dict, campos: list[str], dic: dict[str, str]) -> list[str]:
    erros = []
    n = tab.get("n")
    cols = tab.get("colunas", {})
    if list(cols) != campos:
        erros.append(f"{nome}: campos {list(cols)} ≠ contrato {campos}")
    for c, arr in cols.items():
        if len(arr) != n:
            erros.append(f"{nome}.{c}: comprimento {len(arr)} ≠ n={n}")
        if c in dic:
            k = len(DICIONARIOS[dic[c]])
            ruins = [x for x in arr if x is not None and not (0 <= x < k)]
            if ruins:
                erros.append(f"{nome}.{c}: índices fora do dicionário {dic[c]}: {ruins[:5]}")
    return erros


def validar(meta: dict, sin: dict, vit: dict, mod: dict) -> list[str]:
    erros = []
    if meta.get("versao_contrato") != VERSAO_CONTRATO:
        erros.append("versao_contrato diferente")
    if meta.get("mock") is not False:
        erros.append("meta.mock precisa ser false nos dados reais")
    for campo, pares in DICIONARIOS.items():
        got = [d["codigo"] for d in meta["dicionarios"].get(campo, [])]
        if got != [c for c, _ in pares]:
            erros.append(f"dicionário {campo} fora da ordem do §3.2")
    cat_s = {c: c for c in ["dia_semana", "turno", "municipio", "tipo_via", "tipo_sinistro",
                            "tipo_registro", "administracao"]}
    cat_v = {c: c for c in ["municipio", "tipo_via", "gravidade", "modo_vitima", "sexo", "faixa_etaria"]}
    erros += validar_tabela("sinistros", sin, CAMPOS_SINISTROS, cat_s)
    erros += validar_tabela("vitimas", vit, CAMPOS_VITIMAS, cat_v)
    # Totais por ano batem com as tabelas
    cs = sin["colunas"]
    for ref in meta["checagens"]["por_ano"]:
        idx = [i for i, a in enumerate(cs["ano"]) if a == ref["ano"]]
        if len(idx) != ref["sinistros"] or sum(cs["n_obitos"][i] for i in idx) != ref["obitos"]:
            erros.append(f"checagens.por_ano {ref['ano']} não bate com a tabela sinistros")
    if mod.get("status") not in ("ok", "fraco", "ausente"):
        erros.append("modelo.status inválido")
    if mod.get("metodo_ranking") not in ("modelo", "indicadores"):
        erros.append("modelo.metodo_ranking inválido")
    return erros


def main() -> int:
    meta = ler_json(DIR_WEB_DATA / "meta.json")
    sin = ler_json(DIR_WEB_DATA / "sinistros.json")
    vit = ler_json(DIR_WEB_DATA / "vitimas.json")
    p_mod = DIR_WEB_DATA / "modelo.json"
    mod = ler_json(p_mod) if p_mod.exists() else modelo_ausente()

    erros = validar(meta, sin, vit, mod)
    if erros:
        print("ERRO: contrato violado, data.js NÃO foi gravado:")
        for e in erros:
            print("  -", e)
        return 1

    dados = {"meta": meta, "sinistros": sin, "vitimas": vit, "modelo": mod}
    corpo = json.dumps(dados, separators=(",", ":"), ensure_ascii=False)
    js = ("// Gerado por src/05_exportar_web.py — não editar à mão. Contrato: AGENTS.md §3.\n"
          f"window.INFOSIGA_DATA={corpo};\n")
    dest = DIR_WEB_DATA / "data.js"
    dest.write_text(js, encoding="utf-8", newline="\n")
    mb = dest.stat().st_size / 1024 / 1024
    print(f"OK {dest.name}: {mb:.2f} MB · sinistros={sin['n']} vitimas={vit['n']} modelo={mod['status']}")
    if mb > LIMITE_MB:
        print(f"AVISO: data.js passou de {LIMITE_MB} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
