interface EditBoxProps {
  editText: string;
  onEditTextChange: (text: string) => void;
  editError: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function EditBox({
  editText,
  onEditTextChange,
  editError,
  onConfirm,
  onCancel,
}: EditBoxProps) {
  return (
    <div className="edit-box">
      <textarea
        value={editText}
        onChange={(event) => onEditTextChange(event.target.value)}
        rows={12}
        aria-label="Texto da cifra"
      />
      {editError && (
        <p className="error" role="alert">
          {editError}
        </p>
      )}
      <div className="edit-actions">
        <button type="button" className="primary" onClick={onConfirm}>
          Salvar texto
        </button>
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
