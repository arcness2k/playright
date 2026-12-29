import { useCallback, useEffect, useRef, useState } from "react";
import { mergeBackup, type PlayRightBackup } from "../lib/backup";
import { clampTone } from "../lib/chords";
import {
  reconcileFolder,
  unlinkFolderSongs,
  type FolderScan,
} from "../lib/folder";
import {
  clearFolderStorage,
  loadIgnoredPaths,
  saveIgnoredPaths,
} from "../lib/folderStorage";
import {
  clearSetlistStorage,
  loadSetlist,
  moveInSetlist,
  neighborInSetlist,
  removeFromSetlist,
  saveSetlist,
  toggleInSetlist,
  type Setlist,
} from "../lib/setlist";
import {
  clearLibraryStorage,
  DEFAULT_SETTINGS,
  findExistingSong,
  guessTitleArtist,
  loadLastSongId,
  loadSettings,
  loadSongs,
  newSong,
  saveLastSongId,
  saveSettings,
  saveSongs,
  updateSong,
  type Settings,
  type Song,
  type SongDisplay,
} from "../lib/songs";
import { takeQuarantineNotices } from "../lib/storage";

/**
 * Biblioteca, setlist e tema, com persistência. Guardar nunca falha
 * em silêncio: escrita devolve sucesso/falha e a falha vira aviso
 * único e persistente, com saída prática (exportar backup), sem
 * repetir a cada tecla. Avisos formam fila simples: nenhum
 * sobrescreve o outro.
 */
export interface AppNotice {
  id: number;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}
let noticeSeq = 0;

export function useLibrary() {
  const [initial] = useState(() => {
    const songs = loadSongs();
    const settings = loadSettings();
    const setlist = loadSetlist(new Set(songs.map((s) => s.id)));
    const lastId = loadLastSongId();
    const ignoredPaths = loadIgnoredPaths();
    return {
      songs,
      settings,
      setlist,
      ignoredPaths,
      currentId: lastId && songs.some((s) => s.id === lastId) ? lastId : null,
      quarantineNotices: takeQuarantineNotices(),
    };
  });
  const [songs, setSongs] = useState<Song[]>(initial.songs);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [setlist, setSetlist] = useState<Setlist>(initial.setlist);
  const [currentId, setCurrentId] = useState<string | null>(initial.currentId);
  const [ignoredPaths, setIgnoredPaths] = useState<string[]>([
    ...initial.ignoredPaths,
  ]);
  const [notices, setNotices] = useState<AppNotice[]>(() =>
    initial.quarantineNotices.map((text) => ({ id: ++noticeSeq, text })),
  );
  const [storageWarning, setStorageWarning] = useState(false);
  const songsRef = useRef(songs);
  songsRef.current = songs;
  const setlistRef = useRef(setlist);
  setlistRef.current = setlist;
  const ignoredRef = useRef(new Set(initial.ignoredPaths));
  const suppressSongsSaveRef = useRef(false);
  const current = songs.find((s) => s.id === currentId) ?? null;
  const notice = notices[0] ?? null;

  const pushNotice = useCallback(
    (text: string, action?: { label: string; onAction: () => void }) => {
      setNotices((prev) =>
        prev.some((n) => n.text === text)
          ? prev
          : [
              ...prev,
              {
                id: ++noticeSeq,
                text,
                actionLabel: action?.label,
                onAction: action?.onAction,
              },
            ],
      );
    },
    [],
  );
  const setNotice = useCallback(
    (text: string | null) => {
      if (text) pushNotice(text);
      else setNotices((prev) => prev.slice(1));
    },
    [pushNotice],
  );
  const dismissNotice = useCallback(
    () => setNotices((prev) => prev.slice(1)),
    [],
  );
  const reportStorage = useCallback((ok: boolean) => {
    if (!ok) setStorageWarning(true);
  }, []);

  // Biblioteca grava com respiro: arrastar a fonte não serializa tudo
  // a cada pixel; esconder/fechar a aba descarrega o pendente.
  const pendingSongsRef = useRef<Song[] | null>(null);
  const flushSongs = useCallback(() => {
    const pending = pendingSongsRef.current;
    if (!pending) return;
    pendingSongsRef.current = null;
    setStorageWarning(!saveSongs(pending));
  }, []);
  const firstSongs = useRef(true);
  useEffect(() => {
    if (firstSongs.current) {
      firstSongs.current = false;
      return;
    }
    if (suppressSongsSaveRef.current) {
      suppressSongsSaveRef.current = false;
      pendingSongsRef.current = null;
      return;
    }
    pendingSongsRef.current = songs;
    const timer = window.setTimeout(flushSongs, 400);
    return () => window.clearTimeout(timer);
  }, [songs, flushSongs]);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") flushSongs();
    };
    window.addEventListener("beforeunload", flushSongs);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", flushSongs);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [flushSongs]);

  const firstSettings = useRef(true);
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    if (firstSettings.current) {
      firstSettings.current = false;
      return;
    }
    reportStorage(saveSettings(settings));
  }, [settings, reportStorage]);
  const firstSetlist = useRef(true);
  useEffect(() => {
    if (firstSetlist.current) {
      firstSetlist.current = false;
      return;
    }
    reportStorage(saveSetlist(setlist));
  }, [setlist, reportStorage]);
  const firstLast = useRef(true);
  useEffect(() => {
    if (firstLast.current) {
      firstLast.current = false;
      return;
    }
    reportStorage(saveLastSongId(currentId));
  }, [currentId, reportStorage]);

  const saveIgnored = useCallback(
    (paths: ReadonlySet<string>) => {
      ignoredRef.current = new Set(paths);
      setIgnoredPaths([...paths]);
      reportStorage(saveIgnoredPaths(paths));
    },
    [reportStorage],
  );
  const updateCurrent = useCallback(
    (patch: Partial<Song>) => {
      if (currentId) setSongs((prev) => updateSong(prev, currentId, patch));
    },
    [currentId],
  );
  const updateCurrentDisplay = useCallback(
    (display: SongDisplay) => updateCurrent({ display }),
    [updateCurrent],
  );
  const openText = useCallback(
    (text: string, fallbackTitle: string) => {
      const existing = findExistingSong(songsRef.current, text);
      if (existing) {
        setCurrentId(existing.id);
        pushNotice(
          `“${existing.title}” já estava na biblioteca. Abri a salva, do jeito que você deixou.`,
        );
        return;
      }
      const song = newSong(text, fallbackTitle);
      setSongs((prev) => [song, ...prev]);
      setCurrentId(song.id);
    },
    [pushNotice],
  );
  const removeSong = useCallback(
    (id: string) => {
      const song = songsRef.current.find((s) => s.id === id);
      if (song?.folderPath) {
        const next = new Set(ignoredRef.current);
        next.add(song.folderPath);
        saveIgnored(next);
      }
      setSongs((prev) => prev.filter((s) => s.id !== id));
      setSetlist((prev) => removeFromSetlist(prev, id));
      if (currentId === id) setCurrentId(null);
    },
    [currentId, saveIgnored],
  );
  const restoreIgnoredPath = useCallback(
    (path: string) => {
      const next = new Set(ignoredRef.current);
      next.delete(path);
      saveIgnored(next);
      pushNotice(
        `“${path}” volta a entrar na próxima leitura da pasta. “Atualizar agora” traz já.`,
      );
    },
    [pushNotice, saveIgnored],
  );
  const applyFolderScan = useCallback(
    (scan: FolderScan, options: { resetSource?: boolean } = {}) => {
      const result = reconcileFolder(songsRef.current, scan, {
        ignoredPaths: ignoredRef.current,
        resetSource: options.resetSource,
      });
      if (result.songs !== songsRef.current) setSongs(result.songs);
      if (result.message) pushNotice(result.message);
      return result.message;
    },
    [pushNotice],
  );
  const unlinkFolder = useCallback(() => {
    saveIgnored(new Set());
    setSongs((prev) => unlinkFolderSongs(prev));
  }, [saveIgnored]);
  const detachCurrentFromFolder = useCallback(() => {
    const song = songsRef.current.find((s) => s.id === currentId);
    if (!song?.folderPath) return;
    const next = new Set(ignoredRef.current);
    next.add(song.folderPath);
    saveIgnored(next);
    updateCurrent({ folderPath: null, folderMissing: false });
    pushNotice(
      `“${song.title}” agora é manual: editar aqui não é mais substituído pela pasta. O arquivo “${song.folderPath}” não volta sozinho — desfazer fica na lista de ignorados.`,
    );
  }, [currentId, pushNotice, saveIgnored, updateCurrent]);
  const saveEdit = useCallback(
    (text: string, title: string, artist: string) => {
      const song = songsRef.current.find((s) => s.id === currentId);
      if (!song) return;
      if (song.folderPath) {
        updateCurrent({ text });
        return;
      }
      const guessed = guessTitleArtist(text, song.title);
      updateCurrent({
        text,
        title: title.trim() || guessed.title,
        artist: artist.trim() || guessed.artist,
      });
    },
    [currentId, updateCurrent],
  );
  const changeTone = useCallback(
    (delta: number) => {
      if (!current) return;
      const next = clampTone(current.tone + delta);
      if (next === current.tone)
        pushNotice(
          delta > 0 ? "Tom no limite de subida." : "Tom no limite de descida.",
        );
      else updateCurrent({ tone: next });
    },
    [current, pushNotice, updateCurrent],
  );
  const changeCapo = useCallback(
    (delta: number) => {
      if (!current) return;
      const next = Math.min(11, Math.max(0, current.capo + delta));
      if (next === current.capo)
        pushNotice(delta > 0 ? "Capo na última casa." : "Capo já está fora.");
      else updateCurrent({ capo: next });
    },
    [current, pushNotice, updateCurrent],
  );
  const toggleSetlist = useCallback(
    (id: string) => setSetlist((prev) => toggleInSetlist(prev, id)),
    [],
  );
  const moveSetlistItem = useCallback(
    (id: string, delta: number) =>
      setSetlist((prev) => moveInSetlist(prev, id, delta)),
    [],
  );
  const clearSetlist = useCallback(() => {
    const cleared = setlistRef.current;
    if (cleared.length === 0) return;
    setSetlist([]);
    pushNotice("Setlist limpo. As músicas continuam na biblioteca.", {
      label: "Desfazer",
      onAction: () => setSetlist(cleared),
    });
  }, [pushNotice]);
  const stepInSetlist = useCallback(
    (delta: number) => {
      const target = neighborInSetlist(setlist, currentId, delta);
      if (target) setCurrentId(target);
      else if (setlist.length > 0 && currentId && setlist.includes(currentId))
        pushNotice(delta > 0 ? "Última do setlist." : "Primeira do setlist.");
    },
    [setlist, currentId, pushNotice],
  );
  const importBackup = useCallback(
    (backup: PlayRightBackup, mode: "merge" | "replace") => {
      const result = mergeBackup(
        {
          songs: songsRef.current,
          setlist: setlistRef.current,
          ignoredPaths: ignoredRef.current,
        },
        backup,
        mode,
      );
      setSongs(result.songs);
      setSetlist(result.setlist);
      saveIgnored(new Set(result.ignoredPaths));
      if (mode === "replace") {
        setSettings({ theme: backup.theme });
        setCurrentId((prev) =>
          prev && result.songs.some((s) => s.id === prev) ? prev : null,
        );
      }
      pushNotice(
        mode === "replace"
          ? `Backup restaurado: ${result.songs.length} ${result.songs.length === 1 ? "cifra" : "cifras"} na biblioteca.`
          : `Backup mesclado sem apagar nada: ${result.added} ${result.added === 1 ? "cifra nova" : "cifras novas"}, ${result.updated} ${result.updated === 1 ? "atualizada" : "atualizadas"}.`,
      );
    },
    [pushNotice, saveIgnored],
  );
  const resetLibrary = useCallback(() => {
    suppressSongsSaveRef.current = true;
    pendingSongsRef.current = null;
    ignoredRef.current = new Set();
    reportStorage(
      clearLibraryStorage() && clearSetlistStorage() && clearFolderStorage(),
    );
    setSongs([]);
    setSetlist([]);
    setSettings({ ...DEFAULT_SETTINGS });
    setCurrentId(null);
    setIgnoredPaths([]);
    setNotices([]);
  }, [reportStorage]);

  return {
    resetLibrary,
    songs,
    settings,
    setSettings,
    setlist,
    current,
    currentId,
    setCurrentId,
    notice,
    setNotice,
    pushNotice,
    dismissNotice,
    storageWarning,
    dismissStorageWarning: () => setStorageWarning(false),
    reportStorage,
    ignoredPaths,
    restoreIgnoredPath,
    updateCurrent,
    updateCurrentDisplay,
    openText,
    removeSong,
    applyFolderScan,
    unlinkFolder,
    detachCurrentFromFolder,
    saveEdit,
    changeTone,
    changeCapo,
    toggleSetlist,
    moveSetlistItem,
    clearSetlist,
    stepInSetlist,
    importBackup,
    flushSongs,
  };
}
