export interface Song {
  id: string;
  title: string;
  artist: string;
  text: string;
  /** Transposição em semitons lembrada para esta música. */
  tone: number;
  /** Casa do capotraste lembrada para esta música. */
  capo: number;
  updatedAt: number;
}

export type ThemeName = "escuro" | "alto-contraste" | "claro" | "azul-classico";

export interface Settings {
  theme: ThemeName;
  columns: number;
  fontSize: number;
  lineSpacing: number;
  autoFit: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "escuro",
  columns: 2,
  fontSize: 17,
  lineSpacing: 1.35,
  autoFit: true,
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
export function sanitizeSongs(value: unknown): Song[] {
  if (!Array.isArray(value)) return [];
  const songs: Song[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.text !== "string" || !record.text.trim()) continue;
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
      updatedAt:
        typeof record.updatedAt === "number" ? record.updatedAt : 0,
    });
  }
  return songs;
}

export function sanitizeSettings(value: unknown): Settings {
  if (typeof value !== "object" || value === null) return DEFAULT_SETTINGS;
  const record = value as Record<string, unknown>;
  return {
    theme: THEME_NAMES.includes(record.theme as ThemeName)
      ? (record.theme as ThemeName)
      : DEFAULT_SETTINGS.theme,
    columns:
      typeof record.columns === "number"
        ? clamp(Math.round(record.columns), 1, 3)
        : DEFAULT_SETTINGS.columns,
    fontSize:
      typeof record.fontSize === "number"
        ? clamp(record.fontSize, 11, 28)
        : DEFAULT_SETTINGS.fontSize,
    lineSpacing:
      typeof record.lineSpacing === "number"
        ? clamp(record.lineSpacing, 1.05, 1.8)
        : DEFAULT_SETTINGS.lineSpacing,
    autoFit:
      typeof record.autoFit === "boolean"
        ? record.autoFit
        : DEFAULT_SETTINGS.autoFit,
  };
}

export function loadSongs(): Song[] {
  try {
    const raw = localStorage.getItem(SONGS_KEY);
    if (!raw) return [];
    return sanitizeSongs(JSON.parse(raw) as unknown);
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
export function findExistingSong(songs: Song[], text: string): Song | null {
  const normalize = (value: string) =>
    value.replace(/\r\n/g, "\n").trim();
  const target = normalize(text);
  return songs.find((song) => normalize(song.text) === target) ?? null;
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
