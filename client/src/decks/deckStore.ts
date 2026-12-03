import { assets } from "../assets/AssetManager";
import type { SavedDeck } from "../assets/db";

export const listDecks = (): Promise<SavedDeck[]> => assets.db.decks.orderBy("name").toArray();

export async function saveDeck(name: string, deckCode: string, id?: number): Promise<number> {
  const row: SavedDeck = { name: name.trim() || "Untitled deck", deckCode, updated: Date.now(), ...(id ? { id } : {}) };
  return (await assets.db.decks.put(row)) as number;
}

export const deleteDeck = (id: number): Promise<void> => assets.db.decks.delete(id);
