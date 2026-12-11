# TailExit

Exit-liquidity risk grades for long-tail Solana markets.

Know the cost of leaving before you enter. TailExit grades
exit difficulty for Solana ecosystem tokens and tokenized stocks. It also
covers Solana meme coins. A mint check shows who can mint or freeze balances.
It also shows supply held by the largest accounts.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail)
by CoinGecko API and Superteam, Analytics, Data and Media track. Solo build,
December 2026. Live demo: https://dogsme.github.io/tailexit/

![Landing page with live market summary](assets/screenshot-landing.png)

## What it does

- **Landing summary and preview.** The summary shows markets tracked and
  combined cap. It also shows volume, median score, and the A-F distribution.
  Thinnest exits cover markets over $1M cap. The preview picks one market
  from each grade band present in the current load.
- **Markets table.** TailExit requests up to fifty markets per universe.
  CoinGecko may return fewer from `solana-ecosystem`, `xstocks-ecosystem`,
  or `solana-meme-coins`. Rows show price, cap, volume, and 7d change. They
  also show days to exit and an A to F grade. You can search, sort, and
  export CSV.
- **Position sizing.** Enter a position size and a participation rate (the
  share of daily volume you assume you can take). Every row recomputes
  days-to-exit: `position / (24h volume x participation)`.
- **Token report.** Click any row for the full breakdown: score components,
  your exit share of daily volume, and the Solana mint check.
- **Mint check for any address.** Paste a Solana mint address. TailExit
  sends it to a public mainnet RPC for a read-only lookup. The result lists
  mint and freeze authorities, supply, and decimals. It also lists the
  largest accounts and the read slot.
- **Watchlist.** Star markets and view them in one tab. TailExit stores the
  watchlist in your browser. You can export it as CSV.
- **Read-only wallet.** An optional Phantom connection shows your SOL
  balance. It can sign a plain-text watchlist note. TailExit contains no
  code that builds or sends a transaction. Signing moves no funds.

![Markets table, tokenized stocks universe](assets/screenshot-markets.png)

![Token report and live Solana mint check](assets/screenshot-report.png)

Screenshots use a CoinGecko snapshot captured 2026-12-11 16:29 UTC. That
app also uses that snapshot as its fallback. The live site fetches data on load.

## CoinGecko API use

Your browser computes each grade from these CoinGecko endpoints:

| Endpoint | Used for |
|---|---|
| `GET /coins/markets?category=...&price_change_percentage=24h,7d,30d` | The three market universes: price, market cap, volume, changes, ATH distance |
| `GET /coins/{id}` | Resolving a coin's Solana mint address from `platforms.solana` |

- No key required: the app runs on the public endpoints
  (`https://api.coingecko.com/api/v3`).
- With a key: paste a Demo or Analyst key into the settings card. TailExit
  stores it in browser local storage. It sends the key only to CoinGecko.
  This repository contains no API key.
- If a CoinGecko request fails, TailExit loads `snapshot.json`. That file
  came from the same API. A banner labels the snapshot with its capture time.
  A rate limit, timeout, or network error can cause the fallback.
- Attribution: "Data by CoinGecko" appears in the app footer area, the token
  report, and this README, linking to https://www.coingecko.com/en/api.

## Solana use

- **Onchain mint reads** use public Solana RPCs. Publicnode leads the list.
  TailExit then tries the solana.com endpoints. `getAccountInfo` reads mint
  and freeze authorities, supply, and decimals. `getTokenLargestAccounts`
  reads holder concentration. The UI reports a failed read with its error.
- **Wallet connection** uses the injected Solana provider. `connect()` gives
  the address. `getBalance` reads SOL over RPC. `signMessage` signs the
  plain-text watchlist note.
- **No transactions.** TailExit contains no code that builds or sends one.

## The grade formula

Exit score, 0 to 100, recomputed from the fields shown in the table:

| Component | Points | Rule |
|---|---|---|
| Volume / market cap | 40 | Full marks at 10% daily turnover, linear below |
| Market cap size | 25 | Log scale from $1M to $10B |
| 7d stability | 20 | Full marks inside a 5% weekly move, zero at 60% |
| Distance from ATH | 15 | Full marks at the high, zero at 95% below |

Grades run A at 80 or more, then B at 65, C at 50, and D at 35. E starts
at 20. F falls below 20. Days to exit holds volume and price steady. Treat
it as a planning floor. A good grade covers exit liquidity only.

## Setup

No build step, no dependencies. It is three static files plus a snapshot.

```bash
git clone https://github.com/dogsme/tailexit.git
cd tailexit
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` from disk also works for most features. Snapshot
fallback needs HTTP. GitHub Pages serves the live demo from `main`.

Configuration is optional. See `.env.example` for the two supported values.
You enter keys in the browser UI. This repository ships no key.

## Project structure

```
index.html      landing page and app shell
styles.css      design system (graphite neutrals, one accent, tabular figures)
app.js          CoinGecko fetching, grading, Solana RPC, wallet, export
snapshot.json   fallback data from the CoinGecko API, with capture time
assets/         screenshots and demo frames
tailexit-demo.mp4  42 second demo video with captions
```

## Honest limits

- Reported volume can be wash-traded. The grade inherits that error.
- Days to exit ignores order-book and pool depth. Pool depth from
  CoinGecko onchain endpoints is the first roadmap item.
- Use TailExit as a research screen. It gives no investment advice. It
  also gives no safety audit.
- TailExit has no reported users or revenue. I built it on 11 December
  2026, during the hackathon window.

## Roadmap

1. Pool-level depth from CoinGecko onchain endpoints, so days-to-exit uses
   executable depth instead of reported volume.
2. Portfolio view: grade a wallet's actual holdings as one book.
3. Grade-drop alerts for watchlisted markets.

## License

MIT. Market data by [CoinGecko](https://www.coingecko.com/en/api).
