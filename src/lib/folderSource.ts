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

export interface FolderSource {
  /** Este ambiente sabe vincular pasta de forma contínua? */
  supported(): boolean;
  /** Ele escolhe a pasta; null = cancelou. */
  pick(): Promise<FolderHandle | null>;
  permission(handle: FolderHandle): Promise<FolderPermissionState>;
  /** Reconfirmar permissão pode exigir gesto; chamar só de clique. */
  requestPermission(handle: FolderHandle): Promise<FolderPermissionState>;
  /** Lê os .txt da pasta e subpastas. Só leitura, nunca escrita. */
  read(handle: FolderHandle): Promise<FolderScan>;
  /** Guarda o vínculo para a próxima abertura. */
  persist(handle: FolderHandle): Promise<void>;
  restore(): Promise<FolderHandle | null>;
  forget(): Promise<void>;
  /**
   * Fallback onde não há vínculo contínuo: importar a pasta uma vez.
   * No desktop isto some — vínculo de verdade dispensa o remendo.
   */
  importOnce(fileList: FileList): Promise<FolderScan>;
}
