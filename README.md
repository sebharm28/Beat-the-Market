# Beat the Market

An interactive classroom browser game that makes **regret in online learning** (prediction with expert advice) tangible for a seminar audience. Designed to run locally on a moderator's laptop with an optional clean projector view (`/screen`), zero backend, and zero external network requests.

## Quick Start

Requires Node.js (v20+) and [pnpm](https://pnpm.io/).

```bash
pnpm i
pnpm start
```

`pnpm start` builds the production bundle and serves it locally at `http://127.0.0.1:4173`.
For local development with hot reload, run `pnpm dev`.

## How to Moderate

1. **Setup (`/`)**: Add 1–8 teams (2–4 recommended for a 20–25 minute session), choose days per round ($T \in [2, 8]$, default $4$), pick `Human` or `AI` market mode per team, optionally toggle **Round 3** (Exponential Weights) and **Real Market Replay**, and optionally import up to 3 daily closing-price CSVs.
2. **Projector View**: Click **Projector View** in the top bar (or open `/screen` in a second browser window on the projector). Both tabs synchronize instantaneously via `BroadcastChannel` and `localStorage` with no server. Alternatively, use **Presentation** mode in a single window to hide moderator controls.
3. **Moderator Tools**:
   - **Undo** reverts the last committed action, including an accidental `UP`/`DOWN` market move.
   - **Notes** opens collapsible per-screen talking points (console only).
   - **Demo Mode**: Open `/?demo=1` to rehearse with autonomous AI teams playing through the full session.
4. **Keyboard Shortcuts**:
   - **Global**: `Space` / `→` next, `←` back, `S` scoreboard overlay, `F` fullscreen, `?` shortcut help, `Esc` close overlays.
   - **Trading Day**: `1`/`2`/`3` add chip to Bull / Bear / Trend, `Backspace` remove last chip, `A` all 10 chips on selected analyst, `Enter` lock in, `U` / `D` market UP / DOWN.
   - **Real Market** (takes precedence on that screen): `→` slow step, `←` step back, `P` play/pause, `I` instant jump to day $T$, `R` reset, `1`–`3` select instrument.

## Rules of the Game

- **Three Analysts ($N = 3$)**:
  - **Bull ▲** always predicts `UP`.
  - **Bear ▼** always predicts `DOWN`.
  - **Trend ≈** repeats yesterday's market move (predicts `UP` on Day 1 of each round).
- **Each Trading Day ($t = 1, \dots, T$)**:
  1. The active team allocates **10 chips** across the analysts, forming a distribution $p_t(i) = \text{chips}_i / 10$.
  2. The **market** (audience or AI) inspects $p_t$ and chooses `UP` or `DOWN`.
  3. Wrong analysts suffer loss $1$; right analysts suffer loss $0$. The team suffers expected loss equal to the share of chips on wrong analysts.
- **Rounds**:
  - **Round 1 ("All In")**: All 10 chips must go on a single analyst.
  - **Round 2 ("Diversify")**: Free split across analysts. After the market moves, one chip is drawn at random using a seeded RNG ("Today you followed: ..."), while scoring uses the exact expected loss.
  - **Round 3 ("Let the Algorithm Play")**: Exponential Weights plays $T$ days against the audience or AI and compares its regret with the theoretical upper bound.
  - **Real Market Replay**: Exponential Weights runs on up to 3 historical (or built-in synthetic) daily closing price series (`date,close` CSVs, supporting `YYYY-MM-DD` and `"Dec 4, 2026"` dates in any row order; unchanged days skipped).

## Fetching Real Market CSVs (`scripts/fetch_market_csv.py`)

Real price CSVs are stored locally in `data/markets/` (gitignored so real market data is never committed). You can either use the **Real Market Datasets** menu directly inside Setup (to pick CSVs from `data/markets/`, fetch new ones by ISIN/WKN, or generate synthetic series) or run the zero-dependency Python 3 script from the terminal:

```bash
# Interactive prompt (asks for ISIN/WKN, start date, end date defaulting to today)
python3 scripts/fetch_market_csv.py

# Or non-interactive CLI
python3 scripts/fetch_market_csv.py --id IE00B4L5Y983 --start 2025-12-31
python3 scripts/fetch_market_csv.py --id 870747 --start 2025-12-31 --end 2026-12-05
```

Files are saved as `data/markets/YYYY-MM-DD_HHMMSS_<SHAREID>.csv` with the resolved official instrument name, currency, ticker, and daily closing prices.

## The Math

In each round $t = 1, \dots, T$ with $N = 3$ experts, the learner chooses a distribution $p_t \in \Delta_N$ and an **adaptive adversary** (Def. 4.2) chooses losses $\ell_t \in \{0, 1\}^N$ after seeing $p_t$. The learner incurs expected loss $\hat\ell_t = p_t^\top \ell_t$ and cumulative loss $\hat L_T = \sum_{t=1}^T \hat\ell_t$, while expert $i$ incurs $L_T(i) = \sum_{t=1}^T \ell_t(i)$. **Regret** (Def. 4.1) compares the learner with the best single expert in hindsight:

$$R_T = \hat L_T - L_T^*, \qquad L_T^* = \min_{1 \le i \le N} L_T(i).$$

In Round 1, every deterministic choice suffers loss $1$ against an adversarial market ($\hat L_T = T$), while Bull and Bear always disagree ($L_T(\text{Bull}) + L_T(\text{Bear}) = T \implies L_T^* \le T/2$), forcing linear regret $R_T \ge T/2$ (**Thm. 4.7**). In Round 3 and Real Market, **Exponential Weights** (**Alg. 4.8**) initializes $w_1(i) = 1$, predicts $p_t(i) = w_t(i) / \sum_j w_t(j)$, and updates $w_{t+1}(i) = w_t(i)\exp(-\eta \ell_t(i))$ with $\eta = \sqrt{8 \ln N / T}$, guaranteeing sublinear regret $R_T \le \sqrt{(T/2)\ln N}$ (**Thm. 4.10**; $\approx 1.48$ for $T = 4, N = 3$).

## Development & Tests

```bash
pnpm test        # Vitest unit tests (math, Thm. 4.7, minimax, Hedge, CSV, replay)
pnpm test:e2e    # Playwright end-to-end session + zero-external-requests check
pnpm lint        # ESLint (including pure-engine import boundary rule)
pnpm typecheck   # TypeScript strict typecheck
pnpm build       # Production build
```

## Credits & License

Created as a recap game for the seminar talk **"Online Learning and Regret"** by **Sebastian Harm** and **Faisal Iqbal** (Seminar _Algorithms, Learning, and Games (ALG)_, Friedrich Schiller University Jena), based on Joachim Giesen, _Learning and Games_, Ch. 4.1–4.5.

- **Disclaimer**: Educational seminar game only — not financial or investment advice.
- **Privacy**: All fonts (IBM Plex Sans & IBM Plex Mono via `@fontsource`, KaTeX fonts) and assets are bundled locally. No external network requests, no analytics, no tracking, no cookies. Persistence uses browser `localStorage` only.
- **License**: MIT License — Copyright (c) 2026 Sebastian Harm. See [LICENSE](./LICENSE).
