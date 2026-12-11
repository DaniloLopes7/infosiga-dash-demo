# AGENTS.md — Protótipo Segurança Viária RMBS (Infosiga-SP)

Este arquivo é o **contrato** entre dois agents que trabalham ao mesmo tempo:

| Agent | Papel | Dono de |
|---|---|---|
| **BACK** | Python: lê os CSVs, integra, calcula, modela, exporta | `src/`, `data/processed/`, `reports/`, `requirements.txt`, `web/data/data.js`, `web/data/*.json` |
| **FRONT** | HTML/CSS/JS puro: interface, filtros, gráficos, mapa | `web/index.html`, `web/style.css`, `web/app.js`, `web/js/`, `web/vendor/`, `web/data/data.mock.js` |

Contexto completo do projeto: `docs/PLANO_PROTOTIPO.md`. Em caso de conflito, **este arquivo vence**.

---

## 0. Regras de convivência (os dois agents)

1. **Cada um só escreve nos arquivos que são seus** (tabela acima). Arquivos compartilhados (`AGENTS.md`, `README.md`, `docs/`) só são alterados pelo orquestrador humano.
2. **O contrato (seção 3) não muda por decisão de um agent.** Se precisar de um campo novo ou de uma mudança, escreva o pedido em `docs/PEDIDOS_CONTRATO.md` (formato: `- [FRONT→BACK] campo X em Y, motivo`) e continue com o que já existe. O orquestrador decide e atualiza este arquivo.
3. **`data/raw/` e `data/rmbs/` são somente leitura.** `data/rmbs/` é versionado; `data/raw/` e `data/processed/` não (estão no `.gitignore`).
4. Cada agent trabalha na sua branch: `back/<etapa>` e `front/<etapa>`. Os arquivos não se sobrepõem, então o merge não deve ter conflito.
5. Ao terminar um marco (seção 6), atualize sua linha em `docs/STATUS.md`: `BACK | B3 concluído | 2026-12-11 14:30 | observações`.
6. Idioma: código e chaves em **snake_case sem acento**. Textos da interface em **pt-BR com acento**.
7. **Números corretos valem mais que funcionalidades.** Se um número não puder ser calculado com segurança, mostre "—" e explique. Não invente.

---

## 1. Fatos sobre os dados (já verificados)

**Dicionário completo, com todas as colunas, % de preenchimento, valores e totais por ano: `docs/DADOS.md`.** Leia esse arquivo antes de abrir qualquer CSV.

**Entrada do BACK = `data/rmbs/`** (versionado no git, somente leitura, já recortado na RMBS):

| arquivo | linhas | conteúdo |
|---|---|---|
| `data/rmbs/sinistros_rmbs.csv` | 62.436 | 1 linha por sinistro, 2015-01 a 2026-10 |
| `data/rmbs/pessoas_rmbs.csv` | 96.829 | 1 linha por pessoa envolvida |
| `data/rmbs/veiculos_rmbs.csv` | 81.417 | 1 linha por veículo envolvido |

- **UTF-8**, separador `;`, LF, mesmas colunas dos originais. Decimal com **vírgula** em `latitude`/`longitude`. `qtd_*` vazios = 0.
- Os CSVs originais (estado inteiro, latin-1, ~950 MB) ficam em `data/raw/`, fora do git, só para auditoria. Não é preciso usá-los.
- Junção: `id_sinistro` (pessoas e veículos também têm `id_veiculo`). 0 ids duplicados; toda pessoa tem sinistro no recorte.
- Cobertura: 2015-01 até **2026-10** (2026 está **incompleto**).
- 2015–2018: só registros fatais (~250/ano). Não fatais só a partir de 2019 (6–9 mil/ano).
- `tipo_registro`: `SINISTRO NAO FATAL` 42.806 · `NOTIFICACAO` 16.644 · `SINISTRO FATAL` 2.986.
- **Óbitos = 3.110** (`sum(qtd_gravidade_fatal)` = pessoas com `gravidade_lesao == FATAL`; as bases batem).
- **NOTIFICACAO quase nunca tem pessoas:** 15.547 sinistros não têm nenhuma linha em `pessoas`, e 15.362 deles são NOTIFICACAO. Eles contam como sinistros, mas não aparecem nos gráficos de vítimas.
- **Coordenadas:** 4.908 sinistros sem coordenada, sendo **3.743 só em 2025 (41% do ano)**. Nos outros anos de 2019+ a falta é ~1%. A interface precisa avisar isso no mapa.
- 158 sinistros sem hora (`turno = NAO DISPONIVEL`).
- `turno` já vem pronto: MADRUGADA 0–5h, MANHA 6–11h, TARDE 12–17h, NOITE 18–23h.
- Em `pessoas`, `modo_transporte_vitima` só vem preenchido para vítimas fatais. `tipo_veiculo_vitima` vem vazio para pedestres. Use a regra de `modo_vitima` da seção 3.4.

Colunas usadas de `sinistros_rmbs.csv`:
`id_sinistro, tipo_registro, data_sinistro, ano_sinistro, mes_sinistro, hora_sinistro, dia_da_semana, turno, tipo_via, latitude, longitude, cod_ibge, municipio, regiao_administrativa, administracao, tp_sinistro_primario, qtd_pedestre, qtd_bicicleta, qtd_motocicleta, qtd_automovel, qtd_onibus, qtd_caminhao, qtd_gravidade_fatal, qtd_gravidade_grave, qtd_gravidade_leve`

Colunas usadas de `pessoas_rmbs.csv`:
`id_sinistro, id_pessoa, municipio, regiao_administrativa, tipo_via, tipo_veiculo_vitima, tipo_de_vitima, modo_transporte_vitima, sexo, idade, gravidade_lesao, ano_sinistro, mes_sinistro`

---

## 2. Arquitetura e fluxo

```
data/rmbs/*.csv ──BACK──► data/processed/rmbs_*.parquet ──BACK──► web/data/data.js ──FRONT──► web/index.html
                                                                 (window.INFOSIGA_DATA)
```

- O FRONT carrega **apenas** `web/data/data.js` via `<script>`. **Sem `fetch`**, para funcionar com `file://`.
- Enquanto o BACK não entrega, o FRONT usa `web/data/data.mock.js`, que segue o mesmo contrato com dados fictícios.
- Ordem no `index.html`:
  ```html
  <script src="data/data.js"></script>       <!-- BACK; pode não existir ainda -->
  <script src="data/data.mock.js"></script>  <!-- FRONT; só preenche se não houver dados reais -->
  ```
  `data.mock.js` começa com `if (!window.INFOSIGA_DATA) { window.INFOSIGA_DATA = {...} }` e define `meta.mock = true`. Com `meta.mock === true`, a interface mostra uma faixa fixa **"DADOS FICTÍCIOS — apenas para desenvolvimento"**.
- **A filtragem e os indicadores de Panorama e Mapa são calculados no navegador** a partir das tabelas de §3.3 e §3.4. O BACK entrega dados limpos e codificados. O FRONT agrega.
- O modelo e o ranking são **pré-calculados pelo BACK** (§3.5). O navegador não treina nada.

---

## 3. CONTRATO DE DADOS (`window.INFOSIGA_DATA`)

```js
window.INFOSIGA_DATA = {
  meta:      { ... },   // §3.1, §3.2
  sinistros: { ... },   // §3.3: uma linha por sinistro (colunar)
  vitimas:   { ... },   // §3.4: contagens agregadas de pessoas (colunar)
  modelo:    { ... }    // §3.5: resultados do modelo e ranking
}
```

**Formato colunar:** cada tabela é `{ "n": <linhas>, "colunas": {"campo": [v0, v1, ...], ...} }`. Todos os arrays têm comprimento `n`. Categorias são **inteiros** que indexam `meta.dicionarios[campo]`. Ausente = `null`.

O BACK também grava cada parte como JSON separado (`web/data/meta.json`, `sinistros.json`, `vitimas.json`, `modelo.json`) para inspeção. O `data.js` é a junção dos quatro.

### 3.1 `meta`

```json
{
  "versao_contrato": "1.0",
  "mock": false,
  "gerado_em": "2026-12-11T14:30:00",
  "fonte": "Infosiga-SP — https://dadosabertos.sp.gov.br/dataset/sinistros-infosiga",
  "cobertura": { "inicio": "2015-01", "fim": "2026-10", "inicio_nao_fatais": 2019, "ano_incompleto": 2026 },
  "anos": [2015, 2016, ..., 2026],
  "bbox": { "lat_min": -24.4, "lat_max": -23.7, "lon_min": -47.2, "lon_max": -45.9 },
  "dicionarios": { ... },        // §3.2
  "checagens": {                 // totais de referência para autoteste do FRONT
    "por_ano": [ { "ano": 2025, "sinistros": 9068, "obitos": 0, "sinistros_fatais": 274 } ]
  },
  "qualidade": { "pct_coord_validas": 0.0, "n_sem_hora": 158, "n_sem_coord": 0 },
  "notas": [ "Não fatais só a partir de 2019.", "2026 vai até outubro." ]
}
```

### 3.2 `meta.dicionarios`: ordem FIXA (o índice é o código)

Cada entrada é `{ "codigo": "<valor da fonte>", "rotulo": "<texto da interface>" }`. **A ordem abaixo é obrigatória**, para que mock e dados reais usem os mesmos índices.

| dicionário | ordem (índice 0, 1, 2…) → rótulo |
|---|---|
| `municipio` | BERTIOGA→Bertioga, CUBATAO→Cubatão, GUARUJA→Guarujá, ITANHAEM→Itanhaém, MONGAGUA→Mongaguá, PERUIBE→Peruíbe, PRAIA GRANDE→Praia Grande, SANTOS→Santos, SAO VICENTE→São Vicente |
| `turno` | MADRUGADA→Madrugada (0h–6h), MANHA→Manhã (6h–12h), TARDE→Tarde (12h–18h), NOITE→Noite (18h–24h), NAO DISPONIVEL→Não informado |
| `tipo_via` | VIAS URBANAS→Urbana, ESTRADAS E RODOVIAS→Rodovia, NAO DISPONIVEL→Não informado |
| `tipo_sinistro` | COLISAO→Colisão, ATROPELAMENTO→Atropelamento, CHOQUE→Choque, OUTROS→Outros, NAO DISPONIVEL→Não informado |
| `tipo_registro` | SINISTRO FATAL→Fatal, SINISTRO NAO FATAL→Não fatal, NOTIFICACAO→Notificação |
| `gravidade` | FATAL→Fatal, GRAVE→Grave, LEVE→Leve, ILESO→Ileso, NAO DISPONIVEL→Não informado |
| `modo_vitima` | PEDESTRE→Pedestre, MOTOCICLETA→Motocicleta, BICICLETA→Bicicleta, AUTOMOVEL→Automóvel, ONIBUS→Ônibus, CAMINHAO→Caminhão, OUTROS→Outros, NAO DISPONIVEL→Não informado |
| `sexo` | MASCULINO→Masculino, FEMININO→Feminino, NAO DISPONIVEL→Não informado |
| `faixa_etaria` | 0-17→0–17, 18-24→18–24, 25-34→25–34, 35-44→35–44, 45-59→45–59, 60+→60 ou mais, NAO DISPONIVEL→Não informado |
| `dia_semana` | SEG→Seg, TER→Ter, QUA→Qua, QUI→Qui, SEX→Sex, SAB→Sáb, DOM→Dom |

`municipio` também tem `"cod_ibge"` (3506359, 3513504, 3518701, 3522109, 3531100, 3537602, 3541000, 3548500, 3551009, na ordem acima) e `"populacao"` (Censo IBGE 2022 com a fonte citada em `meta.notas`, ou `null` se o BACK não tiver o dado com segurança).

### 3.3 `sinistros`: uma linha por sinistro da RMBS (2015 a 2026-10)

| campo | tipo | regra (BACK) |
|---|---|---|
| `id` | int | `id_sinistro` |
| `ano` | int | `ano_sinistro` |
| `mes` | int 1–12 | `mes_sinistro` |
| `dia_semana` | int 0–6 | 0 = segunda … 6 = domingo, calculado a partir de `data_sinistro` |
| `hora` | int 0–23 \| null | da `hora_sinistro` (`HH:MM`) |
| `turno` | idx | dicionário `turno` |
| `municipio` | idx | dicionário `municipio` |
| `tipo_via` | idx | dicionário `tipo_via` |
| `tipo_sinistro` | idx | de `tp_sinistro_primario` |
| `tipo_registro` | idx | dicionário `tipo_registro` |
| `fatal` | 0/1 | 1 se `qtd_gravidade_fatal > 0` ou `tipo_registro == SINISTRO FATAL` |
| `n_obitos` | int | `qtd_gravidade_fatal` (vazio = 0) |
| `n_graves` | int | `qtd_gravidade_grave` (vazio = 0) |
| `n_leves` | int | `qtd_gravidade_leve` (vazio = 0) |
| `env_moto` | 0/1 | `qtd_motocicleta > 0` |
| `env_pedestre` | 0/1 | `qtd_pedestre > 0` ou `tp_sinistro_primario == ATROPELAMENTO` |
| `env_bicicleta` | 0/1 | `qtd_bicicleta > 0` |
| `env_pesado` | 0/1 | `qtd_onibus > 0` ou `qtd_caminhao > 0` |
| `verao` | 0/1 | mês em {12, 1, 2} **ou** data dentro da semana de Carnaval (sábado a Quarta-feira de Cinzas) do ano |
| `lat` | float \| null | vírgula → ponto, 5 casas; `null` se estiver fora do `bbox` |
| `lon` | float \| null | idem |

### 3.4 `vitimas`: pessoas agregadas (uma linha por combinação, com contagem)

Granularidade: `ano × municipio × tipo_via × gravidade × modo_vitima × sexo × faixa_etaria`.

| campo | tipo | regra (BACK) |
|---|---|---|
| `ano`, `municipio`, `tipo_via` | int / idx / idx | como em §3.3 |
| `gravidade` | idx | `gravidade_lesao` |
| `modo_vitima` | idx | se `tipo_de_vitima == PEDESTRE` → PEDESTRE; senão `tipo_veiculo_vitima` se não vazio; senão `modo_transporte_vitima` se não vazio; senão NAO DISPONIVEL |
| `sexo` | idx | `sexo` |
| `faixa_etaria` | idx | a partir de `idade` (int); vazio ou inválido → NAO DISPONIVEL |
| `n` | int | número de pessoas |

### 3.5 `modelo`

```json
{
  "status": "ok",                      // "ok" | "fraco" | "ausente"
  "metodo_ranking": "modelo",          // "modelo" | "indicadores" (plano B; a interface deve dizer isso)
  "alvo": "fatal",
  "periodo": [2019, 2026],
  "n_amostras": 0, "n_fatais": 0,
  "validacao": "StratifiedKFold(n_splits=5, shuffle=True, random_state=42)",
  "variaveis": [ { "variavel": "tipo_via", "rotulo": "Tipo de via" } ],
  "modelos": [
    {
      "nome": "arvore_decisao",        // "arvore_decisao" | "random_forest"
      "rotulo": "Árvore de decisão",
      "metricas": {
        "roc_auc":        { "media": 0.0, "dp": 0.0 },
        "pr_auc":         { "media": 0.0, "dp": 0.0 },
        "recall_fatal":   { "media": 0.0, "dp": 0.0 },
        "precisao_fatal": { "media": 0.0, "dp": 0.0 },
        "f1_fatal":       { "media": 0.0, "dp": 0.0 }
      },
      "matriz_confusao": { "vn": 0, "fp": 0, "fn": 0, "vp": 0 },
      "limiar": 0.5
    }
  ],
  "modelo_escolhido": "random_forest",
  "linha_base": { "taxa_fatal": 0.0 },   // proporção de fatais = precisão de um chute aleatório
  "importancias": [ { "variavel": "tipo_via", "rotulo": "Tipo de via", "importancia": 0.0 } ],   // ordem decrescente
  "shap_global":  [ { "variavel": "tipo_via", "rotulo": "Tipo de via", "media_abs": 0.0 } ],      // ordem decrescente
  "shap_categorias": [
    { "variavel": "turno", "valor": "MADRUGADA", "rotulo": "Madrugada", "shap_medio": 0.0, "n": 0,
      "explicacao": "Sinistros de madrugada têm mais chance de ser fatais." }
  ],
  "regras_arvore": [ { "texto": "SE rodovia E madrugada → 9% fatais (vs. 4% geral)", "n": 0, "taxa_fatal": 0.0 } ],
  "ranking": {
    "municipios": [ { "municipio": 7, "sinistros": 0, "obitos": 0, "letalidade": 0.0, "obitos_100mil": null, "risco_medio": 0.0, "score": 0, "posicao": 1 } ],
    "periodos":   [ { "dia_semana": 5, "turno": 3, "sinistros": 0, "obitos": 0, "letalidade": 0.0, "score": 0, "posicao": 1 } ],
    "perfis":     [ { "modo_vitima": 1, "faixa_etaria": 1, "obitos": 0, "pct_obitos": 0.0, "score": 0, "posicao": 1 } ],
    "descricao_score": "texto curto explicando a fórmula"
  },
  "limitacoes": [ "..." ]
}
```

- `score` é um inteiro de 0 a 100 (100 = maior prioridade). Fórmula padrão: média de min-max(`obitos`) com peso 0,5, min-max(`letalidade`) com peso 0,3 e min-max(`risco_medio` do modelo) com peso 0,2. No plano B, sem modelo: pesos 0,6 e 0,4. A fórmula usada vai escrita em `descricao_score`.
- Rankings usam o período 2019 a 2025 (anos completos com não fatais) e trazem **todos** os itens, ordenados por `posicao`.
- Se `status == "ausente"`, as listas vêm vazias e o FRONT mostra só o ranking por indicadores, avisando o usuário.

---

## 4. Indicadores: definição única (FRONT calcula, BACK confere)

`S` = linhas filtradas de `sinistros`. `V` = linhas filtradas de `vitimas`.

| id | nome na interface | fórmula | validade |
|---|---|---|---|
| `total_sinistros` | Sinistros | `count(S)` | só anos ≥ 2019; para anos < 2019 mostrar "—" e a nota |
| `total_obitos` | Óbitos | `sum(S.n_obitos)` | todos os anos |
| `sinistros_fatais` | Sinistros fatais | `count(S where fatal=1)` | todos os anos |
| `pct_fatais` | % de sinistros fatais | `sinistros_fatais / total_sinistros × 100` | só anos ≥ 2019 |
| `letalidade` | Óbitos por 100 sinistros | `total_obitos / total_sinistros × 100` | só anos ≥ 2019 |
| `obitos_100mil` | Óbitos por 100 mil hab. | `total_obitos / populacao × 100000` (por ano) | só se `populacao` ≠ null |
| `variacao_ano` | vs. ano anterior | `(x_ano − x_ano−1) / x_ano−1 × 100` | só com **um** ano selecionado. Para **2026**, comparar jan–out/2026 com **jan–out/2025** e escrever isso no card |
| `obitos_por_modo` | Óbitos por meio de transporte | `sum(V.n where gravidade=FATAL)` por `modo_vitima` | todos os anos |
| `vitimas_por_faixa` / `_por_sexo` | Perfil das vítimas | idem, por `faixa_etaria` / `sexo` (padrão: só FATAL; opção: FATAL + GRAVE) | — |

O BACK escreve estas mesmas definições em `reports/fichas_indicadores.md` e preenche `meta.checagens`. O FRONT, ao abrir com `?debug=1`, compara seus totais por ano com `meta.checagens.por_ano` e mostra o resultado no console.

---

## 5. Interface: filtros, estado e nomes (FRONT)

### 5.1 Estado único em `app.js`

```js
const estado = {
  aba: "panorama",            // "panorama" | "mapa" | "priorizacao" | "sobre"
  filtros: {
    municipio: null,          // null = todos | idx do dicionário municipio
    ano: null,                // null = intervalo padrão | int
    ano_inicio: 2019,         // usado quando ano == null
    ano_fim: 2026,
    turno: null,              // só aba mapa | idx
    mes: null,                // só aba mapa | 1–12
    temporada: "todas",       // só aba mapa | "todas" | "verao" | "resto"
    so_fatais: false          // só aba mapa
  }
};
```

- Qualquer mudança de filtro chama `aplicarFiltros()` e depois `renderizar(estado.aba)`.
- O estado vai para a URL (`?municipio=7&ano=2025&aba=mapa`), para poder abrir a demo direto num cenário pronto.

### 5.2 Escopo de cada filtro

| filtro | id do elemento | Panorama | Mapa | Priorização |
|---|---|---|---|---|
| Município | `#f-municipio` | ✔ | ✔ | só destaca a linha no ranking |
| Ano | `#f-ano` (opções: "2019–2026 (todos)", "2015–2026 (só óbitos)", 2015…2026) | ✔ | ✔ | — (fixo 2019–2025) |
| Turno | `#f-turno` | — | ✔ | — |
| Mês | `#f-mes` | — | ✔ | — |
| Temporada | `#f-temporada` (Todas / Verão / Resto do ano) | — | ✔ | — |
| Só fatais | `#f-so-fatais` (toggle) | — | ✔ | — |

Os filtros globais ficam no cabeçalho e os da aba Mapa ficam dentro da aba. Se o ano escolhido for < 2019, mostrar o aviso `#aviso-pre-2019`: "Antes de 2019 o Infosiga registra apenas sinistros fatais."

### 5.3 IDs dos elementos (fixos, para o README e os prints)

- Abas: `#aba-panorama`, `#aba-mapa`, `#aba-priorizacao`, `#aba-sobre`. Botões: `[data-aba="panorama"]`, etc.
- **Panorama:** cards `#card-sinistros`, `#card-obitos`, `#card-pct-fatais`, `#card-letalidade`; gráficos `#graf-evolucao-anual`, `#graf-obitos-municipio`, `#graf-modo-vitima`, `#graf-faixa-etaria`, `#graf-sexo`, `#graf-tipo-via`.
- **Mapa:** `#mapa` (Leaflet + Leaflet.heat), `#graf-hora-dia` (heatmap 7 × 24), `#mapa-contagem` ("N sinistros no mapa · M sem coordenada").
- **Priorização:** `#graf-importancia`, `#lista-fatores` (explicações em linguagem simples a partir de `shap_categorias`), `#tabela-metricas`, `#matriz-confusao`, `#ranking-municipios`, `#ranking-periodos`, `#ranking-perfis`, `#nota-metodo` (mostra `metodo_ranking` e `limitacoes`).
- **Sobre:** fonte, cobertura, `meta.notas`, `meta.qualidade`, metodologia resumida.

### 5.4 Funções principais (nomes fixos)

`carregarDados()`, `decodificar(campo, idx)` (devolve o rótulo), `aplicarFiltros()` (devolve `{S, V}`), `calcularIndicadores(S, V)` (devolve um objeto com as chaves da §4), `renderPanorama()`, `renderMapa()`, `renderPriorizacao()`, `renderSobre()`, `autoteste()`.

### 5.5 Bibliotecas e visual

- Chart.js 4, Leaflet 1.9, Leaflet.heat (+ plugin `chartjs-chart-matrix` para o heatmap, ou heatmap em `<table>`), com **cópia local em `web/vendor/`**, sem depender de CDN na hora da apresentação.
- Os tiles do OpenStreetMap precisam de internet. Sem rede, o mapa mostra só a camada de calor sobre fundo neutro, sem quebrar.
- Paleta fixa: fatal `#C0392B`, grave `#E67E22`, leve `#F1C40F`, neutro `#5D6D7E`. Fonte mínima de 16px. Leitura boa em projetor e layout responsivo.
- Números em pt-BR: `toLocaleString("pt-BR")`, porcentagem com 1 casa e vírgula.

---

## 6. Marcos e ordem de trabalho

Os dois começam juntos. O FRONT **nunca espera** o BACK porque usa o mock.

| # | BACK | # | FRONT |
|---|---|---|---|
| B1 | `src/01_perfil_dados.py` → `reports/qualidade_dados.md` | F1 | Esqueleto: abas, cabeçalho, filtros, `estado`, `data.mock.js` completo (todas as seções do contrato, ~2 mil sinistros fictícios dentro do bbox) |
| B2 | `src/02_integracao.py` → `data/processed/rmbs_sinistros.parquet`, `rmbs_pessoas.parquet` | F2 | Aba Panorama completa com o mock |
| B3 | `src/03_indicadores.py` + `src/05_exportar_web.py` → `data.js` com `meta`, `sinistros`, `vitimas` (e `modelo.status="ausente"`). **Libera os dados reais para o FRONT.** | F3 | Aba Mapa completa |
| B4 | `src/04_modelo.py` → `modelo.json`, re-exporta `data.js` | F4 | Aba Priorização (com o mock de `modelo`, incluindo os estados `ausente` e `indicadores`) |
| B5 | `reports/fichas_indicadores.md`, conferência dos números | F5 | Aba Sobre, `autoteste()`, teste offline via `file://`, prints em `docs/prints/` |

**Demo mínima garantida = B3 + F3.** Diferencial de IA = B4 + F4.

---

## 7. Instruções específicas

### BACK
- Python ≥ 3.11. `requirements.txt`: pandas, pyarrow, scikit-learn, shap, numpy. Execução: `python src/0X_*.py`, a partir da raiz do projeto.
- Ler `data/rmbs/*.csv` com `pd.read_csv(path, sep=";", dtype=str, keep_default_na=False)` (UTF-8, já recortado) e converter os tipos depois. Não usar `data/raw/`.
- Os scripts são idempotentes e cada um lê só a saída do anterior.
- Modelo (B4): período 2019+, alvo `fatal`. As variáveis **não podem vazar o desfecho**: proibido usar `n_obitos`, `n_graves`, `tipo_registro` ou `qtd_gravidade_*`. Permitido: `hora`/`turno`, `dia_semana`, `mes`, `verao`, `tipo_via`, `municipio`, `tipo_sinistro`, `env_*`, `qtd_*` de veículos. `class_weight="balanced"`. **Não reportar acurácia como métrica principal.**
- Plano B: se o ROC-AUC médio do melhor modelo for < 0,65, usar `status="fraco"` e `metodo_ranking="indicadores"`, mantendo as métricas para transparência.
- `data.js` sem espaços (`json.dumps(..., separators=(",", ":"), ensure_ascii=False)`), alvo < 5 MB, UTF-8.

### FRONT
- Sem framework e sem build. Abrir `web/index.html` com duplo clique tem que funcionar.
- Nunca usar o código bruto da fonte na tela: sempre passar por `decodificar()`.
- Toda aba lida com dado ausente: array vazio, `null`, `modelo.status != "ok"`.
- Não recalcular métricas do modelo: só exibir o que veio em `modelo`.
- O `data.mock.js` segue **exatamente** o §3, incluindo os dicionários na mesma ordem.

---

## 8. Definição de pronto (os dois)

- [ ] `web/index.html` abre via `file://` com dados reais, sem erro no console.
- [ ] `?debug=1`: o autoteste bate com `meta.checagens` em todos os anos.
- [ ] Os cards de 2025 (RMBS inteira) batem com `reports/qualidade_dados.md`.
- [ ] A faixa de "DADOS FICTÍCIOS" **não** aparece com dados reais.
- [ ] As limitações aparecem na interface: não fatais só desde 2019, 2026 incompleto, 41% dos sinistros de 2025 sem coordenada (aviso em `#mapa-contagem`), NOTIFICACAO sem dados de vítima.
