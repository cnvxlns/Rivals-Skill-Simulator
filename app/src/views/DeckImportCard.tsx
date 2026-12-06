'use client';

import { useState } from 'react';
import { Text, View } from 'react-native';
import { pickFile } from '../components/FilePicker';
import { InfoBanner, PrimaryActionButton } from '../components/ui';
import { apiErrorMessage, importDeckFile } from '../lib/api';
import { useTranslation } from '../lib/i18n';
import { useAppTheme } from '../theme/useTheme';
import { DeckImportResponse, DeckImportWarning, DeckSaveRequest, PositionTraining } from '../types';

const ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.json,application/json';

/**
 * 덱 파일을 올려 편집기를 채운다.
 *
 * 파일을 적용한 뒤 사용자가 저장 버튼을 눌러야 라인업이 저장된다.
 *
 * 포지션 훈련은 따로 물어본다. 덱 하나가 아니라 **구단 전체**에 걸리는 설정이라 다른 덱의
 * 점수까지 같이 움직인다. 자동으로 적용하면 무엇이 바뀌었는지 아무도 모른다.
 */
export default function DeckImportCard({
  onApply,
  onApplyTraining,
}: {
  onApply: (draft: DeckSaveRequest, warnings: DeckImportWarning[]) => void;
  onApplyTraining: (training: PositionTraining) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useAppTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DeckImportResponse | null>(null);
  const [choices, setChoices] = useState<DeckImportResponse[]>([]);

  const apply = (draft: DeckImportResponse) => {
    onApply(draft.deck, draft.warnings);
    setResult(draft);
    setChoices([]);
  };

  const upload = async () => {
    const picked = await pickFile(ACCEPT);
    if (!picked) return;
    setError(null);
    setResult(null);
    setChoices([]);
    setBusy(true);
    try {
      const response = await importDeckFile(picked.blob, picked.name);
      if (response.otherDecks?.length) {
        setChoices([response, ...response.otherDecks]);
      } else {
        apply(response);
      }
    } catch (err) {
      setError(apiErrorMessage(err) ?? t('deck_import_failed'));
    } finally {
      setBusy(false);
    }
  };

  const training = result?.positionTraining;
  // 포훈 안내는 따로 띄우므로 목록에서는 뺀다.
  const warnings = (result?.warnings ?? []).filter((w) => w.code !== 'POSITION_TRAINING_FOUND');

  return (
    <View style={{ gap: spacing.md }}>
      <Text accessibilityRole="header" style={{ ...typography.label, color: colors.secondaryText }}>
        {t('deck_import_title')}
      </Text>
      <PrimaryActionButton
        text={t('deck_import_button')}
        onPress={upload}
        loading={busy}
      />
      <Text style={{ ...typography.body, color: colors.secondaryText }}>
        {t('deck_import_hint')}
      </Text>

      {error ? <InfoBanner text={error} tone="error" /> : null}

      {choices.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ ...typography.label, color: colors.onSurface }}>
            {t('deck_import_choose')}
          </Text>
          {choices.map((choice, index) => (
            <PrimaryActionButton
              key={index}
              text={choice.deck.name ?? t('deck_import_unnamed').replace('{n}', String(index + 1))}
              onPress={() => apply(choice)}
            />
          ))}
        </View>
      ) : null}

      {result ? (
        <Text style={{ ...typography.label, color: colors.secondaryText }}>
          {t('deck_import_done').replace('{n}', String(result.deck.players.length))}
        </Text>
      ) : null}

      {training && Object.keys(training.slots).length ? (
        <View style={{ gap: spacing.sm }}>
          <InfoBanner text={t('deck_import_training_found')} />
          <PrimaryActionButton
            text={t('deck_import_training_apply')}
            onPress={() => onApplyTraining(training)}
          />
        </View>
      ) : null}

      {warnings.length ? (
        <View style={{ gap: spacing.xs }}>
          <Text style={{ ...typography.label, color: colors.onSurface }}>
            {t('deck_import_warnings').replace('{n}', String(warnings.length))}
          </Text>
          {warnings.map((warning, index) => (
            <Text
              key={`${warning.code}-${warning.cell ?? index}`}
              style={{ ...typography.label, color: colors.muted }}
            >
              {warning.cell || warning.slot ? `${warning.cell || warning.slot} · ` : ''}
              {warning.message}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
