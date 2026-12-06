package com.example.skillsim.service

import com.example.skillsim.dto.DeckPlayerRequest
import com.example.skillsim.dto.DeckSaveRequest
import com.example.skillsim.enums.BullpenTactic
import com.example.skillsim.enums.Handedness
import com.example.skillsim.enums.RelieverRole
import com.example.skillsim.model.DeckPlayer
import com.example.skillsim.model.DeckRoster
import com.example.skillsim.model.DeckScoreChoice
import com.example.skillsim.model.DeckScoreLadder
import com.example.skillsim.model.DeckScoreSide
import com.example.skillsim.model.DeckSkillSelection
import com.example.skillsim.repository.ScoreSkillRepository

/**
 * 덱 요청을 검증해 [DeckRoster]로 바꾼다.
 *
 * 실패는 [IllegalArgumentException]으로 던진다. HTTP 상태로 옮기는 것은 호출자 몫이며,
 * 덕분에 이 클래스는 Spring도 HTTP도 모르고 순수 JUnit으로 규칙 전부를 검증할 수 있다.
 * [SkillRules] → `ScoreService.normalizeRequiredOrThrow` → `badRequest()` 사슬과 같은 구조다.
 *
 * @param skillPoolsFor (등급, 변형) -> 고를 수 있는 스킬 풀.
 * @param allowedStatNames 허용 능력치 이름. stat_weights.csv가 원천이며 하드코딩하지 않는다.
 */
internal class DeckValidator(
    private val scoreSkillRepository: ScoreSkillRepository,
    private val skillPoolsFor: (String?, String?) -> List<String>,
    private val allowedStatNames: () -> Set<String>,
) {

    fun validate(request: DeckSaveRequest, allowIncompleteSkills: Boolean = false): DeckRoster {
        val (starterCount, closerCount) = resolvePitcherCounts(request)

        val requested = request.players.orEmpty()
        require(requested.size == DeckRoster.ROSTER_SIZE) {
            "Deck must have exactly ${DeckRoster.ROSTER_SIZE} players, but was ${requested.size}."
        }

        // 자리 집합을 통째로 비교하면 누락·중복·초과를 한 번에 잡는다.
        val expected = DeckRules.expectedSlots(starterCount, closerCount)
        val slots = requested.map { it.slot.orEmpty().trim().uppercase() }
        require(slots.toSet().size == slots.size) {
            val duplicates = slots.groupingBy { it }.eachCount().filterValues { it > 1 }.keys
            "Duplicate deck slots: ${duplicates.sorted().joinToString(", ")}."
        }
        require(slots.toSet() == expected.toSet()) {
            val missing = expected.toSet() - slots.toSet()
            val unexpected = slots.toSet() - expected.toSet()
            buildString {
                append("Deck slots do not match the roster for ")
                append("$starterCount starters and $closerCount closers.")
                if (missing.isNotEmpty()) append(" Missing: ${missing.sorted().joinToString(", ")}.")
                if (unexpected.isNotEmpty()) append(" Unexpected: ${unexpected.sorted().joinToString(", ")}.")
            }
        }

        val players = requested.mapIndexed { index, player ->
            toPlayer(player, slots[index], allowIncompleteSkills)
        }
        validateBattingOrders(players)
        val winTactic = request.winTactic ?: BullpenTactic.DEFAULT
        val chaseTactic = request.chaseTactic ?: BullpenTactic.DEFAULT
        validateBullpen(players, winTactic, chaseTactic)

        return DeckRoster(
            starterCount = starterCount,
            closerCount = closerCount,
            players = players,
            deckScoreChoices = resolveDeckScoreChoices(request),
            winTactic = winTactic,
            chaseTactic = chaseTactic,
        )
    }

    /**
     * 덱 스코어 보상에서 고른 칸들.
     *
     * 임계값마다 하나만 고를 수 있다. 연대 보상(스페셜 615·645·680)에만 연대를 붙일 수 있고,
     * 나머지 칸에 연대가 오면 거절한다 — 조용히 무시하면 화면이 고른 값을 잃는다.
     */
    private fun resolveDeckScoreChoices(request: DeckSaveRequest): List<DeckScoreChoice> {
        val requested = request.deckScoreChoices.orEmpty()
        if (requested.isEmpty()) return emptyList()
        val seen = mutableSetOf<Pair<DeckScoreLadder, Int>>()
        return requested.map { choice ->
            val ladder = DeckScoreLadder.entries.firstOrNull { it.name == choice.ladder?.trim()?.uppercase() }
                ?: throw IllegalArgumentException("Unknown deck score ladder ${choice.ladder}.")
            val side = DeckScoreSide.entries.firstOrNull { it.name == choice.side?.trim()?.uppercase() }
                ?: throw IllegalArgumentException("Unknown deck score side ${choice.side}.")
            val threshold = choice.threshold
                ?: throw IllegalArgumentException("Deck score choice needs a threshold.")
            require(threshold in thresholdsOf(ladder)) {
                "Unknown $ladder deck score threshold $threshold."
            }
            require(seen.add(ladder to threshold)) {
                "Deck score threshold $threshold is chosen twice on $ladder."
            }
            val decade = choice.decadeYear
            if (DeckScoreRules.isDecadeTier(ladder, threshold)) {
                require(decade != null && decade in DeckScoreRules.DECADE_YEARS) {
                    "$ladder $threshold needs a decade from " +
                        "${DeckScoreRules.DECADE_YEARS.first()} to ${DeckScoreRules.DECADE_YEARS.last()}."
                }
            } else {
                require(decade == null) { "$ladder $threshold does not take a decade." }
            }
            DeckScoreChoice(ladder, threshold, side, decade)
        }
    }

    private fun thresholdsOf(ladder: DeckScoreLadder): List<Int> = DeckScoreRules.thresholdsOf(ladder)

    /**
     * 선발·중계·마무리 중 둘만 받아 나머지를 계산한다.
     *
     * 총원이 12로 고정이라 둘이 정해지면 셋째는 산술적으로 유일하다. 허용 구성인지
     * [DeckRules.VALID_PITCHER_COMBOS]와 대조하고, 셋을 다 보내면 서로 맞는지도 확인한다.
     *
     * @return (선발, 마무리). 중계는 이 둘에서 파생되므로 따로 돌려주지 않는다.
     */
    private fun resolvePitcherCounts(request: DeckSaveRequest): Pair<Int, Int> {
        val starters = request.starterCount
        val relievers = request.relieverCount
        val closers = request.closerCount
        val given = listOfNotNull(starters, relievers, closers).size
        require(given >= 2) {
            "At least two of starter, reliever and closer counts are required."
        }

        val total = DeckRoster.PITCHER_COUNT
        val resolvedStarters = starters ?: (total - relievers!! - closers!!)
        val resolvedClosers = closers ?: (total - starters!! - relievers!!)
        val resolvedRelievers = total - resolvedStarters - resolvedClosers

        if (relievers != null && relievers != resolvedRelievers) {
            throw IllegalArgumentException(
                "Pitcher counts must add up to $total, but " +
                    "$resolvedStarters + $relievers + $resolvedClosers = " +
                    "${resolvedStarters + relievers + resolvedClosers}.",
            )
        }
        require(
            Triple(resolvedStarters, resolvedRelievers, resolvedClosers) in
                DeckRules.VALID_PITCHER_COMBOS,
        ) {
            "Unsupported pitcher staff: $resolvedStarters starters, $resolvedRelievers relievers, " +
                "$resolvedClosers closers. Starters must be " +
                "${DeckRules.STARTER_COUNT_RANGE.first}, " +
                "relievers ${DeckRules.RELIEVER_COUNT_RANGE.first}-${DeckRules.RELIEVER_COUNT_RANGE.last}, " +
                "closers ${DeckRules.CLOSER_COUNT_RANGE.first}-${DeckRules.CLOSER_COUNT_RANGE.last}, " +
                "adding up to $total."
        }
        return resolvedStarters to resolvedClosers
    }

    private fun validateBattingOrders(players: List<DeckPlayer>) {
        val orders = players.filter { DeckRules.isLineup(it.slot) }.mapNotNull { it.battingOrder }
        require(orders.toSortedSet() == DeckRules.BATTING_ORDERS.toSortedSet()) {
            "Starting batters must use each batting order from " +
                "${DeckRules.BATTING_ORDERS.first} to ${DeckRules.BATTING_ORDERS.last} exactly once."
        }
    }

    private fun validateBullpen(
        players: List<DeckPlayer>,
        winTactic: BullpenTactic,
        chaseTactic: BullpenTactic,
    ) {
        val counts = players.mapNotNull { it.relieverRole }.groupingBy { it }.eachCount()
        for (role in RelieverRole.entries) {
            require((counts[role] ?: 0) >= 1) { "Bullpen must have at least one $role reliever." }
        }
        require(winTactic != BullpenTactic.DIVISION || counts.getValue(RelieverRole.WIN) >= DeckRules.WIN_DIVISION_MIN) {
            "DIVISION needs at least ${DeckRules.WIN_DIVISION_MIN} WIN relievers."
        }
        require(chaseTactic != BullpenTactic.DIVISION) { "DIVISION is only for WIN relievers." }
        require(chaseTactic != BullpenTactic.AGGRESSIVE || counts.getValue(RelieverRole.CHASE) >= DeckRules.CHASE_AGGRESSIVE_MIN) {
            "AGGRESSIVE needs at least ${DeckRules.CHASE_AGGRESSIVE_MIN} CHASE relievers."
        }
    }

    private fun toPlayer(request: DeckPlayerRequest, slot: String, allowIncompleteSkills: Boolean): DeckPlayer {
        // 등급 자리에 예전 단일 cardType이 와도 받아 준다. 변형은 거기서 꺼낸다.
        val rawGrade = request.cardGrade ?: request.cardType
        val (cardGrade, cardVariant) = try {
            val grade = CardRules.normalizeGrade(rawGrade)
            val variant = if (request.cardVariant.isNullOrBlank()) {
                CardRules.fromLegacyCardType(rawGrade)?.second ?: CardRules.VARIANT_NONE
            } else {
                CardRules.normalizeVariant(request.cardVariant)
            }
            CardRules.validateCombination(grade, variant)
            grade to variant
        } catch (ex: IllegalArgumentException) {
            throw IllegalArgumentException("$slot: ${ex.message}")
        }

        val position = resolvePosition(request, slot)
        val battingOrder = resolveBattingOrder(request, slot)
        val relieverRole = resolveRelieverRole(request, slot)
        val skills = resolveSkills(request, slot, cardGrade, cardVariant, position, allowIncompleteSkills)
        val stats = resolveStats(request.stats, slot)
        val statsSlot = resolveStatsSlot(request, slot)
        validateHands(request, slot)
        validateGrowth(request, slot)

        return DeckPlayer(
            slot = slot,
            position = position,
            playerName = request.playerName?.trim()?.ifEmpty { null },
            imageUrl = resolveImageUrl(request, slot),
            cardGrade = cardGrade,
            cardVariant = cardVariant,
            skills = skills,
            battingOrder = battingOrder,
            pitcherSlot = DeckRules.pitcherSlotNumber(slot),
            relieverRole = relieverRole,
            stats = stats,
            statsSlot = statsSlot,
            throwHand = request.throwHand,
            batHand = request.batHand,
            baseStats = resolveStats(request.baseStats, slot, "Base stat"),
            trainingStats = resolveStats(request.trainingStats, slot, "Training stat"),
            specialTrainingStats = resolveStats(request.specialTrainingStats, slot, "Special training stat"),
            transcendenceLevel = request.transcendenceLevel,
            enhancementLevel = request.enhancementLevel,
            year = request.year,
        )
    }

    /**
     * 성장 수치의 범위.
     *
     * 카드마다 실제 상한이 다르지만(강화는 블랙만 10, 초월은 시그니처·프라임 계열이 9) 그
     * 판단은 표를 들고 있는 [StatResolver]가 한다. 여기서는 사다리 자체의 범위만 본다.
     */
    private fun validateGrowth(request: DeckPlayerRequest, slot: String) {
        request.transcendenceLevel?.let {
            require(it in DeckScoreRules.TRANSCENDENCE_LEVELS) {
                "$slot: Transcendence level must be between " +
                    "${DeckScoreRules.TRANSCENDENCE_LEVELS.first} and " +
                    "${DeckScoreRules.TRANSCENDENCE_LEVELS.last}."
            }
        }
        request.enhancementLevel?.let {
            require(it in DeckScoreRules.ENHANCEMENT_LEVELS) {
                "$slot: Enhancement level must be between " +
                    "${DeckScoreRules.ENHANCEMENT_LEVELS.first} and " +
                    "${DeckScoreRules.ENHANCEMENT_LEVELS.last}."
            }
        }
        request.year?.let {
            require(it in DeckScoreRules.CARD_YEARS) {
                "$slot: Card year must be between " +
                    "${DeckScoreRules.CARD_YEARS.first} and ${DeckScoreRules.CARD_YEARS.last}."
            }
        }
    }

    /** 주전·투수는 자리에서 유도하고 후보만 받는다. 불일치를 만들 여지를 없앤다. */
    private fun resolvePosition(request: DeckPlayerRequest, slot: String): String {
        DeckRules.positionForSlot(slot)?.let { return it }
        val position = SkillRules.normalizePosition(request.position).ifEmpty { "BATTER" }
        require(SkillRules.matchesPosition(position, "BATTER")) {
            "$slot: Bench position must be a batter position, but was ${request.position}."
        }
        return position
    }

    private fun resolveBattingOrder(request: DeckPlayerRequest, slot: String): Int? {
        if (!DeckRules.isLineup(slot)) {
            // 조용히 무시하지 않고 거부한다. 후보나 투수에 타순이 붙어 있으면 클라이언트 버그다.
            require(request.battingOrder == null) { "$slot: Batting order is only for starting batters." }
            return null
        }
        val battingOrder = request.battingOrder
            ?: throw IllegalArgumentException("$slot: Batting order is required.")
        require(battingOrder in DeckRules.BATTING_ORDERS) {
            "$slot: Batting order must be between ${DeckRules.BATTING_ORDERS.first} and " +
                "${DeckRules.BATTING_ORDERS.last}."
        }
        return battingOrder
    }

    private fun resolveRelieverRole(request: DeckPlayerRequest, slot: String) =
        if (DeckRules.isReliever(slot)) {
            request.relieverRole
                ?: throw IllegalArgumentException("$slot: Reliever role is required.")
        } else {
            require(request.relieverRole == null) { "$slot: Reliever role is only for relievers." }
            null
        }

    private fun resolveSkills(
        request: DeckPlayerRequest,
        slot: String,
        cardGrade: String,
        cardVariant: String,
        position: String,
        allowIncompleteSkills: Boolean,
    ): List<DeckSkillSelection> {
        val requested = request.skills.orEmpty()
        val slotCount = CardRules.slotCount(cardGrade)
        if (DeckRules.isBench(slot) || allowIncompleteSkills) {
            require(requested.size <= slotCount) {
                "$slot: $cardGrade card can have at most $slotCount skills, but had ${requested.size}."
            }
        } else {
            require(requested.size == slotCount) {
                "$slot: $cardGrade card must have exactly $slotCount skills, but had ${requested.size}."
            }
        }

        val allowedPools = skillPoolsFor(cardGrade, cardVariant)
        val seen = mutableSetOf<String>()
        val poolCounts = mutableMapOf<String, Int>()
        return requested.mapIndexed { slotIndex, selection ->
            val skillId = selection.skillId.orEmpty().trim()
            require(skillId.isNotEmpty()) { "$slot: Skill id is required." }
            require(seen.add(skillId)) { "$slot: Duplicate skill $skillId." }

            // 없는 스킬은 400으로 돌려준다. 덱 저장 요청의 404는 "덱이 없다"로 읽힌다.
            val skill = scoreSkillRepository.findBySkillKey(skillId)
                ?: throw IllegalArgumentException("$slot: Unknown skill $skillId.")
            val pool = SkillRules.normalizeSkillPool(skill.cardType)
            require(pool in allowedPools) {
                "$slot: Skill $skillId does not match card grade $cardGrade."
            }
            // 등장 확률이 0인 자리에는 넣을 수 없다. 모먼트 전용은 첫 칸에만 나온다.
            require(CardRules.allowsPoolInSlot(pool, slotIndex)) {
                "$slot: Skill $skillId can only be in the first slot on $cardGrade cards."
            }
            val count = (poolCounts[pool] ?: 0) + 1
            poolCounts[pool] = count
            require(count <= CardRules.maxSkillsFromPool(pool)) {
                "$slot: $cardGrade cards can have at most " +
                    "${CardRules.maxSkillsFromPool(pool)} $pool skill."
            }
            require(SkillRules.matchesPosition(skill.position, position)) {
                "$slot: Skill $skillId does not match position $position."
            }
            val maxLevel = SkillRules.maxLevel(skill)
            val level = selection.level
            require(level != null && level in 1..maxLevel) {
                "$slot: Skill $skillId level must be between 1 and $maxLevel."
            }
            DeckSkillSelection(
                skillId = skillId,
                level = level,
                option = selection.option?.trim()?.ifEmpty { null },
            )
        }
    }

    /**
     * 능력치 맵 하나를 검사한다.
     *
     * 보유·기본·훈련·특훈 넷이 같은 규칙을 따른다. [label]은 어느 칸이 틀렸는지 메시지에
     * 남기려고 받는다.
     */
    private fun resolveStats(
        stats: Map<String, Double>?,
        slot: String,
        label: String = "Stat",
    ): Map<String, Double> {
        if (stats == null) return emptyMap()
        val allowed = allowedStatNames()
        return stats.mapKeys { (stat, _) -> stat.trim() }
            .onEach { (stat, value) ->
                require(stat in allowed) { "$slot: Unknown stat $stat." }
                // 1e999는 파싱 단계에서 조용히 Infinity가 되어 점수를 오염시킨다.
                require(value.isFinite()) { "$slot: $label $stat must be a finite number." }
                require(value >= 0.0) { "$slot: $label $stat must not be negative." }
            }
    }

    /**
     * 능력치를 적을 당시의 자리. 포지션 훈련 차액을 계산하는 기준이다.
     *
     * 투수 능력치를 타자 자리에서 적었다고 할 수는 없으므로 같은 쪽 자리만 받는다.
     */
    private fun resolveStatsSlot(request: DeckPlayerRequest, slot: String): String? {
        val recorded = request.statsSlot?.trim()?.uppercase()?.ifEmpty { null } ?: return null
        if (recorded == slot) {
            return null
        }
        require(recorded in DeckRules.ALL_SLOTS) { "$slot: Unknown stats slot $recorded." }
        require(DeckRules.isPitcher(recorded) == DeckRules.isPitcher(slot)) {
            "$slot: Stats slot $recorded is not a slot this player can fill."
        }
        return recorded
    }

    /**
     * 선수 이미지 링크. 브라우저가 그대로 불러오므로 https 주소만 받는다.
     *
     * http는 혼합 콘텐츠로 막히고, javascript:·data: 같은 스킴은 저장할 이유가 없다.
     */
    private fun resolveImageUrl(request: DeckPlayerRequest, slot: String): String? {
        val url = request.imageUrl?.trim()?.ifEmpty { null } ?: return null
        val uri = runCatching { java.net.URI(url) }.getOrNull()
        require(
            url.length <= 500 &&
                uri != null && uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank(),
        ) {
            "$slot: Image URL must be an https link of at most 500 characters."
        }
        return url
    }

    private fun validateHands(request: DeckPlayerRequest, slot: String) {
        require(request.throwHand != Handedness.SWITCH) {
            "$slot: Throwing hand cannot be SWITCH."
        }
    }
}
