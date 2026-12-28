# DeckMiner catalog

Data files for DeckMiner, a free app for collecting cards and building decks. The app downloads them once and looks cards up without a connection.

This is not a card database for general use. The files hold only what DeckMiner needs, under DeckMiner's own IDs. If you want card data for your own project, go to the sources: they are complete, documented and up to date.

- Magic: The Gathering: [Scryfall](https://scryfall.com/docs/api)
- Pokémon TCG: [TCGdex](https://tcgdex.dev)
- Yu-Gi-Oh!: [YGOPRODeck](https://ygoprodeck.com/api-guide/)
- One Piece Card Game: [OPTCG API](https://optcgapi.com) (booster sets and starter decks, no promo or DON!! cards)

## What is published

Each release has one SQLite file per game (also compressed) and `manifest.json` with checksums, sizes, counts and dates, and `THIRD_PARTY_NOTICES.md` with the license of the TCGdex data. Files hold card names, sets, collector numbers, rarities, finishes, card types, colors, costs, the formats a card is legal in, and marks such as "draw" or "basic" that the job derives. They hold no images, logos, card text or prices.

A job builds the files every week. It refuses a short download, broken links between rows, and a build in which many IDs changed at once. A game that fails keeps its last file.

## IDs stay

Phones store the IDs of the cards people own, so an ID never just disappears. If a source replaces an ID, the file has an alias from the old one. If a source drops a printing, it stays and is marked as retired.

## Closing something at once

`switches.json` closes a game, its images, its prices or support on every phone, without an app update. It can only close.

1. Open `switches.json` on GitHub, press the pencil, and add the game's name in quotes, for example `"images": ["pokemon"]`. The names are `mtg`, `pokemon`, `yugioh` and `onepiece`; two are written `["mtg", "pokemon"]`. For support write `true`.
2. Commit to `main`, and wait for the green check. A red one means a typing mistake: correct it, because what is misspelled is not closed.
3. Phones obey at their next start, or within about 20 minutes while the app is in use. A phone without a connection obeys once it has one.

`cards` closes the whole game, its images and prices included, and deletes its file from the phone. The cards a player owns stay in the collection. To open something again, take the name out.

## Withdrawing a game

If a rights holder objects, a game can leave every phone without an app update.

First close its `cards` in `switches.json`, as above. That stops it on the phones; the steps below take its files off the internet.

1. Save the game's last `.db` file somewhere private. It is the only record of retired cards and old IDs.
2. Add the game to `WITHDRAWN` in `src/withdrawn.ts`, merge, and run "Publish catalogs".
3. Delete the game's `.db` and `.db.gz` from the older releases. They stay public until then.

App versions from before 28 December 2026 do not read `switches.json`. They only stop getting updates.

To bring the game back, first upload the saved `.db` to the latest release, so that every ID is kept. Then take the game out of `WITHDRAWN`, run the job, and open it in `switches.json`.

## Working on it

Node.js 22.18 or newer. `npm ci`, `npm run check`, `node src/build.ts mtg`. Run "Publish catalogs" with a game under `trial` to build only that game into a draft release.

## Legal

DeckMiner is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.

DeckMiner is not produced by, endorsed by, supported by, or affiliated with Nintendo, The Pokémon Company, Creatures, GAME FREAK, Konami, 4K Media, Bandai, Shueisha, Toei Animation, Scryfall, TCGdex, YGOPRODeck or OPTCG API. Card names are used only to identify cards.

Licenses and notices of the data sources: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Rights holder with a concern: please open an issue in this repository.
