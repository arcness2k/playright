import { describe, expect, it } from "vitest";
import {
  detectExistingConfig,
  folderChoiceCompletesFirstRun,
  sanitizeFirstRunStored,
  shouldShowFirstRun,
  type StoredConfigSnapshot,
} from "../firstRun";

const cru = {
  stored: null,
  songCount: 0,
  hasFolder: false,
  hasConfig: false,
} as const;

describe("primeira abertura de sistema cru", () => {
  it("instalação crua, sem nada, mostra a tela", () => {
    expect(shouldShowFirstRun(cru)).toBe(true);
  });

  it("quem já tem biblioteca não vê a tela", () => {
    expect(shouldShowFirstRun({ ...cru, songCount: 12 })).toBe(false);
  });

  it("quem já tem pasta vinculada não vê a tela", () => {
    expect(shouldShowFirstRun({ ...cru, hasFolder: true })).toBe(false);
  });

  it("quem já ajustou configuração não vê a tela", () => {
    expect(shouldShowFirstRun({ ...cru, hasConfig: true })).toBe(false);
  });

  it("quem pulou a pasta concluiu e não é perseguido", () => {
    expect(shouldShowFirstRun({ ...cru, stored: "done" })).toBe(false);
  });

  it("recomeçar do zero volta ao cru e mostra a tela de novo", () => {
    // Depois do recomeço: biblioteca vazia, sem pasta, padrões de
    // fábrica gravados sozinhos e o marcador pendente.
    expect(shouldShowFirstRun({ ...cru, stored: "pending" })).toBe(true);
  });

  it("pasta sem nenhum .txt não conclui como sucesso", () => {
    expect(folderChoiceCompletesFirstRun(0)).toBe(false);
    expect(folderChoiceCompletesFirstRun(1)).toBe(true);
    expect(folderChoiceCompletesFirstRun(40)).toBe(true);
  });

  it("estado guardado é saneado: só true/false têm significado", () => {
    expect(sanitizeFirstRunStored(true)).toBe("done");
    expect(sanitizeFirstRunStored(false)).toBe("pending");
    expect(sanitizeFirstRunStored("sim")).toBeNull();
    expect(sanitizeFirstRunStored(undefined)).toBeNull();
    expect(sanitizeFirstRunStored({ done: true })).toBeNull();
  });
});

const semConfig: StoredConfigSnapshot = {
  settingsRaw: null,
  sidebarRaw: null,
  setlistRaw: null,
  lastSongId: null,
  ignoredPathsRaw: null,
};

describe("configuração existente de verdade", () => {
  it("instalação crua não tem configuração", () => {
    expect(detectExistingConfig(semConfig)).toBe(false);
  });

  it("padrão de fábrica gravado sozinho não é configuração", () => {
    expect(
      detectExistingConfig({
        ...semConfig,
        settingsRaw: JSON.stringify({ theme: "escuro" }),
        sidebarRaw: "false",
        setlistRaw: "[]",
        ignoredPathsRaw: "[]",
      }),
    ).toBe(false);
  });

  it("tema trocado denuncia quem já usa", () => {
    expect(
      detectExistingConfig({
        ...semConfig,
        settingsRaw: JSON.stringify({ theme: "claro" }),
      }),
    ).toBe(true);
  });

  it("exibição global antiga fora do padrão denuncia quem já usa", () => {
    expect(
      detectExistingConfig({
        ...semConfig,
        settingsRaw: JSON.stringify({ theme: "escuro", autoFit: false }),
      }),
    ).toBe(true);
  });

  it("lateral recolhida, setlist, última música e caminho ignorado contam", () => {
    expect(detectExistingConfig({ ...semConfig, sidebarRaw: "true" })).toBe(
      true,
    );
    expect(
      detectExistingConfig({ ...semConfig, setlistRaw: '["a","b"]' }),
    ).toBe(true);
    expect(detectExistingConfig({ ...semConfig, lastSongId: "musica-1" })).toBe(
      true,
    );
    expect(
      detectExistingConfig({ ...semConfig, ignoredPathsRaw: '["a.txt"]' }),
    ).toBe(true);
  });

  it("lixo guardado não quebra nem vira configuração", () => {
    expect(
      detectExistingConfig({
        settingsRaw: "{quebrado",
        sidebarRaw: '"talvez"',
        setlistRaw: "42",
        lastSongId: null,
        ignoredPathsRaw: "{}",
      }),
    ).toBe(false);
  });
});
