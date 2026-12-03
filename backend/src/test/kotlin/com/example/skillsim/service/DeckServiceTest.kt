package com.example.skillsim.service

import com.example.skillsim.config.DeckDataLoader
import com.example.skillsim.model.Deck
import com.example.skillsim.repository.DeckRepository
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import org.springframework.http.HttpStatus
import org.springframework.web.server.ResponseStatusException

class DeckServiceTest {
    @Test
    fun `미완성 라인업을 저장하고 다시 열어 완성하면 채점한다`() {
        val skills = DeckFixtures.repository()
        val decks = mock(DeckRepository::class.java)
        val weights = mapOf(DeckFixtures.STAT to 1.0)
        val calculator = ScoreService(skills, ScoreCalculator(), weights)
        val scoring = DeckScoreService(skills, calculator, DeckDataLoader(), weights)
        val service = DeckService(skills, calculator, scoring, decks, weights.keys)
        val validator = DeckFixtures.validator(skills)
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
        val savedDraft = Deck(id, userId, name, draft, null, Instant.EPOCH, Instant.EPOCH)
        `when`(decks.create(userId, name, draft, null)).thenReturn(savedDraft)
        `when`(decks.findByIdAndUser(id, userId)).thenReturn(savedDraft)

        assertThat(service.create(draftRequest, userId).score).isNull()
        val loaded = service.get(id, userId)
        assertThat(loaded.score).isNull()
        assertThat(loaded.roster.players.single { it.slot == "C" }.playerName).isEqualTo("미완성 선수")
        assertThat(loaded.roster.players.single { it.slot == "C" }.skills).hasSize(1)
        assertThat(loaded.roster.players.single { it.slot == "SP1" }.skills).isEmpty()
        assertThatThrownBy { service.score(draftRequest) }
            .isInstanceOfSatisfying(ResponseStatusException::class.java) {
                assertThat(it.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
            }
        assertThatThrownBy { service.scoreOf(id, userId) }
            .isInstanceOfSatisfying(ResponseStatusException::class.java) {
                assertThat(it.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
            }

        val completeRequest = DeckFixtures.deckRequest()
        val complete = validator.validate(completeRequest)
        val total = scoring.score(complete).total
        val savedComplete = savedDraft.copy(roster = complete, totalScore = total)
        `when`(decks.update(id, userId, name, complete, total)).thenReturn(savedComplete)
        assertThat(service.update(id, completeRequest, userId).score?.total).isEqualTo(total)

        `when`(decks.update(id, userId, name, draft, null)).thenReturn(savedDraft)
        assertThat(service.update(id, draftRequest, userId).score).isNull()
    }
}
