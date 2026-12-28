import { useCallback, useEffect, useState } from "react";
import { clampTone } from "../lib/chords";
import {
  findExistingSong,
  loadLastSongId,
  loadSettings,
  loadSongs,
  newSong,
  saveLastSongId,
  saveSettings,
  saveSongs,
  type Settings,
  type Song,
} from "../lib/songs";

/**
 * Estado da biblioteca e dos ajustes, com persistência.
 * A tela só desenha e chama; quem guarda e lembra é este hook.
 */
export function useLibrary() {
  const [songs, setSongs] = useState<Song[]>(() => loadSongs());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  // Reabre onde parou: a última música, já no tom e capo lembrados.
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
  useEffect(() => saveLastSongId(currentId), [currentId]);
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  const updateCurrent = useCallback(
    (patch: Partial<Song>) => {
      setSongs((previous) =>
        previous.map((song) =>
          song.id === currentId
            ? { ...song, ...patch, updatedAt: Date.now() }
            : song,
        ),
      );
    },
    [currentId],
  );

  const openText = useCallback(
    (text: string, fallbackTitle: string) => {
      // Mesma cifra de novo abre a salva, com tom/capo lembrados — sem cópia.
      const existing = findExistingSong(songs, text);
      if (existing) {
        setCurrentId(existing.id);
        setNotice(
          `“${existing.title}” já estava na biblioteca. Abri a salva, no tom e capo lembrados.`,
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

  return {
    songs,
    settings,
    setSettings,
    current,
    currentId,
    setCurrentId,
    notice,
    setNotice,
    updateCurrent,
    openText,
    removeSong,
    changeTone,
    changeCapo,
  };
}
