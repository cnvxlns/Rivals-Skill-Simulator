'use client';

import { useState } from 'react';
import { Text, View } from 'react-native';
import { validImageUrl } from '../lib/playerImage';
import { useAppTheme } from '../theme/useTheme';

/** 세로형 선수 이미지의 가로:세로 비율(3:4). */
export const PORTRAIT_RATIO = 4 / 3;

/**
 * 선수 이미지. 사용자가 붙여 넣은 외부 링크를 그대로 불러온다.
 *
 * 이 앱은 웹 전용이라 `<img>`를 직접 쓴다. expo-image(v57)에는 referrerpolicy를 줄 길이
 * 문서에 없는데, 남의 사이트 이미지를 불러올 때는 Referer를 숨겨야 핫링크 차단에 덜 걸린다.
 *
 * 링크가 없거나 불러오지 못하면 자리 이름을 적은 빈 칸을 보여 준다. 크기가 고정이라
 * 이미지가 있든 없든 카드 배치가 달라지지 않는다.
 */
export default function PlayerPortrait({
  uri,
  width,
  height,
  label,
  accent,
}: {
  uri?: string | null;
  width: number;
  height: number;
  /** 이미지가 없을 때 대신 적는 글자. 보통 자리 이름이다. */
  label: string;
  accent?: string;
}) {
  const { colors, typography, radius } = useAppTheme();
  const url = validImageUrl(uri);
  // 실패한 주소를 기억한다. 링크를 고치면 주소가 달라지므로 다시 시도한다.
  const [failed, setFailed] = useState<string | null>(null);
  const show = url != null && failed !== url;

  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius.control - 4,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface,
        borderWidth: show ? 0 : 1,
        borderColor: colors.outline,
      }}
    >
      {show ? (
        <img
          src={url}
          alt={label}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setFailed(url)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', display: 'block' }}
        />
      ) : (
        <Text
          numberOfLines={1}
          style={{ ...typography.caption, color: accent ?? colors.mutedFaint }}
        >
          {label}
        </Text>
      )}
    </View>
  );
}
