# Chit Tracker

A tiny offline-first web app (PWA) to track chit funds on your iPhone. No build step, no dependencies.

- **Data**: stored on your phone (localStorage). Works offline.
- **Sync**: one tap backs up to / restores from your own Google Drive (hidden app folder).
- **Tracks**: chit details, monthly payments, dividends, prize received, net position, XIRR.

## 1. Host it (free, GitHub Pages)

```sh
gh repo create chit-tracker --public --source=. --push
gh api -X POST repos/:owner/chit-tracker/pages -f "source[branch]=main" -f "source[path]=/"
```

The site appears at `https://prasannavenkatesh08.github.io/chit-tracker/` after a minute.
The repo contains only code. Your financial data never goes in git, it stays on your phone and in your Drive.

### Private hosting (repo private, page locked to you): Cloudflare Pages + Access

GitHub Pages cannot host a private repo on a free account, so use Cloudflare (free):

1. <https://dash.cloudflare.com/> > **Workers & Pages > Create > Pages > Connect to Git**, pick the private
   `chit-tracker` repo. Framework preset **None**, build command empty, output directory `/`. Every push to `main` redeploys.
2. Your site is `https://chit-tracker.pages.dev` (or the name you chose).
3. **Zero Trust > Access > Applications > Add > Self-hosted**: domain `chit-tracker.pages.dev`,
   policy **Allow** where *Emails* is your email. Set the session duration to the longest allowed (so you log in rarely).
4. In Google Cloud add `https://chit-tracker.pages.dev` to *Authorised JavaScript origins* (see section 3).
5. Also lock the preview URLs: add `*.chit-tracker.pages.dev` to the same Access application.

## 2. Install on iPhone

1. Open the URL in **Safari**.
2. Share button, then **Add to Home Screen**.
3. Launch from the icon. It runs full screen and works offline.

## 3. Google Drive sync (one-time setup)

1. Go to <https://console.cloud.google.com/>, create a project.
2. **APIs & Services > Library**: enable **Google Drive API**.
3. **OAuth consent screen**: External, add yourself as a *test user*.
4. **Credentials > Create credentials > OAuth client ID > Web application**.
   Under *Authorised JavaScript origins* add `https://prasannavenkatesh08.github.io`.
5. Copy the Client ID. In the app go to **Settings & sync**, open **Google Drive account**, choose **Add new**, give it
   a name, paste the ID, **Save account**, then tap **Back up to Drive**. The ID itself is never shown on screen.
   Tip: to have an account on every device, add it to `GOOGLE_CLIENTS` in `js/config.js` (this is how **Prasanna**
   is built in), commit and push.
   A Client ID is public by design; never commit a client *secret* (the web app does not need one).

The app only asks for the `drive.appdata` scope. It can't see any of your other Drive files.

Tip: if the Google popup misbehaves inside the home-screen app, do the sync from a normal Safari tab once.

## Backups

Safari can clear site data if you don't use an app for a long time. Back up to Drive after editing, or use **Export JSON**.

## Run locally

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

## How the chit maths works

Example: 2L chit, 10 members, 10 auctions, installment = 2L / 10 = 20K.
Auctions happen every `frequency` months (set per chit; 1 = monthly, 4 = every 4 months). Interest in the
"Should I take it?" card is counted in real months: auctions left x months between auctions.

- **Month 1**: no auction, the agent takes the whole pot. Everyone pays 20K.
- **Months 2 to 9**: lowest bid wins. Discount = value - bid, split equally among members who have
  not taken the chit yet *after* that month (N - month people). Those members pay 20K minus
  their dividend. The agent and everyone who already took the chit pay the full 20K.
- **Month 10**: the last member gets the full 2L, no discount.

Each month you only record the **lowest bid**, **who won** and whether **you paid**. Dividends and your
installment are worked out for you.

### Entering what you really paid (round-off)

Tap an auction row, tick **I paid** and type the **amount you actually paid**. Your dividend is then
`installment - amount paid`, not the dividend worked out from the bid. Example: installment 50,000, the bid says
pay 25,000, the agent rounds it to 26,000, so the dividend counted is 24,000. The decision card uses the same real
dividends for auctions you already paid.

### Moving an auction date

Tap an auction row and change **Auction date** when the auction was postponed (or brought forward). The date is saved
with the chit and used everywhere (rows, month by month, next dues, overdue, returns). By default the later auctions
follow the same shift; untick the box to move only that one. Set the date back to the schedule's date to undo it.

### Month by month

**Month by month** (side menu) groups every chit by calendar month: which chits fall due, how much each month needs
("Up to" when a bid is not entered yet, because the dividend will lower it), and what you already paid.
**Home > Update next auction** jumps straight to the next auction whose bid is missing.

### Should I take it?

The card compares two paths using plain cash flows (example: 2L chit, bid 1.8L in auction 2,
so each non-taker gets 2.5K, assumed to repeat at every later auction):

- **Wait (be the last member)**: pay 20K at auction 1, 17.5K at auctions 2 to 9, 20K at auction 10.
  You put in 1,80,000 and get 2,00,000. The card shows the yearly interest that earns (about 31.6%).
- **Take at auction t for price X**: pay what the waiter pays until auction t, then the full 20K
  every auction, and get X at auction t. It shows the yearly cost of that versus waiting (about 37.5%).

It then compares both paths if the money is invested at 8%, 10%, 12%, 15% and 18%
("profit compared with investing every installment at that return"), the lowest bid worth taking at
each return, and what taking at each of the other auctions would look like.
Recorded bids always replace the constant-dividend assumption.

## Tests

```sh
node --test test/calc.test.mjs
```
