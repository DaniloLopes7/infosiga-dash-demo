"""B4 — Modelo interpretável de sinistro fatal + SHAP + rankings → web/data/modelo.json (§3.5)

Entrada: data/processed/rmbs_sinistros.parquet, rmbs_pessoas.parquet (saída do 02)

Regras (AGENTS.md §7 BACK):
- período 2019+, alvo `fatal`; sem variáveis que vazam o desfecho (n_obitos, n_graves,
  tipo_registro, qtd_gravidade_*);
- treina só com SINISTRO FATAL / SINISTRO NAO FATAL (sem NOTIFICACAO) e info_incompleta == 0;
- `administracao` não entra no modelo (o "Não informado" dela é quase todo fatal);
- class_weight="balanced"; métricas principais: ROC-AUC, PR-AUC, recall/precisão/F1 da classe fatal.
"""
from __future__ import annotations

import warnings
from datetime import datetime

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (average_precision_score, confusion_matrix, f1_score, precision_score,
                             recall_score, roc_auc_score)
from sklearn.model_selection import StratifiedKFold
from sklearn.tree import DecisionTreeClassifier

from comum import (
    ANO_FIM_PADRAO, ANO_INI_PADRAO, DIR_WEB_DATA, INICIO_NAO_FATAIS, ND, NOMES_MES, POPULACAO_2022,
    PQ_PESSOAS, PQ_SINISTROS, ROTULOS_VARIAVEIS, codigos, gravar_json, indice, rotulo,
)

SEED = 42
LIMIAR = 0.5
AUC_MINIMO = 0.65
N_SHAP = 2000

CATEGORICAS = ["turno", "dia_semana", "mes", "tipo_via", "municipio", "tipo_sinistro"]
BINARIAS = ["verao", "env_moto", "env_pedestre", "env_bicicleta", "env_pesado"]
NUMERICAS = ["qtd_automovel"]
VARIAVEIS = CATEGORICAS + BINARIAS + NUMERICAS

ROTULO_BINARIA = {  # (valor 1, valor 0)
    "verao": ("Temporada de verão", "Fora do verão"),
    "env_moto": ("Com motocicleta", "Sem motocicleta"),
    "env_pedestre": ("Com pedestre", "Sem pedestre"),
    "env_bicicleta": ("Com bicicleta", "Sem bicicleta"),
    "env_pesado": ("Com ônibus ou caminhão", "Sem ônibus ou caminhão"),
}
EXPLICA_BINARIA = {
    "verao": "Sinistros na temporada de verão",
    "env_moto": "Sinistros com motocicleta",
    "env_pedestre": "Sinistros com pedestre",
    "env_bicicleta": "Sinistros com bicicleta",
    "env_pesado": "Sinistros com ônibus ou caminhão",
}
DICT_DE = {"turno": "turno", "dia_semana": "dia_semana", "tipo_via": "tipo_via",
           "municipio": "municipio", "tipo_sinistro": "tipo_sinistro"}


def br(x: float) -> str:
    return f"{x:.1f}".replace(".", ",")


def mil(n: int) -> str:
    return f"{int(n):,}".replace(",", ".")


# ---------------------------------------------------------------------------
# Dados
# ---------------------------------------------------------------------------
def rotulo_valor(var: str, valor) -> str:
    if var in DICT_DE:
        return rotulo(DICT_DE[var], indice(DICT_DE[var], valor))
    if var == "mes":
        return NOMES_MES[int(valor) - 1]
    if var in ROTULO_BINARIA:
        return ROTULO_BINARIA[var][0 if int(valor) == 1 else 1]
    return str(valor)


def base_treino(S: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    n0 = len(S)
    s = S[S["ano"] >= INICIO_NAO_FATAIS]
    n_ano = n0 - len(s)
    sem_notif = s[s["tipo_registro"] != "NOTIFICACAO"]
    n_notif = len(s) - len(sem_notif)
    completo = sem_notif[sem_notif["info_incompleta"] == 0].copy()
    n_inc = len(sem_notif) - len(completo)
    return completo, {"antes_2019": n_ano, "notificacoes": n_notif, "info_incompleta": n_inc,
                      "fatais_removidos_info_incompleta": int(sem_notif.loc[sem_notif["info_incompleta"] == 1, "fatal"].sum())}


def matriz_x(df: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, list[str]]]:
    """One-hot das categóricas. Devolve X e o mapa variável → colunas de X."""
    partes, grupos = [], {}
    for v in CATEGORICAS:
        valores = sorted(df[v].unique(), key=lambda x: (codigos(v).index(x) if v in DICT_DE else int(x)))
        cols = []
        for val in valores:
            nome = f"{v}={val}"
            partes.append((df[v] == val).astype("int8").rename(nome))
            cols.append(nome)
        grupos[v] = cols
    for v in BINARIAS + NUMERICAS:
        partes.append(df[v].astype("float32" if v in NUMERICAS else "int8").rename(v))
        grupos[v] = [v]
    return pd.concat(partes, axis=1), grupos


# ---------------------------------------------------------------------------
# Modelos
# ---------------------------------------------------------------------------
def modelos() -> dict:
    return {
        "arvore_decisao": ("Árvore de decisão", lambda: DecisionTreeClassifier(
            max_depth=5, min_samples_leaf=200, class_weight="balanced", random_state=SEED)),
        "random_forest": ("Random Forest", lambda: RandomForestClassifier(
            n_estimators=200, max_depth=12, min_samples_leaf=20, max_features="sqrt",
            class_weight="balanced", n_jobs=-1, random_state=SEED)),
    }


def validar(X: pd.DataFrame, y: np.ndarray) -> tuple[list[dict], dict[str, np.ndarray]]:
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    saida, oof = [], {}
    for nome, (rot, fabrica) in modelos().items():
        prob = np.zeros(len(y))
        m = {k: [] for k in ["roc_auc", "pr_auc", "recall_fatal", "precisao_fatal", "f1_fatal"]}
        for tr, te in skf.split(X, y):
            clf = fabrica().fit(X.iloc[tr], y[tr])
            p = clf.predict_proba(X.iloc[te])[:, 1]
            prob[te] = p
            pred = (p >= LIMIAR).astype(int)
            m["roc_auc"].append(roc_auc_score(y[te], p))
            m["pr_auc"].append(average_precision_score(y[te], p))
            m["recall_fatal"].append(recall_score(y[te], pred, zero_division=0))
            m["precisao_fatal"].append(precision_score(y[te], pred, zero_division=0))
            m["f1_fatal"].append(f1_score(y[te], pred, zero_division=0))
        vn, fp, fn, vp = confusion_matrix(y, (prob >= LIMIAR).astype(int)).ravel()
        saida.append({
            "nome": nome, "rotulo": rot,
            "metricas": {k: {"media": round(float(np.mean(v)), 3), "dp": round(float(np.std(v)), 3)} for k, v in m.items()},
            "matriz_confusao": {"vn": int(vn), "fp": int(fp), "fn": int(fn), "vp": int(vp)},
            "limiar": LIMIAR,
        })
        oof[nome] = prob
        print(f"  {nome}: ROC-AUC {np.mean(m['roc_auc']):.3f} PR-AUC {np.mean(m['pr_auc']):.3f} "
              f"recall {np.mean(m['recall_fatal']):.3f} precisão {np.mean(m['precisao_fatal']):.3f}")
    return saida, oof


def shap_valores(clf, X: pd.DataFrame) -> np.ndarray:
    import shap
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        sv = shap.TreeExplainer(clf).shap_values(X, check_additivity=False)
    if isinstance(sv, list):
        sv = sv[1]
    sv = np.asarray(sv)
    if sv.ndim == 3:
        sv = sv[:, :, 1]
    return sv


def interpretar(clf, X: pd.DataFrame, df: pd.DataFrame, grupos: dict, taxa_geral: float) -> tuple[list, list, list]:
    # Importância (soma das colunas one-hot de cada variável)
    imp = pd.Series(clf.feature_importances_, index=X.columns)
    importancias = sorted(
        [{"variavel": v, "rotulo": ROTULOS_VARIAVEIS[v], "importancia": round(float(imp[cols].sum()), 4)}
         for v, cols in grupos.items()], key=lambda d: -d["importancia"])

    # SHAP numa amostra aleatória
    rng = np.random.default_rng(SEED)
    idx = rng.choice(len(X), size=min(N_SHAP, len(X)), replace=False)
    Xs, ds = X.iloc[idx], df.iloc[idx]
    sv = pd.DataFrame(shap_valores(clf, Xs), columns=X.columns, index=Xs.index)
    agg = pd.DataFrame({v: sv[cols].sum(axis=1) for v, cols in grupos.items()})

    shap_global = sorted(
        [{"variavel": v, "rotulo": ROTULOS_VARIAVEIS[v], "media_abs": round(float(agg[v].abs().mean()), 5)}
         for v in grupos], key=lambda d: -d["media_abs"])

    cats = []
    for v in CATEGORICAS + BINARIAS:
        for val, sub in agg.groupby(ds[v].values)[v]:
            if v in BINARIAS and int(val) == 0:
                continue
            taxa = float(df.loc[df[v] == val, "fatal"].mean())
            n_total = int((df[v] == val).sum())
            media = float(sub.mean())
            rv = rotulo_valor(v, val)
            cats.append({
                "variavel": v, "valor": str(val), "rotulo": rv, "rotulo_variavel": ROTULOS_VARIAVEIS[v],
                "shap_medio": round(media, 5), "n": n_total, "taxa_fatal": round(taxa * 100, 2),
                "explicacao": explicacao(v, rv, media, taxa, taxa_geral),
            })
    cats.sort(key=lambda d: -d["shap_medio"])
    return importancias, shap_global, cats


def explicacao(var: str, rv: str, shap_medio: float, taxa: float, geral: float) -> str:
    sujeito = EXPLICA_BINARIA.get(var)
    if sujeito is None:
        sujeito = {
            "turno": f"Sinistros no turno {rv.split(' (')[0].lower()}",
            "dia_semana": f"Sinistros em {rv.lower()}",
            "mes": f"Sinistros em {rv.lower()}",
            "tipo_via": "Sinistros em rodovia" if rv == "Rodovia" else f"Sinistros em via {rv.lower()}",
            "municipio": f"Sinistros em {rv}",
            "tipo_sinistro": f"Sinistros do tipo {rv.lower()}",
        }[var]
    comp = f"({br(taxa * 100)}% fatais vs. {br(geral * 100)}% no geral)"
    if abs(shap_medio) < 0.005:
        return f"{sujeito} quase não mudam a chance de o sinistro ser fatal {comp}."
    if shap_medio > 0:
        return f"{sujeito} têm mais chance de ser fatais {comp}."
    return f"{sujeito} têm menos chance de ser fatais {comp}."


def regras_arvore(X: pd.DataFrame, y: np.ndarray, taxa_geral: float) -> list[dict]:
    arv = DecisionTreeClassifier(max_depth=4, min_samples_leaf=200, class_weight="balanced",
                                 random_state=SEED).fit(X, y)
    t = arv.tree_
    nomes = list(X.columns)
    folha = arv.apply(X)
    regras = []
    valores: dict[str, list[str]] = {}
    for c in nomes:
        if "=" in c:
            var, val = c.split("=", 1)
            valores.setdefault(var, []).append(val)

    def condicao(feat: str, direita: bool, limiar: float) -> tuple[str, str, bool]:
        if "=" in feat:
            var, val = feat.split("=", 1)
            if not direita and len(valores[var]) == 2:  # "não A" com só 2 valores = o outro valor
                outro = next(x for x in valores[var] if x != val)
                return var, rotulo_valor(var, outro), True
            rv = rotulo_valor(var, val)
            return var, (rv if direita else f"não {rv}"), direita
        if feat in ROTULO_BINARIA:
            return feat, ROTULO_BINARIA[feat][0 if direita else 1], direita
        n = int(np.floor(limiar)) if not direita else int(np.floor(limiar)) + 1
        txt = (f"{ROTULOS_VARIAVEIS[feat]} ≥ {n}" if direita else f"{ROTULOS_VARIAVEIS[feat]} ≤ {n}")
        return feat, txt, True

    def andar(no: int, caminho: list):
        if t.children_left[no] == -1:
            mask = folha == no
            n = int(mask.sum())
            taxa = float(y[mask].mean()) if n else 0.0
            # simplifica: se houver condição positiva numa variável, descarta as negativas dela
            pos = {v for v, _, p in caminho if p}
            conds = []
            for v, txt, p in caminho:
                if (p or v not in pos) and txt not in conds:
                    conds.append(txt)
            texto = f"SE {' E '.join(conds)} → {br(taxa * 100)}% fatais (vs. {br(taxa_geral * 100)}% geral)"
            regras.append({"texto": texto, "n": n, "taxa_fatal": round(taxa * 100, 2)})
            return
        f, lim = nomes[t.feature[no]], t.threshold[no]
        andar(t.children_left[no], caminho + [condicao(f, False, lim)])
        andar(t.children_right[no], caminho + [condicao(f, True, lim)])

    andar(0, [])
    regras = [r for r in regras if r["n"] >= 200]
    regras.sort(key=lambda r: -r["taxa_fatal"])
    return regras[:8]


# ---------------------------------------------------------------------------
# Rankings (2019–2025, notificações incluídas)
# ---------------------------------------------------------------------------
def minmax(s: pd.Series) -> pd.Series:
    lo, hi = s.min(), s.max()
    return (s - lo) / (hi - lo) if hi > lo else s * 0.0


def pontuar(df: pd.DataFrame, pesos: dict[str, float]) -> pd.DataFrame:
    sc = sum(minmax(df[c].astype(float).fillna(df[c].min())) * w for c, w in pesos.items())
    df = df.copy()
    df["score"] = (sc / sum(pesos.values()) * 100).round().astype(int)
    df = df.sort_values(["score", "obitos"], ascending=False).reset_index(drop=True)
    df["posicao"] = np.arange(1, len(df) + 1)
    return df


def registros(df: pd.DataFrame, campos: list[str]) -> list[dict]:
    out = []
    for _, r in df[campos].iterrows():
        item = {}
        for c in campos:
            v = r[c]
            if pd.isna(v):
                item[c] = None
            elif c in ("letalidade", "obitos_100mil", "risco_medio", "pct_obitos"):
                item[c] = round(float(v), 4 if c == "risco_medio" else 1)
            else:
                item[c] = int(v)
        out.append(item)
    return out


def rankings(S: pd.DataFrame, P: pd.DataFrame, risco: pd.Series | None) -> dict:
    s = S[S["ano"].between(ANO_INI_PADRAO, ANO_FIM_PADRAO)].copy()
    n_anos = ANO_FIM_PADRAO - ANO_INI_PADRAO + 1
    com_modelo = risco is not None
    # risco previsto (out-of-fold) só existe para sinistros da base de treino; demais = NaN
    s["risco"] = risco.reindex(s["id"]).values if com_modelo else np.nan
    pesos = {"obitos": 0.5, "letalidade": 0.3, "risco_medio": 0.2} if com_modelo else {"obitos": 0.6, "letalidade": 0.4}

    # Municípios
    m = s.groupby("municipio").agg(sinistros=("id", "size"), obitos=("n_obitos", "sum"),
                                   risco_medio=("risco", "mean")).reset_index()
    m["letalidade"] = m["obitos"] / m["sinistros"] * 100
    m["municipio"] = m["municipio"].map(lambda x: indice("municipio", x))
    m["obitos_100mil"] = m.apply(lambda r: r["obitos"] / n_anos / POPULACAO_2022[int(r["municipio"])] * 1e5, axis=1)
    m = pontuar(m, pesos)

    # Períodos: dia da semana × turno (sem turno "Não informado")
    q = s[s["turno"] != ND]
    p = q.groupby(["dia_semana", "turno"]).agg(sinistros=("id", "size"), obitos=("n_obitos", "sum"),
                                               risco_medio=("risco", "mean")).reset_index()
    p["letalidade"] = p["obitos"] / p["sinistros"] * 100
    p["dia_semana"] = p["dia_semana"].map(lambda x: indice("dia_semana", x))
    p["turno"] = p["turno"].map(lambda x: indice("turno", x))
    p = pontuar(p, pesos)

    # Perfis: modo × faixa etária (pessoas; sem categorias "Não informado")
    v = P[P["ano"].between(ANO_INI_PADRAO, ANO_FIM_PADRAO)]
    v = v[(v["modo_vitima"] != ND) & (v["faixa_etaria"] != ND)]
    pf = v.groupby(["modo_vitima", "faixa_etaria"]).agg(
        pessoas=("id_pessoa", "size"), obitos=("gravidade", lambda g: int((g == "FATAL").sum()))).reset_index()
    pf = pf[pf["obitos"] > 0]
    pf["pct_obitos"] = pf["obitos"] / pf["obitos"].sum() * 100
    pf["letalidade"] = pf["obitos"] / pf["pessoas"] * 100
    pf["modo_vitima"] = pf["modo_vitima"].map(lambda x: indice("modo_vitima", x))
    pf["faixa_etaria"] = pf["faixa_etaria"].map(lambda x: indice("faixa_etaria", x))
    pf = pontuar(pf, {"obitos": 0.6, "letalidade": 0.4})

    if com_modelo:
        desc = ("Score de 0 a 100 (100 = maior prioridade). Municípios e períodos: 0,5 × óbitos + 0,3 × letalidade "
                "+ 0,2 × risco médio previsto pelo modelo, cada termo normalizado por min-max. Perfis de vítima: "
                "0,6 × óbitos + 0,4 × letalidade (óbitos por 100 pessoas envolvidas), pois o modelo é por sinistro. "
                f"Período {ANO_INI_PADRAO}–{ANO_FIM_PADRAO}, notificações incluídas.")
    else:
        desc = ("Score de 0 a 100 (100 = maior prioridade): 0,6 × óbitos + 0,4 × letalidade, cada termo "
                "normalizado por min-max (ranking por indicadores, sem modelo). "
                f"Período {ANO_INI_PADRAO}–{ANO_FIM_PADRAO}, notificações incluídas.")
    cm = ["municipio", "sinistros", "obitos", "letalidade", "obitos_100mil", "risco_medio", "score", "posicao"]
    cp = ["dia_semana", "turno", "sinistros", "obitos", "letalidade", "risco_medio", "score", "posicao"]
    cf = ["modo_vitima", "faixa_etaria", "pessoas", "obitos", "pct_obitos", "letalidade", "score", "posicao"]
    return {"municipios": registros(m, cm), "periodos": registros(p, cp), "perfis": registros(pf, cf),
            "descricao_score": desc}


# ---------------------------------------------------------------------------
def main() -> None:
    S = pd.read_parquet(PQ_SINISTROS)
    P = pd.read_parquet(PQ_PESSOAS)
    df, removidos = base_treino(S)
    df = df.reset_index(drop=True)
    X, grupos = matriz_x(df)
    y = df["fatal"].to_numpy()
    taxa_geral = float(y.mean())
    print(f"Base de treino: {len(df)} sinistros, {int(y.sum())} fatais ({taxa_geral:.2%})")

    lista, oof = validar(X, y)
    melhor = max(lista, key=lambda m: m["metricas"]["roc_auc"]["media"])
    escolhido = melhor["nome"]
    auc = melhor["metricas"]["roc_auc"]["media"]
    status = "ok" if auc >= AUC_MINIMO else "fraco"

    clf = modelos()[escolhido][1]().fit(X, y)
    importancias, shap_global, shap_cats = interpretar(clf, X, df, grupos, taxa_geral)
    regras = regras_arvore(X, y, taxa_geral)

    # Checagem de coerência com os insights descritivos (§7: investigar contradições)
    by = {(c["variavel"], c["valor"]): c["shap_medio"] for c in shap_cats}
    alertas = []
    for chave, esperado in [(("tipo_via", "ESTRADAS E RODOVIAS"), +1), (("turno", "MADRUGADA"), +1),
                            (("tipo_sinistro", "ATROPELAMENTO"), +1)]:
        if chave in by and np.sign(by[chave]) != esperado:
            alertas.append(f"SHAP de {chave} contradiz o insight descritivo")
    for a in alertas:
        print("  ALERTA:", a)

    risco = pd.Series(oof[escolhido], index=df["id"].values) if status == "ok" else None
    rank = rankings(S, P, risco)

    limitacoes = [
        f"Base do modelo: {mil(len(df))} sinistros de {INICIO_NAO_FATAIS} a {int(df['ano'].max())} "
        f"({mil(int(y.sum()))} fatais).",
        f"Removidos da base: {mil(removidos['antes_2019'])} registros anteriores a 2019 (só havia fatais), "
        f"{mil(removidos['notificacoes'])} notificações (quase sem dados de vítimas) e "
        f"{mil(removidos['info_incompleta'])} sinistros com turno, tipo de via ou tipo de sinistro \"Não informado\" "
        f"({removidos['fatais_removidos_info_incompleta']} deles fatais), porque essas categorias refletem o jeito de "
        "registrar e não o risco.",
        "A administração da via (prefeitura, concessionária, DER…) não entra no modelo: o \"Não informado\" dela é "
        "quase todo fatal. Ela aparece só nos indicadores descritivos.",
        "Os contadores qtd_veic_outros e qtd_veic_nao_disponivel não entram no modelo, para não capturar a qualidade "
        "do registro.",
        "O modelo foi treinado com pesos balanceados entre fatais e não fatais: o \"risco\" previsto serve para "
        "ordenar, não é a probabilidade real de morte.",
        f"SHAP calculado numa amostra aleatória de {mil(min(N_SHAP, len(X)))} sinistros.",
        "Associação não é causa: o modelo mostra em que circunstâncias os sinistros fatais são mais frequentes, "
        "não por que eles acontecem.",
        "Faltam variáveis importantes que o Infosiga não traz: velocidade, iluminação, fiscalização, uso de "
        "capacete/cinto e volume de tráfego.",
        f"{int(df['ano'].max())} está incompleto e entra na base do modelo; os rankings usam "
        f"{ANO_INI_PADRAO}–{ANO_FIM_PADRAO}.",
    ]
    if status == "fraco":
        limitacoes.insert(0, f"O melhor modelo teve ROC-AUC {br(auc)} (< {AUC_MINIMO}): o ranking usa só indicadores.")
    limitacoes += alertas

    modelo = {
        "status": status,
        "metodo_ranking": "modelo" if status == "ok" else "indicadores",
        "alvo": "fatal",
        "periodo": [INICIO_NAO_FATAIS, int(df["ano"].max())],
        "n_amostras": int(len(df)),
        "n_fatais": int(y.sum()),
        "validacao": "StratifiedKFold(n_splits=5, shuffle=True, random_state=42)",
        "variaveis": [{"variavel": v, "rotulo": ROTULOS_VARIAVEIS[v]} for v in VARIAVEIS],
        "modelos": lista,
        "modelo_escolhido": escolhido,
        "linha_base": {"taxa_fatal": round(taxa_geral, 4)},
        "importancias": importancias,
        "shap_global": shap_global,
        "shap_categorias": shap_cats,
        "regras_arvore": regras,
        "ranking": rank,
        "limitacoes": limitacoes,
        "gerado_em": datetime.now().replace(microsecond=0).isoformat(),
    }
    gravar_json(modelo, DIR_WEB_DATA / "modelo.json", compacto=False)
    print(f"OK modelo status={status} escolhido={escolhido} ROC-AUC={auc:.3f}")
    print("  importâncias:", [(d["variavel"], d["importancia"]) for d in importancias[:6]])
    print("  shap top +:", [(c["variavel"], c["valor"], c["shap_medio"]) for c in shap_cats[:6]])
    print("  shap top −:", [(c["variavel"], c["valor"], c["shap_medio"]) for c in shap_cats[-4:]])
    for r in regras[:5]:
        print("  regra:", r["texto"], f"(n={r['n']})")


if __name__ == "__main__":
    main()
