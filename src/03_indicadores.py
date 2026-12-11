"""B3 — Indicadores, insights e tabelas da web.

Entrada:  data/processed/rmbs_sinistros.parquet, rmbs_pessoas.parquet (saída do 02)
Saídas:   web/data/meta.json       (§3.1 + §3.2, com meta.checagens)
          web/data/sinistros.json  (§3.3, colunar)
          web/data/vitimas.json    (§3.4, colunar)
          reports/fichas_indicadores.md (§4 e §4.1: definição + valor encontrado × referência)
"""
from __future__ import annotations

from datetime import datetime

import numpy as np
import pandas as pd

from comum import (
    ANO_FIM_PADRAO, ANO_INCOMPLETO, ANO_INI_PADRAO, BBOX, DIR_REPORTS, DIR_WEB_DATA, FONTE,
    FONTE_POPULACAO, INICIO_NAO_FATAIS, ND, NOMES_MES, POPULACAO_2022, PQ_PESSOAS, PQ_SINISTROS,
    VERSAO_CONTRATO, codificar, codigos, dicionarios_meta, fmt_br, gravar_json, pct, rotulo,
)

# Ordem dos campos em sinistros (§3.3)
CAMPOS_SINISTROS = ["id", "ano", "mes", "dia_semana", "hora", "turno", "municipio", "tipo_via",
                    "tipo_sinistro", "tipo_registro", "administracao", "info_incompleta", "fatal",
                    "n_obitos", "n_graves", "n_leves", "env_moto", "env_pedestre", "env_bicicleta",
                    "env_pesado", "verao", "lat", "lon"]
CATEGORICOS_SINISTROS = ["dia_semana", "turno", "municipio", "tipo_via", "tipo_sinistro",
                         "tipo_registro", "administracao"]
CAMPOS_VITIMAS = ["ano", "municipio", "tipo_via", "gravidade", "modo_vitima", "sexo", "faixa_etaria"]

# Valores de referência de AGENTS.md §4.1 (RMBS, 2019–2025, notificações incluídas)
REFERENCIAS = {
    "I01": 40.0, "I02": 27.0, "I03": 16.7, "I04": 35.5, "I05": 83.0, "I06": 8.1, "I07": 76.0,
    "I08": 300, "I09": 6.6, "I10": None, "I11": 7.1, "I12": 15.3, "I13": 3.8, "I14": 204,
    "I15": 9.9, "I16": 43.0, "I17": None,
}


# ---------------------------------------------------------------------------
# Cálculos (sobre os parquets, com códigos em texto)
# ---------------------------------------------------------------------------
def letalidade(df: pd.DataFrame) -> float | None:
    return pct(df["n_obitos"].sum(), len(df), 1)


def letalidade_por(df: pd.DataFrame, campo: str, excluir_nd: bool = True) -> pd.DataFrame:
    """[{campo, sinistros, obitos, letalidade}] — sem "Não informado" (§4 regra 1)."""
    sub = df[df[campo] != ND] if excluir_nd else df
    g = sub.groupby(campo).agg(sinistros=("id", "size"), obitos=("n_obitos", "sum")).reset_index()
    g["letalidade"] = (g["obitos"] / g["sinistros"] * 100).round(1)
    return g


def calcular_insights(S: pd.DataFrame, P: pd.DataFrame, S_todos: pd.DataFrame, P_todos: pd.DataFrame) -> list[dict]:
    """S/P = filtro padrão (2019–2025, RMBS, notificações incluídas).
    S_todos/P_todos = 2015–2026 (só para a série do I07)."""
    ins: list[dict] = []

    def add(id_, valor, descricao, unidade, detalhes=None):
        ins.append({"id": id_, "valor": valor, "descricao": descricao, "unidade": unidade,
                    "detalhes": detalhes or {}})

    # Vítimas fatais
    F = P[P["gravidade"] == "FATAL"]
    n_f = len(F)
    por_modo = F["modo_vitima"].value_counts()
    det_modo = {m: {"obitos": int(por_modo.get(m, 0)), "pct": pct(por_modo.get(m, 0), n_f)} for m in codigos("modo_vitima")}
    add("I01", pct(por_modo.get("MOTOCICLETA", 0), n_f), "% dos óbitos que são motociclistas", "%",
        {"obitos": int(por_modo.get("MOTOCICLETA", 0)), "total_obitos": n_f, "por_modo": det_modo})
    add("I02", pct(por_modo.get("PEDESTRE", 0), n_f), "% dos óbitos que são pedestres", "%",
        {"obitos": int(por_modo.get("PEDESTRE", 0)), "total_obitos": n_f})
    add("I03", pct(por_modo.get("BICICLETA", 0), n_f), "% dos óbitos que são ciclistas", "%",
        {"obitos": int(por_modo.get("BICICLETA", 0)), "total_obitos": n_f,
         "pct_automovel": pct(por_modo.get("AUTOMOVEL", 0), n_f)})

    ped = F[F["modo_vitima"] == "PEDESTRE"]
    idosos = int((ped["faixa_etaria"] == "60+").sum())
    add("I04", pct(idosos, len(ped)), "% dos pedestres mortos com 60 anos ou mais", "%",
        {"pedestres_60_mais": idosos, "pedestres_mortos": len(ped),
         "pedestres_sem_idade": int((ped["faixa_etaria"] == ND).sum())})

    sexo = F["sexo"].value_counts()
    add("I05", pct(sexo.get("MASCULINO", 0), n_f), "% dos óbitos do sexo masculino", "%",
        {s: int(sexo.get(s, 0)) for s in codigos("sexo")})

    # Rodovia × urbana
    lv = letalidade_por(S, "tipo_via").set_index("tipo_via")
    rod, urb = lv.loc["ESTRADAS E RODOVIAS"], lv.loc["VIAS URBANAS"]
    n_rod = int((S["tipo_via"] == "ESTRADAS E RODOVIAS").sum())
    add("I06", float(rod["letalidade"]), "Letalidade em rodovias (óbitos por 100 sinistros)", "óbitos/100 sinistros",
        {"letalidade_urbana": float(urb["letalidade"]),
         "razao_rodovia_urbana": round(float(rod["obitos"] / rod["sinistros"]) / float(urb["obitos"] / urb["sinistros"]), 1),
         "pct_sinistros_rodovia": pct(n_rod, len(S)),
         "pct_obitos_rodovia": pct(rod["obitos"], S["n_obitos"].sum()),
         "excluidos_nao_informado": int((S["tipo_via"] == ND).sum())})

    # Tendência (série completa 2015–2026)
    serie = S_todos.groupby("ano")["n_obitos"].sum()
    moto = P_todos[(P_todos["gravidade"] == "FATAL") & (P_todos["modo_vitima"] == "MOTOCICLETA")].groupby("ano").size()
    m21, m24 = int(moto.get(2021, 0)), int(moto.get(2024, 0))
    add("I07", pct(m24 - m21, m21), "Variação % dos óbitos de motociclistas, 2021 → 2024", "%",
        {"obitos_por_ano": {int(a): int(v) for a, v in serie.items()},
         "obitos_moto_por_ano": {int(a): int(moto.get(a, 0)) for a in serie.index},
         "ano_incompleto": ANO_INCOMPLETO})

    # Municípios
    om = S.groupby("municipio")["n_obitos"].sum().sort_values(ascending=False)
    add("I08", int(om.iloc[0]), "Maior nº de óbitos entre os municípios", "óbitos",
        {"obitos_por_municipio": {m: int(v) for m, v in om.items()}})
    lm = letalidade_por(S, "municipio").sort_values("letalidade", ascending=False)
    add("I09", float(lm.iloc[0]["letalidade"]), "Maior letalidade entre os municípios", "óbitos/100 sinistros",
        {"municipio_maior": lm.iloc[0]["municipio"], "municipio_menor": lm.iloc[-1]["municipio"],
         "letalidade_por_municipio": dict(zip(lm["municipio"], lm["letalidade"].astype(float)))})

    # Dia × hora (fatais)
    fat = S[(S["fatal"] == 1) & S["hora"].notna()]
    cel = fat.groupby(["dia_semana", "hora"])["n_obitos"].sum().sort_values(ascending=False)
    top = [{"dia_semana": d, "hora": int(h), "obitos": int(v)} for (d, h), v in cel.head(5).items()]
    add("I10", int(cel.iloc[0]), "Óbitos na célula dia × hora de pico", "óbitos",
        {"picos": top, "sem_hora_excluidos": int(((S["fatal"] == 1) & S["hora"].isna()).sum())})

    lt = letalidade_por(S, "turno").set_index("turno")
    add("I11", float(lt.loc["MADRUGADA", "letalidade"]), "Letalidade de madrugada", "óbitos/100 sinistros",
        {"letalidade_por_turno": lt["letalidade"].astype(float).to_dict(),
         "razao_madrugada_tarde": round(float(lt.loc["MADRUGADA", "letalidade"] / lt.loc["TARDE", "letalidade"]), 1),
         "excluidos_nao_informado": int((S["turno"] == ND).sum())})

    sub = S[(S["tipo_via"] != ND) & (S["turno"] != ND)]
    mvt = sub.groupby(["tipo_via", "turno"]).agg(sinistros=("id", "size"), obitos=("n_obitos", "sum"))
    mvt["letalidade"] = (mvt["obitos"] / mvt["sinistros"] * 100).round(1)
    add("I12", float(mvt.loc[("ESTRADAS E RODOVIAS", "MADRUGADA"), "letalidade"]),
        "Letalidade em rodovia de madrugada", "óbitos/100 sinistros",
        {"matriz": [{"tipo_via": v, "turno": t, **{k: (float(x) if k == "letalidade" else int(x)) for k, x in r.items()}}
                    for (v, t), r in mvt.iterrows()]})

    fds = S["dia_semana"].isin(["SAB", "DOM"])
    add("I13", letalidade(S[fds]), "Letalidade no fim de semana (sáb–dom)", "óbitos/100 sinistros",
        {"letalidade_dias_uteis": letalidade(S[~fds])})

    om_mes = S.groupby("mes")["n_obitos"].sum()
    add("I14", int(om_mes.get(12, 0)), "Óbitos em dezembro (soma 2019–2025)", "óbitos",
        {"media_outros_meses": round(float(om_mes.drop(12).mean()), 0),
         "obitos_por_mes": {NOMES_MES[m - 1]: int(v) for m, v in om_mes.items()},
         "letalidade_verao": letalidade(S[S["verao"] == 1]), "letalidade_resto": letalidade(S[S["verao"] == 0])})

    ltp = letalidade_por(S, "tipo_sinistro").set_index("tipo_sinistro")
    env = {e: letalidade(S[S[e] == 1]) for e in ["env_pedestre", "env_bicicleta", "env_pesado", "env_moto"]}
    add("I15", float(ltp.loc["ATROPELAMENTO", "letalidade"]), "Letalidade de atropelamentos", "óbitos/100 sinistros",
        {"letalidade_por_tipo": ltp["letalidade"].astype(float).to_dict(), "letalidade_por_envolvido": env,
         "letalidade_geral": letalidade(S)})

    con = S[S["administracao"] == "CONCESSIONÁRIA"]
    la = letalidade_por(S, "administracao").set_index("administracao")
    add("I16", pct(con["n_obitos"].sum(), S["n_obitos"].sum()), "% dos óbitos em vias de concessionária", "%",
        {"pct_sinistros": pct(len(con), len(S)), "obitos": int(con["n_obitos"].sum()),
         "letalidade": float(la.loc["CONCESSIONÁRIA", "letalidade"]),
         "letalidade_por_administracao": la["letalidade"].astype(float).to_dict(),
         "obitos_nao_informado": int(S.loc[S["administracao"] == ND, "n_obitos"].sum())})

    com = int(S["lat"].notna().sum())
    add("I17", com, "Sinistros com coordenada válida (no mapa)", "sinistros",
        {"fora_do_mapa": len(S) - com,
         "sem_coordenada": int((S["coord_status"] == "sem").sum()),
         "fora_bbox": int((S["coord_status"] == "fora").sum()),
         "pct_sem_coord_por_ano": {int(a): pct((g["coord_status"] == "sem").sum(), len(g)) for a, g in S.groupby("ano")}})
    return ins


# ---------------------------------------------------------------------------
# Exportação colunar
# ---------------------------------------------------------------------------
def colunar(df: pd.DataFrame, campos: list[str]) -> dict:
    cols = {}
    for c in campos:
        s = df[c]
        if c in ("lat", "lon"):
            cols[c] = [None if pd.isna(x) else round(float(x), 5) for x in s]
        else:
            cols[c] = [None if pd.isna(x) else int(x) for x in s]
    return {"n": len(df), "colunas": cols}


def tabela_sinistros(S: pd.DataFrame) -> dict:
    df = S.sort_values(["data", "id"]).copy()
    for c in CATEGORICOS_SINISTROS:
        df[c] = codificar(df[c], c)
    return colunar(df, CAMPOS_SINISTROS)


def tabela_vitimas(P: pd.DataFrame) -> dict:
    df = P.copy()
    for c in CAMPOS_VITIMAS[1:]:
        df[c] = codificar(df[c], c)
    g = df.groupby(CAMPOS_VITIMAS).size().rename("n").reset_index()
    return colunar(g, CAMPOS_VITIMAS + ["n"])


def construir_meta(S: pd.DataFrame, insights: list[dict]) -> dict:
    anos = sorted(int(a) for a in S["ano"].unique())
    fim = S["data"].max()
    por_ano = []
    for a in anos:
        g = S[S["ano"] == a]
        por_ano.append({"ano": a, "sinistros": len(g), "obitos": int(g["n_obitos"].sum()),
                        "sinistros_fatais": int(g["fatal"].sum()),
                        "sinistros_sem_notificacoes": int((g["tipo_registro"] != "NOTIFICACAO").sum())})
    s25 = S[S["ano"] == 2025]
    return {
        "versao_contrato": VERSAO_CONTRATO,
        "mock": False,
        "gerado_em": datetime.now().replace(microsecond=0).isoformat(),
        "fonte": FONTE,
        "cobertura": {"inicio": f"{S['data'].min():%Y-%m}", "fim": f"{fim:%Y-%m}",
                      "inicio_nao_fatais": INICIO_NAO_FATAIS, "ano_incompleto": ANO_INCOMPLETO},
        "anos": anos,
        "bbox": BBOX,
        "dicionarios": dicionarios_meta(),
        "checagens": {
            "por_ano": por_ano,
            "insights": insights,
            "filtros_insights": {"ano_inicio": ANO_INI_PADRAO, "ano_fim": ANO_FIM_PADRAO,
                                 "municipio": None, "incluir_notificacoes": True},
        },
        "qualidade": {
            "pct_coord_validas": round(float(S["lat"].notna().mean() * 100), 1),
            "n_sem_hora": int(S["hora"].isna().sum()),
            "n_sem_coord": int((S["coord_status"] == "sem").sum()),      # vazia na fonte
            "n_fora_bbox": int((S["coord_status"] == "fora").sum()),     # descartada (lat/lon = null)
            "n_sem_pessoas": None,  # preenchido em main()
            "pct_sem_coord_2025": pct((s25["coord_status"] == "sem").sum(), len(s25)),
        },
        "notas": [
            "Antes de 2019 o Infosiga registra apenas sinistros fatais; não fatais só a partir de 2019.",
            f"{ANO_INCOMPLETO} vai só até {fim:%m/%Y}: compare com o mesmo período do ano anterior.",
            f"Em 2025, {fmt_br(pct((s25['coord_status'] == 'sem').sum(), len(s25)), 0)}% dos sinistros não têm "
            "coordenada: o mapa mostra só parte deles.",
            "Notificações (NOTIFICACAO) quase nunca têm pessoas associadas: contam como sinistros, "
            "mas não aparecem nos gráficos de vítimas.",
            "Categorias \"Não informado\" ficam fora das taxas (letalidade, % fatais): nos registros fatais "
            "elas são muito mais frequentes, o que distorce a taxa.",
            "Coordenadas fora da área da RMBS (bbox) foram descartadas.",
            FONTE_POPULACAO,
        ],
    }


# ---------------------------------------------------------------------------
# Relatório
# ---------------------------------------------------------------------------
def fichas(S: pd.DataFrame, insights: list[dict]) -> str:
    L: list[str] = []
    L.append("# Fichas dos indicadores e insights\n")
    L.append(f"> Gerado por `src/03_indicadores.py` em {datetime.now():%Y-%m-%d %H:%M}. "
             "Definições de AGENTS.md §4 e §4.1. Valores com o filtro padrão: RMBS inteira, "
             f"{ANO_INI_PADRAO}–{ANO_FIM_PADRAO}, notificações incluídas.\n")
    L.append("## 1. Indicadores (§4)\n")
    L.append("`S` = sinistros filtrados. `V` = vítimas (pessoas) filtradas.\n")
    n, o, f = len(S), int(S["n_obitos"].sum()), int(S["fatal"].sum())
    sn = S[S["tipo_registro"] != "NOTIFICACAO"]
    pop = sum(POPULACAO_2022)
    anos = ANO_FIM_PADRAO - ANO_INI_PADRAO + 1
    rows = [
        ("total_sinistros", "Sinistros", "count(S)", "só anos ≥ 2019", fmt_br(n, 0)),
        ("total_obitos", "Óbitos", "sum(S.n_obitos)", "todos os anos", fmt_br(o, 0)),
        ("sinistros_fatais", "Sinistros fatais", "count(S where fatal=1)", "todos os anos", fmt_br(f, 0)),
        ("pct_fatais", "% de sinistros fatais", "sinistros_fatais / total_sinistros × 100", "só anos ≥ 2019",
         f"{fmt_br(f / n * 100, 2)}% (sem notificações: {fmt_br(sn['fatal'].sum() / len(sn) * 100, 2)}%)"),
        ("letalidade", "Óbitos por 100 sinistros", "total_obitos / total_sinistros × 100", "só anos ≥ 2019",
         f"{fmt_br(o / n * 100, 2)} (sem notificações: {fmt_br(sn['n_obitos'].sum() / len(sn) * 100, 2)})"),
        ("obitos_100mil", "Óbitos por 100 mil hab.", "total_obitos / populacao × 100000 (por ano)",
         "população do Censo 2022", f"{fmt_br(o / anos / pop * 1e5, 1)} por ano (média {ANO_INI_PADRAO}–{ANO_FIM_PADRAO})"),
        ("variacao_ano", "vs. ano anterior", "(x_ano − x_ano−1) / x_ano−1 × 100",
         "um ano selecionado; 2026 = jan–out × jan–out/2025", "—"),
        ("obitos_por_modo", "Óbitos por meio de transporte", "sum(V.n where gravidade=FATAL) por modo_vitima",
         "todos os anos", "ver I01–I03"),
        ("vitimas_por_faixa / _por_sexo", "Perfil das vítimas", "idem, por faixa_etaria / sexo", "—", "ver I04–I05"),
    ]
    L.append("| id | nome | fórmula | validade | valor (filtro padrão) |\n|---|---|---|---|---|")
    L += [f"| `{a}` | {b} | `{c}` | {d} | {e} |" for a, b, c, d, e in rows]
    L.append("\nRegras: categorias \"Não informado\" ficam fora das taxas; o filtro `incluir_notificacoes` muda "
             "os denominadores; comparar categorias pela letalidade.\n")

    L.append("## 2. Insights (§4.1): valor encontrado × referência\n")
    L.append("O campo `valor` de cada item em `meta.checagens.insights` é o número descrito em `descricao`. "
             "`detalhes` traz os números secundários usados nas frases e nos gráficos.\n")
    L.append("| id | o que é `valor` | encontrado | referência | diferença | situação |\n|---|---|---|---|---|---|")
    for it in insights:
        ref = REFERENCIAS[it["id"]]
        v = it["valor"]
        if ref is None:
            dif, sit = "—", "sem referência numérica"
        else:
            d = abs(v - ref)
            dif = fmt_br(d, 1)
            sit = "ok" if d <= 0.5 else "**ver explicação**"
        L.append(f"| {it['id']} | {it['descricao']} | {fmt_br(v, 1 if isinstance(v, float) else 0)} | "
                 f"{'—' if ref is None else fmt_br(ref, 1 if isinstance(ref, float) else 0)} | {dif} | {sit} |")

    d = {it["id"]: it["detalhes"] for it in insights}
    L.append("\n### Notas por insight\n")
    L.append(f"- **I03**: ciclistas {fmt_br(next(i['valor'] for i in insights if i['id']=='I03'))}% × ocupantes de "
             f"automóvel {fmt_br(d['I03']['pct_automovel'])}%.")
    L.append(f"- **I04**: {d['I04']['pedestres_sem_idade']} pedestres mortos sem idade (contam no denominador).")
    L.append(f"- **I06**: urbana {fmt_br(d['I06']['letalidade_urbana'])}; rodovia {fmt_br(d['I06']['razao_rodovia_urbana'])}× "
             f"mais letal; rodovias têm {fmt_br(d['I06']['pct_sinistros_rodovia'])}% dos sinistros e "
             f"{fmt_br(d['I06']['pct_obitos_rodovia'])}% dos óbitos; {d['I06']['excluidos_nao_informado']} "
             "sinistros sem tipo de via excluídos da taxa.")
    om = d["I07"]["obitos_por_ano"]; mm = d["I07"]["obitos_moto_por_ano"]
    L.append(f"- **I07**: óbitos {om[2021]} (2021) → {om[2024]} (2024); motociclistas {mm[2021]} → {mm[2024]}. "
             f"{ANO_INCOMPLETO} incompleto.")
    L.append("- **I08**: " + ", ".join(f"{k} {v}" for k, v in list(d["I08"]["obitos_por_municipio"].items())[:3]) +
             ". Com empate, `valor` é o maior número de óbitos (não o município).")
    L.append(f"- **I09**: maior {d['I09']['municipio_maior']}, menor {d['I09']['municipio_menor']} "
             f"({fmt_br(d['I09']['letalidade_por_municipio'][d['I09']['municipio_menor']])}).")
    L.append("- **I10**: picos " + "; ".join(f"{p['dia_semana']} {p['hora']}h ({p['obitos']})" for p in d["I10"]["picos"]) +
             ". A referência é qualitativa (sábado 18–19h, sábado 5h, domingo 19–20h).")
    L.append(f"- **I11**: madrugada {fmt_br(d['I11']['razao_madrugada_tarde'])}× a tarde.")
    L.append(f"- **I13**: dias úteis {fmt_br(d['I13']['letalidade_dias_uteis'])}.")
    L.append(f"- **I14**: média dos outros meses {fmt_br(d['I14']['media_outros_meses'], 0)}; letalidade verão "
             f"{fmt_br(d['I14']['letalidade_verao'])} × resto {fmt_br(d['I14']['letalidade_resto'])}: o verão aumenta "
             "o volume em dezembro, não a gravidade.")
    e = d["I15"]["letalidade_por_envolvido"]
    L.append(f"- **I15**: pesado {fmt_br(e['env_pesado'])}, bicicleta {fmt_br(e['env_bicicleta'])}, moto "
             f"{fmt_br(e['env_moto'])} (geral {fmt_br(d['I15']['letalidade_geral'])}); colisão "
             f"{fmt_br(d['I15']['letalidade_por_tipo']['COLISAO'])}.")
    L.append(f"- **I16**: concessionárias têm {fmt_br(d['I16']['pct_sinistros'])}% dos sinistros e "
             f"{d['I16']['obitos']} óbitos, letalidade {fmt_br(d['I16']['letalidade'])}; "
             f"{d['I16']['obitos_nao_informado']} óbitos com administração não informada (fora da taxa). "
             "Hipótese a investigar, não conclusão.")
    L.append(f"- **I17**: {fmt_br(d['I17']['fora_do_mapa'], 0)} sinistros fora do mapa no período "
             f"({fmt_br(d['I17']['sem_coordenada'], 0)} sem coordenada + {d['I17']['fora_bbox']} fora da RMBS); 2025: "
             f"{fmt_br(d['I17']['pct_sem_coord_por_ano'][2025])}% sem coordenada.")
    return "\n".join(L) + "\n"


def main() -> None:
    S_todos = pd.read_parquet(PQ_SINISTROS)
    P_todos = pd.read_parquet(PQ_PESSOAS)

    padrao_s = S_todos["ano"].between(ANO_INI_PADRAO, ANO_FIM_PADRAO)
    padrao_p = P_todos["ano"].between(ANO_INI_PADRAO, ANO_FIM_PADRAO)
    insights = calcular_insights(S_todos[padrao_s], P_todos[padrao_p], S_todos, P_todos)

    meta = construir_meta(S_todos, insights)
    meta["qualidade"]["n_sem_pessoas"] = int((~S_todos["id"].isin(set(P_todos["id_sinistro"]))).sum())
    sinistros = tabela_sinistros(S_todos)
    vitimas = tabela_vitimas(P_todos)
    assert sum(vitimas["colunas"]["n"]) == len(P_todos)

    gravar_json(meta, DIR_WEB_DATA / "meta.json", compacto=False)
    gravar_json(sinistros, DIR_WEB_DATA / "sinistros.json")
    gravar_json(vitimas, DIR_WEB_DATA / "vitimas.json")
    DIR_REPORTS.mkdir(parents=True, exist_ok=True)
    (DIR_REPORTS / "fichas_indicadores.md").write_text(fichas(S_todos[padrao_s], insights), encoding="utf-8", newline="\n")

    print(f"OK sinistros n={sinistros['n']} vitimas n={vitimas['n']}")
    for it in insights:
        ref = REFERENCIAS[it["id"]]
        flag = "" if ref is None or abs(it["valor"] - ref) <= 0.5 else "  <-- DIFERENTE"
        print(f"  {it['id']}: {it['valor']} (ref {ref}){flag}")


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
