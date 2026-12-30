import csv
import re
import unittest
from collections import defaultdict
from dataclasses import replace
from pathlib import Path

from skill_parser import SkillRow, build_effect_rows, expand_value, _all_stats_for, _condition_for

RESOURCES = Path(__file__).resolve().parent.parent / "backend" / "src" / "main" / "resources"


def _skills() -> list[SkillRow]:
    """커밋된 score_skills.csv. 사다리 변수는 CSV에 없으니 자리만 채운다."""
    placeholder = {name: "1/2/3" for name in "yzabc"}
    with (RESOURCES / "score_skills.csv").open(encoding="utf-8-sig", newline="") as fp:
        return [
            SkillRow(r["skill_id"], r["card_type"], r["position"], r["name"], r["description"], placeholder)
            for r in csv.DictReader(fp)
        ]


def _effects_by_skill() -> dict[str, list[tuple[str, str, str]]]:
    """커밋된 score_effects.csv를 (스탯, 조건, 값) 튜플로 읽는다."""
    out: dict[str, list[tuple[str, str, str]]] = {}
    with (RESOURCES / "score_effects.csv").open(encoding="utf-8-sig", newline="") as fp:
        for row in csv.DictReader(fp):
            out.setdefault(row["skill_id"], []).append(
                (row["stat"].strip(), row["condition"].strip() or "ALWAYS", row["values"].strip())
            )
    return out


class SkillParserTest(unittest.TestCase):
    def test_black_relief_effects_regenerate_without_turning_team_buffs_into_debuffs(self):
        variables = defaultdict(dict)
        with (RESOURCES / "skill_placeholders.csv").open(encoding="utf-8-sig", newline="") as fp:
            for row in csv.DictReader(fp):
                variables[row["skill_id"]][row["letter"]] = row["values"]
        for skill in _skills():
            if skill.skill_id not in {"BLACK_025", "BLACK_026", "BLACK_027"}:
                continue
            skill = replace(skill, variables=variables[skill.skill_id])
            effects, notes = build_effect_rows(skill)
            self.assertEqual(notes, [])
            self.assertEqual([(e.stat, e.condition, e.values) for e in effects],
                             _effects_by_skill()[skill.skill_id])
            self.assertTrue(all(len(e.values.split("/")) == 7 for e in effects))
            if skill.skill_id == "BLACK_027":
                self.assertEqual({e.stat for e in effects}, {"구위", "변화"})
            if skill.skill_id == "BLACK_025":
                self.assertEqual({e.condition for e in effects if "처리아웃" in e.condition},
                                 {f"포지션_RP+처리아웃{i}" for i in range(3)})

    def test_swift_handling_regenerates_integer_out_intervals_from_official_ladder(self):
        skill = next(row for row in _skills() if row.skill_id == "G_077")
        effects, notes = build_effect_rows(skill)
        self.assertEqual(notes, [])
        self.assertEqual([(effect.stat, effect.condition, effect.values) for effect in effects],
                         _effects_by_skill()["G_077"])
        for level, initial in enumerate(range(6, 23, 2)):
            for stat in ("구위", "변화"):
                values = [float(effect.values.split("/")[level]) for effect in effects if effect.stat == stat]
                self.assertEqual(values, [max(2, initial - outs) for outs in range(4)])
                self.assertEqual(sum(values) / 4, initial - 1.5)

    def test_expand_x_expressions_to_nine_levels(self):
        self.assertEqual(expand_value("x+1", {}), "2/3/4/5/6/7/8/9/10")
        self.assertEqual(expand_value("3*x", {}), "3/6/9/12/15/18/21/24/27")
        self.assertEqual(expand_value("{x+5}", {}), "6/7/8/9/10/11/12/13/14")

    def test_expand_row_variables_and_offsets(self):
        variables = {"y": "5/8/11", "z": "4/6/7"}

        self.assertEqual(expand_value("y", variables), "5/8/11")
        self.assertEqual(expand_value("{y+1}", variables), "6/9/12")
        self.assertEqual(expand_value("z", variables), "4/6/7")

    def test_builds_conditioned_effect_rows_for_standard_stats(self):
        row = SkillRow(
            skill_id="S_003",
            card_type="NORMAL",
            position="BATTER",
            name="타점기계",
            description="주자가 2루 이상일 때 파워, 정확 능력치가 x+1 증가합니다",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.skill_id, effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("S_003", "파워", "주자2루이상", "2/3/4/5/6/7/8/9/10"),
                ("S_003", "정확", "주자2루이상", "2/3/4/5/6/7/8/9/10"),
            ],
        )

    def test_builds_multiple_sentences_and_home_condition(self):
        row = SkillRow(
            skill_id="M_001",
            card_type="MOMENT",
            position="BATTER",
            name="프렌차이즈",
            description="파워, 정확, 선구, 인내 능력치가 5 증가합니다. 홈 경기인 경우 추가로 파워, 정확, 인내 능력치가 1 증가합니다",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertIn(("M_001", "파워", "ALWAYS", "5"), [(e.skill_id, e.stat, e.condition, e.values) for e in effects])
        self.assertIn(("M_001", "인내", "ALWAYS", "5"), [(e.skill_id, e.stat, e.condition, e.values) for e in effects])
        self.assertIn(("M_001", "파워", "홈", "1"), [(e.skill_id, e.stat, e.condition, e.values) for e in effects])
        self.assertIn(("M_001", "인내", "홈", "1"), [(e.skill_id, e.stat, e.condition, e.values) for e in effects])

    def test_ignores_non_stat_effects_with_review_note(self):
        row = SkillRow(
            skill_id="S_005",
            card_type="NORMAL",
            position="BATTER",
            name="선구안",
            description="볼일 때 체크스윙할 확률이 3*x% 증가합니다",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(effects, [])
        self.assertEqual(len(notes), 1)
        self.assertEqual(notes[0].reason, "비스탯효과")

    def test_decimal_percent_non_stat_effect_stays_one_review_note(self):
        row = SkillRow(
            skill_id="I_010",
            card_type="NORMAL",
            position="PITCHER",
            name="사고방지",
            description="볼이 한가운데로 몰리는 실투가 발생할 확률이 0.5*x% 감소합니다",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(effects, [])
        self.assertEqual(len(notes), 1)
        self.assertEqual(notes[0].text, "볼이 한가운데로 몰리는 실투가 발생할 확률이 0.5*x% 감소합니다")

    def test_ignores_duration_count_between_stat_effects(self):
        row = SkillRow(
            skill_id="M_029",
            card_type="MOMENT",
            position="PITCHER",
            name="스탠드아웃",
            description="구위, 변화, 제구 능력치가 7 증가하고 등판 후 9타자 동안 구위, 변화, 제구 능력치가 추가로 5 증가합니다.",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("구위", "ALWAYS", "7"),
                ("변화", "ALWAYS", "7"),
                ("제구", "ALWAYS", "7"),
                ("구위", "등판후9타자", "5"),
                ("변화", "등판후9타자", "5"),
                ("제구", "등판후9타자", "5"),
            ],
        )

    def test_conditions_standout_batter_second_plate_appearance_bonus(self):
        row = SkillRow(
            skill_id="M_032",
            card_type="MOMENT",
            position="BATTER",
            name="스탠드아웃",
            description="파워, 정확, 선구 능력치가 7 증가하고 두 번째 타석까지 파워, 정확, 선구 능력치가 추가로 5 증가합니다.",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("파워", "ALWAYS", "7"),
                ("정확", "ALWAYS", "7"),
                ("선구", "ALWAYS", "7"),
                ("파워", "두번째타석까지", "5"),
                ("정확", "두번째타석까지", "5"),
                ("선구", "두번째타석까지", "5"),
            ],
        )

    def test_hot_start_buffs_last_only_for_their_window(self):
        """핫 스타트의 자기 버프는 타자면 두 번째 타석까지, 투수면 등판 후 7타자 동안만이다.
        상대 능력치를 깎는 절은 계속 유지된다."""
        batter = SkillRow(
            skill_id="M_008",
            card_type="MOMENT",
            position="BATTER",
            name="핫 스타트",
            description="상대 투수의 모든 능력치가 6 감소합니다. 두 번째 타석까지 파워, 정확, 선구, 인내 능력치가 6 증가합니다.",
            variables={},
        )
        pitcher = SkillRow(
            skill_id="M_023",
            card_type="MOMENT",
            position="PITCHER",
            name="핫 스타트",
            description="상대 타자의 모든 능력치가 6 감소합니다. 등판 후 7타자 동안 구위, 변화, 구속, 제구 능력치가 6 증가합니다.",
            variables={},
        )

        batter_rows = {(e.stat, e.condition) for e in build_effect_rows(batter)[0]}
        pitcher_rows = {(e.stat, e.condition) for e in build_effect_rows(pitcher)[0]}

        for stat in ("파워", "정확", "선구", "인내"):
            self.assertIn((stat, "두번째타석까지"), batter_rows)
        self.assertIn(("구위", "ALWAYS"), batter_rows)
        for stat in ("구위", "변화", "구속", "제구"):
            self.assertIn((stat, "등판후7타자"), pitcher_rows)
        self.assertIn(("파워", "ALWAYS"), pitcher_rows)

    def test_game_state_losing_is_strictly_behind(self):
        """"지고 있을 때"는 열세(동점 제외). "비기거나 지고", "동점이거나 지고"는 동점을 포함한다."""
        self.assertEqual(_condition_for("지고 있을 때 파워 능력치가 x 증가합니다"), "열세")
        self.assertEqual(_condition_for("지고 있는 상황일 경우 구위 능력치가 6 증가합니다"), "열세")
        self.assertEqual(_condition_for("비기거나 지고있을 경우 파워 능력치가 10 증가합니다"), "비김또는열세")
        self.assertIn("리드아님", _condition_for("동점이거나 지고 있을때 상대 투수의 구위 능력치를 x 감소시킵니다"))
        self.assertEqual(_condition_for("9회 이후 등판 시 상대 타자의 파워 능력치가 6 감소합니다"), "9회이후")

    def test_previous_result_and_situational_conditions(self):
        """조건이 빠져 항상 발동하던 절들. 직전 타자·타석의 결과, 루상, 타구 방향, 구종."""
        cases = {
            "직전 타자가 출루 성공 시 모든 능력치가 x 증가합니다": "직전타자출루",
            "직전 타자가 출루에 성공했을 때 모든 능력치가 z 증가합니다": "직전타자출루",
            "직전 타자가 홈런에 성공한 경우 파워, 정확, 선구 능력치가 추가로 a 증가합니다": "직전타자홈런",
            "직전 타자가 아웃 처리 시 구위, 변화 능력치가 y 증가합니다": "직전타자아웃",
            "직전 타자를 삼진 아웃 시켰을 시 구속, 변화 능력치가 x+1 증가합니다": "직전타자삼진",
            "타자 본인이 직전 타석에서 출루에 실패했을 시 이번 타석에서 모든 능력치가 z 증가합니다": "직전타석출루실패",
            "타자 본인이 직전 타석에서 홈런에 실패했을 시 이번 타석에서 상대 투수의 구위, 변화 능력치를 추가로 z 감소시킵니다":
                "직전타석홈런실패",
            "주자로 나가 있는 동안 상대 투수의 구위, 변화 능력치를 x+5 감소시킵니다": "출루중",
            "주자가 3루에 있는 경우 추가로 파워, 정확, 인내 능력치가 z 증가합니다": "주자3루",
            # 주자 수만큼 곱해지는 효과. 같은 문장의 "주자가 있을 때"는 여기에 들어 있다.
            "주자당 투수의 변화, 제구 능력치가 x 증가합니다": "주자당",
            "주자가 있을 때, 주자 1명당 정확, 선구 3 증가합니다": "주자당",
            "주자가 있을 때 주자 1명 당 변화, 제구 3 증가합니다": "주자당",
            "당겨치기 시 파워 능력치가 a 증가합니다": "당겨치기",
            "밀어치기 시 정확 능력치가 a 증가합니다": "밀어치기",
            "낮은 볼 타격 시 파워 능력치가 {x} 증가하고 타구 발사각을 장타쪽으로 {x+2}도 보정합니다": "낮은공",
            "높은 볼 타격 시 파워 능력치가 {y} 증가합니다": "높은공",
            "너클볼 선택 시 상대 타자의 정확 능력치를 추가로 3 감소시킵니다": "너클볼선택",
            "상대 팀이 홈런 3개를 기록하면 파워, 정확, 선구, 인내 능력치가 z 증가합니다": "상대팀홈런3",
            "현재 이닝에 투수가 출루시킨 타자가 2인 이상인 경우 구위, 변화, 제구, 구속 능력치가 z 증가합니다":
                "이닝출루2인이상",
        }
        for sentence, condition in cases.items():
            with self.subTest(sentence=sentence):
                self.assertEqual(_condition_for(sentence), condition)

    def test_launch_angle_is_a_condition_only_as_a_card_threshold(self):
        """"평균 발사각이 N도 감소하고"는 발사각을 바꾸는 효과지 조건이 아니다."""
        self.assertEqual(
            _condition_for("1, 2번 타순에 배치시 평균 발사각이 3도 감소하고 추가로 정확 선구 주루 능력치가 z 증가합니다"),
            "타순1_2",
        )
        self.assertEqual(
            _condition_for("주자가 있을 때 평균 발사각이 2도 증가하고 파워, 정확 능력치가 추가로 z 증가합니다"),
            "주자있음",
        )
        self.assertEqual(
            _condition_for("DH로 출전하고 평균 발사각이 10도 이상인 경우 파워, 인내 능력치가 y 증가합니다"),
            "포지션_DH+발사각10이상",
        )
        self.assertEqual(
            _condition_for("DH로 출전하고 평균 발사각이 14도 이하인 경우 정확, 선구 능력치가 y 증가합니다"),
            "포지션_DH+발사각14이하",
        )

    def test_pitching_window_conditions(self):
        """등판 직후 N타자 구간. 구간이 앞 효과 절 뒤에 오는 문장(스탠드아웃)은 문장 전체에 걸지 않는다."""
        self.assertEqual(
            _condition_for("등판 후 상대하는 3 타자동안 변화, 구위 능력치가 8 증가합니다"), "등판후3타자"
        )
        self.assertEqual(_condition_for("등판 후 상대하는 세 타자동안 구속 능력치가 x+1증가합니다"), "등판후3타자")
        self.assertEqual(
            _condition_for("등판 후 상대하는 여섯 타자 동안 상대 타자의 파워, 정확 능력치를 6 감소시킵니다"), "등판후6타자"
        )
        self.assertEqual(
            _condition_for("등판 후 상대하는 첫 타자의 파워, 정확, 인내, 선구 능력치가 x 감소합니다."), "등판후1타자"
        )
        # 원포인트 릴리프의 "교체 등판 후 첫 타자"는 계투 전용 근사(교체후첫타자)로 손으로 둔다.
        self.assertEqual(_condition_for("교체 등판 후 첫 타자 상대시 구위, 제구, 변화 능력치가 x+4 증가합니다"), "ALWAYS")
        self.assertEqual(
            _condition_for("구위 능력치가 7 증가하고 등판 후 9타자 동안 구위 능력치가 추가로 5 증가합니다"), "ALWAYS"
        )

    def test_count_conditions(self):
        """"1스트라이크 이후"는 2스트라이크를 포함하는 별도 조건이고, "2 스트라이크"는 띄어 써도 잡는다.
        "볼 카운트 0-0, 0-1, 1-0"은 빠른 카운트다."""
        self.assertEqual(_condition_for("1스트라이크 이후 파워 선구 능력치가 z 증가합니다"), "1스트라이크이후")
        self.assertEqual(_condition_for("2 스트라이크 이후 정확 능력치가 a 증가합니다"), "2스트라이크")
        self.assertEqual(_condition_for("스트라이크 카운트가 2스트라이크일 때 파워 능력치가 z 증가합니다"), "2스트라이크")
        self.assertEqual(_condition_for("볼 카운트 0-0, 0-1, 1-0 상황에서 파워 정확 능력치가 y 증가합니다"), "빠른카운트")

    def test_pitch_grade_step_is_not_a_stat_value(self):
        """위닝샷의 "모든 구종 등급이 1단계 상승"을 능력치 +1로 읽지 않는다."""
        row = SkillRow(
            skill_id="G_066",
            card_type="NORMAL",
            position="PITCHER",
            name="위닝샷",
            description="2 스트라이크 이후 추가로 구위, 변화, 제구 능력치가 z 증가하고 모든 구종 등급이 1단계 상승합니다.",
            variables={"z": "1/2/3"},
        )

        effects, _ = build_effect_rows(row)

        self.assertEqual({(e.stat, e.condition, e.values) for e in effects}, {
            ("구위", "2스트라이크", "1/2/3"),
            ("변화", "2스트라이크", "1/2/3"),
            ("제구", "2스트라이크", "1/2/3"),
        })

    def test_conditions_power_pitcher_stat_comparison_bonus(self):
        row = SkillRow(
            skill_id="M_041",
            card_type="MOMENT",
            position="PITCHER",
            name="파워 피처",
            description="변화, 구위 능력치가 10 증가합니다. 구속 능력치가 상대 타자의 인내 능력치보다 높은 경우 상대 타자의 파워, 정확, 선구 능력치를 추가로 10 감소시킵니다.",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("구위", "ALWAYS", "10"),
                ("변화", "ALWAYS", "10"),
                ("파워", "인내<구속", "10"),
                ("정확", "인내<구속", "10"),
                ("선구", "인내<구속", "10"),
            ],
        )

    def test_conditions_playoff_hero_ovr_comparison_bonus(self):
        cases = [
            (
                SkillRow(
                    skill_id="M_004",
                    card_type="MOMENT",
                    position="BATTER",
                    name="플레이오프 히어로",
                    description="상대 투수의 OVR이 더 높을 경우 상대의 변화, 구위가 4 감소합니다.",
                    variables={},
                ),
                [("구위", "OVR열세", "4"), ("변화", "OVR열세", "4")],
            ),
            (
                SkillRow(
                    skill_id="M_020",
                    card_type="MOMENT",
                    position="PITCHER",
                    name="플레이오프 히어로",
                    description="상대 타자의 OVR이 더 높을 경우 상대의 파워, 정확이 4 감소합니다.",
                    variables={},
                ),
                [("파워", "OVR열세", "4"), ("정확", "OVR열세", "4")],
            ),
        ]

        for row, expected in cases:
            with self.subTest(row.skill_id):
                effects, notes = build_effect_rows(row)

                self.assertEqual(notes, [])
                self.assertEqual(
                    [(effect.stat, effect.condition, effect.values) for effect in effects],
                    expected,
                )

    def test_conditions_maestro_cumulative_out_count_bonus(self):
        row = SkillRow(
            skill_id="M_042",
            card_type="MOMENT",
            position="PITCHER",
            name="마에스트로",
            description=(
                "상대 타자의 모든 능력치를 11 감소시킵니다. "
                "등판 후 처리한 아웃 카운트 하나 당 변화, 구위가 1 증가합니다. "
                "변화, 구위 능력치는 최대 12까지 증가하며 강판 시까지 유지됩니다."
            ),
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("파워", "ALWAYS", "11"),
                ("정확", "ALWAYS", "11"),
                ("선구", "ALWAYS", "11"),
                ("인내", "ALWAYS", "11"),
                ("주루", "ALWAYS", "11"),
                ("수비", "ALWAYS", "11"),
                ("구위", "마에스트로누적", "12"),
                ("변화", "마에스트로누적", "12"),
            ],
        )

    def test_builds_pitcher_inning_tier_rows(self):
        row = SkillRow(
            skill_id="G_075",
            card_type="NORMAL",
            position="PITCHER",
            name="오버페이스",
            description="상대 타자의 파워 능력치를 x 감소시킵니다. 현재 이닝에 따라 구위, 변화 능력치가 증가합니다. 1~3회 7 증가, 4~6회 5 증가, 7~9회 2 증가",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("파워", "ALWAYS", "1/2/3/4/5/6/7/8/9"),
                ("구위", "1_3회", "7"),
                ("변화", "1_3회", "7"),
                ("구위", "4_6회", "5"),
                ("변화", "4_6회", "5"),
                ("구위", "7_9회", "2"),
                ("변화", "7_9회", "2"),
            ],
        )

    def test_builds_batter_plate_decay_rows(self):
        row = SkillRow(
            skill_id="G_034",
            card_type="NORMAL",
            position="BATTER",
            name="오버페이스",
            description="상대 투수의 구위 능력치를 x 감소시킵니다. 첫 타석에 파워, 정확 능력치가 8 증가하며, 이후 타석마다 2씩 감소합니다.(4~7번째 타석은 파워, 정확, 능력치가 2 증가합니다)",
            variables={},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("구위", "ALWAYS", "1/2/3/4/5/6/7/8/9"),
                ("파워", "타석1", "8"),
                ("정확", "타석1", "8"),
                ("파워", "타석2", "6"),
                ("정확", "타석2", "6"),
                ("파워", "타석3", "4"),
                ("정확", "타석3", "4"),
                ("파워", "타석4_7", "2"),
                ("정확", "타석4_7", "2"),
            ],
        )

    def test_builds_batter_plate_accumulation_rows(self):
        row = SkillRow(
            skill_id="G_033",
            card_type="NORMAL",
            position="BATTER",
            name="빌드업",
            description="상대 투수의 변화 능력치를 y 감소시킵니다. 타석에 들어설 때마다 파워 정확 선구 능력치가 z 증가합니다.(최대 10까지만, 7타석까지만 적용)",
            variables={"y": "1/1/2/2/3/4/5/6/7", "z": "2/2/2/2/2/3/3/3/3", "a": "", "b": "", "c": ""},
        )

        effects, notes = build_effect_rows(row)

        self.assertEqual(notes, [])
        self.assertEqual(
            [(effect.stat, effect.condition, effect.values) for effect in effects],
            [
                ("변화", "ALWAYS", "1/1/2/2/3/4/5/6/7"),
                ("파워", "타석1", "2/2/2/2/2/3/3/3/3"),
                ("정확", "타석1", "2/2/2/2/2/3/3/3/3"),
                ("선구", "타석1", "2/2/2/2/2/3/3/3/3"),
                ("파워", "타석2", "4/4/4/4/4/6/6/6/6"),
                ("정확", "타석2", "4/4/4/4/4/6/6/6/6"),
                ("선구", "타석2", "4/4/4/4/4/6/6/6/6"),
                ("파워", "타석3", "6/6/6/6/6/9/9/9/9"),
                ("정확", "타석3", "6/6/6/6/6/9/9/9/9"),
                ("선구", "타석3", "6/6/6/6/6/9/9/9/9"),
                ("파워", "타석4", "8/8/8/8/8/10/10/10/10"),
                ("정확", "타석4", "8/8/8/8/8/10/10/10/10"),
                ("선구", "타석4", "8/8/8/8/8/10/10/10/10"),
                ("파워", "타석5_7", "10"),
                ("정확", "타석5_7", "10"),
                ("선구", "타석5_7", "10"),
            ],
        )

    def test_adds_inning_until_condition_to_limited_effects(self):
        cases = [
            (
                SkillRow(
                    skill_id="G_055",
                    card_type="NORMAL",
                    position="RP",
                    name="퀄리티 스타트",
                    description="구속, 제구, 수비 능력치가 x+1 증가합니다. 선발로 등판 시, 6회까지 상대 타자 파워, 정확, 선구가 x+1 감소합니다.",
                    variables={},
                ),
                [("파워", "포지션_SP+6회까지"), ("정확", "포지션_SP+6회까지"), ("선구", "포지션_SP+6회까지")],
            ),
            (
                SkillRow(
                    skill_id="M_019",
                    card_type="MOMENT",
                    position="PITCHER",
                    name="프론트라인",
                    description="구위, 변화, 수비 능력치가 6 증가합니다. 선발로 등판 시, 7회까지 상대 타자 파워, 정확, 선구가 3 감소합니다.",
                    variables={},
                ),
                [("파워", "포지션_SP+7회까지"), ("정확", "포지션_SP+7회까지"), ("선구", "포지션_SP+7회까지")],
            ),
            (
                SkillRow(
                    skill_id="BLACK_017",
                    card_type="BLACK",
                    position="SP",
                    name="무실점 스타트",
                    description="구위, 변화, 구속 능력치가 y 증가합니다. 1, 2선발로 등판 시 6회까지 상대 타자의 정확, 선구 능력치를 z 감소시킵니다.",
                    variables={"y": "4/6/9", "z": "4/7/10", "a": "", "b": "", "c": ""},
                ),
                [("정확", "선발1_2+6회까지"), ("선구", "선발1_2+6회까지")],
            ),
            (
                SkillRow(
                    skill_id="HOF_038",
                    card_type="HOF",
                    position="SP",
                    name="300승 투수",
                    description="구위, 변화 능력치가 y 증가합니다. 1선발 등판 시 7회까지 상대 타자의 파워, 정확 능력치를 z 감소시킵니다. 비기거나 리드 상황일 경우 상대 타자의 파워, 정확 능력치를 추가로 y 감소시킵니다.",
                    variables={"y": "1/1/2/2/3/4", "z": "1/3/5/7/9/11", "a": "", "b": "", "c": ""},
                ),
                [("파워", "선발1+7회까지"), ("정확", "선발1+7회까지")],
            ),
        ]

        for row, expected_pairs in cases:
            with self.subTest(row.skill_id):
                effects, notes = build_effect_rows(row)

                self.assertEqual(notes, [])
                actual = [(effect.stat, effect.condition) for effect in effects]
                for expected in expected_pairs:
                    self.assertIn(expected, actual)


    def test_proportional_effect_stat_based(self):
        row = SkillRow(
            skill_id="G_023",
            card_type="NORMAL",
            position="BATTER",
            name="신속한 타격",
            description="주루, 수비 능력치가 y증가합니다. 주루+수비 능력치의 z%만큼 파워, 정확이 증가합니다",
            variables={"y": "2/3/4/5/6/7/9/11/13", "z": "1/1/2/2/2/3/3/4/4"},
        )
        effects, notes = build_effect_rows(row)
        self.assertEqual(notes, [])
        self.assertEqual(
            [(e.stat, e.condition, e.values, e.base_stat) for e in effects],
            [
                ("주루", "ALWAYS", "2/3/4/5/6/7/9/11/13", ""),
                ("수비", "ALWAYS", "2/3/4/5/6/7/9/11/13", ""),
                ("파워", "ALWAYS", "0.01/0.01/0.02/0.02/0.02/0.03/0.03/0.04/0.04", "주루+수비"),
                ("정확", "ALWAYS", "0.01/0.01/0.02/0.02/0.02/0.03/0.03/0.04/0.04", "주루+수비"),
            ]
        )

    def test_proportional_effect_deck_score_based(self):
        row = SkillRow(
            skill_id="G_038",
            card_type="NORMAL",
            position="BATTER",
            name="결속력",
            description="상대 투수의 변화 능력치를 x+1 감소시킵니다. 팀의 스페셜 덱 스코어의 1%만큼 파워 정확 선구 능력치가 증가합니다",
            variables={},
        )
        effects, notes = build_effect_rows(row)
        self.assertEqual(notes, [])
        self.assertEqual(
            [(e.stat, e.condition, e.values, e.base_stat) for e in effects],
            [
                ("변화", "ALWAYS", "2/3/4/5/6/7/8/9/10", ""),
                ("파워", "ALWAYS", "0.01", "스페셜덱"),
                ("정확", "ALWAYS", "0.01", "스페셜덱"),
                ("선구", "ALWAYS", "0.01", "스페셜덱"),
            ]
        )

    def test_proportional_effect_mixed_clause(self):
        row = SkillRow(
            skill_id="HOF_034",
            card_type="HOF",
            position="PITCHER",
            name="디셉션 마스터",
            description="변화 능력치의 y%만큼 구위 능력치가 증가하고 상대 타자의 파워, 정확 능력치를 4 감소시킵니다. 직전 타자를 삼진 아웃 시켰을 시 상대 타자의 파워, 정확 능력치를 추가로 z 감소시킵니다.",
            variables={"y": "1/1/2/2/2/3", "z": "4/5/6/7/8/9"},
        )
        effects, notes = build_effect_rows(row)
        self.assertEqual(notes, [])
        self.assertEqual(
            [(e.stat, e.condition, e.values, e.base_stat) for e in effects],
            [
                ("구위", "ALWAYS", "0.01/0.01/0.02/0.02/0.02/0.03", "변화"),
                ("파워", "ALWAYS", "4", ""),
                ("정확", "ALWAYS", "4", ""),
                # "직전 타자를 삼진 아웃 시켰을 시"는 조건이다. 예전에는 항상 발동으로 읽었다.
                ("파워", "직전타자삼진", "4/5/6/7/8/9", ""),
                ("정확", "직전타자삼진", "4/5/6/7/8/9", ""),
            ]
        )

    def test_pitcher_slot_conditions(self):
        self.assertEqual(_condition_for("3,4,5선발 또는 3,4,5중계 배치 시"), "선발3_4_5+중계3_4_5")
        self.assertEqual(_condition_for("1,2선발 배치 시"), "선발1_2")
        self.assertEqual(_condition_for("1,2선발로 등판 시"), "선발1_2")
        self.assertEqual(_condition_for("1,2선발 등판 시"), "선발1_2")
        self.assertEqual(_condition_for("4,5선발 배치 시"), "선발4_5")
        self.assertEqual(_condition_for("3,4선발 배치 시"), "선발3_4")
        self.assertEqual(_condition_for("1선발 배치 시"), "선발1")
        # 번호 없는 선발/중계는 포지션_SP/포지션_RP_CP
        self.assertEqual(_condition_for("선발 등판 시"), "포지션_SP")
        self.assertEqual(_condition_for("중계 등판 시"), "포지션_RP_CP")

    def test_own_stat_decrease_is_negative(self):
        """내 능력치가 깎이는 절은 음수다. 상대 능력치를 깎는 절은 이득이라 양수로 둔다."""
        row = SkillRow(
            skill_id="G_035",
            card_type="NORMAL",
            position="BATTER",
            name="컨택 스페셜리스트",
            description=(
                "상대 투수의 변화 제구 구속 능력치를 x+1 감소시킵니다. 평균 발사각이 3도 감소합니다. "
                "정확 능력치가 y 증가하고 파워 능력치가 3 감소합니다."
            ),
            variables={"y": "3/4/5"},
        )

        effects, _ = build_effect_rows(row)
        rows = [(effect.stat, effect.condition, effect.values) for effect in effects]

        self.assertIn(("변화", "ALWAYS", "2/3/4/5/6/7/8/9/10"), rows)
        self.assertIn(("정확", "ALWAYS", "3/4/5"), rows)
        self.assertIn(("파워", "ALWAYS", "-3"), rows)

    def test_pitcher_decrease_sign_follows_whose_stat_it_is(self):
        """투수에게 구위는 제 것이고 파워는 상대 것이다. 포지션이 여럿이어도 같다."""
        knuckleball = SkillRow(
            skill_id="HOF_037",
            card_type="HOF",
            position="PITCHER",
            name="너클볼 마스터",
            description="구위 능력치가 4 감소하고 변화 능력치가 y 증가합니다.",
            variables={"y": "10/11/12"},
        )
        rising_star = SkillRow(
            skill_id="G_052",
            card_type="NORMAL",
            position="SP, RP",
            name="라이징 스타",
            description="등판 후 4타자 동안 상대 타자의 파워, 인내 능력치가 x 감소합니다.",
            variables={},
        )

        knuckleball_rows = [(e.stat, e.values) for e in build_effect_rows(knuckleball)[0]]
        rising_star_rows = [(e.stat, e.values) for e in build_effect_rows(rising_star)[0]]

        self.assertEqual(knuckleball_rows, [("구위", "-4"), ("변화", "10/11/12")])
        self.assertIn(("파워", "1/2/3/4/5/6/7/8/9"), rising_star_rows)

    def test_batting_order_list_is_one_token(self):
        """타순 목록은 통째로 한 토큰이다. 부분 목록("4, 5")을 따로 잡아 AND로 묶으면 안 된다."""
        cases = {
            "3, 4, 5 타선에 배치시 추가로 파워 정확 능력치가 x 증가합니다": "타순3_4_5",
            "클린업(3, 4, 5번)으로 배치시, 상대투수의 구위가 x 감소합니다": "타순3_4_5",
            "6, 7, 8, 9 타순으로 출전 시 상대 투수의 구위 능력치를 6 감소시킵니다": "타순6_9",
            "6/7/8/9 번 타순 배치 시 상대 투수의 구위 능력치가 x 감소합니다": "타순6_9",
            "1, 2, 6, 7, 8, 9번 타순에 배치 시 모든 능력치가 6 증가합니다": "타순1_2_6_7_8_9",
            "상위타선(1, 2번)에 배치되는 경우 정확 능력치가 y 증가합니다": "타순1_2",
            "상대 3, 4, 5 타순 상대 시 구위 능력치가 x 증가합니다": "상대타순3_4_5",
            "상대 6, 7, 8, 9 타순 상대 시 구위 능력치가 z 증가합니다": "상대타순6_9",
            "8, 9번 타순 배치 시 정확 능력치가 z 증가합니다": "타순8_9",
            "1,9번 타순 배치 시 파워 능력치가 추가로 8 증가합니다": "타순1_9",
        }
        for sentence, expected in cases.items():
            with self.subTest(sentence=sentence):
                self.assertEqual(_condition_for(sentence), expected)

    def test_lineup_country_and_second_pitcher_conditions(self):
        cases = {
            "라인업에 자신과 동일한 국가 선수를 2명 이상 배치 시 파워 능력치가 5 증가합니다": "동일국가2명이상",
            "라인업에 자신과 동일한 국가 선수를 4명 이상 배치 시 파워 능력치가 추가로 7 증가합니다": "동일국가4명이상",
            "자신이 팀의 2번째 투수로 등판할 경우 변화 능력치가 추가로 6 증가합니다": "두번째투수등판",
        }
        for sentence, expected in cases.items():
            with self.subTest(sentence=sentence):
                self.assertEqual(_condition_for(sentence), expected)

    def test_level_ladder_in_parentheses_is_not_a_batting_order(self):
        self.assertEqual(_condition_for("파워 능력치가 (1/2/3/4/5/6) 증가합니다"), "ALWAYS")

    def test_decrease_clause_does_not_flip_stats_borrowed_from_previous_clause(self):
        """감소 절에 스탯이 없어 앞 절에서 끌려온 스탯은 뒤집지 않는다."""
        row = SkillRow(
            skill_id="HOF_005",
            card_type="HOF",
            position="BATTER",
            name="장타 본능",
            description="3, 4, 5 타순으로 출전 시 파워, 정확 능력치가 a 증가하고 상대 투수의 변화 능력치를 추가로 a 감소시킵니다.",
            variables={"a": "1/2/3"},
        )

        effects, _ = build_effect_rows(row)

        self.assertEqual([e for e in effects if e.values.startswith("-")], [])

    def test_all_stats_belong_to_the_subject_right_before_them(self):
        """'모든 능력치'가 누구 것인지는 문장 어딘가가 아니라 바로 앞 주어가 정한다."""
        own_buff = SkillRow(
            skill_id="M_002",
            card_type="MOMENT",
            position="BATTER",
            name="돌풍의 주인공",
            description="상대 투수의 OVR이 더 높은 경우 모든 능력치가 5 증가합니다",
            variables={},
        )
        opponent_debuff = SkillRow(
            skill_id="G_015",
            card_type="NORMAL",
            position="BATTER",
            name="도전정신",
            description="나보다 높은 등급의 상대를 만났을 경우 상대 모든 능력치가 1 감소합니다.",
            variables={},
        )

        own_stats = [e.stat for e in build_effect_rows(own_buff)[0]]
        opponent_rows = [(e.stat, e.values) for e in build_effect_rows(opponent_debuff)[0]]

        self.assertEqual(own_stats, ["파워", "정확", "선구", "인내", "주루", "수비"])
        self.assertEqual(
            opponent_rows,
            [(stat, "1") for stat in ["구속", "구위", "변화", "제구", "지구력", "수비"]],
        )

    def test_r19_conditioned_skill_mappings(self):
        """조건이 붙은 스킬들의 효과행이 되돌아가지 않게 못을 박는다.

        예전에는 워크북을 파서에 통과시켜 검사했다. 워크북을 퇴역시키면서 커밋된
        score_effects.csv를 직접 본다. 파서가 무엇을 만들었는지가 아니라 지금
        서버가 무엇을 읽는지가 중요하므로 검사 대상으로도 이쪽이 맞다.
        """
        rows = _effects_by_skill()

        expected_rows = {
            "G_026": [
                ("파워", "OVR열세", "1/2/3/4/5/6/7/8/9"),
                ("정확", "OVR열세", "1/2/3/4/5/6/7/8/9"),
                ("선구", "OVR열세", "1/2/3/4/5/6/7/8/9"),
                ("인내", "OVR열세", "1/2/3/4/5/6/7/8/9"),
            ],
            "G_060": [
                ("구위", "OVR열세", "1/2/3/4/5/6/7/8/9"),
                ("변화", "OVR열세", "1/2/3/4/5/6/7/8/9"),
                ("제구", "OVR열세", "1/2/3/4/5/6/7/8/9"),
                ("구속", "OVR열세", "1/2/3/4/5/6/7/8/9"),
            ],
            "M_030": [
                ("구위", "OVR열세", "5"),
                ("변화", "OVR열세", "5"),
                ("제구", "OVR열세", "5"),
            ],
            "M_033": [
                ("파워", "OVR열세", "5"),
                ("정확", "OVR열세", "5"),
                ("선구", "OVR열세", "5"),
            ],
            "G_036": [
                ("구위", "덱스코어열세", "2/3/3/4/4/5/6/7/8"),
                ("변화", "덱스코어열세", "2/3/3/4/4/5/6/7/8"),
            ],
            "G_070": [
                ("파워", "덱스코어열세", "2/3/3/4/4/5/6/7/8"),
                ("정확", "덱스코어열세", "2/3/3/4/4/5/6/7/8"),
            ],
            "G_037": [
                ("파워", "덱스코어열세", "1/2/3/4/5/6/7/8/9"),
                ("정확", "덱스코어열세", "1/2/3/4/5/6/7/8/9"),
                ("선구", "덱스코어열세", "1/2/3/4/5/6/7/8/9"),
            ],
            "G_071": [
                ("구위", "덱스코어열세", "1/2/3/4/5/6/7/8/9"),
                ("변화", "덱스코어열세", "1/2/3/4/5/6/7/8/9"),
                ("제구", "덱스코어열세", "1/2/3/4/5/6/7/8/9"),
            ],
            "G_028": [
                ("정확", "구위>파워", "4/5/6/7/8/9/10/11/12"),
                ("파워", "구위>파워", "-4"),
            ],
            "HOF_018": [
                ("구위", "선구>제구", "1/2/3/4/5/6"),
                ("변화", "선구>제구", "1/2/3/4/5/6"),
            ],
            "HOF_036": [
                ("파워", "제구>선구", "1/2/3/4/5/6"),
                ("정확", "제구>선구", "1/2/3/4/5/6"),
            ],
            # "상대 모든 능력치가 1 감소"라서 타자 스킬이면 상대 투수의 스탯이다.
            "G_015": [
                ("구속", "상대등급우세", "1"),
                ("구위", "상대등급우세", "1"),
                ("변화", "상대등급우세", "1"),
                ("제구", "상대등급우세", "1"),
                ("지구력", "상대등급우세", "1"),
                ("수비", "상대등급우세", "1"),
            ],
            "G_053": [
                ("파워", "상대등급우세", "1"),
                ("정확", "상대등급우세", "1"),
                ("선구", "상대등급우세", "1"),
                ("인내", "상대등급우세", "1"),
                ("주루", "상대등급우세", "1"),
                ("수비", "상대등급우세", "1"),
            ],
            # 조건 토큰이 '홈런3이상'에서 '상대팀홈런3'으로 바뀌고 사다리도 7칸으로
            # 늘었다. 워크북에는 옛 값이 남아 있었고 CSV가 갱신된 쪽이다.
            "BLACK_009": [
                ("파워", "상대팀홈런3", "1/1/1/1/2/4/6"),
                ("정확", "상대팀홈런3", "1/1/1/1/2/4/6"),
                ("선구", "상대팀홈런3", "1/1/1/1/2/4/6"),
                ("인내", "상대팀홈런3", "1/1/1/1/2/4/6"),
            ],
        }

        always_rows = {
            "G_026": [
                ("파워", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
                ("정확", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
                ("선구", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
                ("인내", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
            ],
            "G_060": [
                ("구위", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
                ("변화", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
                ("제구", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
                ("구속", "ALWAYS", "1/1/1/1/1/2/2/3/3"),
            ],
            "G_036": [
                ("정확", "ALWAYS", "1/2/3/4/5/6/7/8/9"),
                ("선구", "ALWAYS", "1/2/3/4/5/6/7/8/9"),
            ],
            "G_070": [
                ("변화", "ALWAYS", "1/2/3/4/5/6/7/8/9"),
                ("제구", "ALWAYS", "1/2/3/4/5/6/7/8/9"),
            ],
            "G_037": [
                ("구위", "ALWAYS", "1/1/2/2/3/3/4/4/5"),
                ("변화", "ALWAYS", "1/1/2/2/3/3/4/4/5"),
                ("제구", "ALWAYS", "1/1/2/2/3/3/4/4/5"),
            ],
            "G_071": [
                ("파워", "ALWAYS", "1/1/2/2/3/3/4/4/5"),
                ("정확", "ALWAYS", "1/1/2/2/3/3/4/4/5"),
                ("선구", "ALWAYS", "1/1/2/2/3/3/4/4/5"),
            ],
            # 인게임 설명은 "구위, 변화, 구속"이다(2026-09-28 확인). 제구는 없다.
            "BLACK_009": [
                ("구위", "ALWAYS", "2/3/3/4/4/7/9"),
                ("변화", "ALWAYS", "2/3/3/4/4/7/9"),
                ("구속", "ALWAYS", "2/3/3/4/4/7/9"),
            ],
        }
        for skill_id, expected in expected_rows.items():
            if skill_id not in rows:
                continue
            with self.subTest(skill_id=skill_id):
                actual = rows[skill_id]
                for row in expected:
                    self.assertIn(row, actual)
                for row in always_rows.get(skill_id, []):
                    self.assertIn(row, actual)


class CommittedEffectDirectionTest(unittest.TestCase):
    """커밋된 CSV의 효과 방향이 설명문과 맞는지 본다.

    사다리 값은 공지에서 오므로 설명문만으로 검증할 수 없다. 하지만 부호(내 능력치가
    오르는지 깎이는지)와 대상(내 것인지 상대 것인지)은 설명문에 적혀 있다. 컨택
    스페셜리스트의 "파워 능력치가 3 감소"가 +3으로 들어가 점수를 올리고 있었다.
    """

    def test_negative_rows_are_exactly_the_own_stat_decreases(self):
        expected = {
            (row.skill_id, effect.stat)
            for row in _skills()
            for effect in build_effect_rows(row)[0]
            if effect.values.startswith("-")
        }
        actual = {
            (skill_id, stat)
            for skill_id, rows in _effects_by_skill().items()
            for stat, _, values in rows
            if any(float(value) < 0 for value in values.split("/"))
        }

        self.assertEqual(actual, expected)

    def test_all_stats_rows_belong_to_the_side_the_description_names(self):
        effects = _effects_by_skill()
        for row in _skills():
            groups: dict[tuple[str, str], set[str]] = defaultdict(set)
            for stat, condition, values in effects.get(row.skill_id, []):
                groups[(condition, values)].add(stat)
            for mention in re.finditer("모든 능력치", row.description):
                # 수비는 투타 양쪽에 다 있어서 어느 쪽인지 가려 주지 못한다.
                side = set(_all_stats_for(row, row.description[: mention.end()])) - {"수비"}
                with self.subTest(skill_id=row.skill_id, at=mention.start()):
                    self.assertTrue(
                        any(side <= stats for stats in groups.values()),
                        f"{row.skill_id}: '{row.description[: mention.end()]}' -> {sorted(side)} 묶음이 없다",
                    )
