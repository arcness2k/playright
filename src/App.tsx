import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { EditBox } from "./components/EditBox";
import { Sidebar } from "./components/Sidebar";
import { Stage } from "./components/Stage";
import { Toolbar } from "./components/Toolbar";
import { useLibrary } from "./hooks/useLibrary";
import { useShortcuts } from "./hooks/useShortcuts";
import { useStageSize } from "./hooks/useStageSize";
import { keyContext, transposeText } from "./lib/chords";
import { advancePage, backPage, planLayout } from "./lib/layout";

/** Arquivo de cifra é texto: acima disso não é cifra, é engano. */
const MAX_FILE_BYTES = 2_000_000;

export default function App() {
  const {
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
  } = useLibrary();

  const [search, setSearch] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [stageMode, setStageMode] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const lastFileRef = useRef<{ name: string; text: string } | null>(null);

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

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const reopenLastFile = useCallback(() => {
    if (lastFileRef.current) {
      openText(
        lastFileRef.current.text,
        lastFileRef.current.name.replace(/\.txt$/i, ""),
      );
    }
  }, [openText]);

  // Formas exibidas: tom transposto menos a casa do capo.
  const displayText = useMemo(
    () =>
      current ? transposeText(current.text, current.tone - current.capo) : "",
    [current],
  );
  const lines = useMemo(() => displayText.split("\n"), [displayText]);
  const keys = current
    ? keyContext(current.text, current.tone, current.capo)
    : null;

  // O sistema escolhe colunas, fonte e telas pelo texto e pelo palco.
  const stageSize = useStageSize(stageRef);
  const layout = useMemo(
    () =>
      planLayout({
        lines,
        // Antes da primeira medida, um palco de notebook típico evita
        // um piscar de fonte errada; a medida real chega no mesmo quadro.
        width: stageSize?.width ?? 1000,
        height: stageSize?.height ?? 650,
        lineSpacing: settings.lineSpacing,
        autoFit: settings.autoFit,
        manualFontSize: settings.fontSize,
      }),
    [
      lines,
      stageSize,
      settings.lineSpacing,
      settings.autoFit,
      settings.fontSize,
    ],
  );
  const pageCount = layout.pages.length;
  const safePageIndex = Math.min(pageIndex, pageCount - 1);

  // Trocar de música, tom, capo ou fonte recomeça da primeira tela:
  // ninguém deve cair no meio da cifra sem ter pedido.
  useEffect(() => {
    setPageIndex(0);
  }, [
    currentId,
    current?.tone,
    current?.capo,
    settings.fontSize,
    settings.autoFit,
    settings.lineSpacing,
  ]);

  // Transição entre telas é só o Espaço, seca e sem rolagem. Na última
  // tela ele não faz nada: voltar ao início sem avisar, tocando ao
  // vivo, é surpresa; quem quer voltar usa Shift+Espaço.
  const advanceScreen = useCallback(() => {
    setPageIndex((page) => advancePage(page, pageCount));
  }, [pageCount]);
  const backScreen = useCallback(() => {
    setPageIndex((page) => backPage(page));
  }, []);

  useShortcuts({
    changeTone,
    changeCapo,
    openFilePicker,
    reopenLastFile,
    searchWeb,
    advanceScreen,
    backScreen,
  });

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
        <Sidebar
          songs={songs}
          currentId={currentId}
          onSelectSong={setCurrentId}
          onRemoveSong={removeSong}
          onOpenText={openText}
          fileInputRef={fileInputRef}
          onFileChange={onFileChange}
          fileError={fileError}
          pasteOpen={pasteOpen}
          onTogglePaste={() => setPasteOpen((open) => !open)}
          onClosePaste={() => setPasteOpen(false)}
          search={search}
          setSearch={setSearch}
          pasteText={pasteText}
          setPasteText={setPasteText}
          pasteError={pasteError}
          setPasteError={setPasteError}
          confirmRemoveId={confirmRemoveId}
          setConfirmRemoveId={setConfirmRemoveId}
        />
      )}

      <main className="main">
        <Toolbar
          current={current}
          keys={keys}
          settings={settings}
          onSettingsChange={setSettings}
          fontSize={layout.fontSize}
          columns={layout.columns}
          pageCount={pageCount}
          autoPaginated={layout.autoPaginated}
          stageMode={stageMode}
          onChangeTone={changeTone}
          onChangeCapo={changeCapo}
          onToggleEdit={() => {
            if (current) {
              setEditText(current.text);
              setEditError(null);
              setEditOpen((open) => !open);
            }
          }}
          onDownload={downloadTransposed}
          onToggleStageMode={() => setStageMode((on) => !on)}
          onToggleFullscreen={toggleFullscreen}
        />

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
          <EditBox
            editText={editText}
            onEditTextChange={(text) => {
              setEditText(text);
              setEditError(null);
            }}
            editError={editError}
            onConfirm={confirmEdit}
            onCancel={() => setEditOpen(false)}
          />
        )}

        <Stage
          stageRef={stageRef}
          current={current}
          keys={keys}
          columns={layout.pages[safePageIndex]}
          settings={settings}
          fontSize={layout.fontSize}
          pageIndex={safePageIndex}
          pageCount={pageCount}
          onOpenFilePicker={openFilePicker}
          onPasteFromEmpty={() => {
            setStageMode(false);
            setPasteOpen(true);
          }}
          onOpenText={openText}
        />
      </main>
    </div>
  );
}
