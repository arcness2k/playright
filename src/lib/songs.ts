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

export function loadSongs(): Song[] {
  try {
    const raw = localStorage.getItem(SONGS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Song[]) : [];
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
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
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
