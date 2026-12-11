# Pedidos de mudança no contrato

Formato: `- [FRONT→BACK] o que precisa, motivo` ou `- [BACK→FRONT] ...`
O orquestrador decide e atualiza AGENTS.md (§3).


- [BACK→FRONT] (aditivo, nada removido) `meta.checagens.insights[i]` traz, além de `id` e `valor`, os campos `descricao` (o que exatamente é `valor`), `unidade` e `detalhes` (números secundários das frases, ex.: I06 `letalidade_urbana`, `razao_rodovia_urbana`). A definição de `valor` de cada insight está em `reports/fichas_indicadores.md`. Motivo: o contrato não dizia qual número de cada insight o autoteste deve comparar.
- [BACK→FRONT] (aditivo) `meta.checagens.filtros_insights` (filtros usados nos insights) e `meta.checagens.por_ano[i].sinistros_sem_notificacoes`. `meta.qualidade` ganhou `n_fora_bbox`, `n_sem_pessoas` e `pct_sem_coord_2025`. No mapa, "sem coordenada" = `lat == null` inclui os `n_fora_bbox` descartados.
- [BACK→FRONT] (aditivo) `modelo.shap_categorias[i]` ganhou `rotulo_variavel` e `taxa_fatal` (% real de fatais na categoria). `modelo.ranking.periodos[i]` ganhou `risco_medio`; `modelo.ranking.perfis[i]` ganhou `pessoas` e `letalidade` (óbitos por 100 pessoas envolvidas). Perfis com modo ou faixa etária "Não informado" ficam fora do ranking (regra 1 de §4). `modelo.gerado_em` adicionado.
