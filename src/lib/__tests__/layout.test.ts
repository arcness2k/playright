import { describe, expect, it } from "vitest";
import {
  advancePage,
  backPage,
  MIN_FIT_FONT,
  paginate,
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

describe("bloco não quebra entre telas", () => {
  it("página não termina em acorde com a letra na próxima", () => {
    const lines = [
      "G",
      "  letra um",
      "D",
      "  letra dois",
      "Em",
      "  letra três",
    ];
    const pages = paginate(lines, 3, 1.35);
    // O corte natural seria após "D"; recua para a letra acompanhar.
    expect(pages[0]).toEqual(["G", "  letra um"]);
    expect(pages.flat()).toEqual(lines);
    for (const page of pages) {
      expect(["G", "D", "Em"]).not.toContain(page[page.length - 1]);
    }
  });

  it("título de seção não se separa do bloco na virada de tela", () => {
    const lines = ["linha a", "linha b", "[Refrão]", "G", "  letra", "fim"];
    const pages = paginate(lines, 3, 1.35);
    expect(pages[0]).toEqual(["linha a", "linha b"]);
    expect(pages[1][0]).toBe("[Refrão]");
    expect(pages.flat()).toEqual(lines);
  });

  it("branco no fim da cifra não cria tela vazia", () => {
    expect(paginate(["G", "  letra", "", ""], 10, 1.35)).toEqual([
      ["G", "  letra"],
    ]);
  });
});
