import { useRef } from "react";

/**
 * Primeira abertura, curta e sem cerimônia: uma frase do que o
 * PlayRight faz, a pasta de cifras como ação primária e uma saída
 * honesta para quem ainda não tem pasta. Sem tour: escolhida a
 * pasta, cai direto na biblioteca povoada.
 *
 * A escolha usa a mesma interface de pasta do resto do app
 * (folderSource): no instalador desktop, o seletor nativo entra
 * neste mesmo lugar e esta tela não muda.
 */

interface FirstRunProps {
  /** Este ambiente vincula pasta de forma contínua (Chrome/Edge hoje)? */
  folderSupported: boolean;
  /** Pasta escolhida sem nenhum .txt, ou erro de leitura: dito claro. */
  message: string | null;
  /** Já tentou uma pasta e ela não serviu: o botão pede outra. */
  retryFolder: boolean;
  busy: boolean;
  /** Fase real: escolher no seletor não é "lendo". */
  busyLabel: string | null;
  onChooseFolder: () => void;
  /** Sem vínculo contínuo: importar a pasta uma vez. */
  onImportFolderOnce: (fileList: FileList) => void;
  onSkip: () => void;
}

export function FirstRun({
  folderSupported,
  message,
  retryFolder,
  busy,
  busyLabel,
  onChooseFolder,
  onImportFolderOnce,
  onSkip,
}: FirstRunProps) {
  const folderInputRef = useRef<HTMLInputElement>(null);

  return (
    <main className="first-run">
      <div className="first-run-box">
        <h1>PlayRight</h1>
        <p className="first-run-lead">
          A cifra inteira na tela, no tom em que você toca.
        </p>
        <p>
          Para começar, escolha a pasta onde ficam suas cifras em{" "}
          <strong>.txt</strong>. O PlayRight lê a pasta e monta sua biblioteca:
          depois disso, salvar um .txt novo nela basta para a música entrar
          sozinha. Ele só lê a pasta, nunca escreve nela, e suas cifras e
          preferências ficam neste computador. A única saída para a internet é a
          busca que você pedir (Ctrl+G/Ctrl+P), que envia artista e título da
          música aberta ao Google ou ao YouTube.
        </p>
        {message && (
          <p className="first-run-message" role="alert">
            {message}
          </p>
        )}
        <div className="first-run-actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() =>
              folderSupported
                ? onChooseFolder()
                : folderInputRef.current?.click()
            }
          >
            {busy && busyLabel
              ? busyLabel
              : retryFolder
                ? "Escolher outra pasta"
                : "Escolher pasta de cifras"}
          </button>
          <button type="button" disabled={busy} onClick={onSkip}>
            Começar sem pasta
          </button>
        </div>
        {!folderSupported && (
          <p className="first-run-note">
            Neste navegador a pasta entra uma vez só. Para o PlayRight
            acompanhar a pasta sozinho, abra no Chrome ou no Edge.
          </p>
        )}
        <p className="first-run-note">
          Sem pasta, você abre ou cola uma cifra de cada vez — e pode vincular a
          pasta depois, no botão + da biblioteca.
        </p>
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
      </div>
    </main>
  );
}
