import { describe, expect, it } from "vitest";
import {
  advancePage,
  backPage,
  MIN_FIT_FONT,
  flowPages,
  planLayout,
} from "../layout";

/** Palco típico de notebook com a biblioteca aberta. */
const STAGE = { width: 1000, height: 650, lineSpacing: 1.35 };

/** Cifra sintética: pares acorde/letra com a linha mais longa pedida. */
function song(pairs: number, longest = 45): string[] {
  const lines: string[] = [];
  for (let index = 0; index < pairs; index += 1) {
    lines.push(`G${" ".repeat(Math.max(1, longest - 2))}D`);
    lines.push("  letra da música");
  }
  return lines;
}

function automatic(lines: string[]) {
  return planLayout({ lines, ...STAGE, autoFit: true, manualFontSize: 17 });
}

function manual(lines: string[], fontSize: number) {
  return planLayout({
    lines,
    ...STAGE,
    autoFit: false,
    manualFontSize: fontSize,
  });
}

describe("caber na tela é o padrão", () => {
  it("texto curto: uma coluna, fonte grande, uma tela", () => {
    const plan = automatic(song(5, 30));
    expect(plan.columns).toBe(1);
    expect(plan.fontSize).toBe(28);
    expect(plan.pages).toHaveLength(1);
    expect(plan.autoPaginated).toBe(false);
  });

  it("texto médio: o sistema escolhe duas colunas sozinho", () => {
    const plan = automatic(song(30));
    expect(plan.columns).toBe(2);
    expect(plan.fontSize).toBeGreaterThanOrEqual(MIN_FIT_FONT);
    expect(plan.pages).toHaveLength(1);
  });

  it("texto longo: três colunas ainda põem a música numa tela", () => {
    const plan = automatic(song(60, 40));
    expect(plan.columns).toBe(3);
    expect(plan.fontSize).toBe(MIN_FIT_FONT);
    expect(plan.pages).toHaveLength(1);
  });

  it("longo demais para o piso: pagina no piso em vez de encolher calado", () => {
    const lines = song(100);
    const plan = automatic(lines);
    expect(plan.fontSize).toBe(MIN_FIT_FONT);
    expect(plan.pages.length).toBeGreaterThan(1);
    expect(plan.autoPaginated).toBe(true);
    // Nenhuma linha se perde entre as telas.
    expect(plan.pages.flat(2)).toEqual(lines);
  });
});

describe("manual pagina em telas, sem rolar", () => {
  it("fonte manual grande vira várias telas na fonte escolhida", () => {
    const lines = song(30, 30);
    const plan = manual(lines, 28);
    expect(plan.fontSize).toBe(28);
    expect(plan.pages.length).toBeGreaterThan(1);
    expect(plan.autoPaginated).toBe(false);
    expect(plan.pages.flat(2)).toEqual(lines);
  });

  it("fonte manual que cabe continua numa tela, colunas pelo texto", () => {
    const plan = manual(song(30), 16);
    expect(plan.columns).toBe(2);
    expect(plan.pages).toHaveLength(1);
  });

  it("espaço avança, para na última tela e Shift+Espaço volta", () => {
    expect(advancePage(0, 3)).toBe(1);
    expect(advancePage(1, 3)).toBe(2);
    // Última tela: não volta ao início de surpresa tocando ao vivo.
    expect(advancePage(2, 3)).toBe(2);
    expect(advancePage(0, 1)).toBe(0);
    expect(backPage(2)).toBe(1);
    expect(backPage(0)).toBe(0);
  });
});

describe("texto flui enchendo a coluna, sem espalhar o resto", () => {
  // Palco de teste, fonte manual 15px: cabem 32 linhas por coluna e a
  // largura comporta 4 colunas — música grande em fonte manual.
  function plainLines(count: number): string[] {
    return Array.from({ length: count }, (_, index) => `linha ${index + 1}`);
  }

  it("sobraram 5 linhas na última tela: uma coluna só", () => {
    const lines = plainLines(4 * 32 + 5);
    const plan = manual(lines, 15);
    expect(plan.pages).toHaveLength(2);
    // Tela cheia usa o máximo; a última, só o que o resto exige.
    expect(plan.pages[0].map((column) => column.length)).toEqual([
      32, 32, 32, 32,
    ]);
    expect(plan.pages[1]).toHaveLength(1);
    expect(plan.pages[1][0]).toEqual(lines.slice(4 * 32));
    // A barra anuncia o máximo da música, não o da última tela.
    expect(plan.columns).toBe(4);
    expect(plan.pages.flat(2)).toEqual(lines);
  });

  it("sobrou uma coluna e meia: duas colunas, a primeira cheia", () => {
    const lines = plainLines(4 * 32 + 48);
    const plan = manual(lines, 15);
    expect(plan.pages).toHaveLength(2);
    expect(plan.pages[1].map((column) => column.length)).toEqual([32, 16]);
    expect(plan.pages.flat(2)).toEqual(lines);
  });

  it("automático que pagina por não caber legível também não espalha", () => {
    const lines = song(100);
    const plan = automatic(lines);
    expect(plan.autoPaginated).toBe(true);
    const lastPage = plan.pages[plan.pages.length - 1];
    // Resto de uma coluna cheia fica numa coluna, não repartido.
    expect(lastPage).toHaveLength(1);
    expect(plan.pages.flat(2)).toEqual(lines);
  });
});

describe("bloco não quebra entre colunas nem telas", () => {
  it("coluna não termina em acorde com a letra na próxima", () => {
    const lines = [
      "G",
      "  letra um",
      "D",
      "  letra dois",
      "Em",
      "  letra três",
    ];
    const pages = flowPages(lines, 3, 2, 1.35);
    // O corte natural seria após "D"; recua para a letra acompanhar.
    expect(pages[0][0]).toEqual(["G", "  letra um"]);
    expect(pages.flat(2)).toEqual(lines);
    for (const column of pages.flat()) {
      expect(["G", "D", "Em"]).not.toContain(column[column.length - 1]);
    }
  });

  it("título de seção não se separa do bloco", () => {
    const lines = ["linha a", "linha b", "[Refrão]", "G", "  letra", "fim"];
    const pages = flowPages(lines, 3, 2, 1.35);
    expect(pages[0][0]).toEqual(["linha a", "linha b"]);
    expect(pages[0][1][0]).toBe("[Refrão]");
    expect(pages.flat(2)).toEqual(lines);
  });

  it("acorde não fica órfão na virada de tela", () => {
    const lines = ["linha a", "linha b", "linha c", "G", "  letra"];
    const pages = flowPages(lines, 2, 2, 1.35);
    expect(pages).toHaveLength(2);
    expect(pages[1]).toEqual([["G", "  letra"]]);
    expect(pages.flat(2)).toEqual(lines);
  });

  it("branco no fim da cifra não cria tela vazia", () => {
    expect(flowPages(["G", "  letra", "", ""], 10, 4, 1.35)).toEqual([
      [["G", "  letra"]],
    ]);
  });
});

describe("estado herdado não produz palco vazio (bug das 59 telas)", () => {
  it("fonte manual mínima, espaçamento extremo e palco mal medido", () => {
    const lines = Array.from({ length: 59 }, (_, i) =>
      i % 2 === 0 ? "G          D" : `  letra ${i}`,
    );
    const plan = planLayout({
      lines,
      width: 1000,
      height: 24,
      lineSpacing: 99,
      autoFit: false,
      manualFontSize: 1,
    });
    expect(plan.pages.length).toBeLessThan(10);
    expect(plan.pages[0][0].length).toBeGreaterThan(1);
    expect(plan.fontSize).toBeGreaterThanOrEqual(11);
  });

  it("medidas inválidas voltam ao palco típico", () => {
    const lines = ["Artista - Música", "G", "  letra"];
    const plan = planLayout({
      lines,
      width: Number.NaN,
      height: 0,
      lineSpacing: Number.NaN,
      autoFit: false,
      manualFontSize: Number.NaN,
    });
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0][0]).toContain("Artista - Música");
  });

  it("branco no começo não cria primeira tela vazia", () => {
    expect(flowPages(["", "", "G", "  letra"], 10, 4, 1.35)).toEqual([
      [["G", "  letra"]],
    ]);
  });
});
