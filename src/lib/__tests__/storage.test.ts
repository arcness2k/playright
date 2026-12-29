import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFirstRunStored, saveFirstRunStored } from "../firstRun";
import {
  clearFolderStorage,
  loadFolderMeta,
  loadIgnoredPaths,
  saveFolderMeta,
  saveIgnoredPaths,
} from "../folderStorage";
import {
  loadSetlist,
  sanitizeSetlistWithReport,
  saveSetlist,
} from "../setlist";
import { loadSidebarCollapsed, saveSidebarCollapsed } from "../sidebar";
import {
  loadLastSongId,
  loadSettings,
  loadSongs,
  normalizeSearchText,
  sanitizeSongsWithReport,
  saveLastSongId,
  saveSettings,
  saveSongs,
  searchSongs,
  type Song,
} from "../songs";
import {
  createStorage,
  parseStored,
  QUARANTINE_KEY,
  QUARANTINE_LIMIT,
  quarantineList,
  quarantineStored,
  readStoredRaw,
  takeQuarantineNotices,
  writeStored,
  type QuarantineEntry,
  type StorageBackend,
} from "../storage";

class FakeBackend implements StorageBackend {
  readonly map = new Map<string, string>();
  failWrites = false;

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("cota cheia");
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    if (this.failWrites) throw new Error("cota cheia");
    this.map.delete(key);
  }
}

function entry(raw: string, key = "playright-songs-v1"): QuarantineEntry {
  return { key, raw, reason: "corrompido", quarantinedAt: 1 };
}

const song: Song = {
  id: "1",
  title: "Canção da Estrada",
  artist: "Artista Inventado",
  text: "Artista Inventado - Canção da Estrada\n\nG\n  Letra",
  tone: 0,
  capo: 0,
  display: { fontSize: 17, lineSpacing: 1.35, autoFit: true },
  folderPath: "repertorio/cancao-da-estrada.txt",
  folderMissing: false,
  updatedAt: 1,
};

describe("storage sem DOM", () => {
  it("parseStored separa ausência de lixo presente", () => {
    expect(parseStored(null)).toEqual({ ok: false, reason: "absent" });
    expect(parseStored("{quebrado")).toEqual({
      ok: false,
      reason: "invalid-json",
    });
    expect(parseStored("")).toEqual({ ok: false, reason: "invalid-json" });
    expect(parseStored('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseStored("true")).toEqual({ ok: true, value: true });
  });

  it("escrita que falha devolve false em vez de lançar ou calar", () => {
    const backend = new FakeBackend();
    const storage = createStorage(backend);
    expect(storage.writeStored("k", "v")).toBe(true);
    expect(storage.readStoredRaw("k")).toBe("v");
    expect(storage.removeStored("k")).toBe(true);
    expect(storage.readStoredRaw("k")).toBeNull();

    backend.failWrites = true;
    expect(storage.writeStored("k", "v")).toBe(false);
    expect(storage.removeStored("k")).toBe(false);

    const semBackend = createStorage(null);
    expect(semBackend.writeStored("k", "v")).toBe(false);
    expect(semBackend.removeStored("k")).toBe(false);
    expect(semBackend.readStoredRaw("k")).toBeNull();
  });

  it("sem localStorage (Node), as funções padrão degradam sem lançar", () => {
    expect(readStoredRaw("playright-songs-v1")).toBeNull();
    expect(writeStored("playright-songs-v1", "[]")).toBe(false);
    expect(() =>
      quarantineStored("playright-songs-v1", "{lixo", "Estava corrompido"),
    ).not.toThrow();
    const notices = takeQuarantineNotices();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("Não foi possível guardar");
    // Chamar consome.
    expect(takeQuarantineNotices()).toEqual([]);
  });

  it("quarentena deduplica mesmo key+raw e limita às mais recentes", () => {
    let list = quarantineList([], entry("a"));
    list = quarantineList(list, entry("a"));
    expect(list).toHaveLength(1);
    // Mesmo conteúdo em outra chave é outra entrada; outro conteúdo
    // na mesma chave também.
    list = quarantineList(list, entry("a", "outra-chave"));
    list = quarantineList(list, entry("b"));
    expect(list).toHaveLength(3);

    let cheia: QuarantineEntry[] = [];
    for (let i = 0; i < QUARANTINE_LIMIT + 5; i += 1) {
      cheia = quarantineList(cheia, entry(`raw-${i}`));
    }
    expect(cheia).toHaveLength(QUARANTINE_LIMIT);
    expect(cheia[0].raw).toBe("raw-5");
    expect(cheia[cheia.length - 1].raw).toBe(`raw-${QUARANTINE_LIMIT + 4}`);

    // Entrada inválida já guardada não sobrevive ao saneamento.
    expect(quarantineList(["lixo", null, entry("ok")], entry("nova"))).toEqual([
      entry("ok"),
      entry("nova"),
    ]);
    expect(quarantineList("não é lista", entry("nova"))).toEqual([
      entry("nova"),
    ]);
  });

  it("aviso é um só por corrupção, consumido ao mostrar, e volta se reler", () => {
    const backend = new FakeBackend();
    const storage = createStorage(backend);
    storage.quarantineStored("k", "{lixo", "O dado estava corrompido");
    storage.quarantineStored("k", "{lixo", "O dado estava corrompido");
    const notices = storage.takeQuarantineNotices();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("guardado em quarentena");
    expect(notices[0]).toContain("não foi sobrescrito");
    expect(storage.takeQuarantineNotices()).toEqual([]);

    const guardado = JSON.parse(
      backend.map.get(QUARANTINE_KEY) ?? "[]",
    ) as QuarantineEntry[];
    expect(guardado).toHaveLength(1);
    expect(guardado[0]).toMatchObject({ key: "k", raw: "{lixo" });

    // Depois de consumido, a mesma corrupção relida avisa de novo,
    // sem duplicar a entrada guardada.
    storage.quarantineStored("k", "{lixo", "O dado estava corrompido");
    expect(storage.takeQuarantineNotices()).toHaveLength(1);
    expect(
      JSON.parse(backend.map.get(QUARANTINE_KEY) ?? "[]") as unknown[],
    ).toHaveLength(1);
  });

  it("quarentena anterior corrompida também é preservada, não apagada", () => {
    const backend = new FakeBackend();
    backend.map.set(QUARANTINE_KEY, "{quarentena quebrada");
    const storage = createStorage(backend);
    storage.quarantineStored("k", "raw novo", "O dado estava corrompido");
    const guardado = JSON.parse(
      backend.map.get(QUARANTINE_KEY) ?? "[]",
    ) as QuarantineEntry[];
    expect(guardado.map((item) => item.raw)).toEqual([
      "{quarentena quebrada",
      "raw novo",
    ]);
    expect(storage.takeQuarantineNotices()).toHaveLength(1);
  });
});

describe("leituras guardadas com quarentena", () => {
  let backend: FakeBackend;

  beforeEach(() => {
    backend = new FakeBackend();
    vi.stubGlobal("localStorage", backend);
    takeQuarantineNotices();
  });

  afterEach(() => {
    takeQuarantineNotices();
    vi.unstubAllGlobals();
  });

  it("ausência não gera aviso em nenhum carregador", () => {
    expect(loadSongs()).toEqual([]);
    expect(loadSettings()).toEqual({ theme: "escuro" });
    expect(loadLastSongId()).toBeNull();
    expect(loadSetlist(new Set())).toEqual([]);
    expect(loadSidebarCollapsed()).toBe(false);
    expect(loadFirstRunStored()).toBeNull();
    expect(loadFolderMeta()).toBeNull();
    expect(loadIgnoredPaths()).toEqual(new Set());
    expect(takeQuarantineNotices()).toEqual([]);
    expect(backend.map.has(QUARANTINE_KEY)).toBe(false);
  });

  it("dado íntegro não gera aviso; gravar e reler fecha a ida e volta", () => {
    expect(saveSongs([song])).toBe(true);
    expect(loadSongs()).toEqual([song]);
    expect(saveSettings({ theme: "claro" })).toBe(true);
    expect(loadSettings()).toEqual({ theme: "claro" });
    expect(saveLastSongId("1")).toBe(true);
    expect(loadLastSongId()).toBe("1");
    expect(saveSetlist(["1"])).toBe(true);
    expect(loadSetlist(new Set(["1"]))).toEqual(["1"]);
    expect(saveSidebarCollapsed(true)).toBe(true);
    expect(loadSidebarCollapsed()).toBe(true);
    expect(saveFirstRunStored(true)).toBe(true);
    expect(loadFirstRunStored()).toBe("done");
    expect(saveFolderMeta({ name: "cifras", lastReadAt: 10, skipped: 2 })).toBe(
      true,
    );
    expect(loadFolderMeta()).toEqual({
      name: "cifras",
      lastReadAt: 10,
      skipped: 2,
    });
    expect(saveIgnoredPaths(new Set(["a.txt"]))).toBe(true);
    expect(loadIgnoredPaths()).toEqual(new Set(["a.txt"]));
    expect(takeQuarantineNotices()).toEqual([]);
  });

  it("gravação falhando devolve false em todos os save/clear", () => {
    backend.failWrites = true;
    expect(saveSongs([song])).toBe(false);
    expect(saveSettings({ theme: "claro" })).toBe(false);
    expect(saveLastSongId("1")).toBe(false);
    expect(saveLastSongId(null)).toBe(false);
    expect(saveSetlist(["1"])).toBe(false);
    expect(saveSidebarCollapsed(true)).toBe(false);
    expect(saveFirstRunStored(true)).toBe(false);
    expect(
      saveFolderMeta({ name: "cifras", lastReadAt: null, skipped: 0 }),
    ).toBe(false);
    expect(saveIgnoredPaths(new Set(["a.txt"]))).toBe(false);
    expect(clearFolderStorage()).toBe(false);
  });

  it("biblioteca corrompida vai para a quarentena sem ser sobrescrita", () => {
    backend.map.set("playright-songs-v1", "{quebrado");
    expect(loadSongs()).toEqual([]);
    // Reler a mesma corrupção não duplica aviso nem entrada.
    expect(loadSongs()).toEqual([]);
    const notices = takeQuarantineNotices();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("biblioteca guardada");
    const guardado = JSON.parse(
      backend.map.get(QUARANTINE_KEY) ?? "[]",
    ) as QuarantineEntry[];
    expect(guardado).toHaveLength(1);
    expect(guardado[0].raw).toBe("{quebrado");
    // O original continua onde estava até uma gravação de verdade.
    expect(backend.map.get("playright-songs-v1")).toBe("{quebrado");
  });

  it("saneamento com descarte quarentena; migração herdada, não", () => {
    // Música antiga sem display/folderPath herda a exibição global:
    // migração legítima, sem aviso.
    backend.map.set(
      "playright-settings-v1",
      JSON.stringify({
        theme: "escuro",
        fontSize: 20,
        lineSpacing: 1.5,
        autoFit: false,
      }),
    );
    backend.map.set(
      "playright-songs-v1",
      JSON.stringify([
        { id: "velha", title: "Velha", text: "G\n  Letra", tone: 1 },
      ]),
    );
    const [migrada] = loadSongs();
    expect(migrada.display).toEqual({
      fontSize: 20,
      lineSpacing: 1.5,
      autoFit: false,
    });
    expect(migrada.folderPath).toBeNull();
    expect(takeQuarantineNotices()).toEqual([]);

    // Registro sem texto + campo inválido: descarte e alteração
    // contam, e o original vai para a quarentena.
    backend.map.set(
      "playright-songs-v1",
      JSON.stringify([
        song,
        { id: "2", text: "   " },
        { ...song, id: "3", tone: "alto" },
      ]),
    );
    expect(loadSongs()).toHaveLength(2);
    expect(takeQuarantineNotices()).toHaveLength(1);
  });

  it("id duplicado regenera único preservando o primeiro", () => {
    const report = sanitizeSongsWithReport([
      song,
      { ...song, title: "Cópia com mesmo id" },
      { ...song, id: "recuperada-1", title: "Id que colidiria" },
    ]);
    expect(report.regeneratedIds).toBe(1);
    expect(report.songs[0].id).toBe("1");
    const ids = report.songs.map((item) => item.id);
    expect(new Set(ids).size).toBe(3);
    expect(report.songs[2].id).toBe("recuperada-1");

    const duplicado = sanitizeSongsWithReport([
      song,
      { ...song, title: "Mesmo arquivo" },
    ]);
    expect(duplicado.duplicatePaths).toBe(1);
    expect(duplicado.songs[1].folderPath).toBeNull();
    expect(sanitizeSongsWithReport("não é lista").dropped).toBe(1);
  });

  it("tema inválido, setlist inválido e booleanos inválidos contam", () => {
    backend.map.set("playright-settings-v1", JSON.stringify({ theme: "neon" }));
    expect(loadSettings()).toEqual({ theme: "escuro" });
    expect(takeQuarantineNotices()).toHaveLength(1);

    backend.map.set(
      "playright-setlist-v1",
      JSON.stringify(["1", "sumiu", "1", 42, null]),
    );
    expect(loadSetlist(new Set(["1"]))).toEqual(["1"]);
    expect(takeQuarantineNotices()).toHaveLength(1);
    expect(
      sanitizeSetlistWithReport(["1", "sumiu", "1", 42], new Set(["1"])),
    ).toEqual({ setlist: ["1"], dropped: 3 });
    expect(sanitizeSetlistWithReport("lixo", new Set(["1"])).dropped).toBe(1);

    backend.map.set("playright-sidebar-v1", JSON.stringify("true"));
    expect(loadSidebarCollapsed()).toBe(false);
    expect(takeQuarantineNotices()).toHaveLength(1);

    backend.map.set("playright-first-run-v1", JSON.stringify("sim"));
    expect(loadFirstRunStored()).toBeNull();
    expect(takeQuarantineNotices()).toHaveLength(1);
  });

  it("vínculo e caminhos ignorados inválidos contam", () => {
    backend.map.set(
      "playright-folder-meta-v1",
      JSON.stringify({ name: 42, lastReadAt: "ontem" }),
    );
    expect(loadFolderMeta()).toBeNull();
    expect(takeQuarantineNotices()).toHaveLength(1);

    backend.map.set(
      "playright-folder-meta-v1",
      JSON.stringify({ name: "cifras", lastReadAt: "ontem", skipped: -1 }),
    );
    expect(loadFolderMeta()).toEqual({
      name: "cifras",
      lastReadAt: null,
      skipped: 0,
    });
    expect(takeQuarantineNotices()).toHaveLength(1);

    backend.map.set(
      "playright-folder-ignored-v1",
      JSON.stringify(["a.txt", 42, "a.txt", null]),
    );
    expect(loadIgnoredPaths()).toEqual(new Set(["a.txt"]));
    expect(takeQuarantineNotices()).toHaveLength(1);
  });
});

describe("busca na biblioteca", () => {
  const outra: Song = {
    ...song,
    id: "2",
    title: "Outra Coisa",
    artist: "Alguém",
    text: "Alguém - Outra Coisa\n\nC\n  Estrada de terra",
    folderPath: "antigas/outra.txt",
  };
  const manual: Song = {
    ...song,
    id: "3",
    title: "Sem Pasta",
    artist: "",
    folderPath: null,
  };
  const biblioteca = [song, outra, manual];

  it("normaliza acento e caixa", () => {
    expect(normalizeSearchText("  Canção   da ESTRADA ")).toBe(
      "cancao da estrada",
    );
    expect(searchSongs(biblioteca, "cancao")).toEqual([song]);
    expect(searchSongs(biblioteca, "CANÇÃO")).toEqual([song]);
  });

  it("casa título, artista, nome do arquivo e caminho; todos os termos", () => {
    expect(searchSongs(biblioteca, "artista inventado")).toEqual([song]);
    expect(searchSongs(biblioteca, "outra.txt")).toEqual([outra]);
    expect(searchSongs(biblioteca, "antigas")).toEqual([outra]);
    expect(searchSongs(biblioteca, "repertorio estrada")).toEqual([song]);
    // Termo que só casa em músicas diferentes não casa em nenhuma.
    expect(searchSongs(biblioteca, "cancao antigas")).toEqual([]);
  });

  it("busca vazia devolve todas e texto da cifra não entra", () => {
    expect(searchSongs(biblioteca, "")).toEqual(biblioteca);
    expect(searchSongs(biblioteca, "   ")).toEqual(biblioteca);
    // "terra" só existe no texto de outra: não é campo de busca.
    expect(searchSongs(biblioteca, "terra")).toEqual([]);
  });
});
