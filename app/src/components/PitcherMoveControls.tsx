'use client';

import { useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { useAppTheme } from '../theme/useTheme';

export const MOVE_CONTROL_SIZE = 32;

export function pitcherCardGrid(width: number, gap: number) {
  const columns = width >= 740 ? 5 : width >= 370 ? 2 : 1;
  return { columns, cardWidth: (width - (columns - 1) * gap) / columns };
}

const webHandleStyle = { touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object;

export function DragHandle({
  label,
  onStart,
  onMove,
  onFinish,
}: {
  label: string;
  onStart: () => void;
  onMove: (dx: number, dy: number) => void;
  onFinish: (commit: boolean) => void;
}) {
  const { colors, typography } = useAppTheme();
  const latest = useRef({ onStart, onMove, onFinish });
  latest.current = { onStart, onMove, onFinish };
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => latest.current.onStart(),
    onPanResponderMove: (_, gesture) => latest.current.onMove(gesture.dx, gesture.dy),
    onPanResponderRelease: () => latest.current.onFinish(true),
    onPanResponderTerminate: () => latest.current.onFinish(false),
  }));

  return (
    <View
      {...responder.panHandlers}
      accessibilityLabel={label}
      style={[
        { width: MOVE_CONTROL_SIZE, height: MOVE_CONTROL_SIZE, justifyContent: 'center', alignItems: 'center' },
        webHandleStyle,
      ]}
    >
      <Text style={{ ...typography.card, color: colors.secondaryText }}>⠿</Text>
    </View>
  );
}

export function StepButton({
  symbol,
  label,
  disabled,
  onPress,
}: {
  symbol: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors, typography } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: MOVE_CONTROL_SIZE,
        height: MOVE_CONTROL_SIZE,
        justifyContent: 'center',
        alignItems: 'center',
        opacity: disabled ? 0.35 : pressed ? 0.75 : 1,
      })}
    >
      <Text style={{ ...typography.label, color: colors.secondaryText }}>{symbol}</Text>
    </Pressable>
  );
}
