import { useState } from "react";
import { describeTone, type KeyContext } from "../lib/chords";
import {
  applyManualFontSize,
  type Settings,
  type Song,
  type SongDisplay,
  type ThemeName,
} from "../lib/songs";

const THEMES: { value: ThemeName; label: string }[] = [
  { value: "escuro", label: "Escuro" },
  { value: "alto-contraste", label: "Alto contraste" },
  { value: "claro", label: "Claro" },
  { value: "azul-classico", label: "Azul clássico" },
];

interface ToolbarProps {
  current: Song | null;
  keys: KeyContext | null;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  /** Exibição lembrada da música aberta; ajustar aqui é só dela. */
  display: SongDisplay;
  onDisplayChange: (display: SongDisplay) => void;
  fontSize: number;
  /** Máximo de colunas numa tela; a última pode usar menos. */
  columns: number;
  pageCount: number;
  stageMode: boolean;
  onChangeTone: (delta: number) => void;
  onChangeCapo: (delta: number) => void;
  onToggleEdit: () => void;
  onDownload: () => void;
  onToggleStageMode: () => void;
  onToggleFullscreen: () => void;
}

/**
 * Barra numa linha só: tom e capo mandam, porque são a pergunta da
 * tela. Aparência é preparação e mora recolhida num painel flutuante
 * que não empurra o palco; ações são ícones discretos com nome.
 */
export function Toolbar({
  current,
  keys,
  settings,
  onSettingsChange,
  display,
  onDisplayChange,
  fontSize,
  columns,
  pageCount,
  stageMode,
  onChangeTone,
  onChangeCapo,
  onToggleEdit,
  onDownload,
  onToggleStageMode,
  onToggleFullscreen,
}: ToolbarProps) {
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const context = current
    ? keys?.current
      ? current.capo > 0
        ? `soando em ${keys.current}, forma de ${keys.shape}`
        : `soando em ${keys.current}, sem capo`
      : `${describeTone(current.tone)}${current.capo > 0 ? `, capo ${current.capo}` : ", sem capo"}`
    : null;

  return (
    <header className="toolbar">
      <div className="toolbar-group key-controls" aria-label="Tom e capotraste">
        <span className="control-label">Tom</span>
        <button
          type="button"
          className="step-button"
          aria-label="Descer o tom"
          title="Descer o tom (Ctrl+J)"
          onClick={() => onChangeTone(-1)}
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
          className="step-button"
          aria-label="Subir o tom"
          title="Subir o tom (Ctrl+K)"
          onClick={() => onChangeTone(1)}
          disabled={!current}
        >
          +
        </button>
        <span className="control-label">Capo</span>
        <button
          type="button"
          className="step-button"
          aria-label="Descer o capotraste"
          title="Descer o capotraste (Alt+J)"
          onClick={() => onChangeCapo(-1)}
          disabled={!current}
        >
          −
        </button>
        <strong className="capo-value">{current?.capo ?? 0}</strong>
        <button
          type="button"
          className="step-button"
          aria-label="Subir o capotraste"
          title="Subir o capotraste (Alt+K)"
          onClick={() => onChangeCapo(1)}
          disabled={!current}
        >
          +
        </button>
        {context && (
          <span className="key-context stage-hide" title={context}>
            {context}
          </span>
        )}
      </div>

      <div className="toolbar-spacer" />

      <div className="toolbar-group actions" aria-label="Ações">
        <div className="appearance-wrap stage-hide">
          <button
            type="button"
            className="icon-button"
            aria-label="Aparência: tema, fonte e espaçamento"
            aria-expanded={appearanceOpen}
            title="Aparência: tema, fonte e espaçamento"
            onClick={() => setAppearanceOpen((open) => !open)}
          >
            Aa
          </button>
          {appearanceOpen && (
            <div className="appearance-panel" aria-label="Aparência">
              <label>
                Tema
                <select
                  value={settings.theme}
                  onChange={(event) =>
                    onSettingsChange({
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
                Fonte {display.autoFit ? "automática" : "manual"} {fontSize}px ·{" "}
                {pageCount > 1 && columns > 1 ? "até " : ""}
                {columns} {columns === 1 ? "coluna" : "colunas"}
                {pageCount > 1 ? ` · ${pageCount} telas` : ""}
                <input
                  type="range"
                  min={11}
                  max={28}
                  value={fontSize}
                  aria-label="Tamanho da fonte desta música"
                  disabled={!current}
                  onChange={(event) =>
                    onDisplayChange(
                      applyManualFontSize(display, Number(event.target.value)),
                    )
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
                  value={display.lineSpacing}
                  aria-label="Espaçamento entre linhas desta música"
                  disabled={!current}
                  onChange={(event) =>
                    onDisplayChange({
                      ...display,
                      lineSpacing: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={display.autoFit}
                  disabled={!current}
                  onChange={(event) =>
                    onDisplayChange({
                      ...display,
                      autoFit: event.target.checked,
                    })
                  }
                />
                Caber na tela
              </label>
            </div>
          )}
        </div>
        <button
          type="button"
          className="icon-button stage-hide"
          aria-label="Editar texto da cifra"
          title="Editar texto da cifra"
          disabled={!current}
          onClick={onToggleEdit}
        >
          ✎
        </button>
        <button
          type="button"
          className="icon-button stage-hide"
          aria-label="Baixar a cifra no tom atual"
          title="Baixar a cifra no tom atual"
          disabled={!current}
          onClick={onDownload}
        >
          ↓
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={stageMode ? "Sair do modo palco" : "Entrar no modo palco"}
          title={stageMode ? "Sair do modo palco" : "Modo palco"}
          onClick={onToggleStageMode}
        >
          {stageMode ? "□" : "▷"}
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Tela cheia"
          title="Tela cheia"
          onClick={onToggleFullscreen}
        >
          ⛶
        </button>
      </div>
    </header>
  );
}
