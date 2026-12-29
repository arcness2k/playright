/**
 * Reconhecimento e transposição de acordes em cifras de texto puro.
 *
 * Uma linha só é tratada como linha de acordes quando todos os seus
 * elementos são acordes (ou marcações de seção/barra/repetição). Assim,
 * palavras da letra que por acaso começam com A–G nunca são transpostas.
 */

const SHARP_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];
const FLAT_NAMES = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];
const ROOT_PITCH: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Sufixos aceitos depois da fundamental: m, 7M, m7, sus4, add9, dim, 7(b5)... */
const SUFFIX =
  "(?:maj|min|dim|aug|sus|add|m|M|°|ø|[0-9]|#|b|\\+|-|\\([^)]*\\))*";

const CHORD_PATTERN = new RegExp(
  `^([A-G])(#|b)?(${SUFFIX})(?:/([A-G])(#|b)?)?$`,
);

export interface ParsedChord {
  root: string;
  accidental: string;
  suffix: string;
  bassRoot?: string;
  bassAccidental?: string;
}

export function parseChord(token: string): ParsedChord | null {
  const match = CHORD_PATTERN.exec(token);
  if (!match) return null;
  const [, root, accidental = "", suffix = "", bassRoot, bassAccidental = ""] =
    match;
  // Uma letra solta seguida só de texto comum (ex.: "Deus") não casa porque
  // o sufixo não aceita letras fora das qualidades conhecidas.
  return {
    root,
    accidental,
    suffix,
    bassRoot,
    bassAccidental: bassRoot ? bassAccidental : undefined,
  };
}

export function isChord(token: string): boolean {
  return parseChord(token) !== null;
}

function pitchOf(root: string, accidental: string): number {
  const base = ROOT_PITCH[root];
  const delta = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
  return (base + delta + 12) % 12;
}

function nameOf(pitch: number, preferFlats: boolean): string {
  return (preferFlats ? FLAT_NAMES : SHARP_NAMES)[((pitch % 12) + 12) % 12];
}

/** Transpõe um acorde isolado por `semitones` (pode ser negativo). */
export function transposeChord(chord: string, semitones: number): string {
  const parsed = parseChord(chord);
  if (!parsed || semitones === 0) return chord;
  const preferFlats =
    parsed.accidental === "b" || parsed.bassAccidental === "b";
  const root = nameOf(
    pitchOf(parsed.root, parsed.accidental) + semitones,
    preferFlats,
  );
  let result = root + parsed.suffix;
  if (parsed.bassRoot) {
    const bass = nameOf(
      pitchOf(parsed.bassRoot, parsed.bassAccidental ?? "") + semitones,
      preferFlats,
    );
    result += `/${bass}`;
  }
  return result;
}

const SECTION_PATTERN = /^\[[^\]]+\]$/;
const NEUTRAL_TOKENS = new Set([
  "|",
  "||",
  "-",
  "–",
  ":",
  "%",
  "(2x)",
  "(3x)",
  "2x",
  "3x",
]);

/** Elemento de linha que não é acorde, mas pode conviver com acordes. */
function isNeutralToken(token: string): boolean {
  return (
    SECTION_PATTERN.test(token) ||
    NEUTRAL_TOKENS.has(token.toLowerCase()) ||
    /^-+$/.test(token)
  );
}

/**
 * Verdadeiro quando a linha contém ao menos um acorde e nenhum elemento
 * que não seja acorde, seção [Intro] ou marcação neutra.
 */
export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let chords = 0;
  for (const token of tokens) {
    if (isChord(token)) chords += 1;
    else if (!isNeutralToken(token)) return false;
  }
  return chords > 0;
}

export function isSectionLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => isNeutralToken(token));
}

const KEY_LINE_PATTERN = /^(\s*Tom\s*:\s*)([A-G](?:#|b)?m?)\s*$/i;

/**
 * Transpõe uma linha de acordes preservando, tanto quanto possível, a
 * coluna em que cada acorde estava sobre a letra.
 */
export function transposeLine(line: string, semitones: number): string {
  if (semitones === 0) return line;
  const keyMatch = KEY_LINE_PATTERN.exec(line);
  if (keyMatch) {
    const [, prefix, key] = keyMatch;
    return prefix + transposeChord(key, semitones);
  }
  if (!isChordLine(line)) return line;

  let result = "";
  let cursor = 0;
  for (const match of line.matchAll(/\S+/g)) {
    const token = match[0];
    const start = match.index ?? 0;
    // Mantém a coluna original: completa com espaços até a posição dela.
    if (result.length < start) result += " ".repeat(start - result.length);
    result += isChord(token) ? transposeChord(token, semitones) : token;
    cursor = start + token.length;
  }
  // Preserva espaços finais da linha original.
  if (result.length < line.length && cursor <= line.length) {
    result += " ".repeat(line.length - result.length);
  }
  return result;
}

/** Transpõe a cifra inteira; linhas de letra passam intactas. */
export function transposeText(text: string, semitones: number): string {
  if (semitones === 0) return text;
  return text
    .split("\n")
    .map((line) => transposeLine(line, semitones))
    .join("\n");
}

/** Tom declarado numa linha "Tom: E", já transposto; null se não houver. */
export function declaredKey(text: string, semitones: number): string | null {
  for (const line of text.split("\n")) {
    const match = KEY_LINE_PATTERN.exec(line);
    if (match) return transposeChord(match[2], semitones);
  }
  return null;
}

/**
 * Contexto do tom para a tela responder "em que tom, com capo onde":
 * tom original declarado, tom que soa agora e forma que a mão toca
 * (tom atual menos a casa do capo). Sem "Tom:" declarado, tudo null —
 * o app não inventa tom que a cifra não declarou.
 */
export interface KeyContext {
  original: string | null;
  current: string | null;
  shape: string | null;
}

export function keyContext(
  text: string,
  tone: number,
  capo: number,
): KeyContext {
  return {
    original: declaredKey(text, 0),
    current: declaredKey(text, tone),
    shape: declaredKey(text, tone - capo),
  };
}

/** Transposição em linguagem de músico, não código: "+2" vira frase. */
export function describeTone(tone: number): string {
  if (tone === 0) return "tom original da cifra";
  const amount = Math.abs(tone);
  const unit = amount === 1 ? "semitom" : "semitons";
  const direction = tone > 0 ? "acima" : "abaixo";
  return `${amount} ${unit} ${direction} do original`;
}

/**
 * Indicador do canto do palco: só nota/forma compacta, no tamanho de
 * sempre. Frase explicativa ("tom original da cifra", "2 semitons
 * acima") mora na barra de preparação, uma vez — texto longo em
 * tamanho de nota disputa com a cifra e perde o sentido.
 * Sem "Tom:" declarado, o app não inventa nota: mostra "original"
 * (pequeno, não é nota) ou o deslocamento "+2"/"-3", e o capo abaixo.
 */
export interface CompactToneLabel {
  primary: string;
  /** "original" não é nota: entra pequeno, sem fingir destaque. */
  primaryIsNote: boolean;
  secondary: string;
}

export function compactToneLabel(
  keys: KeyContext | null,
  tone: number,
  capo: number,
): CompactToneLabel {
  if (keys?.current) {
    return {
      primary: keys.current,
      primaryIsNote: true,
      secondary:
        capo > 0
          ? `capo ${capo}${keys.shape ? ` · forma de ${keys.shape}` : ""}`
          : "sem capo",
    };
  }
  return {
    primary: tone === 0 ? "original" : `${tone > 0 ? "+" : ""}${tone}`,
    primaryIsNote: tone !== 0,
    secondary: capo > 0 ? `capo ${capo}` : "sem capo",
  };
}

/** Limite da transposição pelos controles: além de 11, é outro tom. */
export const TONE_LIMIT = 11;

export function clampTone(tone: number): number {
  return Math.min(TONE_LIMIT, Math.max(-TONE_LIMIT, tone));
}
