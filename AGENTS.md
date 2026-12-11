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

## 2. Arquitetura, fluxo e caminhos dos dados

```
data/rmbs/*.csv ──BACK──► data/processed/rmbs_*.parquet ──BACK──► web/data/data.js ──FRONT──► web/index.html
                                                                 (window.INFOSIGA_DATA)
```

### 2.1 Caminhos no disco (relativos à raiz do repositório)

| caminho | quem escreve | quem lê | no git? | conteúdo |
|---|---|---|---|---|
| `data/raw/*.csv` | ninguém | ninguém (só auditoria) | não | CSVs originais do estado inteiro, latin-1. Junction para `C:\Users\Dan\emdash\repositories\infosiga-dash-demo\data\raw\` |
| `data/rmbs/sinistros_rmbs.csv` | ninguém (somente leitura) | BACK `02_integracao.py` | sim | 62.436 sinistros RMBS, UTF-8 |
| `data/rmbs/pessoas_rmbs.csv` | ninguém (somente leitura) | BACK `02_integracao.py` | sim | 96.829 pessoas |
| `data/rmbs/veiculos_rmbs.csv` | ninguém (somente leitura) | BACK `02_integracao.py` | sim | 81.417 veículos |
| `docs/DADOS.md` | orquestrador | os dois | sim | dicionário de colunas e totais por ano |
| `data/processed/rmbs_sinistros.parquet` | BACK `02` | BACK `03`, `04` | não | 1 linha por sinistro, com os campos de §3.3 já decodificados (texto) |
| `data/processed/rmbs_pessoas.parquet` | BACK `02` | BACK `03`, `04` | não | 1 linha por pessoa, com `modo_vitima` e `faixa_etaria` |
| `data/processed/rmbs_veiculos.parquet` | BACK `02` | BACK `04` (opcional) | não | 1 linha por veículo |
| `reports/qualidade_dados.md` | BACK `01` | humano | sim | relatório de qualidade |
| `reports/fichas_indicadores.md` | BACK `03` | humano | sim | definição de cada indicador e insight (§4 e §4.1) |
| `web/data/meta.json` | BACK `03` | inspeção | sim | §3.1 + §3.2 |
| `web/data/sinistros.json` | BACK `03` | inspeção | sim | §3.3 |
| `web/data/vitimas.json` | BACK `03` | inspeção | sim | §3.4 |
| `web/data/modelo.json` | BACK `04` | inspeção | sim | §3.5 |
| `web/data/data.js` | BACK `05_exportar_web.py` | **FRONT** (único arquivo de dados que o FRONT lê) | sim | `window.INFOSIGA_DATA = {meta, sinistros, vitimas, modelo}` |
| `web/data/data.mock.js` | FRONT | FRONT | sim | mesmo formato, dados fictícios, `meta.mock = true` |
| `web/index.html`, `web/style.css`, `web/app.js`, `web/js/*.js` | FRONT | navegador | sim | interface |
| `web/vendor/` | FRONT | navegador | sim | Chart.js, Leaflet, Leaflet.heat (cópias locais) |

### 2.2 Caminhos no navegador (`window.INFOSIGA_DATA`)

| caminho JS | o que é |
|---|---|
| `INFOSIGA_DATA.meta.dicionarios.<campo>[idx].rotulo` | texto de uma categoria (use `decodificar(campo, idx)`) |
| `INFOSIGA_DATA.meta.checagens.por_ano` | totais de referência por ano |
| `INFOSIGA_DATA.meta.checagens.insights` | valores de referência dos insights (§4.1) |
| `INFOSIGA_DATA.sinistros.n` | nº de linhas da tabela de sinistros |
| `INFOSIGA_DATA.sinistros.colunas.<campo>[i]` | valor do campo na linha `i` (campos em §3.3) |
| `INFOSIGA_DATA.vitimas.colunas.<campo>[i]` | idem para vítimas agregadas (§3.4); somar `colunas.n` |
| `INFOSIGA_DATA.modelo.*` | resultados do modelo e rankings (§3.5) |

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

> **Nota (BACK, 2026-12-11):** a implementação real acrescenta campos **aditivos** (nenhum campo deste contrato foi removido ou renomeado). Lista completa e motivos na **§9.2**.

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
    "por_ano": [ { "ano": 2025, "sinistros": 9068, "obitos": 285, "sinistros_fatais": 274 } ],
    "insights": [ { "id": "I01", "valor": 40.0 } ]   // um item por insight da §4.1; qual número vai em "valor": §4.2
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
| `administracao` | PREFEITURA→Prefeitura, CONCESSIONÁRIA→Concessionária, DER→DER, DNIT→DNIT, ARTESP→ARTESP, NAO DISPONIVEL→Não informado (vazio na fonte → NAO DISPONIVEL; atenção: `CONCESSIONÁRIA` vem **com acento** na fonte) |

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
| `administracao` | idx | `administracao` (quem administra a via) |
| `info_incompleta` | 0/1 | 1 se `turno`, `tipo_via` ou `tipo_sinistro` = NAO DISPONIVEL (ver §4, regra de categorias "Não informado") |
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

**Regras de cálculo que valem para todas as taxas:**

1. **Categorias "Não informado" ficam fora das taxas.** Nos registros fatais, `turno`, `tipo_via` e `administracao` vêm "NAO DISPONIVEL" com muito mais frequência. Por isso essas categorias têm letalidade perto de 100%, um artefato do registro e não um risco real. Em gráficos de **contagem**, mostre "Não informado" como barra cinza. Em gráficos de **taxa** (letalidade, % fatais), omita essa categoria e escreva "N registros sem informação foram excluídos".
2. **Notificações:** o filtro global `incluir_notificacoes` (padrão `true`) remove as linhas com `tipo_registro = NOTIFICACAO`. Isso muda os denominadores: a letalidade 2019–2025 vai de 3,17 (com notificações) para 4,37 (sem). Ao lado da letalidade, mostre a base usada.
3. **Período padrão dos insights: 2019–2025** (anos completos com não fatais). Os valores de referência da §4.1 usam esse período, toda a RMBS e notificações incluídas.
4. Para comparar categorias, o principal é a **letalidade** (óbitos/100 sinistros). Contagens absolutas servem para mostrar volume.

### 4.1 Catálogo de insights (o que a demo mostra)

Os valores de referência foram calculados em `data/rmbs/` (RMBS, 2019–2025). O BACK recalcula e grava em `meta.checagens.insights`. O FRONT recalcula com os filtros do usuário e, com `?debug=1`, compara os valores dos filtros padrão.

> **Nota (BACK):** qual número de cada insight vai em `valor` (o que o autoteste compara) está definido na **§9.3**. Todos os I01–I16 com referência numérica batem com a coluna "referência" abaixo (I07 dá 76,3).

| id | aba / elemento | pergunta | cálculo (caminho dos dados) | visual | referência 2019–2025 | cuidado ao apresentar |
|---|---|---|---|---|---|---|
| I01 | Panorama `#graf-modo-vitima` + `#destaques` | Quem morre no trânsito? | `vitimas`: `sum(n)` com `gravidade=FATAL`, por `modo_vitima`, ÷ total de óbitos | barras horizontais ordenadas | **Motociclistas 40,0%** (711 de 1.776) | — |
| I02 | Panorama `#graf-modo-vitima` + `#destaques` | Pedestres | idem, `modo_vitima=PEDESTRE` | mesma barra | **Pedestres 27,0%** (479) | — |
| I03 | Panorama `#graf-modo-vitima` + `#destaques` | Ciclistas | idem, `modo_vitima=BICICLETA` | mesma barra | **Ciclistas 16,7%** (296), **mais que ocupantes de automóvel (11,3%)** | característica forte da Baixada: vale destacar |
| I04 | Panorama `#graf-faixa-etaria` | Idosos a pé | `vitimas`: FATAL, `modo_vitima=PEDESTRE`, `faixa_etaria=60+` ÷ FATAL pedestre | barras empilhadas modo × faixa | **35,5% dos pedestres mortos têm 60+** (170 de 479) | 99 pedestres mortos sem idade |
| I05 | Panorama `#graf-sexo` | Sexo | `vitimas`: FATAL por `sexo` | barra única 100% | **Homens 83,0%** | — |
| I06 | Panorama `#graf-tipo-via` + `#destaques` | Rodovia × cidade | `sinistros`: letalidade por `tipo_via` | 2 barras + texto "N× mais letal" | **Rodovia 8,1 × urbana 1,8 óbitos/100 sinistros (4,4×).** Rodovias têm 17,5% dos sinistros e **45% dos óbitos** | excluir "Não informado" (regra 1) |
| I07 | Panorama `#graf-evolucao-anual` | Tendência | `sinistros`: `sum(n_obitos)` por `ano`, 2015–2026; `vitimas`: série extra só de motociclistas | linha com 2 séries | Óbitos 225 (2021) → 284 (2024). **Óbitos de motociclistas: 76 (2021) → 134 (2024), +76%** | 2026 incompleto: linha tracejada ou nota |
| I08 | Panorama `#graf-obitos-municipio` | Onde morrem mais (volume) | `sinistros`: `sum(n_obitos)` por `municipio` | barras ordenadas | **Praia Grande e São Vicente: 300 óbitos cada**; Santos 272 | volume depende da população: mostrar `obitos_100mil` se houver |
| I09 | Panorama `#graf-letalidade-municipio` | Onde é mais letal | `sinistros`: letalidade por `municipio` | barras ordenadas | **Itanhaém 6,6** (maior), Peruíbe 5,7; **Santos 1,9** (menor) | municípios do litoral sul têm mais trechos de rodovia |
| I10 | Mapa `#graf-hora-dia` | Quando os fatais acontecem | `sinistros` com `fatal=1`: `sum(n_obitos)` por `dia_semana` × `hora` | heatmap 7 × 24 | picos em **sábado 18–19h, sábado 5h, domingo 19–20h** | — |
| I11 | Mapa `#graf-letalidade-turno` | Madrugada | `sinistros`: letalidade por `turno` | barras | **Madrugada 7,1** × tarde 2,1 (3,4×) | excluir turno "Não informado" |
| I12 | Mapa `#graf-via-turno` + `#destaques-mapa` | Combinação mais perigosa | `sinistros`: letalidade por `tipo_via` × `turno` | matriz 2 × 4 colorida | **Rodovia + madrugada: 15,3 óbitos/100 sinistros**; urbana à tarde: 1,4 | — |
| I13 | Mapa `#graf-letalidade-diatipo` | Fim de semana | `sinistros`: letalidade com `dia_semana` em {5,6} × {0..4} | 2 barras | **Fim de semana 3,8 × dias úteis 2,9** | — |
| I14 | Mapa `#graf-sazonalidade` | Temporada de verão | `sinistros`: `sum(n_obitos)` e letalidade por `mes`; comparação `verao=1` × `verao=0` | barras por mês + 2 cards | **Dezembro tem mais óbitos (204, contra média de 143 nos outros meses)**, mas a **letalidade no verão (3,1) não é maior que no resto do ano (3,2)** | dizer com honestidade: o verão aumenta o volume em dezembro, não a gravidade |
| I15 | Mapa `#graf-letalidade-tipo` | Tipo de sinistro e envolvidos | `sinistros`: letalidade por `tipo_sinistro` e por `env_pedestre`, `env_bicicleta`, `env_pesado`, `env_moto` | barras | **Atropelamento 9,9**, com veículo pesado 10,0, com bicicleta 9,1; colisão 2,6. Com moto: 3,1 (= média) | moto concentra óbitos pelo **volume** (I01), não por letalidade maior por sinistro |
| I16 | Panorama `#graf-administracao` | Quem administra a via | `sinistros`: `sum(n_obitos)` e letalidade por `administracao` | barras | **Vias de concessionária: 8% dos sinistros e 43% dos óbitos** (764), letalidade 17,0 | administração "Não informado" tem 139 óbitos: excluir da taxa (regra 1). Tratar como hipótese a investigar, não conclusão |
| I17 | Mapa `#mapa` + `#mapa-contagem` | Onde se concentram | `sinistros`: pontos `lat`/`lon` não nulos, peso = 1 (ou `n_obitos` se `so_fatais`) | mapa de calor | — | **2025: 41% sem coordenada**. Mostrar sempre "N no mapa · M sem coordenada" |

### 4.2 `meta.checagens.insights`: qual número vai em `valor`

Definição única: **§9.3** (escrita pelo BACK e já implementada no `data.js`). O autoteste do FRONT (`?debug=1`) compara exatamente esses números, com tolerância de 0,5. Percentuais vão de 0 a 100.

**`#destaques` (Panorama) e `#destaques-mapa` (Mapa):** caixas com 3–4 frases geradas pelo FRONT a partir dos valores **filtrados** de I01, I03, I06 (Panorama) e I10, I12 (Mapa). Modelo de frase: `"Motociclistas são {pct}% dos óbitos{sufixo_filtro}."`, em que `sufixo_filtro` é, por exemplo, `" em Santos, 2024"`. Se a base filtrada tiver menos de 30 óbitos, troque a frase por "Poucos casos neste filtro para afirmar um padrão."

---

## 5. Interface: filtros, estado e nomes (FRONT)

### 5.1 Estado único em `app.js`

```js
const estado = {
  aba: "panorama",            // "panorama" | "mapa" | "priorizacao" | "sobre"
  filtros: {
    // globais (cabeçalho)
    municipio: null,              // null = todos | idx do dicionário municipio
    ano: null,                    // null = intervalo | int
    ano_inicio: 2019,             // usado quando ano == null
    ano_fim: 2025,                // padrão 2019–2025 (anos completos); opção do select inclui 2026
    incluir_notificacoes: true,   // false = remove tipo_registro NOTIFICACAO
    // Panorama
    gravidade_vitima: "fatal",    // "fatal" | "fatal_grave": base dos gráficos de vítimas
    // Mapa
    turno: null,                  // idx
    mes: null,                    // 1–12
    temporada: "todas",           // "todas" | "verao" | "resto"
    tipo_dia: "todos",            // "todos" | "util" (dia_semana 0–4) | "fds" (5–6)
    tipo_via: null,               // idx
    tipo_sinistro: null,          // idx
    envolvido: "todos",           // "todos" | "moto" | "pedestre" | "bicicleta" | "pesado" → env_*
    so_fatais: false
  }
};
```

Valores padrão = `ESTADO_PADRAO`, uma constante. O botão `#f-limpar` volta para ela.

- Qualquer mudança de filtro chama `aplicarFiltros()` e depois `renderizar(estado.aba)`.
- O estado vai para a URL (`?municipio=7&ano=2025&aba=mapa`), para poder abrir a demo direto num cenário pronto.

### 5.2 Escopo de cada filtro

| filtro | id do elemento | campo usado | Panorama | Mapa | Priorização |
|---|---|---|---|---|---|
| Município | `#f-municipio` (Todos + 9) | `sinistros.municipio`, `vitimas.municipio` | ✔ | ✔ | só destaca a linha no ranking |
| Ano | `#f-ano` (opções: "2019–2025 (anos completos)", "2019–2026 (até out/2026)", "2015–2026 (só óbitos)", 2015…2026) | `ano` | ✔ | ✔ | — (fixo 2019–2025) |
| Incluir notificações | `#f-notificacoes` (toggle) | `sinistros.tipo_registro` | ✔ | ✔ | — |
| Base das vítimas | `#f-gravidade-vitima` (Óbitos / Óbitos + feridos graves) | `vitimas.gravidade` | ✔ (gráficos de vítimas) | — | — |
| Turno | `#f-turno` | `sinistros.turno` | — | ✔ | — |
| Mês | `#f-mes` | `sinistros.mes` | — | ✔ | — |
| Temporada | `#f-temporada` (Todas / Verão / Resto do ano) | `sinistros.verao` | — | ✔ | — |
| Dia | `#f-tipo-dia` (Todos / Dias úteis / Fim de semana) | `sinistros.dia_semana` | — | ✔ | — |
| Tipo de via | `#f-tipo-via` (Todas / Urbana / Rodovia) | `sinistros.tipo_via` | — | ✔ | — |
| Tipo de sinistro | `#f-tipo-sinistro` | `sinistros.tipo_sinistro` | — | ✔ | — |
| Envolvido | `#f-envolvido` (Todos / Moto / Pedestre / Bicicleta / Ônibus ou caminhão) | `sinistros.env_*` | — | ✔ | — |
| Só fatais | `#f-so-fatais` (toggle) | `sinistros.fatal` | — | ✔ | — |
| Limpar | `#f-limpar` | — | ✔ | ✔ | — |

- Os filtros globais ficam no cabeçalho e os da aba Mapa ficam num painel lateral dentro da aba.
- `vitimas` não tem turno, mês, dia nem envolvidos. Por isso os filtros do Mapa **não** se aplicam aos gráficos de vítimas, e esses gráficos ficam só no Panorama.
- Se o ano escolhido for < 2019, mostrar o aviso `#aviso-pre-2019`: "Antes de 2019 o Infosiga registra apenas sinistros fatais."
- Se o filtro incluir 2025, mostrar em `#mapa-contagem`: "Em 2025, 41% dos sinistros não têm coordenada: o mapa mostra só parte deles."
- Filtros que zeram o resultado: mostrar "Nenhum sinistro com estes filtros", nunca um gráfico vazio sem explicação.

### 5.3 IDs dos elementos (fixos, para o README e os prints)

- Abas: `#aba-panorama`, `#aba-mapa`, `#aba-priorizacao`, `#aba-sobre`. Botões: `[data-aba="panorama"]`, etc.
- **Panorama:** cards `#card-sinistros`, `#card-obitos`, `#card-pct-fatais`, `#card-letalidade`; caixa `#destaques`; gráficos `#graf-evolucao-anual` (I07), `#graf-obitos-municipio` (I08), `#graf-letalidade-municipio` (I09), `#graf-modo-vitima` (I01–I03), `#graf-faixa-etaria` (I04), `#graf-sexo` (I05), `#graf-tipo-via` (I06), `#graf-administracao` (I16).
- **Mapa:** `#mapa` (Leaflet + Leaflet.heat, I17), `#mapa-contagem` ("N sinistros no mapa · M sem coordenada"), caixa `#destaques-mapa`; gráficos `#graf-hora-dia` (heatmap 7 × 24, I10), `#graf-letalidade-turno` (I11), `#graf-via-turno` (I12), `#graf-letalidade-diatipo` (I13), `#graf-sazonalidade` (I14), `#graf-letalidade-tipo` (I15).
- **Priorização:** `#graf-importancia`, `#lista-fatores` (explicações em linguagem simples a partir de `shap_categorias`), `#tabela-metricas`, `#matriz-confusao`, `#ranking-municipios`, `#ranking-periodos`, `#ranking-perfis`, `#nota-metodo` (mostra `metodo_ranking` e `limitacoes`).
- **Sobre:** fonte, cobertura, `meta.notas`, `meta.qualidade`, metodologia resumida.

### 5.4 Funções principais (nomes fixos)

`carregarDados()`, `decodificar(campo, idx)` (devolve o rótulo), `aplicarFiltros()` (devolve `{S, V}` como listas de índices de linha), `calcularIndicadores(S, V)` (devolve um objeto com as chaves da §4), `letalidadePor(S, campo)` (devolve `[{idx, sinistros, obitos, letalidade}]`, já sem "Não informado"), `calcularInsights(S, V)` (devolve `{I01: valor, …}` da §4.1), `gerarDestaques(insights, filtros)`, `renderPanorama()`, `renderMapa()`, `renderPriorizacao()`, `renderSobre()`, `autoteste()`.

### 5.5 Bibliotecas e visual

- Leaflet 1.9 e Leaflet.heat, com **cópia local em `web/vendor/`**, sem depender de CDN na hora da apresentação. **Decisão (2026-12-11):** os gráficos são HTML/CSS puro (barras, grade de calor, matrizes), sem Chart.js, para seguir o visual de referência abaixo.
- **Mapa base:** Esri "World Dark Gray" (`server.arcgisonline.com`), com atribuição na tela. Os servidores de tiles do OpenStreetMap **bloqueiam** páginas abertas via `file://` (não há Referer), e o CARTO passou a exigir chave. Os tiles precisam de internet. Sem rede, o mapa mostra só os pontos/calor sobre fundo neutro, sem quebrar.
- **Visual de referência (decidido pelo orquestrador):** o artefato "Observatório Viário" (tema escuro, mapa ao fundo, painéis flutuantes). Cores da interface: vermelho `#ef6b61`, âmbar `#e0a040`, azul `#417be3`, neutro `#5d6d7e`, fundo `#0b1017`. Tamanhos de fonte seguem o artefato (10–13px nos painéis), e não o mínimo de 16px pedido antes. Se a apresentação for em projetor, rever os tamanhos.
- Layout responsivo: abaixo de 1100px os painéis empilham sob o mapa.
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
- **Vazamento por "Não informado" (obrigatório tratar):** nos dados, `turno`/`tipo_via`/`administracao` = NAO DISPONIVEL é quase sempre fatal, e `tipo_sinistro` = NAO DISPONIVEL nunca é fatal (3.057 sinistros, 0 óbitos). Um modelo com essas categorias "acerta" pelo jeito de registrar, não pelo risco. Regras:
  1. treinar só com `tipo_registro` em {SINISTRO FATAL, SINISTRO NAO FATAL} (sem NOTIFICACAO) e com `info_incompleta == 0`;
  2. não usar `administracao` como variável, porque o "Não informado" dela é quase todo fatal (pode entrar nos rankings descritivos);
  3. escrever em `modelo.limitacoes` quantas linhas foram removidas por cada regra.
- Os valores da §4.1 servem de prova: se `shap_categorias` contradisser fortemente um insight descritivo (ex.: rodovia **reduzindo** o risco), investigue antes de publicar.
- `03_indicadores.py` calcula **todos** os insights da §4.1 com os filtros padrão, grava em `meta.checagens.insights` e lista em `reports/fichas_indicadores.md` o valor encontrado ao lado da referência. Diferença maior que 0,5 ponto precisa de explicação.
- Plano B: se o ROC-AUC médio do melhor modelo for < 0,65, usar `status="fraco"` e `metodo_ranking="indicadores"`, mantendo as métricas para transparência.
- `data.js` sem espaços (`json.dumps(..., separators=(",", ":"), ensure_ascii=False)`), alvo < 5 MB, UTF-8.

### FRONT
- Sem framework e sem build. Abrir `web/index.html` com duplo clique tem que funcionar.
- Nunca usar o código bruto da fonte na tela: sempre passar por `decodificar()`.
- Toda aba lida com dado ausente: array vazio, `null`, `modelo.status != "ok"`.
- Não recalcular métricas do modelo: só exibir o que veio em `modelo`.
- O `data.mock.js` segue **exatamente** o §3, incluindo os dicionários na mesma ordem. Os registros são fictícios, mas as coordenadas são sorteadas de uma amostra de posições **reais** de `data/rmbs/sinistros_rmbs.csv` (por município × tipo de via), para os pontos caírem em ruas e rodovias. Estados do modelo para teste: `?modelo=ausente` e `?modelo=indicadores`.
- Enquanto `web/data/data.js` não existir, o navegador registra um erro 404 desse arquivo no console. É esperado: some quando o BACK entregar.

### Integração (BACK + FRONT)
- Não há adequação de código: o FRONT só lê `window.INFOSIGA_DATA` de `web/data/data.js`. Quando ele existe, o mock é ignorado.
- `docs/STATUS.md`: os dois agents mudam linhas vizinhas, e o git costuma marcar conflito. No merge, manter as duas linhas.
- Depois do merge: `web/index.html?debug=1` → os dois testes "OK" no console; faixa "DADOS FICTÍCIOS" ausente; cards de 2025 batendo com `reports/qualidade_dados.md`; conferir a intensidade do mapa de calor com o volume real (`max` em `web/js/mapa.js`, calibrado no mock).

---

## 8. Definição de pronto (os dois)

- [ ] `web/index.html` abre via `file://` com dados reais, sem erro no console.
- [ ] `?debug=1`: o autoteste bate com `meta.checagens` em todos os anos e em todos os insights I01–I16.
- [ ] Todo elemento listado em §5.3 existe na página e mostra dado (ou uma mensagem explicando a ausência).
- [ ] Os cards de 2025 (RMBS inteira) batem com `reports/qualidade_dados.md`.
- [ ] A faixa de "DADOS FICTÍCIOS" **não** aparece com dados reais.
- [ ] As limitações aparecem na interface: não fatais só desde 2019, 2026 incompleto, 41% dos sinistros de 2025 sem coordenada (aviso em `#mapa-contagem`), NOTIFICACAO sem dados de vítima.

---

## 9. Decisões e notas de implementação do BACK

Registro das decisões tomadas ao construir o pipeline (2026-12-11). Elas não mudam o contrato da §3: explicam como ele foi cumprido e o que foi acrescentado.

### 9.1 Ambiente e execução

- A máquina não tinha Python. O ambiente é um `.venv` (Python 3.12) criado com `uv`, que está no `.gitignore`. Para recriar: `uv venv --python 3.12 .venv` e `uv pip install --python .venv/Scripts/python.exe -r requirements.txt`.
- `python src/pipeline.py` roda 01 → 05 em ordem (~90 s). Com `--sem-modelo`, pula o 04 e mantém o `modelo.json` existente.
- `src/comum.py` concentra os caminhos, os dicionários da §3.2 (a ordem é a mesma do contrato) e as regras compartilhadas (`modo_vitima`, `faixa_etaria`, Carnaval).
- `node src/verificar_contrato.js` carrega o `data.js` como o navegador (sem `fetch`) e refaz pelos caminhos da §2.2 os totais por ano, alguns insights e a estrutura do modelo e dos rankings. Sai com código 1 se algo falhar.
- `05_exportar_web.py` valida o contrato antes de gravar (ordem dos dicionários, comprimento das colunas, índices válidos, totais por ano). Se algo falhar, o `data.js` **não** é gravado.
- Os scripts param com erro se aparecer um código da fonte que não está nos dicionários. Assim um valor novo não vira categoria errada sem ninguém perceber.

### 9.2 Campos acrescentados ao contrato (aditivos)

| onde | campo | por quê |
|---|---|---|
| `meta.checagens.insights[i]` | `descricao`, `unidade`, `detalhes` | o contrato não dizia qual número de cada insight é o `valor`. `detalhes` traz os números secundários das frases (ex.: I06 `letalidade_urbana`, `razao_rodovia_urbana`, `pct_obitos_rodovia`). As categorias em `detalhes` vêm como **código da fonte** (texto), não como índice |
| `meta.checagens` | `filtros_insights` | registra os filtros usados nos insights (2019–2025, RMBS, notificações incluídas) |
| `meta.checagens.por_ano[i]` | `sinistros_sem_notificacoes` | permite ao autoteste conferir também a base sem notificações |
| `meta.qualidade` | `n_fora_bbox`, `n_sem_pessoas`, `pct_sem_coord_2025` | ver §9.4 |
| `modelo` | `gerado_em` | rastreabilidade |
| `modelo.shap_categorias[i]` | `rotulo_variavel`, `taxa_fatal` | `taxa_fatal` = % real de fatais na categoria, usado na frase da explicação |
| `modelo.ranking.periodos[i]` | `risco_medio` | também entra no score dos períodos (§9.5) |
| `modelo.ranking.perfis[i]` | `pessoas`, `letalidade` | letalidade do perfil = óbitos / pessoas envolvidas × 100, usada no score |

### 9.3 O que é `valor` em cada insight (`meta.checagens.insights`)

| id | `valor` | id | `valor` |
|---|---|---|---|
| I01 | % dos óbitos que são motociclistas | I10 | óbitos na célula dia × hora de pico (só fatais com hora) |
| I02 | % dos óbitos que são pedestres | I11 | letalidade de madrugada |
| I03 | % dos óbitos que são ciclistas | I12 | letalidade em rodovia de madrugada |
| I04 | % dos pedestres mortos com 60+ (denominador inclui os sem idade) | I13 | letalidade no fim de semana (sáb–dom) |
| I05 | % dos óbitos do sexo masculino | I14 | óbitos em dezembro (soma 2019–2025) |
| I06 | letalidade em rodovias | I15 | letalidade de atropelamentos |
| I07 | variação % dos óbitos de motociclistas, 2021 → 2024 | I16 | % dos óbitos em vias de concessionária |
| I08 | maior nº de óbitos entre municípios (há empate PG/SV = 300) | I17 | nº de sinistros com coordenada válida |
| I09 | maior letalidade entre municípios | | |

Taxas por categoria excluem "Não informado" (regra 1 da §4). Os percentuais de volume (ex.: I06 `pct_obitos_rodovia`, I16) usam o total, incluindo o "Não informado". O valor encontrado de cada insight, comparado com a referência, está em `reports/fichas_indicadores.md`.

### 9.4 Dados e regras

- **População (`meta.dicionarios.municipio[i].populacao`):** IBGE, Censo Demográfico 2022, SIDRA tabela 4709 (variável 93). A mesma população de 2022 é o denominador de todos os anos (nota em `meta.notas`). Cubatão e Itanhaém têm de fato o mesmo valor no IBGE (112.476).
- **Coordenadas:** "sem coordenada" (vazia na fonte, `n_sem_coord` = 4.908, 41% em 2025) é contado à parte de "fora do bbox" (`n_fora_bbox` = 348). Nos dois casos, `lat`/`lon` = `null` no `data.js`. Por isso, no mapa, "M sem coordenada" calculado por `lat == null` inclui os fora do bbox (em 2025: 42,2% fora do mapa, sendo 41,3% sem coordenada).
- **`modo_vitima`:** a regra da §3.4 foi aplicada ao pé da letra. `tipo_veiculo_vitima = NAO DISPONIVEL` (104 pessoas) conta como "não vazio" e vira NAO DISPONIVEL. Conferido: o resultado é igual ao de passar para `modo_transporte_vitima`, e a referência do I01 (711 de 1.776) bate.
- **`administracao` vazia** na fonte (4 linhas) → NAO DISPONIVEL, como diz a §3.2.
- **`verao`:** dez–fev ou Sábado de Carnaval (Páscoa − 50 dias) até Quarta-feira de Cinzas (Páscoa − 46), com a Páscoa calculada pelo algoritmo de Meeus.
- **`faixa_etaria`:** idade fora de 0–120 ou não numérica → NAO DISPONIVEL.
- **`sinistros`** sai ordenado por data e `id`. `vitimas` sai agregado (15.407 linhas, `sum(n)` = 96.829 pessoas).

### 9.5 Modelo e rankings

- **Base:** 43.908 sinistros de 2019 a 2026 (1.746 fatais, 3,98%). Removidos: 1.046 anteriores a 2019, 16.644 notificações e 838 com `info_incompleta` (194 deles fatais). As contagens estão em `modelo.limitacoes`.
- **Variáveis:** turno, dia da semana, mês (categórica), verão, tipo de via, município, tipo de sinistro, `env_*` e `qtd_automovel`. Categóricas em one-hot; o SHAP e a importância de cada variável são a soma das suas colunas. Ficaram de fora `administracao` (§7), `qtd_veic_outros` e `qtd_veic_nao_disponivel` (refletem a qualidade do registro), e `hora` (redundante com o turno).
- **Modelos:** árvore (`max_depth=5`, `min_samples_leaf=200`) e Random Forest (200 árvores, `max_depth=12`, `min_samples_leaf=20`), ambos com `class_weight="balanced"`, limiar 0,5. A matriz de confusão soma as previsões fora da amostra dos 5 folds.
- **Escolha:** maior ROC-AUC médio → Random Forest (0,827; PR-AUC 0,273 contra linha de base 0,04; recall 0,74; precisão 0,12).
- **SHAP:** TreeExplainer numa amostra aleatória de 2.000 sinistros (seed 42), em escala de probabilidade do modelo balanceado. Serve para **ordenar** fatores; não é probabilidade real. As frases de `explicacao` usam o sinal do SHAP médio e a taxa real de fatais da categoria. Conferido: rodovia, atropelamento e madrugada **aumentam** o risco, coerente com I06, I11 e I15.
- **`regras_arvore`:** árvore de profundidade 4 treinada na base inteira. Folhas com n ≥ 200, as 8 de maior taxa real de fatais. Condições do tipo "não Urbana" viram o outro valor ("Rodovia") quando a variável só tem 2 valores na base.
- **`risco_medio`:** média da probabilidade fora da amostra (out-of-fold) dos sinistros do item que estão na base de treino. Notificações e incompletos não têm risco e não entram nessa média.
- **Score:** municípios e períodos usam 0,5 × óbitos + 0,3 × letalidade + 0,2 × risco_medio (min-max). Perfis usam 0,6 × óbitos + 0,4 × letalidade por pessoa, porque o modelo é por sinistro e não por pessoa. Perfis com modo ou faixa "Não informado" e perfis sem óbito ficam fora do ranking. Empate no score → desempate por óbitos. Período 2019–2025, notificações incluídas.
- **Plano B:** com ROC-AUC < 0,65, `status="fraco"`, `metodo_ranking="indicadores"` e pesos 0,6/0,4. Sem `modelo.json`, o 05 exporta `status="ausente"` com listas vazias.
