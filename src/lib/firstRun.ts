import {
  parseStored,
  quarantineStored,
  readStoredRaw,
  writeStored,
} from "./storage";

/**
 * Primeira abertura de sistema cru.
 *
 * O PlayRight vai ser repassado a outras pessoas como instalador, e
 * instalador vem cru: nenhum dado, música, pasta ou preferência de
 * quem criou vai embutido. Quem abre pela primeira vez é recebido
 * com um pedido só — a pasta de cifras — e quem já usa nunca vê
 * essa tela.
 *
 * Três estados guardados, não dois: "done" (já passou pela primeira
 * abertura, inclusive quem pulou a pasta), "pending" (recomeçou do
 * zero de propósito e deve ver a tela de novo) e ausência (nunca
 * abriu, ou abriu versão anterior a esta tela). A ausência se resolve
 * pelo que existe: biblioteca, pasta ou configuração de verdade
 * denunciam quem já usa; padrão de fábrica gravado sozinho, não.
 */

export type FirstRunStored = "done" | "pending" | null;

const FIRST_RUN_KEY = "playright-first-run-v1";

/** Dado guardado é dado, não verdade: só true/false têm significado. */
export function sanitizeFirstRunStored(value: unknown): FirstRunStored {
  if (value === true) return "done";
  if (value === false) return "pending";
  return null;
}

/**
 * Marcador guardado que não é `true`/`false` é corrupção: vai para
 * a quarentena e volta a ser ausência, resolvida pelo que existe.
 * Ausência de verdade não gera aviso.
 */
export function loadFirstRunStored(): FirstRunStored {
  const raw = readStoredRaw(FIRST_RUN_KEY);
  if (raw === null) return null;
  const parsed = parseStored(raw);
  if (!parsed.ok || typeof parsed.value !== "boolean") {
    quarantineStored(
      FIRST_RUN_KEY,
      raw,
      "O marcador da primeira abertura guardado estava corrompido",
    );
    return null;
  }
  return sanitizeFirstRunStored(parsed.value);
}

/** `false` = não gravou; a tela vale só para esta sessão. */
export function saveFirstRunStored(done: boolean): boolean {
  return writeStored(FIRST_RUN_KEY, JSON.stringify(done));
}

export interface FirstRunSituation {
  stored: FirstRunStored;
  songCount: number;
  hasFolder: boolean;
  /** Configuração que só existe se a pessoa já mexeu no app. */
  hasConfig: boolean;
}

/**
 * Mostra a primeira abertura só para quem está de fato começando:
 * sem músicas, sem pasta e sem configuração própria. Quem já usa —
 * biblioteca, pasta vinculada ou preferência ajustada — nunca vê.
 * Quem pulou a pasta concluiu ("done") e não é perseguido; quem
 * recomeçou do zero ("pending") vê de novo, como outra pessoa.
 */
export function shouldShowFirstRun(situation: FirstRunSituation): boolean {
  if (situation.stored === "done") return false;
  if (situation.songCount > 0 || situation.hasFolder) return false;
  if (situation.stored === "pending") return true;
  return !situation.hasConfig;
}

/**
 * Pasta escolhida só conclui a primeira abertura se tiver cifra:
 * pasta sem nenhum .txt não é sucesso disfarçado, é caminho errado
 * ou pasta ainda vazia — a tela diz isso e oferece outra.
 */
export function folderChoiceCompletesFirstRun(fileCount: number): boolean {
  return fileCount > 0;
}

function parseRaw(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export interface StoredConfigSnapshot {
  settingsRaw: string | null;
  sidebarRaw: string | null;
  setlistRaw: string | null;
  lastSongId: string | null;
  ignoredPathsRaw: string | null;
}

/**
 * Configuração existente de verdade, distinguida do padrão de
 * fábrica que o app grava sozinho ao abrir: tema fora do escuro,
 * exibição global antiga fora do padrão, lateral recolhida, setlist
 * montado, última música lembrada ou caminho apagado de propósito.
 * Nada disso existe numa instalação crua.
 */
export function detectExistingConfig(snapshot: StoredConfigSnapshot): boolean {
  const settings = parseRaw(snapshot.settingsRaw);
  if (isRecord(settings)) {
    if (typeof settings.theme === "string" && settings.theme !== "escuro")
      return true;
    // Configuração global antiga (antes da exibição por música).
    if (typeof settings.fontSize === "number" && settings.fontSize !== 17)
      return true;
    if (
      typeof settings.lineSpacing === "number" &&
      settings.lineSpacing !== 1.35
    )
      return true;
    if (settings.autoFit === false) return true;
  }
  if (parseRaw(snapshot.sidebarRaw) === true) return true;
  const setlist = parseRaw(snapshot.setlistRaw);
  if (Array.isArray(setlist) && setlist.length > 0) return true;
  if (snapshot.lastSongId) return true;
  const ignored = parseRaw(snapshot.ignoredPathsRaw);
  if (Array.isArray(ignored) && ignored.length > 0) return true;
  return false;
}

/**
 * Lê o retrato da configuração guardada. Chamar na primeira
 * renderização, antes de qualquer efeito gravar padrão por cima:
 * é o retrato de como a instalação foi encontrada.
 */
export function loadExistingConfig(): boolean {
  // Só retrato, sem quarentena: quem responde por cada dado
  // corrompido é o carregador dono da chave.
  return detectExistingConfig({
    settingsRaw: readStoredRaw("playright-settings-v1"),
    sidebarRaw: readStoredRaw("playright-sidebar-v1"),
    setlistRaw: readStoredRaw("playright-setlist-v1"),
    lastSongId: readStoredRaw("playright-last-song-v1"),
    ignoredPathsRaw: readStoredRaw("playright-folder-ignored-v1"),
  });
}
