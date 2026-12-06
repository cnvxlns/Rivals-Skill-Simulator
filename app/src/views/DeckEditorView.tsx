'use client';

import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  InfoBanner,
  LabeledDropdown,
  LinkAction,
  PrimaryActionButton,
  ScoreHero,
  SectionCard,
  SegmentedTabs,
  TextField,
} from '../components/ui';
import { cardTypeLabel } from '../lib/format';
import { downloadDeck } from '../lib/deckExport';
import { useTranslation } from '../lib/i18n';
import {
  benchTeamBuffSkillsFor,
  isBench,
  isPlayerComplete,
  unavailableSkills,
  useDeckEditor,
} from '../lib/useDeckEditor';
import { useAppTheme } from '../theme/useTheme';
import { useResponsive } from '../lib/useResponsive';
import {
  BENCH_SLOTS,
  CardVariant,
  DeckDetail,
  DeckPlayer,
  DeckRules,
  LINEUP_FIELD_POSITIONS,
  LINEUP_FIELD_POSITIONS_TALL,
  LINEUP_SLOTS,
  RelieverRole,
} from '../types';
import { validImageUrl } from '../lib/playerImage';
import PlayerPortrait, { PORTRAIT_RATIO } from '../components/PlayerPortrait';
import BaseballField, { fieldRatio } from '../components/BaseballField';
import BattingOrderLane from '../components/BattingOrderLane';
import BullpenRoleLane from '../components/BullpenRoleLane';
import StarterRotationLane from '../components/StarterRotationLane';
import DeckPlayerRankingSection from './DeckPlayerRankingSection';
import DeckImportCard from './DeckImportCard';
import DeckPlayerEditor from './DeckPlayerEditor';
import DeckScoreTierSection from './DeckScoreTierSection';
import DeckTeamBuffCard from './DeckTeamBuffCard';
import DeckTrainingEditor from './DeckTrainingEditor';
import { fetchDeckRules } from '../lib/api';
import { useAuth } from '../lib/auth';
import { usePositionTraining } from '../lib/usePositionTraining';
import { lineupCalculatorInput, type LineupCalculatorInput } from '../lib/lineupCalculatorInput';

/** 변형이 있으면 등급 뒤에 붙여 보여 준다. 예: Signature Black · WBC */
const cardLabel = (player: DeckPlayer) => {
  const grade = cardTypeLabel(String(player.cardGrade));
  const variant = player.cardVariant;
  return !variant || variant === CardVariant.NONE ? grade : `${grade} · ${variant}`;
};

/**
 * 야구장 위 칩의 크기.
 *
 * 높이를 고정해야 좌표의 정중앙에 놓을 수 있고, 줄 수가 선수마다 달라져 높이가 들쭉날쭉해
 * 이웃 칩과 겹치는 일도 없다. 그래서 야구장 칩만 두 줄로 고정하고 카드 등급은 글자 대신
 * 색으로 알린다. 폭은 칸을 재서 3열이 들어가게 맞추되 아래 범위를 벗어나지 않는다.
 */
function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

const FIELD_CHIP_HEIGHT = 66;
const FIELD_CHIP_MIN_WIDTH = 76;
const FIELD_CHIP_MAX_WIDTH = 112;

/**
 * 야구장과 타순을 한 행에 두기 시작하는 폭.
 *
 * 야구장은 620px에서 칩이 겹치지 않는다. 좌우 여백 48x2와 가운데 간격을 빼고도 한 칸이
 * 620을 넘겨야 하므로 표를 좌우로 나누는 기준(1000)보다 높게 잡는다.
 * 그 아래에서는 세로로 떨어진다.
 */
const LINEUP_SPLIT = 1360;

/**
 * 세로로 쌓였을 때 야구장 칸의 최소 높이.
 *
 * 아홉 칩이 다섯 줄로 서므로 줄 간격이 칩 높이(66)보다 좁아지면 서로 가린다. 폭이 좁아도
 * 이 높이는 확보한다. 나란히 놓일 때는 타순 칸 높이에 맞춰 늘어나므로 쓰이지 않는다.
 */
const FIELD_MIN_HEIGHT = 520;

/**
 * 선수 이미지가 들어갈 때의 야구장 칩.
 *
 * 주전 중 한 명이라도 이미지가 있으면 아홉 칩이 모두 이 크기가 된다. 이미지가 없는 칩도
 * 같은 높이여야 줄이 맞는다. 폭은 CF와 좌·우익수가 가로로 겹치지 않게 3.6열 기준으로 잡는다.
 */
const FIELD_PORTRAIT_CHIP_MIN_WIDTH = 68;
const FIELD_PORTRAIT_CHIP_MAX_WIDTH = 96;
const FIELD_PORTRAIT_CHIP_PADDING = 4;
/** 이미지 아래 두 줄(26 + 26)과 간격, 위아래 여백, 테두리. */
const FIELD_PORTRAIT_CHIP_TEXT = 66;
/**
 * 이미지 칩일 때 야구장 높이는 칩 높이의 이 배수다.
 * LINEUP_FIELD_POSITIONS_TALL의 줄 간격(칸 높이의 23%)이 칩 하나보다 넓어지는 값이다.
 */
const FIELD_PORTRAIT_ROWS = 4.6;

const fieldChipSize = (fieldWidth: number, withImages: boolean) => {
  if (!withImages) {
    return {
      width: clamp(fieldWidth / 3.3, FIELD_CHIP_MIN_WIDTH, FIELD_CHIP_MAX_WIDTH),
      height: FIELD_CHIP_HEIGHT,
      imageWidth: 0,
    };
  }
  const width = clamp(fieldWidth / 3.6, FIELD_PORTRAIT_CHIP_MIN_WIDTH, FIELD_PORTRAIT_CHIP_MAX_WIDTH);
  const imageWidth = width - 2 - FIELD_PORTRAIT_CHIP_PADDING * 2;
  return { width, height: Math.round(imageWidth * PORTRAIT_RATIO) + FIELD_PORTRAIT_CHIP_TEXT, imageWidth };
};

const PART_LABEL_KEYS = {
  LINEUP: 'deck_section_lineup',
  BENCH: 'deck_section_bench',
  ROTATION: 'deck_section_rotation',
  BULLPEN: 'deck_section_bullpen',
} as const;

const BUFF_FAMILY_LABEL_KEYS = {
  HOF: 'deck_buff_family_hof',
  SIGNATURE: 'deck_buff_family_signature',
  MOMENT: 'deck_buff_family_moment',
  LIVE: 'deck_buff_family_live',
  SEASON: 'deck_buff_family_season',
} as const;

/**
 * 26칸 로스터 편집기.
 *
 * 자리를 누르면 바텀시트로 선수 편집기가 열린다. 기존 LabeledDropdown이 이미 같은
 * 방식이라 화면 감각이 이어진다.
 */
export default function DeckEditorView({
  active,
  initial,
  onDone,
  onDelete,
  onOpenCalculator,
}: {
  active: boolean;
  initial?: DeckDetail;
  onDone: () => void;
  onDelete?: (id: number) => void;
  onOpenCalculator: (input: LineupCalculatorInput) => void;
}) {
  const { t } = useTranslation();
  const { colors, typography, spacing, radius, cardGradeColor } = useAppTheme();
  const { width } = useResponsive();
  const sideBySide = width >= LINEUP_SPLIT;
  const { user } = useAuth();
  // 포지션 훈련은 덱이 아니라 구단에 붙는다. 덱 편집과 따로 읽고 쓰되 채점에는 함께 싣는다.
  const training = usePositionTraining(!!user);
  const editor = useDeckEditor(initial, training.training);
  const score = editor.currentScore;
  const rankedPlayers = (score?.players ?? [])
    .filter(({ slot }) => !isBench(slot) && editor.allSlots.includes(slot))
    .sort((a, b) => b.score - a.score);
  const rankBySlot = new Map(rankedPlayers.map(({ slot }, index) => [slot, index + 1]));
  const playerSubtitle = (player: DeckPlayer, showCardGrade: boolean) => {
    const rank = rankBySlot.get(player.slot);
    const pieces = [];
    if (showCardGrade) pieces.push(cardLabel(player));
    if (rank != null) pieces.push(`${rank}${t('deck_rank_suffix')}`);
    return pieces.join(' · ') || undefined;
  };
  // 덱 스코어 사다리와 카드별 성장 상한. 상수라 한 번만 받아 둔다.
  const [rules, setRules] = useState<DeckRules | null>(null);
  useEffect(() => {
    let alive = true;
    fetchDeckRules()
      .then((result) => {
        if (alive) setRules(result);
      })
      // 규칙을 못 받아도 편집은 된다. 덱 스코어 섹션만 비어 보인다.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const [section, setSection] = useState<'SCORE' | 'EDIT'>('SCORE');
  const [editing, setEditing] = useState<string | null>(null);
  const selectedPlayer = editing ? editor.players[editing] : undefined;
  const [playerPanel, setPlayerPanel] = useState<'PLAYER' | 'TRAINING'>('PLAYER');
  const openPlayer = (slot: string) => {
    setPlayerPanel('PLAYER');
    setEditing(slot);
  };
  const [starterConversionSlot, setStarterConversionSlot] = useState('');
  // 야구장 칸의 실제 크기. 칩을 픽셀로 놓아야 가장자리에서 칸 밖으로 삐져나가지 않는다.
  const [fieldBox, setFieldBox] = useState({ width: 0, height: 0 });

  const save = async () => {
    const saved = await editor.save(initial?.id);
    if (saved) onDone();
  };

  /**
   * 채워진 자리의 색. 카드 등급마다 다르다.
   *
   * 예전에는 완료 여부만 한 가지 초록으로 알렸다. 스물여섯 자리를 훑을 때 정작 궁금한
   * 것은 "채웠나"가 아니라 "무슨 카드인가"라서 등급을 색으로 옮긴다. 아직 덜 채운 자리는
   * 색을 주지 않아 회색으로 남는다.
   */
  const chipAccent = (player: DeckPlayer | undefined) => {
    // 이 카드에 못 쓰는 스킬이 남아 있으면 등급색보다 그 사실이 급하다.
    if (unavailableSkills(player).length > 0) return { hex: colors.error, soft: 'transparent' };
    return isPlayerComplete(player) ? cardGradeColor(String(player!.cardGrade)) : null;
  };

  // 구역마다 이미지가 하나라도 있으면 그 구역의 카드가 모두 이미지 칸을 가진 큰 카드가 된다.
  // 하나도 없으면 예전 크기 그대로라, 이미지를 쓰지 않는 라인업은 배치가 달라지지 않는다.
  const anyImage = (slots: readonly string[]) =>
    slots.some((slot) => validImageUrl(editor.players[slot]?.imageUrl) != null);
  const fieldImages = anyImage(LINEUP_SLOTS);
  const benchImages = anyImage(BENCH_SLOTS);
  const pitcherImages = anyImage(editor.pitcherSlots);

  const slotChip = (slot: string) => {
    const player = editor.players[slot];
    const done = isPlayerComplete(player);
    const accent = chipAccent(player);
    const benchBuffs = player && isBench(slot)
      ? benchTeamBuffSkillsFor(rules, player).flatMap((skill) => {
          const selection = player.skills.find(({ skillId }) => skillId === skill.skillId);
          return selection ? [{ name: skill.name, level: skill.levelLabels[selection.level - 1] }] : [];
        })
      : [];
    return (
      <Pressable
        key={slot}
        onPress={() => openPlayer(slot)}
        style={({ pressed }) => ({
          flexGrow: 1,
          // 이미지가 옆에 붙으면 글자 칸이 그만큼 줄어든다. 줄바꿈 기준 폭을 넓혀 보전한다.
          flexBasis: benchImages ? 240 : 150,
          flexDirection: benchImages ? 'row' : 'column',
          padding: spacing.smd,
          borderRadius: radius.control,
          backgroundColor: accent ? accent.soft : colors.surfaceVariant,
          borderWidth: 1,
          borderColor: accent ? accent.hex : colors.outline,
          opacity: pressed ? 0.75 : 1,
          gap: benchImages ? spacing.smd : 4,
        })}
      >
        {benchImages ? (
          <PlayerPortrait
            uri={player?.imageUrl}
            width={72}
            height={72 * PORTRAIT_RATIO}
            label={slot}
            accent={accent?.hex}
          />
        ) : null}
        <View style={benchImages ? { flex: 1, minWidth: 0, gap: 4 } : { gap: 4 }}>
        <Text style={{ ...typography.label, color: accent ? accent.hex : colors.secondaryText }}>
          {slot}
          {player?.battingOrder ? `  ${player.battingOrder}번` : ''}
        </Text>
        <Text style={{ ...typography.card, color: done ? colors.onSurface : colors.muted }} numberOfLines={1}>
          {player?.playerName?.trim() || (done ? cardLabel(player) : t('deck_slot_empty'))}
        </Text>
        {player?.playerName?.trim() && done ? (
          <Text style={{ ...typography.label, color: colors.secondaryText }} numberOfLines={1}>
            {cardLabel(player)}
          </Text>
        ) : null}
        {benchBuffs.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {benchBuffs.map(({ name, level }) => (
              <Text key={name} style={{
                ...typography.caption,
                color: colors.onSurface,
                backgroundColor: colors.surfaceVariant,
                borderRadius: radius.pill,
                paddingHorizontal: spacing.xs,
              }}>
                {[name, level].filter(Boolean).join(' ')}
              </Text>
            ))}
          </View>
        ) : null}
        </View>
      </Pressable>
    );
  };

  /**
   * 야구장 위에 놓는 칩. 크기가 고정이라 좌표의 정중앙에 놓인다.
   *
   * 목록 칩과 달리 두 줄만 쓴다. 세 줄짜리와 두 줄짜리가 섞이면 높이가 달라져 아래 줄
   * 칩을 가린다. 빠진 등급 이름은 테두리 색이 대신한다.
   */
  const fieldChip = (slot: string, chip: ReturnType<typeof fieldChipSize>) => {
    const player = editor.players[slot];
    const done = isPlayerComplete(player);
    const accent = chipAccent(player);
    return (
      <Pressable
        onPress={() => openPlayer(slot)}
        style={({ pressed }) => ({
          width: chip.width,
          height: chip.height,
          justifyContent: 'center',
          paddingHorizontal: fieldImages ? FIELD_PORTRAIT_CHIP_PADDING : spacing.xs,
          borderRadius: radius.control,
          // 잔디 위에 얹히므로 배경은 불투명하게 둔다. 반투명이면 글자가 그림에 묻힌다.
          backgroundColor: colors.surfaceVariant,
          borderWidth: 1,
          borderColor: accent ? accent.hex : colors.outline,
          opacity: pressed ? 0.75 : 1,
          gap: 2,
        })}
      >
        {fieldImages ? (
          <PlayerPortrait
            uri={player?.imageUrl}
            width={chip.imageWidth}
            height={Math.round(chip.imageWidth * PORTRAIT_RATIO)}
            label={slot}
            accent={accent?.hex}
          />
        ) : null}
        <Text
          style={{ ...typography.caption, color: accent ? accent.hex : colors.secondaryText }}
          numberOfLines={1}
        >
          {slot}
          {player?.battingOrder ? ` · ${player.battingOrder}${t('deck_batting_order_suffix')}` : ''}
        </Text>
        <Text
          style={{ ...typography.label, color: done ? colors.onSurface : colors.muted }}
          numberOfLines={1}
        >
          {player?.playerName?.trim() || (done ? cardLabel(player) : t('deck_slot_empty'))}
        </Text>
      </Pressable>
    );
  };

  // 칩 크기는 잰 칸 폭에서 나온다. 아직 재기 전(폭 0)에는 가장 작은 칩으로 높이를 잡아 둔다.
  const fieldChipBox = fieldChipSize(fieldBox.width, fieldImages);
  const fieldTallHeight = Math.ceil(fieldChipBox.height * FIELD_PORTRAIT_ROWS);

  const renderSlotSection = (titleKey: keyof typeof PART_LABEL_KEYS, slots: readonly string[]) => (
    <SectionCard title={t(PART_LABEL_KEYS[titleKey])}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {slots.map((slot) => slotChip(slot))}
      </View>
    </SectionCard>
  );

  const starterSlots = editor.pitcherSlots.filter((s) => s.startsWith('SP'));
  const conversionSlots = editor.starterCount > 5
    ? starterSlots
    : editor.pitcherSlots.filter((slot) => slot.startsWith('RP'));
  const closerSlots = editor.pitcherSlots.filter((s) => s.startsWith('CP'));
  const pitcherCardData = (slot: string) => {
    const player = editor.players[slot];
    const done = isPlayerComplete(player);
    const accent = chipAccent(player);
    const name = player?.playerName?.trim();
    const hasScore = rankBySlot.has(slot);
    return {
      slot,
      name: name || (done || hasScore ? cardLabel(player) : t('deck_slot_empty')),
      subtitle: playerSubtitle(player, !!name && (done || hasScore)),
      accent: accent?.hex,
      fill: accent?.soft,
      complete: done,
      imageUrl: player?.imageUrl,
    };
  };
  const relieverRows = editor.pitcherSlots.filter((slot) => slot.startsWith('RP')).map((slot) => ({
    ...pitcherCardData(slot),
    role: editor.players[slot]?.relieverRole ?? RelieverRole.LONG,
  }));
  return (
    <View style={{ gap: spacing.lg }}>
      <SectionCard
        title={initial ? editor.name || initial.name : t('deck_btn_new')}
        right={<LinkAction text={t('deck_btn_back')} onPress={onDone} />}
      >
        <SegmentedTabs
          tabs={[
            { key: 'SCORE', label: t('deck_section_scores') },
            { key: 'EDIT', label: t('deck_section_edit') },
          ]}
          selected={section}
          onSelect={setSection}
        />
      </SectionCard>

      {initial && Platform.OS === 'web' ? (
        <SectionCard title={t('deck_export_title')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <LinkAction text={t('deck_export_json')} onPress={() => downloadDeck(initial, 'json')} />
            <LinkAction text={t('deck_export_csv')} onPress={() => downloadDeck(initial, 'csv')} />
          </View>
        </SectionCard>
      ) : null}

      <View style={{ display: section === 'EDIT' ? 'flex' : 'none', gap: spacing.lg }}>
        <SectionCard>
          <View style={{
            flexDirection: width >= 720 ? 'row' : 'column',
            gap: spacing.lg,
            alignItems: width >= 720 ? 'flex-start' : 'stretch',
          }}>
            <View style={width >= 720 ? { flex: 1, minWidth: 0 } : undefined}>
              <TextField
                label={t('deck_label_name')}
                value={editor.name}
                onChangeText={editor.setName}
                placeholder={t('deck_placeholder_name')}
                editable={!editor.saving}
              />
            </View>
            <View style={width >= 720 ? { flex: 1, minWidth: 0 } : undefined}>
              <DeckImportCard onApply={editor.applyImport} onApplyTraining={training.mergeSlots} />
            </View>
          </View>
        </SectionCard>

        {/*
          넓은 화면에서는 야구장과 타순을 한 행에 둔다. 같은 상태를 두 방식으로 보는 것이라
          나란히 놓여야 서로 맞물리는 게 보인다. 좁으면 세로로 떨어진다.
        */}
        <View
          style={
            sideBySide
              // stretch라서 두 카드의 높이가 늘 같다. 야구장이 남는 높이를 채우므로
              // 예전처럼 한쪽만 짧아 밑이 비지 않는다.
              ? { flexDirection: 'row', gap: spacing.md, alignItems: 'stretch' }
              : { gap: spacing.md }
          }
        >
        <SectionCard title={t(PART_LABEL_KEYS.LINEUP)} style={sideBySide ? { flex: 1, minWidth: 0 } : undefined}>
          {/*
            야구장을 그리고 그 위 실제 수비 위치에 선수를 얹는다. 그림이 칸을 정확히 채우고
            칩도 같은 상자를 기준으로 놓이므로 칸의 비율이 달라져도 어긋나지 않는다.
          */}
          <View
            onLayout={(event) => {
              const { width: w, height: h } = event.nativeEvent.layout;
              setFieldBox((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
            }}
            style={
              sideBySide
                // 타순 칸이 정한 높이를 그대로 받아 채운다.
                ? { width: '100%', flex: 1, minHeight: fieldImages ? fieldTallHeight : 360 }
                : {
                    width: '100%',
                    maxWidth: 620,
                    alignSelf: 'center',
                    minHeight: fieldImages ? fieldTallHeight : FIELD_MIN_HEIGHT,
                  }
            }
          >
            <View style={StyleSheet.absoluteFill}>
              <BaseballField />
            </View>
            {fieldBox.width > 0
              ? Object.entries(fieldImages ? LINEUP_FIELD_POSITIONS_TALL : LINEUP_FIELD_POSITIONS).map(([slot, pos]) => {
                  const ratio = fieldRatio(pos);
                  // 가장자리 자리(3루수·지명타자)는 중앙 정렬만 하면 칸 밖으로 나간다. 잘라 넣는다.
                  const left = clamp(
                    ratio.x * fieldBox.width - fieldChipBox.width / 2,
                    0,
                    Math.max(0, fieldBox.width - fieldChipBox.width),
                  );
                  const top = clamp(
                    ratio.y * fieldBox.height - fieldChipBox.height / 2,
                    0,
                    Math.max(0, fieldBox.height - fieldChipBox.height),
                  );
                  return (
                    <View key={slot} style={{ position: 'absolute', left, top }}>
                      {fieldChip(slot, fieldChipBox)}
                    </View>
                  );
                })
              : null}
          </View>
        </SectionCard>

        {/*
          타순은 야구장과 따로 둔다. 칩 위치는 수비 포지션이라 끌어 옮겨도 타순이 되지 않는다.
        */}
        <SectionCard title={t('deck_batting_order_title')} style={sideBySide ? { flex: 1, minWidth: 0 } : undefined}>
          <BattingOrderLane
            rows={editor.lineupByBattingOrder.map((slot) => {
              const player = editor.players[slot];
              const done = isPlayerComplete(player);
              const hasScore = rankBySlot.has(slot);
              const name = player?.playerName?.trim();
              return {
                slot,
                title: name || (done || hasScore ? cardLabel(player) : t('deck_slot_empty')),
                subtitle: playerSubtitle(player, !!name && (done || hasScore)),
                done,
                accent: chipAccent(player)?.hex,
                imageUrl: player?.imageUrl,
              };
            })}
            withImages={fieldImages}
            onMove={editor.moveBattingOrder}
            onPress={openPlayer}
          />
        </SectionCard>
        </View>

        {renderSlotSection('BENCH', BENCH_SLOTS)}

        {editor.needsStarterConversion ? (
          <SectionCard title={t('deck_legacy_starter_conversion_title')}>
            <View style={{ gap: spacing.md }}>
              <InfoBanner text={t('deck_legacy_starter_conversion_hint')} tone="warn" />
              <LabeledDropdown
                label={t(editor.starterCount > 5 ? 'deck_convert_starter_to_bullpen' : 'deck_convert_bullpen_to_starter')}
                selected={starterConversionSlot}
                options={conversionSlots}
                optionLabel={(slot) => slot}
                onSelect={(slot) => {
                  setStarterConversionSlot(slot);
                  editor.convertStarter(slot, RelieverRole.LONG);
                }}
              />
            </View>
          </SectionCard>
        ) : null}

        <SectionCard title={t(PART_LABEL_KEYS.ROTATION)}>
          <StarterRotationLane
            rows={starterSlots.map(pitcherCardData)}
            withImages={pitcherImages}
            onMove={editor.moveStarter}
            onPress={openPlayer}
          />
        </SectionCard>

        <SectionCard title={t(PART_LABEL_KEYS.BULLPEN)}>
          <BullpenRoleLane
            rows={relieverRows}
            closers={closerSlots.map(pitcherCardData)}
            withImages={pitcherImages}
            winTactic={editor.winTactic}
            chaseTactic={editor.chaseTactic}
            onWinTacticChange={editor.setWinTactic}
            onChaseTacticChange={editor.setChaseTactic}
            onMove={editor.moveReliever}
            onPress={openPlayer}
          />
        </SectionCard>

        <DeckScoreTierSection
          ladder="TEAM"
          rules={rules}
          chosen={editor.coordination}
          onChoose={editor.chooseTier}
          onClear={editor.clearTier}
        />
        <DeckScoreTierSection
          ladder="SPECIAL"
          rules={rules}
          chosen={editor.coordination}
          onChoose={editor.chooseTier}
          onClear={editor.clearTier}
        />

        <SectionCard>
          <View style={{ gap: spacing.md }}>
            {/* 어느 자리가 왜 막혔는지 먼저 알려 준다. 저장을 눌러야 서버 오류로 아는 것보다 빠르다. */}
            {editor.brokenSlots.length > 0 ? (
              <InfoBanner
                text={`${editor.brokenSlots.join(', ')}: ${t('skill_unavailable')}`}
                tone="error"
              />
            ) : null}
            {editor.error ? <InfoBanner text={editor.error} tone="error" /> : null}
            <PrimaryActionButton
              text={t('deck_btn_save')}
              onPress={save}
              enabled={editor.canSave}
              loading={editor.saving}
            />
            {initial && onDelete ? (
              <LinkAction text={t('deck_btn_delete')} onPress={() => onDelete(initial.id)} />
            ) : null}
          </View>
        </SectionCard>
      </View>

      {section === 'SCORE' ? (
        <>
          <View style={{
            flexDirection: width >= 1000 ? 'row' : 'column',
            alignItems: width >= 1000 ? 'flex-start' : 'stretch',
            gap: spacing.lg,
          }}>
            <SectionCard
              title={t('deck_score_title')}
              style={width >= 1000 ? { flex: 1, minWidth: 0 } : undefined}
            >
              {score ? (
                <ScoreHero
                  label={t(editor.isComplete ? 'deck_score_title' : 'deck_score_partial')}
                  value={score.total}
                />
              ) : editor.scoring ? (
                <Text style={{ ...typography.body, color: colors.secondaryText }}>
                  {t('score_calculating')}
                </Text>
              ) : editor.scoreError ? (
                <InfoBanner text={editor.scoreError} tone="error" />
              ) : !editor.isRosterValid ? (
                <PrimaryActionButton text={t('deck_btn_fill_roster')} onPress={() => setSection('EDIT')} />
              ) : null}
              {score ? (
                <Text style={{ ...typography.body, color: colors.secondaryText }}>
                  {rankedPlayers.length}{t('deck_scored_players_suffix')}
                </Text>
              ) : null}
            </SectionCard>
            <View style={width >= 1000 ? { flex: 2, minWidth: 0 } : undefined}>
              <DeckPlayerRankingSection
                players={rankedPlayers}
                onPress={(slot) => {
                  setSection('EDIT');
                  openPlayer(slot);
                }}
              />
            </View>
          </View>
          {score ? (
            <SectionCard title={t('deck_score_details')}>
              <View style={{ gap: spacing.xs }}>
                {score.parts.map((part) => (
                  <View
                    key={part.part}
                    style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                  >
                    <Text style={{ ...typography.body, color: colors.secondaryText }}>
                      {t(PART_LABEL_KEYS[part.part as keyof typeof PART_LABEL_KEYS] ?? 'deck_score_title')}
                    </Text>
                    <Text
                      style={{
                        ...typography.body,
                        color: part.weight === 0 ? colors.muted : colors.onSurface,
                      }}
                    >
                      {part.average.toFixed(2)} × 10 × {part.weight} = {part.weighted.toFixed(2)}
                    </Text>
                  </View>
                ))}
                <Text style={{ ...typography.caption, color: colors.muted }}>
                  {t('deck_bench_excluded')}
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ ...typography.body, color: colors.secondaryText }}>
                    {t('deck_score_stat')} · {t('deck_score_skill')}
                  </Text>
                  <Text style={{ ...typography.body, color: colors.onSurface }}>
                    {score.statTotal.toFixed(2)} · {score.skillTotal.toFixed(2)}
                  </Text>
                </View>
              </View>

              {/*
                컬렉션 버프. 점수에는 이미 반영돼 있지만 대개 총점을 움직이지 않는다.
                스탯 비례 스킬이 16종뿐이고 그마저 floor에 걸려서다. 그래서 얼마가
                걸렸는지 따로 보여 준다.
              */}
              <View style={{ gap: spacing.xs }}>
                <Text style={{ ...typography.label, color: colors.secondaryText }}>
                  {t('deck_buff_title')}
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ ...typography.body, color: colors.secondaryText }}>
                    {t('deck_buff_summary')}
                  </Text>
                  <Text style={{ ...typography.body, color: colors.accentValue }}>
                    {t('deck_buff_batter')} +{score.collectionBuff.batterBonus}
                    {'  '}
                    {t('deck_buff_pitcher')} +{score.collectionBuff.pitcherBonus}
                  </Text>
                </View>
                {score.collectionBuff.families
                  .filter((family) => family.count > 0)
                  .map((family) => (
                    <View
                      key={family.family}
                      style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                    >
                      <Text style={{ ...typography.caption, color: colors.secondaryText }}>
                        {t(BUFF_FAMILY_LABEL_KEYS[family.family])} {family.count}
                        {t('deck_buff_count_suffix')}
                      </Text>
                      <Text style={{ ...typography.caption, color: colors.secondaryText }}>
                        {t('deck_buff_batter')} +{family.batterBonus} · {t('deck_buff_pitcher')} +
                        {family.pitcherBonus}
                      </Text>
                    </View>
                  ))}
              </View>
            </SectionCard>
          ) : null}
          <DeckTeamBuffCard buffs={score?.teamBuffs ?? []} />
        </>
      ) : null}

      <Modal visible={active && !!editing} animationType="slide" transparent onRequestClose={() => setEditing(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(7,8,11,0.88)', justifyContent: 'flex-end' }}>
          <View
            style={{
              maxHeight: '88%',
              backgroundColor: colors.background,
              borderTopLeftRadius: radius.shell,
              borderTopRightRadius: radius.shell,
              padding: spacing.lg,
            }}
          >
            <View style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: editing && !isBench(editing) ? 'space-between' : 'flex-end',
              alignItems: 'center',
              gap: spacing.sm,
              marginBottom: spacing.sm,
            }}>
              {editing && !isBench(editing) ? (
                <SegmentedTabs
                  tabs={[
                    { key: 'PLAYER', label: t('deck_player_title') },
                    { key: 'TRAINING', label: t('deck_training_title') },
                  ]}
                  selected={playerPanel}
                  onSelect={setPlayerPanel}
                />
              ) : null}
              {selectedPlayer ? (
                <LinkAction
                  text={t('deck_open_calculator')}
                  onPress={() => {
                    const playerScore = score?.players.find(({ slot }) => slot === selectedPlayer.slot);
                    onOpenCalculator(lineupCalculatorInput(selectedPlayer, training.training, playerScore));
                  }}
                />
              ) : null}
              <LinkAction text={t('btn_close')} onPress={() => setEditing(null)} />
            </View>
            <ScrollView key={playerPanel}>
              {editing && editor.players[editing] ? (
                playerPanel === 'TRAINING' && !isBench(editing) ? (
                  <DeckTrainingEditor key={editing} slot={editing} state={training} signedIn={!!user} />
                ) : (
                  <DeckPlayerEditor
                    slot={editing}
                    player={editor.players[editing]}
                    slots={editor.allSlots}
                    rules={rules}
                    onChange={(patch) => editor.updatePlayer(editing, patch)}
                    onChangeBattingOrder={(order) => editor.moveBattingOrder(editing, order)}
                  />
                )
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
