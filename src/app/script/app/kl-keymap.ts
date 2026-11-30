/**
 * ColorMari: the keyboard shortcuts of the headless app as data - which action a key combination
 * does, so a player can bind them anew (the D2 UI's shortcut editor, stored per browser).
 *
 * A binding names the key by what it **types** (`z`, `[`, `?`), never by where it sits: `Ctrl+Z`
 * is undo on a German keyboard (where that key's position is `KeyY`) as on an English one, and
 * a keymap exported in one browser means the same keys in another. Upstream's KeyListener reads
 * `KeyboardEvent.key` too, but knows only a fixed list of keys; this module reads any key.
 *
 * What stays fixed and is not in here: Shift while drawing (straight line, snapping), Enter and
 * Esc applying or discarding a transformation, the arrows (view, selection), the mouse buttons.
 */

/** Actions done once per key press. */
export const KL_PRESS_ACTIONS = [
  // tools
  'toolBrush',
  'toolPenBlend',
  'toolEraser',
  'brushErases',
  'toolEyedropper',
  'toolShape',
  'toolFill',
  'toolSelect',
  // brush
  'sizeDown',
  'sizeUp',
  'opacity10',
  'opacity20',
  'opacity30',
  'opacity40',
  'opacity50',
  'opacity60',
  'opacity70',
  'opacity80',
  'opacity90',
  'opacity100',
  'swapColors',
  'defaultColors',
  // selection
  'selectAll',
  'deselect',
  // layers
  'layerUp',
  'layerDown',
  'clearLayer',
  'fillLayer',
  // view
  'zoomIn',
  'zoomOut',
  'fit',
  'actualSize',
  'mirror',
  // history and the picture
  'undo',
  'redo',
  'save',
  'copy',
  // the UI's overview of the keys - handled by the page, not the engine
  'overview',
] as const;

/** Actions lasting as long as their key is held: a tool of the easel taken for that time. */
export const KL_HOLD_ACTIONS = ['holdPan', 'holdEyedropper', 'holdRotate', 'holdZoom'] as const;

export type TKlPressAction = (typeof KL_PRESS_ACTIONS)[number];
export type TKlHoldAction = (typeof KL_HOLD_ACTIONS)[number];
export type TKlShortcutAction = TKlPressAction | TKlHoldAction;

export const KL_SHORTCUT_ACTIONS: readonly TKlShortcutAction[] = [...KL_PRESS_ACTIONS, ...KL_HOLD_ACTIONS];

/** The easel's trigger of the temporary tool a hold action takes (`TEMP_TRIGGERS_KEYS`). */
export const KL_HOLD_TRIGGERS: Record<TKlHoldAction, 'space' | 'alt' | 'r' | 'z'> = {
  holdPan: 'space',
  holdEyedropper: 'alt',
  holdRotate: 'r',
  holdZoom: 'z',
};

export function isHoldAction(action: TKlShortcutAction): action is TKlHoldAction {
  return (KL_HOLD_ACTIONS as readonly string[]).includes(action);
}

/**
 * A key combination. `key` = what the key types, lower case (`z`, `[`, `ä`), or a named key
 * (`space`, `enter`, `escape`, `backspace`, `delete`, `tab`, `pageup`, `pagedown`, `home`, `end`,
 * `insert`, `left`/`right`/`up`/`down`, `f1`…`f24`), or a modifier held on its own (`ctrl`, `alt`,
 * `shift`) - for a hold action.
 *
 * `ctrl` = Ctrl, or Cmd on a Mac (either counts, as the engine always read them).
 *
 * A character other than a letter or digit carries no `shift` or `alt`: the character already
 * says what was held (`?` is Shift+ß on a German keyboard and Shift+/ on an English one; `[` is
 * AltGr+8 or Option+5 on German ones).
 */
export type TKlKeyCombo = { key: string; ctrl?: boolean; alt?: boolean; shift?: boolean };

/** Every action with its combinations (up to two; none = not bound). */
export type TKlKeymap = Record<TKlShortcutAction, TKlKeyCombo[]>;

/** How many combinations one action may have. */
export const KL_MAX_COMBOS_PER_ACTION = 2;

export const MODIFIER_KEYS = ['ctrl', 'alt', 'shift'] as const;

const c = (key: string, mods: Omit<TKlKeyCombo, 'key'> = {}): TKlKeyCombo => ({ key, ...mods });
const ctrl = (key: string, mods: Omit<TKlKeyCombo, 'key' | 'ctrl'> = {}) => c(key, { ctrl: true, ...mods });

/** The keys as they were before they could be changed - what a new browser gets. */
export const DEFAULT_KL_KEYMAP: Readonly<TKlKeymap> = Object.freeze({
  toolBrush: [c('b')],
  toolPenBlend: [c('b', { shift: true })],
  toolEraser: [c('e')],
  brushErases: [c('e', { shift: true })],
  toolEyedropper: [c('i')],
  toolShape: [c('u')],
  toolFill: [c('g')],
  toolSelect: [c('l')],
  sizeDown: [c('[')],
  sizeUp: [c(']')],
  opacity10: [c('1')],
  opacity20: [c('2')],
  opacity30: [c('3')],
  opacity40: [c('4')],
  opacity50: [c('5')],
  opacity60: [c('6')],
  opacity70: [c('7')],
  opacity80: [c('8')],
  opacity90: [c('9')],
  opacity100: [c('0')],
  swapColors: [c('x')],
  defaultColors: [c('d')],
  selectAll: [ctrl('a')],
  deselect: [ctrl('d')],
  layerUp: [c('pageup')],
  layerDown: [c('pagedown')],
  clearLayer: [c('delete'), c('backspace')],
  fillLayer: [c('enter')],
  zoomIn: [c('+'), c('=')],
  zoomOut: [c('-')],
  fit: [c('home'), ctrl('0')],
  actualSize: [c('end')],
  mirror: [c('m')],
  undo: [ctrl('z')],
  redo: [ctrl('z', { shift: true }), ctrl('y')],
  save: [ctrl('s')],
  copy: [ctrl('c')],
  overview: [c('?')],
  holdPan: [c('space')],
  holdEyedropper: [c('alt')],
  holdRotate: [c('r')],
  holdZoom: [c('z')],
});

/** A fresh, changeable copy of the defaults. */
export function defaultKlKeymap(): TKlKeymap {
  return Object.fromEntries(
    KL_SHORTCUT_ACTIONS.map(action => [action, DEFAULT_KL_KEYMAP[action].map(combo => ({ ...combo }))])
  ) as TKlKeymap;
}

// ----------------------------------------------------------------------------------- combo <-> text

/** Named keys of `KeyboardEvent.key` and what a combination calls them. */
const NAMED_KEYS: Record<string, string> = {
  ' ': 'space',
  Spacebar: 'space',
  Enter: 'enter',
  Escape: 'escape',
  Esc: 'escape',
  Backspace: 'backspace',
  Delete: 'delete',
  Del: 'delete',
  Tab: 'tab',
  Insert: 'insert',
  PageUp: 'pageup',
  PageDown: 'pagedown',
  Home: 'home',
  End: 'end',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Left: 'left',
  Right: 'right',
  Up: 'up',
  Down: 'down',
  ContextMenu: 'contextmenu',
  Pause: 'pause',
  PrintScreen: 'printscreen',
  ScrollLock: 'scrolllock',
};

/** Modifier keys pressed on their own; Cmd counts as Ctrl, AltGr as Alt. */
const MODIFIER_NAMES: Record<string, 'ctrl' | 'alt' | 'shift'> = {
  Control: 'ctrl',
  Meta: 'ctrl',
  OS: 'ctrl',
  Alt: 'alt',
  AltGraph: 'alt',
  Shift: 'shift',
};

/** Keys a combination never names: they lock, or only change what other keys type. */
const IGNORED_KEYS = ['CapsLock', 'NumLock', 'Fn', 'FnLock', 'Hyper', 'Super', 'Symbol', 'SymbolLock', 'Process'];

const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;

/** One character (a code point, so `ß` or an emoji counts as one). */
const isOneCharacter = (key: string) => [...key].length === 1;

/** True for a key that types a character other than a letter or digit (`[`, `?`, `+`). */
export function isSymbolKey(key: string): boolean {
  return isOneCharacter(key) && !LETTER_OR_DIGIT.test(key);
}

/** Makes a combination canonical: lower-case key, no `false` modifiers, none a symbol cannot carry. */
export function normalizeCombo(combo: TKlKeyCombo): TKlKeyCombo {
  const key = combo.key.toLowerCase();
  const result: TKlKeyCombo = { key };
  if ((MODIFIER_KEYS as readonly string[]).includes(key)) {
    // a modifier held on its own carries no other
    return result;
  }
  if (combo.ctrl) result.ctrl = true;
  if (combo.alt && !isSymbolKey(key)) result.alt = true;
  if (combo.shift && !isSymbolKey(key)) result.shift = true;
  return result;
}

/**
 * Text form of a combination, also its identity: `ctrl+shift+z`, `space`, `?`, `ctrl++`.
 * Modifiers always in the order ctrl, alt, shift.
 */
export function comboToString(combo: TKlKeyCombo): string {
  const n = normalizeCombo(combo);
  return [n.ctrl && 'ctrl', n.alt && 'alt', n.shift && 'shift', n.key].filter(Boolean).join('+');
}

/** Reads the text form back; modifiers in any order and case (`Shift+Ctrl+Z`); null if it is none. */
export function parseCombo(text: string): TKlKeyCombo | null {
  if (typeof text !== 'string' || text.length === 0) return null;
  // no trimming: ' ' is the space bar
  const match = /^((?:(?:ctrl|cmd|control|alt|option|shift)\+)*)(.+)$/i.exec(text);
  if (!match) return null;
  const mods = match[1].toLowerCase();
  const key = match[2] === ' ' ? 'space' : match[2].toLowerCase();
  if (!isOneCharacter(key) && !isKnownNamedKey(key)) return null;
  return normalizeCombo({
    key,
    ctrl: /(^|\+)(ctrl|cmd|control)\+/.test('+' + mods),
    alt: /(^|\+)(alt|option)\+/.test('+' + mods),
    shift: /(^|\+)shift\+/.test('+' + mods),
  });
}

const NAMED_VALUES = new Set([...Object.values(NAMED_KEYS), ...MODIFIER_KEYS]);

/** A name a combination may carry for a key that types nothing. */
export function isKnownNamedKey(key: string): boolean {
  return NAMED_VALUES.has(key) || /^f([1-9]|1[0-9]|2[0-4])$/.test(key);
}

export function sameCombo(a: TKlKeyCombo, b: TKlKeyCombo): boolean {
  return comboToString(a) === comboToString(b);
}

// ----------------------------------------------------------------------------------- the keyboard

/**
 * What each physical key types without a modifier, on the keyboard of this browser. Needed only
 * where a key event does not say it itself: on a Mac, Option+Z types `Ω` (and Option+E a dead
 * key), and the binding Alt+Z must still be found.
 *
 * Learned from every key pressed without modifiers; before that, from the browser's layout map
 * (Chromium's `navigator.keyboard`); last, from the key's position on an English keyboard.
 */
export class KlKeyboardLayout {
  private readonly learned = new Map<string, string>();
  private readonly fromBrowser = new Map<string, string>();

  constructor(askBrowser = true) {
    if (!askBrowser) return;
    try {
      const keyboard = (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } })
        .keyboard;
      keyboard
        ?.getLayoutMap?.()
        .then(map => map.forEach((key, code) => this.fromBrowser.set(code, key.toLowerCase())))
        .catch(() => {});
    } catch {
      // no layout map - learning and the fallback will do
    }
  }

  /** Remembers what a key typed when nothing but perhaps Shift was held. */
  learn(e: KeyboardEvent): void {
    if (!e.code || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isOneCharacter(e.key)) return;
    // Shift on a digit types a symbol, which is not the key's own character
    if (e.shiftKey && !/\p{L}/u.test(e.key)) return;
    this.learned.set(e.code, e.key.toLowerCase());
  }

  /** What the key at `code` types without a modifier, as far as known. */
  baseOf(code: string): string | undefined {
    return this.learned.get(code) ?? this.fromBrowser.get(code) ?? positionalBase(code);
  }
}

const POSITIONAL: Record<string, string> = {
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlBackslash: '<',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  NumpadMultiply: '*',
  NumpadDivide: '/',
  NumpadDecimal: '.',
};

/** What a key types on an English (US) keyboard - the last guess. */
function positionalBase(code: string): string | undefined {
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1].toLowerCase();
  m = /^(?:Digit|Numpad)([0-9])$/.exec(code);
  if (m) return m[1];
  return POSITIONAL[code];
}

/** One layout per page: what it learned holds for every engine on it. */
export const KL_KEYBOARD_LAYOUT = new KlKeyboardLayout(typeof navigator !== 'undefined');

/**
 * The combination a key event is, or null for an event no binding can name (a lock key, a key
 * the browser could not identify).
 */
export function comboFromKeyEvent(
  e: KeyboardEvent,
  layout: KlKeyboardLayout = KL_KEYBOARD_LAYOUT
): TKlKeyCombo | null {
  const rawKey = e.key;
  if (!rawKey || IGNORED_KEYS.includes(rawKey)) return null;

  if (rawKey in MODIFIER_NAMES) {
    return { key: MODIFIER_NAMES[rawKey] };
  }

  // AltGr: Windows reports it as Ctrl+Alt - neither is meant, the character says what it types
  const altGraph = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
  const ctrlHeld = e.metaKey || (e.ctrlKey && !altGraph);
  const altHeld = e.altKey && !altGraph;
  const shiftHeld = e.shiftKey;

  let key: string | undefined;
  if (rawKey in NAMED_KEYS) {
    key = NAMED_KEYS[rawKey];
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(rawKey)) {
    key = rawKey.toLowerCase();
  } else if (isOneCharacter(rawKey)) {
    key = rawKey.toLowerCase();
    const base = e.code ? layout.baseOf(e.code) : undefined;
    // Option on a Mac types another character (Option+Z = Ω): the binding names the key's own
    if (altHeld && base && key !== base && !/^[\x20-\x7e]$/.test(key)) {
      key = base;
    }
    // Shift on a digit types a symbol that differs between keyboards (Shift+7 = & or /):
    // the binding names the digit
    const digit = /^Digit([0-9])$/.exec(e.code ?? '');
    if (shiftHeld && digit && !/^[0-9]$/.test(key)) {
      key = digit[1];
    }
  } else {
    // a dead key (Option+E, ´), or a key the browser cannot name: the key's own character
    const base = e.code ? layout.baseOf(e.code) : undefined;
    if (!base) return null;
    key = base;
  }

  return normalizeCombo({ key, ctrl: ctrlHeld, alt: altHeld, shift: shiftHeld });
}

// ----------------------------------------------------------------------------------- lookup

/** A keymap made fast to ask: combination text -> action. */
export class KlKeymapIndex {
  private readonly byCombo = new Map<string, TKlShortcutAction>();

  constructor(keymap: TKlKeymap) {
    for (const action of KL_SHORTCUT_ACTIONS) {
      for (const combo of keymap[action] ?? []) {
        const text = comboToString(combo);
        // the editor refuses doubles; should one get here anyway, the first action keeps the key
        if (!this.byCombo.has(text)) this.byCombo.set(text, action);
      }
    }
  }

  actionOf(combo: TKlKeyCombo | null): TKlShortcutAction | undefined {
    return combo ? this.byCombo.get(comboToString(combo)) : undefined;
  }

  /** The action of a key event, if any. */
  actionOfEvent(e: KeyboardEvent, layout: KlKeyboardLayout = KL_KEYBOARD_LAYOUT): TKlShortcutAction | undefined {
    return this.actionOf(comboFromKeyEvent(e, layout));
  }
}
