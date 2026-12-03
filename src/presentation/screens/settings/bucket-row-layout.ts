import { layoutRules } from '../../layout-rules';

/** Sizes in the first row of a bucket card: colour swatch, name field, delete button. Shared by the page and its test. */
export const SWATCH = 44;
export const DELETE = 44;
export const ROW_GAP = 4;
/** Padding on each side of the card (spacing.lg) and the field's own side padding (spacing.lg). */
export const CARD_PADDING = 16;
export const FIELD_PADDING = 16;
/** The name must always leave room for at least this much text, however narrow the phone. */
export const MIN_NAME_TEXT = 120;

/** Width left for the text inside the name field at a given screen width. */
export function nameTextWidth(screenWidth: number): number {
  const { gutter } = layoutRules(screenWidth);
  const card = Math.min(screenWidth, layoutRules(screenWidth).maxContent) - gutter * 2;
  const row = card - CARD_PADDING * 2;
  return row - SWATCH - DELETE - ROW_GAP * 2 - FIELD_PADDING * 2;
}
