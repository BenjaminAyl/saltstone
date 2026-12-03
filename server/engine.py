"""Validated action execution against Fireplace.

`GameEngine` owns one Fireplace game plus an EventRecorder. `execute()` runs
one client action for one seat and returns the ordered events it caused, or
raises `ActionError(code, message)` with the game state left untouched.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from fireplace.actions import MulliganChoice
from fireplace.exceptions import GameOver, InvalidAction
from fireplace.game import Game
from fireplace.player import Player
from hearthstone.enums import CardType, PlayState, State, Zone

from observer import EventRecorder


class ActionError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class GameEngine:
    deck1: list[str]
    hero1: str
    deck2: list[str]
    hero2: str
    seed: int | None = None
    names: tuple[str, str] = ("Player 1", "Player 2")
    game: Game = field(init=False)
    recorder: EventRecorder = field(init=False)
    action_log: list[tuple[int, dict[str, Any]]] = field(default_factory=list)  # seed + log = replayable game
    _index: dict[int, Any] | None = field(default=None, init=False, repr=False)

    # -- setup ---------------------------------------------------------
    def __post_init__(self) -> None:
        from card_pool import ensure_ready
        ensure_ready()  # card database + 2014 release data
        p1 = Player(self.names[0], list(self.deck1), self.hero1)
        p2 = Player(self.names[1], list(self.deck2), self.hero2)
        self.game = Game(players=(p1, p2), seed=self.seed)
        self.recorder = EventRecorder()
        self.game.manager.register(self.recorder)

    def start(self) -> list[dict[str, Any]]:
        self.recorder.begin()
        self.game.start()
        return self.recorder.end()

    # -- introspection -------------------------------------------------
    @property
    def players(self) -> tuple[Player, Player]:
        return self.game.players  # type: ignore[return-value]

    @property
    def finished(self) -> bool:
        return self.game.state == State.COMPLETE

    @property
    def phase(self) -> str:
        if self.finished:
            return "finished"
        if any(self.mulligan_pending(p) for p in self.players):
            return "mulligan"
        return "playing"

    def winner(self) -> Player | None:
        for p in self.players:
            if p.playstate == PlayState.WON:
                return p
        return None

    @staticmethod
    def mulligan_pending(player: Player) -> bool:
        return isinstance(player.choice, MulliganChoice)

    def entity(self, entity_id: Any) -> Any:
        if not isinstance(entity_id, int):
            raise ActionError("BAD_MESSAGE", "entity ids must be integers")
        if self._index is None:  # built once per action; lookups happen before the action mutates anything
            self._index = {e.entity_id: e for e in self.game if hasattr(e, "entity_id")}
        try:
            return self._index[entity_id]
        except KeyError:
            raise ActionError("UNKNOWN_ENTITY", f"No such entity: {entity_id}") from None

    # -- execution -----------------------------------------------------
    def execute(self, seat: int, action: dict[str, Any]) -> list[dict[str, Any]]:
        if seat not in (0, 1):
            raise ActionError("BAD_SEAT", "Seat must be 0 or 1")
        player = self.players[seat]
        kind = action.get("type")
        handler = getattr(self, f"_do_{kind}", None)
        if handler is None:
            raise ActionError("BAD_MESSAGE", f"Unknown action type: {kind!r}")
        if self.finished:
            raise ActionError("GAME_FINISHED", "The game is over")

        self._index = None
        self.recorder.begin()
        try:
            try:
                handler(player, action)
            except GameOver:
                pass
            except InvalidAction as exc:
                raise ActionError("INVALID_ACTION", str(exc)) from exc
        except BaseException:
            self.recorder.end()
            raise
        finally:
            self._index = None
        self.action_log.append((seat, dict(action)))
        events = self.recorder.end()
        if self.finished:
            winner = self.winner()
            events.append({"seq": len(events), "type": "GAME_OVER", "depth": 0,
                           **({"winner_id": winner.entity_id} if winner else {})})
        return events

    # -- guards --------------------------------------------------------
    def _require_playing(self, player: Player) -> None:
        if self.phase == "mulligan":
            raise ActionError("WRONG_PHASE", "Finish the mulligan first")
        if self.game.current_player is not player:
            raise ActionError("NOT_YOUR_TURN", "It is not your turn")
        if player.choice is not None:
            raise ActionError("CHOICE_PENDING", "Resolve your pending choice first")

    def _target(self, raw: Any, valid: list[Any], what: str) -> Any:
        target = self.entity(raw)
        if target not in valid:
            raise ActionError("INVALID_TARGET", f"That is not a valid target for {what}")
        return target

    # -- actions -------------------------------------------------------
    def _do_mulligan(self, player: Player, action: dict[str, Any]) -> None:
        if not self.mulligan_pending(player):
            raise ActionError("WRONG_PHASE", "You are not in the mulligan")
        choice = player.choice
        ids = action.get("replace_ids") or []
        cards = []
        for raw in ids:
            card = self.entity(raw)
            if card not in choice.cards:
                raise ActionError("INVALID_TARGET", "That card is not in your starting hand")
            if card not in cards:
                cards.append(card)
        choice.choose(*cards)

    def _do_play_card(self, player: Player, action: dict[str, Any]) -> None:
        self._require_playing(player)
        card = self.entity(action.get("card_id"))
        if card.controller is not player or card.zone != Zone.HAND:
            raise ActionError("CARD_NOT_IN_HAND", "That card is not in your hand")

        choose = None
        if card.must_choose_one:
            idx = action.get("choice")
            options = list(card.choose_cards)
            if not isinstance(idx, int) or not 0 <= idx < len(options):
                raise ActionError("CHOICE_REQUIRED", "Choose one of the card's options")
            choose = options[idx]
            if not choose.is_playable():
                raise ActionError("CHOICE_UNAVAILABLE", "That option can't be used right now")
        elif action.get("choice") is not None:
            raise ActionError("INVALID_ACTION", "This card has no choices")

        if not card.is_playable():
            self._explain_unplayable(player, card)

        target = None
        needs_target = (choose or card).requires_target()
        if needs_target:
            if action.get("target_id") is None:
                raise ActionError("TARGET_REQUIRED", "This card needs a target")
            target = self._target(action["target_id"], list(card.play_targets), "this card")
        elif action.get("target_id") is not None and card.type != CardType.SPELL:
            target = None  # ignored, like the real client

        position = action.get("position")
        if card.type == CardType.MINION:
            if position is None:
                position = len(player.field)
            if not isinstance(position, int) or not 0 <= position <= len(player.field):
                raise ActionError("INVALID_POSITION", "Invalid board position")
        else:
            position = None

        card.play(target=target, index=position, choose=choose)

    def _explain_unplayable(self, player: Player, card: Any) -> None:
        if card.cost > player.mana:
            raise ActionError("NOT_ENOUGH_MANA",
                              f"Costs {card.cost}, you have {player.mana} mana")
        if card.type == CardType.MINION and player.minion_slots <= 0:
            raise ActionError("BOARD_FULL", "Your board is full")
        raise ActionError("NOT_PLAYABLE", "That card can't be played right now")

    def _do_attack(self, player: Player, action: dict[str, Any]) -> None:
        self._require_playing(player)
        attacker = self.entity(action.get("attacker_id"))
        if attacker.controller is not player or attacker.zone != Zone.PLAY \
                or attacker.type not in (CardType.MINION, CardType.HERO):
            raise ActionError("INVALID_ATTACKER", "That can't attack")
        if not attacker.can_attack():
            if getattr(attacker, "frozen", False):
                raise ActionError("ATTACKER_FROZEN", "That character is frozen")
            if not attacker.atk:
                raise ActionError("NO_ATTACK", "That character has no attack")
            if getattr(attacker, "exhausted", False):
                raise ActionError("ATTACKER_EXHAUSTED", "That character can't attack yet")
            raise ActionError("INVALID_ATTACKER", "That can't attack right now")
        target = self.entity(action.get("target_id"))
        valid = list(attacker.attack_targets)
        if target not in valid:
            if target.controller is not player.opponent or target.zone != Zone.PLAY:
                raise ActionError("INVALID_TARGET", "Invalid attack target")
            if any(getattr(t, "taunt", False) for t in valid):
                raise ActionError("TAUNT_IN_THE_WAY", "A Taunt minion must be attacked first")
            raise ActionError("INVALID_TARGET", "That target can't be attacked")
        attacker.attack(target)

    def _do_hero_power(self, player: Player, action: dict[str, Any]) -> None:
        self._require_playing(player)
        power = player.hero.power
        if not power.is_usable():
            if power.cost > player.mana:
                raise ActionError("NOT_ENOUGH_MANA", "Not enough mana for your hero power")
            raise ActionError("HERO_POWER_USED", "Your hero power can't be used right now")
        target = None
        if power.requires_target():
            if action.get("target_id") is None:
                raise ActionError("TARGET_REQUIRED", "Your hero power needs a target")
            target = self._target(action["target_id"], list(power.play_targets), "your hero power")
        power.use(target=target)

    def _do_choose_option(self, player: Player, action: dict[str, Any]) -> None:
        if self.phase == "mulligan" and self.mulligan_pending(player):
            raise ActionError("WRONG_PHASE", "Use mulligan to resolve the mulligan")
        if self.game.current_player is not player and player.choice is None:
            raise ActionError("NOT_YOUR_TURN", "It is not your turn")
        if player.choice is None:
            raise ActionError("NO_CHOICE", "There is nothing to choose")
        idx = action.get("option_index")
        cards = list(player.choice.cards)
        if not isinstance(idx, int) or not 0 <= idx < len(cards):
            raise ActionError("INVALID_TARGET", "Invalid option")
        player.choice.choose(cards[idx])

    def _do_end_turn(self, player: Player, action: dict[str, Any]) -> None:
        self._require_playing(player)
        self.game.end_turn()

    def _do_concede(self, player: Player, action: dict[str, Any]) -> None:
        player.concede()
