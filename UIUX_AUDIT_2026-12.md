# SafeSpend mobile: UI/UX and character audit (December 2026)

App version 2.2.0 (Android 46). Sections 1 to 11 describe the app **before** the fixes.

## 0. Status: all five phases are written (23 December 2026)

The work is on branch `uiux-overhaul`. It is not committed, not released, and **has not been run on a real phone**.

| Phase | State |
|---|---|
| 1. Data loss and wrong numbers (C1 to C7, H1 to H23) | Done, with automated tests for onboarding saves, amounts, time zones, bill dates and Safe to Spend |
| 2. First five minutes | Done. Onboarding is 6 screens and Skip keeps the answers |
| 3. Safe to Spend | Done. Cards and goals now lower it, and a screen shows the working |
| 4. Look, voice, accessibility | Done in code. A screen reader has not been tried |
| 5. Structure | Done. Bills, Recurring and Subscriptions are one screen, Upcoming |

**Section 10 decisions:** the recommended answer was used for all five.

**Checked by:** 163 automated tests, production bundles for Android and iOS, and using the real app code in a browser with made-up data.

**Check on a phone before release:** keyboard over sheets, swipe to close, date picker, notifications, app lock, the home-screen widget, buying a subscription, file and camera import, long amounts shrinking to fit, and TalkBack or VoiceOver.

**Not matched on the web app yet:** its Safe to Spend rules and onboarding are still the old ones, so one person can see two different numbers.

**How to read the evidence tags**
- **[Ran]** seen in the running interface, using made-up data in a browser build of the real app code
- **[Code]** read in the source, not seen running
- **[DB]** checked against the live database structure
- **[Device?]** likely, but needs a real phone to confirm

Screenshots are in `uiux-audit-2026-12/`.

## 1. Verdict

SafeSpend has a clear idea and a good-looking shell. "Safe to Spend" is a real product idea, the tone is calm, and the dark theme feels considered. The problem is trust: in several common situations the app shows a wrong number, loses what the user typed, or says something untrue. For a money app that matters more than any visual polish.

| Area | Score /10 | Why |
|---|---|---|
| Core idea | 8 | One number, clearly explained, placed first |
| Visual design | 7 | Cohesive dark theme; broken icons, a grey chart, mixed fonts |
| Voice and copy | 7 | Warm and honest; some lines are untrue |
| Number trust | 3 | Offline zeros, false alerts, pay multiplied |
| Onboarding | 3 | About 20 screens, and three of the answers are thrown away |
| Navigation | 5 | Four separate time controls; three overlapping "repeating" screens |
| Forms | 5 | Consistent sheets; comma decimals break amounts |
| Error and offline states | 2 | Failures look like empty accounts |
| Accessibility | 3 | Contrast, missing labels, small text |
| Consistency | 5 | Good tokens, not used everywhere |

Scores are my judgement, not a measurement.

**Context from the live database:** 68 people finished setup, 53 have an account, 6 have ever recorded a transaction, 2 have a budget. This covers web and mobile together. It does not prove the bugs below caused the drop-off, but most of them hit new users first.

## 2. Critical: fix before anything else

**C1. Onboarding throws away three answers. [Code + DB]**
The saves use columns that do not exist, and the error is only logged in development builds.

| Answer | Columns sent that don't exist | Where |
|---|---|---|
| First expense | `description`, `currency` | RootNavigator.js:607 |
| "What catches you out" categories | `type` | RootNavigator.js:631 |
| Debt | `balance`, `original_amount` (and the required `starting_balance`, `current_balance` are missing) | RootNavigator.js:650 |

The app still celebrates "First transaction logged! 🎉" and records the user as activated, so **the activation figures are wrong too**.

**C2. Opening the app with no connection sends an existing user to onboarding. [Ran]** (01, right)
A failed settings request is treated as "never set up" (SettingsContext.js, `reload`). If they complete it again once back online, they get a duplicate account and their currency can be overwritten.

**C3. Losing connection mid-session shows $0.00 everywhere. [Ran]**
The dashboard changed to $0.00, "0 accounts" and "Get set up, 0 of 3 done". The home-screen widget was overwritten with $0.00, and the zeros were saved as the offline copy. None of the main data hooks check for a failed request, so the "couldn't load" screen almost never appears.

**C4. Weekly or fortnightly pay is multiplied. [Code]**
Onboarding asks "What lands each month?", then saves that monthly amount at the weekly or fortnightly frequency (OnboardingScreen.js:245). Someone on 2,000 a month paid weekly gets 2,000 posted every week.

**C5. Comma decimals multiply amounts by 100. [Code, conversion tested]**
"4,50" becomes 450 in every amount field and in quick add. "1.234,56" becomes 1.23. This affects much of Europe, Brazil and others.

**C6. Restoring a backup deletes current data by default. [Code]**
"Replace all" is preselected behind a green button with no confirmation (ImportSheet.js:23). It deletes first and ignores delete errors, so a failed restore can leave nothing.

**C7. Editing in a second currency corrupts the amount. [Code]**
Bills, goals, debts, assets and liabilities show the converted figure in the edit form, then save it back in the original currency. A 100 EUR bill viewed in USD can be saved as 109 EUR. Goal contributions and debt payments have the same mismatch.

## 3. High: wrong numbers and false statements

| # | Finding | Evidence |
|---|---|---|
| H1 | **False "spike" alerts.** Rent that is the same each month shows "Rent is 57% above your usual monthly average", because the 90-day window rarely holds three payments but is always divided by three | [Ran] 02 |
| H2 | Early in the month, "Spending down 80%, nice" compares a few days with a whole month | [Code] |
| H3 | **Budget in Year or All view compares a monthly limit with a year of spending.** Rent shows "$6,660 of $1,200", so everything is red | [Ran] 07 |
| H4 | The Financial health score has the same fault: on the default 6-month range it reports "0% of budgets on track" while the headline says "Healthy 78" | [Ran] 03 |
| H5 | **Safe to Spend ignores money owed on credit cards** and upcoming recurring expenses, so card spending does not lower it | [Code] |
| H6 | Adding to a goal makes Safe to Spend go **up**, because the money never leaves the account | [Code] |
| H7 | A bill added after its due date is instantly overdue. A new user who enters rent sees "18 days overdue" | [Ran] 06 |
| H8 | A new user sees a red "Over by $0" on Budget and an amber "Caution $0.00" on Home | [Ran] 06 |
| H9 | Dates show **one day early in the Americas** on Home, and goal deadlines on the 1st show the previous month | [Code, conversion tested] |
| H10 | **Three settings do nothing:** Date format, Start of week, Budget period. They save, but no screen reads them | [Code] |
| H11 | The Reports "Spending by category" donut is **entirely grey**; its colours fail to parse | [Ran] 08 |
| H12 | Chart "Peak" shows the top of the axis ($2,000), not the real peak | [Ran] 08 |
| H13 | Renaming a category disconnects its past spending and budget use | [Code + DB] |
| H14 | Debt "months to clear" ignores interest | [Code] |
| H15 | Marking a bill paid ignores a failed expense save; there is no undo, and Home stays out of date | [Code] |
| H16 | Editing a paused recurring item silently resumes it | [Code] |
| H17 | On Android, holding a recurring item drops the Cancel button (Android allows three), and Delete runs with no confirmation | [Code] [Device?] |
| H18 | Reminders are scheduled for bills already paid, and tapping a notification does not open the relevant screen | [Code] |
| H19 | Offline entries the server later rejects are dropped silently after "saved" was shown | [Code] |
| H20 | Turning on notifications in onboarding also turns on app lock without saying so | [Code] |
| H21 | Skip, at any onboarding step, discards everything already entered | [Code] |
| H22 | The money coach says "being switched on" for every failure, including to paying users | [Code] |
| H23 | Account, goal and debt detail pages do not refresh after a change | [Code] |

## 4. Character

**Who the app is today:** a calm, protective friend. "Safe", a shield, emerald on near-black, "budget carefully", "no bank login, ever". It reassures more than it lectures, and that suits people anxious about money.

**Where the character breaks**
- **Two identities.** The icon and header use a glossy glass "S" shield; onboarding uses a cheerful cartoon shield. They never meet, and the mascot disappears after setup, just when empty and difficult states could use it.
- **It sounds alarmed too often.** Red is used for expenses, bills, debt, deletion, withdrawals and the Save expense button. Every recent expense sits on a red-tinted row with a shopping cart, whatever the category (02). Ordinary spending looks like an error.
- **The name varies:** 30 uses of "SafeSpend", 11 of "Safe Spend". The hero number is written four ways.
- **Several voices:** calm copy, party emoji (🎉 🎊 💪), and technical strings in monospaced type.
- **It assumes the US:** "Chase Checking", month-first dates, and M-Pesa wording shown everywhere.

**Suggested character:** *steady, plain-spoken, on your side.* Say what is true, what it means, and one next step. Keep red for a real problem. Let the mascot appear in empty, caution and success states. Write "SafeSpend" and "Safe to Spend" only.

## 5. Visual design

- **Broken icons [Ran; the Log and Net icons also show on an old phone screenshot].** Log/Transfer, Budget/Net/"Pay off debt", car, piggy bank and the AI sparkle are malformed. The sparkle looks like a loading spinner and is used for coach, premium, auto-budget and quick add.
- **Mixed fonts.** 222 of 552 text elements set no font, so secondary text falls back to the phone's system font beside Inter.
- **No type or corner scale.** 28 text sizes (including 9.5, 10.5, 11.5, 12.5 and 13.5) and over 15 corner sizes.
- **Bill calendar** dates sit left in their cells under centred headings and drift up to 14 px in weeks with blank days [Ran; Device?].
- **Form labels** switch between "Goal name" and "TARGET AMOUNT" in one sheet (09).
- **The + button covers amounts** on Home, Log, Budget and Reports (02, 04, 08).
- **Amounts do not fit larger currencies.** On a 360 px phone in shillings, the budget pill leaves its card and account totals wrap mid-number (05).
- **Save buttons in sheets sit in the phone's bottom gesture area** because the spacing is never passed in [Ran 09; Device?].

## 6. Accessibility

Target is WCAG AA: 4.5:1 for normal text, 3:1 for large text.

| Pair | Ratio |
|---|---|
| White on emerald button, dark | **2.40** |
| White on emerald button, light | **2.97** |
| Emerald text on white | **2.97** |
| Amber text on white | **3.11** |
| Green income on white | **3.35** |
| Grey text on card, dark | **4.17** |
| Grey text on sheet, dark | **3.66** |

- Screen readers hear "Accounts, **undefined**", "Income, undefined" on the four main Home cards [Ran].
- 77 of 133 tappable elements have no role. None of the 4 toggles and 2 of 10 text inputs set a label.
- About 170 text elements are 11 px or smaller.
- At 150% text the Budget pill is cut off by the screen edge (04).
- Charts have no text alternative, and income vs expenses relies on red/green with no legend.
- No screen titles are marked as headings. Confetti and loading shimmer ignore reduced motion.
- Many controls are under 44 px: header icons, period arrows, "+ Add" links.

## 7. Navigation and flow

- **Four time controls** (global period, Reports range, Bills month, Annual year) that do not talk to each other. Changing the period on Log silently changes Home, but not Safe to Spend.
- **Bill calendar is stuck on this month.** You cannot see January's bills on 23 December.
- **Bills, Recurring and Subscriptions overlap.** Rent fits all three, and each affects Safe to Spend differently.
- **More is a long flat list** (about 14 rows) that opens with "Ways to add money", where two "On" rows do nothing when tapped.
- **Editing is hidden behind a long press** on accounts, bills, goals, debts, recurring and net worth. The app even has to explain it in an error message.
- **Onboarding is about 20 screens and then a paywall.** Returning users pass the intro before they can sign in, and the setup currency step offers 6 of 18 currencies.
- **"What brings you here?" allows several choices but looks like single choice**, and choosing more than one switches personalisation off.
- **Add transaction** starts with three mode tiles and quick add before the amount. The category is preselected, Save is below the fold, and tapping outside discards the entry.
- **The notification permission prompt appears at sign-in**, before the onboarding screen that explains why.
- **131 system alert pop-ups**, many for form mistakes that belong next to the field.
- **Pull to refresh is a fixed 0.9-second timer** that signals success even when nothing loaded.
- **Import transactions exists twice**; the one in Settings has no account or column choice.

## 8. What is good, and should stay

- Safe to Spend leads Home and shows its working
- Clear empty states (Budget, Debt, Search)
- "Needs attention" gives plain reasons and a direct tap
- Goal cards show the monthly amount needed
- Converted totals are marked as approximate
- Hide balances; the shared theme and motion settings
- The mascot artwork itself

## 9. Plan

**Phase 1: Stop losing data and showing wrong numbers.** C1–C7, H1, H3, H4, H7, H8, H9, H11, H15–H17. Add automated tests for onboarding saves, offline start, comma amounts and time zones. Ship as one build.

**Phase 2: First five minutes.** Sign-in first for returning users; onboarding cut to about 6 screens (currency, account and balance, pay, one bill, reveal, first expense); Skip keeps answers; honest new-user states; Add starts with the amount; permission asked in context.

**Phase 3: Make the number trustworthy.** Decide what Safe to Spend counts (cards, recurring, goals), then show it on a "How this is worked out" screen. Make the three settings work or remove them. Bill reminders that respect paid status and open the right screen.

**Phase 4: Look, voice, accessibility.** Replace broken icons, one font, 7 text sizes, contrast fixes, labels and roles, larger touch areas, red for problems only, one name, mascot in states.

**Phase 5: Structure.** Merge Bills/Recurring/Subscriptions into "Upcoming", one time control, visible edit menus, a grouped More screen, forward-looking bills.

## 10. Decisions needed

1. **Credit cards:** should money owed reduce Safe to Spend? *Recommended: yes.*
2. **Goals:** should saving toward a goal move money out of Safe to Spend? *Recommended: yes.*
3. **Merge Bills, Recurring and Subscriptions?** *Recommended: yes, in Phase 5.*
4. **Mascot:** keep it throughout, or drop it? *Recommended: keep it, in empty, caution and success states.*
5. **Date format, Start of week, Budget period:** build or remove? *Recommended: build the first two, remove the third.*

## 11. Not covered

- **No real phone or emulator was available.** Keyboard behaviour, gestures, haptics, screen-reader flow, the widget's look and performance were not tested on a device.
- The browser build replaces native parts (store purchases, biometrics, notifications, date picker), and automatic shrinking of long numbers does not run there. Some cut-off amounts may shrink on a phone.
- No user interviews or session recordings; flow findings are expert judgement.
- Accounts with more than about 1,000 transactions may hit a server row limit that would distort balances. Not checked.
- The hard paywall and translations were left out, following your earlier decisions.
