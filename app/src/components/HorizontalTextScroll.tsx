import React, { useRef } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform, ScrollView } from 'react-native';

export function HorizontalTextScroll({ children }: PropsWithChildren) {
  const drag = useRef({ startX: 0, startScroll: 0 });

  if (Platform.OS !== 'web') {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
        {children}
      </ScrollView>
    );
  }

  return (
    <div
      style={{
        width: 'max-content',
        maxWidth: '100%',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        userSelect: 'none',
      }}
      onPointerEnter={({ currentTarget }) => {
        currentTarget.style.cursor = currentTarget.scrollWidth > currentTarget.clientWidth ? 'grab' : '';
      }}
      onPointerDown={({ pointerType, button, currentTarget, pointerId, clientX }) => {
        if (pointerType !== 'mouse' || button !== 0 || currentTarget.scrollWidth <= currentTarget.clientWidth) return;

        drag.current = { startX: clientX, startScroll: currentTarget.scrollLeft };
        currentTarget.setPointerCapture(pointerId);
        currentTarget.style.cursor = 'grabbing';
      }}
      onPointerMove={({ currentTarget, pointerId, clientX }) => {
        if (!currentTarget.hasPointerCapture(pointerId)) return;

        currentTarget.scrollLeft = drag.current.startScroll + drag.current.startX - clientX;
      }}
      onLostPointerCapture={({ currentTarget }) => {
        currentTarget.style.cursor = 'grab';
      }}
    >
      <div style={{ width: 'max-content' }}>{children}</div>
    </div>
  );
}
