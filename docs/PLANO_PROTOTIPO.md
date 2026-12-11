# Protótipo — Segurança Viária na Baixada Santista (Infosiga-SP)

> Arquivo de contexto para continuar o trabalho no Claude Code.
> Coloque-o na raiz do projeto (pode renomear para `CLAUDE.md` para o Claude Code ler automaticamente).

## 1. Contexto

- Projeto de pesquisa FAPESP: *Governança Orientada por Dados e Inteligência Artificial aplicadas à Segurança Viária: ferramentas para apoio à decisão na Região Metropolitana da Baixada Santista (RMBS)*.
- Objetivo deste protótipo: apresentar **amanhã** ao responsável pela seleção de bolsistas uma demonstração funcional, em miniatura, do fluxo completo proposto no projeto: **dados → indicadores → mapa → IA interpretável → apoio à decisão**.
- Autor: Danilo Lopes (estudante de Ciência de Dados, Fatec Rubens Lara).

## 2. O que o protótipo faz

Transforma os microdados do Infosiga-SP em uma interface web que mostra **onde, quando e em que circunstâncias ocorrem sinistros graves na RMBS** e aponta **o que priorizar**.

Perguntas que responde:
- Onde concentrar fiscalização e intervenções?
- Em que horários, dias e épocas (temporada de verão) o risco aumenta?
- Quem são as vítimas mais vulneráveis (motociclistas, pedestres, faixa etária)?
- Quais fatores mais se associam a sinistros fatais?

## 3. Dados

- Fonte: microdados do Infosiga-SP (já baixados localmente). Portal: https://dadosabertos.sp.gov.br/dataset/sinistros-infosiga
- Três bases, em CSV separado por `;` (vírgula como separador decimal nas coordenadas):
  - `sinistros_*.csv` — uma linha por sinistro (data, hora, município, região, tipo de via, latitude/longitude, tipo de sinistro, jurisdição/administração da via).
  - `pessoas_*.csv` — uma linha por pessoa envolvida (sexo, idade, faixa etária, meio de transporte, gravidade da lesão, tipo de vítima, data do óbito).
  - `veiculos_*.csv` — uma linha por veículo envolvido.
- Chaves de junção: `id_sinistro` (e `id_veiculo` quando existir).
- Recorte RMBS: filtrar a coluna de região = `BAIXADA SANTISTA` (conferir também pelo código IBGE dos 9 municípios):
  Bertioga, Cubatão, Guarujá, Itanhaém, Mongaguá, Peruíbe, Praia Grande, Santos, São Vicente.
- **Atenção metodológica:** óbitos existem desde 2015; sinistros **não fatais só desde 2019**. Séries de gravidade antes de 2019 contêm apenas óbitos. O modelo usa preferencialmente o desfecho fatal.
- **Primeiro passo obrigatório:** confirmar nomes reais das colunas, encoding (provavelmente latin-1) e arquivos disponíveis antes de escrever o pipeline. Nunca alterar os arquivos em `data/raw/`.

## 4. Arquitetura

```
Python (pandas, scikit-learn, SHAP)  →  JSONs pequenos  →  Interface HTML/CSS/JS
       processa e modela offline          em web/data/         abre sem servidor
```

- Sem Power BI: a interface é **HTML + CSS + JavaScript puros**.
- Gráficos: Chart.js (ou ECharts). Mapa: Leaflet + Leaflet.heat (tiles OpenStreetMap).
- A interface **não treina** o modelo: mostra resultados pré-calculados (métricas, importância de variáveis, SHAP, rankings).
- Deve funcionar abrindo `web/index.html` direto (dados embutidos via `data.js` se `fetch` de arquivo local falhar). Opcional: publicar na Vercel.

## 5. Estrutura de pastas

```
infosiga-rmbs/
├── CLAUDE.md                  # este arquivo
├── README.md                  # descrição, prints, como rodar
├── requirements.txt
├── data/
│   ├── raw/                   # CSVs originais do Infosiga (não versionar se forem grandes)
│   └── processed/             # base integrada da RMBS (parquet/csv)
├── src/
│   ├── 01_perfil_dados.py     # inventário e qualidade dos dados
│   ├── 02_integracao.py       # filtro RMBS, limpeza, junção das 3 bases
│   ├── 03_indicadores.py      # indicadores → JSON
│   ├── 04_modelo.py           # modelos + SHAP → JSON
│   └── 05_exportar_web.py     # gera web/data/*.json e data.js
├── reports/
│   ├── qualidade_dados.md     # relatório de qualidade
│   └── fichas_indicadores.md  # definição de cada indicador
└── web/
    ├── index.html
    ├── style.css
    ├── app.js
    └── data/
```

## 6. Etapas

### Etapa 1 — Perfil dos dados
- Listar arquivos, colunas, tipos, encoding, nº de linhas.
- Para a RMBS: registros por município e ano, nº de óbitos, % de coordenadas válidas, nulos e duplicatas.
- Saída: `reports/qualidade_dados.md`. **Decidir o escopo da demo com base nisso.**

### Etapa 2 — Integração e tratamento
- Filtrar RMBS, padronizar datas/horas, converter coordenadas (vírgula → ponto).
- Remover coordenadas fora do bounding box da RMBS (aprox. lat −24,4 a −23,7; lon −47,2 a −45,9).
- Juntar sinistros + pessoas + veículos por `id_sinistro`.
- Criar variáveis: período do dia, dia da semana, mês, **temporada de verão** (dez–fev + feriados), tipo de via, presença de moto/pedestre, `fatal` (0/1).
- Saída: `data/processed/rmbs_integrado.parquet`.

### Etapa 3 — Indicadores
- **Magnitude:** nº de sinistros e de óbitos por município/ano.
- **Severidade:** óbitos por sinistro; % de sinistros fatais.
- **Vulnerabilidade:** óbitos por meio de transporte (moto, pedestre, bicicleta, automóvel), sexo e faixa etária.
- **Territorialidade:** distribuição por município e por tipo de via (urbana × rodovia).
- **Sazonalidade:** mês, dia da semana × hora, verão × resto do ano.
- (Opcional) taxa por 100 mil habitantes, se houver população por município.
- Saída: `web/data/indicadores.json` + `reports/fichas_indicadores.md`.

### Etapa 4 — Modelo interpretável
- Alvo: `fatal` (sinistro com vítima fatal), preferencialmente no período 2019+ (quando há não fatais).
- Variáveis: hora/período, dia da semana, mês, verão, tipo de via, município, tipo de sinistro, veículos/vítimas envolvidos.
- Modelos: árvore de decisão (interpretável) e Random Forest (`class_weight="balanced"`).
- Validação: validação cruzada estratificada (5 folds). Métricas: ROC-AUC, recall da classe fatal, precisão, F1, matriz de confusão. **Não usar acurácia como métrica principal** (classes desbalanceadas).
- Interpretação: importância de variáveis e **SHAP** (resumo global).
- Agrupamento (opcional): k-means ou similar para tipologias de sinistros.
- Saída: `web/data/modelo.json` (métricas, importâncias, SHAP agregado, ranking de prioridades).
- **Plano B:** se o modelo ficar fraco, a aba Priorização usa ranking por indicadores e isso é dito explicitamente.

### Etapa 5 — Interface HTML
Cabeçalho com filtros: **Município** e **Ano** (e período, se der tempo).

**Aba 1 — Panorama**
- Cards: total de sinistros, óbitos, % fatais, variação vs. ano anterior.
- Gráficos: evolução anual; óbitos por município; perfil das vítimas (meio de transporte, faixa etária, sexo); urbano × rodovia.

**Aba 2 — Mapa**
- Mapa de calor dos sinistros (com opção de mostrar só os fatais).
- Filtros: período do dia, mês, verão × resto do ano.
- Heatmap hora × dia da semana.

**Aba 3 — Priorização**
- Fatores mais associados a sinistros fatais (importância / SHAP), com explicação em linguagem simples.
- Métricas do modelo com nota sobre limitações.
- **Matriz de apoio à decisão:** ranking de municípios, períodos e perfis prioritários.

**Rodapé / aba "Sobre"**
- Fonte dos dados, período coberto, limitações (não fatais só desde 2019, qualidade das coordenadas), metodologia resumida.

Visual: limpo, profissional, responsivo; boa leitura num projetor.

### Etapa 6 — README e revisão final
- README com objetivo, prints, como rodar (`pip install -r requirements.txt`, `python src/0X_*.py`, abrir `web/index.html`), estrutura e limitações.
- Conferir números da interface contra o pipeline.
- Testar a interface offline e tirar prints de backup.

## 7. Prioridades (pouco tempo)

1. Etapas 1–3 + abas Panorama e Mapa funcionando → **demo mínima garantida**.
2. Etapa 4 + aba Priorização → diferencial de IA.
3. README, aba Sobre e publicação → acabamento.

Profundidade e números corretos valem mais que muitas funcionalidades.

## 8. Roteiro da apresentação (3–5 min)

1. O problema: sinistros na RMBS e a dificuldade de transformar dados em decisão.
2. Panorama: os números e quem são as vítimas.
3. Mapa: onde e quando o risco se concentra (incluindo temporada de verão).
4. Priorização: o que o modelo indica e como isso apoia o gestor.
5. Fechamento: isto é a miniatura das 4 macroetapas do projeto; próximos passos.

## 9. Primeiro prompt sugerido no Claude Code

> Leia o CLAUDE.md. Os CSVs do Infosiga estão em `data/raw/`. Comece pela Etapa 1: inspecione os arquivos (colunas, encoding, separador), filtre a Baixada Santista e gere `reports/qualidade_dados.md` com registros por município e ano, óbitos, coordenadas válidas, nulos e duplicatas. Não altere `data/raw/`. Depois me mostre o resumo e proponha o escopo da demo.
