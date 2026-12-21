import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  declaredKey,
  isChord,
  isChordLine,
  isSectionLine,
  transposeText,
} from "./lib/chords";
import {
  EXAMPLE_SONG,
  loadSettings,
  loadSongs,
  newSong,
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

/** Divide as linhas em colunas equilibradas, sem quebrar no meio de um bloco. */
function splitColumns(lines: string[], columns: number): string[][] {
  const perColumn = Math.ceil(lines.length / columns);
  return Array.from({ length: columns }, (_, index) =>
    lines.slice(index * perColumn, (index + 1) * perColumn),
  );
}

/** Renderiza uma linha destacando acordes e seções. */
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

export default function App() {
  const [songs, setSongs] = useState<Song[]>(() => loadSongs());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const [stageMode, setStageMode] = useState(false);
  const [fitFontSize, setFitFontSize] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const lastFileRef = useRef<{ name: string; text: string } | null>(null);

  const current = songs.find((song) => song.id === currentId) ?? null;

  useEffect(() => saveSongs(songs), [songs]);
  useEffect(() => saveSettings(settings), [settings]);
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

  const openText = useCallback((text: string, fallbackTitle: string) => {
    const song = newSong(text, fallbackTitle);
    setSongs((previous) => [song, ...previous]);
    setCurrentId(song.id);
  }, []);

  const openFile = useCallback(
    async (file: File) => {
      const text = await file.text();
      lastFileRef.current = { name: file.name, text };
      openText(text, file.name.replace(/\.txt$/i, ""));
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
      if (current) updateCurrent({ tone: current.tone + delta });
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
      window.open(url, "_blank", "noopener");
    },
    [current],
  );

  const advanceScreen = useCallback(() => {
    const stage = stageRef.current;
    if (stage)
      stage.scrollBy({ top: stage.clientHeight * 0.9, behavior: "smooth" });
  }, []);

  // Atalhos do visualizador original.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey && key === "k") {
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
      } else if (event.ctrlKey && event.altKey && key === "o") {
        event.preventDefault();
        if (lastFileRef.current) {
          openText(
            lastFileRef.current.text,
            lastFileRef.current.name.replace(/\.txt$/i, ""),
          );
        }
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
  const key = current ? declaredKey(current.text, current.tone) : null;

  // Ajuste automático: maior fonte que ainda cabe a música inteira na tela.
  useEffect(() => {
    if (!settings.autoFit || !current) {
      setFitFontSize(null);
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
      setFitFontSize(
        Math.max(10, Math.min(28, Math.floor(Math.min(byHeight, byWidth)))),
      );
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

  const fontSize =
    settings.autoFit && fitFontSize ? fitFontSize : settings.fontSize;

  const downloadTransposed = () => {
    if (!current) return;
    const blob = new Blob([displayText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${current.title || "cifra"}.txt`;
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

  return (
    <div className={stageMode ? "app stage-mode" : "app"}>
      {!stageMode && (
        <aside className="sidebar">
          <h1>PlayRight</h1>
          <p className="tagline">Visualizador de cifras para notebook</p>
          <div className="sidebar-actions">
            <button type="button" onClick={() => fileInputRef.current?.click()}>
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
          {pasteOpen && (
            <div className="paste-box">
              <textarea
                value={pasteText}
                onChange={(event) => setPasteText(event.target.value)}
                placeholder="Cole aqui o texto da cifra…"
                rows={8}
              />
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={() => {
                  openText(pasteText, "Cifra colada");
                  setPasteText("");
                  setPasteOpen(false);
                }}
              >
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
                  <span className="song-meta">
                    {song.artist}
                    {song.tone !== 0 || song.capo !== 0
                      ? ` · T:${song.tone > 0 ? "+" : ""}${song.tone} C:${song.capo}`
                      : ""}
                  </span>
                </button>
                <button
                  type="button"
                  className="song-remove"
                  aria-label={`Remover ${song.title}`}
                  onClick={() => {
                    setSongs((previous) =>
                      previous.filter((item) => item.id !== song.id),
                    );
                    if (currentId === song.id) setCurrentId(null);
                  }}
                >
                  ×
                </button>
              </li>
            ))}
            {visibleSongs.length === 0 && (
              <li className="library-empty">
                Nenhuma cifra salva ainda. Abra um .txt ou cole uma cifra.
              </li>
            )}
          </ul>
          <p className="shortcuts">
            Ctrl+K/J tom · Alt+K/J capo · Ctrl+O abrir · Ctrl+G Google · Ctrl+P
            YouTube · Espaço avançar
          </p>
        </aside>
      )}

      <main className="main">
        <header className="toolbar">
          <div className="toolbar-group" aria-label="Tom e capotraste">
            <span>Tom</span>
            <button
              type="button"
              onClick={() => changeTone(-1)}
              disabled={!current}
            >
              −
            </button>
            <strong>
              {current ? `${current.tone > 0 ? "+" : ""}${current.tone}` : "0"}
              {key ? ` (${key})` : ""}
            </strong>
            <button
              type="button"
              onClick={() => changeTone(1)}
              disabled={!current}
            >
              +
            </button>
            <span>Capo</span>
            <button
              type="button"
              onClick={() => changeCapo(-1)}
              disabled={!current}
            >
              −
            </button>
            <strong>{current?.capo ?? 0}</strong>
            <button
              type="button"
              onClick={() => changeCapo(1)}
              disabled={!current}
            >
              +
            </button>
          </div>

          <div className="toolbar-group" aria-label="Aparência">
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
              Fonte
              <input
                type="range"
                min={11}
                max={28}
                value={settings.fontSize}
                disabled={settings.autoFit}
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
          </div>

          <div className="toolbar-group" aria-label="Ações">
            <button
              type="button"
              disabled={!current}
              onClick={() => {
                if (current) {
                  setEditText(current.text);
                  setEditOpen((open) => !open);
                }
              }}
            >
              Editar texto
            </button>
            <button
              type="button"
              disabled={!current}
              onClick={downloadTransposed}
            >
              Baixar .txt
            </button>
            <button type="button" onClick={() => setStageMode((on) => !on)}>
              {stageMode ? "Sair do palco" : "Modo palco"}
            </button>
            <button type="button" onClick={toggleFullscreen}>
              Tela cheia
            </button>
          </div>
        </header>

        {editOpen && current && (
          <div className="edit-box">
            <textarea
              value={editText}
              onChange={(event) => setEditText(event.target.value)}
              rows={12}
            />
            <div className="edit-actions">
              <button
                type="button"
                onClick={() => {
                  updateCurrent({ text: editText });
                  setEditOpen(false);
                }}
              >
                Salvar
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
              <div className="tone-indicator">
                T:{current.tone > 0 ? "+" : ""}
                {current.tone}
                {key ? ` (${key})` : ""}
                <br />
                C:{current.capo}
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
                Abra um arquivo .txt, cole o texto de uma cifra ou abra o
                exemplo para conhecer a tela.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
