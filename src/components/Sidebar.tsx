import {
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { declaredKey } from "../lib/chords";
import { setlistRailItems } from "../lib/setlist";
import type { LinkedFolderState } from "../hooks/useLinkedFolder";
import { guessTitleArtist, searchSongs, type Song } from "../lib/songs";
import type { PlayRightBackup } from "../lib/backup";

/** Versão visível: quem recebe o app sabe o que está usando. */
export const APP_VERSION = "0.8.0";
const MAX_PASTE_BYTES = 2_000_000;

/** Meta da biblioteca em linguagem de músico, não código T:/C:. */
function songMeta(song: Song): string {
  const key = declaredKey(song.text, song.tone);
  const parts: string[] = [];
  if (song.artist) parts.push(song.artist);
  if (key) parts.push(`tom ${key}`);
  else if (song.tone !== 0)
    parts.push(`${song.tone > 0 ? "+" : ""}${song.tone} semitons`);
  if (song.capo > 0) parts.push(`capo ${song.capo}`);
  if (song.folderMissing) parts.push("fora da pasta");
  return parts.join(" · ");
}

interface SidebarProps {
  songs: Song[];
  currentId: string | null;
  onSelectSong: (id: string) => void;
  onRemoveSong: (id: string) => void;
  /** Ids do setlist do dia, na ordem de tocar. */
  setlist: string[];
  onToggleSetlist: (id: string) => void;
  onMoveSetlistItem: (id: string, delta: number) => void;
  onClearSetlist: () => void;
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
  /** Recolhida, a lateral é só o trilho fino com os números do setlist. */
  collapsed: boolean;
  /** Recolher/expandir (no palco, expandir sai do palco). Ctrl+B. */
  onToggleCollapsed: () => void;
  /** Pasta de cifras vinculada: estado e gestos (preparação, não palco). */
  folder: LinkedFolderState;
  onLinkFolder: () => void;
  onReconnectFolder: () => void;
  onRefreshFolder: () => void;
  onUnlinkFolder: () => void;
  onImportFolderOnce: (fileList: FileList) => void;
  /** Recomeçar do zero: apaga tudo e volta à primeira abertura. */
  onResetAll: () => void;
  ignoredPaths: string[];
  onRestoreIgnoredPath: (path: string) => void;
  onExportBackup: () => void;
  onImportBackup: (backup: PlayRightBackup, mode: "merge" | "replace") => void;
  parseBackupFile: (
    text: string,
  ) =>
    | { ok: true; backup: PlayRightBackup; dropped: number }
    | { ok: false; reason: string };
}

export function Sidebar({
  songs,
  currentId,
  onSelectSong,
  onRemoveSong,
  setlist,
  onToggleSetlist,
  onMoveSetlistItem,
  onClearSetlist,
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
  collapsed,
  onToggleCollapsed,
  folder,
  onLinkFolder,
  onReconnectFolder,
  onRefreshFolder,
  onUnlinkFolder,
  onImportFolderOnce,
  onResetAll,
  ignoredPaths,
  onRestoreIgnoredPath,
  onExportBackup,
  onImportBackup,
  parseBackupFile,
}: SidebarProps) {
  // Menu de adicionar é estado da lateral; como ela nunca desmonta
  // (recolher é só trocar a forma), nada se perde ao recolher/expandir
  // nem ao entrar e sair do palco.
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{
    backup: PlayRightBackup;
    dropped: number;
  } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const folderSongCount = songs.filter(
    (song) => song.folderPath && !song.folderMissing,
  ).length;
  const visibleSongs = searchSongs(songs, search);

  const setlistSongs = setlist
    .map((id) => songs.find((song) => song.id === id))
    .filter((song): song is Song => Boolean(song));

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
    if (new Blob([pasteText]).size > MAX_PASTE_BYTES) {
      setPasteError(
        "Texto colado acima de 2 MB. Cifra em texto não chega perto disso — confira se colou só a cifra.",
      );
      return;
    }
    onOpenText(pasteText, "Cifra colada");
    setPasteText("");
    setPasteError(null);
    onClosePaste();
  };

  // Recolhida: trilho fino. Só os números do setlist, na sequência,
  // para trocar de música sem sair do palco; sem setlist, só o botão
  // de expandir — nenhum número inventado. O input de arquivo fica
  // montado para o Ctrl+O continuar funcionando daqui.
  if (collapsed) {
    const railItems = setlistRailItems(setlist, songs, currentId);
    return (
      <aside className="sidebar rail" aria-label="Setlist do dia">
        <button
          type="button"
          className="rail-expand"
          aria-label="Expandir a biblioteca (Ctrl+B)"
          title="Expandir a biblioteca (Ctrl+B)"
          onClick={onToggleCollapsed}
        >
          »
        </button>
        {railItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.active ? "rail-number active" : "rail-number"}
            aria-label={`${item.position}. ${item.title}`}
            aria-current={item.active ? "true" : undefined}
            title={`${item.position}. ${item.title}`}
            onClick={() => onSelectSong(item.id)}
          >
            {item.position}
          </button>
        ))}
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,text/plain"
          hidden
          onChange={onFileChange}
        />
      </aside>
    );
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <h1>PlayRight</h1>
        <button
          type="button"
          className="sidebar-collapse"
          aria-label="Recolher a biblioteca (Ctrl+B)"
          title="Recolher a biblioteca (Ctrl+B)"
          onClick={onToggleCollapsed}
        >
          «
        </button>
      </div>
      <p className="tagline">
        A cifra inteira na tela, no tom em que você toca.
      </p>
      {/* Adicionar cifra é preparação, não palco: recolhido atrás de um
          gesto óbvio, sem competir com setlist e biblioteca. */}
      <div className="add-menu">
        <button
          type="button"
          aria-expanded={addMenuOpen}
          onClick={() => setAddMenuOpen((open) => !open)}
        >
          Adicionar cifra {addMenuOpen ? "▴" : "▾"}
        </button>
        {addMenuOpen && (
          <div className="add-menu-options">
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                fileInputRef.current?.click();
              }}
            >
              Abrir arquivo .txt
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                if (!pasteOpen) onTogglePaste();
              }}
            >
              Colar texto da cifra
            </button>
            {folder.status === "unsupported" ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    folderInputRef.current?.click();
                  }}
                >
                  Importar pasta de cifras
                </button>
                <p className="add-menu-note">
                  Neste navegador a pasta entra uma vez. Vínculo contínuo, que
                  acompanha a pasta sozinho, pede Chrome ou Edge.
                </p>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  onLinkFolder();
                }}
              >
                {folder.name
                  ? "Trocar a pasta vinculada"
                  : "Vincular pasta de cifras"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                onExportBackup();
              }}
            >
              Exportar backup da biblioteca
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                backupInputRef.current?.click();
              }}
            >
              Importar backup…
            </button>
          </div>
        )}
      </div>
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void file
            .text()
            .then((text) => {
              const parsed = parseBackupFile(text);
              if (parsed.ok) {
                setBackupError(null);
                setPendingBackup({
                  backup: parsed.backup,
                  dropped: parsed.dropped,
                });
              } else {
                setPendingBackup(null);
                setBackupError(parsed.reason);
              }
            })
            .catch(() =>
              setBackupError("Não consegui ler o arquivo de backup."),
            );
        }}
      />
      {backupError && (
        <p className="error" role="alert">
          {backupError}
        </p>
      )}
      {pendingBackup && (
        <div
          className="backup-confirm"
          role="group"
          aria-label="Importar backup"
        >
          <p>
            Backup com {pendingBackup.backup.songs.length}{" "}
            {pendingBackup.backup.songs.length === 1 ? "cifra" : "cifras"} e
            setlist de {pendingBackup.backup.setlist.length}
            {pendingBackup.dropped > 0
              ? ` (${pendingBackup.dropped} ${pendingBackup.dropped === 1 ? "item inválido ignorado" : "itens inválidos ignorados"})`
              : ""}
            . Mesclar não apaga nada daqui; substituir troca a biblioteca
            inteira pelo backup.
          </p>
          <div className="reset-all-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                onImportBackup(pendingBackup.backup, "merge");
                setPendingBackup(null);
              }}
            >
              Mesclar sem apagar
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                onImportBackup(pendingBackup.backup, "replace");
                setPendingBackup(null);
              }}
            >
              Substituir tudo
            </button>
            <button type="button" onClick={() => setPendingBackup(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      <input
        ref={folderInputRef}
        type="file"
        // @ts-expect-error webkitdirectory não está nos tipos do React
        webkitdirectory=""
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files?.length)
            onImportFolderOnce(event.target.files);
          event.target.value = "";
        }}
      />
      {folder.name && folder.status !== "unsupported" && (
        <section className="folder-status" aria-label="Pasta vinculada">
          <p>
            {folder.status === "needs-permission"
              ? `Pasta “${folder.name}” aguardando permissão de leitura.`
              : folder.status === "error"
                ? `Não consegui ler a pasta “${folder.name}”${folder.errorReason ? `: ${folder.errorReason}` : ""}. A biblioteca continua como estava.`
                : folder.status === "reading" || folder.status === "importing"
                  ? `Lendo a pasta “${folder.name}”… ${folder.progress} ${folder.progress === 1 ? "arquivo lido" : "arquivos lidos"}.`
                  : folder.status === "picking"
                    ? `Escolha a pasta no seletor do navegador. A atual continua “${folder.name}”.`
                    : `Pasta “${folder.name}” vinculada · ${folderSongCount} ${folderSongCount === 1 ? "cifra" : "cifras"}${folder.lastReadAt ? ` · lida em ${new Date(folder.lastReadAt).toLocaleDateString("pt-BR")} às ${new Date(folder.lastReadAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}${folder.skipped > 0 ? ` · ${folder.skipped} ${folder.skipped === 1 ? "ignorada" : "ignoradas"}` : ""}${folder.sessionOnly ? " · vínculo só nesta sessão" : ""}. Salve um .txt nela e volte aqui: entra sozinho.`}
          </p>
          {folder.skippedItems.length > 0 && (
            <details className="skipped-list">
              <summary>
                Ver {folder.skippedItems.length}{" "}
                {folder.skippedItems.length === 1
                  ? "item ignorado"
                  : "itens ignorados"}{" "}
                e o motivo
              </summary>
              <ul>
                {folder.skippedItems.map((item) => (
                  <li key={`${item.path}-${item.reason}`}>
                    {item.path} — {item.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="folder-actions">
            {folder.status === "needs-permission" ||
            folder.status === "error" ? (
              <button type="button" onClick={onReconnectFolder}>
                Reconectar pasta
              </button>
            ) : (
              <button
                type="button"
                disabled={folder.status === "reading"}
                onClick={onRefreshFolder}
              >
                Atualizar agora
              </button>
            )}
            <button type="button" className="link" onClick={onUnlinkFolder}>
              Desvincular
            </button>
          </div>
        </section>
      )}
      {!folder.name && folder.status === "importing" && (
        <p className="folder-status" role="status">
          Importando a pasta… {folder.progress}{" "}
          {folder.progress === 1 ? "arquivo lido" : "arquivos lidos"}.
        </p>
      )}
      {!folder.name && folder.skippedItems.length > 0 && (
        <details className="skipped-list">
          <summary>
            Ver {folder.skippedItems.length} itens ignorados na importação
          </summary>
          <ul>
            {folder.skippedItems.map((item) => (
              <li key={`${item.path}-${item.reason}`}>
                {item.path} — {item.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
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
          <div className="edit-actions">
            <button type="button" className="primary" onClick={confirmPaste}>
              Abrir cifra colada
            </button>
            <button
              type="button"
              onClick={() => {
                setPasteError(null);
                onClosePaste();
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      <section className="setlist" aria-label="Setlist do dia">
        <div className="setlist-head">
          <h2>Setlist do dia</h2>
          {setlistSongs.length > 0 && (
            <button type="button" className="link" onClick={onClearSetlist}>
              Limpar
            </button>
          )}
        </div>
        {setlistSongs.length === 0 ? (
          <p className="setlist-empty">
            Marque com ☆ as músicas que você vai tocar, na ordem. Cada uma
            guarda tom, capo e fonte do seu jeito.
          </p>
        ) : (
          <ol className="setlist-list">
            {setlistSongs.map((song, index) => (
              <li key={song.id}>
                <button
                  type="button"
                  className={
                    song.id === currentId
                      ? "setlist-song active"
                      : "setlist-song"
                  }
                  onClick={() => onSelectSong(song.id)}
                >
                  <span className="setlist-position">{index + 1}</span>
                  <span className="song-title">{song.title}</span>
                </button>
                <button
                  type="button"
                  className="setlist-move"
                  aria-label={`Subir ${song.title} no setlist`}
                  disabled={index === 0}
                  onClick={() => onMoveSetlistItem(song.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="setlist-move"
                  aria-label={`Descer ${song.title} no setlist`}
                  disabled={index === setlistSongs.length - 1}
                  onClick={() => onMoveSetlistItem(song.id, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="setlist-move"
                  aria-label={`Tirar ${song.title} do setlist`}
                  onClick={() => onToggleSetlist(song.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
      <input
        className="search"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar na biblioteca…"
        aria-label="Buscar na biblioteca"
      />
      {search.trim() && (
        <p className="preview" role="status">
          {visibleSongs.length} de {songs.length}{" "}
          {songs.length === 1 ? "cifra" : "cifras"} na busca.
        </p>
      )}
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
            <button
              type="button"
              className={
                setlist.includes(song.id) ? "song-setlist in" : "song-setlist"
              }
              aria-label={
                setlist.includes(song.id)
                  ? `Tirar ${song.title} do setlist`
                  : `Pôr ${song.title} no setlist`
              }
              aria-pressed={setlist.includes(song.id)}
              onClick={() => onToggleSetlist(song.id)}
            >
              {setlist.includes(song.id)
                ? `★ ${setlist.indexOf(song.id) + 1}`
                : "☆"}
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
            aqui, com tom, capo e fonte lembrados.
          </li>
        )}
      </ul>
      {ignoredPaths.length > 0 && (
        <details className="skipped-list">
          <summary>
            {ignoredPaths.length}{" "}
            {ignoredPaths.length === 1
              ? "arquivo ignorado da pasta"
              : "arquivos ignorados da pasta"}
          </summary>
          <p className="preview">
            Apagados da biblioteca de propósito: a pasta não traz de volta.
            Desvincular a pasta limpa esta lista.
          </p>
          <ul>
            {ignoredPaths.map((path) => (
              <li key={path}>
                {path}{" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => onRestoreIgnoredPath(path)}
                >
                  Voltar a importar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {/* Recomeçar do zero é preparação rara e destrutiva: discreto no
          rodapé, com confirmação nomeando o que some. */}
      <div className="reset-all">
        {confirmReset ? (
          <>
            <p>
              Apagar tudo e recomeçar do zero? Some a biblioteca ({songs.length}{" "}
              {songs.length === 1 ? "cifra" : "cifras"}
              {setlistSongs.length > 0
                ? `, com o setlist de ${setlistSongs.length}`
                : ""}
              ){folder.name ? `, o vínculo com a pasta “${folder.name}”` : ""} e
              suas preferências de tema e lateral. Os arquivos .txt da pasta não
              são apagados. Depois disso, o PlayRight abre como na primeira vez.
            </p>
            <div className="reset-all-actions">
              <button type="button" onClick={onExportBackup}>
                Exportar backup antes
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setConfirmReset(false);
                  onResetAll();
                }}
              >
                Apagar tudo e recomeçar
              </button>
              <button type="button" onClick={() => setConfirmReset(false)}>
                Manter como está
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="link"
            onClick={() => setConfirmReset(true)}
          >
            Recomeçar do zero…
          </button>
        )}
      </div>
      <p className="privacy-note">
        PlayRight {APP_VERSION}. Suas cifras e preferências ficam neste
        computador; nada é enviado para servidor. A única saída é a busca que
        você pedir (Ctrl+G/Ctrl+P), que envia artista e título da música aberta
        ao Google ou ao YouTube.
      </p>
      <p className="shortcuts">
        Ctrl+K/J tom · Alt+K/J capo · Ctrl+O abrir · Ctrl+Alt+O reabrir · Ctrl+G
        Google · Ctrl+P YouTube · Espaço próxima tela · Shift+Espaço volta ·
        PageDown próxima do setlist · PageUp anterior · Ctrl+B recolher a
        biblioteca
      </p>
    </aside>
  );
}
