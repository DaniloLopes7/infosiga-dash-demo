# Relatório de qualidade dos dados — Infosiga-SP, RMBS

> Gerado por `src/01_perfil_dados.py` em 2026-12-11 02:01. Entrada: `data/rmbs/*.csv` (UTF-8, `;`).

## 1. Inventário

| arquivo | linhas | colunas | ids distintos |
|---|---|---|---|
| `data/rmbs/sinistros_rmbs.csv` | 62.436 | 50 | 62.436 |
| `data/rmbs/pessoas_rmbs.csv` | 96.829 | 31 | 96.829 pessoas |
| `data/rmbs/veiculos_rmbs.csv` | 81.417 | 12 | 81.417 veículos |

## 2. Integridade e junção

- `id_sinistro` duplicados em sinistros: **0**. Linhas duplicadas: pessoas **0**, veículos **0**.
- Pessoas sem sinistro no recorte: **0**. Veículos sem sinistro: **0**.
- Sinistros sem nenhuma pessoa: **15.547**, dos quais **15.362** são NOTIFICACAO.
- Óbitos: `sum(qtd_gravidade_fatal)` = **3.110**; pessoas com `gravidade_lesao == FATAL` = **3.110** → as bases batem.
- `tipo_registro`: SINISTRO NAO FATAL 42.806 · NOTIFICACAO 16.644 · SINISTRO FATAL 2.986

## 3. Totais por ano (RMBS)

| ano | sinistros | notificações | sinistros fatais | óbitos | coord. válidas | fora do bbox | sem coord. |
|---|---|---|---|---|---|---|---|
| 2015 | 272 | 0 | 272 | 284 | 97,4% | 3 | 4 |
| 2016 | 277 | 0 | 277 | 305 | 93,1% | 4 | 15 |
| 2017 | 249 | 0 | 249 | 253 | 88,4% | 2 | 27 |
| 2018 | 248 | 0 | 248 | 262 | 88,7% | 1 | 27 |
| 2019 | 7.286 | 1.604 | 251 | 255 | 99,3% | 28 | 25 |
| 2020 | 6.411 | 980 | 220 | 231 | 98,8% | 37 | 37 |
| 2021 | 7.795 | 1.822 | 217 | 225 | 98,8% | 47 | 47 |
| 2022 | 8.165 | 2.113 | 226 | 230 | 98,8% | 49 | 46 |
| 2023 | 8.753 | 2.383 | 251 | 266 | 98,8% | 40 | 61 |
| 2024 | 8.506 | 2.442 | 277 | 284 | 99,2% | 27 | 42 |
| 2025 | 9.068 | 4.010 | 274 | 285 | 57,8% | 80 | 3743 |
| 2026 | 5.406 | 1.290 | 224 | 230 | 84,0% | 30 | 834 |

Total: 62.436 sinistros, 2.986 sinistros fatais, 3.110 óbitos, 91,6% com coordenada válida, 348 fora do bbox, 4908 sem coordenada.

- 2015–2018: só registros fatais. Não fatais a partir de 2019. 2026 vai até outubro.
- **2025: 3.743 de 9.068 sinistros sem coordenada (41,3%).** O mapa de 2025 fica incompleto.

## 4. Sinistros (óbitos) por município e ano

| municipio | 2015 | 2016 | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| BERTIOGA | 17 (20) | 18 (36) | 22 (23) | 14 (17) | 257 (15) | 316 (22) | 471 (24) | 487 (20) | 495 (30) | 484 (20) | 500 (12) | 269 (16) |
| CUBATAO | 21 (23) | 21 (23) | 26 (26) | 31 (32) | 551 (33) | 497 (25) | 594 (27) | 584 (19) | 649 (33) | 597 (22) | 652 (35) | 328 (27) |
| GUARUJA | 41 (42) | 48 (52) | 30 (31) | 34 (36) | 1081 (41) | 1036 (22) | 1338 (25) | 1287 (26) | 1406 (25) | 1390 (39) | 1511 (38) | 938 (36) |
| ITANHAEM | 17 (17) | 24 (25) | 20 (21) | 17 (18) | 275 (26) | 301 (23) | 412 (26) | 435 (20) | 442 (25) | 340 (26) | 436 (29) | 239 (18) |
| MONGAGUA | 14 (14) | 10 (10) | 5 (5) | 7 (8) | 183 (10) | 158 (8) | 206 (8) | 217 (6) | 224 (13) | 224 (16) | 271 (8) | 162 (12) |
| PERUIBE | 10 (11) | 8 (8) | 14 (14) | 10 (10) | 247 (13) | 209 (17) | 238 (16) | 261 (15) | 281 (13) | 319 (13) | 328 (20) | 203 (18) |
| PRAIA GRANDE | 60 (60) | 43 (43) | 51 (51) | 48 (49) | 1071 (32) | 1207 (36) | 1320 (35) | 1436 (43) | 1517 (49) | 1462 (52) | 1611 (53) | 1044 (37) |
| SANTOS | 52 (55) | 57 (58) | 52 (53) | 49 (52) | 2213 (36) | 1584 (43) | 1907 (33) | 1966 (40) | 2116 (40) | 2160 (46) | 2160 (34) | 1327 (41) |
| SAO VICENTE | 40 (42) | 48 (50) | 29 (29) | 38 (40) | 1408 (49) | 1103 (35) | 1309 (31) | 1492 (41) | 1623 (38) | 1530 (50) | 1599 (56) | 896 (25) |

## 5. Valores de referência dos cards (RMBS inteira)

Letalidade = óbitos / sinistros × 100. % fatais = sinistros fatais / sinistros × 100.

| período | notificações | sinistros | óbitos | sinistros fatais | % fatais | letalidade |
|---|---|---|---|---|---|---|
| 2025 | incluídas | 9.068 | 285 | 274 | 3,02 | 3,14 |
| 2025 | excluídas | 5.058 | 285 | 274 | 5,42 | 5,63 |
| 2019–2025 | incluídas | 55.984 | 1.776 | 1.716 | 3,07 | 3,17 |
| 2019–2025 | excluídas | 40.630 | 1.776 | 1.716 | 4,22 | 4,37 |
| 2024 | incluídas | 8.506 | 284 | 277 | 3,26 | 3,34 |
| 2024 | excluídas | 6.064 | 284 | 277 | 4,57 | 4,68 |

- Comparação de 2026 (jan–out): 5.406 sinistros e 230 óbitos, contra 7.371 sinistros e 227 óbitos em jan–out/2025.

## 6. Categorias "Não informado" e vieses de registro

Letalidade por categoria (2019–2025, notificações incluídas). Categorias "NAO DISPONIVEL" aparecem quase só em registros fatais (ou nunca), e por isso ficam fora das taxas e do modelo.

| campo | categoria | sinistros | óbitos | letalidade |
|---|---|---|---|---|
| turno | MADRUGADA | 5.012 | 355 | 7,1 |
| turno | MANHA | 14.794 | 336 | 2,3 |
| turno | NAO DISPONIVEL | 85 | 87 | 102,4 |
| turno | NOITE | 16.863 | 603 | 3,6 |
| turno | TARDE | 19.230 | 395 | 2,1 |
| tipo_via | ESTRADAS E RODOVIAS | 9.823 | 799 | 8,1 |
| tipo_via | NAO DISPONIVEL | 135 | 135 | 100,0 |
| tipo_via | VIAS URBANAS | 46.026 | 842 | 1,8 |
| tp_sinistro_primario | ATROPELAMENTO | 5.373 | 530 | 9,9 |
| tp_sinistro_primario | CHOQUE | 3.308 | 237 | 7,2 |
| tp_sinistro_primario | COLISAO | 27.391 | 718 | 2,6 |
| tp_sinistro_primario | NAO DISPONIVEL | 3.057 | 0 | 0,0 |
| tp_sinistro_primario | OUTROS | 16.855 | 291 | 1,7 |
| administracao | ARTESP | 101 | 0 | 0,0 |
| administracao | CONCESSIONÁRIA | 4.495 | 764 | 17,0 |
| administracao | DER | 5.523 | 29 | 0,5 |
| administracao | DNIT | 270 | 0 | 0,0 |
| administracao | NAO DISPONIVEL | 159 | 139 | 87,4 |
| administracao | PREFEITURA | 45.436 | 844 | 1,9 |

- `administracao` vazia na fonte: 4 linhas → tratadas como NAO DISPONIVEL.
- Sinistros sem hora (`turno = NAO DISPONIVEL`): 158.
- Pessoas sem idade válida: 704. Pessoas com `sexo = NAO DISPONIVEL`: 379.
- Em `pessoas`, `modo_transporte_vitima` só vem preenchido para vítimas fatais; `tipo_veiculo_vitima` vem vazio para pedestres.

## 7. Preenchimento por coluna

### sinistros (62.436 linhas, 50 colunas)

| coluna | vazios | NAO DISPONIVEL | % preenchido |
|---|---|---|---|
| `id_sinistro` | 0 | 0 | 100,0 |
| `tipo_registro` | 0 | 0 | 100,0 |
| `data_sinistro` | 0 | 0 | 100,0 |
| `ano_sinistro` | 0 | 0 | 100,0 |
| `mes_sinistro` | 0 | 0 | 100,0 |
| `dia_sinistro` | 0 | 0 | 100,0 |
| `hora_sinistro` | 158 | 0 | 99,7 |
| `ano_mes_sinistro` | 0 | 0 | 100,0 |
| `dia_da_semana` | 0 | 0 | 100,0 |
| `turno` | 0 | 158 | 100,0 |
| `logradouro` | 174 | 28 | 99,7 |
| `numero_logradouro` | 632 | 0 | 99,0 |
| `tipo_via` | 0 | 192 | 100,0 |
| `tipo_local` | 0 | 17.866 | 100,0 |
| `latitude` | 4.908 | 0 | 92,1 |
| `longitude` | 4.908 | 0 | 92,1 |
| `cod_ibge` | 0 | 0 | 100,0 |
| `municipio` | 0 | 0 | 100,0 |
| `regiao_administrativa` | 0 | 0 | 100,0 |
| `administracao` | 4 | 218 | 100,0 |
| `conservacao` | 4 | 1.306 | 100,0 |
| `circunscricao` | 4 | 192 | 100,0 |
| `tp_sinistro_primario` | 0 | 3.555 | 100,0 |
| `qtd_pedestre` | 58.084 | 0 | 7,0 |
| `qtd_bicicleta` | 58.630 | 0 | 6,1 |
| `qtd_motocicleta` | 31.490 | 0 | 49,6 |
| `qtd_automovel` | 34.802 | 0 | 44,3 |
| `qtd_onibus` | 60.674 | 0 | 2,8 |
| `qtd_caminhao` | 60.221 | 0 | 3,5 |
| `qtd_veic_outros` | 60.486 | 0 | 3,1 |
| `qtd_veic_nao_disponivel` | 42.020 | 0 | 32,7 |
| `qtd_gravidade_fatal` | 59.450 | 0 | 4,8 |
| `qtd_gravidade_grave` | 57.441 | 0 | 8,0 |
| `qtd_gravidade_leve` | 26.561 | 0 | 57,5 |
| `qtd_gravidade_ileso` | 31.960 | 0 | 48,8 |
| `qtd_gravidade_nao_disponivel` | 58.737 | 0 | 5,9 |
| `tp_sinistro_atrop_pedestre` | 56.297 | 0 | 9,8 |
| `tp_sinistro_atrop_vitima_fora_veic` | 62.408 | 0 | 0,0 |
| `tp_sinistro_colisao_frontal` | 53.412 | 0 | 14,5 |
| `tp_sinistro_colisao_traseira` | 62.436 | 0 | 0,0 |
| `tp_sinistro_colisao_lateral` | 45.796 | 0 | 26,7 |
| `tp_sinistro_colisao_transversal` | 53.306 | 0 | 14,6 |
| `tp_sinistro_colisao_outros` | 61.845 | 0 | 0,9 |
| `tp_sinistro_choque` | 58.029 | 0 | 7,1 |
| `tp_sinistro_atrop_animal` | 62.203 | 0 | 0,4 |
| `tp_sinistro_capotamento` | 61.651 | 0 | 1,3 |
| `tp_sinistro_engavetamento` | 62.001 | 0 | 0,7 |
| `tp_sinistro_tombamento` | 57.437 | 0 | 8,0 |
| `tp_sinistro_outros` | 41.044 | 0 | 34,3 |
| `tp_sinistro_nao_disponivel` | 58.881 | 0 | 5,7 |

### pessoas (96.829 linhas, 31 colunas)

| coluna | vazios | NAO DISPONIVEL | % preenchido |
|---|---|---|---|
| `id_sinistro` | 0 | 0 | 100,0 |
| `id_pessoa` | 0 | 0 | 100,0 |
| `id_veiculo` | 18.359 | 0 | 81,0 |
| `cod_ibge` | 0 | 0 | 100,0 |
| `municipio` | 0 | 0 | 100,0 |
| `regiao_administrativa` | 0 | 0 | 100,0 |
| `tipo_via` | 0 | 198 | 100,0 |
| `tipo_veiculo_vitima` | 18.218 | 104 | 81,2 |
| `tipo_de_vitima` | 0 | 7.724 | 100,0 |
| `modo_transporte_vitima` | 88.174 | 1.021 | 8,9 |
| `sexo` | 0 | 379 | 100,0 |
| `idade` | 704 | 0 | 99,3 |
| `gravidade_lesao` | 0 | 4.180 | 100,0 |
| `faixa_etaria_demografica` | 0 | 704 | 100,0 |
| `faixa_etaria_legal` | 0 | 704 | 100,0 |
| `profissao` | 5.610 | 0 | 94,2 |
| `grau_de_instrucao` | 74.187 | 0 | 23,4 |
| `nacionalidade` | 7.301 | 0 | 92,5 |
| `data_sinistro` | 0 | 0 | 100,0 |
| `ano_sinistro` | 0 | 0 | 100,0 |
| `mes_sinistro` | 0 | 0 | 100,0 |
| `dia_sinistro` | 0 | 0 | 100,0 |
| `ano_mes_sinistro` | 0 | 0 | 100,0 |
| `data_obito` | 93.719 | 0 | 3,2 |
| `ano_obito` | 93.719 | 0 | 3,2 |
| `mes_obito` | 93.719 | 0 | 3,2 |
| `dia_obito` | 93.719 | 0 | 3,2 |
| `ano_mes_obito` | 93.719 | 0 | 3,2 |
| `local_obito` | 93.719 | 51 | 3,2 |
| `local_via` | 0 | 5.350 | 100,0 |
| `tempo_sinistro_obito` | 93.719 | 0 | 3,2 |

### veiculos (81.417 linhas, 12 colunas)

| coluna | vazios | NAO DISPONIVEL | % preenchido |
|---|---|---|---|
| `id_sinistro` | 0 | 0 | 100,0 |
| `id_veiculo` | 0 | 0 | 100,0 |
| `marca_modelo` | 7.388 | 0 | 90,9 |
| `ano_fab` | 11.282 | 0 | 86,1 |
| `ano_modelo` | 11.541 | 0 | 85,8 |
| `cor_veiculo` | 9.610 | 0 | 88,2 |
| `tipo_veiculo` | 0 | 4.852 | 100,0 |
| `data_sinistro` | 0 | 0 | 100,0 |
| `ano_sinistro` | 0 | 0 | 100,0 |
| `mes_sinistro` | 0 | 0 | 100,0 |
| `dia_sinistro` | 0 | 0 | 100,0 |
| `ano_mes_sinistro` | 0 | 0 | 100,0 |

## 8. Escopo decidido para a demo

- Série de óbitos e sinistros fatais: 2015–2026. Contagem de sinistros, % fatais e letalidade: só 2019+.
- Período padrão dos insights e rankings: **2019–2025** (anos completos com não fatais).
- Mapa: só sinistros com coordenada dentro do bbox; aviso obrigatório para 2025.
- Modelo: 2019+, sem NOTIFICACAO e sem registros com categorias "Não informado".
