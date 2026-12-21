import { describe, expect, it } from "vitest";
import {
  declaredKey,
  isChord,
  isChordLine,
  transposeChord,
  transposeLine,
  transposeText,
} from "../chords";

describe("reconhecimento de acordes", () => {
  it("reconhece acordes comuns de cifra brasileira", () => {
    for (const chord of [
      "E",
      "E7M",
      "F#m7",
      "E/G#",
      "B4",
      "A2",
      "C#m7(b5)",
      "G/B",
      "Dsus4",
      "Aadd9",
      "Bdim7",
      "Bb7M",
      "Fmaj7",
      "E7(9)",
    ]) {
      expect(isChord(chord), chord).toBe(true);
    }
  });

  it("não confunde palavras da letra com acordes", () => {
    for (const word of [
      "Deus",
      "Amor",
      "Céu",
      "Fé",
      "Graça",
      "Eterno",
      "Alegria",
    ]) {
      expect(isChord(word), word).toBe(false);
    }
  });

  it("identifica linha de acordes e rejeita linha de letra", () => {
    expect(isChordLine("[Intro] F#m  A2  E  B2  A2")).toBe(true);
    expect(isChordLine("E               E7M")).toBe(true);
    expect(isChordLine("E a essência és Tu")).toBe(false);
    expect(isChordLine("Quando a música esmorece")).toBe(false);
    expect(isChordLine("[Refrão]")).toBe(false);
    expect(isChordLine("")).toBe(false);
  });
});

describe("transposição", () => {
  it("transpõe fundamental, qualidade e baixo", () => {
    expect(transposeChord("E7M", 2)).toBe("F#7M");
    expect(transposeChord("F#m7", 2)).toBe("G#m7");
    expect(transposeChord("E/G#", 2)).toBe("F#/A#");
    expect(transposeChord("B4", -2)).toBe("A4");
    expect(transposeChord("A2", 1)).toBe("A#2");
    expect(transposeChord("C#m7(b5)", 3)).toBe("Em7(b5)");
  });

  it("preserva bemóis quando o acorde original os usa", () => {
    expect(transposeChord("Bb7M", 2)).toBe("C7M");
    expect(transposeChord("Eb", 2)).toBe("F");
    expect(transposeChord("Bb/D", -2)).toBe("Ab/C");
  });

  it("volta ao original após 12 semitons e com zero", () => {
    expect(transposeChord("F#m7", 12)).toBe("F#m7");
    expect(transposeChord("F#m7", 0)).toBe("F#m7");
  });

  it("transpõe a linha mantendo as colunas dos acordes", () => {
    const line = "E               E7M";
    const transposed = transposeLine(line, 2);
    expect(transposed.startsWith("F#")).toBe(true);
    expect(transposed.indexOf("F#7M")).toBe(line.indexOf("E7M"));
  });

  it("não transpõe linha de letra", () => {
    const lyric = "E a essência és Tu, Jesus";
    expect(transposeLine(lyric, 5)).toBe(lyric);
  });

  it("transpõe a cifra inteira e a linha de tom", () => {
    const text = [
      "Artista - Música",
      "Tom: E",
      "",
      "[Intro] F#m A2 E",
      "E               E7M",
      "Quando a música esmorece",
    ].join("\n");
    const transposed = transposeText(text, 2);
    expect(transposed).toContain("Tom: F#");
    expect(transposed).toContain("[Intro] G#m B2 F#");
    expect(transposed).toContain("Quando a música esmorece");
    expect(declaredKey(text, 2)).toBe("F#");
    expect(declaredKey("sem tom declarado", 2)).toBeNull();
  });
});
