# Safe Spend — App Store Listing (ASO-optimized)

App Store Connect → App 6796527654 → Distribution → English (U.S.)

---

## 1. App Name  (max 30)
**Safe Spend: Budget Tracker**  ✅ already set (26 chars)

## 2. Subtitle  (max 30) — HEAVILY indexed, second only to the name
```
Expenses, Debt & Savings Goals
```
(30/30 chars, exact — verified with a length check) — adds 4 high-intent tokens (expenses, debt,
savings, goals) not already indexed by
the Name. Replaces the previous "Money Manager & Expenses" — "money"/"manager" are lower-intent
generic terms; "debt"/"savings goals" directly match this app's strongest differentiators (debt
payoff tracking, goal contributions) and the competitive niche confirmed by the live search audit
(2026-10-01: searching "safe spend" on the US App Store returns ~12 apps, most branded around
"safe to spend" / debt / savings — this app ranked #9 of 12 purely on name-match before this
change).
Old alts (superseded): `Money Manager & Expenses` (24) · `Expenses, Bills & Savings` (25) ·
`Budget Planner & Expenses` (25)

## 3. Keywords field  (max 100, comma-separated, NOT shown to users)
```
finance,bills,planner,income,personal,payoff,receipt,currency,coach,scan,wallet,cash,networth,import
```
(100/100 chars, exact — verified with a length check) — Rules applied:
- NO word repeated from the Name (safe, spend, budget, tracker) or the new Subtitle (expenses,
  debt, savings, goals) — Apple already indexes those, repeating wastes keyword-field budget.
- Added vs. the previous list: `receipt`, `currency`, `coach`, `scan`, `networth`, `import` —
  these map to real, less-contested differentiators (AI receipt scan, multi-currency, AI coach,
  CSV/Excel/PDF import) rather than generic finance words every competitor already has.
- Dropped: `spending` (redundant with subtitle "expenses" + keyword "finance"), `savings`/`goals`
  (now in subtitle), `subscriptions` (lower priority than the unique-feature terms above; add back
  if Search Ads data shows it converts).
- Apple auto-combines words across name+subtitle+keywords into phrases, so this set now yields
  (among others): "expense tracker", "budget planner", "debt payoff", "savings goals tracker",
  "personal finance planner", "income tracker", "receipt scanner", "currency converter budget",
  "ai budget coach", "pdf import", "net worth tracker".

**Next-level ASO levers (not metadata, higher effort, bigger long-run impact):**
- **Apple Search Ads (Search Ads Basic)** on exact term "safe spend" + competitor brand terms —
  puts the app in the #1 ad slot immediately regardless of organic rank; the single fastest fix to
  "doesn't show up for 'safe spend'".
- **In-app review prompt** — not yet implemented (no `StoreReview`/`expo-store-review` call found
  in the codebase as of 2026-10-01). Ratings/review volume and velocity are a bigger ranking factor
  than keyword tuning once the app has any traction at all; worth adding, triggered after a
  positive moment (goal hit, debt milestone, bill paid).
- **Additional storefront localizations** (e.g. English U.K./Canada/Australia) each get their OWN
  100-char keyword field — effectively free extra keyword surface area without touching the
  primary U.S. listing.

## 4. Promotional Text  (max 170) — updatable anytime WITHOUT a new build; not indexed
**Take control of your money in minutes. Track spending, crush debt, hit savings goals, and see
your financial health score — all private, all in your pocket. Try it free.**  (169)

---

## 5. Description  (max 4000) — conversion-focused, scannable

Safe Spend is the private, all-in-one budgeting app that helps you track every dollar, pay down
debt, and actually reach your savings goals — without ever linking a bank account.

You add what you want, when you want. No bank logins, no selling your data. Just a clear picture
of where your money goes and a plan to keep more of it.

WHY PEOPLE LOVE SAFE SPEND
• Private by design — manual entry means we never touch your bank credentials.
• Set up in minutes — add an account, log income and a bill, and you're budgeting.
• Works anywhere — multi-currency support with live conversion for travelers and expats.

BUDGET & TRACK
• Log expenses and income in seconds
• Category budgets that show what's left at a glance
• Smart auto-categorization sorts transactions for you
• Powerful search, quick edit, and undo

BILLS, GOALS & DEBT
• Never miss a bill with reminders and one-tap "mark paid"
• Set savings goals and watch your progress grow
• Debt payoff tracking to get to zero faster

SEE THE BIG PICTURE
• Checking, savings, and credit card accounts in one place
• Reports and analytics that reveal your spending patterns
• A financial health score that tells you how you're really doing

IMPORT IN SECONDS
• Import from Excel or CSV
• Snap a receipt and let AI pull out the details
• Upload a PDF bank statement and auto-extract transactions

GLOBAL & MULTI-CURRENCY
• Give each account its own currency
• Switch your display currency any time with automatic conversion
• Built for a global, region-aware world

PRIVATE & SECURE
• Face ID / biometric lock
• Encrypted storage — your data stays yours

Start free and take control of your money today.

— — —
Safe Spend Plus (optional subscription)
Unlock unlimited accounts, advanced reports, AI import, and your full financial coach.
• Monthly and Annual plans available (Annual includes a free trial)
• Price shown in the app and confirmed before purchase
• Payment is charged to your Apple Account at confirmation of purchase
• Subscriptions renew automatically unless auto-renew is turned off at least 24 hours before the
  end of the current period; your account is charged for renewal within 24 hours prior to the end
  of the period
• Manage or cancel anytime in your Apple Account settings; any unused portion of a free trial is
  forfeited when you buy a subscription
Terms of Service: https://gosafespend.com/terms-of-service
Privacy Policy: https://gosafespend.com/privacy-policy

## 6. What's New  (version 1.0 release notes)
Welcome to Safe Spend! This is our very first iOS release. Track spending, manage bills, pay down
debt, set savings goals, and see your financial health score — all private, all in one place.
We'd love your feedback: support@gosafespend.com

---

## 7. URLs
• Privacy Policy URL: https://gosafespend.com/privacy-policy   (required)
• Support URL:        https://gosafespend.com   (required — a support/contact page is ideal)
• Marketing URL:      https://gosafespend.com   (optional)

## 8. Category
• Primary: **Finance**
• Secondary: **Productivity**  (optional; helps discovery)

## 9. Age Rating
Expected **4+** (no objectionable content). Answer "None" to all content questions; the app has no
user-generated public content, gambling, or restricted material.

---

## 10. Screenshots plan (captions overlaid on device frames)
Required sizes: iPhone 6.9" (1320×2868) or 6.5" (1242×2688); iPad 13"/12.9" (2064×2752 / 2048×2732)
— iPad is REQUIRED because supportsTablet is on. First 3 matter most (shown on the product page).

Recommended 6-panel story (same order for iPhone + iPad):
1. "See where every dollar goes"        → Dashboard / overview with health score
2. "Budgets that keep you on track"     → Category budgets screen
3. "Never miss a bill again"            → Bills + reminders
4. "Crush debt & hit savings goals"     → Goals / debt payoff
5. "Import receipts & statements in a tap" → Import (receipt scan / PDF)
6. "Any currency, anywhere"             → Multi-currency / display switch

Tips: bold 3–5 word captions, consistent brand color (#1DB584), show real-looking data, put the
strongest benefit on panel 1.

---

## 11. App Privacy (nutrition labels) — App Information → App Privacy
Data collected and LINKED to the user, used for App Functionality (NOT for tracking/ads):
• Contact Info → Email address (account)
• Financial Info → user-entered transactions, balances, budgets (manual entry; no bank access)
• Identifiers → User ID
• Usage Data / Diagnostics → analytics & crash data (App Functionality / Analytics)
Answer "No" to "Do you use data to track users?" (no ad networks / cross-app tracking).
