import type { ChangeEvent, Dispatch, RefObject, SetStateAction } from "react";
import { declaredKey } from "../lib/chords";
import { EXAMPLE_SONG, guessTitleArtist, type Song } from "../lib/songs";

/** Meta da biblioteca em linguagem de músico, não código T:/C:. */
function songMeta(song: Song): string {
  const key = declaredKey(song.text, song.tone);
  const parts: string[] = [];
  if (song.artist) parts.push(song.artist);
  if (key) parts.push(`tom ${key}`);
  else if (song.tone !== 0)
    parts.push(`${song.tone > 0 ? "+" : ""}${song.tone} semitons`);
  if (song.capo > 0) parts.push(`capo ${song.capo}`);
  return parts.join(" · ");
}

interface SidebarProps {
  songs: Song[];
  currentId: string | null;
  onSelectSong: (id: string) => void;
  onRemoveSong: (id: string) => void;
  onOpenText: (text: string, fallbackTitle: string) => void;
  fileInputRef: RefObject<HTMLInputElement>;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  fileError: string | null;
  pasteOpen: boolean;
  onTogglePaste: () => void;
  onClosePaste: () => void;
  // Estado mora no App: entrar e sair do modo palco não pode apagar
  // busca, texto colado nem confirmação aberta.
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  pasteText: string;
  setPasteText: Dispatch<SetStateAction<string>>;
  pasteError: string | null;
  setPasteError: Dispatch<SetStateAction<string | null>>;
  confirmRemoveId: string | null;
  setConfirmRemoveId: Dispatch<SetStateAction<string | null>>;
}

export function Sidebar({
  songs,
  currentId,
  onSelectSong,
  onRemoveSong,
  onOpenText,
  fileInputRef,
  onFileChange,
  fileError,
  pasteOpen,
  onTogglePaste,
  onClosePaste,
  search,
  setSearch,
  pasteText,
  setPasteText,
  pasteError,
  setPasteError,
  confirmRemoveId,
  setConfirmRemoveId,
}: SidebarProps) {
  const visibleSongs = songs.filter((song) =>
    `${song.artist} ${song.title}`.toLowerCase().includes(search.toLowerCase()),
  );

  // Prévia do que foi colado: recompensa cedo, erro só ao confirmar.
  const pastePreview = pasteText.trim()
    ? (() => {
        const { title, artist } = guessTitleArtist(pasteText, "Cifra colada");
        const key = declaredKey(pasteText, 0);
        const lineCount = pasteText.split("\n").length;
        return [
          artist ? `${artist} — ${title}` : title,
          key ? `tom ${key}` : null,
          `${lineCount} linhas`,
        ]
          .filter(Boolean)
          .join(" · ");
      })()
    : null;

  const confirmPaste = () => {
    if (!pasteText.trim()) {
      setPasteError("Cole o texto da cifra antes de abrir.");
      return;
    }
    onOpenText(pasteText, "Cifra colada");
    setPasteText("");
    setPasteError(null);
    onClosePaste();
  };

  return (
    <aside className="sidebar">
      <h1>PlayRight</h1>
      <p className="tagline">
        A cifra inteira na tela, no tom em que você toca.
      </p>
      <div className="sidebar-actions">
        <button
          type="button"
          className="primary"
          onClick={() => fileInputRef.current?.click()}
        >
          Abrir .txt
        </button>
        <button type="button" onClick={onTogglePaste}>
          Colar cifra
        </button>
        <button
          type="button"
          onClick={() => onOpenText(EXAMPLE_SONG, "Canção Inventada")}
        >
          Exemplo
        </button>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,text/plain"
        hidden
        onChange={onFileChange}
      />
      {fileError && (
        <p className="error" role="alert">
          {fileError}
        </p>
      )}
      {pasteOpen && (
        <div className="paste-box">
          <textarea
            value={pasteText}
            onChange={(event) => {
              setPasteText(event.target.value);
              setPasteError(null);
            }}
            placeholder="Cole aqui o texto da cifra…"
            rows={8}
            aria-label="Texto da cifra colada"
          />
          {pastePreview && <p className="preview">{pastePreview}</p>}
          {pasteError && (
            <p className="error" role="alert">
              {pasteError}
            </p>
          )}
          <button type="button" className="primary" onClick={confirmPaste}>
            Abrir cifra colada
          </button>
        </div>
      )}
      <input
        className="search"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar na biblioteca…"
        aria-label="Buscar na biblioteca"
      />
      <ul className="library">
        {visibleSongs.map((song) => (
          <li key={song.id}>
            <button
              type="button"
              className={song.id === currentId ? "song active" : "song"}
              onClick={() => onSelectSong(song.id)}
            >
              <span className="song-title">{song.title}</span>
              {songMeta(song) && (
                <span className="song-meta">{songMeta(song)}</span>
              )}
            </button>
            {confirmRemoveId === song.id ? (
              <span className="remove-confirm">
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    onRemoveSong(song.id);
                    setConfirmRemoveId(null);
                  }}
                >
                  Remover
                </button>
                <button type="button" onClick={() => setConfirmRemoveId(null)}>
                  Manter
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="song-remove"
                aria-label={`Remover ${song.title}`}
                onClick={() => setConfirmRemoveId(song.id)}
              >
                ×
              </button>
            )}
          </li>
        ))}
        {visibleSongs.length === 0 && songs.length > 0 && (
          <li className="library-empty">
            Nada na biblioteca com “{search}”.{" "}
            <button
              type="button"
              className="link"
              onClick={() => setSearch("")}
            >
              Limpar a busca
            </button>
          </li>
        )}
        {songs.length === 0 && (
          <li className="library-empty">
            Nenhuma cifra salva ainda. Abra um .txt ou cole uma cifra — ela fica
            aqui, com tom e capo lembrados.
          </li>
        )}
      </ul>
      <p className="shortcuts">
        Ctrl+K/J tom · Alt+K/J capo · Ctrl+O abrir · Ctrl+Alt+O reabrir · Ctrl+G
        Google · Ctrl+P YouTube · Espaço próxima tela · Shift+Espaço volta
      </p>
    </aside>
  );
}
