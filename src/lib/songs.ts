/**
 * Como esta música aparece na tela. É da música, não do app: preparar
 * o setlist é deixar cada uma do seu jeito, e trocar de música não
 * pode arrastar a configuração da anterior.
 */
export interface SongDisplay {
  fontSize: number;
  lineSpacing: number;
  autoFit: boolean;
}

export const DEFAULT_DISPLAY: SongDisplay = {
  fontSize: 17,
  lineSpacing: 1.35,
  autoFit: true,
};

export interface Song {
  id: string;
  title: string;
  artist: string;
  text: string;
  /** Transposição em semitons lembrada para esta música. */
  tone: number;
  /** Casa do capotraste lembrada para esta música. */
  capo: number;
  /** Fonte, espaçamento e caber-na-tela lembrados para esta música. */
  display: SongDisplay;
  /**
   * Caminho relativo dentro da pasta vinculada ("repertorio/musica.txt"),
   * quando a música veio dela. É a identidade dela na pasta: arquivo
   * editado atualiza esta música, não cria outra. Nulo = manual.
   * Nunca é caminho absoluto — o app nem sabe onde a pasta mora.
   */
  folderPath: string | null;
  /** Veio da pasta, mas o arquivo não estava na última leitura. */
  folderMissing: boolean;
  updatedAt: number;
}

export type ThemeName = "escuro" | "alto-contraste" | "claro" | "azul-classico";

/**
 * O que continua global é só o tema: ele é do ambiente (luz do lugar,
 * contraste do projetor), não da música. Trocar de música no meio do
 * apresentação não pode trocar a cara da tela.
 */
export interface Settings {
  theme: ThemeName;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "escuro",
};

const SONGS_KEY = "playright-songs-v1";
const SETTINGS_KEY = "playright-settings-v1";
const LAST_SONG_KEY = "playright-last-song-v1";

const THEME_NAMES: ThemeName[] = [
  "escuro",
  "alto-contraste",
  "claro",
  "azul-classico",
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Dado guardado é dado, não verdade: registro corrompido ou de versão
 * antiga é saneado campo a campo em vez de quebrar a tela. Registro sem
 * texto aproveitável é descartado; os demais sobrevivem com padrões.
 */
/** Saneia a configuração de exibição de uma música, campo a campo. */
export function sanitizeDisplay(
  value: unknown,
  fallback: SongDisplay = DEFAULT_DISPLAY,
): SongDisplay {
  if (typeof value !== "object" || value === null) return { ...fallback };
  const record = value as Record<string, unknown>;
  return {
    fontSize:
      typeof record.fontSize === "number" && Number.isFinite(record.fontSize)
        ? clamp(record.fontSize, 11, 28)
        : fallback.fontSize,
    lineSpacing:
      typeof record.lineSpacing === "number" &&
      Number.isFinite(record.lineSpacing)
        ? clamp(record.lineSpacing, 1.05, 1.8)
        : fallback.lineSpacing,
    autoFit:
      typeof record.autoFit === "boolean" ? record.autoFit : fallback.autoFit,
  };
}

/**
 * `inheritedDisplay` é a migração: música salva antes da configuração
 * por música não tem `display`, então herda a configuração global que
 * valia para todas — ponto de partida, sem mudar nada na tela.
 */
export function sanitizeSongs(
  value: unknown,
  inheritedDisplay: SongDisplay = DEFAULT_DISPLAY,
): Song[] {
  if (!Array.isArray(value)) return [];
  const songs: Song[] = [];
  const claimedPaths = new Set<string>();
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.text !== "string" || !record.text.trim()) continue;
    // Dois registros disputando o mesmo arquivo: o primeiro fica com
    // ele, o outro volta a ser manual em vez de roubar a atualização.
    let folderPath =
      typeof record.folderPath === "string" && record.folderPath
        ? record.folderPath
        : null;
    if (folderPath && claimedPaths.has(folderPath)) folderPath = null;
    if (folderPath) claimedPaths.add(folderPath);
    songs.push({
      id:
        typeof record.id === "string" && record.id
          ? record.id
          : `recuperada-${songs.length}`,
      title:
        typeof record.title === "string" && record.title
          ? record.title
          : "Sem título",
      artist: typeof record.artist === "string" ? record.artist : "",
      text: record.text,
      tone:
        typeof record.tone === "number" && Number.isFinite(record.tone)
          ? clamp(Math.round(record.tone), -24, 24)
          : 0,
      capo:
        typeof record.capo === "number" && Number.isFinite(record.capo)
          ? clamp(Math.round(record.capo), 0, 11)
          : 0,
      display: sanitizeDisplay(record.display, inheritedDisplay),
      folderPath,
      folderMissing: folderPath !== null && record.folderMissing === true,
      updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : 0,
    });
  }
  return songs;
}

/**
 * Mexer na barra de fonte é intenção manual e vale na hora: o tamanho
 * escolhido manda e o "caber na tela" desliga, em vez de a barra ficar
 * morta ou o sistema brigar com a pessoa. Religar o automático é um
 * gesto separado, no checkbox.
 */
export function applyManualFontSize(
  display: SongDisplay,
  fontSize: number,
): SongDisplay {
  return { ...display, fontSize: clamp(fontSize, 11, 28), autoFit: false };
}

/**
 * Atualiza uma música e só ela: é o que garante que preparar uma não
 * mexe nas outras. As demais voltam como estavam, mesma referência.
 */
export function updateSong(
  songs: Song[],
  id: string,
  patch: Partial<Song>,
): Song[] {
  return songs.map((song) =>
    song.id === id ? { ...song, ...patch, updatedAt: Date.now() } : song,
  );
}

export function sanitizeSettings(value: unknown): Settings {
  if (typeof value !== "object" || value === null) return DEFAULT_SETTINGS;
  const record = value as Record<string, unknown>;
  return {
    theme: THEME_NAMES.includes(record.theme as ThemeName)
      ? (record.theme as ThemeName)
      : DEFAULT_SETTINGS.theme,
  };
}

/**
 * Configuração global antiga (fonte/espaçamento/caber valendo para
 * todas), lida só para a migração: cada música existente a herda como
 * sua. Depois que as músicas são salvas com `display`, isto não é
 * mais consultado.
 */
export function legacyDisplayFromSettings(value: unknown): SongDisplay {
  return sanitizeDisplay(value, DEFAULT_DISPLAY);
}

function loadLegacyDisplay(): SongDisplay {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_DISPLAY;
    return legacyDisplayFromSettings(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_DISPLAY;
  }
}

export function loadSongs(): Song[] {
  try {
    const raw = localStorage.getItem(SONGS_KEY);
    if (!raw) return [];
    return sanitizeSongs(JSON.parse(raw) as unknown, loadLegacyDisplay());
  } catch {
    return [];
  }
}

export function saveSongs(songs: Song[]): void {
  try {
    localStorage.setItem(SONGS_KEY, JSON.stringify(songs));
  } catch {
    // Armazenamento cheio ou indisponível: a música continua aberta na tela.
  }
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Última música aberta: reabrir o app cai nela, sem passo a mais. */
export function loadLastSongId(): string | null {
  try {
    return localStorage.getItem(LAST_SONG_KEY);
  } catch {
    return null;
  }
}

export function saveLastSongId(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_SONG_KEY, id);
    else localStorage.removeItem(LAST_SONG_KEY);
  } catch {
    // Sem persistência, a próxima abertura começa na biblioteca.
  }
}

/**
 * Mesma cifra importada de novo não vira cópia: devolve a salva, com o
 * tom e o capo lembrados. Compara o texto normalizado (espaços das
 * bordas e quebras de linha do Windows não contam como diferença).
 */
export function normalizeSongText(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

export function findExistingSong(songs: Song[], text: string): Song | null {
  const target = normalizeSongText(text);
  return songs.find((song) => normalizeSongText(song.text) === target) ?? null;
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Sem persistência, os ajustes valem só para esta sessão.
  }
}

/** Título e artista a partir da primeira linha "Artista - Música". */
export function guessTitleArtist(
  text: string,
  fallbackTitle: string,
): { title: string; artist: string } {
  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (firstLine) {
    const [artist, ...rest] = firstLine.split(/\s+-\s+/);
    if (rest.length > 0) {
      return { artist: artist.trim(), title: rest.join(" - ").trim() };
    }
    return { artist: "", title: firstLine };
  }
  return { artist: "", title: fallbackTitle };
}

export function newSong(text: string, fallbackTitle: string): Song {
  const { title, artist } = guessTitleArtist(text, fallbackTitle);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    artist,
    text,
    tone: 0,
    capo: 0,
    // Música nova nasce no padrão (caber na tela); o ajuste fino é dela.
    display: { ...DEFAULT_DISPLAY },
    folderPath: null,
    folderMissing: false,
    updatedAt: Date.now(),
  };
}

/** Cifra de exemplo inventada, só para conhecer a tela. */
export const EXAMPLE_SONG = `Exemplo - Canção Inventada
Tom: G

[Intro] G  D/F#  Em  C

[Primeira Parte]
G                    D/F#
  Caminho pela estrada
Em                   C
  Com o violão na mão
G                    D/F#
  Cantando bem baixinho
Em              C       D
  Uma antiga canção

[Refrão]
G              D
  Toca de novo, toca
Em             C
  Que a noite é longa
G              D
  Toca de novo, toca
C        D     G
  Até o sol nascer
`;

/** Recomeçar do zero: apaga biblioteca, tema e última música guardados. */
export function clearLibraryStorage(): void {
  try {
    localStorage.removeItem(SONGS_KEY);
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(LAST_SONG_KEY);
  } catch {
    // Sem armazenamento, o estado em memória já foi limpo por quem chama.
  }
}
