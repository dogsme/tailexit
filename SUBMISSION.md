# Long Tail submission package: TailExit

Prepared 11 Dec 2026. Submitted on Superteam Earn on 11 Dec 2026.

## Track

Analytics, Data and Media. One project, one track.
Prizes per track: 3,000 / 2,000 / 1,250 USDC for places 1 to 3, plus API
plans for places 4 and 5.

Why this track: TailExit publishes a risk formula over CoinGecko data.
That fits the Analytics judging lens. The xStocks universe has its own tab.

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

**Role of the CoinGecko API:** Your browser computes grades from
`/coins/markets` across three categories. Those categories are
solana-ecosystem, xstocks-ecosystem, and solana-meme-coins. `/coins/{id}`
resolves each asset mint address. TailExit runs on public endpoints with
no key. You can add a Demo or Analyst key for your own limits. If a
request fails, TailExit labels a snapshot with its capture time.

**How the project uses Solana:** Public Solana RPCs read mint authority,
freeze authority, supply, and decimals. They also read holder
concentration. An optional wallet connection reads the SOL balance. It can
sign a plain-text watchlist note. TailExit builds and sends no transaction.

**Team:** Solo. X handle to confirm before submitting.

## Requirements checklist

- [x] Built during the hackathon window (11 Dec 2026, window 1 to 15 Dec)
- [x] CoinGecko API is core, endpoints listed in README
- [x] Solana integration: onchain data, wallet, message signing, no real-money tx
- [x] Live demo on GitHub Pages
- [x] Public GitHub repository under dogsme
- [x] Demo video under 3 minutes (42 seconds), English captions
- [x] README with setup, .env.example, CoinGecko API use, Solana use
- [x] Three screenshots in README and assets/
- [x] CoinGecko attribution in app and README
- [x] Snapshot fallback labeled with capture time
- [x] No committed API keys; keys live only in the visitor's browser
- [ ] Superteam Earn login and track listing submission (user action)
- [ ] Free Analyst API claim before Sun 13 Dec 2026 06:59 WIB (user action,
      form needs the Earn profile; app already supports the key when it arrives)
- [ ] Hosted video link if the form requires one (user approval to upload)

## Deadline

Target submit: Tue 15 Dec 2026, well before 23:59 WIB. Official close is
15 Dec 23:59 UTC per the track listing, which is Wed 16 Dec 06:59 WIB.
Results 22 Dec.
