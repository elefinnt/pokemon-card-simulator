import type { PokemonCard } from './pokemon'

/** A reverse is a separate print, even when the base card is already foil. */
export function asReverseHolo(card: PokemonCard): PokemonCard {
  return { ...card, foil: true, reverseHolo: true }
}
