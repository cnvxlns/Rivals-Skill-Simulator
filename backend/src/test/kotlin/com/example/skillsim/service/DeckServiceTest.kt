package com.example.skillsim.service

import com.example.skillsim.config.DeckDataLoader
import com.example.skillsim.dto.DeckSkillRequest
import com.example.skillsim.model.Deck
import com.example.skillsim.repository.DeckRepository
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`

class DeckServiceTest {
    private val skills = DeckFixtures.repository()
    private val decks = mock(DeckRepository::class.java)
    private val weights = mapOf(DeckFixtures.STAT to 1.0)
    private val calculator = ScoreService(skills, ScoreCalculator(), weights)
    private val scoring = DeckScoreService(skills, calculator, DeckDataLoader(), weights)
    private val service = DeckService(skills, calculator, scoring, decks, weights.keys)
    private val validator = DeckFixtures.validator(skills)

    @Test
    fun `미완성 라인업의 점수는 저장과 다시 열기 및 미리보기에서 일치한다`() {
        val draftRequest = DeckFixtures.deckRequest { player ->
            when (player.slot) {
                "C" -> player.copy(playerName = "미완성 선수", skills = player.skills!!.take(1))
                "SP1" -> player.copy(skills = emptyList())
                else -> player
            }
        }
        val draft = validator.validate(draftRequest, allowIncompleteSkills = true)
        val id = 1L
        val userId = 2L
        val name = requireNotNull(draftRequest.name)
        val preview = service.score(draftRequest)
        assertThat(preview.players.map { it.slot }).contains("C").doesNotContain("SP1")
        val savedDraft = Deck(id, userId, name, draft, preview.total, Instant.EPOCH, Instant.EPOCH)
        `when`(decks.create(userId, name, draft, preview.total)).thenReturn(savedDraft)
        `when`(decks.findByIdAndUser(id, userId)).thenReturn(savedDraft)

        assertThat(service.create(draftRequest, userId).score).isEqualTo(preview)
        val loaded = service.get(id, userId)
        assertThat(loaded.score).isEqualTo(preview)
        assertThat(loaded.roster.players.single { it.slot == "C" }.playerName).isEqualTo("미완성 선수")
        assertThat(loaded.roster.players.single { it.slot == "C" }.skills).hasSize(1)
        assertThat(loaded.roster.players.single { it.slot == "SP1" }.skills).isEmpty()
        assertThat(service.scoreOf(id, userId)).isEqualTo(preview)

        val completeRequest = DeckFixtures.deckRequest()
        val complete = validator.validate(completeRequest)
        val total = scoring.score(complete).total
        val savedComplete = savedDraft.copy(roster = complete, totalScore = total)
        `when`(decks.update(id, userId, name, complete, total)).thenReturn(savedComplete)
        assertThat(service.update(id, completeRequest, userId).score?.total).isEqualTo(total)

        `when`(decks.update(id, userId, name, draft, preview.total)).thenReturn(savedDraft)
        assertThat(service.update(id, draftRequest, userId).score).isEqualTo(preview)
    }

    @Test
    fun `입력한 선수만 파트 점수와 순위에 포함한다`() {
        val empty = DeckFixtures.deckRequest { player ->
            player.copy(position = null, skills = emptyList())
        }
        val originalPlayers = requireNotNull(empty.players)
        val current = empty.copy(players = originalPlayers.map { player ->
            when (player.slot) {
                "C" -> player.copy(baseStats = mapOf(DeckFixtures.STAT to 100.0))
                "1B" -> player.copy(skills = listOf(DeckSkillRequest(skillId = "G_001", level = 1)))
                else -> player
            }
        })

        val emptyScore = service.score(empty)
        assertThat(emptyScore.total).isZero()
        assertThat(emptyScore.players).isEmpty()

        val partial = service.score(current)
        assertThat(partial.players.map { it.slot }).containsExactly("C", "1B")
        assertThat(partial.statTotal).isEqualTo(101.0)
        assertThat(partial.skillTotal).isEqualTo(1.0)
        assertThat(partial.total).isEqualTo(56.67)
        val lineup = partial.parts.single { it.part == "LINEUP" }
        assertThat(lineup.playerCount).isEqualTo(2)
        assertThat(lineup.total).isEqualTo(102.0)
    }
}
