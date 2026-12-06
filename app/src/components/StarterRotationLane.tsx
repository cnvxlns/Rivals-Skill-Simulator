'use client';

import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from '../lib/i18n';
import { useAppTheme } from '../theme/useTheme';
import PitcherCard, { pitcherCardHeight, type PitcherCardData } from './PitcherCard';
import { DragHandle, MOVE_CONTROL_SIZE, pitcherCardGrid, StepButton } from './PitcherMoveControls';

type Drag = {
  slot: string;
  source: number;
  target: number;
};

export default function StarterRotationLane({
  rows,
  withImages = false,
  onMove,
  onPress,
}: {
  rows: readonly PitcherCardData[];
  /** 투수 구역에 이미지가 있어 카드가 커진 상태인지. */
  withImages?: boolean;
  onMove: (slot: string, targetIndex: number) => void;
  onPress: (slot: string) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useAppTheme();
  const [width, setWidth] = useState(0);
  const [preview, setPreview] = useState<Drag | null>(null);
  const drag = useRef<Drag | null>(null);
  const gap = spacing.sm;
  const { columns, cardWidth } = pitcherCardGrid(width, gap);
  const columnPitch = cardWidth + gap;
  const cardHeight = pitcherCardHeight(withImages);
  const rowPitch = cardHeight + gap;
  const height = Math.max(0, Math.ceil(rows.length / columns) * rowPitch - gap);

  const order = rows.map(({ slot }) => slot);
  if (preview) {
    order.splice(preview.target, 0, ...order.splice(preview.source, 1));
  }

  function startDrag(slot: string, index: number) {
    if (drag.current) return;
    drag.current = { slot, source: index, target: index };
    setPreview(drag.current);
  }

  function moveDrag(dx: number, dy: number) {
    const current = drag.current;
    if (!current) return;

    // Hit-test from the handle's original position while the preview rearranges the cards.
    const x = (current.source % columns) * columnPitch + cardWidth - 1 - MOVE_CONTROL_SIZE / 2 + dx;
    const y = Math.floor(current.source / columns) * rowPitch + cardHeight / 2 - MOVE_CONTROL_SIZE + dy;
    const column = Math.floor((x + gap / 2) / columnPitch);
    const row = Math.floor((y + gap / 2) / rowPitch);
    const index = row * columns + column;
    const target = column >= 0 && column < columns && row >= 0 && index < rows.length
      ? index
      : current.source;
    if (current.target === target) return;
    drag.current = { ...current, target };
    setPreview(drag.current);
  }

  function finishDrag(commit: boolean) {
    const current = drag.current;
    drag.current = null;
    setPreview(null);
    if (commit && current && current.source !== current.target) {
      onMove(current.slot, current.target);
    }
  }

  return (
    <View style={{ gap }}>
      <Text style={{ ...typography.label, color: colors.secondaryText }}>{t('deck_rotation_move_hint')}</Text>
      <View
        onLayout={({ nativeEvent: { layout } }) => {
          if (layout.width === width) return;
          if (drag.current) finishDrag(false);
          setWidth(layout.width);
        }}
        style={{ height: width > 0 ? height : undefined }}
      >
        {width > 0 ? rows.map((card, index) => {
          // The responder stays mounted at the same DOM position throughout the preview.
          const position = order.indexOf(card.slot);
          const slot = rows[position].slot;
          return (
            <PitcherCard
              key={card.slot}
              {...card}
              slot={slot}
              withImages={withImages}
              style={{
                position: 'absolute',
                width: cardWidth,
                left: (position % columns) * columnPitch,
                top: Math.floor(position / columns) * rowPitch,
              }}
              disabled={preview !== null}
              dragging={preview?.slot === card.slot}
              onPress={() => onPress(card.slot)}
            >
              <View style={{ justifyContent: 'center' }}>
                <DragHandle
                  label={slot + ' ' + t('deck_rotation_move_label')}
                  onStart={() => startDrag(card.slot, index)}
                  onMove={moveDrag}
                  onFinish={finishDrag}
                />
                <StepButton
                  symbol="▲"
                  label={slot + ' ' + t('deck_batting_order_up')}
                  disabled={preview !== null || index === 0}
                  onPress={() => onMove(card.slot, index - 1)}
                />
                <StepButton
                  symbol="▼"
                  label={slot + ' ' + t('deck_batting_order_down')}
                  disabled={preview !== null || index === rows.length - 1}
                  onPress={() => onMove(card.slot, index + 1)}
                />
              </View>
            </PitcherCard>
          );
        }) : null}
      </View>
    </View>
  );
}
