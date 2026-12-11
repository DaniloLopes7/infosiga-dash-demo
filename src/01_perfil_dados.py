"""B1 — Perfil e qualidade dos dados da RMBS → reports/qualidade_dados.md

Lê data/rmbs/*.csv (somente leitura). Não depende de nenhuma outra etapa.
"""
from __future__ import annotations

from datetime import datetime

import numpy as np
import pandas as pd

from comum import (
    BBOX, CSV_PESSOAS, CSV_SINISTROS, CSV_VEICULOS, DIR_REPORTS, ND, fmt_br, inteiro, ler_csv,
)


def coordenadas(s: pd.DataFrame) -> pd.DataFrame:
    lat = pd.to_numeric(s["latitude"].str.replace(",", "."), errors="coerce")
    lon = pd.to_numeric(s["longitude"].str.replace(",", "."), errors="coerce")
    sem = lat.isna() | lon.isna()
    dentro = lat.between(BBOX["lat_min"], BBOX["lat_max"]) & lon.between(BBOX["lon_min"], BBOX["lon_max"])
    return pd.DataFrame({"sem": sem, "fora": ~sem & ~dentro, "valida": ~sem & dentro})


def tabela_md(df: pd.DataFrame) -> str:
    cols = list(df.columns)
    linhas = ["| " + " | ".join(map(str, cols)) + " |", "|" + "---|" * len(cols)]
    for _, r in df.iterrows():
        linhas.append("| " + " | ".join(str(v) for v in r.values) + " |")
    return "\n".join(linhas)


def nulos(df: pd.DataFrame, nome: str) -> str:
    rows = []
    for c in df.columns:
        vazio = int((df[c] == "").sum())
        nd = int((df[c] == ND).sum())
        rows.append({"coluna": f"`{c}`", "vazios": fmt_br(vazio, 0), "NAO DISPONIVEL": fmt_br(nd, 0),
                     "% preenchido": fmt_br(100 - vazio / len(df) * 100, 1)})
    return f"### {nome} ({fmt_br(len(df), 0)} linhas, {len(df.columns)} colunas)\n\n" + tabela_md(pd.DataFrame(rows))


def main() -> None:
    s = ler_csv(CSV_SINISTROS)
    p = ler_csv(CSV_PESSOAS)
    v = ler_csv(CSV_VEICULOS)

    s["ano"] = s["ano_sinistro"].astype(int)
    s["obitos"] = inteiro(s["qtd_gravidade_fatal"])
    s["fatal"] = ((s["obitos"] > 0) | (s["tipo_registro"] == "SINISTRO FATAL")).astype(int)
    s["notif"] = s["tipo_registro"] == "NOTIFICACAO"
    s = pd.concat([s, coordenadas(s)], axis=1)

    out: list[str] = []
    out.append("# Relatório de qualidade dos dados — Infosiga-SP, RMBS\n")
    out.append(f"> Gerado por `src/01_perfil_dados.py` em {datetime.now():%Y-%m-%d %H:%M}. "
               "Entrada: `data/rmbs/*.csv` (UTF-8, `;`).\n")

    # --- Inventário
    out.append("## 1. Inventário\n")
    inv = pd.DataFrame([
        {"arquivo": "`data/rmbs/sinistros_rmbs.csv`", "linhas": fmt_br(len(s), 0), "colunas": 50,
         "ids distintos": fmt_br(s["id_sinistro"].nunique(), 0)},
        {"arquivo": "`data/rmbs/pessoas_rmbs.csv`", "linhas": fmt_br(len(p), 0), "colunas": len(p.columns),
         "ids distintos": fmt_br(p["id_pessoa"].nunique(), 0) + " pessoas"},
        {"arquivo": "`data/rmbs/veiculos_rmbs.csv`", "linhas": fmt_br(len(v), 0), "colunas": len(v.columns),
         "ids distintos": fmt_br(v["id_veiculo"].nunique(), 0) + " veículos"},
    ])
    out.append(tabela_md(inv) + "\n")

    # --- Integridade
    ids = set(s["id_sinistro"])
    dup_s = int(s["id_sinistro"].duplicated().sum())
    dup_p = int(p.duplicated().sum())
    dup_v = int(v.duplicated().sum())
    p_orf = int((~p["id_sinistro"].isin(ids)).sum())
    v_orf = int((~v["id_sinistro"].isin(ids)).sum())
    sem_pessoa = s[~s["id_sinistro"].isin(set(p["id_sinistro"]))]
    obitos_s = int(s["obitos"].sum())
    obitos_p = int((p["gravidade_lesao"] == "FATAL").sum())
    out.append("## 2. Integridade e junção\n")
    out.append(f"- `id_sinistro` duplicados em sinistros: **{dup_s}**. Linhas duplicadas: pessoas **{dup_p}**, veículos **{dup_v}**.")
    out.append(f"- Pessoas sem sinistro no recorte: **{p_orf}**. Veículos sem sinistro: **{v_orf}**.")
    out.append(f"- Sinistros sem nenhuma pessoa: **{fmt_br(len(sem_pessoa), 0)}**, dos quais "
               f"**{fmt_br(int(sem_pessoa['notif'].sum()), 0)}** são NOTIFICACAO.")
    out.append(f"- Óbitos: `sum(qtd_gravidade_fatal)` = **{fmt_br(obitos_s, 0)}**; pessoas com "
               f"`gravidade_lesao == FATAL` = **{fmt_br(obitos_p, 0)}** → "
               f"{'as bases batem' if obitos_s == obitos_p else 'DIVERGÊNCIA'}.")
    tr = s["tipo_registro"].value_counts()
    out.append("- `tipo_registro`: " + " · ".join(f"{k} {fmt_br(int(n), 0)}" for k, n in tr.items()) + "\n")

    # --- Totais por ano
    out.append("## 3. Totais por ano (RMBS)\n")
    g = s.groupby("ano").agg(
        sinistros=("id_sinistro", "size"), notificacoes=("notif", "sum"), sinistros_fatais=("fatal", "sum"),
        obitos=("obitos", "sum"), coord_validas=("valida", "mean"), fora_bbox=("fora", "sum"), sem_coord=("sem", "sum"),
    ).reset_index()
    tab = pd.DataFrame({
        "ano": g["ano"], "sinistros": g["sinistros"].map(lambda x: fmt_br(int(x), 0)),
        "notificações": g["notificacoes"].map(lambda x: fmt_br(int(x), 0)),
        "sinistros fatais": g["sinistros_fatais"].map(lambda x: fmt_br(int(x), 0)),
        "óbitos": g["obitos"].map(lambda x: fmt_br(int(x), 0)),
        "coord. válidas": g["coord_validas"].map(lambda x: fmt_br(x * 100, 1) + "%"),
        "fora do bbox": g["fora_bbox"].astype(int), "sem coord.": g["sem_coord"].astype(int),
    })
    out.append(tabela_md(tab))
    out.append(f"\nTotal: {fmt_br(len(s), 0)} sinistros, {fmt_br(int(s['fatal'].sum()), 0)} sinistros fatais, "
               f"{fmt_br(obitos_s, 0)} óbitos, {fmt_br(s['valida'].mean() * 100, 1)}% com coordenada válida, "
               f"{int(s['fora'].sum())} fora do bbox, {int(s['sem'].sum())} sem coordenada.\n")
    out.append("- 2015–2018: só registros fatais. Não fatais a partir de 2019. 2026 vai até outubro.")
    s25 = s[s["ano"] == 2025]
    out.append(f"- **2025: {fmt_br(int(s25['sem'].sum()), 0)} de {fmt_br(len(s25), 0)} sinistros sem coordenada "
               f"({fmt_br(s25['sem'].mean() * 100, 1)}%).** O mapa de 2025 fica incompleto.\n")

    # --- Município × ano
    out.append("## 4. Sinistros (óbitos) por município e ano\n")
    pv_s = s.pivot_table(index="municipio", columns="ano", values="id_sinistro", aggfunc="size", fill_value=0)
    pv_o = s.pivot_table(index="municipio", columns="ano", values="obitos", aggfunc="sum", fill_value=0)
    mun = pd.DataFrame({str(a): [f"{pv_s.loc[m, a]} ({pv_o.loc[m, a]})" for m in pv_s.index] for a in pv_s.columns},
                       index=pv_s.index).reset_index()
    out.append(tabela_md(mun) + "\n")

    # --- Cards de referência (2025 e 2019–2025)
    out.append("## 5. Valores de referência dos cards (RMBS inteira)\n")
    out.append("Letalidade = óbitos / sinistros × 100. % fatais = sinistros fatais / sinistros × 100.\n")
    rows = []
    for rot, mask in [("2025", s["ano"] == 2025), ("2019–2025", s["ano"].between(2019, 2025)),
                      ("2024", s["ano"] == 2024)]:
        for notif in (True, False):
            sub = s[mask & (notif | ~s["notif"])]
            n, o, f = len(sub), int(sub["obitos"].sum()), int(sub["fatal"].sum())
            rows.append({"período": rot, "notificações": "incluídas" if notif else "excluídas",
                         "sinistros": fmt_br(n, 0), "óbitos": fmt_br(o, 0), "sinistros fatais": fmt_br(f, 0),
                         "% fatais": fmt_br(f / n * 100, 2), "letalidade": fmt_br(o / n * 100, 2)})
    out.append(tabela_md(pd.DataFrame(rows)) + "\n")
    s25j = s[(s["ano"] == 2025) & (s["mes_sinistro"].astype(int) <= 10)]
    s26 = s[s["ano"] == 2026]
    out.append(f"- Comparação de 2026 (jan–out): {fmt_br(len(s26), 0)} sinistros e {int(s26['obitos'].sum())} óbitos, "
               f"contra {fmt_br(len(s25j), 0)} sinistros e {int(s25j['obitos'].sum())} óbitos em jan–out/2025.\n")

    # --- Categorias "não informado" e vieses de registro
    out.append("## 6. Categorias \"Não informado\" e vieses de registro\n")
    out.append("Letalidade por categoria (2019–2025, notificações incluídas). Categorias \"NAO DISPONIVEL\" "
               "aparecem quase só em registros fatais (ou nunca), e por isso ficam fora das taxas e do modelo.\n")
    s19 = s[s["ano"].between(2019, 2025)].copy()
    s19["admin"] = s19["administracao"].replace("", ND)
    rows = []
    for col in ["turno", "tipo_via", "tp_sinistro_primario", "admin"]:
        for cat, sub in s19.groupby(col):
            rows.append({"campo": col.replace("admin", "administracao"), "categoria": cat or "(vazio)",
                         "sinistros": fmt_br(len(sub), 0), "óbitos": fmt_br(int(sub["obitos"].sum()), 0),
                         "letalidade": fmt_br(sub["obitos"].sum() / len(sub) * 100, 1)})
    out.append(tabela_md(pd.DataFrame(rows)) + "\n")
    out.append(f"- `administracao` vazia na fonte: {int((s['administracao'] == '').sum())} linhas → tratadas como NAO DISPONIVEL.")
    out.append(f"- Sinistros sem hora (`turno = NAO DISPONIVEL`): {int((s['hora_sinistro'] == '').sum())}.")
    idade_inv = int((pd.to_numeric(p["idade"], errors="coerce").isna()).sum())
    out.append(f"- Pessoas sem idade válida: {fmt_br(idade_inv, 0)}. "
               f"Pessoas com `sexo = NAO DISPONIVEL`: {fmt_br(int((p['sexo'] == ND).sum()), 0)}.")
    out.append("- Em `pessoas`, `modo_transporte_vitima` só vem preenchido para vítimas fatais; "
               "`tipo_veiculo_vitima` vem vazio para pedestres.\n")

    # --- Nulos
    out.append("## 7. Preenchimento por coluna\n")
    for df, nome in [(s.iloc[:, :50], "sinistros"), (p, "pessoas"), (v, "veiculos")]:
        out.append(nulos(df, nome) + "\n")

    # --- Escopo
    out.append("## 8. Escopo decidido para a demo\n")
    out.append("- Série de óbitos e sinistros fatais: 2015–2026. Contagem de sinistros, % fatais e letalidade: só 2019+.")
    out.append("- Período padrão dos insights e rankings: **2019–2025** (anos completos com não fatais).")
    out.append("- Mapa: só sinistros com coordenada dentro do bbox; aviso obrigatório para 2025.")
    out.append("- Modelo: 2019+, sem NOTIFICACAO e sem registros com categorias \"Não informado\".")

    DIR_REPORTS.mkdir(parents=True, exist_ok=True)
    dest = DIR_REPORTS / "qualidade_dados.md"
    dest.write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
    print(f"OK {dest.relative_to(DIR_REPORTS.parent)}")


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
