// Mirrors server/serializer.py and server/protocol.py. Bump PROTOCOL_VERSION together.
export const PROTOCOL_VERSION = 1;

export interface MinionState {
  entity_id: number;
  card_id: string;
  position: number;
  cost: number;
  atk: number;
  health: number;
  max_health: number;
  damaged: boolean;
  taunt: boolean;
  divine_shield: boolean;
  charge: boolean;
  windfury: boolean;
  stealth: boolean;
  frozen: boolean;
  silenced: boolean;
  poisonous: boolean;
  can_attack: boolean;
}

export interface HandCard {
  entity_id: number;
  card_id: string;
  type: string;
  cost: number;
  atk?: number;
  health?: number;
  durability?: number | null;
}

export interface HeroState {
  entity_id: number;
  card_id: string;
  atk: number;
  health: number;
  max_health: number;
  armor: number;
  frozen: boolean;
  can_attack: boolean;
  weapon: { entity_id: number; card_id: string; atk: number; durability: number | null } | null;
  power: { entity_id: number; card_id: string; cost: number; used: boolean } | null;
}

export interface PlayerState {
  seat: number;
  entity_id: number;
  name: string;
  hero: HeroState;
  mana: number;
  max_mana: number;
  overload_next: number;
  board: MinionState[];
  hand_count: number;
  deck_count: number;
  secret_count: number;
  hand?: HandCard[];
  secrets?: { entity_id: number; card_id: string }[];
}

export interface GameState {
  phase: "mulligan" | "playing" | "finished";
  turn: number;
  current_seat: number | null;
  winner_seat: number | null;
  me: PlayerState;
  opponent: PlayerState;
  mulligan_done: { me: boolean; opponent: boolean };
}

export interface LegalPlay {
  card_id: number;
  positions?: number[];
  choices?: { index: number; targets: number[] }[];
  targets: number[];
}

export interface Legal {
  play: LegalPlay[];
  attack: { attacker_id: number; targets: number[] }[];
  hero_power: { power_id: number; targets: number[] } | null;
  end_turn: boolean;
  mulligan: { card_ids: number[] } | null;
  choice: { options: number[] } | null;
}

export type GameEventType =
  | "TURN_START" | "TURN_END" | "CARD_DRAWN" | "CARD_PLAYED" | "MINION_SUMMONED"
  | "WEAPON_EQUIPPED" | "ATTACK" | "HERO_POWER" | "DAMAGE_DEALT" | "HEALED" | "BUFFED"
  | "SILENCED" | "SECRET_TRIGGERED" | "DEATH" | "FATIGUE" | "GAME_OVER";

export interface GameEvent {
  seq: number;
  type: GameEventType;
  depth: number;
  cause?: number;
  entity_id?: number;
  card_id?: string;
  source_id?: number;
  target_id?: number;
  owner_id?: number;
  amount?: number;
  position?: number;
  winner_id?: number;
}

export interface RoomInfo {
  type: "room";
  room_id: string;
  seat: number;
  phase: string;
  players: { name: string; ready: boolean; connected: boolean }[];
}

export interface UpdateMsg {
  type: "update";
  seq: number;
  state: GameState;
  events: GameEvent[];
  legal: Legal;
  request_id?: string;
}

export interface SnapshotMsg {
  type: "snapshot";
  seq: number;
  state: GameState;
  legal: Legal;
}

export interface ErrorMsg {
  type: "error";
  code: string;
  message: string;
  request_id?: string;
  problems?: { code: string; message: string; cards?: string[] }[];
}

export type ServerMsg = RoomInfo | UpdateMsg | SnapshotMsg | ErrorMsg | { type: "pong" };

export type ClientAction =
  | { type: "mulligan"; replace_ids: number[] }
  | { type: "play_card"; card_id: number; target_id?: number; position?: number; choice?: number }
  | { type: "attack"; attacker_id: number; target_id: number }
  | { type: "hero_power"; target_id?: number }
  | { type: "choose_option"; option_index: number }
  | { type: "end_turn" }
  | { type: "concede" };
