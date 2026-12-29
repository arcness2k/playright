import { describe, expect, it } from "vitest";
import {
  clampTone,
  compactToneLabel,
  describeTone,
  keyContext,
} from "../chords";
import {
  applyManualFontSize,
  DEFAULT_DISPLAY,
  DEFAULT_SETTINGS,
  findExistingSong,
  legacyDisplayFromSettings,
  sanitizeSettings,
  sanitizeSongs,
  updateSong,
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

  it("canto do palco é compacto: nota, forma ou deslocamento, nunca frase", () => {
    // Com Tom: declarado, a nota que soa e a forma da mão.
    expect(compactToneLabel(keyContext(text, 0, 0), 0, 0)).toEqual({
      primary: "G",
      primaryIsNote: true,
      secondary: "sem capo",
    });
    expect(compactToneLabel(keyContext(text, 2, 2), 2, 2)).toEqual({
      primary: "A",
      primaryIsNote: true,
      secondary: "capo 2 · forma de G",
    });
    // Sem Tom: declarado, nada de frase em tamanho de nota:
    // "original" pequeno, ou o deslocamento curto.
    const semTom = keyContext("G  D\n  Letra", 0, 0);
    expect(compactToneLabel(semTom, 0, 0)).toEqual({
      primary: "original",
      primaryIsNote: false,
      secondary: "sem capo",
    });
    expect(compactToneLabel(semTom, 0, 3).secondary).toBe("capo 3");
    expect(compactToneLabel(keyContext("G  D\n  Letra", 2, 1), 2, 1)).toEqual({
      primary: "+2",
      primaryIsNote: true,
      secondary: "capo 1",
    });
    expect(
      compactToneLabel(keyContext("G  D\n  Letra", -3, 0), -3, 0).primary,
    ).toBe("-3");
  });

  it("limita a transposição dos controles", () => {
    expect(clampTone(37)).toBe(11);
    expect(clampTone(-37)).toBe(-11);
    expect(clampTone(2)).toBe(2);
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
    display: { fontSize: 15, lineSpacing: 1.2, autoFit: false },
    folderPath: null,
    folderMissing: false,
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

  it("tema é global; tema inexistente volta ao padrão", () => {
    expect(sanitizeSettings({ theme: "neon" })).toEqual({
      theme: DEFAULT_SETTINGS.theme,
    });
    expect(sanitizeSettings({ theme: "claro" })).toEqual({ theme: "claro" });
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("música antiga herda a configuração global que valia para todas", () => {
    const legacy = legacyDisplayFromSettings({
      theme: "escuro",
      columns: 9,
      fontSize: 99,
      lineSpacing: 0.5,
      autoFit: false,
    });
    // Fora da faixa saneia; quem tinha manual continua manual.
    expect(legacy).toEqual({ fontSize: 28, lineSpacing: 1.05, autoFit: false });

    const old = { id: "velha", title: "Velha", text: "G\n  Letra", tone: 1 };
    const [migrated] = sanitizeSongs([old], legacy);
    expect(migrated.display).toEqual(legacy);
    expect(migrated.tone).toBe(1);

    // Sem configuração antiga, herda o padrão (caber na tela).
    expect(sanitizeSongs([old])[0].display).toEqual(DEFAULT_DISPLAY);
    // Música que já tem a sua não é sobrescrita pela herança.
    expect(sanitizeSongs([song], legacy)[0].display).toEqual(song.display);
  });

  it("configuração de uma música não vaza para outra", () => {
    const other: Song = {
      ...song,
      id: "2",
      title: "Outra",
      display: { fontSize: 20, lineSpacing: 1.5, autoFit: true },
    };
    const prepared = updateSong([song, other], "1", {
      display: applyManualFontSize(song.display, 24),
      tone: 3,
      capo: 1,
    });
    expect(prepared[0].display).toEqual({
      fontSize: 24,
      lineSpacing: 1.2,
      autoFit: false,
    });
    // A outra volta intacta, mesma referência: nada vazou.
    expect(prepared[1]).toBe(other);
    // Voltar à primeira restaura exatamente como foi deixada.
    const back = updateSong(prepared, "2", { tone: -1 });
    expect(back[0].display.fontSize).toBe(24);
    expect(back[0].tone).toBe(3);
  });

  it("mexer na barra de fonte assume o manual e desliga o caber na tela", () => {
    const automatic = { ...DEFAULT_DISPLAY, fontSize: 17, autoFit: true };
    expect(applyManualFontSize(automatic, 22)).toEqual({
      ...automatic,
      fontSize: 22,
      autoFit: false,
    });
    // Fora da faixa da barra, limita em vez de guardar tamanho impossível.
    expect(applyManualFontSize(automatic, 99).fontSize).toBe(28);
    expect(applyManualFontSize(automatic, 4).fontSize).toBe(11);
    // O resto da exibição da música não é tocado.
    expect(applyManualFontSize(automatic, 20).lineSpacing).toBe(
      automatic.lineSpacing,
    );
  });

  it("acha a mesma cifra importada de novo, ignorando bordas e CRLF", () => {
    expect(
      findExistingSong([song], `\r\n${song.text.replace(/\n/g, "\r\n")}\n`),
    ).toBe(song);
    expect(findExistingSong([song], "Outra cifra")).toBeNull();
  });
});
