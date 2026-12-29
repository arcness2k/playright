import {
  parseStored,
  quarantineStored,
  readStoredRaw,
  removeStored,
  writeStored,
} from "./storage";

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

export const THEME_NAMES: readonly ThemeName[] = [
  "escuro",
  "alto-contraste",
  "claro",
  "azul-classico",
];

export function isThemeName(value: unknown): value is ThemeName {
  return (
    typeof value === "string" &&
    (THEME_NAMES as readonly string[]).includes(value)
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Dado guardado é dado, não verdade: registro corrompido ou de versão
 * antiga é saneado campo a campo em vez de quebrar a tela. Registro sem
 * texto aproveitável é descartado; os demais sobrevivem com padrões.
 */
/**
 * Quantos campos de exibição presentes estavam inválidos ou fora da
 * faixa. Ausência não conta: música antiga sem `display` herda a
 * configuração global, e isso é migração legítima, não corrupção.
 */
function displayAlterations(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== "object" || value === null) return 1;
  const record = value as Record<string, unknown>;
  let altered = 0;
  if ("fontSize" in record) {
    const fontSize = record.fontSize;
    if (
      typeof fontSize !== "number" ||
      !Number.isFinite(fontSize) ||
      clamp(fontSize, 11, 28) !== fontSize
    )
      altered += 1;
  }
  if ("lineSpacing" in record) {
    const lineSpacing = record.lineSpacing;
    if (
      typeof lineSpacing !== "number" ||
      !Number.isFinite(lineSpacing) ||
      clamp(lineSpacing, 1.05, 1.8) !== lineSpacing
    )
      altered += 1;
  }
  if ("autoFit" in record && typeof record.autoFit !== "boolean") altered += 1;
  return altered;
}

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
export interface SanitizeSongsReport {
  songs: Song[];
  /** Registros descartados (sem texto aproveitável, ou nem lista era). */
  dropped: number;
  /** Ids ausentes, inválidos ou duplicados que foram regenerados. */
  regeneratedIds: number;
  /** Caminhos de pasta duplicados que voltaram a ser manuais. */
  duplicatePaths: number;
}

export interface SanitizeSongsDetailedReport extends SanitizeSongsReport {
  /** Campos presentes inválidos ou ajustados (tom, capo, título…). */
  altered: number;
}

/**
 * Saneia contando o que foi descartado ou alterado: é a contagem que
 * decide se o dado guardado vai para a quarentena antes de qualquer
 * gravação por cima. Campo ausente ganha padrão sem contar — formato
 * antigo não tinha `folderPath` nem `display`, e herdar padrão é
 * migração, não corrupção. Campo presente e inválido conta.
 */
export function sanitizeSongsDetailed(
  value: unknown,
  inheritedDisplay: SongDisplay = DEFAULT_DISPLAY,
): SanitizeSongsDetailedReport {
  if (!Array.isArray(value)) {
    return {
      songs: [],
      dropped: 1,
      regeneratedIds: 0,
      duplicatePaths: 0,
      altered: 0,
    };
  }
  // Ids originais de quem sobrevive, para um id regenerado nunca
  // colidir com o id legítimo de uma música mais adiante na lista.
  const originalIds = new Set<string>();
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.text !== "string" || !record.text.trim()) continue;
    if (typeof record.id === "string" && record.id) originalIds.add(record.id);
  }
  const songs: Song[] = [];
  const claimedPaths = new Set<string>();
  const claimedIds = new Set<string>();
  let dropped = 0;
  let regeneratedIds = 0;
  let duplicatePaths = 0;
  let altered = 0;
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      dropped += 1;
      continue;
    }
    const record = item as Record<string, unknown>;
    if (typeof record.text !== "string" || !record.text.trim()) {
      dropped += 1;
      continue;
    }
    // Dois registros disputando o mesmo arquivo: o primeiro fica com
    // ele, o outro volta a ser manual em vez de roubar a atualização.
    let folderPath: string | null = null;
    if (typeof record.folderPath === "string" && record.folderPath) {
      folderPath = record.folderPath;
    } else if (record.folderPath !== undefined && record.folderPath !== null) {
      altered += 1;
    }
    if (folderPath && claimedPaths.has(folderPath)) {
      folderPath = null;
      duplicatePaths += 1;
    }
    if (folderPath) claimedPaths.add(folderPath);
    // Id duplicado: o primeiro preserva (é ele que setlist e última
    // música apontam), os seguintes ganham id novo e único em vez de
    // duas músicas responderem pelo mesmo nome.
    let id: string;
    if (
      typeof record.id === "string" &&
      record.id &&
      !claimedIds.has(record.id)
    ) {
      id = record.id;
    } else {
      regeneratedIds += 1;
      const base = `recuperada-${songs.length}`;
      id = base;
      let suffix = 2;
      while (claimedIds.has(id) || originalIds.has(id)) {
        id = `${base}-${suffix}`;
        suffix += 1;
      }
    }
    claimedIds.add(id);
    if (
      "title" in record &&
      (typeof record.title !== "string" || !record.title)
    )
      altered += 1;
    if ("artist" in record && typeof record.artist !== "string") altered += 1;
    const tone =
      typeof record.tone === "number" && Number.isFinite(record.tone)
        ? clamp(Math.round(record.tone), -24, 24)
        : 0;
    if ("tone" in record && tone !== record.tone) altered += 1;
    const capo =
      typeof record.capo === "number" && Number.isFinite(record.capo)
        ? clamp(Math.round(record.capo), 0, 11)
        : 0;
    if ("capo" in record && capo !== record.capo) altered += 1;
    altered += displayAlterations(record.display);
    if ("folderMissing" in record && typeof record.folderMissing !== "boolean")
      altered += 1;
    if (record.folderMissing === true && folderPath === null) altered += 1;
    const updatedAt =
      typeof record.updatedAt === "number" &&
      Number.isFinite(record.updatedAt) &&
      record.updatedAt >= 0
        ? record.updatedAt
        : 0;
    if ("updatedAt" in record && updatedAt !== record.updatedAt) altered += 1;
    songs.push({
      id,
      title:
        typeof record.title === "string" && record.title
          ? record.title
          : "Sem título",
      artist: typeof record.artist === "string" ? record.artist : "",
      text: record.text,
      tone,
      capo,
      display: sanitizeDisplay(record.display, inheritedDisplay),
      folderPath,
      folderMissing: folderPath !== null && record.folderMissing === true,
      updatedAt,
    });
  }
  return { songs, dropped, regeneratedIds, duplicatePaths, altered };
}

export function sanitizeSongsWithReport(
  value: unknown,
  inheritedDisplay: SongDisplay = DEFAULT_DISPLAY,
): SanitizeSongsReport {
  const { songs, dropped, regeneratedIds, duplicatePaths } =
    sanitizeSongsDetailed(value, inheritedDisplay);
  return { songs, dropped, regeneratedIds, duplicatePaths };
}

export function sanitizeSongs(
  value: unknown,
  inheritedDisplay: SongDisplay = DEFAULT_DISPLAY,
): Song[] {
  return sanitizeSongsDetailed(value, inheritedDisplay).songs;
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

export interface SanitizeSettingsReport {
  settings: Settings;
  /** Tema inválido ou estrutura que não era configuração. */
  altered: number;
}

export function sanitizeSettingsWithReport(
  value: unknown,
): SanitizeSettingsReport {
  if (typeof value !== "object" || value === null) {
    return { settings: { ...DEFAULT_SETTINGS }, altered: 1 };
  }
  const record = value as Record<string, unknown>;
  if (isThemeName(record.theme)) {
    return { settings: { theme: record.theme }, altered: 0 };
  }
  if ("theme" in record) {
    return { settings: { ...DEFAULT_SETTINGS }, altered: 1 };
  }
  // Sem tema, mas com exibição global antiga: é formato anterior ao
  // tema, migração legítima. Sem tema e sem nada: não é configuração
  // que o app tenha gravado.
  const hasLegacyDisplay =
    "fontSize" in record || "lineSpacing" in record || "autoFit" in record;
  return {
    settings: { ...DEFAULT_SETTINGS },
    altered: hasLegacyDisplay ? 0 : 1,
  };
}

export function sanitizeSettings(value: unknown): Settings {
  return sanitizeSettingsWithReport(value).settings;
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
  // Sem quarentena aqui: quem responde pela configuração guardada é
  // loadSettings. Esta leitura só empresta a exibição antiga.
  const parsed = parseStored(readStoredRaw(SETTINGS_KEY));
  if (!parsed.ok) return DEFAULT_DISPLAY;
  return legacyDisplayFromSettings(parsed.value);
}

function songsQuarantineReason(report: SanitizeSongsDetailedReport): string {
  const parts: string[] = [];
  if (report.dropped > 0)
    parts.push(`${report.dropped} registro(s) sem texto aproveitável`);
  if (report.regeneratedIds > 0)
    parts.push(`${report.regeneratedIds} id(s) inválido(s) ou duplicado(s)`);
  if (report.duplicatePaths > 0)
    parts.push(`${report.duplicatePaths} caminho(s) de pasta duplicado(s)`);
  if (report.altered > 0)
    parts.push(`${report.altered} campo(s) inválido(s) ou fora da faixa`);
  return `A biblioteca guardada tinha ${parts.join(", ")} e foi saneada`;
}

/**
 * Lê a biblioteca uma vez por chamada — quem chama otimiza se
 * precisar dela mais de uma vez. Dado corrompido ou saneado com
 * descarte/alteração vai para a quarentena com o original intacto,
 * antes de qualquer gravação futura por cima; ausência e dado
 * íntegro (inclusive migração de exibição herdada) não geram aviso.
 */
export function loadSongs(): Song[] {
  const raw = readStoredRaw(SONGS_KEY);
  if (raw === null) return [];
  const parsed = parseStored(raw);
  if (!parsed.ok) {
    quarantineStored(
      SONGS_KEY,
      raw,
      "A biblioteca guardada estava corrompida e não pôde ser lida",
    );
    return [];
  }
  const report = sanitizeSongsDetailed(parsed.value, loadLegacyDisplay());
  if (
    report.dropped > 0 ||
    report.regeneratedIds > 0 ||
    report.duplicatePaths > 0 ||
    report.altered > 0
  ) {
    quarantineStored(SONGS_KEY, raw, songsQuarantineReason(report));
  }
  return report.songs;
}

/** `false` = não gravou (cheio ou indisponível); quem chama avisa. */
export function saveSongs(songs: Song[]): boolean {
  try {
    return writeStored(SONGS_KEY, JSON.stringify(songs));
  } catch {
    return false;
  }
}

export function loadSettings(): Settings {
  const raw = readStoredRaw(SETTINGS_KEY);
  if (raw === null) return { ...DEFAULT_SETTINGS };
  const parsed = parseStored(raw);
  if (!parsed.ok) {
    quarantineStored(
      SETTINGS_KEY,
      raw,
      "A configuração guardada estava corrompida e não pôde ser lida",
    );
    return { ...DEFAULT_SETTINGS };
  }
  const report = sanitizeSettingsWithReport(parsed.value);
  if (report.altered > 0) {
    quarantineStored(
      SETTINGS_KEY,
      raw,
      "A configuração guardada tinha tema inválido e voltou ao tema escuro",
    );
  }
  return report.settings;
}

/** Última música aberta: reabrir o app cai nela, sem passo a mais. */
export function loadLastSongId(): string | null {
  const raw = readStoredRaw(LAST_SONG_KEY);
  if (raw === "") {
    // O app nunca grava vazio: ausência é a chave não existir.
    quarantineStored(
      LAST_SONG_KEY,
      raw,
      "A última música guardada estava vazia",
    );
    return null;
  }
  return raw;
}

/** `false` = não gravou; a próxima abertura começa na biblioteca. */
export function saveLastSongId(id: string | null): boolean {
  return id ? writeStored(LAST_SONG_KEY, id) : removeStored(LAST_SONG_KEY);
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

/**
 * Texto de busca sem acento nem caixa: "Canção" e "cancao" são a
 * mesma procura. Espaços repetidos viram um só.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function fileNameOf(folderPath: string | null): string {
  if (!folderPath) return "";
  const parts = folderPath.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

/**
 * Busca na biblioteca pelo que a pessoa reconhece: título, artista,
 * nome do arquivo e caminho na pasta — não pelo texto da cifra.
 * Todos os termos precisam casar (em qualquer campo); busca vazia
 * devolve todas, na ordem da biblioteca.
 */
export function searchSongs(songs: Song[], query: string): Song[] {
  const terms = normalizeSearchText(query).split(" ").filter(Boolean);
  if (terms.length === 0) return [...songs];
  return songs.filter((song) => {
    const haystack = normalizeSearchText(
      [
        song.title,
        song.artist,
        fileNameOf(song.folderPath),
        song.folderPath ?? "",
      ].join(" "),
    );
    return terms.every((term) => haystack.includes(term));
  });
}

/** `false` = não gravou; os ajustes valem só para esta sessão. */
export function saveSettings(settings: Settings): boolean {
  try {
    return writeStored(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    return false;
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

/**
 * Recomeçar do zero: apaga biblioteca, tema e última música
 * guardados. Tenta as três chaves mesmo se uma falhar; `false` se
 * alguma não apagou.
 */
export function clearLibraryStorage(): boolean {
  const results = [
    removeStored(SONGS_KEY),
    removeStored(SETTINGS_KEY),
    removeStored(LAST_SONG_KEY),
  ];
  return results.every(Boolean);
}
