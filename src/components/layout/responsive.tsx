import { createContext, use, type ReactNode } from 'react';

import { AppView } from '@/components/ui/app-view';
import { useWindowDimensions } from 'react-native';

/**
 * Screen-size rules for phones, foldables and tablets (widths in dp/pt).
 *
 * - Compact (< 600): phones and a closed foldable. Everything is full width, as designed.
 * - Wide (>= 600): an open foldable, tablets, or any phone in landscape wide enough. Screens sit in a
 *   centred column and sheets become centred cards, so forms and buttons never stretch edge to edge.
 *   The active-delivery map stays full width; only its panel and top bar narrow.
 */
export const WIDE_MIN_WIDTH = 600;
/** Content column of a normal (non-map) screen on a wide display. */
export const CONTENT_MAX_WIDTH = 640;
/** Bottom sheets (map sheets and modal sheets) on a wide display. */
export const SHEET_MAX_WIDTH = 560;

export interface ResponsiveLayout {
  width: number;
  height: number;
  isWide: boolean;
  /** `maxWidth` for bottom sheets: a number on wide displays, undefined (no cap) on phones. */
  sheetMaxWidth: number | undefined;
}

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isWide = width >= WIDE_MIN_WIDTH;
  return { width, height, isWide, sheetMaxWidth: isWide ? SHEET_MAX_WIDTH : undefined };
}

/**
 * Side offset for things floating over a full-width map (route box, search bar, footers) so they
 * line up with the centred sheet on wide displays: `gap` on phones, `gap` plus the margin beside
 * the sheet's column on tablets and open foldables.
 */
export function useMapOverlayInset(gap = 0): number {
  const { width, isWide } = useResponsiveLayout();
  return isWide ? Math.max(0, (width - SHEET_MAX_WIDTH) / 2) + gap : gap;
}

const ContentWidthContext = createContext<number | null>(null);

/**
 * The width a screen's content really has: the centred column's width inside `ResponsiveColumn`,
 * else the window width. Use it instead of the window width to size content (cards, carousels).
 */
export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  const columnWidth = use(ContentWidthContext);
  return columnWidth ?? width;
}

/**
 * Centres a screen in a column at most `CONTENT_MAX_WIDTH` wide on wide displays; full width on
 * phones. The area outside the column shows `backgroundColor`.
 */
export function ResponsiveColumn({
  backgroundColor,
  children,
}: {
  backgroundColor: string;
  children: ReactNode;
}) {
  const { width, isWide } = useResponsiveLayout();
  const columnWidth = isWide ? Math.min(width, CONTENT_MAX_WIDTH) : width;

  return (
    <AppView className="flex-1 items-center" style={{ backgroundColor }}>
      <AppView className="flex-1" style={{ width: columnWidth }}>
        <ContentWidthContext value={columnWidth}>{children}</ContentWidthContext>
      </AppView>
    </AppView>
  );
}
