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
5. Copy the Client ID, then open the app, go to **Settings & sync**, paste it, and tap **Back up to Drive**.

The app only asks for the `drive.appdata` scope. It can't see any of your other Drive files.

Tip: if the Google popup misbehaves inside the home-screen app, do the sync from a normal Safari tab once.

## Backups

Safari can clear site data if you don't use an app for a long time. Back up to Drive after editing, or use **Export JSON**.

## Run locally

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

## How the chit maths works

Example: 2L chit, 10 members, 10 months, installment = 2L / 10 = 20K.

- **Month 1**: no auction, the agent takes the whole pot. Everyone pays 20K.
- **Months 2 to 9**: lowest bid wins. Discount = value - bid, split equally among members who have
  not taken the chit yet *after* that month (N - month people). Those members pay 20K minus
  their dividend. The agent and everyone who already took the chit pay the full 20K.
- **Month 10**: the last member gets the full 2L, no discount.

Each month you only record the **lowest bid**, **who won** and whether **you paid**. Dividends and your
installment are worked out for you.

### Should I take it? (FD test)

For a month and a bid, the app compares two paths:

1. **Take now**, put the money in an FD at your rate, and give up the future dividends.
2. **Wait** and collect the full pot in the last month.

It shows the rupee difference at the end, the implied yearly cost of taking now, and a **break-even bid**
(do not accept less than that). Rule: if taking now does not lose money against the FD, take it.
Months with no recorded bid assume the same discount as the month you are testing.
Set your FD rate in Settings (default 7.5%).

## Tests

```sh
node --test test/calc.test.mjs
```
