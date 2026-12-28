import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  clampTone,
  declaredKey,
  describeTone,
  isChord,
  isChordLine,
  isSectionLine,
  keyContext,
  transposeText,
} from "./lib/chords";
import { splitColumns } from "./lib/columns";
import {
  EXAMPLE_SONG,
  findExistingSong,
  guessTitleArtist,
  loadLastSongId,
  loadSettings,
  loadSongs,
  newSong,
  saveLastSongId,
  saveSettings,
  saveSongs,
  type Settings,
  type Song,
  type ThemeName,
} from "./lib/songs";

const THEMES: { value: ThemeName; label: string }[] = [
  { value: "escuro", label: "Escuro" },
  { value: "alto-contraste", label: "Alto contraste" },
  { value: "claro", label: "Claro" },
  { value: "azul-classico", label: "Azul clássico" },
];

/** Arquivo de cifra é texto: acima disso não é cifra, é engano. */
const MAX_FILE_BYTES = 2_000_000;
/** Piso de leitura ao vivo: abaixo disso, rola em vez de encolher. */
const MIN_FIT_FONT = 12;

/** Renderiza uma linha destacando acordes e seções. Texto é dado, nunca HTML. */
function SheetLine({ line }: { line: string }) {
  if (isSectionLine(line)) {
    return <div className="sheet-line section-line">{line || " "}</div>;
  }
  if (!isChordLine(line)) {
    return <div className="sheet-line">{line || " "}</div>;
  }
  const parts = line.split(/(\s+)/);
  return (
    <div className="sheet-line chord-line">
      {parts.map((part, index) =>
        isChord(part) ? (
          <span className="chord" key={index}>
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </div>
  );
}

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

export default function App() {
  const [songs, setSongs] = useState<Song[]>(() => loadSongs());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  // Reabre onde parou: a última música, já no tom e capo lembrados.
  const [currentId, setCurrentId] = useState<string | null>(() => {
    const lastId = loadLastSongId();
    return lastId && loadSongs().some((song) => song.id === lastId)
      ? lastId
      : null;
  });
  const [search, setSearch] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [stageMode, setStageMode] = useState(false);
  const [fit, setFit] = useState<{ size: number; fits: boolean } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const lastFileRef = useRef<{ name: string; text: string } | null>(null);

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

  const openFile = useCallback(
    async (file: File) => {
      try {
        if (file.size > MAX_FILE_BYTES) {
          setFileError(
            `“${file.name}” tem mais de 2 MB. Cifra em texto não chega perto disso — confira se é o arquivo certo.`,
          );
          return;
        }
        const text = await file.text();
        if (!text.trim()) {
          setFileError(`“${file.name}” está vazio. Nada foi aberto.`);
          return;
        }
        setFileError(null);
        lastFileRef.current = { name: file.name, text };
        openText(text, file.name.replace(/\.txt$/i, ""));
      } catch {
        setFileError(
          `Não consegui ler “${file.name}”. A biblioteca continua como estava.`,
        );
      }
    },
    [openText],
  );

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void openFile(file);
    event.target.value = "";
  };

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

  const searchWeb = useCallback(
    (site: "google" | "youtube") => {
      if (!current) return;
      const query = encodeURIComponent(
        `${current.artist} ${current.title} cifra`.trim(),
      );
      const url =
        site === "google"
          ? `https://www.google.com/search?q=${query}`
          : `https://www.youtube.com/results?search_query=${query}`;
      window.open(url, "_blank", "noopener,noreferrer");
    },
    [current],
  );

  const advanceScreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // Frequente é seco; e quem pediu menos movimento não ganha rolagem suave.
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    stage.scrollBy({
      top: stage.clientHeight * 0.9,
      behavior: reduced ? "auto" : "smooth",
    });
  }, []);

  // Atalhos do visualizador original, preservados.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.tagName === "TEXTAREA" ||
        target.tagName === "INPUT" ||
        target.tagName === "SELECT"
      )
        return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey && event.altKey && key === "o") {
        event.preventDefault();
        if (lastFileRef.current) {
          openText(
            lastFileRef.current.text,
            lastFileRef.current.name.replace(/\.txt$/i, ""),
          );
        }
      } else if (event.ctrlKey && key === "k") {
        event.preventDefault();
        changeTone(1);
      } else if (event.ctrlKey && key === "j") {
        event.preventDefault();
        changeTone(-1);
      } else if (event.altKey && key === "k") {
        event.preventDefault();
        changeCapo(1);
      } else if (event.altKey && key === "j") {
        event.preventDefault();
        changeCapo(-1);
      } else if (event.ctrlKey && key === "o") {
        event.preventDefault();
        fileInputRef.current?.click();
      } else if (event.ctrlKey && key === "g") {
        event.preventDefault();
        searchWeb("google");
      } else if (event.ctrlKey && key === "p") {
        event.preventDefault();
        searchWeb("youtube");
      } else if (event.key === " ") {
        event.preventDefault();
        advanceScreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advanceScreen, changeCapo, changeTone, openText, searchWeb]);

  // Formas exibidas: tom transposto menos a casa do capo.
  const displayText = useMemo(
    () =>
      current ? transposeText(current.text, current.tone - current.capo) : "",
    [current],
  );
  const lines = useMemo(() => displayText.split("\n"), [displayText]);
  const columns = useMemo(
    () => splitColumns(lines, settings.columns),
    [lines, settings.columns],
  );
  const keys = current
    ? keyContext(current.text, current.tone, current.capo)
    : null;

  // Ajuste automático: maior fonte que ainda cabe a música inteira na tela.
  useEffect(() => {
    if (!settings.autoFit || !current) {
      setFit(null);
      return;
    }
    const compute = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const linesPerColumn = Math.ceil(lines.length / settings.columns);
      const longest = Math.max(...lines.map((line) => line.length), 1);
      const byHeight =
        stage.clientHeight / (linesPerColumn * settings.lineSpacing);
      const byWidth =
        (stage.clientWidth / settings.columns - 24) / (longest * 0.6);
      const ideal = Math.floor(Math.min(byHeight, byWidth));
      setFit({
        size: Math.max(MIN_FIT_FONT, Math.min(28, ideal)),
        fits: ideal >= MIN_FIT_FONT,
      });
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [
    current,
    lines,
    settings.autoFit,
    settings.columns,
    settings.lineSpacing,
    stageMode,
  ]);

  const fontSize = settings.autoFit && fit ? fit.size : settings.fontSize;
  const doesNotFit = settings.autoFit && fit !== null && !fit.fits;

  const downloadTransposed = () => {
    if (!current) return;
    const blob = new Blob([displayText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = keys?.shape
      ? `${current.title || "cifra"} (forma de ${keys.shape}).txt`
      : `${current.title || "cifra"}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen();
  };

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
    openText(pasteText, "Cifra colada");
    setPasteText("");
    setPasteError(null);
    setPasteOpen(false);
  };

  const confirmEdit = () => {
    if (!editText.trim()) {
      setEditError(
        "O texto ficou vazio. Para tirar a música da biblioteca, use o × ao lado dela.",
      );
      return;
    }
    updateCurrent({ text: editText });
    setEditError(null);
    setEditOpen(false);
  };

  return (
    <div className={stageMode ? "app stage-mode" : "app"}>
      {!stageMode && (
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
            <button type="button" onClick={() => setPasteOpen((open) => !open)}>
              Colar cifra
            </button>
            <button
              type="button"
              onClick={() => openText(EXAMPLE_SONG, "Canção Inventada")}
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
                  onClick={() => setCurrentId(song.id)}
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
                        setSongs((previous) =>
                          previous.filter((item) => item.id !== song.id),
                        );
                        if (currentId === song.id) setCurrentId(null);
                        setConfirmRemoveId(null);
                      }}
                    >
                      Remover
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                    >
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
                Nenhuma cifra salva ainda. Abra um .txt ou cole uma cifra —
                ela fica aqui, com tom e capo lembrados.
              </li>
            )}
          </ul>
          <p className="shortcuts">
            Ctrl+K/J tom · Alt+K/J capo · Ctrl+O abrir · Ctrl+Alt+O reabrir ·
            Ctrl+G Google · Ctrl+P YouTube · Espaço avançar
          </p>
        </aside>
      )}

      <main className="main">
        <header className="toolbar">
          <div className="toolbar-group key-controls" aria-label="Tom e capotraste">
            <span className="control-label">Tom</span>
            <button
              type="button"
              aria-label="Descer o tom"
              onClick={() => changeTone(-1)}
              disabled={!current}
            >
              −
            </button>
            <strong className="key-value">
              {keys?.current
                ? keys.original === keys.current
                  ? keys.current
                  : `${keys.original} → ${keys.current}`
                : current
                  ? `${current.tone > 0 ? "+" : ""}${current.tone}`
                  : "—"}
            </strong>
            <button
              type="button"
              aria-label="Subir o tom"
              onClick={() => changeTone(1)}
              disabled={!current}
            >
              +
            </button>
            <span className="control-label">Capo</span>
            <button
              type="button"
              aria-label="Descer o capotraste"
              onClick={() => changeCapo(-1)}
              disabled={!current}
            >
              −
            </button>
            <strong className="capo-value">{current?.capo ?? 0}</strong>
            <button
              type="button"
              aria-label="Subir o capotraste"
              onClick={() => changeCapo(1)}
              disabled={!current}
            >
              +
            </button>
            {current && (
              <span className="key-context">
                {keys?.current
                  ? current.capo > 0
                    ? `soando em ${keys.current}, forma de ${keys.shape} com capo na ${current.capo}ª casa`
                    : `soando em ${keys.current}, sem capo`
                  : `${describeTone(current.tone)}${
                      current.capo > 0
                        ? `, capo na ${current.capo}ª casa`
                        : ", sem capo"
                    }`}
              </span>
            )}
          </div>

          <div className="toolbar-group appearance" aria-label="Aparência">
            <label>
              Tema
              <select
                value={settings.theme}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    theme: event.target.value as ThemeName,
                  })
                }
              >
                {THEMES.map((theme) => (
                  <option key={theme.value} value={theme.value}>
                    {theme.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Colunas
              <select
                value={settings.columns}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    columns: Number(event.target.value),
                  })
                }
              >
                {[1, 2, 3].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fonte {fontSize}px
              <input
                type="range"
                min={11}
                max={28}
                value={settings.fontSize}
                disabled={settings.autoFit}
                aria-label="Tamanho da fonte"
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    fontSize: Number(event.target.value),
                  })
                }
              />
            </label>
            <label>
              Espaçamento
              <input
                type="range"
                min={1.05}
                max={1.8}
                step={0.05}
                value={settings.lineSpacing}
                aria-label="Espaçamento entre linhas"
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    lineSpacing: Number(event.target.value),
                  })
                }
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.autoFit}
                onChange={(event) =>
                  setSettings({ ...settings, autoFit: event.target.checked })
                }
              />
              Caber na tela
            </label>
            {doesNotFit && (
              <span className="fit-warning">
                Não coube inteira legível — Espaço avança.
              </span>
            )}
          </div>

          <div className="toolbar-group actions" aria-label="Ações">
            <button
              type="button"
              className="stage-hide"
              disabled={!current}
              onClick={() => {
                if (current) {
                  setEditText(current.text);
                  setEditError(null);
                  setEditOpen((open) => !open);
                }
              }}
            >
              Editar texto
            </button>
            <button
              type="button"
              className="stage-hide"
              disabled={!current}
              onClick={downloadTransposed}
            >
              Baixar no tom atual
            </button>
            <button type="button" onClick={() => setStageMode((on) => !on)}>
              {stageMode ? "Sair do palco" : "Modo palco"}
            </button>
            <button type="button" onClick={toggleFullscreen}>
              Tela cheia
            </button>
          </div>
        </header>

        {notice && (
          <p className="notice" role="status">
            {notice}{" "}
            <button
              type="button"
              className="link"
              onClick={() => setNotice(null)}
            >
              Entendi
            </button>
          </p>
        )}

        {editOpen && current && (
          <div className="edit-box">
            <textarea
              value={editText}
              onChange={(event) => {
                setEditText(event.target.value);
                setEditError(null);
              }}
              rows={12}
              aria-label="Texto da cifra"
            />
            {editError && (
              <p className="error" role="alert">
                {editError}
              </p>
            )}
            <div className="edit-actions">
              <button type="button" className="primary" onClick={confirmEdit}>
                Salvar texto
              </button>
              <button type="button" onClick={() => setEditOpen(false)}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        <section
          ref={stageRef}
          className="stage"
          style={{ fontSize, lineHeight: settings.lineSpacing }}
        >
          {current ? (
            <>
              <div
                className="tone-indicator"
                key={`${current.tone}-${current.capo}`}
                aria-live="polite"
              >
                <strong>{keys?.current ?? describeTone(current.tone)}</strong>
                <span>
                  {current.capo > 0
                    ? `capo ${current.capo}${keys?.shape ? ` · forma de ${keys.shape}` : ""}`
                    : "sem capo"}
                </span>
              </div>
              <div
                className="sheet"
                style={{
                  gridTemplateColumns: `repeat(${settings.columns}, minmax(0, 1fr))`,
                }}
              >
                {columns.map((column, index) => (
                  <div className="sheet-column" key={index}>
                    {column.map((line, lineIndex) => (
                      <SheetLine key={lineIndex} line={line} />
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-stage">
              <h2>Nenhuma cifra aberta</h2>
              <p>
                Abra um arquivo .txt, cole o texto de uma cifra ou veja o
                exemplo para conhecer a tela. O que você abrir fica na
                biblioteca, com tom e capo lembrados.
              </p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Abrir .txt
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStageMode(false);
                    setPasteOpen(true);
                  }}
                >
                  Colar cifra
                </button>
                <button
                  type="button"
                  onClick={() => openText(EXAMPLE_SONG, "Canção Inventada")}
                >
                  Exemplo
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
