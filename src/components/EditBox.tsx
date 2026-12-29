interface EditBoxProps {
  editText: string;
  editTitle: string;
  editArtist: string;
  /** Música da pasta: a pasta é a fonte e a edição local será substituída. */
  fromFolder: boolean;
  onEditTextChange: (text: string) => void;
  onEditTitleChange: (title: string) => void;
  onEditArtistChange: (artist: string) => void;
  editError: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onDetachFromFolder: () => void;
}

export function EditBox({
  editText,
  editTitle,
  editArtist,
  fromFolder,
  onEditTextChange,
  onEditTitleChange,
  onEditArtistChange,
  editError,
  onConfirm,
  onCancel,
  onDetachFromFolder,
}: EditBoxProps) {
  return (
    <div className="edit-box">
      {fromFolder && (
        <div className="edit-folder-warning" role="note">
          <p>
            Esta música vem da pasta vinculada, e a pasta é a fonte: editar aqui
            vale até a próxima leitura, quando o arquivo substitui o texto. Para
            editar de verdade, edite o .txt na pasta — ou desvincule esta música
            e edite aqui.
          </p>
          <button type="button" onClick={onDetachFromFolder}>
            Desvincular esta música e editar aqui
          </button>
        </div>
      )}
      <div className="edit-names">
        <label>
          Título
          <input
            value={editTitle}
            onChange={(event) => onEditTitleChange(event.target.value)}
            aria-label="Título da música"
            disabled={fromFolder}
          />
        </label>
        <label>
          Artista
          <input
            value={editArtist}
            onChange={(event) => onEditArtistChange(event.target.value)}
            aria-label="Artista da música"
            disabled={fromFolder}
          />
        </label>
      </div>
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
