import type { RefObject } from "react";
import {
  compactToneLabel,
  isChord,
  isChordLine,
  isSectionLine,
  type KeyContext,
} from "../lib/chords";
import { EXAMPLE_SONG, type Song } from "../lib/songs";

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

interface StageProps {
  stageRef: RefObject<HTMLElement>;
  current: Song | null;
  keys: KeyContext | null;
  /** Colunas da tela atual, já escolhidas pelo sistema. */
  columns: string[][];
  lineSpacing: number;
  fontSize: number;
  /** Posição no setlist do dia, quando a música aberta está nele. */
  setlistInfo: {
    index: number;
    total: number;
    nextTitle: string | null;
  } | null;
  pageIndex: number;
  pageCount: number;
  /** Biblioteca vazia: só aí o exemplo aparece, como orientação. */
  libraryEmpty: boolean;
  onOpenFilePicker: () => void;
  onPasteFromEmpty: () => void;
  onOpenText: (text: string, fallbackTitle: string) => void;
  /** Sem pasta vinculada: convite no estado vazio, sem perseguir. */
  onLinkFolder: (() => void) | null;
}

export function Stage({
  stageRef,
  current,
  keys,
  columns,
  lineSpacing,
  fontSize,
  setlistInfo,
  pageIndex,
  pageCount,
  libraryEmpty,
  onOpenFilePicker,
  onPasteFromEmpty,
  onOpenText,
  onLinkFolder,
}: StageProps) {
  // Canto do palco: só nota/forma compacta. A frase que explica
  // mora na barra de preparação, uma vez.
  const toneLabel = current
    ? compactToneLabel(keys, current.tone, current.capo)
    : null;
  return (
    <section
      ref={stageRef}
      className="stage"
      style={{ fontSize, lineHeight: lineSpacing }}
    >
      {current ? (
        <>
          {toneLabel && (
            <div
              className="tone-indicator"
              key={`${current.tone}-${current.capo}`}
              aria-live="polite"
            >
              <strong className={toneLabel.primaryIsNote ? "" : "not-a-note"}>
                {toneLabel.primary}
              </strong>
              <span>{toneLabel.secondary}</span>
            </div>
          )}
          <div
            className="sheet"
            style={{
              gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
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
          {setlistInfo && (
            <div className="setlist-indicator" aria-live="polite">
              Setlist {setlistInfo.index + 1} de {setlistInfo.total}
              {setlistInfo.nextTitle
                ? ` · próxima: ${setlistInfo.nextTitle}`
                : " · última do setlist"}
            </div>
          )}
          {pageCount > 1 && (
            <div className="page-indicator" aria-live="polite">
              Tela {pageIndex + 1} de {pageCount}
              {pageIndex + 1 < pageCount ? " · Espaço avança" : ""}
            </div>
          )}
        </>
      ) : (
        <div className="empty-stage">
          <h2>Nenhuma cifra aberta</h2>
          <p>
            Abra um arquivo .txt, cole o texto de uma cifra ou vincule a pasta
            onde suas cifras ficam. O que você abrir fica na biblioteca, com
            tom, capo e exibição lembrados.
          </p>
          <div className="empty-actions">
            <button
              type="button"
              className="primary"
              onClick={onOpenFilePicker}
            >
              Abrir .txt
            </button>
            <button type="button" onClick={onPasteFromEmpty}>
              Colar cifra
            </button>
            {onLinkFolder && (
              <button type="button" onClick={onLinkFolder}>
                Vincular pasta de cifras
              </button>
            )}
            {libraryEmpty && (
              <button
                type="button"
                className="link"
                onClick={() => onOpenText(EXAMPLE_SONG, "Canção Inventada")}
              >
                Ver uma cifra de exemplo
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
