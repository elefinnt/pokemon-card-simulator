# PackRip

**Rip open Pokémon booster packs — no scissors required.**

PackRip is a free pack-opening simulator built for collectors and nostalgia hunters. Pick a set, tear open a digital booster, flip your cards one by one, and build a binder that tracks every pull. Then show off your hits in the community feed, add mates, and trade the cards you're chasing. From 1999 Base Set to the latest Scarlet & Violet expansions — the chase is always on.

![PackRip home screen — pick a booster pack to open](./public/readme/home.png)

---

## Why you'll love it

- **The full rip experience** — Sealed pack → tear it open → flip cards one at a time. Confetti when you hit something special.
- **Real sets, real cards** — Curated catalogue spanning Base, Sword & Shield, and Scarlet & Violet, powered by the [Pokémon TCG API](https://pokemontcg.io/).
- **Your personal binder** — Sign in with Discord and every card you pull is saved. Track duplicates, completion %, and packs opened per set.
- **A live community** — See what everyone's pulling in real time and react to the best hits.
- **Friends & trading** — Share your friend code, build your crew, and swap the cards you need to finish a set.
- **Chase the hits** — Holos, full arts, and Ultra Rares. That little rush when the foil catches the light? We tried to capture it.

---

## See it in action

### Pick your pack

Browse classic and modern sets, filter by era, and jump straight into the one you've been wanting to rip.

![Browse packs from Base Set to Scarlet & Violet](./public/readme/modern-sets.png)

### Tear it open

Each pack gets its own artwork, glow, and animation. Tap to rip — then reveal your pulls card by card.

![Prismatic Evolutions booster pack ready to open](./public/readme/pack-ready.png)

### Build your collection

Every pull goes into your binder. Search your cards, track set completion, count your duplicates, and keep opening until the set is done.

![Collection binder tracking pulls across multiple sets](./public/readme/collection.png)

### Watch the community rip

A live feed of packs opened across PackRip in the last hour. See everyone's best pulls and drop a reaction on the bangers.

![Community feed of recent pack openings with reactions](./public/readme/community.png)

### Add friends and trade

Share your friend code to build your crew, then send and receive trade offers to complete the sets you're chasing.

![Friends list with trade offers and friend requests](./public/readme/friends.png)

---

## How it works

1. **Browse** — Pick a set from the pack picker.
2. **Sign in** — Connect with Discord to open packs and save your collection.
3. **Rip** — Tap the sealed booster and watch it tear open.
4. **Reveal** — Flip each card to see its Cardmarket 30-day average in euros and TCGplayer market value in US dollars when available. Select a card in the summary to see each source's update date.
5. **Collect** — Check your binder, chase completion, open another.
6. **Share & trade** — Post to the community feed, add friends, and trade for the cards you're missing.

---

## Sets available

| Era | Highlights |
| --- | --- |
| **Classic (1999–2005)** | Base Set, Jungle, Fossil, Team Rocket, Neo Genesis, Skyridge & more |
| **XY & Sun & Moon** | Evolutions, Generations, Hidden Fates, Cosmic Eclipse & more |
| **Sword & Shield** | Champion's Path, Evolving Skies, Brilliant Stars, Lost Origin, Crown Zenith & more |
| **Scarlet & Violet** | 151, Paldean Fates, Prismatic Evolutions, Destined Rivals & more |
| **Mega Evolution** | Mega Evolution, Phantasmal Flames, 30th Celebration, Pitch Black & more |

Delta Reign is included, and Hidden Fates and Shining Fates each include their
Shiny Vault in both pack pulls and the collection binder.

---

## Run it locally

Want to spin it up on your machine? You'll need [Node.js](https://nodejs.org/) and [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) and start ripping.

For Discord sign-in, cloud collection saving, friends, and trading, copy `.env.example` to `.env` and fill in your credentials (Discord OAuth + a MySQL `DATABASE_URL`). A Pokémon TCG API key is optional but recommended for higher rate limits.

Card reveals, pack summaries and binder previews show the Cardmarket 30-day
average in EUR and the TCGplayer market price in USD. The server uses
[TCGdex](https://tcgdex.dev/markets-prices) for Base Set and recent expansions
missing price guides in the [Pokémon TCG API](https://docs.pokemontcg.io/api-reference/cards/card-object/).
Other sets use the Pokémon TCG API. Dated prices are available before a live
refresh completes. Refreshes are cached for a day and TCGdex lookups are
limited to the cards in view. A dash indicates a missing quote for that print.
Run `pnpm snapshot:prices` to refresh the fallback file or
`pnpm snapshot:prices me2pt5 me6` to refresh specific sets.

Before deploying, run `pnpm db:setup-pack-limits` to create the shared cooldown
counter table. See [usage controls](./docs/usage-controls.md) for limits, Vercel
firewall recommendations, and the opening-only pause switch.

---

## Disclaimer

PackRip is a fan-made simulator for entertainment only. It is not affiliated with, endorsed by, or connected to The Pokémon Company, Nintendo, Creatures Inc., or GAME FREAK. Card images and set data are sourced from the Pokémon TCG API.

---

<p align="center">
  <strong>Pick a pack. Chase the hit. Fill the binder.</strong>
</p>
