import { useCallback, useEffect, useState } from "react";
import { clampTone } from "../lib/chords";
import {
  loadSetlist,
  moveInSetlist,
  neighborInSetlist,
  removeFromSetlist,
  saveSetlist,
  toggleInSetlist,
  type Setlist,
} from "../lib/setlist";
import {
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
      setSongs((previous) => previous.filter((item) => item.id !== id));
      // Música apagada sai do setlist junto, sem deixar buraco.
      setSetlist((previous) => removeFromSetlist(previous, id));
      if (currentId === id) setCurrentId(null);
    },
    [currentId],
  );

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

  return {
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
    changeTone,
    changeCapo,
    toggleSetlist,
    moveSetlistItem,
    clearSetlist,
    stepInSetlist,
  };
}
