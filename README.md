# Tiny Bridge Daily

A daily bridge-building puzzle game. A little car waits on the left cliff. The gap between the cliffs is split into bays (open spans between support posts), and each bay shows the load it must hold as a plain number. You pick planks from a tray — each plank shows its strength and its cost — and place one plank in each bay. When every bay is filled, you tap Test and the car rolls. If every plank is strong enough for its bay and the total cost fits the coin budget, the car crosses and the day ends. If one bay is too weak, the car stops safely before that bay and the game names the bay and the strength it needs. No fall, no crash, no timer.

Every day's bridge is generated in code from a stored solution that is proven to work before the day is shown: the generator picks the bay loads first, builds a tray that contains one exact set of planks that passes every bay, and sets the coin budget to that set's total cost. An automated test replays the stored solution and proves the car crosses, so no day can be impossible.

Hook (3 seconds): Build a tiny bridge in a few planks and watch the little car make it across.
Share text: My tiny bridge held! The little car crossed in Tiny Bridge Daily for 42 coins.
The Itch: nervous hope at the moment the little car rolls onto a bridge you built yourself.
Core action: tap a plank, then tap a bay to place it in 2 taps.
Next step: the big button is Share your crossing card and see tomorrow's bridge.

## Plank cost table

Cost rises with strength. One fixed table, used everywhere in the game:

| Strength | Cost (coins) |
|---------:|-------------:|
| 1 | 2 |
| 2 | 3 |
| 3 | 5 |
| 4 | 6 |
| 5 | 8 |
| 6 | 9 |
| 7 | 11 |
| 8 | 13 |
| 9 | 14 |
| 10 | 16 |
| 11 | 17 |
| 12 | 19 |

## How to play

1. Open `index.html` in a phone browser (or any browser). It works fully offline — no installs, no network.
2. Tap **Play today's bridge**. Everyone in the world gets the same bridge for the same calendar day, picked by the date in Coordinated Universal Time (UTC).
3. Each bay shows the load it must hold (for example, "needs 6"). Tap a plank in the tray, then tap an empty bay to place it — 2 taps. Tap a placed plank to return it to the tray. Placing and undoing are free and unlimited; cost only counts on the final crossing.
4. The screen always shows your total cost so far and the coin budget.
5. When every bay is filled, the big **Test** button turns on. Tap it and the car rolls bay by bay. A bay holds if its plank's strength is equal to or above the bay's load. A weak bay stops the car safely, and one plain line names the bay, its load, and the placed plank's strength. If the bridge holds but costs too much, one plain line says by how many coins it is over the budget. A crossing at or under budget wins, and the day ends — a finished day cannot be replayed as the daily.
6. Stuck? You get **2 free hints** per day. A hint names one bay whose placed plank is too weak and the smallest strength that bay needs, for example: "Bay 3 needs strength 6 or more." A hint never places a plank for you, and if no placed plank is too weak, the hint is not spent. Hints are never sold.
7. After a win, a share card shows the finished bridge, your total cost, and the budget — never the stored solution.
8. **Practice bridges** (3, 5, or 7 bays) can be played any time, with the same proven-solution rule. The **month view** shows crossed days, practice-only days, and not-yet days, saved on the device only.

## How a day is generated (the proven-solution rule)

In this exact order:

1. Pick each bay's load (bay count 3 to 7 for the daily bridge).
2. Build the stored solution: one plank per bay, each plank's strength equal to or just above its bay's load.
3. Set the coin budget to the stored solution's total cost.
4. Build the tray from the stored solution planks plus up to 3 decoy planks (weaker, or stronger-but-costlier).
5. Replay the stored solution through the test-run checker. It must cross with total cost exactly equal to the budget. A bridge that fails is regenerated with a new seed, never shown broken.

## Run the tests

```
node tests/run-tests.mjs
```

The tests cover: determinism of the daily bridge across 365 consecutive dates (same bays, loads, tray, stored solution, and budget in two runs); the stored solution crossing within budget on every generated day; placing and refusal rules (filled bay, already-placed plank, return-to-tray with exact cost); the test run (not ready until every bay is filled, a plank 1 point too weak stops the car with the bay, load, and strength named, a holding bridge 1 coin over budget does not win and the overage is stated); the hint rules (names a too-weak bay, third hint refused with state unchanged, hint not spent when no placed plank is too weak); save/load round trip for wins and practice marks; and the share card (only after a win, carries total cost, budget, and share text, never contains the stored solution).

## Files

- `index.html` — the whole game on one page: home screen, bridge screen, month view, help.
- `game.js` — all game logic plus page wiring. The pure logic (cost table, bridge generator and proof, test-run checker, hints, share card, progress save/load) sits above the "PAGE WIRING" marker and has no browser dependencies, so Node can import it for tests.
- `tests/run-tests.mjs` — the automated tests.

## Money placeholders (version 1 only)

The home screen shows a labelled banner placeholder ("Ad placeholder — Google AdMob at store stage") and a "Remove ads — $4.99, coming later" placeholder button. No real ads and no real payments are wired. Coins are a puzzle budget only — never bought, sold, or earned outside a puzzle. Hints are free and never sold.

## Known limits

- This is a small playable version 0 (v0) for testing the game loop, not a store release.
- Progress (crossed days, practice marks) is saved in the browser's local storage on the device only. Clearing the browser's site data clears it. There is no account and nothing leaves the device.
- The car crossing is a simple slide animation, not physics — by design, per the plan (no free-form physics).
- The daily bridge is picked by the UTC date, so in the evening in the Americas the "today" bridge is already the next UTC day's bridge. That matches the plan's "same for every player worldwide" rule.
- No sound, no themes, no make-a-bridge mode, no weekly card — those are later items in the plan.

## Framework swap note

The plan names Phaser (a free JavaScript framework for two-dimensional games) for the web version, with Capacitor to wrap it as a phone app later. This v0 is instead built in plain vanilla JavaScript — one page, one script file, no framework, no installs, and no external requests — so it can be opened and played offline straight from the file, and its logic can be tested directly in Node. The game rules, numbers, cost table, and required lines follow the plan exactly; only the delivery technology differs. A Phaser + Capacitor rebuild remains the store-stage path in the plan.
