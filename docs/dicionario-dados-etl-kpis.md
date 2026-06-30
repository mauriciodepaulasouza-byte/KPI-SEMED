# Dicionario de Dados e Nivel de ETL - KPI SEMED

## Objetivo

Este documento descreve as colunas lidas das planilhas de KPI, como elas sao normalizadas no carregador atual e qual nivel de tratamento de dados e necessario para uso confiavel em um painel executivo de KPIs.

## Visao geral do ETL atual

Hoje o projeto faz um ETL leve:

1. Extrai arquivos `.xlsx` das pastas `ANO XXXX/01 XLS`.
2. Identifica automaticamente a aba e o cabecalho.
3. Normaliza nomes de colunas por alias.
4. Converte alguns campos numericos.
5. Preenche para frente alguns campos repetidos em linhas mescladas.
6. Entrega os registros diretamente para o painel.

Isso significa que o processo atual e mais um `EL` com limpeza basica do que um ETL analitico completo.

## Nivel de maturidade recomendado

Para um painel de KPIs, eu recomendo considerar o seguinte alvo:

- `Bronze`: arquivo bruto carregado sem alteracao.
- `Silver`: padronizacao de colunas, tipos, textos e datas/meses.
- `Gold`: fatos consolidados, dimensoes normalizadas e metricas prontas para consumo no painel.

Pelo estado atual das planilhas, o projeto precisa chegar pelo menos em `Silver` antes de ser confiavel para consumo analitico.

## Dicionario tecnico das colunas

### Metadados de carga

| Campo | Origem | Tipo esperado | Regra ETL | Uso no painel |
| --- | --- | --- | --- | --- |
| `ano` | Derivado da pasta `ANO XXXX` | texto numerico / inteiro | Extracao automatica pelo caminho do arquivo | Filtro temporal e particionamento |
| `arquivo` | Nome do arquivo Excel | texto | Preservar como linhagem | Auditoria e rastreio de origem |
| `aba` | Nome da planilha dentro do arquivo | texto | Preservar como linhagem | Auditoria e debug de carga |

### Dimensoes organizacionais

| Campo normalizado | Alias reconhecidos | Tipo esperado | Regra ETL | Observacoes |
| --- | --- | --- | --- | --- |
| `subsecretaria` | `SUBSECRETARIA` | texto | Padronizar maiusculas/minusculas e corrigir variacoes de grafia | Ha variantes com caixa diferente e erros de digitacao |
| `departamento` | `DEPARTAMENTO` | texto | Padronizar texto e remover espacos extras | Pode aparecer junto com siglas e barras |
| `divisao` | `DIVISAO` | texto | Padronizar texto e manter siglas quando existirem | Pode vir mesclado por linha |
| `setorGerencia` | `SETOR GERENCIA` | texto | Padronizar texto e corrigir capitalizacao | Usado em filtros e pesquisa |

### Dimensoes do KPI

| Campo normalizado | Alias reconhecidos | Tipo esperado | Regra ETL | Observacoes |
| --- | --- | --- | --- | --- |
| `indicador` | `INDICADOR` | texto | Padronizar nome do indicador | Campo principal do fato; deve ser unico por contexto e mes |
| `dimensaoResultado` | `DIMENSAO DE RESULTADO` | texto | Padronizar texto | Eixo analitico para agrupamento |
| `periodo` | `PERIODO` | texto | Padronizar texto | Pode representar a janela de apuracao |
| `formulaCalculo` | `FORMULA DE CALCULO` | texto | Preservar e limpar espacos | Importante para rastrear regra do KPI |
| `valorPeriodo` | `VALOR DO PERIODO`, `VALOR PERIODO` | texto/numerico conforme origem | Normalizar conforme regra da planilha | Pode ser medida auxiliar ou descricao de faixa |
| `unidadeMedida` | `UNIDADE DE MEDIDA` | texto | Padronizar unidade | Ajuda a interpretar a metrica |

### Tempo

| Campo normalizado | Alias reconhecidos | Tipo esperado | Regra ETL | Observacoes |
| --- | --- | --- | --- | --- |
| `mes` | `MES` | texto | Normalizar nome do mes para forma padrao | Deve mapear para um calendario controlado |
| `numeroMes` | `NUMERO DO MES`, `N DO MES`, `NÂº DO MES` | inteiro | Converter para numero e validar faixa `1..12` | Hoje existem valores invalidos acima de 12 em alguns arquivos |

### Medidas

| Campo normalizado | Alias reconhecidos | Tipo esperado | Regra ETL | Observacoes |
| --- | --- | --- | --- | --- |
| `valorMeta` | `VALOR META` | numerico | Converter para numero decimal | Em 2026 o campo nao esta sendo capturado de forma confiavel no parser atual |
| `valorAlcancado` | `VALOR ALCANCADO` | numerico | Converter para numero decimal | Usado nas metricas do painel |
| `percentualAlcancado` | `PERCENTUAL ALCANCADO` | numerico | Converter para numero decimal e multiplicar por 100 quando vier como fracao | Pode vir como `0,85`, `85` ou `85%` |

## Dicionario funcional para o painel

| Campo | Papel no painel | Regra de negocio |
| --- | --- | --- |
| `subsecretaria` | Filtro e ranking | Deve ser uma dimensao limpa e unica |
| `departamento` | Filtro e pesquisa | Precisa de padronizacao forte para evitar duplicidade semantica |
| `indicador` | Identificacao do KPI | Deve ser tratado como entidade de negocio principal |
| `numeroMes` / `mes` | Series temporais | Um dos dois precisa existir e ser consistente |
| `valorMeta` | Meta consolidada | Deve ser numerico e valido por mes |
| `valorAlcancado` | Resultado consolidado | Deve ser numerico e comparavel com a meta |
| `percentualAlcancado` | Performance do KPI | Pode ser calculado a partir de meta e realizado quando vier ausente ou inconsistente |
| `dimensaoResultado` | Agrupamento analitico | Eixo para leitura executiva |

## Regras de ETL recomendadas

### Extracao

- Ler apenas arquivos `.xlsx` dentro de `ANO XXXX/01 XLS`.
- Ignorar arquivos temporarios como `~$`.
- Registrar sempre `ano`, `arquivo` e `aba`.

### Padronizacao

- Normalizar acentos, caixa alta/baixa e espacos em branco.
- Criar dicionario de aliases de colunas para cobrir variantes de cabecalho.
- Padronizar meses para uma tabela calendario.
- Unificar nomes de subsecretaria, departamento e indicador por tabela de referencia.

### Validacao

- `numeroMes` deve ficar entre `1` e `12`.
- `valorMeta`, `valorAlcancado` e `percentualAlcancado` devem ser numericos.
- `indicador` nao pode ser vazio.
- Um KPI deve ter chave de negocio consistente por `ano + subsecretaria + departamento + indicador + mes`.

### Enriquecimento

- Calcular `percentualAlcancado` quando faltar, usando `valorAlcancado / valorMeta * 100`.
- Criar chave surrogate de fato para consumo do dashboard.
- Consolidar dimensoes em tabelas de referencia.

### Qualidade

- Marcar registros com mes invalido.
- Marcar registros com meta ausente.
- Marcar registros duplicados.
- Marcar indicadores com cobertura mensal incompleta.

## Problemas atuais identificados

1. Existem valores de `numeroMes` fora do intervalo esperado.
2. O arquivo de 2026 esta com perda de `valorMeta` em grande parte dos registros no parser atual.
3. Ha duplicidade textual em subsecretarias e indicadores.
4. Alguns indicadores aparecem com grafias ligeiramente diferentes, o que fragmenta os resultados.
5. Existem linhas mescladas que exigem forward fill para reconstruir contexto.

## Chave sugerida para o fato

Para analise de KPI, a chave minima sugerida e:

`ano + subsecretaria + departamento + divisao + setorGerencia + indicador + numeroMes`

Se houver necessidade de granularidade diaria ou por periodo, incluir `periodo` e/ou uma data de competencia normalizada.

## Observacao sobre o nivel de ETL

O conjunto atual ainda nao esta pronto para um `Gold` confiavel sem uma camada intermediaria de saneamento. O caminho recomendado e:

1. manter o carregamento bruto;
2. criar uma camada de padronizacao;
3. criar uma camada analitica consolidada para o painel.

