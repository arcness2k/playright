import { useCallback, useEffect, useRef, useState } from "react";
import type { FolderScan, SkippedItem } from "../lib/folder";
import { browserFolderSource } from "../lib/folderAccess";
import { describeFolderError } from "../lib/folderScan";
import type { FolderHandle, FolderSource } from "../lib/folderSource";
import { loadFolderMeta, saveFolderMeta } from "../lib/folderStorage";
import { createGenerationGuard } from "../lib/generation";

/**
 * Vínculo com a pasta de cifras. Leituras têm geração: desvincular,
 * trocar de pasta ou recomeçar invalidam qualquer leitura em
 * andamento, e resultado velho não grava nem ressuscita música.
 * Handle novo só substitui o antigo depois de leitura bem-sucedida;
 * pasta vazia ou ilegível não derruba o acompanhamento anterior.
 */
export type FolderStatus =
  | "unsupported"
  | "none"
  | "picking"
  | "linked"
  | "needs-permission"
  | "reading"
  | "importing"
  | "error";

export type FolderLinkOutcome =
  | {
      status: "linked";
      name: string;
      fileCount: number;
      skipped: number;
      skippedItems: SkippedItem[];
    }
  | { status: "cancelled" }
  | { status: "error"; name: string; reason: string }
  | { status: "empty-kept-previous"; name: string; previousName: string };

export interface LinkedFolderState {
  status: FolderStatus;
  name: string | null;
  lastReadAt: number | null;
  skipped: number;
  skippedItems: SkippedItem[];
  errorReason: string | null;
  /** Arquivos já lidos na leitura em andamento. */
  progress: number;
  /** Vínculo vale só nesta sessão (não deu para guardar o handle). */
  sessionOnly: boolean;
}

interface Options {
  source?: FolderSource;
  applyFolderScan: (
    scan: FolderScan,
    options?: { resetSource?: boolean },
  ) => string | null;
  unlinkFolder: () => void;
  setNotice: (
    notice: string | null,
    options?: { persistent?: boolean; summary?: boolean },
  ) => void;
  reportStorage?: (ok: boolean) => void;
}

const FOCUS_REREAD_MIN_MS = 5000;

export function useLinkedFolder({
  source = browserFolderSource,
  applyFolderScan,
  unlinkFolder,
  setNotice,
  reportStorage,
}: Options) {
  const supported = source.supported();
  const [state, setState] = useState<LinkedFolderState>(() => {
    const meta = loadFolderMeta();
    return {
      status: supported ? (meta ? "needs-permission" : "none") : "unsupported",
      name: meta?.name ?? null,
      lastReadAt: meta?.lastReadAt ?? null,
      skipped: meta?.skipped ?? 0,
      skippedItems: [],
      errorReason: null,
      progress: 0,
      sessionOnly: false,
    };
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const handleRef = useRef<FolderHandle | null>(null);
  const generationRef = useRef(createGenerationGuard());
  const lastFocusReadRef = useRef(0);
  const applyRef = useRef(applyFolderScan);
  applyRef.current = applyFolderScan;

  const saveMeta = useCallback(
    (meta: { name: string; lastReadAt: number; skipped: number } | null) => {
      const ok = saveFolderMeta(meta);
      reportStorage?.(ok);
      return ok;
    },
    [reportStorage],
  );

  type ReadResult =
    | { message: string | null; scan: FolderScan }
    | { errorReason: string }
    | { stale: true };

  const readHandle = useCallback(
    async (
      handle: FolderHandle,
      generation: number,
      resetSource = false,
      apply = true,
    ): Promise<ReadResult> => {
      setState((prev) => ({ ...prev, status: "reading", progress: 0 }));
      let scan: FolderScan;
      try {
        scan = await source.read(handle, (read) => {
          if (generationRef.current.isCurrent(generation))
            setState((prev) =>
              prev.status === "reading" ? { ...prev, progress: read } : prev,
            );
        });
      } catch (error) {
        if (!generationRef.current.isCurrent(generation))
          return { stale: true };
        return { errorReason: describeFolderError(error) };
      }
      if (!generationRef.current.isCurrent(generation)) return { stale: true };
      if (!apply) return { message: null, scan };
      let message: string | null;
      try {
        message = applyRef.current(scan, { resetSource });
      } catch (error) {
        return {
          errorReason: `a pasta foi lida, mas não consegui montar a biblioteca (${describeFolderError(error)})`,
        };
      }
      if (!generationRef.current.isCurrent(generation)) return { stale: true };
      return { message, scan };
    },
    [source],
  );

  const markLinked = useCallback(
    (handle: FolderHandle, scan: FolderScan, sessionOnly: boolean) => {
      const meta = {
        name: handle.name,
        lastReadAt: Date.now(),
        skipped: scan.skipped,
      };
      saveMeta(meta);
      setState({
        status: "linked",
        ...meta,
        skippedItems: scan.skippedItems ?? [],
        errorReason: null,
        progress: 0,
        sessionOnly,
      });
    },
    [saveMeta],
  );

  // Ao abrir: restaura o handle; perdido ou ilegível é dito, não some.
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    const generation = generationRef.current.current();
    void (async () => {
      let handle: FolderHandle | null;
      try {
        handle = await source.restore();
      } catch (error) {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          status: prev.name ? "error" : "none",
          errorReason: prev.name
            ? `não consegui recuperar o vínculo guardado (${describeFolderError(error)}). Reconecte a pasta para voltar a acompanhar.`
            : null,
        }));
        return;
      }
      if (cancelled || !generationRef.current.isCurrent(generation)) return;
      if (!handle) {
        setState((prev) =>
          prev.name
            ? {
                ...prev,
                status: "error",
                errorReason:
                  "o vínculo guardado com esta pasta se perdeu neste navegador. Reconecte a pasta para voltar a acompanhar — a biblioteca continua como estava.",
              }
            : { ...prev, status: "none" },
        );
        return;
      }
      handleRef.current = handle;
      const permission = await source.permission(handle);
      if (cancelled || !generationRef.current.isCurrent(generation)) return;
      if (permission !== "granted") {
        setState((prev) => ({
          ...prev,
          status: "needs-permission",
          name: handle.name,
        }));
        return;
      }
      const result = await readHandle(handle, generation);
      if ("stale" in result) return;
      if ("errorReason" in result) {
        setState((prev) => ({
          ...prev,
          status: "error",
          name: handle.name,
          errorReason: result.errorReason,
          progress: 0,
        }));
        return;
      }
      markLinked(handle, result.scan, stateRef.current.sessionOnly);
    })();
    return () => {
      cancelled = true;
    };
    // Só na abertura: reler por foco é o efeito abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, source]);

  // Foco de volta: relê, mas sem repetição imediata a cada alt-tab.
  useEffect(() => {
    if (!supported) return;
    const reread = () => {
      const handle = handleRef.current;
      if (!handle || document.visibilityState !== "visible") return;
      if (stateRef.current.status === "reading") return;
      const now = Date.now();
      if (now - lastFocusReadRef.current < FOCUS_REREAD_MIN_MS) return;
      lastFocusReadRef.current = now;
      const generation = generationRef.current.current();
      void (async () => {
        if ((await source.permission(handle)) !== "granted") return;
        if (!generationRef.current.isCurrent(generation)) return;
        const result = await readHandle(handle, generation);
        if ("stale" in result) return;
        if ("errorReason" in result) {
          setState((prev) => ({
            ...prev,
            status: "error",
            name: handle.name,
            errorReason: result.errorReason,
            progress: 0,
          }));
          return;
        }
        markLinked(handle, result.scan, stateRef.current.sessionOnly);
      })();
    };
    window.addEventListener("focus", reread);
    document.addEventListener("visibilitychange", reread);
    return () => {
      window.removeEventListener("focus", reread);
      document.removeEventListener("visibilitychange", reread);
    };
  }, [supported, source, readHandle, markLinked]);

  const linkFolder = useCallback(async (): Promise<FolderLinkOutcome> => {
    const previousHandle = handleRef.current;
    const previousState = stateRef.current;
    // Escolher não é ler: enquanto o seletor está aberto, nada de "Lendo".
    setState((prev) => ({ ...prev, status: "picking", progress: 0 }));
    const picked = await source.pick();
    if (picked.status === "cancelled") {
      setState(previousState);
      return { status: "cancelled" };
    }
    if (picked.status === "error") {
      setState(previousState);
      setNotice(`Não consegui abrir o seletor de pasta: ${picked.reason}.`);
      return {
        status: "error",
        name: previousState.name ?? "",
        reason: picked.reason,
      };
    }
    const handle = picked.handle;
    const generation = generationRef.current.advance();
    const result = await readHandle(handle, generation, true, false);
    if ("stale" in result) return { status: "cancelled" };
    if ("errorReason" in result) {
      // Handle novo não substitui o antigo sem leitura boa.
      generationRef.current.advance();
      handleRef.current = previousHandle;
      setState({
        ...previousState,
        status: previousHandle ? previousState.status : "error",
        name: previousHandle ? previousState.name : handle.name,
        errorReason: result.errorReason,
        progress: 0,
      });
      return { status: "error", name: handle.name, reason: result.errorReason };
    }
    if (result.scan.files.length === 0 && previousHandle) {
      // Trocar para pasta vazia não perde o acompanhamento anterior.
      generationRef.current.advance();
      handleRef.current = previousHandle;
      setState({ ...previousState, progress: 0 });
      setNotice(
        `A pasta “${handle.name}” não tem nenhum .txt de cifra, então continuei acompanhando “${previousState.name ?? previousHandle.name}”. Nada mudou.`,
        { summary: true },
      );
      return {
        status: "empty-kept-previous",
        name: handle.name,
        previousName: previousState.name ?? previousHandle.name,
      };
    }
    // Só agora, com leitura boa e pasta aceita, a biblioteca muda.
    try {
      result.message = applyRef.current(result.scan, { resetSource: true });
    } catch (error) {
      generationRef.current.advance();
      handleRef.current = previousHandle;
      setState({ ...previousState, progress: 0 });
      return {
        status: "error",
        name: handle.name,
        reason: `a pasta foi lida, mas não consegui montar a biblioteca (${describeFolderError(error)})`,
      };
    }
    handleRef.current = handle;
    let sessionOnly = false;
    try {
      await source.persist(handle);
    } catch (error) {
      sessionOnly = true;
      setNotice(
        `Pasta “${handle.name}” vinculada só nesta sessão: não consegui guardar o vínculo neste computador (${describeFolderError(error)}). Ao reabrir, vincule de novo.`,
        { persistent: true },
      );
    }
    if (!generationRef.current.isCurrent(generation))
      return { status: "cancelled" };
    markLinked(handle, result.scan, sessionOnly);
    if (result.message === null && result.scan.files.length > 0 && !sessionOnly)
      setNotice(
        `Pasta “${handle.name}” vinculada. Salve um .txt nela e volte aqui: a música entra sozinha.`,
        { summary: true },
      );
    return {
      status: "linked",
      name: handle.name,
      fileCount: result.scan.files.length,
      skipped: result.scan.skipped,
      skippedItems: result.scan.skippedItems ?? [],
    };
  }, [markLinked, readHandle, setNotice, source]);

  const reconnectFolder = useCallback(async () => {
    const generation = generationRef.current.current();
    let handle = handleRef.current;
    if (!handle) {
      try {
        handle = await source.restore();
      } catch {
        handle = null;
      }
    }
    if (!handle) {
      await linkFolder();
      return;
    }
    handleRef.current = handle;
    const permission = await source.requestPermission(handle);
    if (!generationRef.current.isCurrent(generation)) return;
    if (permission !== "granted") {
      setState((prev) => ({
        ...prev,
        status: "needs-permission",
        name: handle.name,
      }));
      setNotice(
        `Sem permissão de leitura, não consigo ver a pasta “${handle.name}”. A biblioteca continua como estava.`,
        { persistent: true },
      );
      return;
    }
    const result = await readHandle(handle, generation);
    if ("stale" in result) return;
    if ("errorReason" in result) {
      setState((prev) => ({
        ...prev,
        status: "error",
        name: handle.name,
        errorReason: result.errorReason,
        progress: 0,
      }));
      return;
    }
    markLinked(handle, result.scan, stateRef.current.sessionOnly);
  }, [linkFolder, markLinked, readHandle, setNotice, source]);

  const refreshFolder = useCallback(async () => {
    const handle = handleRef.current;
    if (!handle) return;
    const generation = generationRef.current.current();
    if ((await source.permission(handle)) !== "granted") {
      setState((prev) => ({ ...prev, status: "needs-permission" }));
      return;
    }
    lastFocusReadRef.current = Date.now();
    const result = await readHandle(handle, generation);
    if ("stale" in result) return;
    if ("errorReason" in result) {
      setState((prev) => ({
        ...prev,
        status: "error",
        name: handle.name,
        errorReason: result.errorReason,
        progress: 0,
      }));
      return;
    }
    markLinked(handle, result.scan, stateRef.current.sessionOnly);
  }, [markLinked, readHandle, source]);

  const forgetLink = useCallback(async () => {
    generationRef.current.advance();
    handleRef.current = null;
    try {
      await source.forget();
    } catch (error) {
      setNotice(
        `Desvinculei aqui, mas não consegui apagar o vínculo guardado (${describeFolderError(error)}). Se ele voltar ao reabrir, desvincule de novo.`,
      );
    }
    saveMeta(null);
    setState({
      status: supported ? "none" : "unsupported",
      name: null,
      lastReadAt: null,
      skipped: 0,
      skippedItems: [],
      errorReason: null,
      progress: 0,
      sessionOnly: false,
    });
  }, [saveMeta, setNotice, source, supported]);

  const unlink = useCallback(async () => {
    await forgetLink();
    unlinkFolder();
    setNotice(
      "Pasta desvinculada. As músicas continuam na biblioteca como manuais, e a lista de arquivos ignorados foi limpa: se vincular de novo, eles podem voltar.",
      { summary: true },
    );
  }, [forgetLink, setNotice, unlinkFolder]);

  const importFolderOnce = useCallback(
    async (fileList: FileList) => {
      const generation = generationRef.current.current();
      setState((prev) => ({ ...prev, status: "importing", progress: 0 }));
      try {
        const scan = await source.importOnce(fileList, (read) => {
          if (generationRef.current.isCurrent(generation))
            setState((prev) =>
              prev.status === "importing" ? { ...prev, progress: read } : prev,
            );
        });
        if (!generationRef.current.isCurrent(generation))
          return {
            fileCount: 0,
            skipped: 0,
            skippedItems: [] as SkippedItem[],
          };
        const message = applyRef.current(scan);
        setState((prev) => ({
          ...prev,
          status: supported ? (prev.name ? "linked" : "none") : "unsupported",
          skipped: scan.skipped,
          skippedItems: scan.skippedItems ?? [],
          progress: 0,
          errorReason: null,
        }));
        if (!message)
          setNotice(
            scan.files.length === 0
              ? "Nenhum .txt aproveitável nessa pasta. Nada mudou na biblioteca."
              : "Pasta importada: nada novo, a biblioteca já tinha essas cifras.",
            { summary: true },
          );
        return {
          fileCount: scan.files.length,
          skipped: scan.skipped,
          skippedItems: scan.skippedItems ?? [],
        };
      } catch (error) {
        setState((prev) => ({
          ...prev,
          status: supported ? (prev.name ? "error" : "none") : "unsupported",
          progress: 0,
          errorReason: describeFolderError(error),
        }));
        setNotice(
          `Não consegui importar a pasta: ${describeFolderError(error)}. A biblioteca continua como estava.`,
        );
        return { fileCount: 0, skipped: 0, skippedItems: [] as SkippedItem[] };
      }
    },
    [setNotice, source, supported],
  );

  const resetFolder = useCallback(async () => {
    await forgetLink();
  }, [forgetLink]);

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
