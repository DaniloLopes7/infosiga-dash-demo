# Fichas dos indicadores e insights

> Gerado por `src/03_indicadores.py` em 2026-12-11 02:01. Definições de AGENTS.md §4 e §4.1. Valores com o filtro padrão: RMBS inteira, 2019–2025, notificações incluídas.

## 1. Indicadores (§4)

`S` = sinistros filtrados. `V` = vítimas (pessoas) filtradas.

| id | nome | fórmula | validade | valor (filtro padrão) |
|---|---|---|---|---|
| `total_sinistros` | Sinistros | `count(S)` | só anos ≥ 2019 | 55.984 |
| `total_obitos` | Óbitos | `sum(S.n_obitos)` | todos os anos | 1.776 |
| `sinistros_fatais` | Sinistros fatais | `count(S where fatal=1)` | todos os anos | 1.716 |
| `pct_fatais` | % de sinistros fatais | `sinistros_fatais / total_sinistros × 100` | só anos ≥ 2019 | 3,07% (sem notificações: 4,22%) |
| `letalidade` | Óbitos por 100 sinistros | `total_obitos / total_sinistros × 100` | só anos ≥ 2019 | 3,17 (sem notificações: 4,37) |
| `obitos_100mil` | Óbitos por 100 mil hab. | `total_obitos / populacao × 100000 (por ano)` | população do Censo 2022 | 14,1 por ano (média 2019–2025) |
| `variacao_ano` | vs. ano anterior | `(x_ano − x_ano−1) / x_ano−1 × 100` | um ano selecionado; 2026 = jan–out × jan–out/2025 | — |
| `obitos_por_modo` | Óbitos por meio de transporte | `sum(V.n where gravidade=FATAL) por modo_vitima` | todos os anos | ver I01–I03 |
| `vitimas_por_faixa / _por_sexo` | Perfil das vítimas | `idem, por faixa_etaria / sexo` | — | ver I04–I05 |

Regras: categorias "Não informado" ficam fora das taxas; o filtro `incluir_notificacoes` muda os denominadores; comparar categorias pela letalidade.

## 2. Insights (§4.1): valor encontrado × referência

O campo `valor` de cada item em `meta.checagens.insights` é o número descrito em `descricao`. `detalhes` traz os números secundários usados nas frases e nos gráficos.

| id | o que é `valor` | encontrado | referência | diferença | situação |
|---|---|---|---|---|---|
| I01 | % dos óbitos que são motociclistas | 40,0 | 40,0 | 0,0 | ok |
| I02 | % dos óbitos que são pedestres | 27,0 | 27,0 | 0,0 | ok |
| I03 | % dos óbitos que são ciclistas | 16,7 | 16,7 | 0,0 | ok |
| I04 | % dos pedestres mortos com 60 anos ou mais | 35,5 | 35,5 | 0,0 | ok |
| I05 | % dos óbitos do sexo masculino | 83,0 | 83,0 | 0,0 | ok |
| I06 | Letalidade em rodovias (óbitos por 100 sinistros) | 8,1 | 8,1 | 0,0 | ok |
| I07 | Variação % dos óbitos de motociclistas, 2021 → 2024 | 76,3 | 76,0 | 0,3 | ok |
| I08 | Maior nº de óbitos entre os municípios | 300 | 300 | 0 | ok |
| I09 | Maior letalidade entre os municípios | 6,6 | 6,6 | 0,0 | ok |
| I10 | Óbitos na célula dia × hora de pico | 26 | — | — | sem referência numérica |
| I11 | Letalidade de madrugada | 7,1 | 7,1 | 0,0 | ok |
| I12 | Letalidade em rodovia de madrugada | 15,3 | 15,3 | 0,0 | ok |
| I13 | Letalidade no fim de semana (sáb–dom) | 3,8 | 3,8 | 0,0 | ok |
| I14 | Óbitos em dezembro (soma 2019–2025) | 204 | 204 | 0 | ok |
| I15 | Letalidade de atropelamentos | 9,9 | 9,9 | 0,0 | ok |
| I16 | % dos óbitos em vias de concessionária | 43,0 | 43,0 | 0,0 | ok |
| I17 | Sinistros com coordenada válida (no mapa) | 51.675 | — | — | sem referência numérica |

### Notas por insight

- **I03**: ciclistas 16,7% × ocupantes de automóvel 11,3%.
- **I04**: 99 pedestres mortos sem idade (contam no denominador).
- **I06**: urbana 1,8; rodovia 4,4× mais letal; rodovias têm 17,5% dos sinistros e 45,0% dos óbitos; 135 sinistros sem tipo de via excluídos da taxa.
- **I07**: óbitos 225 (2021) → 284 (2024); motociclistas 76 → 134. 2026 incompleto.
- **I08**: SAO VICENTE 300, PRAIA GRANDE 300, SANTOS 272. Com empate, `valor` é o maior número de óbitos (não o município).
- **I09**: maior ITANHAEM, menor SANTOS (1,9).
- **I10**: picos SAB 19h (26); SAB 5h (24); DOM 19h (24); SAB 18h (24); SAB 22h (22). A referência é qualitativa (sábado 18–19h, sábado 5h, domingo 19–20h).
- **I11**: madrugada 3,4× a tarde.
- **I13**: dias úteis 2,9.
- **I14**: média dos outros meses 143; letalidade verão 3,1 × resto 3,2: o verão aumenta o volume em dezembro, não a gravidade.
- **I15**: pesado 10,0, bicicleta 9,1, moto 3,1 (geral 3,2); colisão 2,6.
- **I16**: concessionárias têm 8,0% dos sinistros e 764 óbitos, letalidade 17,0; 139 óbitos com administração não informada (fora da taxa). Hipótese a investigar, não conclusão.
- **I17**: 4.309 sinistros fora do mapa no período (4.001 sem coordenada + 308 fora da RMBS); 2025: 41,3% sem coordenada.
