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

The site appears at `https://<your-user>.github.io/chit-tracker/` after a minute.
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
   Under *Authorised JavaScript origins* add `https://<your-user>.github.io`.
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

- Net = prizes received - installments paid.
- Enter the actual amount paid each month (installment minus any dividend).
- Enter the prize in the month you win the auction.
- XIRR appears once you have both payments and a prize.
