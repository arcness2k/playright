import { isChordLine, isSectionLine } from "./chords";

/**
 * Divide as linhas em colunas equilibradas sem separar o que se lê junto:
 * linha de acordes nunca fica órfã no fim da coluna com a letra na próxima,
 * e título de seção não se descola do bloco que ele anuncia. Quando o corte
 * cairia num desses pontos, ele recua uma linha (a coluna fica um pouco
 * mais curta, nunca vazia).
 */
export function splitColumns(lines: string[], columns: number): string[][] {
  if (columns <= 1) return [lines];
  const result: string[][] = [];
  let start = 0;
  for (let column = 0; column < columns; column += 1) {
    const remainingColumns = columns - column;
    const remainingLines = lines.length - start;
    if (column === columns - 1) {
      result.push(lines.slice(start));
      break;
    }
    let end = start + Math.ceil(remainingLines / remainingColumns);
    // Recua o corte enquanto a última linha da coluna pedir a seguinte.
    while (
      end - start > 1 &&
      end < lines.length &&
      (isChordLine(lines[end - 1]) || isSectionLine(lines[end - 1]))
    ) {
      end -= 1;
    }
    result.push(lines.slice(start, end));
    start = end;
  }
  return result;
}
