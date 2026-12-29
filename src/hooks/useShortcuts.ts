import { useEffect } from "react";

interface ShortcutActions {
  changeTone: (delta: number) => void;
  changeCapo: (delta: number) => void;
  openFilePicker: () => void;
  reopenLastFile: () => void;
  searchWeb: (site: "google" | "youtube") => void;
  advanceScreen: () => void;
  backScreen: () => void;
}

/** Atalhos do visualizador original, preservados. */
export function useShortcuts(actions: ShortcutActions) {
  const {
    changeTone,
    changeCapo,
    openFilePicker,
    reopenLastFile,
    searchWeb,
    advanceScreen,
    backScreen,
  } = actions;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      // Digitando em campo, atalho não dispara. Barra de fonte e
      // caixinha não são digitação: depois de arrastar a fonte, o
      // Espaço precisa continuar virando a tela.
      const typing =
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable ||
        (target.tagName === "INPUT" &&
          !["range", "checkbox", "radio"].includes(
            (target as HTMLInputElement).type,
          ));
      if (typing) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey && event.altKey && key === "o") {
        event.preventDefault();
        reopenLastFile();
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
        openFilePicker();
      } else if (event.ctrlKey && key === "g") {
        event.preventDefault();
        searchWeb("google");
      } else if (event.ctrlKey && key === "p") {
        event.preventDefault();
        searchWeb("youtube");
      } else if (event.key === " ") {
        // Transição entre telas é só o Espaço; Shift volta.
        event.preventDefault();
        if (event.shiftKey) backScreen();
        else advanceScreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    advanceScreen,
    backScreen,
    changeCapo,
    changeTone,
    openFilePicker,
    reopenLastFile,
    searchWeb,
  ]);
}
