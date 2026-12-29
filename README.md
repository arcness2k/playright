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
  navegador (localStorage) com busca, lembrando de cada música o tom, o
  capo e como ela aparece (fonte, espaçamento e caber na tela). Ajustar
  uma música não muda as outras: preparar com antecedência é abrir cada
  uma, deixar do seu jeito e pronto, sem botão de salvar. Só o tema é
  global, porque ele é do ambiente, não da música. Reabrir o app cai na
  última música aberta, e importar a mesma cifra de novo abre a salva em
  vez de criar cópia.
- Lateral recolhível: o botão « (ou `Ctrl+B`) encolhe a biblioteca
  para um trilho fino só com os números do setlist — 1, 2, 3, 4 na
  sequência, o atual destacado, clicável para trocar de música. No
  modo palco o trilho fica visível justamente para isso, sem sair do
  palco; expandir a partir dele volta à lateral completa. Fora do
  palco, recolher é escolha lembrada ao reabrir. Adicionar cifra
  (abrir `.txt` ou colar texto) mora recolhido no menu "Adicionar
  cifra", porque é tarefa de preparação; a cifra de exemplo só
  aparece com a biblioteca vazia.
- Setlist do dia: marque com ☆ as músicas do culto, na ordem de tocar,
  reordene com ↑/↓, tire com × e limpe para o próximo culto — limpar não
  apaga música da biblioteca, e apagar uma música tira ela do setlist. O
  setlist fica salvo ao fechar e reabrir. Tocando, `PageDown`/`PageUp`
  trocam de música já na configuração lembrada de cada uma, com indicador
  no canto ("Setlist 2 de 4 · próxima: …"). Espaço só vira tela, nunca
  troca de música: avançar sem querer no meio do culto não acontece.
- Caber na tela é o padrão: a música inteira numa tela só, sem rolar,
  com colunas e fonte escolhidas pelo sistema a partir da quantidade de
  texto — ninguém seleciona coluna. O texto flui enchendo a altura da
  coluna antes de abrir a próxima: se sobrarem poucas linhas na última
  tela, elas ficam numa coluna só, não espalhadas. Acorde nunca fica
  órfão no fim da coluna ou da tela. Se a fonte manual não couber, a
  música pagina em telas inteiras e a transição é a barra de espaço
  (Shift+Espaço volta),
  com indicador de tela no canto. Fonte monoespaçada, acorde como única
  cor viva da tela, e o canto mostra o tom que soa e a forma da mão com
  o capo ("soando em A, forma de G com capo na 2ª casa"), não código.
- Transposição de tom reconhecendo acordes (`E7M`, `F#m7`, `E/G#`, `B4`,
  `sus`, `dim`, `add` etc.) sem transpor palavras da letra. Capotraste
  mostra as formas a tocar com o capo na casa escolhida.
- Temas: Escuro, Alto contraste, Claro e Azul clássico (fundo azul, letra
  branca, acordes amarelos, como no visualizador original).
- Controles de tom, capo, tamanho e espaçamento da fonte, modo palco,
  tela cheia, edição do texto e download do `.txt` já transposto.
  Arrastar a barra de fonte assume o manual na hora; religar "Caber na
  tela" volta ao automático.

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
| `Espaço`     | Próxima tela                            |
| `Shift+Espaço` | Tela anterior                         |
| `PageDown`   | Próxima música do setlist               |
| `PageUp`     | Música anterior do setlist              |
| `Ctrl+B`     | Recolher/expandir a biblioteca          |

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
