# PlayRight

Visualizador de cifras para notebook: a música inteira em colunas lado a
lado, sem rolar, com transposição de tom e capotraste em um toque.

É uma recriação melhorada de um visualizador de cifras em Java para desktop
(`Cifras_Viewer.jar`), que abria arquivos `.txt`, exibia a cifra em tela
cheia com acordes destacados e transpunha o tom pelo teclado. O PlayRight
mantém essa ideia e os mesmos atalhos, adicionando temas com fundo escuro e
alto contraste, biblioteca de músicas salvas e controles visíveis.

## Distribuição: instalador cru

O PlayRight é feito para ser repassado a outras pessoas, e o
instalador vem cru: nenhum dado de quem criou vai embutido — nenhuma
música, setlist, pasta, tema ou preferência. Na primeira abertura, o
app pede a pasta de cifras da pessoa (com saída honesta para começar
sem pasta e abrir ou colar uma cifra de cada vez); escolhida a pasta,
cai direto na biblioteca povoada, sem tour. Pasta sem nenhum `.txt`
é dita como está, com opção de escolher outra. Quem já usa nunca vê
essa tela, e quem pulou a pasta não é perseguido a cada abertura.
Tudo o que a pessoa configura fica na máquina dela. Para testar como
outra pessoa, "Recomeçar do zero…" no rodapé da biblioteca apaga
biblioteca, setlist, vínculo com a pasta e preferências — os
arquivos `.txt` da pasta não são tocados — e volta à primeira
abertura. Padrões de fábrica: tema escuro, caber na tela ligado,
lateral expandida.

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
  palco, recolher é escolha lembrada ao reabrir. A lateral é
  preparação enxuta: pasta numa linha de status, setlist compacto e
  recolhível, biblioteca com busca fixa e rolagem própria, rodapé
  discreto com versão e backup. Adicionar cifra (abrir `.txt`, colar
  texto ou vincular pasta) mora no botão + do cabeçalho da
  biblioteca; a cifra de exemplo só aparece com a biblioteca vazia.
  A barra superior é uma linha só — tom e capo mandando, aparência
  recolhida no botão Aa, ações em ícone — e nunca empurra a cifra.
- Primeira abertura guiada e curta, como descrito acima; depois dela,
  o convite para vincular a pasta mora no estado vazio e no botão +
  da biblioteca, sem perseguir ninguém.
- Pasta de cifras vinculada (Chrome/Edge): no botão + da biblioteca →
  "Vincular pasta de cifras", escolha a pasta uma vez e ela alimenta a
  biblioteca sozinha — salve um `.txt` nela (subpastas entram) e, ao
  voltar para a aba, a música já está lá. Arquivo editado atualiza a
  música no lugar, guardando tom, capo, fonte e posição no setlist;
  renomear o arquivo reaproveita a mesma música; apagar o arquivo não
  apaga a música, ela fica marcada "fora da pasta"; apagar da
  biblioteca não ressuscita na leitura seguinte. A leitura é resiliente
  por entrada: subpasta sem acesso, link quebrado ou arquivo travado é
  ignorado e contado, e o resto da pasta entra; só falha total se a
  própria pasta for ilegível, e aí a tela diz o motivo. O app só lê a
  pasta, nunca escreve nela. Limites do navegador, sem disfarce: não há vigia
  de pasta, então a releitura acontece ao abrir, ao voltar o foco e no
  setinha circular ↻ ao lado da linha da pasta (girando enquanto lê);
  ao reabrir o navegador a permissão pode pedir um clique em
  "Reconectar". Detalhes, ignorados, trocar e desvincular moram no
  menu ⋯ da linha da pasta. Firefox/Safari não têm
  vínculo contínuo: neles, "Importar pasta de cifras" importa de uma
  vez, com a mesma reconciliação (importar de novo atualiza, não
  duplica). O acesso à pasta mora atrás de uma interface própria
  (`src/lib/folderSource.ts`), com o navegador como adaptador
  (`src/lib/folderAccess.ts`): quando o PlayRight virar um `.exe`
  instalável rodando direto na máquina, troca-se só o adaptador por
  leitura nativa com vigia de verdade — reconciliação, biblioteca e
  setlist sobrevivem intactos.
- Setlist do dia: marque com ☆ as músicas da apresentação, na ordem de tocar,
  reordene arrastando a música para a posição (a prévia mostra os números já
  no lugar novo; no teclado, Alt+↑/↓ na música focada), tire com × e limpe
  para a próxima apresentação — limpar não
  apaga música da biblioteca, e apagar uma música tira ela do setlist. O
  setlist fica salvo ao fechar e reabrir. Tocando, `PageDown`/`PageUp`
  trocam de música já na configuração lembrada de cada uma, com indicador
  no canto ("Setlist 2 de 4 · próxima: …"). Espaço só vira tela, nunca
  troca de música: avançar sem querer no meio da apresentação não acontece.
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

## Privacidade, backup e pendências de distribuição

Versão atual: 0.9.0 (também visível no rodapé da biblioteca).

Privacidade, sem letra miúda: cifras, setlist, preparações e
preferências ficam neste computador (armazenamento do navegador,
hoje; arquivo local, no futuro instalador). Nada é enviado para
servidor do PlayRight, porque não há servidor. A única saída para a
internet é a busca que a pessoa pedir com `Ctrl+G`/`Ctrl+P`, que abre
Google/YouTube com artista e título da música aberta. A pasta de
cifras é só lida, nunca escrita.

Backup: no menu ⋯ do rodapé da lateral dá para exportar um arquivo com
biblioteca, preparações (tom, capo, fonte), setlist, tema e arquivos
ignorados, e importar de volta mesclando sem apagar nada ou
substituindo tudo com confirmação. Se o armazenamento do computador
falhar, o app avisa na tela e oferece exportar na hora — guardar
nunca falha em silêncio. Dado guardado corrompido vai para quarentena
antes de qualquer sobrescrita, com aviso, em vez de sumir.

Pendências nomeadas antes de distribuir para outras pessoas (não
inventadas aqui): escolher a licença do código e definir um canal de
contato/suporte de quem distribui. Sem isso, repassar o instalador é
decisão de quem criou, não do app.
