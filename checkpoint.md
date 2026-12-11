# `logistics-driver-app` Checkpoint Log (`checkpoint.md`)

> **MANDATORY REPO CONTEXT LOG — READ BEFORE STARTING, APPEND BEFORE FINISHING**
>
> Every AI agent, subagent, automated workflow, or API-driven coding session working inside `logistics-driver-app` **MUST** follow these non-negotiable rules:
>
> 1. **Read First:** Before starting work, read the latest entries below to pick up current branch state, active driver/KYC/payment work, and known blockers in `logistics-driver-app`.
> 2. **Always Log Your Work:** Before finishing a task, pausing, or handing off, append a new structured entry at the bottom of `./checkpoint.md` (work summary, files touched, API/contract impact, verification run, open blockers/handoff notes).
> 3. **STRICT APPEND-ONLY — NEVER EDIT ANOTHER AGENT'S WORK:**
>    - **ALWAYS ADD** a new entry at the **bottom** of this file with a unique Checkpoint ID (`CP-YYYYMMDD-NNN`).
>    - **DO NOT edit, rewrite, shorten, reorder, or delete** any entry that you did not author yourself.
>    - You may only update your **own** entry from the **same** active run/session (e.g., `IN_PROGRESS` → `DONE`). To fix, continue, or supersede an earlier entry, **append a new entry** referencing `Follows up on: CP-...`.
> 4. **No Secrets or PII:** Never write tokens, passwords, private keys, OTPs, Aadhaar/PAN numbers, or driver personal data into this file.

---

## Entry Template (Copy & Append at Bottom)

```markdown
***

## CP-YYYYMMDD-NNN — <Short Task Title>

- **Timestamp:** YYYY-MM-DD HH:MM TZ
- **Agent / API / Author:** <Agent name, model, or API caller + conversation/run ID if available>
- **Branch:** <e.g., refactor_codebase>
- **Status:** `IN_PROGRESS` | `DONE` | `BLOCKED` | `AUDIT_ONLY`
- **Follows up on:** <`None` or `CP-...`>
- **Work Summary:**
  - <Concrete bullets of what was done or found>
- **Files Touched / Created:**
  - `<path/to/file>` — <brief note>
- **API / Schema / Contract Impact:** <`None` or exact endpoints/fields affected>
- **Verification Run:** <Exact commands/tests run and pass/fail results; state explicitly if not run>
- **Open Blockers / Handoff Notes:** <What the next agent/developer needs to know>
```

---

## CP-20261211-001 — Driver App Baseline Audit & Per-Repo Checkpoint Initialization

- **Timestamp:** 2026-12-11 20:06 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `AUDIT_ONLY`
- **Follows up on:** Workspace `CP-20261211-001`, `CP-20261211-002`, `CP-20261211-004` (split into per-repo `checkpoint.md`)
- **Work Summary:**
  - Read-only audit completed against WhatsApp client requirements, backend PR #31 (Easebuzz KYC), and all 69 Driver/Partner + 28 Fleet backend routes.
  - **Key Open Gaps Identified (tracked in `../TODO.md`):**
    - **PR #31 Easebuzz KYC Wiring (0% wired):** Driver App is not yet wired to Easebuzz DigiLocker Aadhaar, RC Lookup (`/partner/vehicles/rc-lookup`, `/fleet/vehicles/rc-lookup`), or DL Lookup (`/partner/driving-licence/lookup`).
    - **Document Upload Legibility Gate:** `id-card-ocr.ts` / `licence-ocr.ts` (`expo-text-extractor`) currently still allows submission when `reading === 'unread'`; RC/Insurance/PUC/Fitness/Permit have zero OCR/number-visibility gating; image capture compresses to `quality: 0.6`. Needs hard submit block + clear error & retry until document numbers are clearly legible.
    - **P0 Live Bugs:** Driver UPI QR stuck on `"Waiting for payment"` (`driver-socket.ts` no-op + `useActiveJob()` polling gap); Driver GPS 3-min waiting defeated by unconditional 20s heartbeat; missing `android:configChanges` (`fontScale|density|layoutDirection`); missing push token registration (`PUT /auth/device`).
    - **Design & i18n:** Full Driver App UI/brand design refresh (note `src/components/map-pin.tsx` currently uses red `#E5484D` drop pin), English & Hindi (`en`/`hi`) language switcher + full string extraction, and 10 missing backend features / 14 dropped fields.
- **Files Touched / Created:**
  - `checkpoint.md` — Created dedicated repo-local append-only checkpoint log.
  - `AGENTS.md`, `.agents/rules/checkpoint-log.md` — Scoped mandatory checkpoint logging to `./checkpoint.md`.
- **API / Schema / Contract Impact:** None (audit + checkpoint setup only; no app code modified).
- **Verification Run:** Read-only codebase audit; no app build or tests run yet.
- **Open Blockers / Handoff Notes:**
  - Ready for implementation sprint once prioritized by user (see `../TODO.md` §§0, 1, 2, 4, 5, 7).

---

## CP-20261212-001 — Complete Backend Parity Audit, Easebuzz KYC, Strict OCR Gate, 5-Language i18n, Live WebSockets, Total-Fare Offer Redesign & Account Deletion

- **Timestamp:** 2026-12-12 02:10 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`, orchestrated with 5 parallel research auditors + 5 parallel implementation engineers)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261211-001`
- **Work Summary:**
  - **1. Shared Foundations, Auth, Uploads, White Icon & Android Config:**
    - Fixed `src/lib/api/client.ts` refresh tri-state (`ok` / `unauthorized` / `transient`) so transient network/5xx errors during token refresh never sign drivers out; added `onTokenRefreshed` listener registry + `Accept-Language` header on every request & upload.
    - Updated `src/features/auth/use-auth-store.ts` & `src/lib/api/auth.ts` so `logOut(allSessions)` reads the freshest rotated token from storage, supports `"Sign out of all devices"` (`all_sessions: true`), cleans up `pending_payout:*` / `pending_fleet_payout:*` and feature caches via `src/lib/session-cleanup.ts`, and forwards `referral_code` on `POST /partner/onboarding/start`.
    - Upgraded `src/lib/api/api-error.ts` to extract Pydantic 422 `details.errors[]` messages; fixed `src/lib/api/uploads.ts` (`upload_id`, exact backend `UploadKind` enum, `GET /uploads/{id}`); added real magic-byte MIME sniffing (JPG/PNG/WebP/PDF) + 10 MB guard in `src/lib/api/file-part.ts`.
    - Built shared zero-dependency 5-language i18n (`src/lib/i18n/` — `en`, `kn`, `hi`, `ta`, `te`, 157 keys × 5 locales) + `LanguagePill`/`LanguageSheet` (`src/components/ui/language-sheet.tsx`) and shared authenticated WebSocket helper (`src/lib/realtime/authed-socket.ts`).
    - Added `plugins/with-android-config-changes.js` (`fontScale|density|layoutDirection|locale`) in `app.config.ts` & `AndroidManifest.xml`; changed `DROP_PIN_COLOR` in `src/components/map-pin.tsx` to `#FF5A1F`; replaced black app icons with crisp white background + white arrow + dark `"DRIVER"` text across Expo, Android `mipmap-*`/`colors.xml`/`splashscreen_logo.png`, and iOS `AppIcon`/`SplashScreenLogo`.
  - **2. PR #31 Easebuzz KYC Suite & Strict On-Device OCR Clean-Image Gate:**
    - Fixed `drafts.ts:86` hardcoded `.jpg` bug causing 422 `UNSUPPORTED_FILE_TYPE` on PNG/WebP gallery photos; raised capture quality `0.6 → 0.85`.
    - Wired Easebuzz DigiLocker Aadhaar (`POST /partner/kyc/aadhaar/digilocker`, `/complete`, `GET /{id}` via `expo-web-browser` + `AppState` resume), Instant DL Lookup (`POST /partner/driving-licence/lookup`), Instant RC Lookup (`POST /partner/vehicles/rc-lookup` & `/fleet/vehicles/rc-lookup` passing `rc_lookup_id` to solve Electric PUC deadlock & auto-fill make/model/fuel), front+back (`?side=back`) fallback, backend signed `front_url`/`back_url` previews on `MyDocumentsScreen`, and PR #31 comma-joined `rejection-reason.ts` / `eligibility-reason.ts`.
    - Built `src/lib/document-ocr.ts` (PAN, full/masked Aadhaar, DL, standard/BH RC plates, Insurance/PUC/Fitness/Permit) and hard-blocked Continue/Submit in `identity-screen.tsx`, `driving-licence-screen.tsx`, `setup-vehicle-screen.tsx`, `other-vehicle-papers.tsx`, and `vehicle-document-sheet.tsx` whenever OCR is `'scanning'`, `'unreadable'`, or mismatches typed text — showing clear localized red error + Retake/Gallery retry + green verified pill.
  - **3. Offers, Single "Total fare", Active Trip, UPI QR, GPS & Nav Insets:**
    - Fixed P0 Decimal string-concatenation on `driverEarning`/`fare`/`tipAmount` in `jobs.ts`; switched offer hero across `incoming-job-screen.tsx`, `delivery-request-card.tsx`, `active-delivery-card.tsx`, `driver-bubble.ts`, and Android Kotlin `BubbleView.kt` (`"TOTAL FARE"`) to a single **"Total fare"** (removing `"You earn"` and duplicate secondary fare line).
    - Built compact multi-offer queue (≥3 compact cards, timer inside card, Priority pinned, haptics on new offers, `area_label` privacy) and aborted SSE immediately on `event: error` in `offer-stream.ts`.
    - Fixed fatal UPI QR settlement trap by wiring `WS /ws/trips/{tripId}` + 4s `GET /partner/jobs/{id}` polling + manual `"Check payment status"` + fixing `collectedVia === 'online'`; normalized `NONE` payment; hid middle-drop amounts; persisted `tripId`/`amountToCollect`/`collectionBreakdown` in MMKV; included `WAYPOINT` stops & `items` goods summary; used `toDeviceTime()` in `waiting-bar.tsx`; fixed adaptive GPS cadence (`atStop` / 3-min waiting + `heading`/`accuracy_meters`/`recorded_at`/`trip_id`); added Emergency SOS on Active Delivery; replaced pre-KYC hard-redirect loop with in-place `PreKycStatusCard`; fixed Home greeting truncation, `DocumentAlertsCard` routing, and Android 3-button nav overlaps across all trip/offer sheets.
  - **4. Earnings, Wallet, Rate Card, Fleet Owner & Coming Soon Referrals:**
    - Fixed negative `tripEarnings` P0 and permanent `pending_payout:*` lockout P0 on 409/4xx rejections; stopped gating Fleet withdrawals by Driver weekly `usePayoutLimits()`; added custom partial withdrawal amount sheet; made wallet rows tappable with `balanceAfter` & driver `minimumBalance`; humanized `"Settled via fleet"`/`"Settled via wallet"` & `"Cash settlement due"`; filtered `MyEarningsScreen` trips by period and fixed 31-day chart labels.
    - Created `/rate-card` (`GET /partner/rate-card`); wired `GET /fleet/wallet/orders/{id}` on `TripDetailsScreen`, `GET /fleet/setup-status`, and `AddFleetVehicleSheet` (`POST /fleet/vehicles/rc-lookup`); routed Fleet Owner earnings to `/wallet`; removed dead `EditFleetVehicleSheet` no-op, dev `topupWallet`, and unbacked `'ONLINE_MINUTES'`; displayed `request.created_at` on `JoinRequestCard`; allowed clearing GSTIN (`null`); marked 501 Driver Referrals as **`Soon` / Coming soon** cleanly without launch-time 501 calls; added `"Proudly made in India"` footers.
  - **5. Live Support Bot WS, Order Chat WS, Safety, Account Deletion, Daily Check & Auth/Account i18n:**
    - Fixed dead `CustomerChatScreen` via `src/lib/api/order-chat.ts` (`WS /ws/orders/{id}/chat`, `before`/`older_cursor` pagination, draft-stable `client_message_id`, `maxLength={1000}`, `chat_open` closure).
    - Built 24×7 Live Support Bot (`/support-chat`, all 6 `/support/chats*` routes + `WS /ws/support/chats/{id}`), upgraded ticket threads to live WS, fixed `BOT` sender misclassification, enabled reopening `RESOLVED` tickets, added all 9 categories & order selector, and wired `GET /partner/safety/incidents/{id}` + optional SOS note.
    - Built `/delete-account` (`GET/POST /me/deletion`, `POST /me/deletion/otp`, `Idempotency-Key`, all 9 partner/fleet blocker codes + CTAs), `/daily-check` (`POST /partner/daily-check`), `/partner-agreement` (`GET /content/partner_agreement`), email OTP verification on `MyProfileScreen`, remote `selfieUrl` + `formatPhone()` on Profile & ID card, and 5-language picker on Auth & Account.
- **Files Touched / Created:** 137 modified/created/deleted files across `app.config.ts`, `android/`, `ios/`, `assets/images/`, `plugins/`, `modules/floating-bubble/`, `src/app/`, `src/components/`, `src/features/{auth,driver,fleet,registration}/`, `src/hooks/`, `src/lib/`, `src/stores/`, and `README.md`. (`ryno-logis-fastapi-backend` completely untouched.)
- **API / Schema / Contract Impact:** Wired 26 previously uncalled driver/fleet backend routes (`DigiLocker`, `DL/RC Lookup`, `Account Deletion`, `Support Bot + WS`, `Order Chat WS`, `Trip WS`, `Rate Card`, `Daily Check`, `Fleet Setup Status`, `Fleet Order Wallet`, `Partner Agreement`, `Safety Incident Status`, `Uploads Signed URL`, `Email OTP`, `Logout All Sessions`). Marked 501 Driver Referrals as Coming Soon; removed dead no-op `PATCH /fleet/vehicles/{id}` and dev-only wallet topup callers.
- **Verification Run:**
  - `pnpm run format` → PASS
  - `pnpm run typecheck` (`tsc --noEmit`) → PASS (0 errors)
  - `pnpm run lint:strict` (`eslint . --max-warnings=0`) → PASS (0 errors, 0 warnings)
  - `pnpm run format:check` → PASS
  - 5-locale translation parity (`en`, `kn`, `hi`, `ta`, `te`) → PASS (157 keys × 5 locales, 0 missing keys or placeholder mismatches)
  - OCR & PR #31 reason-code unit assertions → 18/18 PASS
  - Live Android QA on `emulator-5554` (`com.ryno.driver.app` against Metro `:8082` + `adb reverse tcp:8082 tcp:8082`): bundled cleanly (`3274 modules`), verified Login screen, 5-language `LanguageSheet`, instant live Kannada localization, `/partner-agreement`, and zero 3-button nav overlaps.
  - `git -C ../ryno-logis-fastapi-backend status -s` → empty (untouched).
- **Open Blockers / Handoff Notes:**
  - Native Android rebuild (`pnpm android`) is needed to bake updated `AndroidManifest.xml` (`configChanges`), Kotlin `BubbleView.kt` (`"TOTAL FARE"`), and white launcher icons into the installed APK.
  - Items still awaiting backend work remain tracked in `../TODO.md` & `../BACKEND_TODO.md` (bank `rejection_reason`, `PUT /auth/device` push tokens, `DriverProfile.preferred_language`, driver-rates-customer endpoint, POD `photo_upload_id`, and Admin CMS PR #31 KYC evidence panel).

---

## CP-20261212-002 — Ported Customer App 85%–120% Responsive Font-Scaling Logic & Android Fabric Line-Height Fix

- **Timestamp:** 2026-12-12 02:18 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-001`
- **Work Summary:**
  - Ported the exact Uber-style 85%–120% font-scaling logic (`MIN_FONT_SCALE = 0.85`, `MAX_FONT_SCALE = 1.2`) and RN 0.88 Android Fabric `lineHeight` workaround from `logistics-app` into `logistics-driver-app`'s core UI primitives.
  - Added full Tailwind named size (`text-xs`..`text-5xl`), arbitrary pixel size (`text-[Npx]`), `leading-*`/`leading-[Npx]`, and inline `style.fontSize`/`lineHeight` resolution (`classTypeStyle` + `useFontScaleLimits`) plus Android `includeFontPadding: false` in `AppText` and `AppTextInput`.
  - Migrated `TextField` from raw `TextInput` to `AppTextInput` with `min-h-14`/`min-h-12`; switched `Button` heights to `min-h-*` + `shrink` text; disabled vector glyph scaling (`allowFontScaling={false}`) in `Icon` so Android max font scale never blows up icons; tightened `maxFontSizeMultiplier` in `OtpInput` (`1.1`), `Avatar` (`1.05`), `LanguagePill` (`1.1`), and `FloatingTabBar` (`1.1`); made `HeroBanner` compact at large font sizes (`fontScale > 1.15`) and froze flag emoji scaling in `LoginScreen`.
- **Files Touched / Created:**
  - `src/components/ui/app-text.tsx` — Added `MIN_FONT_SCALE`, `MAX_FONT_SCALE`, `classTypeStyle`, `useFontScaleLimits`, and Android `includeFontPadding: false`.
  - `src/components/ui/app-text-input.tsx` — Wired `useFontScaleLimits` (single-line safe without `lineHeight: undefined` on Android Fabric), `textAlignVertical`, and `includeFontPadding: false`.
  - `src/components/ui/text-field.tsx` — Switched raw `TextInput` to `AppTextInput` and `h-14` → `min-h-14`.
  - `src/components/ui/button.tsx` — Switched fixed `h-*` → `min-h-*` + `py-*` and added `shrink` on button text.
  - `src/components/ui/icon.tsx` — Added `allowFontScaling={false}` on `Ionicons` and `MaterialCommunityIcons`.
  - `src/components/ui/otp-input.tsx`, `avatar.tsx`, `language-sheet.tsx`, `src/components/floating-tab-bar.tsx` — Added compact `maxFontSizeMultiplier` bounds.
  - `src/features/auth/components/hero-banner.tsx`, `src/features/auth/screens/login-screen.tsx` — Compact hero on `fontScale > 1.15` / short screens + `allowFontScaling={false}` on flag emoji.
- **API / Schema / Contract Impact:** None.
- **Verification Run:**
  - `pnpm run format && pnpm run typecheck && pnpm run lint:strict && pnpm run format:check` → **PASS (0 errors, 0 warnings)**.
  - Live Android QA on `emulator-5554` (`com.ryno.driver.app`) at **`font_scale 2.0` (200% Max)** and **`font_scale 0.8` (80% Min)** (restored to `1.0` after): verified signed-in Driver Home screen scales cleanly within 85%–120% with zero icon blow-up, zero giant line gaps, zero truncation, and clean 3-button nav spacing.
- **Open Blockers / Handoff Notes:** None.
