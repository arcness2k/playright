import { describe, expect, it } from "vitest";
import { clampTone, describeTone, keyContext } from "../chords";
import { splitColumns } from "../columns";
import {
  applyManualFontSize,
  DEFAULT_SETTINGS,
  findExistingSong,
  sanitizeSettings,
  sanitizeSongs,
  type Song,
} from "../songs";

describe("contexto do tom", () => {
  const text = "Artista - Música\nTom: G\n\nG  D\n  Letra";

  it("mostra original, tom que soa e forma da mão com capo", () => {
    expect(keyContext(text, 2, 2)).toEqual({
      original: "G",
      current: "A",
      shape: "G",
    });
    expect(keyContext(text, 0, 0)).toEqual({
      original: "G",
      current: "G",
      shape: "G",
    });
    expect(keyContext(text, -2, 3)).toEqual({
      original: "G",
      current: "F",
      shape: "D",
    });
  });

  it("não inventa tom quando a cifra não declara", () => {
    expect(keyContext("G  D\n  Letra", 2, 1)).toEqual({
      original: null,
      current: null,
      shape: null,
    });
  });

  it("descreve a transposição em frase, não código", () => {
    expect(describeTone(0)).toBe("tom original da cifra");
    expect(describeTone(1)).toBe("1 semitom acima do original");
    expect(describeTone(2)).toBe("2 semitons acima do original");
    expect(describeTone(-3)).toBe("3 semitons abaixo do original");
  });

  it("limita a transposição dos controles", () => {
    expect(clampTone(37)).toBe(11);
    expect(clampTone(-37)).toBe(-11);
    expect(clampTone(2)).toBe(2);
  });
});

describe("colunas sem quebrar o bloco", () => {
  it("não deixa acorde órfão no fim da coluna", () => {
    const lines = [
      "G",
      "  letra um",
      "D",
      "  letra dois",
      "Em",
      "  letra três",
    ];
    const columns = splitColumns(lines, 2);
    expect(columns).toHaveLength(2);
    // O corte natural seria após "D"; recua para a letra acompanhar.
    expect(columns[0]).toEqual(["G", "  letra um"]);
    expect(columns.flat()).toEqual(lines);
  });

  it("não descola o título da seção do bloco", () => {
    const lines = ["linha a", "linha b", "[Refrão]", "G", "  letra", "fim"];
    const columns = splitColumns(lines, 2);
    expect(columns[0]).toEqual(["linha a", "linha b"]);
    expect(columns[1][0]).toBe("[Refrão]");
    expect(columns.flat()).toEqual(lines);
  });

  it("uma coluna devolve tudo; nenhuma linha se perde", () => {
    const lines = ["a", "b", "c"];
    expect(splitColumns(lines, 1)).toEqual([lines]);
    expect(splitColumns(lines, 3).flat()).toEqual(lines);
    expect(splitColumns([], 2).flat()).toEqual([]);
  });
});

describe("biblioteca saneada e sem cópia", () => {
  const song: Song = {
    id: "1",
    title: "Música",
    artist: "Artista",
    text: "Artista - Música\nTom: G\n\nG\n  Letra",
    tone: 2,
    capo: 2,
    updatedAt: 1,
  };

  it("descarta registro sem texto e saneia campos quebrados", () => {
    const result = sanitizeSongs([
      song,
      { id: "2", text: "   " },
      "lixo",
      null,
      { text: "G\n  Letra", tone: "alto", capo: 99 },
    ]);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(song);
    expect(result[1].tone).toBe(0);
    expect(result[1].capo).toBe(11);
    expect(result[1].title).toBe("Sem título");
    expect(sanitizeSongs("não é lista")).toEqual([]);
  });

  it("saneia ajustes fora da faixa ou de tema inexistente", () => {
    expect(
      sanitizeSettings({
        theme: "neon",
        // Ajuste antigo com colunas manuais: ignorado, sem quebrar o resto.
        columns: 9,
        fontSize: 99,
        lineSpacing: 0.5,
        autoFit: false,
      }),
    ).toEqual({
      theme: DEFAULT_SETTINGS.theme,
      fontSize: 28,
      lineSpacing: 1.05,
      // Quem tinha manual continua manual na migração.
      autoFit: false,
    });
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("mexer na barra de fonte assume o manual e desliga o caber na tela", () => {
    const automatic = { ...DEFAULT_SETTINGS, fontSize: 17, autoFit: true };
    expect(applyManualFontSize(automatic, 22)).toEqual({
      ...automatic,
      fontSize: 22,
      autoFit: false,
    });
    // Fora da faixa da barra, limita em vez de guardar tamanho impossível.
    expect(applyManualFontSize(automatic, 99).fontSize).toBe(28);
    expect(applyManualFontSize(automatic, 4).fontSize).toBe(11);
    // O resto dos ajustes não é tocado.
    expect(applyManualFontSize(automatic, 20).theme).toBe(automatic.theme);
  });

  it("acha a mesma cifra importada de novo, ignorando bordas e CRLF", () => {
    expect(
      findExistingSong([song], `\r\n${song.text.replace(/\n/g, "\r\n")}\n`),
    ).toBe(song);
    expect(findExistingSong([song], "Outra cifra")).toBeNull();
  });
});
