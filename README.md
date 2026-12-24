# DeckMiner catalog

Data files for DeckMiner, a free app for collecting cards and building decks. The app downloads them once and looks cards up without a connection.

This is not a card database for general use. The files hold only what DeckMiner needs, under DeckMiner's own IDs. If you want card data for your own project, go to the sources: they are complete, documented and up to date.

- Magic: The Gathering: [Scryfall](https://scryfall.com/docs/api)
- Pokémon TCG: [TCGdex](https://tcgdex.dev)
- Yu-Gi-Oh!: [YGOPRODeck](https://ygoprodeck.com/api-guide/)

## What is published

Each release has one SQLite file per game (also compressed) and `manifest.json` with checksums, sizes, counts and dates. Files hold card names, sets, collector numbers, rarities, finishes, card types and colors. They hold no images, logos, card text or prices.

Magic's prices of the last 90 days are published apart from the catalogs, in 64 small files a day (`prices-…` releases; `prices.json` in the release `prices` names the newest one). They are read from [MTGJSON](https://mtgjson.com) (MIT License), which collects them from the markets. Only Cardmarket's prices, in euros, are used. They are for reference: no offer, no advice.

A job builds the files every week. It refuses a short download, broken links between rows, and a build in which many IDs changed at once. A game that fails keeps its last file.

## IDs stay

Phones store the IDs of the cards people own, so an ID never just disappears. If a source replaces an ID, the file has an alias from the old one. If a source drops a printing, it stays and is marked as retired.

## Working on it

Node.js 22.18 or newer. `npm ci`, `npm run check`, `node src/build.ts mtg`. Run "Publish catalogs" with a game under `trial` to build only that game into a draft release.

## Legal

DeckMiner is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.

DeckMiner is not produced by, endorsed by, supported by, or affiliated with Nintendo, The Pokémon Company, Creatures, GAME FREAK, Konami, 4K Media, Scryfall, TCGdex or YGOPRODeck. Card names are used only to identify cards.

Rights holder with a concern: please open an issue in this repository.
