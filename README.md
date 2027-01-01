# MyTracker

A personal tracker you install on your phone, with three apps in one:

- **My Money**: expenses, income, transfers, accounts, budgets and shared group expenses.
- **My Food**: a food diary with a daily calorie goal and insights.
- **MyPlate**: meal planning with the people you cook for.

Version **1.4.0** · API **v1**

## Core features

**My Money**
- Add expenses, income, refunds and transfers; search or create categories as you go.
- Payment accounts (cash, bank, cards, loans) with balances, due dates and a default account.
- Monthly budgets by category, spending insights and a ledger.
- Groups: split expenses with others, see who owes whom, and settle up. Invite people by email, or share
  a 6-character join code.
- Snap a bill and let AI fill in the transaction for you to review.
- [Connect an AI assistant](#connect-an-ai-assistant-mcp) such as Claude, ChatGPT or Muse to ask about your spending and log
  transactions, which wait for you to confirm them.

**My Food**
- Log meals from a shared food catalogue, or snap a photo and let AI find the foods.
- A daily calorie goal, a diary by date, and insights such as averages and streaks.

**MyPlate**
- **Kitchens**: My Kitchen is just for you; shared kitchens are for a partner, family or flatmates. Invite
  people by email, or share a 6-character join code.
- **Plan**: a week of meals per kitchen, with who's cooking, who's eating, sides, leftovers, and copying last week.
- **Today**: what's on your plate and tonight's prep for tomorrow (soak the rajma), ticked off together.
- **Cart**: a shared grocery list sorted by aisle, with "go live" so others see you're shopping.
- **Ideas**: a wishlist, plus voting in shared kitchens; import a recipe from a link.

**Everywhere**
- Works offline and opens instantly. Changes save on the phone first and sync in the background.
- Sign in with Google. One sync status for all three apps in your profile.

## Connect an AI assistant (MCP)

MyTracker has an [MCP](https://modelcontextprotocol.io) server, so an AI assistant can work with **My Money** and log
meals to **My Food** for you.
The public guide is at [mytracker.akhilnadhpc.in/mcp](https://mytracker.akhilnadhpc.in/mcp).

```
https://mytracker.akhilnadhpc.in/api/mcp
```

1. Give your assistant this address: ask it to "Connect to MyTracker MCP" with the address, or add it in its settings.
2. A MyTracker page opens. Check the account and choose **Allow**; sign in with Google if you aren't signed in.
3. Ask: "Summarize my spending this month from MyTracker."
4. Optional: if it can read your email and run scheduled tasks, ask it to look for transactions every day and suggest
   them to MyTracker.

| Assistant | Where to add it |
|---|---|
| Claude (web, desktop, mobile) | Customize → Connectors → Add → Add custom connector, then paste the address |
| ChatGPT (paid plans, web) | Plugins → + → Add custom MCP server, then paste the address and choose OAuth |
| Muse | Ask in a chat to add a custom connector for the address. New there, so it may not work for everyone |
| Claude Code | `claude mcp add --scope user --transport http mytracker https://mytracker.akhilnadhpc.in/api/mcp`, then `/mcp` |
| Any other agent | Add a remote MCP server: Streamable HTTP, with OAuth sign-in |

### For AI agents

- **Transport:** Streamable HTTP at `/api/mcp`, stateless. **Sign-in:** OAuth 2.1 with PKCE. An unsigned request gets a
  `401` that points to the sign-in details, and clients can register themselves.
- **Plain-text guide:** [`/llms.txt`](https://mytracker.akhilnadhpc.in/llms.txt).
- **Give the user's time zone** (such as `Asia/Kolkata`), and get ids from `list_accounts_and_categories` before
  suggesting anything.
- **Pass `source_reference`** (such as the email's message id) when suggesting a transaction found somewhere, so the same
  one is never suggested twice.

| Tool | What it does |
|---|---|
| `get_started` | A welcome to show the user, with two offers to look for transactions in their email |
| `list_accounts_and_categories` | The user's accounts and categories, with their ids |
| `list_transactions` | Personal transactions between two dates, up to a year, with totals |
| `get_budget` | Budget, spent and left for a day, month or year, in total and by category |
| `suggest_transaction` | Suggests an expense, income, refund or transfer |
| `suggest_transaction_change` | Suggests changing a transaction |
| `list_waiting_suggestions` | What still waits for the user's review |
| `list_notifications` | What waits in the app's bell, to remind the user of: suggestions, payments due within a week, invitations, a budget that isn't set up, and evening reminders. Read-only |
| `log_meal` | Logs a meal of one or more foods to the food diary, at once. Each food needs a name and calories, which the assistant works out; weight, protein, carbs and fat are optional. It takes no photos: the assistant reads those itself |

Two saved prompts, **Daily email check** and **Sweep my email now**, appear in assistants that support MCP prompts.
Assistants are told to read email only after the user says yes.

### The user stays in control

- Suggested transactions wait in **Review** and count only once the user confirms them. A transaction an assistant added is then
  marked **Added by AI**, with the assistant's name.
- Assistants cannot delete anything; that is done in the app.
- Meals go straight into the diary, marked **Added by AI** with the assistant's name, and the bell tells the user.
- Assistants cannot see group expenses, or anything in My Food or MyPlate beyond what the bell says, such as an
  invitation or a streak about to end.
- **Your profile → Connected AI assistants** lists them, and **Disconnect** ends access at once.
- The server uses no AI model of its own for this. What an assistant reads goes to the company that runs it.

## How it works

```
┌──────────────────────────── Phone / browser (PWA) ────────────────────────────┐
│  Screens ──read/write──> local database (IndexedDB), one per app and account   │
│                               │                                                │
│                     sync in the background, per app                            │
└───────────────────────────────┼────────────────────────────────────────────────┘
                                │ HTTPS  /api/v1/...
┌───────────────────────────────▼────────────── FastAPI ─────────────────────────┐
│  /auth   /money   /food   /plate   /sync/money   /sync/food   /sync/plate      │
│  Sign-in, access rules and business rules (splits, kitchens) live here.        │
└───────────────────────────────┼────────────────────────────────────────────────┘
                                │ SQLAlchemy
                          PostgreSQL (Supabase)
```


## Repository layout

```
front-end/            React + TypeScript + Vite PWA
  src/db, src/food/db.ts, src/plate/store.ts   local databases
  src/sync            sync engine and the per-app sync runners
  src/plate           MyPlate (local-first API, sync, sheets)
  src/pages           screens
back-end/             FastAPI
  app/versions.py     API versions
  app/assistant/      MCP server for AI assistants: sign-in, tools, connections
  app/notifications.py  what waits in the bell, for AI assistants to remind of
  app/suggestions.py  what assistants suggest, held until the user confirms
  app/memberships.py  joining a group or kitchen: email invites and join codes
  app/routers_*.py    routes per app; app/sync.py for money/food sync
  migrations/         Alembic database migrations
  tests/              pytest
```

**Tech:** React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, Dexie (IndexedDB), vite-plugin-pwa ·
FastAPI, SQLAlchemy 2, Alembic, PostgreSQL · Playwright and Vitest for front-end tests, pytest for the back-end.

## Run it locally

You need **Node.js 20.19+**, **Python 3.12+** with [uv](https://docs.astral.sh/uv/), a PostgreSQL database
(Supabase works) and a **Google OAuth Web client ID** (Google Cloud Console → Credentials → OAuth client ID →
Web application; add `http://localhost:5173` under Authorized JavaScript origins).

```bash
# back-end
cd back-end
cp .env.example .env              # fill in your own values
uv sync
uv run alembic upgrade head       # create or update the tables
uv run uvicorn app.main:app --reload --port 8000

# front-end (second terminal)
cd front-end
cp .env.example .env              # set your Google client ID
npm install
npm run dev                       # http://localhost:5173
```

API docs: http://localhost:8000/docs · health check: http://localhost:8000/health

## Configuration

Secrets go only in `back-end/.env` (git-ignored) or your host's environment settings. Never commit them, and never
put them in `front-end/.env`: everything there ends up in the browser. The values below are placeholders.

| Key | Where | Secret | Example (placeholder) | What it is |
|---|---|---|---|---|
| `DATABASE_URL` | back-end | **yes** | `postgresql+psycopg://<user>:<password>@<host>:5432/<db>` | PostgreSQL connection |
| `GOOGLE_CLIENT_ID` | back-end | no | `<google-client-id>` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | back-end | **yes** | `<google-client-secret>` | Same Google client. Only needed for AI assistants |
| `MCP_SIGNING_KEY` | back-end | **yes** | `<long-random-text>` | Signs and encrypts assistant connections; changing it disconnects them all |
| `CORS_ORIGINS` | back-end | no | `["<front-end-origin>"]` | Front-end origins allowed to call the API |
| `APP_URL` | back-end | no | `<front-end-origin>` | The front-end's address |
| `EXPENSE_AI_PROVIDER` | back-end | no | `<provider>` | AI provider for bill and food photos |
| `EXPENSE_AI_MODEL` | back-end | no | `<model-name>` | AI model (must accept images) |
| `DEEPSEEK_API_KEY` | back-end | **yes** | `<deepseek-key>` | Key for the DeepSeek provider |
| `NVIDIA_API_KEY` | back-end | **yes** | `<nvidia-key>` | Key for the NVIDIA provider |
| `NVIDIA_BASE_URL` | back-end | no | `<nvidia-endpoint>` | NVIDIA endpoint |
| `VITE_GOOGLE_CLIENT_ID` | front-end | no (public) | `<google-client-id>` | Same Google client ID |
| `VITE_API_URL` | front-end | no | `<api-origin>/api` | API root, without the version |

The assistant connection is off until `GOOGLE_CLIENT_SECRET` and `MCP_SIGNING_KEY` are both set. It also needs `APP_URL` to
be the site's real address, and the Google client to have `<api-origin>/api/mcp/auth/callback` under **Authorized redirect
URIs** (`http://localhost:8000/api/mcp/auth/callback` when run locally).

AI requests and responses, including photos, are kept on the server for auditing, so restrict database access and
set a retention policy.

## Deploy (Vercel)

`vercel.json` deploys `front-end/` and `back-end/` as two services in one project, with `/api/*` going to the
API. Set the keys from **Configuration** in **Project Settings → Environment Variables** and mark the secret ones
sensitive. Front-end and API share one origin there, so the API root is just `/api` and no extra CORS origin is
needed. Add the site's address to the Google client's authorized origins. Run `uv run alembic upgrade head`
against the database before deploying a new version.

## Android app (Google Play)

`android/` is a Trusted Web Activity made with [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap): a
small Android app (`in.akhilnadhpc.mytracker`) that opens `https://mytracker.akhilnadhpc.in` full screen in
Chrome. Web updates reach the app without a new Play release; rebuild only to change the app's name, icon,
colours or version. `front-end/public/.well-known/assetlinks.json` proves the site and app belong together;
without it the app shows a browser address bar.

The upload key `android/android.keystore` and its passwords in `android/keystore.properties` are git-ignored.
Back both up somewhere safe: without them you cannot ship updates (Play support can reset a lost upload key,
slowly).

To rebuild, with Bubblewrap installed (`npm i -g @bubblewrap/cli`) and JDK 17 plus the Android SDK set in
`~/.bubblewrap/config.json`, raise `appVersionCode` (and `appVersionName`) in `android/twa-manifest.json`, then in
PowerShell:

```powershell
cd android
bubblewrap update --skipVersionUpgrade
$p = Get-Content keystore.properties | ConvertFrom-StringData
$env:BUBBLEWRAP_KEYSTORE_PASSWORD = $p.storePassword; $env:BUBBLEWRAP_KEY_PASSWORD = $p.keyPassword
$env:NoDefaultCurrentDirectoryInExePath = $null   # lets Bubblewrap run gradlew.bat
$env:PATH = "$env:USERPROFILE\.bubblewrap\jdk\jdk-17.0.21.1+2\bin;$env:PATH"   # jarsigner
bubblewrap build --skipPwaValidation
```

Upload `app-release-bundle.aab` to Play Console; `app-release-signed.apk` is for installing on a phone directly.
After the first upload, copy the **app signing key** SHA-256 from Play Console → Test and release → App integrity
and add it to `sha256_cert_fingerprints` in `assetlinks.json`, next to the upload key's, then redeploy the site.

## Tests

```bash
cd back-end && uv run pytest          # API and migrations

cd front-end
npm test                              # unit tests
npx playwright install chromium       # once
npm run e2e                           # app flows and offline use
npm run e2e:sync                      # full stack against a throwaway test API and SQLite database
npm run e2e:pwa                       # installable and reloads offline
```

The browser tests use fake sign-ins against a test-only server; they never touch your real database or Google.


## Changelog

### 1.4.0 (2026-12-31)
  - **One page layout in every app:** the title, back button and actions sit in a bar that stays and shrinks as you
    scroll, a page's period, filter or total comes next, and the content lies on a rounded sheet. Transactions show
    their category with an icon. Home screens have no title: today's main figure stands there instead.
  - **New font:** every app now uses Geist.
  - **New version message** also appears for a deploy that keeps the version number: the app compares its commit id
    with the server's.
  - **Pull to refresh:** every page stretches like a rubber band when a swipe reaches its top or bottom. At the top,
    pull past the limit and let go to reload the app.
  - **Review** adds every suggestion at once with **Add all**, or one from the list with its tick. Possible
    duplicates and outdated ones wait for you to look. The ledger's bar for it is one line.
  - **Connected AI assistants** are kept on the device, so your profile shows them at once and offline.

### 1.3.5 (2026-12-31)
  - **Log meals through your AI assistant:** tell it what you ate or send it a photo, and the foods and calories go
    straight into My Food, marked **Added by AI**, with a notification.
  - **Delete a food** from the diary.
  - **Add a missing food:** when a search in My Food doesn't find it, add it to the shared catalogue with its
    name, category and food type. Nutrition is optional, and calories left empty are calculated from protein,
    carbs and fat.
  - **My Food and My Plate are open to everyone**, on the free plan too.
  - **AI assistants can no longer suggest deleting a transaction.** Delete it in the app instead.
  - The **top bar stays in place** while you scroll.
  - Run `uv run alembic upgrade head` **before** deploying this version.

### 1.3.4 (2026-12-31)
  - **Added by AI:** a transaction an assistant suggested says so, with the assistant's name, once confirmed.
  - **Connecting takes one click** for someone already signed in to MyTracker in that browser; **Use another
    account** goes to Google.
  - **Review works offline:** suggestions are kept on the device. Editing, confirming and dismissing are
    instant and sync in the background; anything the server refuses is undone and says why.
  - **One top bar for all apps**, in the colour of the app in use: tap the app's name to switch, the picture
    for your profile, or the bell for notifications. **MyTracker** leads home.
  - **Your profile opens in the bar** from any screen, with sync, AI assistants, sessions and FAQ in one
    place. It has no page of its own any more. The FAQ pages keep both bars when you are signed in.
  - **Notifications from every app in one place:** AI suggestions, payments due, group and kitchen invites, a
    streak about to end, and My Plate's pre-prep reminder. They stay until dealt with.
  - Installing the app and new versions still show as messages above the menu, and stay there.
  - **Welcome after connecting:** the assistant introduces MyTracker and offers to look for transactions in
    your email, daily or once, asking first.
  - AI assistants **stay connected**: access lasts 30 days and renews itself, so daily tasks no longer need
    you to sign in again. Disconnecting still works at once.
  - The public **MCP page** is easier to find in searches and for AI assistants, and answers common questions.
  - **Export a budget report** asks for a monthly budget and one allocated category first, with buttons to set
    them up.
  - Fixed: the page to allow an assistant was empty for anyone who had used the app in that browser.

### 1.3.3 (2026-12-30)
  - **Connect an AI assistant** such as Claude, ChatGPT or Muse through MCP (`/api/mcp`). It can read
    personal transactions and budgets and suggest changes. It is on only when `GOOGLE_CLIENT_SECRET`
    and `MCP_SIGNING_KEY` are set, and it needs `APP_URL` to be the app's real address.
  - **Review:** what an assistant wants to add, change or delete waits until you confirm it.
  - A public page at `/mcp` explains how to connect. **Personal** lists the connected assistants, each
    with a Disconnect button, and the privacy policy covers them.
  - **New sign-in page** with the app's icon, for money, food (early access) and habits (coming soon).
  - The **new version message** stays until the app is refreshed.
  - Deposit and loan accounts accept only transfers on the server too.

### 1.3.2 (2026-12-30)
  - **Budgets and Allocate:** the Month / Year toggle sits beside the date, in the Export button's
    colours, and **Modify allocation** has an edit icon. Narrow phones show a short month name.

### 1.3.1 (2026-12-30)
  - **Export a budget report** offers a calendar year, this month or the last 3 months; choosing
    dates is gone. The API still accepts them for apps on 1.3.0.

### 1.3.0 (2026-12-30)
  - **Export a budget report:** **Export** on the budget pages makes a PDF for a calendar year, this
    month, the last 3 months or chosen dates (up to a year). It opens in the app first; download it
    if you want it. Spending is coloured green, yellow (from 85%) or red against the budget. The
    server draws it (`back-end/app/reports/`), so it needs a connection. Budgets are the current
    ones, as earlier amounts are not kept.
  - **Budgets and Allocate are separate pages.** Allocate (`/money/budgets/allocate`) opens from
    "Where it's going"; the monthly budget is set and changed on Budgets only. Both share a Month /
    Year toggle and Export. "+ Add budget" is gone.
  - New users are asked to **set a budget** first, and to allocate to a category to see insights.
  - **Transaction time** is set with a thumbwheel: tap the hour or minute, then turn, press or
    scroll the wheel.
  - **Spend vs. pace** can go back in time: hover, swipe or tap a day to see how things stood then.
    The line no longer flattens once the limit is passed.
  - **New version message:** any screen offers to refresh when a newer version is deployed, until
    dismissed. Refreshing waits for the new build to install, so it no longer reopens the old one.
    It compares version numbers, so **raise the version with every release**.
  - Browser tests run against their own build, away from the dev server and any local API.
  - New packages: `fpdf2` and `tzdata` (back end), `pdfjs-dist` (front end).

### 1.2.11 (2026-12-10)
  - **Access:** members see only **My Money** by default. **My Plate** (and My Food) are for
    admins and owners. Run `uv run alembic upgrade head` to apply it to an existing database.
    Members already using My Plate lose access; their kitchens and meals stay in the database.
  - Without a saved answer from the server (e.g. offline before the first sign-in), the app
    now assumes My Money only.

### 1.2.10 (2026-12-10)
  - **Privacy policy** at `/privacy` and **Delete your account** at `/delete-account`: public
    pages (no sign-in) for the Google Play listing. They say what MyTracker collects, who can see
    it, and how to ask for the account and all its data to be deleted (by email, done within 30
    days). The contact email is set in `front-end/src/lib/contact.ts`.
  - Profile has a **Privacy** section linking to both, and the sign-in page links to the policy.
  - `npx playwright test -c playwright.store.config.ts` (in `front-end/`) fills a sample
    account and saves the Play Store phone screenshots (1080×1920) and the 1024×500 feature
    graphic to `front-end/store-screens/out/`.

### 1.2.9 (2026-12-09)
  - **Transaction time**: Add transaction has a 12-hour **Time** picker (hour, minute, AM/PM)
    under Date. It shows the current time and keeps it ticking; saved as-is it keeps the
    seconds, an edited time is saved with 0 seconds. The details page shows the time and can
    edit it.
  - Lists sort by date and time, newest first (save order breaks ties).
  - Times are stored in UTC and shown in local time everywhere: day headings, Recent ledger,
    daily and monthly totals, budgets, the year view and month filters follow the local date,
    so a 1:30 AM entry counts on its own day.

### 1.2.8 (2026-12-08)

- **Payment account page redesigned** in the same card style as the category pages:
  - **Balance** card: the balance (coral when a bank account is overdrawn); for credit cards, a
    credit-used bar with what's available and the % of the limit; due day and loan interest as
    chips.
  - **Year card**, like the category page: a year pager, an overview of money in and out (and
    net) for the picked month and for the year up to it, a month-by-month in/out chart and month
    grid (net per month), and the picked month's transactions. This month is picked by default
    (the whole year for past years); tap the picked month again to see the whole year.
  - **Payments made** as a list card.
  - **Edit account** opens one card in place of the balance with everything about the account:
    name, type, opening balance, limit and due day, **Set as default account** and **Active**
    switches (saved with the rest), and Delete account.

### 1.2.7 (2026-12-08)

- **Every category has a details page.** In Settings › Categories, tap any expense, income or
  transfer category to open it.
  - **Income and transfer:** the same year card as expense categories, with no budget: monthly
    average, biggest month, received (or moved) in the month and in the year, month by month,
    and the month's transactions.
  - **Edit category** for them has the Details card only (name and Visible).
- Opened from Settings, the category pages keep **Settings** as the current tab and go back to
  Categories. Groups and payment accounts keep Settings current too.

### 1.2.6 (2026-12-08)

- **Edit category** on the category page, in two cards:
  - **Allocation:** the monthly budget (amount, % presets and slider) with its yearly budget and
    what stays unallocated; **Save**, and **Free up** to give the amount back to unallocated. With
    no monthly total yet, it offers **Set monthly budget** first.
  - **Details:** the name (rename custom categories; the budget follows) and a **Visible** switch.
- **"Remove budget" is now "Free up"** everywhere: the category and its spending stay, only its
  allocation goes back to unallocated.
- **Settings › Categories:** expense categories open the same category page and show their
  monthly budget.
- **Hiding a category frees up its budget**, wherever you hide it (after asking), so a hidden
  category never takes a share of the monthly total. Allocate lists hidden categories in a
  **Hidden** card where you can show them again.

### 1.2.5 (2026-12-08)

- **Budgets: Budget and Allocate tabs.** Budget tracks spending, Allocate plans it.
- **Month / Year toggle** in the Budget tab, with arrows to page through past months and years.
  Both use the same cards: overview, insights and where it's going.
  - **Month:** each category against its monthly budget, as before.
  - **Year:** spend against the monthly total × 12, and each category against its yearly budget
    (its monthly budget × 12), so a couple of big months (two trips a year) don't read as
    overspending. Year insights: months over, biggest month, vs last year. Each category has a
    12-month strip.
- **Allocate:** the monthly plan in one place: left to allocate (or over-allocated), a split bar
  of the total, and separate cards for allocated categories, categories spent in without a
  budget, and categories with no spend and no budget. Set or change a budget inline, with the %
  presets and slider; going over the total is a warning, not a block.
- **Allocate has the Month / Year toggle too.** Year shows the plan as a projection (the total
  and each allocation × 12) next to the year's spending.
- **Budgets are always monthly.** The yearly figure is a projection (monthly × 12). Entering a
  yearly amount for a category in Allocate › Year saves it ÷ 12, rounded up to the paisa so the
  year is never short: ₹1,00,000 a year is ₹8,333.34 a month.
- **Monthly budget page** (Edit budget): one monthly amount with its projected yearly budget,
  and a split card showing how much is allocated to categories and how much is unallocated (or
  over-allocated).
- **Add budget** opens the editor with a category picker.
- **Category page:** a simpler title and an overview of monthly budget, yearly budget, spent in
  the month and spent in the year (each spend against its budget), then the 12-month chart and
  month grid; tap any month to see the transactions behind its number.
- **Home:** unchanged.
- **Navigation:** Budgets replaces Groups in the My Money bottom bar; Groups moves to My Money
  settings.

### 1.2.4 (2026-11-26)

- **Spending overview:** the ring shows what's left (or how much you're over) and the monthly
  budget; "Spent this month" adds "of ₹40K budget · 85%".
- **Spend vs pace:** the status tag is colour-coded with an icon: red "Limit hit on …", amber
  "Limit by …" (projected), yellow "Near limit" (85%+), green "On track".
- **Budgets card:** redesigned to be compact and calm: spent / budget per category, a thin muted
  bar, and "₹X left", "At limit" or "₹X over" instead of "+%". Over-budget bars mark where the
  budget ends; the header counts categories over or near their limit.
- **Last 6 months:** a simpler chart with flat bars, a faint budget line and over-budget months in
  soft coral; no hover background or tap outline. Tap a month to see its total against the budget.
- **Access:** members get My Plate by default; admins and owners keep My Food.
- **Profile:** the creator is linked next to the app version.

### 1.2.3 (2026-11-22)

- **My Plate weeks start on Sunday** (Sunday to Saturday) in Plan, Today, the cart and the meal
  sheet, instead of Monday.
- **Today, "Your week":** just the week with a dot per planned meal; the "N of M meals planned"
  count, percentage and progress bar are gone.

### 1.2.2 (2026-11-22)

- **Spend vs pace:** the three daily figures are smaller, lighter and softly coloured, so they sit
  back into the card instead of pulling the eye away from the chart.

### 1.2.1 (2026-11-22)

- **Spend vs pace (My Money home):** the card now shows "Spent / day" (your actual daily average so
  far, in amber when it's above budget) next to "Budget / day" (what the monthly budget allows per
  day), plus the projected month end.

### 1.2.0 (2026-11-21)

- **App version on the profile:** a small line at the bottom of Personal shows this device's build
  (version, build date, commit). When a newer version is deployed it also shows the server's version
  and a "Reload to update" link. The server reports its build at `/api/version`.

### 1.1.0 (2026-11-21)

- **One back button across the apps:** every screen's back button now goes to the screen you
  actually came from and names it ("Transactions", "Account", "Kitchens"…). Coming back lands on
  the row, card or link you opened, in the same place on screen, with a brief highlight. The
  ledger keeps its month and filter. A screen opened directly (a shared link, a new tab) goes back
  to its usual parent.
- New screens open at the top instead of keeping the previous screen's scroll.

### 1.0.2 (2026-11-22)

- **Budgets card (My Money home):** shows the month's top five categories by spend, most first,
  whether or not they have a budget. Categories without one get their own "Set budget"; before,
  only the first of them was shown.

### 1.0.1 (2026-11-22)

- **Ledger:** going back from a transaction returns to the month you were viewing and scrolls that
  transaction back into view, instead of jumping to the top of the current month. Works with the
  back link and the device back button; the month and filter are kept in the page address.
- **Spending overview:** "Set budget" opens the budget view when no monthly budget is set; with a
  budget set, the overview opens the allocation view.

### 1.0.0 (2026-11-21)

- **My Money, My Food and MyPlate** in one installable app, signed in with Google. First initial product version is released.
