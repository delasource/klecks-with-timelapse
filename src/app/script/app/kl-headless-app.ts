import { append, copyObj, css, randomUuid } from '../bb/base/base';
import { canvasToBlob, freeCanvas } from '../bb/base/canvas';
import { el, isInputFocused } from '../bb/base/ui';
import { ColorConverter, HSV, RGB } from '../bb/color/color';
import { EventChain } from '../bb/input/event-chain/event-chain';
import { KeyListener } from '../bb/input/key-listener';
import { getSelectionPath2d } from '../bb/multi-polygon/get-selection-path-2d';
import { BRUSHES, TBrushClassTypes, TBrushConfigTypes } from '../klecks/brushes/brushes';
import { TPixelBrushConfig } from '../klecks/brushes/pixel-brush';
import { DEFAULT_PIXEL_PATTERNS } from '../klecks/brushes/pixel-brush-patterns';
import { ERASE_COLOR } from '../klecks/brushes/erase-color';
import { EraserBrush } from '../klecks/brushes/eraser-brush';
import { SketchyBrush } from '../klecks/brushes/sketchy-brush';
import { createStrokeSeed, seededRandom } from '../klecks/brushes/stroke-random';
import { drawProject } from '../klecks/canvas/draw-project';
import { KlCanvas, TKlCanvasLayer } from '../klecks/canvas/kl-canvas';
import {
  KlCanvasSelectionTransform,
  TTransformCloneViaSelectionParams,
  TTransformViaSelectionParams,
  TWarpViaSelectionParams,
} from '../klecks/canvas/kl-canvas-selection-transform';
import { LineSanitizer } from '../klecks/events/line-sanitizer';
import { LineSmoothing } from '../klecks/events/line-smoothing';
import { FILTER_LIB } from '../klecks/filters/filters';
import { THistoryEntryDataComposed, TLayerId } from '../klecks/history/history.types';
import { KlChainRecorder } from '../klecks/history/kl-chain-recorder';
import { KlEventRecorder } from '../klecks/history/kl-event-recorder';
import { IEventStorageProvider } from '../klecks/history/kl-event-storage-provider';
import { TReplayConfig } from '../klecks/history/kl-event-types';
import { KlHistory } from '../klecks/history/kl-history';
import { KlHistoryExecutor, THistoryExecutionType } from '../klecks/history/kl-history-executor';
import { KlTempHistory } from '../klecks/history/kl-temp-history';
import { isHistoryEntryActiveLayerChange } from '../klecks/history/push-helpers/is-history-entry-active-layer-change';
import { projectToComposed } from '../klecks/history/push-helpers/project-to-composed';
import { drawGradient, GradientTool } from '../klecks/image-operations/gradient-tool';
import { drawShape, ShapeTool } from '../klecks/image-operations/shape-tool';
import {
  TDrawEvent,
  TExportType,
  TFillSampling,
  TGradient,
  TGradientType,
  TKlProject,
  TMixMode,
  TRgb,
  TShapeToolMode,
  TShapeToolType,
} from '../klecks/kl-types';
import { klCanvasToPsdBlob } from '../klecks/storage/kl-canvas-to-psd-blob';
import { SaveToComputer } from '../klecks/storage/save-to-computer';
import { saveAs } from '../bb/base/save-as';
import { getFilenameDate } from '../bb/base/base';
import { KL_CONFIG } from '../klecks/kl-config';
import { PinchZoomWatcher } from '../klecks/ui/components/pinch-zoom-watcher';
import { SaveReminder } from '../klecks/ui/components/save-reminder';
import { StatusOverlay } from '../klecks/ui/components/status-overlay';
import { UnloadWarningTrigger } from '../klecks/ui/components/unload-warning-trigger';
import { Easel } from '../klecks/ui/easel/easel';
import { createMatrixFromTransform } from '../bb/transform/create-matrix-from-transform';
import { applyToPoint, inverse } from 'transformation-matrix';
import { EaselProjectUpdater } from '../klecks/ui/easel/easel-project-updater';
import { EaselBrush } from '../klecks/ui/easel/tools/easel-brush';
import { EaselEyedropper } from '../klecks/ui/easel/tools/easel-eyedropper';
import { EaselGradient } from '../klecks/ui/easel/tools/easel-gradient';
import { EaselHand } from '../klecks/ui/easel/tools/easel-hand';
import { EaselPaintBucket } from '../klecks/ui/easel/tools/easel-paint-bucket';
import { EaselRotate } from '../klecks/ui/easel/tools/easel-rotate';
import { EaselShape } from '../klecks/ui/easel/tools/easel-shape';
import { EaselText } from '../klecks/ui/easel/tools/easel-text';
import { EaselZoom } from '../klecks/ui/easel/tools/easel-zoom';
import { DIALOG_COUNTER } from '../klecks/ui/modals/modal-count';
import { LANG } from '../language/language';
import { IHeadlessLayerControllerActions } from './kl-headless-layer-types';
import { IHeadlessFilterActions, KlHeadlessFilter } from './kl-headless-filter';
import { KlHeadlessSelect } from './kl-headless-select';
import {
  comboFromKeyEvent,
  DEFAULT_KL_KEYMAP,
  isHoldAction,
  KL_HOLD_TRIGGERS,
  KL_KEYBOARD_LAYOUT,
  KlKeymapIndex,
  TKlHoldAction,
  TKlKeymap,
  TKlPressAction,
} from './kl-keymap';
import { IHeadlessSelectActions } from './kl-headless-select-types';
import { LayerHeadlessController } from './layer-headless-controller';
import { getDefaultProjectOptions } from './default-project';
import { IHeadlessOverlayActions, ReferenceOverlay } from '../klecks/ui/easel/reference-overlay';
import { EaselOverlay } from '../klecks/ui/easel/tools/easel-overlay';
import { stepBrushSize } from './brush-size-step';

// Constant for ColorMari, this effectivly disables the "transparency chessboard"
const USE_WHITE_BACKDROP_INSTEAD_OF_WHITE_LAYER0 = true;

export type TKlToolId =
  | 'hand'
  | 'brush'
  | 'select'
  | 'eyedropper'
  | 'paintBucket'
  | 'gradient'
  | 'text'
  | 'shape'
  | 'rotate'
  | 'zoom'
  // moves the reference overlay (a picture shown as a sketching help, never part of the drawing)
  | 'overlay';

export type TKlBrushId = keyof typeof BRUSHES;

/**
 * The brushes in the order the D2 UI shows them (`ui/D2Tools/brush-switcher.tsx` builds its buttons from this
 * list), which is also the order the brush shortcut (B) goes through them. The eraser is not among them: it has a
 * key of its own. Upstream's `BRUSHES` is ordered otherwise and stays untouched (a fork file decides the order).
 */
export const KL_BRUSH_ORDER: readonly Exclude<TKlBrushId, 'EraserBrush'>[] = [
  'PenBrush',
  'BlendBrush',
  'SmudgeBrush',
  'ChemyBrush',
  'PixelBrush',
  'SketchyBrush',
];

export type TKlHeadlessUiState = {
  isColorPickerEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  primaryColorRgb: RGB;
  primaryColorHsv: HSV;
  secondaryColorRgb: RGB;
  secondaryColorHsv: HSV;
  brushConfig: { [key: string]: TBrushConfigTypes };
  currentBrushId: TKlBrushId;
  tool: TKlToolId;
  shape: {
    shape: TShapeToolType;
    mode: TShapeToolMode;
    isEraser: boolean;
    opacity: number;
    lineWidth: number;
    isOutwards: boolean;
    isFixed: boolean;
    isSnap: boolean;
    isLockAlpha: boolean;
    isPanning: boolean;
  };
  gradient: {
    type: TGradientType;
    opacity: number;
    doLockAlpha: boolean;
    doSnap: boolean;
    isReversed: boolean;
    isEraser: boolean;
  };
  fill: {
    opacity: number;
    /**
     * 0 - 1, as the slider shows it (a share). `KlCanvas.floodFill` takes 0 - 255 (upstream's slider):
     * `fillAt` converts.
     */
    tolerance: number;
    mode: TFillSampling;
    grow: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
    isEraser: boolean;
    isContiguous: boolean;
  };
};

const DEFAULT_UI_STATE: TKlHeadlessUiState = {
  isColorPickerEnabled: false,
  canRedo: false,
  canUndo: false,
  primaryColorRgb: { r: 0, g: 0, b: 0 },
  primaryColorHsv: { h: 0, s: 0, v: 0 },
  secondaryColorRgb: { r: ERASE_COLOR, g: ERASE_COLOR, b: ERASE_COLOR },
  secondaryColorHsv: { h: 0, s: 0, v: 100 },
  brushConfig: {},
  currentBrushId: 'PenBrush',
  tool: 'brush',
  shape: {
    shape: 'rect',
    mode: 'stroke',
    opacity: 1,
    lineWidth: 4,
    isOutwards: false,
    isFixed: false,
    isSnap: false,
    isEraser: false,
    isLockAlpha: false,
    isPanning: false,
  },
  gradient: {
    opacity: 1,
    type: 'linear',
    doLockAlpha: false,
    doSnap: false,
    isReversed: false,
    isEraser: false,
  },
  fill: {
    tolerance: 0.2,
    opacity: 1,
    mode: 'all',
    grow: 0,
    isEraser: false,
    isContiguous: true,
  },
};

export type TKlFeatureConfiguration = {
  // TODO limit available tools and features
  maxNumberOfLayers?: number;
};

/**
 * What the keyboard shortcuts may reach. The UI around the engine offers tools by the rules of
 * the game (ColorMari's ToolsConfig) — a shortcut must not reach what no button offers. Set with
 * `setShortcutRules`; everything is allowed until then. Zoom, pan, rotating the view and the
 * temporary tools of the easel (space, alt, r, z, the arrow keys) are the easel's and stay.
 */
export type TKlShortcutRules = {
  // false: no shortcut at all (the UI is disabled: loading, replaying, handed in)
  enabled: boolean;
  // undo and redo — and the keys that change a whole layer at once (clear, fill), which without
  // an undo could not be taken back
  undo: boolean;
  // the shape tool
  shapes: boolean;
  // paint bucket and gradient
  fills: boolean;
  // the select tool, select all, deselect
  select: boolean;
  // B going through the brushes (otherwise B only takes the brush), Shift+E turning the current
  // brush into an eraser
  brushTypes: boolean;
  // X swapping the two colours; without it D takes black only (the secondary colour stays hidden)
  secondaryColor: boolean;
  // [ and ] changing the brush size in small steps (the Krakel layout offers only a few fixed sizes)
  brushSize: boolean;
  // choosing the active layer
  layers: boolean;
  // saving the picture to the computer, copying it to the clipboard
  export: boolean;
};

/**
 * Where ColorMari's brushes start differently from upstream's, applied after a brush is made and
 * after its `reset()` - here, so the brush files stay upstream's. The eraser starts without pen
 * pressure on its size. A replay is not affected: every recorded stroke carries the brush's whole
 * config.
 */
/** Inputs that take no text: a key pressed while one has the focus is not typed into it. */
const INPUT_TYPES_WITHOUT_TEXT = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'];

/**
 * Does the focused element take what is typed - then every key is its own, Shift and Ctrl combinations
 * included (Ctrl+Z undoes typing in the chat, Ctrl+A selects its text), and the engine takes none.
 *
 * Upstream's `isInputFocused(true)` counts every input, which made a colour field, a slider or a checkbox
 * swallow every shortcut: after the browser's colour picker closed, its input kept the focus and Ctrl+Z
 * did nothing until the canvas was clicked. Those inputs take no text, so the engine may have the keys.
 */
function isTypingFocused(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.isContentEditable) {
    return true;
  }
  if (active instanceof HTMLInputElement && INPUT_TYPES_WITHOUT_TEXT.includes(active.type)) {
    return false;
  }
  return isInputFocused(true);
}

function applyBrushDefaults(brush: unknown): void {
  if (brush instanceof EraserBrush) {
    brush.sizePressure(false);
  }
}

const DEFAULT_SHORTCUT_RULES: TKlShortcutRules = {
  enabled: true,
  undo: true,
  shapes: true,
  fills: true,
  select: true,
  brushTypes: true,
  secondaryColor: true,
  brushSize: true,
  layers: true,
  export: true,
};

export type TKlHeadlessAppParams = {
  project?: TKlProject | string | undefined;
  eventStorageProvider?: IEventStorageProvider;
  saveReminderEnabled?: boolean;
  showStatusMessageCallback: (message: string) => void;
  initialViewport?: {
    canvasWidth?: number;
  };
  canvasWidth?: number;
  canvasHeight?: number;
  featureConfiguration?: TKlFeatureConfiguration;
  initialLayerConfiguration?: { name: string | undefined }[];
  onReady?: () => void;
  screenSize?:
    | 'fullscreen'
    | 'contain' // not tested
    | {
        width: number;
        height: number;
        top: number;
        left: number;
      };
  isReadOnly?: boolean;
  isControlledReplaying?: boolean;
  replayingConfig?: TReplayConfig;
  /**
   * ColorMari: the picture leaving the engine by its keys (Ctrl+S, Ctrl+C) goes through this first - the app puts
   * its watermark on it. Gets the PNG of `getPNG()`, gives back the picture to save or copy (a PNG). Without it the
   * keys save and copy the bare canvas, as Klecks does.
   */
  stampPicture?: (png: Blob) => Promise<Blob>;
  /**
   * ColorMari: the name Ctrl+S gives the file, with its extension - the app names its pictures itself. Without it
   * Klecks' own (`<date>Klecks.png`).
   */
  pictureFileName?: (extension: string) => string;
};

const exportType: TExportType = 'png';

export type TUiEventType =
  | 'isDrawing'
  | 'uiStateChanged'
  | 'transformChanged'
  | 'statusMessage'
  | 'colorPicked'
  | 'layersChanged'
  | 'isReplaying'
  | 'overlayChanged'; // the reference overlay: TOverlayState
export type TUiEventHandler = (obj: TKlHeadlessUiState | any) => void;

/** The strongest stabilizer level: as strong as Klecks' strongest (its 5), in twice the steps. */
export const MAX_STABILIZER = 10;

/**
 * Stabilizer level -> `LineSmoothing` value (how much of the last position each new pen position keeps). Klecks'
 * own `translateSmoothing` knows five levels; ours has ten: level 1 is Klecks' 1 (the part a new position moves the
 * line, `1 - smoothing`, is 0.5), level 10 is Klecks' 5 (0.00875), and every step between multiplies that part by the
 * same factor, so each step feels as large as the one before.
 */
function stabilizerToSmoothing(level: number): number {
  if (level <= 0) return 0;
  const follow = 0.5 * Math.pow(0.00875 / 0.5, (level - 1) / (MAX_STABILIZER - 1));
  return 1 - follow;
}

export class KlHeadlessApp {
  private readonly rootEl: HTMLElement;
  private readonly klCanvas: KlCanvas;
  // moving what is selected by a matrix: used by the select tool and by the replay of its events
  private readonly selectionTransform: KlCanvasSelectionTransform;
  private readonly easel: Easel<TKlToolId>;
  private readonly easelProjectUpdater: EaselProjectUpdater<TKlToolId>;
  private readonly easelBrush: EaselBrush;
  private readonly klHistory: KlHistory;
  private readonly tempHistory = new KlTempHistory();
  private readonly klHistoryExecutor: KlHistoryExecutor;
  private readonly klRecorder: KlEventRecorder | undefined;
  private readonly chainRecorder: KlChainRecorder | undefined;
  private readonly unloadWarningTrigger: UnloadWarningTrigger | undefined;
  private readonly saveReminder: SaveReminder | undefined;
  private readonly lineSanitizer: LineSanitizer;
  private readonly lineSmoothing: LineSmoothing;
  /** The seed of the stroke being drawn (see `seedStroke`), recorded with it. */
  private strokeSeed: number | undefined;
  /** How many entries the history had pushed when the stroke began (forgetStrokeWithoutStep). */
  private historyPushesAtStrokeStart = 0;
  /** The stabilizer: 0 = off, 1 (default, Klecks' 1) to `MAX_STABILIZER` (Klecks' 5) = strongest. */
  private stabilizerLevel = 1;
  // Controller mode: a game controller is the only input (`setExternalInputOnly`).
  private isExternalInputOnly = false;
  // ColorMari: nothing can be drawn (`setDrawingLocked`) - a game's drawing handed in, its time up.
  private isDrawingLocked = false;
  /**
   * ColorMari: a replay engine never put on the page (renderer, `PaperViewer`): it must not scroll the page it is
   * made in (`resize`).
   */
  private readonly isOffPage: boolean;
  private readonly saveToComputer: SaveToComputer;
  private readonly klAppSelect: KlHeadlessSelect;
  private readonly klAppFilter: KlHeadlessFilter;
  private readonly layerController: LayerHeadlessController;
  private readonly featureConfiguration: TKlFeatureConfiguration = {};
  private readonly keyListener: KeyListener;
  private shortcutRules: TKlShortcutRules = { ...DEFAULT_SHORTCUT_RULES };
  /** ColorMari: which key does what (`setKeymap`), asked at every key press. */
  private keymapIndex = new KlKeymapIndex(DEFAULT_KL_KEYMAP as TKlKeymap);
  private isKeymapReadOnly = false;
  /** ColorMari: the keys holding a temporary tool right now - `KeyboardEvent.code` (else the key) -> trigger. */
  private readonly heldKeys = new Map<string, (typeof KL_HOLD_TRIGGERS)[TKlHoldAction]>();
  private readonly overlay: ReferenceOverlay;

  private readonly stampPicture: ((png: Blob) => Promise<Blob>) | undefined;
  private readonly pictureFileName: ((extension: string) => string) | undefined;
  private lastSavedHistoryIndex: number = 0;
  // A copy of its own: the default object is shared by every instance, and a second paper (the
  // next round) would show the tool and colours of the one before while its easel and brushes
  // start afresh.
  private uiState: TKlHeadlessUiState = structuredClone(DEFAULT_UI_STATE);
  private uiWidth: number; // called "ui" for compat but means "root" or "canvas" dimensions
  private uiHeight: number;
  private currentLayer: TKlCanvasLayer;
  private brushes: { [key: string]: TBrushClassTypes } = {};
  private lastNonEraserBrushId: TKlBrushId = 'PenBrush';

  private uiUpdateListeners: Map<TUiEventType, TUiEventHandler[]> = new Map();

  // ----- private ------

  private updateLastSaved(): void {
    this.lastSavedHistoryIndex = this.klHistory.getTotalIndex();
    this.saveReminder?.reset();
    this.unloadWarningTrigger?.update();
  }

  private notifyUi(eventType: TUiEventType, state: any) {
    const listeners = this.uiUpdateListeners.get(eventType);
    if (listeners) {
      listeners.forEach(callback => {
        try {
          callback(state);
        } catch (e) {
          console.error('Error in UI event listener for event', eventType, e);
        }
      });
    }
  }

  private updateUi() {
    this.notifyUi('uiStateChanged', { ...this.uiState });
  }

  private showStatusMessageCallback = (message: string) => {
    this.notifyUi('statusMessage', message);
  };

  private setCurrentLayer(layer: TKlCanvasLayer) {
    this.currentLayer = layer;
    this.layerController.setActiveLayerInternal(layer.index);

    // set layer context in brush
    const brushLogic = this.brushes[this.uiState.currentBrushId];
    if ('setLayer' in brushLogic) brushLogic.setLayer(this.currentLayer);
    else if ('setContext' in brushLogic) brushLogic.setContext(this.currentLayer.context);
  }

  /**
   * Makes the layer picker and the history agree with the layer the brush draws on, and returns
   * that layer.
   *
   * Needed wherever the canvas is changed behind the layer controller's back — by a replay
   * handler that calls KlCanvas directly: KlCanvas names an active layer of its own in the
   * history entry it pushes (the moved layer, the new one, …) and knows nothing of the layer
   * controller's index. Live, the controller follows such a call with a selection; in a replay
   * that selection is only there if it was recorded (after a move it is not).
   */
  private reassertCurrentLayer(): TKlCanvasLayer {
    // The same layer by id: its index may have changed, and an undo replaces the layer objects.
    const layer =
      this.klCanvas.getLayerById(this.currentLayer.id) ?? this.klCanvas.getLayer(this.klCanvas.getLayerCount() - 1);
    this.setCurrentLayer(layer);
    if (!this.klHistory.isPaused() && this.klHistory.getComposed().activeLayerId !== layer.id) {
      this.klHistory.push({ activeLayerId: layer.id });
    }
    return layer;
  }

  /**
   * After a replayed layer operation: draws on the layer KlCanvas named as the active one in the
   * history entry it just pushed (the new layer, the copy, the one below a removed layer, the
   * merged one). Live, the layer controller selects exactly that layer after its call, and that
   * selection is neither a history entry nor a recorded event — so the replay has to make it.
   */
  private followActiveLayerOfHistory(): void {
    const layer = this.klCanvas.getLayerById(this.klHistory.getComposed().activeLayerId);
    if (layer) this.setCurrentLayer(layer);
  }

  /**
   * Puts the picture (all layers, as PNG) on the clipboard. Klecks' own clipboard dialog (crop,
   * copy) is built from Klecks' DOM widgets and its crop runs a filter the headless app does not
   * load, so it is not used here. The blob goes in as a promise: Safari takes a ClipboardItem only
   * while the key press is still being handled.
   */
  private copyPictureToClipboard(): void {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      return;
    }
    navigator.clipboard
      .write([new ClipboardItem({ 'image/png': this.getExportPNG() })])
      .then(() => this.showStatusMessageCallback(LANG('cropcopy-copied')))
      .catch(e => console.warn('Copying the picture to the clipboard failed', e));
  }

  /**
   * Ctrl+S: the picture as a PNG file - stamped and named by the app when it hands over `stampPicture` and
   * `pictureFileName`.
   */
  private savePictureToComputer(): void {
    if (!this.stampPicture && !this.pictureFileName) {
      this.saveToComputer.save();
      return;
    }
    // Klecks' `SaveToComputer` encodes and names the file itself, with no way in between: the same
    // save dialog, with the app's picture and name.
    const fileName = this.pictureFileName?.('png') ?? `${getFilenameDate()}${KL_CONFIG.filenameBase}.png`;
    saveAs(fileName, 'image/png', () => this.getExportPNG(), true)
      .then(result => {
        if (result === 'saved') this.updateLastSaved();
        if (result === 'error') this.showStatusMessageCallback('failed PNG export');
      })
      .catch(e => console.warn('Saving the picture failed', e));
  }

  /** The picture as it leaves the engine by its keys: `getPNG()`, stamped by the app if it asks to. */
  private async getExportPNG(): Promise<Blob> {
    const png = await this.getPNG();
    return this.stampPicture ? this.stampPicture(png) : png;
  }

  /**
   * Uncommited action is something like select tool > transform which puts the canvas and UI into
   * a temporary state. Changes need to be committed or discarded *before* doing something else.
   *
   * returns true if something was applied
   */
  private applyUncommitted(): boolean {
    let didApply = false;
    if (this.easel.getTool() === 'select') {
      didApply = this.klAppSelect.commitTransform();
    }
    return didApply;
  }

  /** see applyUncommitted **/
  private discardUncommitted(): boolean {
    if (this.easel.getTool() === 'select') {
      return this.klAppSelect.discardTransform();
    }
    return false;
  }

  /**
   * Gives the brush the dice of the stroke it starts (see `stroke-random.ts`): `strokeSeed`, which
   * the stroke records. Live it is rolled where the input enters (`onLineStart`, `onLine`), not
   * here: a straight line is recorded before it reaches the brush. A replay sets the recorded one.
   *
   * The sketchy brush has dice of its own, a counter: it goes on counting from the seed. A stroke
   * recorded before strokes had a seed (`strokeSeed` undefined) leaves the counter alone - such
   * recordings were drawn, and are replayed, with the counter running on from stroke to stroke -
   * and gives the other brushes new dice, as every replay of it did.
   */
  /**
   * A stroke that changed no pixel - drawn outside the selection, or outside the canvas - is no
   * step of the undo history: the brush pushes nothing. Its 'draw' event (recorded when the line
   * ended, before the brush finished it) is taken back, or the recording counts one step more
   * than the history: the next undo took back the step before live, and the empty stroke in every
   * replay.
   */
  private forgetStrokeWithoutStep(): void {
    if (this.klHistory.getTotalIndex() === this.historyPushesAtStrokeStart) {
      this.klRecorder?.takeBackPrevious('draw');
    }
  }

  private seedStroke(): void {
    const brush = this.getCurrentBrush();
    if ('setRandom' in brush) brush.setRandom(seededRandom(this.strokeSeed ?? createStrokeSeed()));
    if (brush instanceof SketchyBrush && this.strokeSeed !== undefined) {
      brush.setSeed(this.strokeSeed);
    }
  }

  /**
   * Has the current brush put what it has drawn of an unfinished stroke onto the layer.
   *
   * Since Klecks 0.11 the blend, chemy, pixel and smudge brush draw a stroke somewhere of their own
   * and bring it to the layer's canvas when they are asked to (`transferToCanvas`), or when the
   * stroke ends. Nobody asking means a stroke that shows up when the pen is lifted. So this is
   * called before the easel renders, and before anything else reads the canvas (a snapshot, a
   * thumbnail, an export). The pen, the sketchy brush and the eraser draw on the layer directly.
   */
  private transferStrokeToLayer(): void {
    (this.brushes[this.uiState.currentBrushId] as { transferToCanvas?: () => void } | undefined)?.transferToCanvas?.();
  }

  private getCurrentBrush() {
    return this.brushes[this.uiState.currentBrushId];
  }

  private clearLayer(showStatus?: boolean, ignoreSelection?: boolean) {
    this.applyUncommitted();
    const layerIndex = this.currentLayer.index;
    // Decide if we use the default color or alpha transparency
    this.klCanvas.eraseLayer({
      layerIndex,
      useAlphaLock: layerIndex === 0 && !(this.brushes['EraserBrush'] as EraserBrush).getTransparentBG(),
      useSelection: !ignoreSelection,
    });

    if (showStatus)
      this.showStatusMessageCallback(
        this.klCanvas.getSelection() ? LANG('cleared-selected-area') : LANG('cleared-layer')
      );
    this.notifyUi('layersChanged', this.layerController.getState());
    this.easelProjectUpdater.update();
  }

  // when cycling through brushes you need to know the next non-eraser brush
  private getNextBrushId(): TKlBrushId {
    if (this.uiState.currentBrushId === 'EraserBrush') {
      return this.lastNonEraserBrushId;
    }
    // the order of the UI's buttons, not of upstream's brush registry (Object.keys(this.brushes))
    const i = KL_BRUSH_ORDER.findIndex(item => item === this.uiState.currentBrushId);
    return KL_BRUSH_ORDER[(i + 1) % KL_BRUSH_ORDER.length];
  }

  private propagateUndoRedoChanges(type: THistoryExecutionType, composedBefore: THistoryEntryDataComposed) {
    if (['undo', 'redo'].includes(type)) {
      const composedAfter = this.klHistory.getComposed();

      this.klCanvas.updateViaComposed(composedBefore!, composedAfter);

      this.setCurrentLayer(this.klCanvas.getLayer(composedAfter.layerMap[composedAfter.activeLayerId].index));
      this.easelProjectUpdater.update(); // triggers render

      const dimensionChanged =
        composedBefore.size.width !== composedAfter.size.width ||
        composedBefore.size.height !== composedAfter.size.height;
      if (dimensionChanged) {
        this.easel.resetOrFitTransform(true);
      }
      this.easelBrush.setLastDrawEvent();
      this.updateUi();
      this.notifyUi('layersChanged', this.layerController.getState());
    }

    // This may also happen on a "tempUndo"
    this.klAppSelect.onHistory(type);
  }

  public undo(showMessage?: boolean) {
    if (!this.tempHistory.canDecreaseIndex()) {
      this.discardUncommitted();
    }
    const composedBefore = this.klHistory.getComposed();
    const result = this.klHistoryExecutor.undo();
    if (!result) {
      // didn't do anything
      return;
    }
    // Only a step of the history is a step of the recording. An undo inside an open
    // transformation ('tempUndo') takes back something that was never recorded.
    if (result.type === 'undo') this.klRecorder?.record('undo', []);
    this.propagateUndoRedoChanges(result.type, composedBefore);
    if (showMessage) {
      this.showStatusMessageCallback(LANG('undo'));
    }
    this.updateUi();
  }

  public redo(showMessage?: boolean) {
    const composedBefore = this.klHistory.getComposed();
    const result = this.klHistoryExecutor.redo();
    if (!result) {
      // didn't do anything
      return;
    }
    if (result.type === 'redo') this.klRecorder?.record('redo', []);
    this.propagateUndoRedoChanges(result.type, composedBefore);
    if (showMessage) {
      this.showStatusMessageCallback(LANG('redo'));
    }
    this.updateUi();
  }

  constructor(p: TKlHeadlessAppParams) {
    this.isOffPage = p.isControlledReplaying === true;
    this.featureConfiguration = { ...p.featureConfiguration };
    this.stampPicture = p.stampPicture;
    this.pictureFileName = p.pictureFileName;

    // Register parameter
    this.on('statusMessage', p.showStatusMessageCallback);

    if (p.screenSize === 'contain') {
      // UI is contained in the available space (100%)
      this.uiWidth = Math.max(0, window.innerWidth);
      this.uiHeight = Math.max(0, window.innerHeight);
      this.rootEl = el({
        className: 'g-root',
        css: {
          width: '100%',
          height: '100%',
          overflow: 'hidden',
        },
      });
    } else if (typeof p.screenSize === 'object') {
      // UI is at a fixed position and size
      this.uiWidth = p.screenSize.width;
      this.uiHeight = p.screenSize.height;
      this.rootEl = el({
        className: 'g-root',
        css: {
          position: 'absolute',
          left: `${p.screenSize.left}px`,
          top: `${p.screenSize.top}px`,
          width: `${p.screenSize.width}px`,
          height: `${p.screenSize.height}px`,
          overflow: 'hidden',
        },
      });
    } else {
      // UI is full browser size
      this.uiWidth = Math.max(0, window.innerWidth);
      this.uiHeight = Math.max(0, window.innerHeight);
      this.rootEl = el({
        className: 'g-root',
        css: {
          // display: 'absolute',
          // left: '0',
          // top: '0',
          // right: '0',
          // bottom: '0',
        },
      });
    }

    // default 2048, unless your screen is bigger than that (that computer then probably has the horsepower for that)
    // but not larger than 4096 - a fairly arbitrary decision
    const maxCanvasSize = Math.min(4096, Math.max(2048, Math.max(window.screen.width, window.screen.height)));
    const desiredWidth = p.canvasWidth ?? this.uiWidth;
    const desiredHeight = p.canvasHeight ?? this.uiHeight;
    const initialWidth = Math.max(10, Math.min(maxCanvasSize, desiredWidth));
    const initialHeight = Math.max(10, Math.min(maxCanvasSize, desiredHeight));

    console.log('[KlHeadlessApp] Initializing with canvas size', initialWidth, 'x', initialHeight, { p });

    const oldestComposed = projectToComposed(
      typeof p.project === 'string'
        ? getDefaultProjectOptions(p.project, initialWidth, initialHeight, !USE_WHITE_BACKDROP_INSTEAD_OF_WHITE_LAYER0)
        : (p.project ??
            getDefaultProjectOptions(
              randomUuid(),
              initialWidth,
              initialHeight,
              !USE_WHITE_BACKDROP_INSTEAD_OF_WHITE_LAYER0
            ))
    );

    this.klHistory = new KlHistory({
      oldest: oldestComposed,
    });

    if (p.project && typeof p.project !== 'string') {
      // attempt at freeing memory
      p.project.layers.forEach(layer => {
        if (layer.image instanceof HTMLCanvasElement) {
          freeCanvas(layer.image);
        }
        layer.image = null as any;
      });
    }

    // Initialize Recorder if configuration is provided
    if (p.eventStorageProvider) {
      const projectId = oldestComposed.projectId.value;
      this.klRecorder = new KlEventRecorder(projectId, undefined, p.eventStorageProvider);
    }

    this.klCanvas = new KlCanvas(this.klHistory, /* -1 ? */ 1, this.klRecorder);

    this.currentLayer = this.klCanvas.getLayer(this.klCanvas.getLayerCount() - 1);

    // create brushes
    Object.entries(BRUSHES).forEach(([brushId, brushType]) => {
      const brush = new brushType();
      applyBrushDefaults(brush);
      this.brushes[brushId] = brush;
      this.uiState.brushConfig[brushId] = brush.getBrushConfig();
      if ('spacing' in this.uiState.brushConfig[brushId]) {
        // Fix: We do not start with a spacing variable set
        (this.uiState.brushConfig[brushId] as any).spacing = undefined;
      }
      brush.setHistory(this.klHistory);
      // this.setBrushConfig(brush.getBrushConfig());
    });

    // Draw Event Chain 1:
    this.chainRecorder = this.klRecorder?.createChainRecorder(() => {
      return {
        id: this.uiState.currentBrushId,
        cfg: this.getCurrentBrush().getBrushConfig(),
        seed: this.strokeSeed,
      };
    });

    // Event Chain 2:
    this.lineSanitizer = new LineSanitizer();

    // Event Chain 3:
    this.lineSmoothing = new LineSmoothing({
      smoothing: stabilizerToSmoothing(this.stabilizerLevel),
    });

    const drawEventChain = new EventChain({
      // TODO replace any with proper type/interface. EventChain needs to get a change here.
      chainArr: [this.lineSanitizer as any, this.lineSmoothing as any, this.chainRecorder as any].filter(c => !!c),
    });

    drawEventChain.setChainOut(((event: TDrawEvent) => {
      if (event.type === 'down') {
        this.notifyUi('isDrawing', true);
        this.historyPushesAtStrokeStart = this.klHistory.getTotalIndex();
        this.seedStroke();
        this.getCurrentBrush().startLine(event.x, event.y, event.pressure);
        this.easelBrush.setLastDrawEvent({ x: event.x, y: event.y });
        this.easel.requestRender();
      }
      if (event.type === 'move') {
        this.getCurrentBrush().goLine(event.x, event.y, event.pressure, undefined);
        this.easelBrush.setLastDrawEvent({ x: event.x, y: event.y });
        this.easel.requestRender();
      }
      if (event.type === 'up') {
        this.notifyUi('isDrawing', false);
        this.getCurrentBrush().endLine();
        this.forgetStrokeWithoutStep();
        this.easel.requestRender();
      }
      if (event.type === 'line' && event.x0 && event.y0) {
        this.historyPushesAtStrokeStart = this.klHistory.getTotalIndex();
        this.seedStroke();
        this.getCurrentBrush().drawLineSegment(event.x0, event.y0, event.x1, event.y1);
        this.forgetStrokeWithoutStep();
        this.easelBrush.setLastDrawEvent({ x: event.x1, y: event.y1 });
        this.easel.requestRender();
      }
    }) as any);

    // Filters (Klecks' "Edit" tab, the WebGL ones)
    this.klAppFilter = new KlHeadlessFilter({
      klCanvas: this.klCanvas,
      klHistory: this.klHistory,
      getCurrentLayer: () => this.currentLayer,
      applyUncommitted: () => this.applyUncommitted(),
      onApplied: (filterKey, input) => {
        // 'keep': the same filter twice in a row is two steps (two inverts, two blurs) — the
        // recorder's own rules for repeated events must not make one of them.
        this.klRecorder?.record('filter', { filterKey, input }, 'keep');
        this.easelProjectUpdater.update();
        this.notifyUi('layersChanged', this.layerController.getState());
      },
      backdrop: USE_WHITE_BACKDROP_INSTEAD_OF_WHITE_LAYER0 ? '#fff' : undefined,
    });

    // Selection
    this.selectionTransform = new KlCanvasSelectionTransform({
      klCanvas: this.klCanvas,
      klRecorder: this.klRecorder,
    });
    this.klAppSelect = new KlHeadlessSelect({
      klCanvas: this.klCanvas,
      selectionTransform: this.selectionTransform,
      getCurrentLayerCtx: () => this.currentLayer.context,
      onUpdateProject: () => {
        this.easelProjectUpdater.update();
        this.updateUi();
      },
      klHistory: this.klHistory,
      tempHistory: this.tempHistory,
      statusOverlay: { out: this.showStatusMessageCallback } as StatusOverlay,
      onFill: () => {
        // CLMR: No button for this
        this.klCanvas.layerFill(this.currentLayer.index, this.uiState.primaryColorRgb, undefined, true);
        this.showStatusMessageCallback(this.klCanvas.getSelection() ? LANG('filled-selected-area') : LANG('filled'));
      },
      onErase: () => {
        // CLMR: No button for this
        const layerIndex = this.currentLayer.index;
        this.klCanvas.eraseLayer({
          layerIndex,
          useAlphaLock: layerIndex === 0 && !(this.brushes.eraserBrush as EraserBrush).getTransparentBG(),
          useSelection: true,
        });
        this.showStatusMessageCallback(
          this.klCanvas.getSelection() ? LANG('cleared-selected-area') : LANG('cleared-layer')
        );
      },
      onUiChange: uiState => {
        // console.log('SELECTION UI State:', uiState, (new Error()).stack);
        this.updateUi();
      },
      onError: message => {
        console.error('Selection error:', message);
        this.updateUi();
      },
    });

    let isEraserPen: boolean = false;
    this.easelBrush = new EaselBrush({
      radius: 5,
      onLineStart: e => {
        this.strokeSeed = createStrokeSeed();
        // expects TDrawEvent
        isEraserPen = e.isEraserPen || false;
        if (isEraserPen) {
          // Temporary switch to eraser
          this.applyUncommitted();
          this.setCurrentBrush('EraserBrush');
          this.updateUi();
        }

        drawEventChain.chainIn({
          type: 'down',
          scale: this.easel.getTransform().scale,
          shiftIsPressed: this.keyListener.isPressed('shift'),
          pressure: e.pressure,
          isCoalesced: e.isCoalesced,
          x: e.x,
          y: e.y,
        } as TDrawEvent as any);
      },
      onLineGo: e => {
        // expects TDrawEvent
        drawEventChain.chainIn({
          type: 'move',
          scale: this.easel.getTransform().scale,
          shiftIsPressed: this.keyListener.isPressed('shift'),
          pressure: e.pressure,
          isCoalesced: e.isCoalesced,
          x: e.x,
          y: e.y,
        } as TDrawEvent as any);
      },
      onLineEnd: () => {
        // expects TDrawEvent
        drawEventChain.chainIn({
          type: 'up',
          scale: this.easel.getTransform().scale,
          shiftIsPressed: this.keyListener.isPressed('shift'),
          isCoalesced: false,
        } as TDrawEvent as any);
        if (isEraserPen) {
          isEraserPen = false;
          // Return to brush
          this.applyUncommitted();
          this.setCurrentBrush(this.lastNonEraserBrushId);
          this.updateUi();
        }
      },
      onLine: (p1, p2) => {
        this.strokeSeed = createStrokeSeed();
        // expects TDrawEvent
        drawEventChain.chainIn({
          type: 'line',
          x0: p1.x,
          y0: p1.y,
          x1: p2.x,
          y1: p2.y,
          pressure0: 1,
          pressure1: 1,
        } as TDrawEvent as any);
        if (isEraserPen) {
          isEraserPen = false;
          // Return to brush
          this.applyUncommitted();
          this.setCurrentBrush(this.lastNonEraserBrushId);
          this.updateUi();
        }
      },
    });

    const shapeTool = new ShapeTool({
      onShape: (isDone, x1, y1, x2, y2, angleRad) => {
        const layerIndex = this.currentLayer.index;

        const shapeObj: any = {
          type: this.uiState.shape.shape,
          x1: x1,
          y1: y1,
          x2: x2,
          y2: y2,
          angleRad: angleRad,
          isOutwards: this.uiState.shape.isOutwards,
          opacity: this.uiState.shape.opacity,
          isEraser: this.uiState.shape.isEraser,
          doLockAlpha: this.uiState.shape.isLockAlpha,
        };
        if (this.uiState.shape.shape === 'line') {
          shapeObj.strokeRgb = this.uiState.primaryColorRgb;
          shapeObj.lineWidth = this.uiState.shape.lineWidth;
          shapeObj.isAngleSnap = this.uiState.shape.isSnap || this.keyListener.isPressed('shift');
        } else {
          shapeObj.isFixedRatio = this.uiState.shape.isFixed || this.keyListener.isPressed('shift');
          if (this.uiState.shape.mode === 'stroke') {
            shapeObj.strokeRgb = this.uiState.primaryColorRgb;
            shapeObj.lineWidth = this.uiState.shape.lineWidth;
          } else {
            shapeObj.fillRgb = this.uiState.primaryColorRgb;
          }
        }

        if (isDone) {
          this.klCanvas.setComposite(layerIndex, undefined);
          this.klCanvas.drawShape(layerIndex, shapeObj);
        } else {
          const selection = this.klCanvas.getSelection();
          const selectionPath = selection ? new Path2D(getSelectionPath2d(selection)) : undefined;
          this.klCanvas.setComposite(layerIndex, {
            draw: ctx => {
              drawShape(ctx, shapeObj, selectionPath);
            },
          });
        }

        this.easelProjectUpdater.update();
      },
    });

    const gradientTool = new GradientTool({
      onGradient: (isDone, x1, y1, x2, y2, angleRad) => {
        const layerIndex = this.currentLayer.index;
        const gradientObj: TGradient = {
          type: this.uiState.gradient.type,
          color1: this.uiState.primaryColorRgb,
          isReversed: this.uiState.gradient.isReversed,
          opacity: this.uiState.gradient.opacity,
          doLockAlpha: this.uiState.gradient.doLockAlpha,
          isEraser: this.uiState.gradient.isEraser,
          doSnap: this.keyListener.isPressed('shift') || this.uiState.gradient.doSnap,
          x1,
          y1,
          x2,
          y2,
          angleRad,
        };

        if (isDone) {
          this.klCanvas.setComposite(layerIndex, undefined);
          this.klCanvas.drawGradient(layerIndex, gradientObj);
        } else {
          const selection = this.klCanvas.getSelection();
          const selectionPath = selection ? new Path2D(getSelectionPath2d(selection)) : undefined;
          this.klCanvas.setComposite(layerIndex, {
            draw: ctx => {
              drawGradient(ctx, gradientObj, selectionPath);
            },
          });
        }

        this.easelProjectUpdater.update();
      },
    });

    const easelHand = new EaselHand({});

    const easelShape = new EaselShape({
      onDown: (p, angleRad) => {
        shapeTool.onDown(p.x, p.y, angleRad);
      },
      onMove: p => {
        shapeTool.onMove(p.x, p.y);
      },
      onUp: p => {
        shapeTool.onUp(p.x, p.y);
      },
    });

    // The reference overlay: a picture the easel shows with the layers. It is no layer of KlCanvas
    // and nothing of it is recorded or pushed to the history — see ReferenceOverlay.
    this.overlay = new ReferenceOverlay({
      getProjectSize: () => ({ width: this.klCanvas.getWidth(), height: this.klCanvas.getHeight() }),
      isDisabled: p.isReadOnly === true || p.isControlledReplaying === true,
      onChange: change => {
        if (change === 'transform') {
          // The overlay's entry reads its transform at every render.
          this.easel.requestRender();
        } else {
          this.easelProjectUpdater.update();
          if (!this.overlay.getState().hasImage && this.uiState.tool === 'overlay') {
            // nothing left to move
            this.setTool('brush');
          }
        }
        easelOverlay.updateOutline();
        this.notifyUi('overlayChanged', this.overlay.getState());
      },
    });
    const easelOverlay = new EaselOverlay({ overlay: this.overlay });

    // This is the canvas:
    this.easel = new Easel({
      // What makes a stroke visible while it is drawn — see transferStrokeToLayer().
      onBeforeRender: () => this.transferStrokeToLayer(),
      width: Math.max(0, this.uiWidth),
      height: this.uiHeight,
      project: {
        width: this.klCanvas.getWidth(),
        height: this.klCanvas.getHeight(),
        layers: [],
      }, // temp
      tools: {
        brush: this.easelBrush,
        hand: easelHand,
        select: this.klAppSelect.getEaselSelect(),
        eyedropper: new EaselEyedropper({
          onPick: p => {
            // -> pointer move event
            // the template first, where it is pickable and has a pixel (a game whose template is the palette);
            // undefined: the canvas could not tell (its history is in a state it cannot read)
            const color =
              this.overlay.getColorAt(p.x, p.y) ?? this.klCanvas.getColorAt(p.x, p.y) ?? this.uiState.primaryColorRgb;
            this.setColors(color, undefined);
            return color;
          },
          onPickEnd: () => {
            // -> pointer up event
            // Toggle the "pick ui" off.
            this.notifyUi('colorPicked', this.uiState.primaryColorRgb);
            this.updateUi();
          },
        }),
        paintBucket: new EaselPaintBucket({
          onFill: p => {
            this.fillAt(p.x, p.y);
            this.easel.requestRender();
          },
        }),
        gradient: new EaselGradient({
          onDown: (p, angleRad) => {
            gradientTool.onDown(p.x, p.y, angleRad);
          },
          onMove: p => {
            gradientTool.onMove(p.x, p.y);
          },
          onUp: p => {
            gradientTool.onUp(p.x, p.y);
          },
        }),
        text: new EaselText({
          onDown: (p, angleRad) => {
            if (DIALOG_COUNTER.get() > 0) {
              return;
            }

            // TODO
            /*KL.textToolDialog({
                klCanvas: this.klCanvas,
                layerIndex: this.currentLayer.index,
                primaryColor: this.uiState.primaryColorRgb,
                secondaryColor: this.uiState.secondaryColorRgb,

                text: {
                    ...textToolSettings,
                    text: '',
                    x: p.x,
                    y: p.y,
                    angleRad: angleRad,
                    fill: textToolSettings.fill
                        ? {
                            color: {
                                ...this.uiState.primaryColorRgb,
                                a: textToolSettings.fill.color.a,
                            },
                        }
                        : undefined,
                    stroke: textToolSettings.stroke
                        ? {
                            ...textToolSettings.stroke,
                            color: {
                                ...this.klColorSlider.getSecondaryRGB(),
                                a: textToolSettings.stroke.color.a,
                            },
                        }
                        : undefined,
                },

                onConfirm: (val) => {
                    textToolSettings = {
                        ...val,
                        text: '',
                    };
                    this.klCanvas.text(this.currentLayer.index, val);
                },
            });*/
          },
        }),
        shape: easelShape,
        rotate: new EaselRotate({}),
        zoom: new EaselZoom({}),
        overlay: easelOverlay,
      },
      tool: 'brush',
      onChangeTool: toolId => {
        this.updateUi();
      },
      onTransformChange: (transform, isScaleOrAngleChanged) => {
        this.notifyUi('transformChanged', { transform, isScaleOrAngleChanged });
      },
      // ColorMari: the finger taps are no way past a lock (`setDrawingLocked`)
      onUndo: () => {
        if (this.isDrawingLocked) return;
        this.undo(true);
      },
      onRedo: () => {
        if (this.isDrawingLocked) return;
        this.redo(true);
      },
      useWhiteBackdrop: USE_WHITE_BACKDROP_INSTEAD_OF_WHITE_LAYER0,
      isReadOnly: p.isReadOnly,
      // Klecks' own indicators in the corner of the easel are not shown: the UI around this app
      // has its own controls for the selection.
      hideIndicators: true,
      onResetSelection: () => {},
    });

    css(this.easel.getElement(), {
      // position: 'absolute',
      // left: '0',
      // top: '0',
    });

    append(this.rootEl, [this.easel.getElement()]);

    this.easelProjectUpdater = new EaselProjectUpdater({
      klCanvas: this.klCanvas,
      easel: this.easel,
      overlay: this.overlay,
    });

    this.klHistory.addListener(() => {
      this.easelProjectUpdater.update();
    });

    DIALOG_COUNTER.subscribe(count => {
      this.easel.setIsFrozen(count > 0);
    });

    // The KeyListener keeps track of the modifiers (Shift for straight lines, Ctrl in the eyedropper). The
    // shortcuts themselves are the keymap's (`kl-keymap.ts`), which players can change: read here, on the
    // document, for any key - the KeyListener only reports a fixed list of keys.
    this.keyListener = new KeyListener({});
    this.isKeymapReadOnly = p.isReadOnly === true;
    this.easel.setKeymapExternal(true);
    document.addEventListener('keydown', this.onKeymapKeyDown);
    document.addEventListener('keyup', this.onKeymapKeyUp);
    window.addEventListener('blur', this.releaseHeldKeys);

    // Register replay handlers if recorder is enabled
    if (this.klRecorder) {
      const replayer = this.klRecorder.getReplayer();
      replayer.addReplayHandler('draw', event => {
        // Replay drawing events
        const drawEvents = event.data.events as string[];
        const brushData = event.data.brush; // {id, cfg}

        if (!drawEvents || drawEvents.length == 0) return;

        // Set the brush configuration
        if (brushData && this.brushes[brushData.id]) {
          let cfg = brushData.cfg;
          if (brushData.id === 'PixelBrush' && cfg && cfg.tip === undefined) {
            // Recorded before Klecks 0.11.3, when the pixel brush had neither tips nor patterns:
            // it drew squares, solid (or dithered by opacity, `useDither`), and its opacity was
            // that of each dot. The brush of today starts with a round tip and takes the opacity
            // for the whole stroke; a config that says nothing about either would leave it at
            // that, and the drawing would come out rounder and paler than it was drawn.
            cfg = { ...cfg, tip: 'square', pattern: DEFAULT_PIXEL_PATTERNS[0], opacityPerDot: true };
          }
          if ((brushData.id === 'PenBrush' || brushData.id === 'BlendBrush') && cfg && cfg.isEraser === undefined) {
            // ColorMari: recorded before these two brushes could erase - they painted. Said
            // explicitly, or an erasing stroke replayed before would leave the brush erasing.
            cfg = { ...cfg, isEraser: false };
          }
          this.setCurrentBrush(brushData.id, cfg);
          // if (brushData.cfg) {
          // console.log("PUSH ", brushData.cfg, "to", brushData.id);
          // this.brushes[brushData.id].setBrushConfig(brushData.cfg);
          // }
        } else {
          console.log('Unknown brush during replay:', brushData);
        }

        this.strokeSeed = typeof brushData?.seed === 'number' ? brushData.seed : undefined;
        this.chainRecorder?.emitReplayedEvent(drawEvents);
      });

      // No handler for 'undo' and 'redo': the replayer resolves them before it plays anything
      // (KlEventReplayer.resolveUndoRedoEvents) - an undone event is left out, a redone one put
      // back. Neither ever reaches a handler.

      replayer.addReplayHandler('l-select', event => {
        // getLayer throws for an index the canvas does not have: the replayer logs it and goes on.
        const layer = this.klCanvas.getLayer((event.data as number[])[0]);
        this.layerController.setActiveLayer(layer.index);
      });

      replayer.addReplayHandler('reset', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.reset>;
        const layerIndex = this.klCanvas.reset(...data);
        this.setCurrentLayer(this.klCanvas.getLayer(layerIndex));
        // A reset is where a drawing begins: undo must not walk through it into whatever was
        // on the canvas before (the in-app replay runs on a canvas with a history of its own).
        this.klHistory.rebase();
        this.easelProjectUpdater.update();
        this.easel.resetOrFitTransform(true);
        this.updateUi();
        this.notifyUi('layersChanged', this.layerController.getState());
      });

      replayer.addReplayHandler('setup-done', () => {
        // The paper's own setup is not undoable — as it was not when the paper was new.
        this.klHistory.rebase();
      });

      replayer.addReplayHandler('resize', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.resize>;
        this.klCanvas.resize(...data);
        this.easelProjectUpdater.update();
        this.easel.resetOrFitTransform(true);
      });

      replayer.addReplayHandler('resize-c', event => {
        // 'resize-c' is what KlCanvas.cropExtend records; it was called resizeCanvas
        const data = event.data as Parameters<typeof KlCanvas.prototype.cropExtend>;
        this.klCanvas.cropExtend(...data);
        this.easelProjectUpdater.update();
        this.easel.resetOrFitTransform(true);
      });

      replayer.addReplayHandler('l-add', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.addLayer>;
        this.klCanvas.addLayer(...data);
        this.followActiveLayerOfHistory();
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-dupl', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.duplicateLayer>;
        this.klCanvas.duplicateLayer(...data);
        this.followActiveLayerOfHistory();
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-rm', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.removeLayer>;
        this.klCanvas.removeLayer(...data);
        this.followActiveLayerOfHistory();
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-ren', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.renameLayer>;
        this.klCanvas.renameLayer(...data);
      });

      replayer.addReplayHandler('l-opac', event => {
        // [index, opacity, own step] - the third element only matters to the undo (joinUndoStep).
        const [index, opacity] = event.data as Parameters<typeof KlCanvas.prototype.setOpacity>;
        this.klCanvas.setOpacity(index, opacity);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-vis', event => {
        // [index, visible, own step] - the third element only matters to the undo (joinUndoStep).
        const [index, isVisible] = event.data as Parameters<typeof KlCanvas.prototype.setLayerIsVisible>;
        this.klCanvas.setLayerIsVisible(index, isVisible);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-clip', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.setLayerHasClipping>;
        this.klCanvas.setLayerHasClipping(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-move', event => {
        const [index, delta] = event.data as [number, number];
        // A move leaves the active layer active, wherever it ends up — as the layer controller
        // does it live, in one history entry.
        this.klCanvas.moveLayer(index, delta, this.currentLayer.id);
        this.reassertCurrentLayer();
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-merge', event => {
        // [bottom index, top index, mix mode, keep look] - see KlCanvas.mergeLayer. Without the fourth
        // element the event is from before the look-keeping merge and replays the plain one.
        const [bottomIndex, topIndex, mixModeStr, keepLook] = event.data as [
          number,
          number,
          TMixMode | undefined,
          boolean | undefined,
        ];
        this.klCanvas.mergeLayer(Math.max(bottomIndex, topIndex), mixModeStr ?? 'source-over', keepLook === true);
        this.followActiveLayerOfHistory();
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-merge-all', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.mergeAll>;
        this.klCanvas.mergeAll(...data);
        this.followActiveLayerOfHistory();
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('rotate', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.rotate>;
        this.klCanvas.rotate(...data);
        this.easelProjectUpdater.update();
        this.easel.resetOrFitTransform(true);
      });

      replayer.addReplayHandler('l-flip', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.flip>;
        this.klCanvas.flip(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-fill', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.layerFill>;
        this.klCanvas.layerFill(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('flood-fill', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.floodFill>;
        this.klCanvas.floodFill(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('shape', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.drawShape>;
        this.klCanvas.drawShape(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('grad', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.drawGradient>;
        this.klCanvas.drawGradient(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('text', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.text>;
        this.klCanvas.text(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('l-erase', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.eraseLayer>;
        this.klCanvas.eraseLayer(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('set-mixmode', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.setMixMode>;
        this.klCanvas.setMixMode(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('selection', event => {
        const data = event.data as Parameters<typeof KlCanvas.prototype.setSelection>;
        this.klCanvas.setSelection(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('selection-transform', event => {
        const data = event.data as [TTransformViaSelectionParams];
        this.selectionTransform.transformViaSelection(...data);
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('selection-warp', event => {
        const data = event.data as [TWarpViaSelectionParams];
        if (!this.selectionTransform.warpViaSelection(...data)) {
          // No WebGL here (or nothing in the selection any more): the drawing goes on without it.
          console.error('Failed to apply warp during replay');
        }
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('selection-transform-clone', event => {
        const [params] = event.data as [TTransformCloneViaSelectionParams];
        // Recordings from before isNewSample: a sample anything happened after is not this
        // clone's - live, its transformation had ended and the clone picked up the layer anew.
        this.selectionTransform.transformCloneViaSelection({
          ...params,
          isNewSample: params.isNewSample ?? !this.selectionTransform.continuesSample(),
        });
        this.easelProjectUpdater.update();
      });

      replayer.addReplayHandler('filter', event => {
        const filterKey = event.data.filterKey as string;
        if (!this.klAppFilter.applyRecorded(filterKey, event.data.input)) {
          console.log('Failed to apply filter during replay:', filterKey);
          return;
        }
        this.easelProjectUpdater.update();
        // Only an edit that changes the size or orientation of the canvas moves the view.
        FILTER_LIB[filterKey]?.updatePos && this.easel.resetOrFitTransform(true);
      });
    }

    this.klHistoryExecutor = new KlHistoryExecutor({
      klHistory: this.klHistory,
      tempHistory: this.tempHistory,
      onCanUndoRedoChange: (canUndo, canRedo) => {
        this.uiState.canUndo = canUndo;
        this.uiState.canRedo = canRedo;
        this.updateUi();
      },
    });

    // Viewport initialization
    this.easel.setSize(Math.max(0, this.uiWidth), this.uiHeight);
    this.resize(this.uiWidth, this.uiHeight);

    // Update initial brush
    this.setBrushConfig({
      ...this.uiState.brushConfig[this.uiState.currentBrushId],
      size: 4,
      color: this.uiState.primaryColorRgb,
    });

    if (p.initialViewport?.canvasWidth && p.canvasWidth) {
      // apply scale
      const scale = (p.initialViewport.canvasWidth ?? 0) / (p.canvasWidth ?? 1);
      this.easel.scale(scale);
      // this.resetView()
    }

    this.saveToComputer = new SaveToComputer(
      () => exportType,
      this.klCanvas,
      () => {
        this.updateLastSaved();
      }
    );

    // Initialize layer controller
    this.layerController = new LayerHeadlessController({
      klCanvas: this.klCanvas,
      klHistory: this.klHistory,
      maxNumLayers: this.featureConfiguration.maxNumberOfLayers,
      applyUncommitted: () => this.applyUncommitted(),
      onUpdateProject: () => this.easelProjectUpdater.update(),
      onClearLayer: () => this.clearLayer(true),
      onSelect: (layerIndex: number) => {
        const layer = this.klCanvas.getLayer(layerIndex);
        if (!layer) return;

        this.setCurrentLayer(layer);
        if (this.layerController) this.notifyUi('layersChanged', this.layerController?.getState());

        // The history and the recording have to make the same steps of a selection: every undo is
        // "one history entry back" on the canvas and "one recorded event out" in a replay.
        if (this.klHistory.isPaused()) return;
        if (this.klHistory.getComposed().activeLayerId === layer.id) {
          // Nothing changes: a click on the active layer, or the selection the layer controller
          // makes after adding, removing, moving or merging — KlCanvas has already said so in
          // the entry of that operation. No step of its own, in neither.
          return;
        }

        // Two selections in a row are one step: the second replaces the first — if both the
        // history and the recording end on a selection (they do not after an undo, or a load).
        const topEntry = this.klHistory.getEntries().at(-1)!.data;
        const replaceTop =
          isHistoryEntryActiveLayerChange(topEntry) &&
          (!this.klRecorder || this.klRecorder.getPreviousEventType() === 'l-select');

        // (the number of entries up to the current one — getTotalIndex() only ever counts up)
        const entriesBefore = this.klHistory.getEntries().length;
        this.klHistory.push({ activeLayerId: layer.id }, replaceTop);
        // Replacing may leave no entry at all: the selection went back to where it started.
        const cancelledOut = replaceTop && this.klHistory.getEntries().length < entriesBefore;
        this.klRecorder?.record(
          'l-select',
          [layerIndex],
          !replaceTop ? 'keep' : cancelledOut ? 'discard-both' : 'replace'
        );
      },
      onLayersChange: state => {
        this.notifyUi('layersChanged', state);
      },
    });

    // TODO enable if you like
    /*this.unloadWarningTrigger = new UnloadWarningTrigger({
        klHistory: this.klHistory,
        getLastSavedHistoryIndex: () => this.lastSavedHistoryIndex,
    });*/

    {
      window.addEventListener('resize', () => {
        this.resize(window.innerWidth, window.innerHeight);
      });
      window.addEventListener('orientationchange', () => {
        this.resize(window.innerWidth, window.innerHeight);
      });
      // 2024-08: window.resize doesn't fire on iPad Safari when:
      // pinch zoomed page, then reload, and un-pinch-zoom page
      // therefor also listen to visualViewport.
      if ('visualViewport' in window && visualViewport !== null) {
        visualViewport.addEventListener('resize', () => {
          this.resize(window.innerWidth, window.innerHeight);
        });
      }

      // iPad doesn't trigger 'resize' event when using text zoom, although it's resizing the window.
      // Workaround: place a div in the body that fills the window, and use a ResizeObserver
      const windowResizeWatcher = el({
        parent: document.body,
        css: {
          position: 'fixed',
          left: '0',
          top: '0',
          right: '0',
          bottom: '0',
          pointerEvents: 'none',
          zIndex: '-1',
          userSelect: 'none',
        },
      });
      try {
        // Not all browsers support ResizeObserver. Not critical though.
        const observer = new ResizeObserver(() => {
          this.resize(window.innerWidth, window.innerHeight);
        });
        observer.observe(windowResizeWatcher);
      } catch (e) {
        windowResizeWatcher.remove();
      }

      // prevent ctrl scroll -> zooming page
      this.rootEl.addEventListener(
        'wheel',
        event => {
          if (this.keyListener.isPressed('ctrl')) {
            event.preventDefault();
          }
        },
        { passive: false }
      );
      //maybe prevent zooming on safari mac os - todo still needed?
      const prevent = (e: Event) => {
        e.preventDefault();
      };
      window.addEventListener('gesturestart', prevent, { passive: false });
      window.addEventListener('gesturechange', prevent, { passive: false });
      window.addEventListener('gestureend', prevent, { passive: false });

      const pinchZoomWatcher = new PinchZoomWatcher();
    }

    /*setTimeout(() => {
        runBrowserStorageBanner({
            projectStore,
            klRecoveryManager,
            onOpenBrowserStorage,
            klHistory: this.klHistory,
        });
    });*/
    this.saveReminder?.init();

    const seedLayerConfig = () => {
      // An empty list is "no configuration" too (the video renderer passes one): reading its first
      // entry threw, inside the promise below, and onReady was never called.
      if (p.initialLayerConfiguration?.length) {
        // rename first layer
        if (p.initialLayerConfiguration[0].name !== undefined)
          this.layerController.setLayerName(p.initialLayerConfiguration[0].name);
        // Add and rename other layer
        for (let i = 1; i < p.initialLayerConfiguration.length; i++) {
          this.layerController.addLayer();
          if (p.initialLayerConfiguration[i].name !== undefined)
            this.layerController.setLayerName(p.initialLayerConfiguration[i].name!);
        }
      }
    };

    // Load the drawing from the storage provider, or start a new one.
    if (!!this.klRecorder) {
      this.klRecorder?.loadFromStorage(p.replayingConfig).then(x => {
        if (x === 'empty-storage') {
          // Begin recording already
          this.klRecorder?.start();

          // Initial size definition
          this.klRecorder?.record('reset', [
            {
              width: oldestComposed.size.width,
              height: oldestComposed.size.height,
              // color: { r: 255, g: 255, b: 255 } as TRgb,
            },
          ]);

          // Start with layerconfiguration
          seedLayerConfig();

          // The setup is not something the user did: undo stops here, now and in every replay.
          this.klRecorder?.record('setup-done', []);
          this.klHistory.rebase();
        }

        // Finalise. The history the replay has built is the paper's undo history: it is kept, so
        // that the first undo after opening a paper takes back its last step. (A full entry
        // pushed here, as it used to be, was itself the first thing an undo took back — nothing
        // visible — while the recording counted that undo against the last stroke.)
        this.reassertCurrentLayer();
        this.applyUncommitted();

        this.klRecorder?.pause();

        // Propagate the state to the ui
        this.updateUi();
        this.notifyUi('layersChanged', this.layerController.getState());
        this.notifyUi('colorPicked', this.uiState.primaryColorRgb);
        this.resetView();
        this.resetBrushes();

        // We are ready to rock
        this.klRecorder?.start();
        p.onReady?.();
      });
    } else {
      // Start without recorder
      seedLayerConfig();
      this.klCanvas.fixHistoryState();
      p.onReady?.();
    }
  } // end of constructor

  // -------- interface --------

  getElement(): HTMLElement {
    return this.rootEl;
  }

  resize(w: number, h: number): void {
    // iPad scrolls down when increasing text zoom
    // ColorMari: not for an engine off the page - the admin's event viewer replays one per step, and each sent the
    // page back to the top
    if (window.scrollY > 0 && !this.isOffPage) {
      window.scrollTo(0, 0);
    }

    if (this.uiWidth === Math.max(0, w) && this.uiHeight === Math.max(0, h)) {
      return;
    }

    this.uiWidth = Math.max(0, w);
    this.uiHeight = Math.max(0, h);

    // Propagate resize:
    this.easel.setSize(Math.max(0, this.uiWidth), this.uiHeight);
    this.updateUi();
  }

  out(msg: string): void {
    this.showStatusMessageCallback(msg);
  }

  async getPNG(): Promise<Blob> {
    this.transferStrokeToLayer();
    return await canvasToBlob(this.klCanvas.getCanvas(1), 'image/png');
  }

  async getJPG(): Promise<Blob> {
    // 'image/jpeg' — a browser does not know 'image/jpg' and answers an unknown type with a PNG,
    // three to five times the size, which was then uploaded and served as a JPEG.
    this.transferStrokeToLayer();
    return await canvasToBlob(this.klCanvas.getCompleteCanvasWithWhiteBackground(1), 'image/jpeg', 0.9);
  }

  getCanvasSnapshot(): HTMLCanvasElement {
    this.transferStrokeToLayer();
    return this.klCanvas.getCompleteCanvasWithWhiteBackground(1);
  }

  getPSD = async (): Promise<Blob> => {
    return await klCanvasToPsdBlob(this.klCanvas);
  };

  getThumbnail(factor: number): HTMLCanvasElement {
    this.transferStrokeToLayer();
    return drawProject(this.klCanvas.getProject(), factor);
  }

  getProject(): TKlProject {
    return this.klCanvas.getProject();
  }

  saveAsPsd(): void {
    this.saveToComputer.save('psd');
  }

  isDrawing(): boolean {
    return this.lineSanitizer.getIsDrawing() || this.easel.getIsLocked();
  }

  setColors(color1: TRgb, color2: TRgb | undefined): void {
    this.uiState.primaryColorRgb = color1;
    this.uiState.primaryColorHsv = ColorConverter._RGBtoHSV(color1);
    if (color2) {
      this.uiState.secondaryColorRgb = color2;
      this.uiState.secondaryColorHsv = ColorConverter._RGBtoHSV(color2);
    }
    this.setBrushConfig({ color: color1 });
    this.updateUi();
  }

  setCurrentBrush(brushId: TKlBrushId | -1, brushData?: Partial<TBrushConfigTypes>) {
    if (brushId == -1) {
      brushId = this.lastNonEraserBrushId;
    }

    if (brushId !== 'EraserBrush') {
      this.lastNonEraserBrushId = brushId;
    }

    if (brushId !== this.uiState.currentBrushId) {
      // The brush that is put down gives back what it keeps between strokes (the pixel brush: a
      // canvas of the paper's size). It does nothing while it is in the middle of a stroke.
      (this.brushes[this.uiState.currentBrushId] as { freeResources?: () => void } | undefined)?.freeResources?.();
    }
    this.uiState.isColorPickerEnabled = brushId !== 'EraserBrush';
    this.uiState.currentBrushId = brushId;

    this.setBrushConfig({
      ...brushData,
      color: (brushData as any)?.color ?? this.uiState.primaryColorRgb,
    });
    this.easelBrush.setBrush({
      radius: this.uiState.brushConfig[this.uiState.currentBrushId].size,
      type: this.uiState.currentBrushId === 'PixelBrush' ? 'pixel' : 'round',
      // the cursor of the pixel brush has the shape of its tip (undefined for the other brushes)
      pixelTip: (this.uiState.brushConfig[this.uiState.currentBrushId] as Partial<TPixelBrushConfig>).tip,
    });
  }

  setBrushConfig(data: Partial<TBrushConfigTypes>) {
    if (data == undefined) return;

    // Save the whole config object here
    this.uiState.brushConfig[this.uiState.currentBrushId] = {
      ...this.uiState.brushConfig[this.uiState.currentBrushId],
      ...data,
    };

    // Push the new properties to the logic-class
    const brushLogic = this.brushes[this.uiState.currentBrushId];
    brushLogic.setBrushConfig(data);

    // Update context (varies)
    if ('setLayer' in brushLogic) brushLogic.setLayer(this.currentLayer);
    else if ('setContext' in brushLogic) brushLogic.setContext(this.currentLayer.context);

    // if there is a "size" prop
    if (data.size !== undefined) {
      if (this.easelBrush) {
        this.easelBrush.setBrush({ radius: data.size });
      }
    }
    // if there is a "tip" prop (the pixel brush): its cursor has that shape
    if ('tip' in data && data.tip !== undefined) {
      this.easelBrush?.setBrush({ pixelTip: data.tip });
    }
    // if there is a "color" prop
    if ((data as any).color !== undefined && !!(data as any).color.r) {
      const color = copyObj<TRgb>((data as any).color as TRgb);
      this.uiState.primaryColorRgb = color;
      this.uiState.primaryColorHsv = ColorConverter._RGBtoHSV(color);
    }
    this.updateUi();
  }

  updateBrushConfig(f: (old: TBrushConfigTypes) => Partial<TBrushConfigTypes> | null) {
    const oldConfig = this.uiState.brushConfig[this.uiState.currentBrushId];
    const newConfig = f(oldConfig);
    if (newConfig != null) this.setBrushConfig(newConfig);
  }

  setTool(toolId: TKlToolId): void {
    this.applyUncommitted();
    this.easel.setTool(toolId);
    this.uiState.tool = toolId;
    this.updateUi();
  }

  /** The select tool, in its mode "select" (not "transform"). */
  private takeSelectTool(): void {
    this.setTool('select');
    this.klAppSelect.setSelectMode();
  }

  /**
   * What the keyboard shortcuts may reach (see TKlShortcutRules) — the UI sets it from the rules
   * of the game, and again when they or its own state change. Fields left out keep their value.
   */
  setShortcutRules(rules: Partial<TKlShortcutRules>): void {
    this.shortcutRules = { ...this.shortcutRules, ...rules };
  }

  /**
   * ColorMari: the texts of the labels the easel lays over a turned or mirrored view, in the page's language - the
   * mirrored one with the player's key for mirroring.
   */
  setViewLabelTexts(texts: { up: string; mirrored: string }): void {
    this.easel.setViewLabelTexts(texts);
  }

  /**
   * ColorMari: which key combination does what (the player's own keymap, else `DEFAULT_KL_KEYMAP`). Keys held
   * when it changes are let go.
   */
  setKeymap(keymap: TKlKeymap): void {
    this.releaseHeldKeys();
    this.keymapIndex = new KlKeymapIndex(keymap);
  }

  /** ColorMari: a key went down on the page - the keymap's action, or one of the fixed keys. */
  private readonly onKeymapKeyDown = (event: KeyboardEvent): void => {
    KL_KEYBOARD_LAYOUT.learn(event);
    if (DIALOG_COUNTER.get() > 0 || isTypingFocused()) {
      return;
    }
    if (this.isKeymapReadOnly || this.isExternalInputOnly) {
      return;
    }
    const combo = comboFromKeyEvent(event);
    if (!combo) return;
    const action = this.keymapIndex.actionOf(combo);
    const isRepeat = event.repeat;

    // ----- the view: also while drawing and while the layout is disabled, as the easel's keys always did
    if (action && isHoldAction(action)) {
      if (!isRepeat) {
        const trigger = KL_HOLD_TRIGGERS[action];
        this.heldKeys.set(event.code || combo.key, trigger);
        this.easel.setTempTriggerHeld(trigger, true);
      }
      return;
    }
    if (action === 'zoomIn' || action === 'zoomOut') {
      event.preventDefault(); // Ctrl with + or - would zoom the page
      this.easel.zoomStep(action === 'zoomIn' ? 1 : -1);
      return;
    }

    if (this.isDrawing()) {
      return;
    }
    // Selecting the text of the whole page is never what is meant over the canvas.
    if (combo.ctrl && combo.key === 'a' && !combo.alt && !combo.shift) {
      event.preventDefault();
    }

    // Every shortcut below asks the rules of the game first (`setShortcutRules`): the UI
    // hides what a game does not allow, and a key must not reach it either.
    const rules = this.shortcutRules;
    if (!rules.enabled) {
      return;
    }

    // ----- fixed: Enter and Esc finish a transformation first; only then are they the keymap's
    const plain = !combo.ctrl && !combo.alt && !combo.shift;
    if (plain && combo.key === 'enter' && this.applyUncommitted()) {
      return;
    }
    if (plain && combo.key === 'escape' && this.discardUncommitted()) {
      event.preventDefault();
      return;
    }
    // fixed: a pen tablet's remote turns the view (sent as Alt+F13 / Alt+F14)
    if (!action && combo.alt && !combo.ctrl && !combo.shift && (combo.key === 'f13' || combo.key === 'f14')) {
      event.preventDefault();
      this.easel.setAngleDeg(combo.key === 'f13' ? 2 : -2, true);
      return;
    }

    if (action && action !== 'overview') {
      this.runShortcut(action, event, isRepeat);
    }
  };

  /** ColorMari: a key went up - the end of a held temporary tool. */
  private readonly onKeymapKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Meta') {
      // macOS sends no keyup for keys let go while Cmd is held
      this.releaseHeldKeys();
      return;
    }
    const combo = comboFromKeyEvent(event);
    const id = event.code || combo?.key;
    const trigger = id === undefined ? undefined : this.heldKeys.get(id);
    if (id !== undefined && trigger) {
      this.heldKeys.delete(id);
      this.easel.setTempTriggerHeld(trigger, false);
    }
  };

  /** ColorMari: lets go of every held temporary tool (the window lost focus, the keymap changed). */
  private readonly releaseHeldKeys = (): void => {
    const triggers = [...this.heldKeys.values()];
    this.heldKeys.clear();
    triggers.forEach(trigger => this.easel.setTempTriggerHeld(trigger, false));
  };

  /** ColorMari: what each action of the keymap does - asked after the rules' `enabled`. */
  private runShortcut(action: TKlPressAction, event: KeyboardEvent, isRepeat: boolean): void {
    const rules = this.shortcutRules;
    const opacityMatch = /^opacity(\d+)$/.exec(action);
    if (opacityMatch) {
      if (isRepeat) return;
      // the brush's opacity in tens, as in most drawing programs
      const opacity = Number(opacityMatch[1]) / 100;
      this.updateBrushConfig(old => ('opacity' in old ? { opacity } : null));
      this.showStatusMessageCallback(`${LANG('opacity')}: ${Math.round(opacity * 100)} %`);
      return;
    }

    switch (action) {
      // ----- view
      case 'fit':
        event.preventDefault(); // Ctrl+0 would reset the browser's zoom
        this.easel.fitTransform();
        return;
      case 'actualSize':
        event.preventDefault();
        this.easel.resetTransform();
        return;
      case 'mirror':
        if (isRepeat) return;
        // mirrors the view only, the drawing stays as it is
        event.preventDefault();
        this.easel.setIsMirrored(!this.easel.getIsMirrored());
        return;

      // ----- history
      case 'undo':
        event.preventDefault();
        if (rules.undo) this.undo();
        return;
      case 'redo':
        event.preventDefault();
        if (rules.undo) this.redo();
        return;

      // ----- the picture leaves the engine
      case 'save':
        event.preventDefault(); // never the browser's "save page"
        if (rules.export && !isRepeat) {
          this.applyUncommitted();
          this.savePictureToComputer();
        }
        return;
      case 'copy':
        if (rules.export && !isRepeat) {
          event.preventDefault();
          this.applyUncommitted();
          this.copyPictureToClipboard();
        }
        return;

      // ----- selection
      case 'selectAll':
        event.preventDefault();
        if (rules.select && !isRepeat) {
          this.takeSelectTool();
          this.klAppSelect.selectAll();
        }
        return;
      case 'deselect':
        if (rules.select && !isRepeat) {
          event.preventDefault(); // Ctrl+D would bookmark the page
          this.applyUncommitted();
          if (this.klCanvas.getSelection()) {
            this.klAppSelect.resetSelection();
            this.showStatusMessageCallback(LANG('select-deselect'));
          }
        }
        return;

      // ----- a whole layer at once: only where an undo can take it back
      case 'fillLayer':
        if (rules.fills && rules.undo && !isRepeat) {
          event.preventDefault();
          // a transformation open: the key finishes it, as Enter always did - the next press fills
          if (this.applyUncommitted()) return;
          this.klCanvas.layerFill(this.currentLayer.index, this.uiState.primaryColorRgb, undefined, true);
          this.showStatusMessageCallback(this.klCanvas.getSelection() ? LANG('filled-selected-area') : LANG('filled'));
        }
        return;
      case 'clearLayer':
        if (rules.undo && !isRepeat) {
          event.preventDefault(); // Backspace once went back a page
          this.clearLayer(true);
        }
        return;

      // ----- brush
      case 'sizeDown':
      case 'sizeUp':
        if (rules.brushSize) {
          event.preventDefault();
          // steps that grow with the size (brush-size-step.ts): fine for a thin brush, tens for a big one
          const direction = action === 'sizeUp' ? 1 : -1;
          this.updateBrushConfig(old => ({ size: stepBrushSize(old.size, direction) }));
        }
        return;
      case 'brushErases':
        if (isRepeat || !rules.brushTypes) return;
        event.preventDefault();
        this.updateBrushConfig(old => ('isEraser' in old ? { isEraser: !old.isEraser } : null));
        return;
      case 'toolEraser':
        if (isRepeat) return;
        event.preventDefault();
        this.setTool('brush');
        this.setCurrentBrush('EraserBrush');
        return;
      case 'toolBrush':
      case 'toolPenBlend': {
        if (isRepeat) return;
        event.preventDefault();
        const prevMode = this.easel.getTool();
        this.setTool('brush');
        if (!rules.brushTypes) {
          // only back from the eraser to the brush, no other brush
          if (this.uiState.currentBrushId === 'EraserBrush') this.setCurrentBrush(-1);
        } else if (prevMode === 'brush') {
          if (action === 'toolPenBlend') {
            // only toggle between Pen and Blend
            if (this.uiState.currentBrushId == 'PenBrush') this.setCurrentBrush('BlendBrush');
            else this.setCurrentBrush('PenBrush');
          } else {
            // switch through
            this.setCurrentBrush(this.getNextBrushId());
          }
        } else if (this.uiState.currentBrushId === 'EraserBrush') {
          this.setCurrentBrush(-1);
        }
        return;
      }

      // ----- colours
      case 'toolEyedropper':
        if (isRepeat) return;
        event.preventDefault();
        this.setTool('eyedropper');
        return;
      case 'swapColors':
        if (!rules.secondaryColor || isRepeat) return;
        event.preventDefault();
        this.setColors(this.uiState.secondaryColorRgb, this.uiState.primaryColorRgb);
        return;
      case 'defaultColors':
        if (isRepeat) return;
        event.preventDefault();
        // back to black and white - or to black only, where the secondary colour is hidden
        this.setColors(
          { r: 0, g: 0, b: 0 },
          rules.secondaryColor ? { r: 255, g: 255, b: 255 } : this.uiState.secondaryColorRgb
        );
        return;

      // ----- tools
      case 'toolFill':
        if (!rules.fills || isRepeat) return;
        event.preventDefault();
        this.setTool(this.easel.getTool() === 'paintBucket' ? 'gradient' : 'paintBucket');
        return;
      case 'toolShape':
        if (!rules.shapes || isRepeat) return;
        event.preventDefault();
        this.setTool('shape');
        return;
      case 'toolSelect':
        if (!rules.select || isRepeat) return;
        event.preventDefault();
        if (this.uiState.tool == 'select') {
          // toggle between select and transform
          if (this.klAppSelect.getCurrentMode() == 'select' && this.klAppSelect.getState().hasSelection) {
            this.klAppSelect.setTransformMode();
          } else {
            this.klAppSelect.setSelectMode();
          }
        } else {
          this.takeSelectTool();
        }
        return;

      // ----- layers: up = the one above, down = the one below
      case 'layerUp':
      case 'layerDown': {
        if (!rules.layers) return;
        event.preventDefault(); // no scrolling of the page
        const state = this.layerController.getState();
        const index = state.activeLayerIndex + (action === 'layerUp' ? 1 : -1);
        if (index >= 0 && index < state.layers.length) {
          this.layerController.setActiveLayer(index);
          this.showStatusMessageCallback(`${LANG('layers-active-layer')}: ${state.layers[index].name}`);
        }
        return;
      }
    }
  }

  /**
   * How strongly a stroke is smoothed while it is drawn (Klecks' stabilizer, in finer steps): 0 = off, 1 (default)
   * to `MAX_STABILIZER`, see `stabilizerToSmoothing`. The smoothing sits in front of the recorder, so the
   * recording holds the smoothed points - a replay draws them as they were, whatever level it runs with, and
   * nothing of the level is recorded.
   */
  setStabilizer(level: number): void {
    const clamped = Math.max(0, Math.min(MAX_STABILIZER, Math.round(level)));
    if (!Number.isFinite(clamped)) return;
    this.stabilizerLevel = clamped;
    this.lineSmoothing.setSmoothing(stabilizerToSmoothing(clamped));
  }

  getStabilizer(): number {
    return this.stabilizerLevel;
  }

  setShapeConfig(config: Partial<typeof this.uiState.shape>): void {
    this.uiState.shape = {
      ...this.uiState.shape,
      ...config,
    };
    this.updateUi();
  }

  setGradientConfig(config: Partial<typeof this.uiState.gradient>): void {
    this.uiState.gradient = {
      ...this.uiState.gradient,
      ...config,
    };
    this.updateUi();
  }

  /**
   * The paint bucket, clicked at a point of the active layer (canvas pixels), with the bucket's
   * settings of the UI - what the easel's paint bucket does on a click.
   *
   * A fill must not be decided by the faintest pixels of an anti-aliased edge: those are what
   * another browser, GPU or zoom renders a step differently, and a replay there ran through a
   * thin line the live fill had stopped at (or the other way round). Two things see to that:
   * - the tolerance is converted from the UI's share (0 - 1) to `KlCanvas.floodFill`'s 0 - 255,
   *   which is also what is recorded. Handed over as a share, `floodFill` rounded everything below
   *   100 % to 0, and each fill took only pixels exactly like the clicked one.
   * - colours are compared premultiplied (`isPremultiplied`): a paper is transparent, and a faint
   *   edge pixel's own colour is noise, far from transparent black at any tolerance.
   * Papers recorded before carry a tolerance of 0 (or 1) and no flag, and replay as they were drawn.
   */
  fillAt(x: number, y: number): void {
    const fill = this.uiState.fill;
    this.klCanvas.floodFill(
      this.currentLayer.index,
      x,
      y,
      fill.isEraser ? null : this.uiState.primaryColorRgb,
      fill.opacity,
      Math.round(Math.min(1, Math.max(0, fill.tolerance)) * 255),
      fill.mode,
      fill.grow,
      fill.isContiguous,
      true
    );
  }

  setFillConfig(config: Partial<typeof this.uiState.fill>): void {
    this.uiState.fill = {
      ...this.uiState.fill,
      ...config,
    };
    this.updateUi();
  }

  getCurrentBrushConfig() {
    return this.uiState.brushConfig[this.uiState.currentBrushId];
  }

  getUiState(): TKlHeadlessUiState {
    return { ...this.uiState };
  }

  getProjectId(): string {
    return this.klHistory.getComposed().projectId?.value || '';
  }

  destroy(): void {
    // Cleanup
    this.layerController.destroy();
    this.easel.destroy();
    this.klCanvas.destroy();
    this.keyListener.destroy();
    document.removeEventListener('keydown', this.onKeymapKeyDown);
    document.removeEventListener('keyup', this.onKeymapKeyUp);
    window.removeEventListener('blur', this.releaseHeldKeys);
  }

  on(eventType: TUiEventType, handler: TUiEventHandler): void {
    if (!this.uiUpdateListeners.has(eventType)) {
      this.uiUpdateListeners.set(eventType, []);
    }
    this.uiUpdateListeners.get(eventType)!.push(handler);
  }

  off(eventType: TUiEventType, handler: TUiEventHandler): void {
    const handlers = this.uiUpdateListeners.get(eventType);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
        if (handlers.length === 0) {
          this.uiUpdateListeners.delete(eventType);
        }
      }
    }
  }

  // ----------------------------------- controller mode -----------------------------------

  /**
   * Controller mode: true = the canvas takes no input of mouse, pen, touch, wheel or keyboard - only what
   * `injectPointer` sends (a game controller, driven by the UI). A setting of the UI, not a protection.
   */
  setExternalInputOnly(b: boolean): void {
    this.isExternalInputOnly = b;
    this.easel.setExternalInputOnly(b);
  }

  /**
   * ColorMari: true = nothing can be drawn on the paper: no tool takes a pointer, click or key, and the undo/redo
   * gestures do nothing (a game's drawing handed in, or its time up - the buttons are disabled by the layout, the
   * keyboard shortcuts by `setShortcutRules`). The view still moves: pinch, wheel, hand, zoom, rotate and the easel's
   * keys. A stroke begun before the lock ends as it would. A setting of the UI, not a protection.
   */
  setDrawingLocked(b: boolean): void {
    this.isDrawingLocked = b;
    this.easel.setToolInputLocked(b, ['hand', 'zoom', 'rotate']);
  }

  /**
   * false = a finger does not draw (nor use any other tool) - only pen and mouse do; pinch zoom and the finger taps
   * stay. The player's setting of this browser, nothing recorded.
   */
  setTouchInputAllowed(b: boolean): void {
    this.easel.setTouchInputAllowed(b);
  }

  /**
   * A pointer event at a point of the drawing (canvas pixels), as a game controller's crosshair sends it. Converted
   * to the easel's viewport and handed to its active tool the way a real pointer is - a stroke made so is recorded
   * like any other. `isDown` = the "button" is held (a stroke is drawn).
   */
  injectPointer(p: {
    type: 'pointerdown' | 'pointermove' | 'pointerup';
    x: number;
    y: number;
    pressure: number;
    isDown: boolean;
  }): void {
    const view = this.canvasToViewport(p.x, p.y);
    this.easel.injectPointer({
      type: p.type,
      relX: view.x,
      relY: view.y,
      pressure: p.pressure,
      isDown: p.isDown,
    });
  }

  /** A point of the drawing (canvas pixels) in the easel's viewport (pixels from its top left corner). */
  canvasToViewport(x: number, y: number): { x: number; y: number } {
    return applyToPoint(createMatrixFromTransform(this.easel.getTransform()), { x, y });
  }

  /** A point of the easel's viewport in the drawing (canvas pixels). */
  viewportToCanvas(x: number, y: number): { x: number; y: number } {
    return applyToPoint(inverse(createMatrixFromTransform(this.easel.getTransform())), { x, y });
  }

  /** The size of the easel's viewport on the screen. */
  getViewportSize(): { width: number; height: number } {
    const el = this.easel.getElement();
    return { width: el.clientWidth, height: el.clientHeight };
  }

  /** The view's scale: screen pixels per canvas pixel. */
  getViewScale(): number {
    return this.easel.getTransform().scale;
  }

  /** Moves the view by screen pixels, at once (a stick moves it a little on every frame). */
  panView(dX: number, dY: number): void {
    const transform = this.easel.getTransform();
    this.easel.setTransform({ ...transform, x: transform.x + dX, y: transform.y + dY });
    this.notifyUi('transformChanged', { transform: this.easel.getTransform(), isScaleOrAngleChanged: false });
  }

  /** Zooms the view by a factor around a point of the viewport. */
  zoomView(factor: number, viewportX: number, viewportY: number): void {
    this.easel.scale(factor, viewportX, viewportY);
    this.notifyUi('transformChanged', { transform: this.easel.getTransform(), isScaleOrAngleChanged: true });
  }

  /** The whole drawing in view. */
  fitView(): void {
    this.easel.fitTransform(false);
    this.notifyUi('transformChanged', { transform: this.easel.getTransform(), isScaleOrAngleChanged: true });
  }

  resetView(): void {
    this.easel.scaleToNormal(false);
    this.notifyUi('transformChanged', {
      transform: this.easel.getTransform(),
      isScaleOrAngleChanged: true,
    });
  }

  getLayerController(): IHeadlessLayerControllerActions {
    return this.layerController;
  }

  getSelectionController(): IHeadlessSelectActions {
    return this.klAppSelect;
  }

  getFilterController(): IHeadlessFilterActions {
    return this.klAppFilter;
  }

  /** The reference overlay: a picture shown in the easel as a sketching help, never part of the drawing. */
  getOverlayController(): IHeadlessOverlayActions {
    return this.overlay;
  }

  getDimensions() {
    return {
      width: this.klCanvas.getWidth(),
      height: this.klCanvas.getHeight(),
    };
  }

  resizeCanvas(width: number, height: number, algorithm: 'smooth' | 'pixelated' = 'smooth'): boolean {
    const result = this.klCanvas.resize(width, height, algorithm);
    if (result) {
      this.overlay.fit(); // its place was given in pixels of the old size
      this.easelProjectUpdater.update();
      this.easel.resetOrFitTransform(true);
      this.updateUi();
    }
    return result;
  }

  resetBrushes(): void {
    // Reset all brushes to their default configurations
    Object.keys(this.brushes).forEach(brushId => {
      const brush = this.brushes[brushId];
      if ('reset' in brush && typeof brush.reset === 'function') {
        brush.reset();
        applyBrushDefaults(brush);
        // Update the stored config to reflect the reset
        this.uiState.brushConfig[brushId] = brush.getBrushConfig();
      }
    });

    // Reset color
    this.uiState.primaryColorRgb = { r: 0, g: 0, b: 0 };
    this.uiState.primaryColorHsv = ColorConverter._RGBtoHSV(this.uiState.primaryColorRgb);
    this.uiState.secondaryColorRgb = { r: 255, g: 255, b: 255 };
    this.uiState.secondaryColorHsv = ColorConverter._RGBtoHSV(this.uiState.secondaryColorRgb);

    // Apply the current brush's reset config to ensure UI consistency
    this.setBrushConfig(this.getCurrentBrushConfig());
  }

  async replayAnimation(config?: TReplayConfig) {
    if (!this.klRecorder) {
      console.log('No recorder available for replay');
      return 'recorder-is-disabled';
    }

    // Prepare
    this.klRecorder.pause();
    this.resetView();
    this.notifyUi('isReplaying', true);
    // The replay shows how the drawing came to be; the reference picture is no part of that.
    this.overlay.setSuspended(true);

    // Start
    let result;
    try {
      const events = await this.klRecorder.getEvents();
      result = await this.klRecorder.getReplayer().startReplay(events, config);
    } finally {
      this.overlay.setSuspended(false);
    }

    // Fix ui state. The history the replay has built stays as it is (see the constructor).
    this.reassertCurrentLayer();
    // this.layerController.setActiveLayerInternal(0);
    // this.setBrushConfig(this.getCurrentBrushConfig());

    this.notifyUi('layersChanged', this.layerController.getState());
    this.updateUi();
    this.resetView();
    this.resetBrushes();

    // Done
    this.klRecorder.start();
    this.notifyUi('isReplaying', false);
    return result;
  }
}
