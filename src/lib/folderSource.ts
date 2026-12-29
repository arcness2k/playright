import type { FolderScan } from "./folder";

/**
 * Fronteira do acesso à pasta vinculada.
 *
 * Hoje o adaptador é o File System Access do navegador
 * (folderAccess.ts). Amanhã, com o PlayRight condensado num .exe
 * instalável rodando direto na máquina, o adaptador vira leitura
 * nativa com vigia de verdade — e só ele troca: reconciliação,
 * biblioteca e setlist falam com esta interface, não com o navegador.
 * Por isso nenhum tipo do navegador (handle, permissão) passa daqui.
 */

/** Handle opaco da pasta: o app só conhece o nome dela. */
export interface FolderHandle {
  readonly name: string;
}

export type FolderPermissionState = "granted" | "prompt" | "denied";

/**
 * Resultado de escolher a pasta. Cancelar é mudar de ideia, não é
 * erro — e erro de verdade vem com o motivo, para a tela não dizer
 * "não consegui" sem dizer por quê.
 */
export type FolderPickResult =
  | { status: "picked"; handle: FolderHandle }
  | { status: "cancelled" }
  | { status: "error"; reason: string };

export interface FolderSource {
  /** Este ambiente sabe vincular pasta de forma contínua? */
  supported(): boolean;
  /** Ele escolhe a pasta: escolhida, cancelada ou erro com motivo. */
  pick(): Promise<FolderPickResult>;
  permission(handle: FolderHandle): Promise<FolderPermissionState>;
  /** Reconfirmar permissão pode exigir gesto; chamar só de clique. */
  requestPermission(handle: FolderHandle): Promise<FolderPermissionState>;
  /**
   * Lê os .txt da pasta e subpastas. Só leitura, nunca escrita.
   * `onProgress` é chamado a cada arquivo lido, com a contagem.
   */
  read(
    handle: FolderHandle,
    onProgress?: (read: number) => void,
  ): Promise<FolderScan>;
  /**
   * Guarda o vínculo para a próxima abertura. Falha lança erro:
   * vínculo que não guardou não pode parecer guardado.
   */
  persist(handle: FolderHandle): Promise<void>;
  /**
   * Recupera o vínculo guardado. Null só quando não há handle
   * guardado; falha de leitura lança erro, não vira "sem vínculo".
   */
  restore(): Promise<FolderHandle | null>;
  /** Esquece o vínculo guardado. Falha lança erro. */
  forget(): Promise<void>;
  /**
   * Fallback onde não há vínculo contínuo: importar a pasta uma vez.
   * No desktop isto some — vínculo de verdade dispensa o remendo.
   * `onProgress` é chamado a cada arquivo lido, com a contagem.
   */
  importOnce(
    fileList: FileList,
    onProgress?: (read: number) => void,
  ): Promise<FolderScan>;
}
