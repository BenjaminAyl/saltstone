"""Ready-made Classic decks from the 2014 era, so you can jump straight into a game.

Each list is validated against the release pool by tests/test_decks.py.
"""
from __future__ import annotations

from hearthstone.enums import CardClass

from card_pool import CardPool
from decks import encode_deck

# (name, count) lists. Card names resolve against the Basic/Classic pool.
_DRUID = [
    ("Innervate", 2), ("Wild Growth", 2), ("Claw", 2), ("Savage Roar", 2), ("Swipe", 2),
    ("Keeper of the Grove", 2), ("Druid of the Claw", 2), ("Force of Nature", 1),
    ("Ancient of War", 1), ("Starfire", 1), ("Loot Hoarder", 2), ("Harvest Golem", 2),
    ("Chillwind Yeti", 2), ("Sen'jin Shieldmasta", 2), ("Boulderfist Ogre", 2),
    ("Big Game Hunter", 1), ("Faceless Manipulator", 1), ("Cenarius", 1),
]
_WARRIOR = [
    ("Execute", 2), ("Fiery War Axe", 2), ("Whirlwind", 2), ("Slam", 2),
    ("Shield Block", 1), ("Brawl", 1), ("Mortal Strike", 1), ("Armorsmith", 2),
    ("Acolyte of Pain", 2), ("Gurubashi Berserker", 2), ("Shieldbearer", 2),
    ("Chillwind Yeti", 2), ("Sen'jin Shieldmasta", 2), ("Harvest Golem", 2),
    ("Boulderfist Ogre", 2), ("Grommash Hellscream", 1), ("Ysera", 1), ("Alexstrasza", 1),
]

_MIRACLE_ROGUE = [
    ("Backstab", 2), ("Preparation", 2), ("Shiv", 2), ("Cold Blood", 2), ("Deadly Poison", 2),
    ("Conceal", 2), ("Eviscerate", 2), ("Sap", 2), ("Fan of Knives", 2), ("SI:7 Agent", 2),
    ("Earthen Ring Farseer", 2), ("Azure Drake", 2), ("Gadgetzan Auctioneer", 2),
    ("Bloodmage Thalnos", 1), ("Loot Hoarder", 1), ("Edwin VanCleef", 1), ("Leeroy Jenkins", 1),
]
_ZOO_WARLOCK = [
    ("Flame Imp", 2), ("Voidwalker", 2), ("Soulfire", 2), ("Power Overwhelming", 2),
    ("Abusive Sergeant", 2), ("Argent Squire", 2), ("Leper Gnome", 2), ("Young Priestess", 2),
    ("Dire Wolf Alpha", 2), ("Knife Juggler", 2), ("Harvest Golem", 2), ("Scarlet Crusader", 2),
    ("Shattered Sun Cleric", 2), ("Defender of Argus", 2), ("Doomguard", 2),
]
_HANDLOCK = [
    ("Mortal Coil", 2), ("Soulfire", 1), ("Ancient Watcher", 2),
    ("Sunfury Protector", 2), ("Ironbeak Owl", 2), ("Earthen Ring Farseer", 2), ("Hellfire", 2),
    ("Twilight Drake", 2), ("Siphon Soul", 2), ("Shadowflame", 1), ("Defender of Argus", 2),
    ("Big Game Hunter", 1), ("Faceless Manipulator", 1), ("Leeroy Jenkins", 1),
    ("Sylvanas Windrunner", 1), ("Lord Jaraxxus", 1), ("Alexstrasza", 1),
    ("Mountain Giant", 2), ("Molten Giant", 2),
]
_FREEZE_MAGE = [
    ("Mirror Image", 2), ("Ice Lance", 2), ("Arcane Intellect", 2), ("Frostbolt", 2),
    ("Doomsayer", 2), ("Loot Hoarder", 2), ("Ice Barrier", 2), ("Ice Block", 2),
    ("Frost Nova", 2), ("Acolyte of Pain", 2), ("Cone of Cold", 2), ("Fireball", 2),
    ("Blizzard", 2), ("Bloodmage Thalnos", 1), ("Pyroblast", 1), ("Archmage Antonidas", 1),
    ("Alexstrasza", 1),
]
_HUNTER = [
    ("Arcane Shot", 2), ("Leper Gnome", 2), ("Abusive Sergeant", 2), ("Starving Buzzard", 2),
    ("Explosive Trap", 2), ("Freezing Trap", 1), ("Knife Juggler", 2), ("Unleash the Hounds", 2),
    ("Eaglehorn Bow", 2), ("Animal Companion", 2), ("Kill Command", 2), ("Arcane Golem", 2),
    ("Wolfrider", 2), ("Houndmaster", 2), ("Savannah Highmane", 2), ("Leeroy Jenkins", 1),
]
_SHAMAN = [
    ("Earth Shock", 2), ("Lightning Bolt", 2), ("Flametongue Totem", 2), ("Feral Spirit", 2),
    ("Lightning Storm", 2), ("Hex", 2), ("Mana Tide Totem", 2), ("Earthen Ring Farseer", 2),
    ("Harvest Golem", 2), ("Azure Drake", 2), ("Defender of Argus", 2), ("Chillwind Yeti", 2),
    ("Sen'jin Shieldmasta", 2), ("Fire Elemental", 2), ("Bloodmage Thalnos", 1),
    ("Al'Akir the Windlord", 1),
]
_PALADIN = [
    ("Equality", 2), ("Argent Protector", 2), ("Wild Pyromancer", 2), ("Acolyte of Pain", 2),
    ("Aldor Peacekeeper", 2), ("Consecration", 2), ("Divine Favor", 2), ("Truesilver Champion", 2),
    ("Hammer of Wrath", 2), ("Azure Drake", 2), ("Repentance", 1), ("Big Game Hunter", 1),
    ("Harrison Jones", 1), ("Sylvanas Windrunner", 1), ("Cairne Bloodhoof", 1),
    ("Lay on Hands", 1), ("Guardian of Kings", 1), ("Ragnaros the Firelord", 1),
    ("Tirion Fordring", 1), ("Ysera", 1),
]
_PRIEST = [
    ("Circle of Healing", 1), ("Power Word: Shield", 2), ("Northshire Cleric", 2),
    ("Shadow Word: Pain", 2), ("Shadow Word: Death", 2), ("Thoughtsteal", 2), ("Holy Nova", 2),
    ("Earthen Ring Farseer", 2), ("Auchenai Soulpriest", 2), ("Injured Blademaster", 2),
    ("Holy Fire", 2), ("Cabal Shadow Priest", 2), ("Temple Enforcer", 2), ("Mind Control", 2),
    ("Sylvanas Windrunner", 1), ("Cairne Bloodhoof", 1), ("Ragnaros the Firelord", 1),
]
_RAMP_DRUID = [
    ("Innervate", 2), ("Wild Growth", 2), ("Wrath", 2), ("Swipe", 2), ("Keeper of the Grove", 2),
    ("Mind Control Tech", 1), ("Azure Drake", 2), ("Sunwalker", 2), ("Druid of the Claw", 2),
    ("Big Game Hunter", 1), ("Starfire", 2), ("Nourish", 2), ("Ancient of Lore", 2),
    ("Ancient of War", 2), ("Cenarius", 1), ("Ragnaros the Firelord", 1), ("Alexstrasza", 1),
    ("Ysera", 1),
]

_SHOCKADIN = [
    ("Argent Squire", 2), ("Abusive Sergeant", 2), ("Blessing of Might", 2), ("Equality", 2),
    ("Argent Protector", 2), ("Knife Juggler", 2), ("Wild Pyromancer", 2), ("Aldor Peacekeeper", 2),
    ("Scarlet Crusader", 2), ("Blood Knight", 2), ("Divine Favor", 2), ("Hammer of Wrath", 2),
    ("Consecration", 2), ("Truesilver Champion", 2), ("Defender of Argus", 1), ("Leeroy Jenkins", 1),
]
# Aggro burn Rogue popularised by the player backspace: Leeroy + Shadowstep finishes.
_BACKSPACE_ROGUE = [
    ("Backstab", 2), ("Deadly Poison", 2), ("Cold Blood", 2), ("Shadowstep", 2),
    ("Argent Squire", 2), ("Leper Gnome", 2), ("Southsea Deckhand", 2), ("Abusive Sergeant", 1),
    ("Blade Flurry", 2), ("Eviscerate", 2), ("SI:7 Agent", 2), ("Arcane Golem", 2),
    ("Defias Ringleader", 2), ("Wolfrider", 2), ("Dark Iron Dwarf", 2), ("Leeroy Jenkins", 1),
]

# key -> (display name, class, list). "druid" and "warrior" are the original two defaults.
STARTERS = {
    "druid": ("Midrange Druid", CardClass.DRUID, _DRUID),
    "ramp_druid": ("Ramp Druid", CardClass.DRUID, _RAMP_DRUID),
    "hunter": ("Buzzard Hunter", CardClass.HUNTER, _HUNTER),
    "freeze_mage": ("Freeze Mage", CardClass.MAGE, _FREEZE_MAGE),
    "paladin": ("Control Paladin", CardClass.PALADIN, _PALADIN),
    "shockadin": ("Shockadin", CardClass.PALADIN, _SHOCKADIN),
    "priest": ("Control Priest", CardClass.PRIEST, _PRIEST),
    "miracle_rogue": ("Miracle Rogue", CardClass.ROGUE, _MIRACLE_ROGUE),
    "backspace_rogue": ("Backspace Rogue", CardClass.ROGUE, _BACKSPACE_ROGUE),
    "shaman": ("Midrange Shaman", CardClass.SHAMAN, _SHAMAN),
    "zoo": ("Zoo Warlock", CardClass.WARLOCK, _ZOO_WARLOCK),
    "handlock": ("Handlock", CardClass.WARLOCK, _HANDLOCK),
    "warrior": ("Control Warrior", CardClass.WARRIOR, _WARRIOR),
}


def starter_card_ids(pool: CardPool, key: str) -> list[str]:
    _, _, entries = STARTERS[key]
    by_name = {}
    for c in pool.by_id.values():
        by_name.setdefault(c.name, c.card_id)
    ids: list[str] = []
    for name, count in entries:
        ids.extend([by_name[name]] * count)
    return ids


def starter_deck_code(pool: CardPool, key: str) -> str:
    _, card_class, _ = STARTERS[key]
    return encode_deck(pool, card_class, starter_card_ids(pool, key))
