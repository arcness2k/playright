import {
  parseStored,
  quarantineStored,
  readStoredRaw,
  removeStored,
  writeStored,
} from "./storage";

/**
 * Lateral recolhível: expandida é preparação (biblioteca, setlist,
 * busca); recolhida vira um trilho fino com os números do setlist,
 * para trocar de música sem sair do palco e devolver a largura à
 * cifra. A escolha fora do palco é lembrada; no palco o trilho é o
 * padrão, porque ali quem manda é a música.
 */
const SIDEBAR_KEY = "playright-sidebar-v1";

/**
 * Dado guardado é dado, não verdade: só `true` recolhe. Qualquer
 * outra coisa — lixo, versão antiga, ausência — abre expandida, que
 * é onde quem chega pela primeira vez se orienta.
 */
export function sanitizeSidebarCollapsed(value: unknown): boolean {
  return value === true;
}

/**
 * Valor guardado que não é `true`/`false` é corrupção: vai para a
 * quarentena e a lateral abre expandida. Ausência abre expandida
 * sem aviso.
 */
export function loadSidebarCollapsed(): boolean {
  const raw = readStoredRaw(SIDEBAR_KEY);
  if (raw === null) return false;
  const parsed = parseStored(raw);
  if (!parsed.ok || typeof parsed.value !== "boolean") {
    quarantineStored(
      SIDEBAR_KEY,
      raw,
      "A preferência da lateral guardada estava corrompida e voltou ao padrão expandido",
    );
    return false;
  }
  return sanitizeSidebarCollapsed(parsed.value);
}

/** `false` = não gravou; a escolha vale só para esta sessão. */
export function saveSidebarCollapsed(collapsed: boolean): boolean {
  return writeStored(SIDEBAR_KEY, JSON.stringify(collapsed));
}

/** Recomeçar do zero: lateral volta expandida, como na instalação. */
export function clearSidebarCollapsed(): boolean {
  return removeStored(SIDEBAR_KEY);
}
