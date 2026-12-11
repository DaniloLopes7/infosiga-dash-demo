# Dicionário de dados — Infosiga-SP, recorte Baixada Santista

> Gerado em 2026-12-11 a partir de `data/rmbs/*.csv`. Fonte: https://dadosabertos.sp.gov.br/dataset/sinistros-infosiga
> Os agents **não precisam reler os CSVs brutos** para conhecer as colunas. Este arquivo tem tudo.

## Onde estão os dados

| caminho | o que é | versionado? | quem usa |
|---|---|---|---|
| `data/rmbs/sinistros_rmbs.csv` | 1 linha por sinistro da RMBS, 2015-01 a 2026-10 | **sim** | BACK (entrada do pipeline) |
| `data/rmbs/pessoas_rmbs.csv` | 1 linha por pessoa envolvida | **sim** | BACK |
| `data/rmbs/veiculos_rmbs.csv` | 1 linha por veículo envolvido | **sim** | BACK |
| `data/raw/*.csv` | 9 CSVs originais do estado inteiro (~950 MB) | não | só para auditoria |

- `data/raw/` fica fisicamente em `C:\Users\Dan\emdash\repositories\infosiga-dash-demo\data\raw\`, fora do git. Nas worktrees, `data/raw` é uma *junction* para essa pasta. Para criá-la numa worktree nova (PowerShell, na raiz da worktree):
  `New-Item -ItemType Junction -Path data\raw -Target C:\Users\Dan\emdash\repositories\infosiga-dash-demo\data\raw`
- **Ninguém altera `data/raw/` nem `data/rmbs/`.** São somente leitura. Saídas do pipeline vão para `data/processed/`.

## Formato de `data/rmbs/*.csv`

- **UTF-8**, separador `;`, quebra de linha LF, cabeçalho na 1ª linha. Mesmas colunas dos originais, na mesma ordem.
- Todos os anos juntos num arquivo só.
- Valores **não foram alterados**, com três exceções de limpeza:
  1. espaços no fim dos campos foram removidos (ex.: `BRASILEIRA          ` → `BRASILEIRA`);
  2. uma linha com `;` dentro de aspas (`id_sinistro` 2227280, logradouro `"AV PRES; WLSON"`) virou `AV PRES, WLSON`;
  3. aspas foram removidas.
- `latitude`/`longitude` continuam com **vírgula decimal** (ex.: `-23,94125351`).
- Vazio = campo ausente. Os contadores `qtd_*` e as flags `tp_sinistro_*` vêm vazios quando são zero/falso (flag verdadeira = `S`).
- Leitura em pandas: `pd.read_csv("data/rmbs/sinistros_rmbs.csv", sep=";", dtype=str, keep_default_na=False)`.

## Como foi feito o recorte

- `sinistros` e `pessoas`: `regiao_administrativa == "BAIXADA SANTISTA"`.
- `veiculos`: não tem coluna de região, então foi filtrado pelos `id_sinistro` presentes em `sinistros_rmbs.csv`.
- Checagens feitas: 0 linhas com número de colunas errado; 0 `id_sinistro` duplicados; 0 pessoas cujo sinistro ficou fora do recorte; 0 pessoas de sinistros da RMBS com região diferente.

## Fatos que afetam a análise

- **Óbitos:** `sum(qtd_gravidade_fatal)` em sinistros = **3.110** = nº de pessoas com `gravidade_lesao == FATAL`. As duas bases batem.
- **Não fatais só a partir de 2019.** 2015–2018 têm apenas sinistros fatais.
- **2026 vai só até outubro.**
- **NOTIFICACAO** (16.644 registros): 15.362 deles **não têm nenhuma pessoa** em `pessoas`. No total, 15.547 sinistros não têm pessoa associada (o restante é `SINISTRO NAO FATAL`). Gráficos de vítimas não incluem esses registros; contagens de sinistros incluem.
- **Coordenadas de 2025:** 41% dos sinistros de 2025 estão **sem coordenada** (3.743 de 9.068). Nos demais anos de 2019+ são ~1%. O mapa de 2025 fica incompleto. Isso precisa aparecer na interface.
- Bounding box usado para validar coordenadas: lat −24,4 a −23,7; lon −47,2 a −45,9.
- `modo_transporte_vitima` só vem preenchido para vítimas fatais. `tipo_veiculo_vitima` vem vazio para pedestres.
- `turno`: MADRUGADA = 0–5h, MANHA = 6–11h, TARDE = 12–17h, NOITE = 18–23h.

## Totais por ano (RMBS)

| ano | sinistros | sinistros fatais | óbitos | coord. válidas | coord. fora do bbox | sem coord. |
|---|---|---|---|---|---|---|
| 2015 | 272 | 272 | 284 | 97.4% | 3 | 4 |
| 2016 | 277 | 277 | 305 | 93.1% | 4 | 15 |
| 2017 | 249 | 249 | 253 | 88.4% | 2 | 27 |
| 2018 | 248 | 248 | 262 | 88.7% | 1 | 27 |
| 2019 | 7286 | 251 | 255 | 99.3% | 28 | 25 |
| 2020 | 6411 | 220 | 231 | 98.8% | 37 | 37 |
| 2021 | 7795 | 217 | 225 | 98.8% | 47 | 47 |
| 2022 | 8165 | 226 | 230 | 98.8% | 49 | 46 |
| 2023 | 8753 | 251 | 266 | 98.8% | 40 | 61 |
| 2024 | 8506 | 277 | 284 | 99.2% | 27 | 42 |
| 2025 | 9068 | 274 | 285 | 57.8% | 80 | 3743 |
| 2026 | 5406 | 224 | 230 | 84.0% | 30 | 834 |
| **total** | **62436** | **2986** | **3110** | **91.6%** | **348** | **4908** |

Sinistros (óbitos) por município e ano:

| município | 2015 | 2016 | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 |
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

## Colunas — `sinistros_rmbs.csv` (62.436 linhas)

| # | coluna | preenchido | distintos | valores mais frequentes (contagem) |
|---|---|---|---|---|
| 1 | `id_sinistro` | 100.0% | >3000 | (identificador ou texto livre) |
| 2 | `tipo_registro` | 100.0% | 3 | `SINISTRO NAO FATAL` (42806); `NOTIFICACAO` (16644); `SINISTRO FATAL` (2986) |
| 3 | `data_sinistro` | 100.0% | >3000 | (identificador ou texto livre) |
| 4 | `ano_sinistro` | 100.0% | 12 | `2025` (9068); `2023` (8753); `2024` (8506); `2022` (8165); `2021` (7795) |
| 5 | `mes_sinistro` | 100.0% | 12 | `01` (5904); `12` (5482); `10` (5476); `08` (5356); `03` (5181) |
| 6 | `dia_sinistro` | 100.0% | 31 | `16` (2168); `03` (2119); `08` (2117); `01` (2109); `05` (2100) |
| 7 | `hora_sinistro` | 99.7% | 1440 | `18:00` (225); `19:00` (222); `18:30` (218); `17:30` (202); `17:00` (201) |
| 8 | `ano_mes_sinistro` | 100.0% | 142 | `2025/12` (908); `2025/01` (830); `2023/01` (792); `2025/09` (792); `2025/11` (789) |
| 9 | `dia_da_semana` | 100.0% | 7 | `Sábado` (10044); `Sexta-feira` (9876); `Domingo` (9065); `Segunda-feira` (8484); `Quinta-feira` (8455) |
| 10 | `turno` | 100.0% | 5 | `TARDE` (21287); `NOITE` (18836); `MANHA` (16485); `MADRUGADA` (5670); `NAO DISPONIVEL` (158) |
| 11 | `logradouro` | 99.7% | >3000 | (identificador ou texto livre) |
| 12 | `numero_logradouro` | 99.0% | >3000 | (identificador ou texto livre) |
| 13 | `tipo_via` | 100.0% | 3 | `VIAS URBANAS` (51215); `ESTRADAS E RODOVIAS` (11029); `NAO DISPONIVEL` (192) |
| 14 | `tipo_local` | 100.0% | 3 | `PUBLICO` (44306); `NAO DISPONIVEL` (17866); `PRIVADO` (264) |
| 15 | `latitude` | 92.1% | >3000 | (identificador ou texto livre) |
| 16 | `longitude` | 92.1% | >3000 | (identificador ou texto livre) |
| 17 | `cod_ibge` | 100.0% | 9 | `3548500` (15643); `3551009` (11115); `3541000` (10870); `3518701` (10140); `3513504` (4551) |
| 18 | `municipio` | 100.0% | 9 | `SANTOS` (15643); `SAO VICENTE` (11115); `PRAIA GRANDE` (10870); `GUARUJA` (10140); `CUBATAO` (4551) |
| 19 | `regiao_administrativa` | 100.0% | 1 | `BAIXADA SANTISTA` (62436) |
| 20 | `administracao` | 100.0% | 6 | `PREFEITURA` (50525); `DER` (5867); `CONCESSIONÁRIA` (5451); `DNIT` (270); `NAO DISPONIVEL` (218) |
| 21 | `conservacao` | 100.0% | 14 | `PREFEITURA` (50523); `05.04` (5862); `NOVO LITORAL` (2550); `ECOVIAS` (1910); `NAO DISPONIVEL` (1306) |
| 22 | `circunscricao` | 100.0% | 3 | `MUNICIPAL` (50523); `ESTADUAL` (11717); `NAO DISPONIVEL` (192) |
| 23 | `tp_sinistro_primario` | 100.0% | 5 | `COLISAO` (30855); `OUTROS` (18124); `ATROPELAMENTO` (6167); `CHOQUE` (3735); `NAO DISPONIVEL` (3555) |
| 24 | `qtd_pedestre` | 7.0% | 7 | `1` (3408); `2` (786); `3` (134); `4` (15); `5` (5) |
| 25 | `qtd_bicicleta` | 6.1% | 2 | `1` (3804); `2` (2) |
| 26 | `qtd_motocicleta` | 49.6% | 5 | `1` (28269); `2` (2589); `3` (82); `4` (5); `5` (1) |
| 27 | `qtd_automovel` | 44.3% | 8 | `1` (23585); `2` (3379); `3` (519); `4` (120); `5` (21) |
| 28 | `qtd_onibus` | 2.8% | 3 | `1` (1734); `2` (26); `3` (2) |
| 29 | `qtd_caminhao` | 3.5% | 6 | `1` (1992); `2` (182); `3` (31); `4` (6); `5` (3) |
| 30 | `qtd_veic_outros` | 3.1% | 8 | `1` (1791); `2` (101); `3` (39); `4` (13); `5` (2) |
| 31 | `qtd_veic_nao_disponivel` | 32.7% | 5 | `1` (19760); `2` (609); `3` (39); `4` (7); `6` (1) |
| 32 | `qtd_gravidade_fatal` | 4.8% | 6 | `1` (2895); `2` (77); `3` (10); `4` (2); `18` (1) |
| 33 | `qtd_gravidade_grave` | 8.0% | 6 | `1` (4606); `2` (349); `3` (30); `4` (7); `5` (2) |
| 34 | `qtd_gravidade_leve` | 57.5% | 10 | `1` (28329); `2` (6570); `3` (762); `4` (152); `5` (38) |
| 35 | `qtd_gravidade_ileso` | 48.8% | 10 | `1` (23380); `2` (5745); `3` (1027); `4` (235); `5` (64) |
| 36 | `qtd_gravidade_nao_disponivel` | 5.9% | 12 | `1` (3404); `2` (221); `3` (42); `4` (11); `5` (9) |
| 37 | `tp_sinistro_atrop_pedestre` | 9.8% | 1 | `S` (6139) |
| 38 | `tp_sinistro_atrop_vitima_fora_veic` | 0.0% | 1 | `S` (28) |
| 39 | `tp_sinistro_colisao_frontal` | 14.5% | 1 | `S` (9024) |
| 40 | `tp_sinistro_colisao_traseira` | 0.0% |  |  |
| 41 | `tp_sinistro_colisao_lateral` | 26.7% | 1 | `S` (16640) |
| 42 | `tp_sinistro_colisao_transversal` | 14.6% | 1 | `S` (9130) |
| 43 | `tp_sinistro_colisao_outros` | 0.9% | 1 | `S` (591) |
| 44 | `tp_sinistro_choque` | 7.1% | 1 | `S` (4407) |
| 45 | `tp_sinistro_atrop_animal` | 0.4% | 1 | `S` (233) |
| 46 | `tp_sinistro_capotamento` | 1.3% | 1 | `S` (785) |
| 47 | `tp_sinistro_engavetamento` | 0.7% | 1 | `S` (435) |
| 48 | `tp_sinistro_tombamento` | 8.0% | 1 | `S` (4999) |
| 49 | `tp_sinistro_outros` | 34.3% | 1 | `S` (21392) |
| 50 | `tp_sinistro_nao_disponivel` | 5.7% | 1 | `S` (3555) |

## Colunas — `pessoas_rmbs.csv` (96.829 linhas)

| # | coluna | preenchido | distintos | valores mais frequentes (contagem) |
|---|---|---|---|---|
| 1 | `id_sinistro` | 100.0% | >3000 | (identificador ou texto livre) |
| 2 | `id_pessoa` | 100.0% | >3000 | (identificador ou texto livre) |
| 3 | `id_veiculo` | 81.0% | >3000 | (identificador ou texto livre) |
| 4 | `cod_ibge` | 100.0% | 9 | `3548500` (26023); `3541000` (17270); `3551009` (16996); `3518701` (15531); `3513504` (6345) |
| 5 | `municipio` | 100.0% | 9 | `SANTOS` (26023); `PRAIA GRANDE` (17270); `SAO VICENTE` (16996); `GUARUJA` (15531); `CUBATAO` (6345) |
| 6 | `regiao_administrativa` | 100.0% | 1 | `BAIXADA SANTISTA` (96829) |
| 7 | `tipo_via` | 100.0% | 3 | `VIAS URBANAS` (79161); `ESTRADAS E RODOVIAS` (17470); `NAO DISPONIVEL` (198) |
| 8 | `tipo_veiculo_vitima` | 81.2% | 7 | `MOTOCICLETA` (38106); `AUTOMOVEL` (34668); `CAMINHAO` (2224); `ONIBUS` (1898); `OUTROS` (1127) |
| 9 | `tipo_de_vitima` | 100.0% | 4 | `CONDUTOR` (48361); `PASSAGEIRO` (35250); `NAO DISPONIVEL` (7724); `PEDESTRE` (5494) |
| 10 | `modo_transporte_vitima` | 8.9% | 8 | `PEDESTRE` (5494); `MOTOCICLETA` (1213); `NAO DISPONIVEL` (1021); `BICICLETA` (482); `AUTOMOVEL` (338) |
| 11 | `sexo` | 100.0% | 3 | `MASCULINO` (69222); `FEMININO` (27228); `NAO DISPONIVEL` (379) |
| 12 | `idade` | 99.3% | 101 | `21` (3015); `22` (2915); `23` (2858); `24` (2767); `25` (2763) |
| 13 | `gravidade_lesao` | 100.0% | 5 | `LEVE` (44720); `ILESO` (39381); `GRAVE` (5438); `NAO DISPONIVEL` (4180); `FATAL` (3110) |
| 14 | `faixa_etaria_demografica` | 100.0% | 20 | `20 a 24` (14264); `25 a 29` (12812); `30 a 34` (11327); `35 a 39` (11309); `40 a 44` (10483) |
| 15 | `faixa_etaria_legal` | 100.0% | 15 | `18-24` (17372); `25-29` (12812); `30-34` (11327); `35-39` (11309); `40-44` (10483) |
| 16 | `profissao` | 94.2% | 520 | `MOTORISTA` (9495); `AUTONOMO(A)` (6539); `MOTO-BOY` (5237); `APOSENTADO(A)` (4987); `ESTUDANTE` (4031) |
| 17 | `grau_de_instrucao` | 23.4% | 3 | `SUPERIOR` (13952); `MÉDIO` (6528); `BÁSICO` (2162) |
| 18 | `nacionalidade` | 92.5% | 64 | `BRASILEIRA` (88901); `PORTUGUÊS` (152); `COLOMBIANA` (97); `ESPANHOL` (39); `BOLIVIANA` (25) |
| 19 | `data_sinistro` | 100.0% | >3000 | (identificador ou texto livre) |
| 20 | `ano_sinistro` | 100.0% | 12 | `2023` (13428); `2024` (13022); `2021` (12801); `2022` (12756); `2019` (12048) |
| 21 | `mes_sinistro` | 100.0% | 12 | `01` (9325); `12` (8575); `10` (8413); `08` (8370); `03` (8073) |
| 22 | `dia_sinistro` | 100.0% | 31 | `12` (3321); `02` (3318); `16` (3300); `01` (3298); `03` (3293) |
| 23 | `ano_mes_sinistro` | 100.0% | 142 | `2020/12` (1322); `2023/01` (1272); `2019/01` (1260); `2020/01` (1255); `2024/12` (1253) |
| 24 | `data_obito` | 3.2% | 2139 | `08/06/2016` (18); `29/09/2024` (7); `10/01/2025` (7); `01/02/2016` (6); `30/06/2019` (6) |
| 25 | `ano_obito` | 3.2% | 12 | `2016` (306); `2025` (286); `2015` (283); `2024` (282); `2023` (263) |
| 26 | `mes_obito` | 3.2% | 12 | `12` (306); `07` (296); `03` (276); `05` (269); `09` (263) |
| 27 | `dia_obito` | 3.2% | 31 | `08` (128); `01` (125); `10` (110); `17` (109); `19` (109) |
| 28 | `ano_mes_obito` | 3.2% | 142 | `2019/12` (38); `2016/06` (36); `2016/12` (33); `2024/05` (33); `2026/01` (33) |
| 29 | `local_obito` | 3.2% | 4 | `ESTABELECIMENTO DE SAUDE` (1666); `VIA` (1291); `OUTROS` (102); `NAO DISPONIVEL` (51) |
| 30 | `local_via` | 100.0% | 3 | `PUBLICO` (91006); `NAO DISPONIVEL` (5350); `PRIVADO` (473) |
| 31 | `tempo_sinistro_obito` | 3.2% | 31 | `0` (2472); `1` (194); `2` (70); `3` (49); `4` (46) |

## Colunas — `veiculos_rmbs.csv` (81.417 linhas)

| # | coluna | preenchido | distintos | valores mais frequentes (contagem) |
|---|---|---|---|---|
| 1 | `id_sinistro` | 100.0% | >3000 | (identificador ou texto livre) |
| 2 | `id_veiculo` | 100.0% | >3000 | (identificador ou texto livre) |
| 3 | `marca_modelo` | 90.9% | >3000 | (identificador ou texto livre) |
| 4 | `ano_fab` | 86.1% | 66 | `2019` (5007); `2018` (4534); `2011` (4148); `2014` (4133); `2013` (4108) |
| 5 | `ano_modelo` | 85.8% | 67 | `2019` (5095); `2014` (4137); `2015` (4052); `2020` (3971); `2013` (3944) |
| 6 | `cor_veiculo` | 88.2% | 43 | `PRETA` (17899); `BRANCA` (13169); `PRATA` (11100); `VERMELHA` (10032); `CINZA` (7215) |
| 7 | `tipo_veiculo` | 100.0% | 7 | `MOTOCICLETA` (33718); `AUTOMOVEL` (32551); `NAO DISPONIVEL` (4852); `BICICLETA` (3808); `CAMINHAO` (2494) |
| 8 | `data_sinistro` | 100.0% | >3000 | (identificador ou texto livre) |
| 9 | `ano_sinistro` | 100.0% | 12 | `2023` (11341); `2024` (10881); `2021` (10754); `2022` (10689); `2019` (10039) |
| 10 | `mes_sinistro` | 100.0% | 12 | `01` (7722); `10` (7111); `08` (7097); `12` (7036); `07` (6917) |
| 11 | `dia_sinistro` | 100.0% | 31 | `16` (2816); `17` (2759); `02` (2747); `15` (2745); `08` (2739) |
| 12 | `ano_mes_sinistro` | 100.0% | 142 | `2020/12` (1115); `2023/01` (1058); `2023/08` (1056); `2023/12` (1039); `2024/12` (1014) |
