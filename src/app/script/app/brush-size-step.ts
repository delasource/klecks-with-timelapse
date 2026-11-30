/**
 * ColorMari: the brush size one press of `[` or `]` leads to.
 *
 * A fixed step (upstream's share of the slider) is either too fine for a big brush or too coarse for a small
 * one. The step here grows with the size, counted in what the size field shows - the diameter (`size` is a
 * radius): tenths at the bottom, whole pixels from 10, tens from 100. A press lands on the next multiple of the
 * step, so a size set by the slider (17.3) comes onto the grid (18, 20, 25 ...) with its first press.
 */

/** Radius range of the brushes' size slider (`brush-options.tsx`, upstream's `sizeSlider`). */
export const BRUSH_SIZE_MIN = 0.5;
export const BRUSH_SIZE_MAX = 100;

/** [diameter from which it applies, step in diameter], ascending. */
const DIAMETER_STEPS: [number, number][] = [
    [0, 0.2],
    [3, 0.5],
    [10, 1],
    [30, 2],
    [50, 5],
    [100, 10],
];

/** The step for a diameter: the one of the last band starting at or below it. */
const stepAt = (diameter: number): number => {
    let step = DIAMETER_STEPS[0][1];
    for (const [from, s] of DIAMETER_STEPS) {
        if (diameter >= from) step = s;
    }
    return step;
};

/** Rounding noise of steps like 0.2, so 3.0000001 counts as 3. */
const EPSILON = 1e-6;

/** The radius after one press: `direction` 1 = bigger (`]`), -1 = smaller (`[`). */
export function stepBrushSize(radius: number, direction: 1 | -1): number {
    const diameter = radius * 2;
    let next: number;
    if (direction > 0) {
        const step = stepAt(diameter + EPSILON);
        next = (Math.floor(diameter / step + EPSILON) + 1) * step;
    } else {
        // going down, the band below decides: from 10 the next is 9.5, not 9
        const step = stepAt(diameter - EPSILON);
        next = (Math.ceil(diameter / step - EPSILON) - 1) * step;
    }
    const rounded = Math.round(next * 10) / 10;
    return Math.min(BRUSH_SIZE_MAX, Math.max(BRUSH_SIZE_MIN, rounded / 2));
}
