import { useCallback, useEffect, useRef, useState } from "react";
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

/**
 * Estado da biblioteca, do setlist e do tema, com persistência.
 * A tela só desenha e chama; quem guarda e lembra é este hook.
 * Fonte/caber/espaçamento moram na música, não aqui.
 */
export function useLibrary() {
  const [songs, setSongs] = useState<Song[]>(() => loadSongs());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [setlist, setSetlist] = useState<Setlist>(() =>
    loadSetlist(new Set(loadSongs().map((song) => song.id))),
  );
  // Reabre onde parou: a última música, já na configuração lembrada dela.
  const [currentId, setCurrentId] = useState<string | null>(() => {
    const lastId = loadLastSongId();
    return lastId && loadSongs().some((song) => song.id === lastId)
      ? lastId
      : null;
  });
  const [notice, setNotice] = useState<string | null>(null);
  // Caminhos da pasta apagados da biblioteca de propósito.
  const ignoredPathsRef = useRef<Set<string>>(loadIgnoredPaths());

  const current = songs.find((song) => song.id === currentId) ?? null;

  useEffect(() => saveSongs(songs), [songs]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveSetlist(setlist), [setlist]);
  useEffect(() => saveLastSongId(currentId), [currentId]);
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  const updateCurrent = useCallback(
    (patch: Partial<Song>) => {
      if (currentId) {
        setSongs((previous) => updateSong(previous, currentId, patch));
      }
    },
    [currentId],
  );

  /** Ajuste de exibição é da música aberta, e só dela. Sem botão salvar. */
  const updateCurrentDisplay = useCallback(
    (display: SongDisplay) => updateCurrent({ display }),
    [updateCurrent],
  );

  const openText = useCallback(
    (text: string, fallbackTitle: string) => {
      // Mesma cifra de novo abre a salva, com a configuração lembrada.
      const existing = findExistingSong(songs, text);
      if (existing) {
        setCurrentId(existing.id);
        setNotice(
          `“${existing.title}” já estava na biblioteca. Abri a salva, do jeito que você deixou.`,
        );
        return;
      }
      const song = newSong(text, fallbackTitle);
      setSongs((previous) => [song, ...previous]);
      setCurrentId(song.id);
      setNotice(null);
    },
    [songs],
  );

  const removeSong = useCallback(
    (id: string) => {
      // Apagar música da pasta é decisão de quem usa: a próxima leitura não
      // ressuscita o arquivo. Desvincular a pasta limpa essa lista.
      const song = songs.find((item) => item.id === id);
      if (song?.folderPath) {
        ignoredPathsRef.current.add(song.folderPath);
        saveIgnoredPaths(ignoredPathsRef.current);
      }
      setSongs((previous) => previous.filter((item) => item.id !== id));
      // Música apagada sai do setlist junto, sem deixar buraco.
      setSetlist((previous) => removeFromSetlist(previous, id));
      if (currentId === id) setCurrentId(null);
    },
    [currentId, songs],
  );

  /**
   * Aplica uma leitura da pasta vinculada à biblioteca. Resumo só
   * quando algo mudou; leitura sem mudança é silêncio. Devolve a
   * mensagem para quem chamou decidir o aviso de primeira vez.
   */
  const applyFolderScan = useCallback(
    (scan: FolderScan, options: { resetSource?: boolean } = {}) => {
      const result = reconcileFolder(songs, scan, {
        ignoredPaths: ignoredPathsRef.current,
        resetSource: options.resetSource,
      });
      if (result.songs !== songs) setSongs(result.songs);
      if (result.message) setNotice(result.message);
      return result.message;
    },
    [songs],
  );

  /** Desvincular não apaga música: elas voltam a ser manuais. */
  const unlinkFolder = useCallback(() => {
    ignoredPathsRef.current = new Set();
    saveIgnoredPaths(ignoredPathsRef.current);
    setSongs((previous) => unlinkFolderSongs(previous));
  }, []);

  const changeTone = useCallback(
    (delta: number) => {
      if (current) updateCurrent({ tone: clampTone(current.tone + delta) });
    },
    [current, updateCurrent],
  );

  const changeCapo = useCallback(
    (delta: number) => {
      if (current) {
        updateCurrent({
          capo: Math.min(11, Math.max(0, current.capo + delta)),
        });
      }
    },
    [current, updateCurrent],
  );

  const toggleSetlist = useCallback((id: string) => {
    setSetlist((previous) => toggleInSetlist(previous, id));
  }, []);

  const moveSetlistItem = useCallback((id: string, delta: number) => {
    setSetlist((previous) => moveInSetlist(previous, id, delta));
  }, []);

  const clearSetlist = useCallback(() => setSetlist([]), []);

  /**
   * Trocar de música no setlist é gesto próprio (PageDown/PageUp),
   * nunca efeito colateral do Espaço. Nas pontas, para.
   */
  const stepInSetlist = useCallback(
    (delta: number) => {
      const target = neighborInSetlist(setlist, currentId, delta);
      if (target) setCurrentId(target);
    },
    [setlist, currentId],
  );

  /**
   * Recomeçar do zero, como outra pessoa abrindo pela primeira vez:
   * biblioteca, setlist, tema e caminhos ignorados somem. A pasta
   * vinculada é esquecida por quem chama (useLinkedFolder), e os
   * arquivos .txt dela nunca são tocados.
   */
  const resetLibrary = useCallback(() => {
    ignoredPathsRef.current = new Set();
    clearLibraryStorage();
    clearSetlistStorage();
    clearFolderStorage();
    setSongs([]);
    setSetlist([]);
    setSettings({ ...DEFAULT_SETTINGS });
    setCurrentId(null);
    setNotice(null);
  }, []);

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
    updateCurrent,
    updateCurrentDisplay,
    openText,
    removeSong,
    applyFolderScan,
    unlinkFolder,
    changeTone,
    changeCapo,
    toggleSetlist,
    moveSetlistItem,
    clearSetlist,
    stepInSetlist,
  };
}
