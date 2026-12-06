// 프론트엔드에서 사용하는 점수 관련 타입 정의와 열거형 모음

/**
 * 카드 등급. 낮은 것부터 높은 순이며 이 순서가 곧 서열이다.
 *
 * season = live < impact < prime < moment < signature < signature black < hof.
 * 서열이 낮을수록 상대등급우세 조건이 자주 발동해 관련 스킬의 점수가 올라간다.
 * SUPREME_MOMENT는 실제 위치가 확인되지 않아 모먼트와 시그니처 사이에 둔다.
 */
export enum CardGrade {
  SEASON = 'SEASON',
  LIVE = 'LIVE',
  IMPACT = 'IMPACT',
  PRIME = 'PRIME',
  MOMENT = 'MOMENT',
  SUPREME_MOMENT = 'SUPREME_MOMENT',
  SIGNATURE = 'SIGNATURE',
  SIGNATURE_BLACK = 'SIGNATURE_BLACK',
  HOF = 'HOF',
}

/** 낮은 등급부터. 드롭다운 순서로 쓴다. */
export const CARD_GRADES_LOW_TO_HIGH: CardGrade[] = [
  CardGrade.SEASON,
  CardGrade.LIVE,
  CardGrade.IMPACT,
  CardGrade.PRIME,
  CardGrade.MOMENT,
  CardGrade.SUPREME_MOMENT,
  CardGrade.SIGNATURE,
  CardGrade.SIGNATURE_BLACK,
  CardGrade.HOF,
];

/**
 * 카드 변형. 서열을 바꾸지 않으므로 등급과 별개 축이다.
 *
 * WBC만 스킬 풀을 넓히고, FA는 지금은 이름뿐이다.
 */
export enum CardVariant {
  NONE = 'NONE',
  FA = 'FA',
  WBC = 'WBC',
}

/** FA·WBC를 가질 수 있는 등급. 나머지는 기본형만 존재한다. */
export const VARIANT_CAPABLE_GRADES: CardGrade[] = [
  CardGrade.PRIME,
  CardGrade.SIGNATURE,
  CardGrade.SIGNATURE_BLACK,
];

export const variantsFor = (grade: CardGrade): CardVariant[] =>
  VARIANT_CAPABLE_GRADES.includes(grade)
    ? [CardVariant.NONE, CardVariant.FA, CardVariant.WBC]
    : [CardVariant.NONE];

export enum Position {
  PITCHER = 'PITCHER',
  BATTER = 'BATTER',
}

export type SubPosition =
  | 'ALL'
  | 'SP'
  | 'RP'
  | 'CP'
  | 'C'
  | '1B'
  | '2B'
  | '3B'
  | 'SS'
  | 'LF'
  | 'CF'
  | 'RF'
  | 'DH';

export type ScoreSkillOption = {
  skillId: string;
  cardType: string;
  position: string;
  name: string;
  description?: string | null;
  maxLevel: number;
  levelLabels: string[];
};

export type ScoreSelection = {
  skillId: string;
  level: number;
};

export enum Handedness {
  LEFT = 'LEFT',
  RIGHT = 'RIGHT',
  SWITCH = 'SWITCH',
}

/**
 * 포지션 훈련(포훈)이 자리에 붙여 준 스킬 레벨 보너스 한 건.
 *
 * 게임은 레벨 6·12·20에서 하나씩, 자리마다 최대 셋을 준다. 오르는 폭은 1 아니면 2다.
 * 아이언~골드 티어 스킬에만 붙고, 모먼트 전용·HOF 티어에는 붙지 않는다.
 */
export type SkillLevelBonus = {
  skillId: string;
  bonus: number;
};

export type ScoreRequest = {
  cardGrade: CardGrade | string;
  cardVariant?: CardVariant | string;
  position: Position | SubPosition | string;
  selections: ScoreSelection[];
  battingOrder?: number | null;
  pitcherSlot?: number | null;
  userStats?: Record<string, number>;
  /**
   * 카드 고유 능력치. 육성·구단 관리를 뺀 값이라 userStats와 다르다.
   *
   * "기본 주루+수비 합이 155 이상인 경우"처럼 카드가 타고난 값에 임계를 거는 스킬에만
   * 쓴다. 비워 두면 서버가 표본 확률로 채점한다.
   */
  baseStats?: Record<string, number>;
  throwHand?: Handedness;
  batHand?: Handedness;
  /**
   * 포지션 훈련 보너스. selections의 level은 보너스가 붙기 전 기본 레벨이다.
   *
   * 계산기는 저장된 구단 설정과 섞지 않고 화면에서 받은 값만 보낸다.
   */
  trainingBonuses?: SkillLevelBonus[];
  /** 카드 초월 레벨(0~15). 시그니처 블랙은 기본 +1·9초월 +2, HOF·시그니처는 9초월 +1을 첫 슬롯에 적용한다. */
  transcendenceLevel?: number;
};

export type ScoreTableRequest = {
  position: Position | SubPosition | string;
  battingOrder?: number | null;
  pitcherSlot?: number | null;
  /** 비우면 점수표가 투구 손(좌완/우완)마다 나눠 보여 준다. */
  throwHand?: Handedness | null;
  /** 비우면 점수표가 타석 방향(좌타/우타/스위치)마다 나눠 보여 준다. */
  batHand?: Handedness | null;
  userStats?: Record<string, number>;
  baseStats?: Record<string, number>;
  /** 티어별 채점 등급(`gold` -> `S2`). S~S4. 빠진 티어는 S다. */
  grades?: Record<string, string>;
};

export type ScoreTableEntry = {
  skillId: string;
  name: string;
  description?: string | null;
  /** description의 x·y·z를 appliedGrade 기준 수치로 바꾼 것. 치환 불가 시 원문과 같다. */
  resolvedDescription?: string | null;
  score: number;
  appliedGrade: string;
  /** 한 스킬을 경우별로 나눈 줄의 이름(`주+수합 155 이상 165 미만`, `타순 4~5`). 같은 skillId가 여러 줄 온다. */
  variant?: string | null;
};

export type ScoreTierGroup = {
  tier: string;
  /** 이 티어를 채점한 등급. */
  grade?: string;
  /** 이 티어에서 고를 수 있는 등급(S~S4 중 사다리에 있는 것). 하나뿐이면 고를 게 없다. */
  grades?: string[];
  totalCount: number;
  entries: ScoreTableEntry[];
};

export type ScoreTableResponse = {
  tiers: ScoreTierGroup[];
};

export type ScoreStatBreakdown = {
  stat: string;
  value: number;
};

export type ScoreSkillBreakdown = {
  skillId: string;
  name: string;
  /** 설명의 x·y·z를 채점에 쓴 레벨 기준 수치로 바꾼 것. 치환 불가 시 원문과 같다. */
  resolvedDescription?: string | null;
  /** 이 스킬에 적용되는 포지션 훈련·초월 레벨 보너스. 없으면 0이다. */
  levelBonus?: number;
  /** 점수의 출처. 덱은 워크북 점수표(EXCEL)를, 계산기는 엔진(ENGINE)을 쓴다. */
  source?: 'ENGINE' | 'EXCEL';
  /** 워크북 점수표에서 고른 옵션 변형. */
  option?: string | null;
  /** 변형이 여럿인데 상황으로 판정할 수 없어 사용자가 골라야 하는가. */
  optionNeeded?: boolean;
  /** 보너스까지 반영해 실제로 채점한 등급 라벨(S2 등). */
  appliedGrade?: string | null;
  score: number;
  perStat: ScoreStatBreakdown[];
  breakdown?: ScoreEffectBreakdown[];
  warnings?: string[];
};

export type ScoreEffectBreakdown = {
  stat: string;
  condition: string;
  weight: number;
  value: number;
  conditionProbability: number;
  subtotal: number;
  baseStat?: string | null;
  baseValue?: number | null;
  rawValue: number;
};

export type ScoreResponse = {
  total: number;
  perSkill: ScoreSkillBreakdown[];
  perStat: ScoreStatBreakdown[];
  warnings?: string[];
};

export type FormulaItem = {
  displayText: string;
  descriptionKey: string;
};

export type FormulaInfo = {
  perSkillFormula: FormulaItem;
  totalFormula: FormulaItem;
  percentEffectRule: FormulaItem;
  roundingRule: FormulaItem;
  conditionCombinationRule: FormulaItem;
};

export type ConditionProbabilityEntry = {
  token: string;
  value: number;
  descriptionKey: string;
};

export type RoleProbabilityEntry = {
  role: string;
  inningWeights: number[];
  gutsProbability: number;
  patienceBelowVelocityProbability: number;
  nineBatterDuration: number;
  maestroCumulative: number;
};

export type ReachProbabilityEntry = {
  orderGroup: string;
  descriptionKey: string;
  reachProbabilities: number[];
};

export type GateEntry = {
  token: string;
  descriptionKey: string;
};

export type ConditionProbabilitiesInfo = {
  staticProbabilities: ConditionProbabilityEntry[];
  roleProbabilities: RoleProbabilityEntry[];
  battingOrderProbabilities: ConditionProbabilityEntry[];
  reachProbabilities: ReachProbabilityEntry[];
  gates: GateEntry[];
};

export type MethodologyResponse = {
  formula: FormulaInfo;
  statWeights: Record<string, number>;
  conditionProbabilities: ConditionProbabilitiesInfo;
};

/* ── 인증 ────────────────────────────────────────────── */

export type AuthUser = {
  id: number;
  email: string;
};

export type AuthResponse = {
  token: string;
  expiresAt: string;
  user: AuthUser;
};

/* ── 덱 ──────────────────────────────────────────────── */

/** 중계 투수 보직. */
export enum RelieverRole {
  WIN = 'WIN',
  CHASE = 'CHASE',
  LONG = 'LONG',
}

export enum BullpenTactic {
  DEFAULT = 'DEFAULT',
  AGGRESSIVE = 'AGGRESSIVE',
  DIVISION = 'DIVISION',
}

export type WinTactic = BullpenTactic;
export type ChaseTactic = BullpenTactic.DEFAULT | BullpenTactic.AGGRESSIVE;

/** 주전 타자 9자리. */
export const LINEUP_SLOTS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'] as const;

/**
 * 야구장 위의 수비 위치. BaseballField와 같은 100x100 필드 좌표이며 x는 오른쪽,
 * y는 아래쪽이 양수다. 홈플레이트가 (50, 84)이고 펜스 꼭대기가 y=19다.
 *
 * 화면에 놓을 때는 `fieldRatio`로 그림이 차지하는 상자 기준 비율로 바꾼다. 예전에는
 * 여기에 0~1 비율을 직접 적어 뒀는데, 그림의 여백을 걷어내면서 두 좌표계가 갈라졌다.
 *
 * 가로로 이웃한 자리는 칩 폭만큼 벌려 둔다(유격수·2루수 0.32 등). 그러지 않으면 칸이
 * 좁아졌을 때 두 칩이 겹쳐 서로를 가린다.
 */
export const LINEUP_FIELD_POSITIONS: Record<string, { x: number; y: number }> = {
  // 외야. 펜스(가운데 y=19) 앞에 선다. 중견수를 충분히 올려 좌·우익수와 줄이 갈리게 한다.
  LF: { x: 27, y: 38 },
  CF: { x: 50, y: 24 },
  RF: { x: 73, y: 38 },
  // 중간 내야. 2루 베이스(50, 46)를 사이에 두고 흙 밖 잔디 위에 갈라선다.
  SS: { x: 37, y: 50 },
  '2B': { x: 63, y: 50 },
  // 코너 내야. 3루(31, 65)와 1루(69, 65) 곁, 파울선 안쪽이다.
  '3B': { x: 31, y: 63 },
  '1B': { x: 69, y: 63 },
  // 포수는 홈플레이트(50, 84) 뒤.
  C: { x: 50, y: 87 },
  // 지명타자는 수비 위치가 없다. 포수 오른쪽에 세운다.
  DH: { x: 78, y: 87 },
};

/**
 * 칩에 선수 이미지가 들어갈 때의 수비 위치. 좌표계는 위와 같다.
 *
 * 이미지가 들어간 칩은 세 배 가까이 높아진다. 위 좌표는 좌익수와 유격수의 줄 간격이 칸
 * 높이의 16%뿐이라 그대로 쓰면 야구장이 칩 높이의 여섯 배를 넘겨야 한다. 줄을 고르게
 * 벌려 네 줄 반이면 들어가게 한다. 중견수는 좌·우익수와 가로로 겹치지 않으므로 반 줄만 올린다.
 */
export const LINEUP_FIELD_POSITIONS_TALL: Record<string, { x: number; y: number }> = {
  LF: { x: 24, y: 33 },
  CF: { x: 50, y: 25 },
  RF: { x: 76, y: 33 },
  SS: { x: 37, y: 50 },
  '2B': { x: 63, y: 50 },
  '3B': { x: 31, y: 67 },
  '1B': { x: 69, y: 67 },
  C: { x: 50, y: 86 },
  DH: { x: 78, y: 86 },
};

export const DH_SLOT = 'DH';

/** 후보 5자리. */
export const BENCH_SLOTS = ['BENCH1', 'BENCH2', 'BENCH3', 'BENCH4', 'BENCH5'] as const;

/** 투수 정원. 선발·중계·마무리의 합이 이 값이어야 저장할 수 있다. */
export const PITCHER_COUNT = 12;

export const ROSTER_SIZE = 26;

export type DeckSkillSelection = {
  skillId: string;
  level: number;
  /**
   * 워크북 점수표의 옵션 변형을 직접 고른 것.
   *
   * 비우면 선수 상황(타순·포지션·능력치)으로 서버가 판정한다. 엑셀에서 가져온 덱은
   * 워크북이 적어 둔 변형을 그대로 들고 오므로, 나중에 타순을 바꿔도 따라가지 않는다.
   */
  option?: string | null;
};

/** 덱 스코어 보상의 두 사다리. 게임 화면의 `팀 덱 스코어` / `스페셜 덱 스코어`다. */
export type DeckScoreLadder = 'TEAM' | 'SPECIAL';

export type DeckScoreSide = 'LEFT' | 'RIGHT';

/**
 * 덱 스코어에서 고른 한 칸.
 *
 * @param decadeYear 연대 보상(스페셜 615·645·680)에서 고른 연대. 그 카드의 연도가
 *   `[decadeYear, decadeYear + 9]` 안이면 보상을 받는다.
 */
export type DeckScoreChoice = {
  ladder: DeckScoreLadder;
  threshold: number;
  side: DeckScoreSide;
  decadeYear?: number | null;
};

/** 덱 편집기가 화면을 그리는 데 쓰는 규칙. 서버가 CSV에서 만들어 준다. */
export type BenchTeamBuffSkill = {
  skillId: string;
  name: string;
  cardType: string;
  maxLevel: number;
  levelLabels: string[];
};

export type DeckRules = {
  ladders: {
    ladder: DeckScoreLadder;
    tiers: {
      threshold: number;
      /** 연대를 골라야 하는 칸인가. */
      decade: boolean;
      left: DeckRuleEffect[];
      right: DeckRuleEffect[];
    }[];
  }[];
  decadeYears: number[];
  growth: {
    track: 'TRANSCENDENCE' | 'ENHANCEMENT';
    cardGrade: string;
    cardVariant: string;
    maxLevel: number;
  }[];
  partWeights: Record<string, number>;
  partScale: number;
  benchTeamBuffSkills: BenchTeamBuffSkill[];
};

export type DeckRuleEffect = {
  /** `BATTER_ALL` 같은 그룹 이름이거나 `1B|3B` 같은 자리 목록. */
  target: string;
  stat: string;
  amount: number;
  condition: string;
};

/** 덱 파일 업로드 결과. 편집기 초안으로 적용한다. */
export type DeckImportResponse = {
  deck: DeckSaveRequest;
  positionTraining?: PositionTraining | null;
  warnings: DeckImportWarning[];
  otherDecks?: DeckImportResponse[];
};

export type DeckImportWarning = {
  /** 문제가 된 워크북 셀. 사용자가 엑셀에서 바로 찾아갈 수 있게 한다. */
  cell?: string | null;
  slot?: string | null;
  code: string;
  message: string;
};

/**
 * 자리 한 칸의 포지션 훈련 결과.
 *
 * 능력치는 레벨이 아니라 게임 화면에서 읽은 증가치 그대로다. 레벨별 수치표가 공개된 적이
 * 없어 우리가 표를 흉내 내면 틀린 값을 퍼뜨리게 된다.
 */
export type SlotTraining = {
  stats?: Record<string, number>;
  skills?: SkillLevelBonus[];
};

/** 구단의 포지션 훈련 현황. 자리에 붙고 모든 덱에 공통이라 계정당 한 벌이다. */
export type PositionTraining = {
  slots: Record<string, SlotTraining>;
};

export type DeckPlayer = {
  slot: string;
  /** 선수 이름. 표시용이며 점수에는 영향이 없다. */
  playerName?: string | null;
  /** 선수 이미지의 외부 링크(https). 표시용이며 점수에는 영향이 없다. */
  imageUrl?: string | null;
  /** 기존 후보의 포지션은 보존한다. 주전과 투수는 백엔드가 자리에서 유도한다. */
  position?: string;
  cardGrade: CardGrade | string;
  cardVariant?: CardVariant | string;
  skills: DeckSkillSelection[];
  battingOrder?: number | null;
  pitcherSlot?: number | null;
  relieverRole?: RelieverRole | null;
  stats?: Record<string, number>;
  /**
   * stats를 적을 당시 이 선수가 서 있던 자리.
   *
   * 보유 능력치에는 그 자리의 포훈이 이미 들어 있다. 다른 자리에 세우면 두 자리의
   * 차이만큼 보정된다. 비우면 지금 자리에서 적은 것으로 본다.
   */
  statsSlot?: string | null;
  throwHand?: Handedness | null;
  batHand?: Handedness | null;
  /**
   * 카드 고유 능력치. 육성을 하나도 하지 않은 값이라 stats와 다르다.
   *
   * **이 값을 적은 스탯은 성분을 쌓아 최종 능력치를 만든다**(기본 + 훈련 + 특훈 + 초월 +
   * 강화 + 포지션 훈련 + 덱 스코어 보상). 적지 않은 스탯은 stats를 최종값으로 그대로 쓴다.
   */
  baseStats?: Record<string, number>;
  trainingStats?: Record<string, number>;
  /** 특훈. 라이브 픽업(라픽)으로 오른 값도 여기 포함한다. */
  specialTrainingStats?: Record<string, number>;
  /** 초월 레벨. 카드마다 상한이 다르다(시그니처·프라임 계열은 9). */
  transcendenceLevel?: number | null;
  /** 강화 레벨. 블랙 계열은 10에서 멈춘다. */
  enhancementLevel?: number | null;
  /** 카드 연도. 스페셜 덱 스코어의 연대 보상이 이 값을 본다. */
  year?: number | null;
};

export type DeckSaveRequest = {
  name?: string;
  /** 셋 중 둘만 보내면 나머지는 서버가 계산한다. */
  starterCount?: number;
  relieverCount?: number;
  closerCount?: number;
  players: DeckPlayer[];
  /** 저장 없이 채점만 할 때 쓴다. 저장된 덱은 서버가 계정 설정을 읽는다. */
  positionTraining?: PositionTraining;
  /** 덱 스코어 보상에서 고른 칸들. 임계값마다 좌·우 중 하나다. */
  deckScoreChoices?: DeckScoreChoice[];
  winTactic?: WinTactic;
  chaseTactic?: ChaseTactic;
};

export type DeckRoster = {
  starterCount: number;
  closerCount: number;
  players: DeckPlayer[];
  /** 덱 스코어 보상에서 고른 칸들. 임계값마다 좌·우 중 하나다. */
  deckScoreChoices?: DeckScoreChoice[];
  winTactic?: WinTactic;
  chaseTactic?: ChaseTactic;
};

export type DeckPartScore = {
  /** LINEUP | BENCH | ROTATION | BULLPEN */
  part: string;
  total: number;
  playerCount: number;
  average: number;
  /** 종합 점수에서의 몫. 후보는 0이다. */
  weight: number;
  /** average × 10 × weight. 이 값들을 더하면 종합 점수가 된다. */
  weighted: number;
};

/** 능력치 한 칸이 어디서 왔는지. */
export type DeckStatSource = {
  stat: string;
  /** BASE | TRAINING | SPECIAL_TRAINING | TRANSCENDENCE | ENHANCEMENT |
   *  POSITION_TRAINING | DECK_SCORE | COLLECTION | DIRECT */
  kind: string;
  amount: number;
};

/** 능력치 점수의 스탯별 내역. */
export type DeckStatScoreEntry = {
  stat: string;
  value: number;
  teamBuff: number;
  weight: number;
  contribution: number;
};

export type DeckStatAmount = { stat: string; amount: number };

/** 라인업 전체를 올려 주는 스킬 한 건. 덱의 스킬에서 유도한다. */
export type DeckTeamBuff = {
  slot: string;
  skillId: string;
  skillName: string;
  level: number;
  /** BATTER | PITCHER */
  scope: string;
  stats: DeckStatAmount[];
};

export type DeckPlayerScore = {
  slot: string;
  position: string;
  playerName?: string | null;
  cardType: string;
  score: number;
  battingOrder?: number | null;
  pitcherSlot?: number | null;
  relieverRole?: RelieverRole | null;
  perSkill: ScoreSkillBreakdown[];
  perStat: ScoreStatBreakdown[];
  warnings: string[];
  /** 능력치 점수. 워크북의 J열이다. */
  statScore: number;
  /** 스킬 점수. 워크북의 O열이다. score는 둘의 합이다. */
  skillScore: number;
  finalStats: DeckStatAmount[];
  teamBuff: DeckStatAmount[];
  tacticBuff: DeckStatAmount[];
  statSources: DeckStatSource[];
  statEntries: DeckStatScoreEntry[];
};

/** 카드 계열을 모아서 받는 능력치 보정. 채점에 이미 반영돼 있다. */
export type CollectionBuffFamily = 'HOF' | 'SIGNATURE' | 'MOMENT' | 'LIVE' | 'SEASON';

export type CollectionBuffFamilyCount = {
  family: CollectionBuffFamily;
  /** 가중치 합. 슈프림 모먼트를 두 장으로 세므로 실제 장수보다 클 수 있다. */
  count: number;
  batterBonus: number;
  pitcherBonus: number;
};

export type CollectionBuffInfo = {
  families: CollectionBuffFamilyCount[];
  batterBonus: number;
  pitcherBonus: number;
};

export type DeckScoreResponse = {
  /** 파트별 평균에 가중치를 매긴 종합 점수. 26명 점수의 단순 합이 아니다. */
  total: number;
  statTotal: number;
  skillTotal: number;
  parts: DeckPartScore[];
  players: DeckPlayerScore[];
  warnings: string[];
  collectionBuff: CollectionBuffInfo;
  teamBuffs: DeckTeamBuff[];
};

/** 스킬 변경권 세 종류. 백엔드 TicketType과 같은 이름을 쓴다. */
export type TicketKind = 'SKILL_CHANGE' | 'PREMIUM_SKILL_CHANGE' | 'SUPREME_SKILL_CHANGE';

export type TicketCombination = {
  slots: {
    skillId: string | null;
    name: string | null;
    level: string;
    appliedGrade?: string | null;
    slot?: number | null;
  }[];
  total: number;
  gain: number;
  /** 변경권 한 장으로 이 스킬 조합이 나올 합산 확률(순서가 무관한 슬롯 순열들의 합). */
  chance: number;
};

export type TicketOutcome = {
  ticket: TicketKind;
  /** 결과를 무를 수 있는가. 일반 변경권만 false다. */
  revocable: boolean;
  /** 한 장으로 지금보다 나아질 확률. */
  improveChance: number;
  /** 나아질 때까지 기대되는 장수. 나아질 수 없으면 null이다. */
  expectedTickets: number | null;
  averageGain: number | null;
  averageTotal: number;
  /** 장수별 누적 성공 확률. */
  chanceWithin: Record<string, number>;
  /** 개선 조합 중 점수가 높은 순서로 일부를 내려준다. */
  betterCombinations?: TicketCombination[];
};

export type TicketExpectationResponse = {
  currentTotal: number;
  /** 이 카드가 첫 슬롯을 잠글 수 있는가. */
  slotOneLockable: boolean;
  tickets: TicketOutcome[];
};

export type TicketExpectationRequest = {
  cardGrade: string;
  cardVariant?: string;
  position: string;
  /** 실제 슬롯 순서로 보낸다. 빈 슬롯은 null이다. */
  selections: (ScoreSelection | null)[];
  battingOrder?: number | null;
  pitcherSlot?: number | null;
  userStats?: Record<string, number>;
  baseStats?: Record<string, number>;
  throwHand?: Handedness;
  batHand?: Handedness;
  lockSlotOne?: boolean;
  rerollFirstSlotOnly?: boolean;
  /** 자리에 붙은 보너스. 새로 뽑힌 스킬도 목록에 있으면 오른다. */
  trainingBonuses?: SkillLevelBonus[];
  /** 카드 초월 레벨(0~15). 시그니처 블랙은 기본 +1·9초월 +2, HOF·시그니처는 9초월 +1을 첫 슬롯에 적용한다. */
  transcendenceLevel?: number;
  /** 일반 모먼트 카드에서 첫 슬롯에 등장할 수 있는 고유 모먼트 스킬 ID. */
  momentSkillId?: string;
};

export type DeckSummary = {
  id: number;
  name: string;
  /** 저장 시점 값이라 낡을 수 있다. 정확한 값은 상세 조회를 쓴다. */
  totalScore?: number | null;
  updatedAt: string;
};

export type DeckDetail = {
  id: number;
  name: string;
  roster: DeckRoster;
  score: DeckScoreResponse | null;
  createdAt: string;
  updatedAt: string;
};
