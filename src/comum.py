"""Constantes e funções compartilhadas pelo pipeline BACK (AGENTS.md §3).

Todos os scripts rodam a partir da raiz do repositório: `python src/0X_*.py`.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
DIR_RMBS = RAIZ / "data" / "rmbs"
DIR_PROC = RAIZ / "data" / "processed"
DIR_REPORTS = RAIZ / "reports"
DIR_WEB_DATA = RAIZ / "web" / "data"

CSV_SINISTROS = DIR_RMBS / "sinistros_rmbs.csv"
CSV_PESSOAS = DIR_RMBS / "pessoas_rmbs.csv"
CSV_VEICULOS = DIR_RMBS / "veiculos_rmbs.csv"

PQ_SINISTROS = DIR_PROC / "rmbs_sinistros.parquet"
PQ_PESSOAS = DIR_PROC / "rmbs_pessoas.parquet"
PQ_VEICULOS = DIR_PROC / "rmbs_veiculos.parquet"

VERSAO_CONTRATO = "1.0"
FONTE = "Infosiga-SP — https://dadosabertos.sp.gov.br/dataset/sinistros-infosiga"
BBOX = {"lat_min": -24.4, "lat_max": -23.7, "lon_min": -47.2, "lon_max": -45.9}

# Período padrão dos insights e rankings (anos completos com não fatais) — §4 regra 3
ANO_INI_PADRAO, ANO_FIM_PADRAO = 2019, 2025
INICIO_NAO_FATAIS = 2019
ANO_INCOMPLETO = 2026

ND = "NAO DISPONIVEL"

# ---------------------------------------------------------------------------
# Dicionários — ORDEM FIXA (o índice é o código). AGENTS.md §3.2
# ---------------------------------------------------------------------------
DICIONARIOS: dict[str, list[tuple[str, str]]] = {
    "municipio": [
        ("BERTIOGA", "Bertioga"), ("CUBATAO", "Cubatão"), ("GUARUJA", "Guarujá"),
        ("ITANHAEM", "Itanhaém"), ("MONGAGUA", "Mongaguá"), ("PERUIBE", "Peruíbe"),
        ("PRAIA GRANDE", "Praia Grande"), ("SANTOS", "Santos"), ("SAO VICENTE", "São Vicente"),
    ],
    "turno": [
        ("MADRUGADA", "Madrugada (0h–6h)"), ("MANHA", "Manhã (6h–12h)"),
        ("TARDE", "Tarde (12h–18h)"), ("NOITE", "Noite (18h–24h)"), (ND, "Não informado"),
    ],
    "tipo_via": [("VIAS URBANAS", "Urbana"), ("ESTRADAS E RODOVIAS", "Rodovia"), (ND, "Não informado")],
    "tipo_sinistro": [
        ("COLISAO", "Colisão"), ("ATROPELAMENTO", "Atropelamento"), ("CHOQUE", "Choque"),
        ("OUTROS", "Outros"), (ND, "Não informado"),
    ],
    "tipo_registro": [
        ("SINISTRO FATAL", "Fatal"), ("SINISTRO NAO FATAL", "Não fatal"), ("NOTIFICACAO", "Notificação"),
    ],
    "gravidade": [
        ("FATAL", "Fatal"), ("GRAVE", "Grave"), ("LEVE", "Leve"), ("ILESO", "Ileso"), (ND, "Não informado"),
    ],
    "modo_vitima": [
        ("PEDESTRE", "Pedestre"), ("MOTOCICLETA", "Motocicleta"), ("BICICLETA", "Bicicleta"),
        ("AUTOMOVEL", "Automóvel"), ("ONIBUS", "Ônibus"), ("CAMINHAO", "Caminhão"),
        ("OUTROS", "Outros"), (ND, "Não informado"),
    ],
    "sexo": [("MASCULINO", "Masculino"), ("FEMININO", "Feminino"), (ND, "Não informado")],
    "faixa_etaria": [
        ("0-17", "0–17"), ("18-24", "18–24"), ("25-34", "25–34"), ("35-44", "35–44"),
        ("45-59", "45–59"), ("60+", "60 ou mais"), (ND, "Não informado"),
    ],
    "dia_semana": [
        ("SEG", "Seg"), ("TER", "Ter"), ("QUA", "Qua"), ("QUI", "Qui"),
        ("SEX", "Sex"), ("SAB", "Sáb"), ("DOM", "Dom"),
    ],
    "administracao": [
        ("PREFEITURA", "Prefeitura"), ("CONCESSIONÁRIA", "Concessionária"), ("DER", "DER"),
        ("DNIT", "DNIT"), ("ARTESP", "ARTESP"), (ND, "Não informado"),
    ],
}

# cod_ibge na ordem do dicionário municipio (§3.2)
COD_IBGE = [3506359, 3513504, 3518701, 3522109, 3531100, 3537602, 3541000, 3548500, 3551009]

# População residente — IBGE, Censo Demográfico 2022, SIDRA tabela 4709, variável 93.
# Consulta: https://apisidra.ibge.gov.br/values/t/4709/n6/<cod_ibge>/v/93/p/2022
POPULACAO_2022 = [64188, 112476, 287634, 112476, 61951, 68352, 349935, 418608, 329911]
FONTE_POPULACAO = (
    "População: IBGE, Censo Demográfico 2022 (SIDRA, tabela 4709). "
    "A mesma população de 2022 é usada como denominador de todos os anos."
)

ROTULOS_VARIAVEIS = {
    "turno": "Turno",
    "dia_semana": "Dia da semana",
    "mes": "Mês",
    "verao": "Temporada de verão",
    "tipo_via": "Tipo de via",
    "municipio": "Município",
    "tipo_sinistro": "Tipo de sinistro",
    "env_moto": "Motocicleta envolvida",
    "env_pedestre": "Pedestre envolvido",
    "env_bicicleta": "Bicicleta envolvida",
    "env_pesado": "Ônibus ou caminhão envolvido",
    "qtd_automovel": "Nº de automóveis envolvidos",
}

NOMES_MES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]


def codigos(campo: str) -> list[str]:
    return [c for c, _ in DICIONARIOS[campo]]


def rotulo(campo: str, idx: int) -> str:
    return DICIONARIOS[campo][idx][1]


def indice(campo: str, codigo: str) -> int:
    return codigos(campo).index(codigo)


def codificar(serie: pd.Series, campo: str) -> pd.Series:
    """Texto da fonte → índice do dicionário. Falha se aparecer código desconhecido."""
    mapa = {c: i for i, c in enumerate(codigos(campo))}
    out = serie.map(mapa)
    faltando = serie[out.isna()].unique()
    if len(faltando):
        raise ValueError(f"Valores sem entrada no dicionário '{campo}': {list(faltando)[:10]}")
    return out.astype("int64")


def dicionarios_meta() -> dict:
    meta = {}
    for campo, pares in DICIONARIOS.items():
        itens = [{"codigo": c, "rotulo": r} for c, r in pares]
        if campo == "municipio":
            for i, item in enumerate(itens):
                item["cod_ibge"] = COD_IBGE[i]
                item["populacao"] = POPULACAO_2022[i]
        meta[campo] = itens
    return meta


# ---------------------------------------------------------------------------
# Leitura e regras
# ---------------------------------------------------------------------------
def ler_csv(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, sep=";", dtype=str, keep_default_na=False, encoding="utf-8")


def inteiro(serie: pd.Series) -> pd.Series:
    """Contadores qtd_*: vazio = 0."""
    return pd.to_numeric(serie.replace("", "0"), errors="raise").astype("int64")


def pascoa(ano: int) -> date:
    """Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano)."""
    a = ano % 19
    b, c = divmod(ano, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mes = (h + l - 7 * m + 114) // 31
    dia = (h + l - 7 * m + 114) % 31 + 1
    return date(ano, mes, dia)


def semana_carnaval(ano: int) -> tuple[date, date]:
    """Sábado de Carnaval (Páscoa − 50) até Quarta-feira de Cinzas (Páscoa − 46)."""
    p = pascoa(ano)
    return p - timedelta(days=50), p - timedelta(days=46)


def modo_vitima(df: pd.DataFrame) -> pd.Series:
    """§3.4: PEDESTRE se tipo_de_vitima == PEDESTRE; senão tipo_veiculo_vitima se não vazio;
    senão modo_transporte_vitima se não vazio; senão NAO DISPONIVEL."""
    out = df["modo_transporte_vitima"].where(df["modo_transporte_vitima"] != "", ND)
    out = df["tipo_veiculo_vitima"].where(df["tipo_veiculo_vitima"] != "", out)
    out = out.where(df["tipo_de_vitima"] != "PEDESTRE", "PEDESTRE")
    return out


def faixa_etaria(idade: pd.Series) -> pd.Series:
    n = pd.to_numeric(idade, errors="coerce")
    n = n.where((n >= 0) & (n <= 120))
    bins = [-1, 17, 24, 34, 44, 59, 200]
    labels = ["0-17", "18-24", "25-34", "35-44", "45-59", "60+"]
    out = pd.cut(n, bins=bins, labels=labels).astype(object)
    return out.where(out.notna(), ND).astype(str)


def gravar_json(obj, path: Path, compacto: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compacto:
        txt = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    else:
        txt = json.dumps(obj, indent=2, ensure_ascii=False)
    path.write_text(txt, encoding="utf-8", newline="\n")


def ler_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def pct(num: float, den: float, casas: int = 1) -> float | None:
    return None if not den else round(num / den * 100, casas)


def fmt_br(x, casas: int = 1) -> str:
    """Número em formato pt-BR para os relatórios."""
    if x is None:
        return "—"
    if isinstance(x, (int,)) or (isinstance(x, float) and casas == 0):
        return f"{int(round(x)):,}".replace(",", ".")
    s = f"{x:,.{casas}f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".")
