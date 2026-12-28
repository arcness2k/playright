# PlayRight

Visualizador de cifras para notebook: a música inteira em colunas lado a
lado, sem rolar, com transposição de tom e capotraste em um toque.

É uma recriação melhorada de um visualizador de cifras em Java para desktop
(`Cifras_Viewer.jar`), que abria arquivos `.txt`, exibia a cifra em tela
cheia com acordes destacados e transpunha o tom pelo teclado. O PlayRight
mantém essa ideia e os mesmos atalhos, adicionando temas com fundo escuro e
alto contraste, biblioteca de músicas salvas e controles visíveis.

## O que faz

- Abre arquivo `.txt` de cifra ou texto colado; biblioteca salva no
  navegador (localStorage) com busca, lembrando tom e capo de cada música.
  Reabrir o app cai na última música aberta, e importar a mesma cifra de
  novo abre a salva em vez de criar cópia.
- Música inteira em 1, 2 ou 3 colunas sem separar acorde da letra na
  quebra de coluna, fonte monoespaçada e acorde como única cor viva da
  tela. O canto mostra o tom que soa e a forma da mão com o capo
  ("soando em A, forma de G com capo na 2ª casa"), não código.
- Transposição de tom reconhecendo acordes (`E7M`, `F#m7`, `E/G#`, `B4`,
  `sus`, `dim`, `add` etc.) sem transpor palavras da letra. Capotraste
  mostra as formas a tocar com o capo na casa escolhida.
- Temas: Escuro, Alto contraste, Claro e Azul clássico (fundo azul, letra
  branca, acordes amarelos, como no visualizador original).
- Controles de tom, capo, colunas, tamanho e espaçamento da fonte, ajuste
  automático para caber a música inteira na tela, modo palco, tela cheia,
  edição do texto e download do `.txt` já transposto.

## Como rodar

Requer Node.js instalado.

```bash
npm install
npm run dev
```

Depois abra o endereço que o Vite mostrar (normalmente
`http://localhost:5173`) no navegador do notebook.

Outros comandos:

```bash
npm test     # testes da lógica de acordes/transposição
npm run lint # ESLint
npm run build
```

## Atalhos

| Atalho       | Ação                                    |
| ------------ | --------------------------------------- |
| `Ctrl+K`     | Subir o tom                             |
| `Ctrl+J`     | Descer o tom                            |
| `Alt+K`      | Subir o capotraste                      |
| `Alt+J`      | Descer o capotraste                     |
| `Ctrl+O`     | Abrir arquivo `.txt`                    |
| `Ctrl+Alt+O` | Reabrir o último arquivo aberto         |
| `Ctrl+G`     | Buscar a cifra no Google                |
| `Ctrl+P`     | Buscar a música no YouTube              |
| `Espaço`     | Avançar a tela                          |

## Formato da cifra

Texto puro, como nas cifras copiadas da internet: linha de acordes acima da
linha da letra, seções entre colchetes e, opcionalmente, a linha
`Tom: E` para o app mostrar o tom atual ao transpor.

```
Artista - Música
Tom: G

[Intro] G  D/F#  Em  C

G                    D/F#
  Caminho pela estrada
```
