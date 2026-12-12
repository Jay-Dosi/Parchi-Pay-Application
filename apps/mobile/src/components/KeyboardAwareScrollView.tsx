import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import {
  Dimensions,
  ScrollView,
  StyleSheet,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { gap } from '../theme/tokens';

export interface MeasurableInput {
  measureInWindow?: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

type ScrollFocusFn = (node: MeasurableInput | null) => void;

const ScrollFocusContext = createContext<ScrollFocusFn>(() => {});

export function useScrollFocusedIntoView(): ScrollFocusFn {
  return useContext(ScrollFocusContext);
}

interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  /** Extra clearance left below the focused input so adjacent buttons/results remain visible. */
  extraBottomClearance?: number;
}

/**
 * ScrollView that keeps inputs, search results, and submit buttons scrollable above
 * the Android/iOS soft keyboard and automatically scrolls focused fields into clear view.
 */
export const KeyboardAwareScrollView = React.forwardRef<
  React.ComponentRef<typeof ScrollView>,
  KeyboardAwareScrollViewProps
>(function KeyboardAwareScrollView(
  {
    children,
    contentContainerStyle,
    keyboardShouldPersistTaps = 'handled',
    keyboardDismissMode = 'on-drag',
    onScroll,
    scrollEventThrottle = 16,
    extraBottomClearance = 88,
    ...rest
  },
  forwardedRef,
) {
  const internalScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollYRef = useRef(0);
  const lastFocusedNodeRef = useRef<MeasurableInput | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardHeight = useKeyboardInset();

  const setCombinedRef = useCallback(
    (node: React.ComponentRef<typeof ScrollView> | null) => {
      internalScrollRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef],
  );

  const ensureNodeVisible = useCallback(
    (node: MeasurableInput | null, kbHeight: number) => {
      if (!node || typeof node.measureInWindow !== 'function' || kbHeight <= 0) return;
      const scrollNode = internalScrollRef.current;
      if (!scrollNode || typeof scrollNode.scrollTo !== 'function') return;

      node.measureInWindow((_x, y, _w, h) => {
        const windowHeight = Dimensions.get('window').height;
        const visibleBottom = windowHeight - kbHeight - extraBottomClearance;
        const fieldBottom = y + h;
        if (fieldBottom > visibleBottom) {
          const delta = fieldBottom - visibleBottom;
          scrollNode.scrollTo({ y: Math.max(0, scrollYRef.current + delta), animated: true });
        } else if (y < 72) {
          const delta = 72 - y;
          scrollNode.scrollTo({ y: Math.max(0, scrollYRef.current - delta), animated: true });
        }
      });
    },
    [extraBottomClearance],
  );

  useEffect(() => {
    if (keyboardHeight > 0 && lastFocusedNodeRef.current) {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        ensureNodeVisible(lastFocusedNodeRef.current, keyboardHeight);
      }, 90);
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [keyboardHeight, ensureNodeVisible]);

  const handleFocusInScroll = useCallback(
    (node: MeasurableInput | null) => {
      lastFocusedNodeRef.current = node;
      if (keyboardHeight > 0) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          ensureNodeVisible(node, keyboardHeight);
        }, 70);
      }
    },
    [keyboardHeight, ensureNodeVisible],
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollYRef.current = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll],
  );

  const flattened = StyleSheet.flatten(contentContainerStyle) ?? {};
  const basePaddingBottom =
    typeof flattened.paddingBottom === 'number'
      ? flattened.paddingBottom
      : typeof flattened.paddingVertical === 'number'
        ? flattened.paddingVertical
        : typeof flattened.padding === 'number'
          ? flattened.padding
          : gap.g4;

  const adjustedContentStyle =
    keyboardHeight > 0
      ? [contentContainerStyle, { paddingBottom: basePaddingBottom + keyboardHeight + gap.g5 }]
      : contentContainerStyle;

  return (
    <ScrollFocusContext.Provider value={handleFocusInScroll}>
      <ScrollView
        ref={setCombinedRef}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyboardDismissMode={keyboardDismissMode}
        onScroll={handleScroll}
        scrollEventThrottle={scrollEventThrottle}
        contentContainerStyle={adjustedContentStyle}
        {...rest}
      >
        {children}
      </ScrollView>
    </ScrollFocusContext.Provider>
  );
});
