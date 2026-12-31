# Finance

A tiny offline-first web app (PWA) to track your finances on your iPhone, starting with chit funds. No build step, no dependencies.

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

### The auction popup

Tap an auction card. Fields: **Date**, **Bid value**, **Winner** (Someone else / Me), **Paid**, **Paid amount**,
**Dividend** (shown live, read-only).

- **Dividend** = installment - paid amount when you typed one (50,000 installment, bid says 25,000, you paid a rounded
  26,000: dividend 24,000), otherwise it comes from the bid.
- **Date** shows the auction's current date (the calendar opens on it). Change it when an auction is moved; it is saved
  and used everywhere. The later auctions follow the shift unless you untick **Move later auctions**. Empty it, or pick
  the scheduled date again, to go back to the schedule.
- **Winner** starts as Someone else and is saved once a bid is entered (or you pick Me).

### Tax on the invested bid

In **Should I take it?** tick **Include income tax**. Boxes: **Tax slab**, **Annual income (lakh)**, **Cess & education (%)**
(4 by default). Effective rate = slab x (1 + surcharge) x (1 + cess). Surcharge applies from 50 lakh a year:
10% (50 lakh+), 15% (1 crore+), 25% (2 crore+, the new-regime cap). Leave income empty for no surcharge;
set cess to 0 to leave it out. Marginal relief is not modelled.

### Inflation

In **Should I take it?** tick **Include inflation** and type the yearly rate (6 by default). Every amount is then
counted in today's rupees: a payment or payout that comes later is divided by `(1 + inflation) ^ years`. Each result
shows what inflation took off (`− ₹X inflation`), the headings say `(after 6% inflation)`, and **More details** shows
what waiting earns after inflation. Off or 0 gives the plain numbers.

### The menu

**Home** (net position, the next auction to update, the next dues), then the **Chit Fund** group, then **Settings & sync**.
The group folds and unfolds, and holds three pages:

- **Chit List**: every chit as a card (tap one for its auctions). The **+ Add chit** button is here.
- **Expenses**: what you paid and received, with charts (below).
- **Month Report**: the month-by-month plan (below).

### Month Report

**Month Report** (Chit Fund menu) groups every chit by calendar month: which chits fall due, how much each month needs
("Up to" when a bid is not entered yet, because the dividend will lower it), and what you already paid.
**Home > Update next auction** jumps straight to the next auction whose bid is missing.

### Owner and payee

Every chit has an **Owner** (who is in the chit) and a **Payee** (who pays for it). The choices are Me (the default),
Father, Wife, Mother, Sister and Brother. When you create a chit, pick the owner: the payee follows it by itself, so
one pick is usually enough. Change the payee yourself when someone else pays (it then stays as you set it). Older chits
that had only one of the two use it for both.

To use real names, open **Settings & sync > People**, type the new words and press **Save names** (empty = the original
word, and two people can not share a name). The names are part of your data, so they travel with the Drive backup and the
JSON export. The **Expenses** page filters by payee.

### Expenses

**Expenses** (Chit Fund menu) shows what you paid into your chits and what came back, for any period and for
everyone or one payee.

- **Right now**: this month and this year, so you can see what is needed.
- **Pick a period**: this month, last month, next 3 months, this year, financial year (Apr to Mar), everything, or your own dates.
- **Paid**: what you marked paid (the amount you really paid when you typed one). **Still to pay**: unpaid auctions in the
  period (up to: an auction without a bid yet counts the full installment). **Received**: prize money of auctions you won.
  **Total due** = paid + still to pay. **Received − paid** = what is left in your hand.
- Two charts: **Paid and received by month** (bars for paid, still to pay and received) and **Where the money goes** (one row per chit).
  The charts are drawn by the app itself (no chart library), and the same numbers are in the tables below them.
- Tables by month, by chit and by person, and a few facts at the bottom (heaviest month, average per month, biggest chit).

Everything is dated by the auction it belongs to, the same as the rest of the app.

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
Recorded bids (and the amounts you really paid) always replace the assumption. For auctions with nothing recorded, the dividend is assumed in this order:

1. **Your own number** typed in *Dividend per person in other auctions*.
2. **The bid trend** (default, needs 3 auctions with a known bid, the bid you test included): discounts usually shrink as the auctions go on
   (for example 2.19L, 2.23L, 2.25L, 2.30L on a 2.4L chit means discounts of 21K, 17K, 15K, 10K), so the discount is assumed to keep changing
   by the same percentage every auction. Each later auction's discount is shared by the members still waiting, which gives its dividend.
   The page ends with a **Bid trend** section: past bids, discount %, and the next three projected bids.
   Untick *Use the bid trend for later auctions* (under *Change assumptions*) to skip it.
3. **The average** of the dividends already known plus the one for the bid you are testing (with nothing recorded yet, that is just the tested bid).

## Tests

```sh
node --test test/*.test.mjs
```
