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
  autoPaginated: boolean;
  stageMode: boolean;
  onChangeTone: (delta: number) => void;
  onChangeCapo: (delta: number) => void;
  onToggleEdit: () => void;
  onDownload: () => void;
  onToggleStageMode: () => void;
  onToggleFullscreen: () => void;
  /** Paginação absurda de ajuste herdado: aviso e volta em um clique. */
  layoutWarning: string | null;
  onResetDisplay: () => void;
}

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
  autoPaginated,
  stageMode,
  onChangeTone,
  onChangeCapo,
  onToggleEdit,
  onDownload,
  onToggleStageMode,
  onToggleFullscreen,
  layoutWarning,
  onResetDisplay,
}: ToolbarProps) {
  return (
    <header className="toolbar">
      <div className="toolbar-group key-controls" aria-label="Tom e capotraste">
        <span className="control-label">Tom</span>
        <button
          type="button"
          aria-label="Descer o tom"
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
          aria-label="Subir o tom"
          onClick={() => onChangeTone(1)}
          disabled={!current}
        >
          +
        </button>
        <span className="control-label">Capo</span>
        <button
          type="button"
          aria-label="Descer o capotraste"
          onClick={() => onChangeCapo(-1)}
          disabled={!current}
        >
          −
        </button>
        <strong className="capo-value">{current?.capo ?? 0}</strong>
        <button
          type="button"
          aria-label="Subir o capotraste"
          onClick={() => onChangeCapo(1)}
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
              onDisplayChange({ ...display, autoFit: event.target.checked })
            }
          />
          Caber na tela
        </label>
        {layoutWarning && (
          <span className="fit-warning" role="alert">
            {layoutWarning}{" "}
            <button type="button" className="link" onClick={onResetDisplay}>
              Voltar a caber na tela
            </button>
          </span>
        )}
        {autoPaginated && !layoutWarning && (
          <span className="fit-warning">
            Não coube legível numa tela — Espaço avança.
          </span>
        )}
      </div>

      <div className="toolbar-group actions" aria-label="Ações">
        <button
          type="button"
          className="stage-hide"
          disabled={!current}
          onClick={onToggleEdit}
        >
          Editar texto
        </button>
        <button
          type="button"
          className="stage-hide"
          disabled={!current}
          onClick={onDownload}
        >
          Baixar no tom atual
        </button>
        <button type="button" onClick={onToggleStageMode}>
          {stageMode ? "Sair do palco" : "Modo palco"}
        </button>
        <button type="button" onClick={onToggleFullscreen}>
          Tela cheia
        </button>
      </div>
    </header>
  );
}
