import type { AppNotice } from "../hooks/useLibrary";

/**
 * Avisos são camada flutuante sobre a faixa reservada do palco:
 * aparecer ou sumir nunca muda o tamanho nem a posição da cifra.
 * Transitório some sozinho, sem botão; quem pede ação fica, com a
 * ação nomeada e um × para dispensar. Nada de "Entendi" para o que
 * não pede decisão.
 */
interface NoticeLayerProps {
  notices: AppNotice[];
  onDismiss: (id: number) => void;
  /** Falha ao guardar: pede ação (backup), fica até agir/dispensar. */
  storageWarning: boolean;
  onExportBackup: () => void;
  onDismissStorageWarning: () => void;
  /** Paginação absurda de ajuste herdado: condição, não evento. */
  layoutWarning: string | null;
  onResetDisplay: () => void;
}

export function NoticeLayer({
  notices,
  onDismiss,
  storageWarning,
  onExportBackup,
  onDismissStorageWarning,
  layoutWarning,
  onResetDisplay,
}: NoticeLayerProps) {
  if (!storageWarning && !layoutWarning && notices.length === 0) return null;
  return (
    <div className="notice-layer">
      {storageWarning && (
        <p className="notice notice-action" role="alert">
          <span>
            Não consegui guardar neste computador — o armazenamento pode estar
            cheio ou bloqueado. O que você fez continua na tela, mas pode não
            sobreviver ao fechar.
          </span>
          <button type="button" className="link" onClick={onExportBackup}>
            Exportar backup agora
          </button>
          <button
            type="button"
            className="notice-dismiss"
            aria-label="Dispensar aviso"
            onClick={onDismissStorageWarning}
          >
            ×
          </button>
        </p>
      )}
      {layoutWarning && (
        <p className="notice notice-action" role="alert">
          <span>{layoutWarning}</span>
          <button type="button" className="link" onClick={onResetDisplay}>
            Voltar a caber na tela
          </button>
        </p>
      )}
      {notices.map((notice) => (
        <p
          key={notice.id}
          className={`notice${notice.kind === "action" ? " notice-action" : ""}`}
          role={notice.kind === "action" ? "alert" : "status"}
        >
          <span>{notice.text}</span>
          {notice.actionLabel && notice.onAction && (
            <button
              type="button"
              className="link"
              onClick={() => {
                notice.onAction?.();
                onDismiss(notice.id);
              }}
            >
              {notice.actionLabel}
            </button>
          )}
          {notice.kind === "action" && (
            <button
              type="button"
              className="notice-dismiss"
              aria-label="Dispensar aviso"
              onClick={() => onDismiss(notice.id)}
            >
              ×
            </button>
          )}
        </p>
      ))}
    </div>
  );
}
