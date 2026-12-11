# TailExit

Exit-liquidity risk grades for long-tail Solana markets.

Know the cost of leaving before you enter. TailExit grades
how hard the exit is for Solana ecosystem tokens, tokenized stocks (xStocks),
and Solana meme coins, then checks the token mint on Solana mainnet: who can
still mint, who can freeze balances, and how much of the supply the largest
accounts hold.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail)
by CoinGecko API and Superteam, Analytics, Data and Media track. Solo build,
December 2026. Live demo: https://dogsme.github.io/tailexit/

![Landing page with live market summary](assets/screenshot-landing.png)

## What it does

- **Landing summary and preview.** Markets tracked, combined cap and volume,
  median score, the A-F grade distribution, thinnest exits in days, and one
  representative market per grade band with its full score breakdown, all
  computed from the same load as the app.
- **Markets table.** Fifty markets per universe from CoinGecko categories
  (`solana-ecosystem`, `xstocks-ecosystem`, `solana-meme-coins`), with price,
  market cap, 24h volume, volume-to-market-cap ratio, 7d change, days to exit,
  and an A to F exit grade. Searchable, sortable, exportable to CSV.
- **Position sizing.** Enter a position size and a participation rate (the
  share of daily volume you assume you can take). Every row recomputes
  days-to-exit: `position / (24h volume x participation)`.
- **Token report.** Click any row for the full breakdown: score components,
  your exit share of daily volume, and the Solana mint check.
- **Mint check for any address.** Paste any Solana mint and read it from
  mainnet RPC: mint authority, freeze authority, supply, decimals, largest
  accounts, and the slot the read came from.
- **Watchlist.** Star markets, view them in one tab, export them. Stored in
  the browser only.
- **Read-only wallet.** Optional Phantom (or compatible) connection shows the
  SOL balance and can sign a plain-text watchlist attestation. There is no
  transaction code in this app. Signing a message moves no funds and grants
  no permissions.

![Markets table, tokenized stocks universe](assets/screenshot-markets.png)

![Token report and live Solana mint check](assets/screenshot-report.png)

Screenshots are rendered from a real CoinGecko snapshot captured
2026-12-11 16:29 UTC (the same `snapshot.json` the app falls back to), because
the build environment had no browser. The live site fetches fresh data on load.

## How CoinGecko API is used

CoinGecko data is the product. Every grade, stat, and table row is computed
in the browser from these endpoints:

| Endpoint | Used for |
|---|---|
| `GET /coins/markets?category=...&price_change_percentage=24h,7d,30d` | The three market universes: price, market cap, volume, changes, ATH distance |
| `GET /coins/{id}` | Resolving a coin's Solana mint address from `platforms.solana` |

- No key required: the app runs on the public endpoints
  (`https://api.coingecko.com/api/v3`).
- With a key: paste a Demo key (sent as `x-cg-demo-api-key`) or an
  Analyst/Pro key (sent to `https://pro-api.coingecko.com/api/v3` as
  `x-cg-pro-api-key`) into the settings card. The key is stored only in the
  visitor's browser localStorage and sent only to CoinGecko. No key is
  committed to this repository.
- Rate limits are handled honestly: if CoinGecko rate-limits the browser, the
  app falls back to `snapshot.json`, captured from the same API, and labels it
  with its capture time in a banner. It never invents numbers.
- Attribution: "Data by CoinGecko" appears in the app footer area, the token
  report, and this README, linking to https://www.coingecko.com/en/api.

## How Solana is used

- **Onchain mint reads** via Solana mainnet JSON-RPC
  (`https://api.mainnet-beta.solana.com`): `getAccountInfo` with
  `jsonParsed` encoding for mint/freeze authority, supply, and decimals;
  `getTokenLargestAccounts` for holder concentration. The public RPC
  rate-limits the largest-accounts call sometimes; the UI says so instead of
  hiding it.
- **Wallet connection** through the injected Solana provider (Phantom or
  compatible): `connect()` for the address, `getBalance` over RPC for the SOL
  balance, and `signMessage` for a plain-text watchlist attestation.
- **No real-money transactions.** The app contains no transaction-building or
  sending code at all.

## The grade, in the open

Exit score, 0 to 100, recomputed from the fields shown in the table:

| Component | Points | Rule |
|---|---|---|
| Volume / market cap | 40 | Full marks at 10% daily turnover, linear below |
| Market cap size | 25 | Log scale from $1M to $10B |
| 7d stability | 20 | Full marks inside a 5% weekly move, zero at 60% |
| Distance from ATH | 15 | Full marks at the high, zero at 95% below |

Grades: A 80+, B 65+, C 50+, D 35+, E 20+, F below 20. Days-to-exit holds
volume and price constant, which real exits do not. It is a floor, not a
forecast. A good grade says nothing about whether a token should exist.

## Setup

No build step, no dependencies. It is three static files plus a snapshot.

```bash
git clone https://github.com/dogsme/tailexit.git
cd tailexit
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk also works, except the snapshot
fallback fetch, which needs HTTP. Any static host works; the live demo is
GitHub Pages from the `main` branch.

Configuration is optional. See `.env.example` for the two supported values.
Because this is a static site, keys are entered in the browser UI rather than
read from a server environment, so no key ever ships in the repository.

## Project structure

```
index.html      landing page and app shell
styles.css      design system (graphite neutrals, one accent, tabular figures)
app.js          CoinGecko fetching, grading, Solana RPC, wallet, export
snapshot.json   labeled fallback data, captured from the CoinGecko API
assets/         screenshots and demo frames
tailexit-demo.mp4  42 second demo video with captions
```

## Honest limits

- Reported volume can be wash-traded. The grade inherits that error.
- Days-to-exit ignores order-book and pool depth. Pool-level depth from
  CoinGecko onchain endpoints is the first roadmap item.
- This is an analytics screen, not investment advice and not a safety audit.
- No users, revenue, or traction to report. It was built during the
  hackathon window, 11 December 2026.

## Roadmap

1. Pool-level depth from CoinGecko onchain endpoints, so days-to-exit uses
   executable depth instead of reported volume.
2. Portfolio view: grade a wallet's actual holdings as one book.
3. Grade-drop alerts for watchlisted markets.

## License

MIT. Market data by [CoinGecko](https://www.coingecko.com/en/api).
