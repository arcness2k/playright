import { useEffect } from "react";

interface ShortcutActions {
  changeTone: (delta: number) => void;
  changeCapo: (delta: number) => void;
  openFilePicker: () => void;
  reopenLastFile: () => void;
  searchWeb: (site: "google" | "youtube") => void;
  advanceScreen: () => void;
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
  } = actions;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.tagName === "TEXTAREA" ||
        target.tagName === "INPUT" ||
        target.tagName === "SELECT"
      )
        return;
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
        event.preventDefault();
        advanceScreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    advanceScreen,
    changeCapo,
    changeTone,
    openFilePicker,
    reopenLastFile,
    searchWeb,
  ]);
}
