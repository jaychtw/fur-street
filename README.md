# Fur Street · 毛爾街

Trade like an animal. / 野獸級操盤

A satirical real-time commodity exchange by Jolly Chubby Studio. Pick one of five stalls, watch the pools, and sell a rumor before it goes stale. English and Traditional Chinese are included. All money and news are fictional.

## Play

Open `index.html` in a current browser with the adjacent files intact. The single-file edition `Fur-Street.html` runs offline on its own. The game makes no network requests.

1. Choose a stall. Start with $300 plus two units of its signature product. The yellow dot on the trading floor marks your product.
2. Buy any of the five goods from the shared pools. A larger order moves the price one unit at a time. The number under each trade button is the full order total, including slippage.
3. Follow the news. A rush increases demand to 220% for 12 seconds. A harvest doubles production and reduces demand to 60% for 12 seconds. Your free units stay in your portfolio until you sell.
4. Finish the day with cash and goods. Closing worth uses the last price for every unit. Selling a large position can yield less. Carry on with the same balance, inventory and pools, or start over.

Quick Shift lasts three minutes. Full Day lasts five. Sandbox runs until you leave and allows variable speed, demand, volatility and event triggers. Select a commodity to target its rush or harvest. Tap the active headline to inspect the affected market.

Use 1–5 to select a vendor or product. P toggles pause. Esc dismisses a panel or pauses trading. Inspect the chart by pointing, touching, or focusing it and pressing the arrow keys. Settings and personal records use browser storage when available. A live run ends when the page reloads.

Use **繁** for Traditional Chinese or **EN** for English. Rising prices default to red in Traditional Chinese and green in English. Choose a color convention on the chart or in Settings to keep it across language changes and reloads.

## Economy

| Stall | Goods | Base | Seconds per unit | Volatility |
| --- | --- | ---: | ---: | ---: |
| Grillzy | Salmon | $45 | 6 | 1.35 |
| Groundhog | Potatoes | $12 | 2.5 | 0.85 |
| Rabbit | Carrot | $16 | 3 | 1.00 |
| Monkey | Bananas | $22 | 4 | 1.20 |
| Elephant | Melons | $60 | 8.5 | 1.45 |

Every 0.25 market seconds each pool loses stock to fluctuating demand. Rival vendors deliver in pairs. Spot price is base × (50 / stock) raised to the commodity's volatility, clamped between ¼ and 4 times base.

The simulation keeps a four-unit reserve. Each unit fills at the price halfway through its move and is rounded to cents. An immediate reversal visits exactly the same prices in reverse order. Free production enters the weighted average at zero cost.

The daily benchmark is the base value of the goods produced during the shift. Grade B requires positive daily P&L. Grade A requires P&L of at least 90% of the benchmark and realized profit of at least 50%. Grade S requires 135% and 75% respectively. A flat or losing day receives C. Between days, $150 buys an extra 10% of base production speed, up to three upgrades.

## Development

- `engine.js` owns the exchange, forecasts, orders and settlement. It accepts a seeded RNG for reproducible tests.
- `chart.js` draws the line and candlestick views. `street.js` handles input, the fixed-step clock and both languages. `goods.js` contains commodity icons.
- `node build.cjs` builds the standalone HTML from the local files.
- When publishing changes to `street.css` or `street.js`, update the matching `?v=` in `index.html` to the first 12 characters of the file's SHA-256 hash. This lets returning browsers fetch the latest version.
- `node --test tests/engine.test.cjs` runs the engine tests with Node 22+.
- `npm install --no-save playwright-core@1.56.1` installs the optional browser test dependency. Set `CHROME_PATH` to the Chrome executable and run `node tests/browser.cjs` to test both languages, desktop and touch layouts, settlement and sandbox.

The illustrated vendor art is adapted from the five supplied character references. Market ambience and transaction cues are represented by synthesized sound effects. The bundled Fraunces and Nunito fonts are distributed under the SIL Open Font License. See the two OFL files under `assets/`.
