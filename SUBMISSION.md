# Long Tail submission package: TailExit

Prepared 11 Dec 2026. Not submitted. Submission needs the user's Superteam
Earn login and explicit approval for the send.

## Track

Analytics, Data and Media. One project, one track.
Prizes per track: 3,000 / 2,000 / 1,250 USDC for places 1 to 3, plus API
plans for places 4 and 5.

Why this track: TailExit is a data product whose whole value is a published
risk formula over CoinGecko data, which matches the track's judging lens.
Trading would invite comparison with bots and backtesters; Consumer would
need mobile polish a solo build cannot match in the window; Seeker requires
a native Android app. Analytics also fits the builder's tokenized-stocks
background, and the xStocks universe is a first-class tab, not a bolt-on.

## Form fields, ready to paste

**Project name:** TailExit

**One-liner:** Exit-liquidity grades for long-tail Solana tokens and
tokenized stocks, computed from CoinGecko data and checked against the mint
on Solana.

**Live demo:** https://dogsme.github.io/tailexit/

**GitHub repository:** https://github.com/dogsme/tailexit

**Demo video:** tailexit-demo.mp4 in the repo root, 42 seconds, English
captions burned in. Upload to YouTube or Loom before submitting if the form
requires a hosted link, then paste that link here.

**Role of the CoinGecko API:** CoinGecko data is the product. The markets
table, hero statistics, exit grades, and days-to-exit estimates are computed
in the browser from `/coins/markets` across three categories
(solana-ecosystem, xstocks-ecosystem, solana-meme-coins), and `/coins/{id}`
resolves each asset's Solana mint address. The app runs on public endpoints
with no key, accepts a visitor's Demo or Analyst key in the browser for
higher limits, and falls back to a clearly labeled snapshot when
rate-limited. Attribution to CoinGecko appears in the app and README.

**How the project uses Solana:** Onchain mint reads from Solana mainnet RPC
(getAccountInfo, getTokenLargestAccounts) show mint authority, freeze
authority, supply, decimals, and holder concentration next to the market
grade. Optional wallet connection reads the SOL balance and signs a
plain-text watchlist attestation. No transactions are built or sent; there
is no transaction code in the app.

**Team:** Solo. X handle to confirm before submitting.

## Requirements checklist

- [x] Built during the hackathon window (11 Dec 2026, window 1 to 15 Dec)
- [x] CoinGecko API is core, endpoints listed in README
- [x] Solana integration: onchain data, wallet, message signing, no real-money tx
- [x] Live demo on GitHub Pages
- [x] Public GitHub repository under dogsme
- [x] Demo video under 3 minutes (42 seconds), English captions
- [x] README with setup, .env.example, How CoinGecko API is used, How Solana is used
- [x] Three screenshots in README and assets/
- [x] CoinGecko attribution in app and README
- [x] No fabricated metrics; snapshot fallback labeled with capture time
- [x] No committed API keys; keys live only in the visitor's browser
- [ ] Superteam Earn login and track listing submission (user action)
- [ ] Free Analyst API claim before Sun 13 Dec 2026 06:59 WIB (user action,
      form needs the Earn profile; app already supports the key when it arrives)
- [ ] Hosted video link if the form requires one (user approval to upload)

## Deadline

Target submit: Tue 15 Dec 2026, well before 23:59 WIB. Official close is
15 Dec 23:59 UTC per the track listing, which is Wed 16 Dec 06:59 WIB.
Results 22 Dec.
