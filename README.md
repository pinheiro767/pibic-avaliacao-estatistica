# PIBIC Saúde Digital — PWA

Aplicativo PWA para a bolsista Mariana organizar e analisar:

1. respostas do questionário exportadas do Google Forms em CSV;
2. métricas do Instagram Insights em CSV;
3. tabelas, gráficos e estatística descritiva;
4. relatório científico inicial preenchido automaticamente.

## Privacidade

Os arquivos são processados localmente no navegador. O aplicativo não envia dados para servidor.

## Como exportar o questionário

Google Forms → Respostas → três pontos → Fazer download das respostas (.csv).

## Como publicar no GitHub Pages

1. Crie um repositório no GitHub.
2. Envie todos os arquivos mantendo a estrutura.
3. Abra Settings → Pages.
4. Em Source, selecione Deploy from a branch.
5. Escolha a branch `main` e a pasta `/root`.
6. Salve e aguarde o endereço do site.

## Estrutura

- `index.html`
- `style.css`
- `app.js`
- `manifest.webmanifest`
- `sw.js`
- `assets/icon-192.svg`
- `assets/icon-512.svg`

## Atenção metodológica

- O app não altera as perguntas do questionário.
- A amostra é por conveniência; por isso, a análise principal é descritiva.
- A correlação de Spearman é exploratória e não demonstra causalidade.
- A classificação das respostas abertas deve ser revisada manualmente.
- A versão final do relatório precisa ser revisada pela orientadora e pela coorientadora.
