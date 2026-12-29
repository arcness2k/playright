import { useCallback, useEffect, useRef, useState } from "react";
import type { FolderScan } from "../lib/folder";
import { browserFolderSource } from "../lib/folderAccess";
import { describeFolderError } from "../lib/folderScan";
import type { FolderHandle, FolderSource } from "../lib/folderSource";
import { loadFolderMeta, saveFolderMeta } from "../lib/folderStorage";

/**
 * Estado do vínculo com a pasta de cifras.
 *
 * "Automaticamente" no navegador tem teto honesto: não há watch de
 * pasta, então relê ao abrir o app, ao voltar o foco para a aba (salvou
 * o .txt no editor e voltou — é aí que a música nova entra) e
 * no botão Atualizar. A permissão pode voltar pendente ao reabrir o
 * navegador; reconfirmar exige clique, e o estado diz isso em vez de
 * falhar calado. Biblioteca, setlist e configurações não dependem
 * disto: qualquer falha aqui deixa tudo como estava.
 */

export type FolderStatus =
  "unsupported" | "none" | "linked" | "needs-permission" | "reading" | "error";

/** Resultado de escolher uma pasta: quem chamou decide o que dizer. */
export type FolderLinkOutcome =
  | { status: "linked"; name: string; fileCount: number; skipped: number }
  | { status: "cancelled" }
  /** Erro com o motivo real, para a tela dizer o que houve. */
  | { status: "error"; name: string; reason: string };

export interface LinkedFolderState {
  status: FolderStatus;
  /** Nome da pasta (nunca o caminho: o app nem sabe onde ela mora). */
  name: string | null;
  lastReadAt: number | null;
  skipped: number;
  /** Motivo da última falha de leitura, em linguagem clara. */
  errorReason: string | null;
}

interface UseLinkedFolderOptions {
  /** Adaptador de pasta; no desktop, leitura nativa no lugar do navegador. */
  source?: FolderSource;
  applyFolderScan: (
    scan: FolderScan,
    options?: { resetSource?: boolean },
  ) => string | null;
  unlinkFolder: () => void;
  setNotice: (notice: string | null) => void;
}

export function useLinkedFolder({
  source = browserFolderSource,
  applyFolderScan,
  unlinkFolder,
  setNotice,
}: UseLinkedFolderOptions) {
  const supported = source.supported();
  const [state, setState] = useState<LinkedFolderState>(() => {
    const meta = loadFolderMeta();
    return {
      status: supported ? (meta ? "needs-permission" : "none") : "unsupported",
      name: meta?.name ?? null,
      lastReadAt: meta?.lastReadAt ?? null,
      skipped: meta?.skipped ?? 0,
      errorReason: null,
    };
  });
  const handleRef = useRef<FolderHandle | null>(null);
  const readingRef = useRef(false);
  // A leitura usa a biblioteca do momento; ref evita reler a pasta só
  // porque uma música mudou de tom.
  const applyRef = useRef(applyFolderScan);
  applyRef.current = applyFolderScan;

  const readNow = useCallback(
    async (
      handle: FolderHandle,
      resetSource = false,
    ): Promise<
      | { message: string | null; scan: FolderScan }
      | { errorReason: string }
      | undefined
    > => {
      if (readingRef.current) return undefined;
      readingRef.current = true;
      setState((previous) => ({ ...previous, status: "reading" }));
      try {
        let scan: FolderScan;
        try {
          scan = await source.read(handle);
        } catch (error) {
          // Pasta movida, apagada ou permissão revogada: estado claro
          // com o motivo real e reconectar, biblioteca intacta.
          const errorReason = describeFolderError(error);
          setState((previous) => ({
            ...previous,
            status: "error",
            name: handle.name,
            errorReason,
          }));
          return { errorReason };
        }
        let message: string | null;
        try {
          message = applyRef.current(scan, { resetSource });
        } catch (error) {
          // Leu a pasta, mas montar a biblioteca falhou: dizer isso,
          // em vez de culpar a leitura e esconder o motivo.
          const errorReason = `a pasta foi lida, mas não consegui montar a biblioteca (${describeFolderError(error)})`;
          setState((previous) => ({
            ...previous,
            status: "error",
            name: handle.name,
            errorReason,
          }));
          return { errorReason };
        }
        const meta = {
          name: handle.name,
          lastReadAt: Date.now(),
          skipped: scan.skipped,
        };
        saveFolderMeta(meta);
        setState({ status: "linked", ...meta, errorReason: null });
        return { message, scan };
      } finally {
        readingRef.current = false;
      }
    },
    [source],
  );

  // Ao abrir: se há vínculo guardado e a permissão continua concedida,
  // relê sozinho. Se está pendente, mostra o estado e espera o clique.
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    void (async () => {
      const handle = await source.restore();
      if (cancelled || !handle) {
        if (!cancelled && !handle)
          setState((previous) =>
            previous.name ? previous : { ...previous, status: "none" },
          );
        return;
      }
      handleRef.current = handle;
      const permission = await source.permission(handle);
      if (cancelled) return;
      if (permission === "granted") void readNow(handle);
      else
        setState((previous) => ({
          ...previous,
          status: "needs-permission",
          name: handle.name,
        }));
    })();
    return () => {
      cancelled = true;
    };
  }, [supported, readNow, source]);

  // Voltou o foco para a aba: provavelmente salvou cifra nova na
  // pasta. Reler aqui é o "automaticamente" que o navegador permite.
  useEffect(() => {
    if (!supported) return;
    const reread = () => {
      const handle = handleRef.current;
      if (!handle || document.visibilityState !== "visible") return;
      void (async () => {
        if ((await source.permission(handle)) === "granted")
          void readNow(handle);
      })();
    };
    window.addEventListener("focus", reread);
    document.addEventListener("visibilitychange", reread);
    return () => {
      window.removeEventListener("focus", reread);
      document.removeEventListener("visibilitychange", reread);
    };
  }, [supported, readNow, source]);

  /** Vincular (ou trocar de pasta): escolha no seletor do navegador. */
  const linkFolder = useCallback(async (): Promise<FolderLinkOutcome> => {
    const handle = await source.pick();
    if (!handle) return { status: "cancelled" };
    handleRef.current = handle;
    try {
      await source.persist(handle);
    } catch {
      // Sem IndexedDB o vínculo vale para esta sessão; a leitura segue.
    }
    // Pasta (re)escolhida: caminho antigo não significa nada aqui.
    // O conteúdo idêntico revincula preservando configuração/setlist.
    const result = await readNow(handle, true);
    if (!result)
      return {
        status: "error",
        name: handle.name,
        reason: "outra leitura da pasta já estava em andamento",
      };
    if ("errorReason" in result)
      return { status: "error", name: handle.name, reason: result.errorReason };
    if (result.message === null && result.scan.files.length > 0)
      setNotice(
        `Pasta “${handle.name}” vinculada. Salve um .txt nela e volte aqui: a música entra sozinha.`,
      );
    return {
      status: "linked",
      name: handle.name,
      fileCount: result.scan.files.length,
      skipped: result.scan.skipped,
    };
  }, [readNow, setNotice, source]);

  /** Um clique reconfirma a permissão e relê. */
  const reconnectFolder = useCallback(async () => {
    const handle = handleRef.current ?? (await source.restore());
    if (!handle) {
      await linkFolder();
      return;
    }
    handleRef.current = handle;
    const permission = await source.requestPermission(handle);
    if (permission !== "granted") {
      setState((previous) => ({
        ...previous,
        status: "needs-permission",
        name: handle.name,
      }));
      setNotice(
        `Sem permissão de leitura, não consigo ver a pasta “${handle.name}”. A biblioteca continua como estava.`,
      );
      return;
    }
    await readNow(handle);
  }, [linkFolder, readNow, setNotice, source]);

  const refreshFolder = useCallback(async () => {
    const handle = handleRef.current;
    if (!handle) return;
    if ((await source.permission(handle)) === "granted") await readNow(handle);
    else setState((previous) => ({ ...previous, status: "needs-permission" }));
  }, [readNow, source]);

  /** Desvincular não apaga música nenhuma: elas voltam a ser manuais. */
  const unlink = useCallback(async () => {
    handleRef.current = null;
    await source.forget();
    saveFolderMeta(null);
    unlinkFolder();
    setState({
      status: supported ? "none" : "unsupported",
      name: null,
      lastReadAt: null,
      skipped: 0,
      errorReason: null,
    });
    setNotice(
      "Pasta desvinculada. As músicas continuam na biblioteca, do jeito que estavam.",
    );
  }, [supported, unlinkFolder, setNotice, source]);

  /**
   * Fallback sem vínculo contínuo (Firefox/Safari): importar a pasta
   * uma vez, com a mesma reconciliação — importar de novo atualiza em
   * vez de duplicar.
   */
  const importFolderOnce = useCallback(
    async (fileList: FileList) => {
      const scan = await source.importOnce(fileList);
      const message = applyRef.current(scan);
      if (!message)
        setNotice(
          scan.files.length === 0
            ? "Nenhum .txt aproveitável nessa pasta. Nada mudou na biblioteca."
            : "Pasta importada: nada novo, a biblioteca já tinha essas cifras.",
        );
      return { fileCount: scan.files.length, skipped: scan.skipped };
    },
    [setNotice, source],
  );

  /**
   * Recomeçar do zero: esquece o vínculo sem aviso e sem tocar nas
   * músicas (quem chama apaga a biblioteca inteira logo em seguida).
   */
  const resetFolder = useCallback(async () => {
    handleRef.current = null;
    await source.forget();
    saveFolderMeta(null);
    setState({
      status: supported ? "none" : "unsupported",
      name: null,
      lastReadAt: null,
      skipped: 0,
      errorReason: null,
    });
  }, [supported, source]);

  return {
    folder: state,
    resetFolder,
    linkFolder,
    reconnectFolder,
    refreshFolder,
    unlinkFolder: unlink,
    importFolderOnce,
  };
}
