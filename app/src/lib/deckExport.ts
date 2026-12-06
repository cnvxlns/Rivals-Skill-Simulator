import type { DeckDetail, DeckPlayer } from '../types';

type ExportFormat = 'json' | 'csv';
type CsvValue = string | number | null | undefined;

const statGroups = [
  ['보유', 'stats'],
  ['기본', 'baseStats'],
  ['훈련', 'trainingStats'],
  ['특훈', 'specialTrainingStats'],
] as const;

function csvCell(value: CsvValue): string {
  let text = String(value ?? '');
  // 스프레드시트에서 선수 이름이나 스킬 옵션을 수식으로 실행하지 않게 한다.
  if (typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(text)) {
    text = "'" + text;
  }
  return '"' + text.replaceAll('"', '""') + '"';
}

function deckCsv({ name, roster }: DeckDetail): string {
  const columns: { header: string; read: (player: DeckPlayer) => CsvValue }[] = [
    { header: '라인업', read: () => name },
    { header: '자리', read: (player) => player.slot },
    { header: '선수', read: (player) => player.playerName },
    { header: '이미지 URL', read: (player) => player.imageUrl },
    { header: '포지션', read: (player) => player.position },
    { header: '카드 등급', read: (player) => player.cardGrade },
    { header: '카드 변형', read: (player) => player.cardVariant },
    { header: '타순', read: (player) => player.battingOrder },
    { header: '중계 보직', read: (player) => player.relieverRole },
    { header: '연도', read: (player) => player.year },
    { header: '초월', read: (player) => player.transcendenceLevel },
    { header: '강화', read: (player) => player.enhancementLevel },
    { header: '보유 능력치 기준 자리', read: (player) => player.statsSlot },
    { header: '투구 손', read: (player) => player.throwHand },
    { header: '타격 손', read: (player) => player.batHand },
  ];
  const skillCount = Math.max(0, ...roster.players.map((player) => player.skills.length));
  for (let index = 0; index < skillCount; index++) {
    columns.push(
      { header: `스킬 ${index + 1} ID`, read: (player) => player.skills[index]?.skillId },
      { header: `스킬 ${index + 1} 레벨`, read: (player) => player.skills[index]?.level },
      { header: `스킬 ${index + 1} 옵션`, read: (player) => player.skills[index]?.option },
    );
  }
  for (const [label, key] of statGroups) {
    const stats = new Set(roster.players.flatMap((player) => Object.keys(player[key] ?? {})));
    for (const stat of stats) {
      columns.push({ header: `${label} ${stat}`, read: (player) => player[key]?.[stat] });
    }
  }
  const rows = [
    columns.map(({ header }) => header),
    ...roster.players.map((player) => columns.map(({ read }) => read(player))),
  ];
  // UTF-8 BOM은 Excel에서 한글 헤더와 선수 이름을 인식하는 데 필요하다.
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadDeck(deck: DeckDetail, format: ExportFormat) {
  const json = format === 'json';
  const content = json
    ? JSON.stringify({ format: 'rivals-lineup-v1', name: deck.name, ...deck.roster }, null, 2) + '\n'
    : deckCsv(deck);
  const fileName = deck.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'lineup';
  const file = new Blob([content], { type: json ? 'application/json' : 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
