"""B2 — Integração e tratamento → data/processed/rmbs_{sinistros,pessoas,veiculos}.parquet

Aplica as regras de AGENTS.md §3.3 e §3.4. Os campos categóricos ficam como TEXTO (código
da fonte, já validado contra os dicionários de §3.2); a codificação em índices é feita na
exportação (03). Idempotente: sobrescreve as saídas.
"""
from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd

from comum import (
    BBOX, CSV_PESSOAS, CSV_SINISTROS, CSV_VEICULOS, DIR_PROC, ND, PQ_PESSOAS, PQ_SINISTROS,
    PQ_VEICULOS, codificar, codigos, faixa_etaria, inteiro, ler_csv, modo_vitima, semana_carnaval,
)

QTD_VEICULOS = ["qtd_pedestre", "qtd_bicicleta", "qtd_motocicleta", "qtd_automovel", "qtd_onibus",
                "qtd_caminhao", "qtd_veic_outros", "qtd_veic_nao_disponivel"]
DIA_SEMANA = codigos("dia_semana")  # SEG..DOM, índice 0 = segunda (= date.weekday())


def validar(serie: pd.Series, campo: str) -> pd.Series:
    codificar(serie, campo)  # levanta erro se houver código fora do dicionário
    return serie


def tratar_sinistros(raw: pd.DataFrame) -> pd.DataFrame:
    data = pd.to_datetime(raw["data_sinistro"], format="%d/%m/%Y", errors="raise")
    hora = pd.to_numeric(raw["hora_sinistro"].str.slice(0, 2), errors="coerce")
    if ((hora < 0) | (hora > 23)).any():
        raise ValueError("hora_sinistro fora de 0–23")

    lat = pd.to_numeric(raw["latitude"].str.replace(",", "."), errors="coerce")
    lon = pd.to_numeric(raw["longitude"].str.replace(",", "."), errors="coerce")
    dentro = lat.between(BBOX["lat_min"], BBOX["lat_max"]) & lon.between(BBOX["lon_min"], BBOX["lon_max"])
    sem_coord = lat.isna() | lon.isna()
    coord_status = np.where(sem_coord, "sem", np.where(dentro, "ok", "fora"))
    lat = lat.where(dentro).round(5)
    lon = lon.where(dentro).round(5)

    qtd = {c: inteiro(raw[c]) for c in QTD_VEICULOS + ["qtd_gravidade_fatal", "qtd_gravidade_grave",
                                                        "qtd_gravidade_leve"]}

    # Temporada de verão: dez–fev ou semana de Carnaval (sábado → Quarta-feira de Cinzas)
    mes = raw["mes_sinistro"].astype(int)
    carnaval = pd.Series(False, index=raw.index)
    for ano in data.dt.year.unique():
        ini, fim = semana_carnaval(int(ano))
        carnaval |= data.between(pd.Timestamp(ini), pd.Timestamp(fim))
    verao = mes.isin([12, 1, 2]) | carnaval

    df = pd.DataFrame({
        "id": raw["id_sinistro"].astype("int64"),
        "data": data,
        "ano": raw["ano_sinistro"].astype("int64"),
        "mes": mes.astype("int64"),
        "dia_semana": data.dt.day_of_week.map(lambda i: DIA_SEMANA[i]),
        "hora": hora.astype("Int64"),
        "turno": validar(raw["turno"], "turno"),
        "municipio": validar(raw["municipio"], "municipio"),
        "cod_ibge": raw["cod_ibge"].astype("int64"),
        "tipo_via": validar(raw["tipo_via"], "tipo_via"),
        "tipo_sinistro": validar(raw["tp_sinistro_primario"], "tipo_sinistro"),
        "tipo_registro": validar(raw["tipo_registro"], "tipo_registro"),
        "administracao": validar(raw["administracao"].replace("", ND), "administracao"),
    })
    df["info_incompleta"] = ((df["turno"] == ND) | (df["tipo_via"] == ND) | (df["tipo_sinistro"] == ND)).astype("int8")
    df["n_obitos"] = qtd["qtd_gravidade_fatal"]
    df["n_graves"] = qtd["qtd_gravidade_grave"]
    df["n_leves"] = qtd["qtd_gravidade_leve"]
    df["fatal"] = ((df["n_obitos"] > 0) | (df["tipo_registro"] == "SINISTRO FATAL")).astype("int8")
    df["env_moto"] = (qtd["qtd_motocicleta"] > 0).astype("int8")
    df["env_pedestre"] = ((qtd["qtd_pedestre"] > 0) | (df["tipo_sinistro"] == "ATROPELAMENTO")).astype("int8")
    df["env_bicicleta"] = (qtd["qtd_bicicleta"] > 0).astype("int8")
    df["env_pesado"] = ((qtd["qtd_onibus"] > 0) | (qtd["qtd_caminhao"] > 0)).astype("int8")
    df["verao"] = verao.astype("int8")
    df["lat"] = lat
    df["lon"] = lon
    df["coord_status"] = coord_status  # "ok" | "sem" (vazia na fonte) | "fora" (fora do bbox)
    for c in QTD_VEICULOS:  # usados pelo modelo (04); não vão para a web
        df[c] = qtd[c]

    # Consistência município × cod_ibge
    par = df.groupby("municipio")["cod_ibge"].nunique()
    if (par != 1).any():
        raise ValueError("municipio com mais de um cod_ibge")
    return df


def tratar_pessoas(raw: pd.DataFrame, ids_sinistros: set[int]) -> pd.DataFrame:
    df = pd.DataFrame({
        "id_sinistro": raw["id_sinistro"].astype("int64"),
        "id_pessoa": raw["id_pessoa"].astype("int64"),
        "id_veiculo": pd.to_numeric(raw["id_veiculo"].replace("", np.nan)).astype("Int64"),
        "ano": raw["ano_sinistro"].astype("int64"),
        "mes": raw["mes_sinistro"].astype("int64"),
        "municipio": validar(raw["municipio"], "municipio"),
        "tipo_via": validar(raw["tipo_via"], "tipo_via"),
        "gravidade": validar(raw["gravidade_lesao"], "gravidade"),
        "modo_vitima": validar(modo_vitima(raw), "modo_vitima"),
        "sexo": validar(raw["sexo"], "sexo"),
        "idade": pd.to_numeric(raw["idade"], errors="coerce").astype("Int64"),
        "faixa_etaria": validar(faixa_etaria(raw["idade"]), "faixa_etaria"),
        "tipo_de_vitima": raw["tipo_de_vitima"],
    })
    orfas = ~df["id_sinistro"].isin(ids_sinistros)
    if orfas.any():
        raise ValueError(f"{int(orfas.sum())} pessoas sem sinistro no recorte")
    return df


def tratar_veiculos(raw: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame({
        "id_sinistro": raw["id_sinistro"].astype("int64"),
        "id_veiculo": raw["id_veiculo"].astype("int64"),
        "tipo_veiculo": raw["tipo_veiculo"],
        "ano_fab": pd.to_numeric(raw["ano_fab"], errors="coerce").astype("Int64"),
        "ano": raw["ano_sinistro"].astype("int64"),
    })


def main() -> None:
    s = tratar_sinistros(ler_csv(CSV_SINISTROS))
    p = tratar_pessoas(ler_csv(CSV_PESSOAS), set(s["id"]))
    v = tratar_veiculos(ler_csv(CSV_VEICULOS))

    # Checagens que não podem falhar (AGENTS.md §1)
    assert s["id"].is_unique, "id_sinistro duplicado"
    assert len(s) == 62436 and len(p) == 96829 and len(v) == 81417, "contagem de linhas mudou"
    assert int(s["n_obitos"].sum()) == int((p["gravidade"] == "FATAL").sum()) == 3110, "óbitos não batem"

    DIR_PROC.mkdir(parents=True, exist_ok=True)
    s.to_parquet(PQ_SINISTROS, index=False)
    p.to_parquet(PQ_PESSOAS, index=False)
    v.to_parquet(PQ_VEICULOS, index=False)
    print(f"OK sinistros={len(s)} pessoas={len(p)} veiculos={len(v)} "
          f"coord_validas={s['lat'].notna().sum()} verao={int(s['verao'].sum())} "
          f"info_incompleta={int(s['info_incompleta'].sum())}")


if __name__ == "__main__":
    main()
