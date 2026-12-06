'use client';

import type { ReactNode } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/useTheme';
import PlayerPortrait, { PORTRAIT_RATIO } from './PlayerPortrait';

/** 투수 카드 안 이미지의 폭. 5열일 때 가장 좁은 카드(약 138px)에도 들어가는 크기다. */
const PORTRAIT_WIDTH = 72;
const PORTRAIT_HEIGHT = PORTRAIT_WIDTH * PORTRAIT_RATIO;

/**
 * 투수 카드의 높이.
 *
 * 레인이 카드를 절대 좌표로 놓고 드래그 판정도 이 값으로 하므로 고정이어야 한다. 구역 안에
 * 이미지가 하나라도 있으면 모든 카드가 이미지 칸만큼 커진다 — 이미지가 없는 카드도 같은
 * 높이여야 줄이 맞는다.
 */
export function pitcherCardHeight(withImages: boolean) {
  return withImages ? 124 + PORTRAIT_HEIGHT : 120;
}

export type PitcherCardData = {
  slot: string;
  name: string;
  subtitle?: string;
  accent?: string;
  fill?: string;
  complete: boolean;
  imageUrl?: string | null;
};

export default function PitcherCard({
  slot,
  name,
  subtitle,
  accent,
  fill,
  complete,
  imageUrl,
  withImages = false,
  onPress,
  disabled,
  dragging,
  style,
  children,
}: PitcherCardData & {
  /** 구역이 이미지 모드인지. 켜지면 이미지가 없는 카드도 빈 칸을 두고 같은 높이를 쓴다. */
  withImages?: boolean;
  onPress: () => void;
  disabled?: boolean;
  dragging?: boolean;
  style: ViewStyle;
  children?: ReactNode;
}) {
  const { colors, typography, spacing, radius } = useAppTheme();
  return (
    <View style={[{
      height: pitcherCardHeight(withImages),
      flexDirection: 'row',
      borderRadius: radius.control,
      borderWidth: 1,
      borderColor: dragging ? colors.accentAction : accent ?? colors.outline,
      backgroundColor: fill ?? colors.surfaceVariant,
    }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[slot, name, subtitle].filter(Boolean).join(', ')}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: 0,
          gap: 4,
          padding: spacing.smd,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        {withImages ? (
          <PlayerPortrait
            uri={imageUrl}
            width={PORTRAIT_WIDTH}
            height={PORTRAIT_HEIGHT}
            label={slot}
            accent={accent}
          />
        ) : null}
        <Text style={{ ...typography.label, color: accent ?? colors.secondaryText }}>{slot}</Text>
        <Text numberOfLines={1} style={{ ...typography.card, color: complete ? colors.onSurface : colors.muted }}>
          {name}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ ...typography.label, color: colors.secondaryText }}>{subtitle}</Text>
        ) : null}
      </Pressable>
      {children}
    </View>
  );
}
