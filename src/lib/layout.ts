import { isChordLine, isSectionLine } from "./chords";

/**
 * Modelo de leitura do PlayRight:
 * o padrão é a música inteira numa tela só, sem rolar — o sistema
 * escolhe colunas e fonte pela quantidade de texto, ninguém seleciona
 * coluna. Se a fonte manual não couber, a música pagina em telas
 * inteiras e a transição é a barra de espaço, nunca rolagem.
 *
 * Tudo aqui é função pura: linhas + espaço real do palco + ajustes
 * entram, plano de tela sai. Quem mede o palco é o hook; quem desenha
 * é o Stage.
 */

/** Piso de leitura ao vivo: abaixo disso pagina em vez de encolher. */
export const MIN_FIT_FONT = 12;
export const MAX_FONT = 28;
/**
 * Teto de colunas: além de quatro, a coluna fica estreita demais para
 * a linha de acordes típica num notebook e a leitura vira zigue-zague.
 * Na prática a largura costuma barrar antes do teto.
 */
export const MAX_COLUMNS = 4;
/** Respiro entre colunas, o mesmo --space-5 do CSS. */
const COLUMN_GAP = 24;
/** Largura de um caractere monoespaçado, em fração do tamanho da fonte. */
const CHAR_WIDTH = 0.6;

export interface LayoutPlan {
  /** Fonte efetiva que vai para a tela. */
  fontSize: number;
  /**
   * Máximo de colunas numa tela da música, escolhido pelo sistema,
   * nunca pela pessoa. A última tela pode usar menos: só as que o
   * resto do texto exige.
   */
  columns: number;
  /** Páginas, cada uma já dividida em colunas de linhas. */
  pages: string[][][];
  /** Automático que não coube legível numa tela e precisou paginar. */
  autoPaginated: boolean;
}

interface LayoutInput {
  lines: string[];
  /** Largura útil do palco, já sem o respiro lateral. */
  width: number;
  /** Altura útil do palco, já sem o respiro vertical. */
  height: number;
  lineSpacing: number;
  autoFit: boolean;
  /** Fonte escolhida na barra; só manda no manual. */
  manualFontSize: number;
}

/** Linha de seção ocupa a linha mais o respiro acima dela. */
function lineWeight(line: string, lineSpacing: number): number {
  return isSectionLine(line) ? 1 + 0.6 / lineSpacing : 1;
}

function totalWeight(lines: string[], lineSpacing: number): number {
  return lines.reduce((sum, line) => sum + lineWeight(line, lineSpacing), 0);
}

function longestLine(lines: string[]): number {
  return Math.max(1, ...lines.map((line) => line.trimEnd().length));
}

/** Maior fonte que cabe com este número de colunas, sem piso nem teto. */
function fontForColumns(
  lines: string[],
  columns: number,
  width: number,
  height: number,
  lineSpacing: number,
): number {
  const weightPerColumn = totalWeight(lines, lineSpacing) / columns;
  const byHeight = height / (weightPerColumn * lineSpacing);
  const columnWidth = (width - (columns - 1) * COLUMN_GAP) / columns;
  const byWidth = columnWidth / (longestLine(lines) * CHAR_WIDTH);
  return Math.floor(Math.min(byHeight, byWidth));
}

/** Colunas cuja largura comporta a linha mais longa nesta fonte. */
function widthFeasibleColumns(
  lines: string[],
  fontSize: number,
  width: number,
): number {
  const needed = longestLine(lines) * CHAR_WIDTH * fontSize;
  let feasible = 1;
  for (let columns = 2; columns <= MAX_COLUMNS; columns += 1) {
    const columnWidth = (width - (columns - 1) * COLUMN_GAP) / columns;
    if (columnWidth >= needed) feasible = columns;
  }
  return feasible;
}

/**
 * Colunas para uma fonte já decidida (manual, ou piso do automático):
 * a menor quantidade que ainda põe a música numa tela só; se nenhuma
 * põe, a maior que a largura comporta, e o resto pagina.
 */
function columnsForFont(
  lines: string[],
  fontSize: number,
  width: number,
  height: number,
  lineSpacing: number,
): number {
  const feasible = widthFeasibleColumns(lines, fontSize, width);
  const capacityPerColumn = Math.max(
    MIN_LINES_PER_COLUMN,
    Math.floor(height / (fontSize * lineSpacing)),
  );
  const weight = totalWeight(lines, lineSpacing);
  for (let columns = 1; columns <= feasible; columns += 1) {
    if (weight / columns <= capacityPerColumn) return columns;
  }
  return feasible;
}

/**
 * O texto corrido flui enchendo a altura da coluna antes de abrir a
 * próxima, tela a tela: nada de
 * equilibrar o resto pelas colunas da tela anterior — se sobraram
 * cinco linhas na última tela, é uma coluna só; se sobrou uma coluna
 * e meia, são duas, com a primeira cheia. O número de colunas de cada
 * tela é o que o resto daquela tela exige, até o máximo que a largura
 * comporta. Coluna não termina em linha de acordes com a letra na
 * próxima, nem em título de seção separado do bloco: o corte recua,
 * inclusive na virada de tela. Linha em branco no fim da cifra não
 * cria tela vazia.
 */
/** Capacidade mínima: medição quebrada não vira uma linha por tela. */
export const MIN_LINES_PER_COLUMN = 6;

export function flowPages(
  lines: string[],
  capacityPerColumn: number,
  maxColumns: number,
  lineSpacing: number,
): string[][][] {
  const trimmed = [...lines];
  while (trimmed.length > 0 && trimmed[trimmed.length - 1].trim() === "") {
    trimmed.pop();
  }
  // Linha em branco no começo também não cria primeira tela vazia.
  while (trimmed.length > 0 && trimmed[0].trim() === "") trimmed.shift();
  if (trimmed.length === 0) return [[[]]];

  const capacity = Math.max(1, capacityPerColumn);
  const columns: string[][] = [];
  let start = 0;
  while (start < trimmed.length) {
    let end = start;
    let weight = 0;
    while (end < trimmed.length) {
      const next = lineWeight(trimmed[end], lineSpacing);
      if (end > start && weight + next > capacity) break;
      weight += next;
      end += 1;
    }
    // Recua o corte enquanto a última linha da coluna pedir a seguinte.
    while (
      end - start > 1 &&
      end < trimmed.length &&
      (isChordLine(trimmed[end - 1]) || isSectionLine(trimmed[end - 1]))
    ) {
      end -= 1;
    }
    columns.push(trimmed.slice(start, end));
    start = end;
  }

  const pages: string[][][] = [];
  for (let index = 0; index < columns.length; index += maxColumns) {
    pages.push(columns.slice(index, index + maxColumns));
  }
  return pages;
}

/**
 * Espaço avança e para na última tela: voltar ao início sem avisar,
 * tocando ao vivo, é surpresa. Quem quer voltar usa Shift+Espaço.
 */
export function advancePage(page: number, pageCount: number): number {
  return Math.min(page + 1, Math.max(0, pageCount - 1));
}

export function backPage(page: number): number {
  return Math.max(page - 1, 0);
}

/** Plano completo da tela: fonte, colunas e páginas já divididas. */
export function planLayout(input: LayoutInput): LayoutPlan {
  const { lines, autoFit } = input;
  // Estado salvo ou medição fora de faixa não produz palco vazio:
  // número inválido ou palco implausivelmente pequeno volta ao
  // tamanho de notebook típico, e fonte/espaçamento são saneados
  // aqui também, não só na leitura do armazenamento.
  const width =
    Number.isFinite(input.width) && input.width >= 240 ? input.width : 1000;
  const height =
    Number.isFinite(input.height) && input.height >= 160 ? input.height : 650;
  const lineSpacing = Number.isFinite(input.lineSpacing)
    ? Math.min(1.8, Math.max(1.05, input.lineSpacing))
    : 1.35;
  const manualFontSize = Number.isFinite(input.manualFontSize)
    ? Math.min(MAX_FONT, Math.max(11, input.manualFontSize))
    : 17;

  let fontSize: number;
  let maxColumns: number;
  let autoPaginated = false;

  if (autoFit) {
    // A maior fonte legível que põe a música inteira numa tela;
    // empate fica com menos colunas, leitura mais simples.
    let bestFont = -Infinity;
    let bestColumns = 1;
    for (let candidate = 1; candidate <= MAX_COLUMNS; candidate += 1) {
      const font = Math.min(
        MAX_FONT,
        fontForColumns(lines, candidate, width, height, lineSpacing),
      );
      if (font > bestFont) {
        bestFont = font;
        bestColumns = candidate;
      }
    }
    if (bestFont >= MIN_FIT_FONT) {
      fontSize = bestFont;
      maxColumns = bestColumns;
    } else {
      // Nem no piso coube: mantém o piso e pagina, avisando na tela.
      fontSize = MIN_FIT_FONT;
      maxColumns = columnsForFont(lines, fontSize, width, height, lineSpacing);
      autoPaginated = true;
    }
  } else {
    fontSize = manualFontSize;
    maxColumns = columnsForFont(lines, fontSize, width, height, lineSpacing);
  }

  const capacityPerColumn = Math.max(
    MIN_LINES_PER_COLUMN,
    Math.floor(height / (fontSize * lineSpacing)),
  );
  const pages = flowPages(lines, capacityPerColumn, maxColumns, lineSpacing);
  if (pages.length === 1) autoPaginated = false;
  // A barra anuncia o máximo que uma tela usa; a última pode usar menos.
  const columns = Math.max(1, ...pages.map((page) => page.length));

  return { fontSize, columns, pages, autoPaginated };
}
