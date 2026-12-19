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

---

## CP-20261212-003 — Driver Profile/Auth/Chat/Support Backend Parity, Ride Alert Sound Controls, Fleet Email OTP & Full Ryno Design System Polish

- **Timestamp:** 2026-12-12 02:46 IST
- **Agent / API / Author:** Antigravity Subagent (Conversation `f6c2ce19-f054-41ca-95b1-3fbd68142bb0`, parent `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-002`
- **Work Summary:**
  - **Backend Parity across Owned APIs (`driver.ts`, `auth.ts`, `content.ts`, `order-chat.ts`, `support.ts`, `safety.ts`):**
    - Added `'LPG'` and `'HYBRID'` to `driver.ts` `FuelType` parser; mapped `driver_number` (`driverNumber`), `email_verified` (`emailVerified`), `account_status` (`accountStatus`), `compliance_status` (`complianceStatus`), and `performance` (`DriverPerformance`) from `/partner/profile` + `/auth/me`.
    - Upgraded `driverApi.reportLocation` to accept optional `heading`, `accuracyMeters`, `tripId`, `recordedAt`, preserve nullable `speedKph` (no `null → 0` coercion) and provided `recordedAt`, and map `DailyCheckResponse.reward_credited` cleanly without reading nonexistent `valid_until`.
    - Mapped `authUser.email ?? ''` in `authApi.verifyOtp`; mapped `email`, `emailVerified`, and `driverAccountStatus` in `authApi.getMe`; preserved `res.referral` from `POST /partner/onboarding/start` before the `age_confirmed` PATCH and surfaced non-blocking `Alert` feedback in `use-onboarding-form.ts` and `use-fleet-signup-form.ts` when `referral.applied === false && referral.errorCode`.
    - Passed `params: { language: getSelectedLanguage() }` on `GET /config` and preserved `res.language` in `contentApi.getPage`.
    - Added optional `{ before, after, limit }` cursor options to `fetchOrderMessages` and wired incremental `after` refetching in `CustomerChatScreen`; added optional `priority?: TicketPriority` to `supportApi.createTicket`; clamped `speed_kph` (`<= 300`) in `safety.ts`.
  - **Features & UX Fixes:**
    - Added **Ride alert sound** preference card (`ToggleSwitch` + `ActionPill` `"Test sound"` wired to `ride-alert-sound.ts`), fixed double bottom padding (`pb-6` with existing `FloatingTabBarSpacer`), removed non-functional `backdrop-blur-md`, and switched Sign out to `Button variant="destructive-soft"` on `DriverAccountScreen`.
    - Added inline **Email OTP Verification** for Fleet Owners on `DriverProfileScreen` (matching `MyProfileScreen`).
    - Displayed `profile.driverNumber` (`Partner ID: DRV-...`) and `StatusTag` (`Verified` / `Not verified`) for `profile.emailVerified` on `MyProfileScreen` and `DriverIdCardScreen`.
    - Removed unbacked `"Notes (optional)"` input from `DailyCheckScreen`.
    - Added non-interactive **"Training & safety videos"** row badged `<StatusTag label={t('common.soon')} tone="brand" />` and switched WhatsApp icon color to `BRAND_COLORS.whatsappGreen` on `DriverSupportScreen`.
  - **Full Ryno Design System Polish:**
    - Replaced all `bg-card` / `border-card` → `bg-surface` / `border-surface`, eliminated all hardcoded hex colors and raw Tailwind emerald/amber/red/neutral classes across all 11 owned screens and `FleetSignupForm`, migrated raw `<Modal>` sheets in `DriverSupportScreen` and `SupportChatScreen` to `AppSheetModal`, and standardized on `ScreenHeader`, `SectionLabel`, `StatusTag`, `ChoiceChip`, `ActionPill`, `EmptyState`, unified Ryno Orange `Button`, and Uber Base `TYPE_SCALE` typography.
- **Files Touched / Created:**
  - `src/lib/api/{driver,auth,content,order-chat,support,safety}.ts`
  - `src/features/auth/hooks/{use-onboarding-form,use-fleet-signup-form}.ts`
  - `src/features/auth/components/fleet-signup-form.tsx`
  - `src/features/driver/screens/{driver-account-screen,my-profile-screen,driver-profile-screen,driver-id-card-screen,daily-check-screen,delete-account-screen,partner-agreement-screen,driver-support-screen,support-chat-screen,support-tickets-screen,customer-chat-screen}.tsx`
- **API / Schema / Contract Impact:** Full parity with backend `/partner/profile`, `/auth/me`, `/partner/onboarding/start` (`referral`), `/partner/daily-check` (`reward_credited`), `/tracking/location`, `/config`, `/content/{key}`, `/orders/{id}/chat/messages` (`after`/`limit`), and `/support/tickets` (`priority`). Read-only backend untouched.
- **Verification Run:**
  - `pnpm typecheck` (`tsc --noEmit`) → **0 errors in all 20 owned files** (only 1 unrelated error reported in sibling-owned `src/features/driver/components/other-vehicle-papers.tsx:216`).
  - `pnpm exec eslint --max-warnings=0` on all 20 owned files → **PASS (0 errors, 0 warnings)**.
  - `pnpm exec prettier --write` on all 20 owned files → **PASS**.
  - Legacy token/modal grep audit across all 20 owned files → **0 violations**.
  - `git -C ../ryno-logis-fastapi-backend status -s` → empty (untouched).
- **Open Blockers / Handoff Notes:**
  - Sibling worker file `src/features/driver/components/other-vehicle-papers.tsx:216` still has a TS error (`existingDocument` prop) left untouched per strict file ownership.

---

## CP-20261212-004 — Registration, Eligibility & Fleet Backend Parity + Full RYNO Design System Visual Polish

- **Timestamp:** 2026-12-12 02:50 IST
- **Agent / API / Author:** Antigravity Subagent (Conversation `0ecdc9ac-41d6-45b2-b0db-79a74758e436`, parent `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-003`
- **Work Summary:**
  - **Backend Parity Gaps Closed (`onboarding.ts`, `eligibility-reason.ts`, `fleet.ts`, `registration-steps.ts`, `use-registration.ts`, `next-step.ts`):**
    - Mapped `ChecklistItem.blocking` (`blocking !== false`), `vehicle_requirement`, `fleet_membership`, `required_documents`, and `missing_documents` in `onboardingApi.getStatus`, plus `isReadyApartFromAgreement` & `isStepBlocking` so non-blocking fleet-driver vehicle steps (`blocking: false`) never block `canSubmit`, `nextStep`, `allSubmitted`, `goToNextStep`, or `ownerPermissionPending`, and render cleanly as informational `"Fleet managed"` rows.
    - Mapped `EligibilityResponse.warnings[]` and `vehicle_id` in `onboardingApi.getEligibility`, added `usePartnerEligibility()`, and surfaced non-blocking compliance warnings in `RegistrationHubScreen`, `RegistrationProgressCard`, and `MyDocumentsScreen`.
    - Mapped `status`, `verification_status`, `rejected_documents`, and `fleet.fleet_id` on `PartnerVehicle` (`onboardingApi.listVehicles`) and surfaced rejection reasons/status in `OtherVehiclesCard` and `SetupVehicleScreen`.
    - Updated wallet-blocked copy (`NEGATIVE_WALLET_BALANCE`, `WALLET_LIMIT_REACHED`, and added `FLEET_WALLET_LOW`) in `eligibility-reason.ts` to instruct partners to contact RYNO Support (online recharge coming soon).
    - Mapped all 9 previously dropped fields on `GET /fleet/vehicles/{id}/documents` (`id`, `rejection_reason`, `identifier_masked`, `has_front`, `has_back`, `front_url`, `back_url`, `urls_expire_at`, `verification_source`) in `fleetApi.listVehicleDocuments`, rendered signed thumbnails, verification source badges, and formatted rejection reasons (`rejectionMessage`) in `VehicleDetailsScreen`, `VehicleDocumentSheet`, and `OtherVehiclePapers`, and forwarded RC `backFileUri` + `expectedPlate`.
    - Fixed `fleetApi.getSetupStatus` so `hasApprovedVehicle` checks actual vehicle approval/readiness rather than falsely returning `true` whenever `NO_VEHICLE` is absent; updated `FleetAttentionSection` and `FleetSetupScreen` accordingly.
  - **Full RYNO Design System Visual Polish:**
    - Replaced every undefined `bg-card`/`border-card` → `bg-surface`/`border-surface`, every hardcoded `#FF5722` and off-brand blue (`#2563eb`, `#E8F1FD`, `#132339`) → `brand` / `bg-brand-soft` / `border-brand-border`, `#F3ECE6` & `#F9F9FB` → `bg-surface-muted`, all hardcoded `<Icon color="#...">` → semantic `tone="..."`, and all raw Tailwind emerald/amber/red classes → semantic status tokens across all owned Registration, Setup, and Fleet files.
    - Fixed `FleetDriversScreen` header centering bug (and upgraded `VehicleDetailsScreen`, `AddDriverScreen`, `CompanyDetailsScreen`) using unified pinned `<ScreenHeader variant="surface" />`.
    - Migrated all 5 Fleet `<Modal>` sheets (`AddFleetVehicleSheet`, `DriveVehiclePicker`, `DriverChoiceSheet`, `DriverOptionsSheet`, `VehicleDocumentSheet`) to `AppSheetModal` with Android 3-button nav bottom insets.
    - Adopted `StatusTag`, `ChoiceChip`, `RadioIndicator`, `SectionLabel`, `ActionPill`, `EmptyState`, and unified Ryno Orange `<Button>` cleanly across all owned files.
- **Files Touched / Created:**
  - `src/lib/api/{onboarding,eligibility-reason,fleet}.ts`
  - `src/features/registration/{registration-steps,use-registration,next-step}.ts`
  - `src/features/registration/components/{step-row,doc-photo-slot,document-preview,document-status-note,licence-photo-card,registration-progress-card}.tsx`
  - `src/features/registration/screens/{registration-hub-screen,driving-licence-screen,identity-screen,my-documents-screen,permissions-screen,profile-photo-screen,selfie-screen,vehicle-type-screen}.tsx`
  - `src/features/driver/screens/{setup-vehicle-screen,setup-bank-screen,owner-permission-screen}.tsx`
  - `src/features/driver/components/{photo-upload-box,other-vehicle-papers,other-vehicles-card}.tsx`
  - `src/features/fleet/components/{add-fleet-vehicle-sheet,company-type-picker,drive-vehicle-picker,driver-choice-sheet,driver-options-sheet,fleet-attention-section,fleet-driver-picker,fleet-member-card,fleet-stats-row,fleet-vehicle-card,fleet-vehicles-section,join-request-card,join-requests-banner,role-switcher,vehicle-document-sheet}.tsx`
  - `src/features/fleet/screens/{add-driver-screen,company-details-screen,fleet-drivers-screen,fleet-setup-screen,vehicle-details-screen}.tsx`
- **API / Schema / Contract Impact:** Full parity with `partner_onboarding/schemas.py` (`ChecklistItem.blocking`, `OnboardingStatusResponse` metadata, `EligibilityResponse.warnings[]`), `vehicle/schemas.py` (`VehicleResponse.status/verification_status/rejected_documents/fleet.fleet_id`, `VehicleDocumentResponse` all 9 fields), and `fleet/setup.py` (`hasApprovedVehicle`). Read-only backend untouched.
- **Verification Run:**
  - `pnpm typecheck` (`tsc --noEmit`) → **PASS (0 errors across the entire project)** (also resolves the transient `other-vehicle-papers.tsx` prop error noted in `CP-20261212-003`).
  - `npx eslint --max-warnings=0` on all owned files → **PASS (0 errors, 0 warnings)**.
  - `npx prettier --check` on all owned files → **PASS**.
  - Forbidden token/modal/raw-color grep audit across all owned files → **0 matches**.
  - `git -C ../ryno-logis-fastapi-backend status -s` → empty (untouched).
- **Open Blockers / Handoff Notes:** None.

---

## CP-20261212-005 — Unified RYNO Design System, Cross-Platform Ride Alert Sound Module, Remaining Backend Parity Fixes & Architecture Check (`6/6 PASS`)

- **Timestamp:** 2026-12-12 03:18 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`, orchestrated with 2 research auditors + 4 parallel implementation engineers)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-002`, `CP-20261212-003`, `CP-20261212-004`
- **Work Summary:**
  - **1. Unified RYNO Design System & Folder Structure (Matching Customer App `logistics-app`):**
    - Synced `src/global.css` to warm Kraft Sand (`#f9f8f5` canvas, `#f4f1eb` muted, `#e7e2d8` border, `#141210` warm ink, `#fff3e6` brand-soft), added missing semantic tokens (`success-soft`, `warning`, `warning-soft`, `disabled-bg`, `disabled-fg`), Uber Base `@theme` type scale (`text-display-*`, `text-heading-*`, `text-label-*`, `text-paragraph-*`), and elevation/hairline utilities (`shadow-card`, `shadow-card-subtle`, `shadow-sheet`, `h-hairline`).
    - Created `src/theme/{colors,typography,motion,use-theme-color,index}.ts` (preserving backwards-compatible shims at `src/hooks/use-theme-color.ts` and `src/lib/motion.ts`), installed `@expo-google-fonts/plus-jakarta-sans` (400–800 loaded via `useFonts` in `src/app/_layout.tsx` + `app.config.ts` + `WEIGHT_FONT_MAP` in `AppText`/`AppTextInput`), added categorized barrels (`src/components/{ui,feedback,layout}/index.ts`, `CATALOG.md`), and ported `CloseButton`, `StatusTag`, `ActionPill`, `ChoiceChip`, `RadioIndicator`, `ToggleSwitch`, `AppSheetModal`, `EmptyState`, and `Skeleton`.
    - Unified `Button` (`primary` = `brand` = Ryno Orange `bg-brand`, `destructive-soft`, `shape`, width-stable loading), standardized `LiquidGlassBackButton` (44pt + iOS `frame()` centering) + `ScreenHeader` (shared by `SetupScreenLayout` across 26 screens), upgraded `FloatingTabBar` to match Customer App's full-width docked bar, and fixed double bottom padding on Orders & Account.
    - Eliminated **100% of undefined `bg-card` / `border-card` (122 → 0)**, **100% of hardcoded `#hex` in `src/features/` (170+ → 0)** (including `#FF5722` orange drift, `#1A1A1A` black CTAs, and `#2563eb` off-brand blue), migrated all bottom sheets to `AppSheetModal`, and added `scripts/check-architecture.mjs` (`pnpm run arch:check`, 6/6 metrics at `0/0`).
  - **2. Cross-Platform Incoming-Ride Alert Sound (`modules/ride-alert-sound/` + `src/lib/ride-alert-sound.ts`):**
    - Built standalone local Expo Module `modules/ride-alert-sound/` (`platforms: ["apple", "android"]`) — kept strictly separate from Android-only `modules/floating-bubble` so `isBubbleSupported` stays false on iOS.
    - Implemented Android Kotlin `AudioTrack` (`USAGE_NOTIFICATION_RINGTONE`, `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`, honors `ringerMode`) and iOS Swift `AVAudioPlayer` (`AVFoundation`, `.ambient` + `.duckOthers`) synthesized 3-note rising bell chimes (plus urgent double-chime for Priority offers), with OTA-safe `requireOptionalNativeModule` + rhythmic haptic fallback.
    - Wired `playRideAlert`/`stopRideAlert` into `src/app/(tabs)/_layout.tsx`, `incoming-job-screen.tsx`, and `use-driver-realtime.ts`, and added **"Ride alert sound"** `<ToggleSwitch>` + **"Test sound"** `<ActionPill>` in `DriverAccountScreen`.
  - **3. Final Exhaustive Backend Delta Fixes & Clean "Coming Soon" Badges:**
    - Fixed P0 Trip WS double `/ws/ws/trips/{id}` bug (`driver-socket.ts` → `/trips/${tripId}`), P0 Background GPS telemetry (`heading`, `accuracy_meters`, `trip_id`, `recorded_at`, nullable `speed_kph`), P0 WebP MIME client-side rejection (`file-part.ts` strictly JPG/PNG/PDF), P1 `ChecklistItem.blocking: false` fleet-driver onboarding support, and P1 tip double-count after `final_amount` (`payment.hasFinalAmount`).
    - Wired `GET /wallet/orders/{order_id}` on `TripDetailsScreen` in Driver mode, multi-vehicle switching for independent drivers on Home header, real `profile.performance` in `TripTracker`, `driver_number` + `email_verified` on Profile/ID card, Fleet Owner email OTP on `DriverProfileScreen`, `tiers[]` + claim `note`/`tier_target` on Incentives, `referralEarnings` on Earnings, `per_minute`/`gst_percent`/`handling_fee`/`commission_base` on Rate Card, all 9 `FleetVehicleDocumentResponse` fields (thumbnails + rejection reasons) in `VehicleDetailsScreen`, `referral` apply/reject feedback on onboarding, `after` cursor on Order Chat, real stop contact name on drop complete, and `?language=` on `GET /config`.
    - Removed unbacked Daily Check `"Notes"` input; added clean `<StatusTag label="Soon" />` cards for Training & safety videos (Support), Online wallet recharge (Wallet), Partner Insurance & Fuel Perks (Rewards), and Driver Referrals (501).
- **Files Touched / Created:** `src/global.css`, `src/theme/**`, `src/components/{CATALOG.md,floating-tab-bar.tsx,ui/**,feedback/index.ts,layout/index.ts}`, `modules/ride-alert-sound/**`, `src/lib/ride-alert-sound.ts`, `scripts/check-architecture.mjs`, `package.json`, `app.config.ts`, `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, and all Driver/Fleet/Auth/Registration screens & APIs (`ryno-logis-fastapi-backend/` strictly untouched).
- **API / Schema / Contract Impact:** Fixed `WS /api/v1/ws/trips/{id}` path, full `/tracking/location` background payload, `GET /wallet/orders/{id}`, `GET /config?language=`, and exact schema parity across onboarding, fleet docs, incentives, rate card, earnings, and daily check.
- **Verification Run:**
  - `pnpm run arch:check` → **6/6 PASS** (`bgCardUndefined: 0/0`, `hexInFeatures: 0/0`, `rnAlertImports: 0/0`, `rawRnTextOrView: 0/0`, `featureToApp: 0/0`, `unguardedConsole: 0/0`)
  - `pnpm run typecheck` (`tsc --noEmit`) → **PASS (0 errors)**
  - `pnpm run lint:strict` (`eslint . --max-warnings=0`) → **PASS (0 errors, 0 warnings)**
  - `pnpm run format:check` → **PASS**
  - Live Android QA on `emulator-5554` (`com.ryno.driver.app` against cleared Metro `:8082`): visually verified polished Kraft Sand + crisp white elevated cards, Plus Jakarta Sans typography, live `profile.performance` tracker (`Last 10 trips · 38% acceptance`), full-width docked tab bar, Orders `ChoiceChip`/`EmptyState`, Account `Partner ID`, **Ride alert sound** toggle & `Test sound` pill, and zero 3-button nav overlaps.
  - `git -C ../ryno-logis-fastapi-backend status -s` → **empty (untouched)**.
- **Open Blockers / Handoff Notes:**
  - Run a native build (`pnpm android` / `cd ios && pod install && pnpm ios`) when ready to bake `modules/ride-alert-sound` native bell audio, `BubbleView.kt` `"TOTAL FARE"`, `AndroidManifest.xml` `configChanges`, and the white launcher icon into the installed binary (existing prebuilt APK runs cleanly via rhythmic haptic fallback in the meantime).

---

## CP-20261212-006 — Live Android Cross-Check Visual QA Fixes & Full-Screen Verification

- **Timestamp:** 2026-12-12 09:08 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-005`
- **Work Summary:**
  - Conducted a full live Android cross-check across 16+ signed-in screens on `emulator-5554` (`com.ryno.driver.app` on cleared Metro `:8082`) and caught & fixed 3 visual polish issues directly from rendered screenshots:
    1. **Support Chat Banner Overflow:** Wrapped the `"Live support hours"` + ticket code row in `support-chat-screen.tsx` with `flex-wrap` and a `bg-surface-muted` ticket badge so long ticket IDs (`TKT-261212-Q898JBE9`) never clip past the card border on narrow screens or max font scale.
    2. **Segmented Control Contrast & Font Scaling:** Replaced `@expo/ui/community/segmented-control` inside `src/components/ui/segmented-control.tsx` (which rendered dark gray text on `#FF4F17` on Android Material3 and ignored bounded font scaling) with a cross-platform RYNO pill segmented control (`bg-brand` active pill with crisp white `text-brand-foreground` and bounded `AppText` scaling). Verified live on Earnings (`Today / This week / This month`) and Incentives (`Daily / Weekly / Bonus`).
    3. **Driver ID Card Status Pill Contrast:** Added a solid elevated `bg-surface border border-divider shadow-card-subtle` container to the `"Approved"` `StatusTag` over the Ryno Orange ID card header banner so the green shield badge pops sharply.
  - Verified live screenshots for Home, Orders, Account (top/bottom/footer + Ride alert sound + Language sheet), Side Drawer (`Soon` badges), Help & Support, Live Support Chat (`24×7 Assistant`), Earnings, Rate Card, Incentives, Rewards (`Soon`), Wallet (`Online wallet recharge · Soon`), Driver ID Card, Daily Vehicle Check, My Vehicle, Documents & KYC, and Account Deletion (with live backend blockers).
- **Files Touched / Created:**
  - `src/features/driver/screens/support-chat-screen.tsx` — Wrapped live hours & ticket reference pill cleanly.
  - `src/components/ui/segmented-control.tsx` — Unified high-contrast RYNO pill segmented control with bounded `AppText` font scaling.
  - `src/features/driver/screens/driver-id-card-screen.tsx` — Solid white elevated pill surface for status badge over orange card banner.
- **API / Schema / Contract Impact:** None (UI presentation polish only; `ryno-logis-fastapi-backend/` untouched).
- **Verification Run:**
  - `pnpm run arch:check` → **6/6 PASS (0/0)**
  - `pnpm run typecheck` → **PASS (0 errors)**
  - `pnpm run lint:strict` → **PASS (0 errors, 0 warnings)**
  - `pnpm run format:check` → **PASS**
  - Live Android visual verification (`emulator-5554`) → **PASS (0 Metro JS errors, all 3 polish fixes verified in live re-captures)**.
- **Open Blockers / Handoff Notes:**
  - Driver App parity, design system unification, font scaling, ride alert sound, and live QA are complete. Before/After showcase PDF & guide stored outside the repo in conversation artifacts (`parity-docs/`).

---

## CP-20261212-007 — Driver App VAPT Storage/Manifest Hardening, `eas.json` & Selfie Quality/Framing Gate

- **Timestamp:** 2026-12-12 10:05 IST
- **Agent / API / Author:** Antigravity Subagent Worker C (Conversation `58f0ab37-7cd1-423a-8aff-660da2940aea`, parent `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-006`
- **Work Summary:**
  - **1. Driver App VAPT Security Hardening (`TODO.md` §4.2):**
    - Upgraded `src/lib/storage.ts` to generate and persist a random 32-byte ASCII (`AES-256`) MMKV encryption key inside hardware-backed `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, `com.ryno.driver.app.secure`), re-keying existing unencrypted `logistics_driver_app_storage` in place via `legacy.encrypt(newKey, 'AES-256')` so active drivers retain profile, drafts, language, and payout state without forced logout.
    - Migrated JWT `accessToken`/`refreshToken` storage in `src/lib/auth/utils.ts` directly into hardware-backed `expo-secure-store` via synchronous `getItem`/`setItem` + race-safe wipe/delete (`removeItemSync`), with automatic one-time migration and purge of legacy MMKV `auth_token` and zero plaintext disk/MMKV token fallback on native (safe volatile memory fallback on Web/Node/tests).
    - Created `plugins/with-security-hardening.js` (registered in `app.config.ts`) enforcing `android:allowBackup="false"` on `<application>` while preserving `SYSTEM_ALERT_WINDOW` and `RECEIVE_BOOT_COMPLETED`, updated `android/app/src/main/AndroidManifest.xml` to `android:allowBackup="false"`, and added `eas.json` with `development`, `preview`, and `production` build profiles.
  - **2. Selfie Quality, Resolution & Framing Gate (`TODO.md` §2.2):**
    - Created `src/lib/selfie-quality.ts` (`validateSelfiePhoto`, `evaluateSelfieQuality`, `parseImageDimensionsFromBytes`) enforcing `>= 480 × 480` px minimum resolution (from camera dimensions or PNG IHDR / JPEG SOF headers), rejecting empty/corrupted/pitch-black tiny captures (`< 15 KB`) and oversize uploads (`> 10 MB`), and blocking WebP / non-JPG-PNG MIME types via magic-byte sniffing.
    - Upgraded `src/features/registration/screens/selfie-screen.tsx` to a portrait oval viewfinder with a centered dashed oval face alignment guide, `pickPictureSize` floor at `>= 480 px`, verified/error `StatusTag` badges, explicit `bg-danger-soft` / `border-danger-border` quality-failure banner, hard-blocked submission until validation passes, and prominent `"Retake selfie"` recovery — 100% aligned with RYNO Design System tokens (zero hexes, zero raw RN primitives).
- **Files Touched / Created:**
  - `src/lib/storage.ts` — Hardware-backed SecureStore MMKV AES-256 key generation/migration + zero-plaintext `secureStorage` sync/async helpers.
  - `src/lib/auth/utils.ts` — Direct `expo-secure-store` JWT persistence with seamless one-time legacy MMKV token migration and purge.
  - `plugins/with-security-hardening.js` — Created Expo config plugin setting `android:allowBackup="false"` while preserving Driver App permissions.
  - `app.config.ts` — Registered `./plugins/with-security-hardening`.
  - `android/app/src/main/AndroidManifest.xml` — Updated `android:allowBackup="false"`.
  - `eas.json` — Created `development`, `preview`, and `production` EAS build profiles.
  - `src/lib/selfie-quality.ts` — Created client-side selfie quality, resolution, size, and format validator.
  - `src/features/registration/screens/selfie-screen.tsx` — Added framed oval face guide, quality gate enforcement, error banner, and `"Retake selfie"` flow.
- **API / Schema / Contract Impact:** None (client-side security hardening and local selfie validation only; `ryno-logis-fastapi-backend/` untouched).
- **Verification Run:**
  - `pnpm run arch:check` → **6/6 PASS (0/0)**
  - `pnpm run typecheck` (`tsc --noEmit`) → **PASS (0 errors)**
  - `pnpm run lint:strict` (`eslint . --max-warnings=0`) → **PASS (0 errors, 0 warnings)**
  - `pnpm run format:check` → **PASS**
  - Runtime Node assertions (`plugins/with-security-hardening.js`, `AndroidManifest.xml`, `eas.json`, `storage.ts` AES-256 in-place migration & Web safety, `auth/utils.ts` SecureStore migration & purge, and 11/11 `selfie-quality.ts` unit cases) → **PASS**
  - `git -C ../ryno-logis-fastapi-backend status -s` → **empty (untouched)**
- **Open Blockers / Handoff Notes:**
  - Run a native Android/iOS rebuild (`pnpm android` / `cd ios && pod install && pnpm ios` or EAS build via `eas.json`) when packaging release binaries so `android:allowBackup="false"` and native modules are baked into the final APK/AAB/IPA.

---

## CP-20261212-008 — Removed All Fare, Earning & Commission Breakdowns Across Driver App

- **Timestamp:** 2026-12-12 10:36 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-007`
- **Work Summary:**
  - **Active Trip Payment (`stop-verification-screen.tsx`):** Deleted `src/features/driver/components/collection-breakdown.tsx` (`"Includes a ₹X coupon discount"`, `"Includes ₹X waiting charge"`) and cleaned dead `CollectionBreakdown` / `mapBreakdown` / `JobPayment.breakdown` code from `models.ts` and `jobs.ts` while keeping `amountToCollect` & `hasFinalAmount` intact.
  - **Trip Details (`trip-details-screen.tsx`):** Removed itemized `Priority bonus` and `Customer tip` sub-rows under `Net earning` and removed all itemized `orderWallet.entries` ledger rows (`Trip earning`, `Cash collected by driver`, `Incentive`, `Referral`, `Customer tip`, `Adjustment`); Driver mode displays a single clean `Net earning` total + status tag, and Fleet Owner mode displays a single clean `Net to fleet wallet` total + status tag.
  - **Trip Complete (`trip-complete-screen.tsx`):** Removed itemized `orderWallet.entries` breakdown rows and unused `earningsApi.getOrderWallet` (`earnings.ts`), showing only the clean single headline total + settlement status tag.
  - **Earnings (`my-earnings-screen.tsx`):** Removed `"Included bonuses & extras"` (`BreakdownRow`: Priority bonus, Customer tips, Referral rewards) and the `"Trips ₹X + Incentives ₹Y + Referrals ₹Z"` formula sub-line.
  - **Rate Card (`rate-card-screen.tsx`) & Format (`format.ts`):** Removed the itemized `"Commission breakdown"` component chips box and customer-side `GST`/`Handling fee` rows (keeping clean core partner rate rows), and deleted dead 0-caller `formatEarning` from `format.ts`.
- **Files Touched / Created:**
  - Deleted `src/features/driver/components/collection-breakdown.tsx`
  - Modified `src/features/driver/screens/{stop-verification-screen,trip-details-screen,trip-complete-screen,my-earnings-screen,rate-card-screen}.tsx`, `src/lib/api/{models,jobs,earnings}.ts`, `src/lib/format.ts`
- **API / Schema / Contract Impact:** None (`ryno-logis-fastapi-backend/` untouched).
- **Verification Run:**
  - `pnpm run arch:check` → **6/6 PASS (0/0)**
  - `pnpm run typecheck` → **PASS (0 errors)**
  - `pnpm run lint:strict` → **PASS (0 errors, 0 warnings)**
  - `pnpm run format:check` → **PASS**
  - `git -C ../ryno-logis-fastapi-backend status -s` → **empty (untouched)**
- **Open Blockers / Handoff Notes:** None.

---

## CP-20261212-009 — Full Customer + Driver Flow QA on Emulator (Cash, Recorded)

- **Timestamp:** 2026-12-12 10:55 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE` (QA only, no code changes)
- **Follows up on:** `CP-20261212-008`
- **Work Summary:**
  - Same run as `logistics-app` CP-20261212-004. Driver side passed: go online → floating bubble request → View & Accept → Accept → Arrived at pickup → PIN auto-verified → Arrived at drop (200 m geofence; emulator GPS moved to the drop point with the user's OK, then restored) → delivery code → Cash collected ₹55 → Delivery complete (₹40 earning) → back offline.
  - No driver-app bugs seen in this run.
- **Files Touched / Created:** this entry only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** Manual flow via argent, screen-recorded.
- **Open Blockers / Handoff Notes:** None.

---

## CP-20261212-010 — Same Button Re-parenting Crash Guard as Customer App

- **Timestamp:** 2026-12-12 11:03 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-009`
- **Work Summary:**
  - The driver app's `Button` had the same pattern that crashed the customer app on Book (label row flattened by Fabric, then re-parented when `loading` adds `opacity-0` during the press animation). Added `collapsable={false}` to that row in `src/components/ui/button.tsx`. Not seen crashing in the driver app yet; this is preventive.
  - Re-test run (customer `CP-20261212-005`) passed on the driver side too: accept, pickup PIN, arrive at drop, delivery code, cash ₹55, Delivery complete; driver set back offline and emulator GPS restored.
  - `prettier --write checkpoint.md` also normalised one `***` separator line and a blank line between earlier entries (whitespace/separator only).
- **Files Touched / Created:** `src/components/ui/button.tsx`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `typecheck` PASS, `lint:strict` PASS, `arch:check` PASS, `format:check` PASS.
- **Open Blockers / Handoff Notes:** None.

---

## CP-20261212-011 — Responsive Layout for Foldables and Tablets

- **Timestamp:** 2026-12-12 17:50 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-010`; mirrors customer app `logistics-app` CP-20261212-006.
- **Work Summary:**
  - New `src/components/layout/responsive.tsx` (`useResponsiveLayout`, `useContentWidth`, `useMapOverlayInset`, `ResponsiveColumn`; 600 / 640 / 560 dp), exported from `src/components/layout`.
  - Root stack `screenLayout` centres every route except `active-delivery` on wide windows.
  - `active-delivery`: top bar and bottom panel aligned to a centred 560 dp column; map stays full width.
  - `AppSheetModal` centred card (max 560 dp) on wide; `OptionSheet` content capped at 640 dp (Material sheet max); location-permission card `max-w-[400px]`.
  - README "Screen sizes" section.
- **Files Touched / Created:** `src/components/layout/responsive.tsx` (new), `src/components/layout/index.ts`, `src/app/_layout.tsx`, `src/components/ui/app-sheet-modal.tsx`, `src/components/ui/option-sheet.tsx`, `src/components/location-permission-gate.tsx`, `src/features/driver/screens/active-delivery-screen.tsx`, `README.md`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `typecheck`, `lint:strict`, `arch:check` (0 FAIL/WARN), `format:check` PASS. Pixel Fold emulator open (~830 dp): Home, Account and the Switch vehicle sheet centred (sheet opened and cancelled, nothing changed); closed: unchanged phone layout. Screenshots in workspace `qa-videos/responsive/driver-*` (not committed).
- **Open Blockers / Handoff Notes:** `active-delivery` and `OptionSheet` not seen on the open fold (need a live job; no backend writes made). Not tested: landscape, iPad (driver `app.config` iOS tablet flag not changed), registration/camera screens on wide.

---

## CP-20261212-012 — Removed Untracked `eas.json`

- **Timestamp:** 2026-12-12 18:05 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-007` (which added `eas.json`)
- **Work Summary:** At the user's request, removed the untracked `eas.json` (EAS Build/Submit profiles). The project does not build with EAS (no EAS project ID in `app.config.ts`), and nothing else referenced the file. Moved to macOS Trash, not hard-deleted.
- **Files Touched / Created:** `eas.json` (removed), `checkpoint.md`.
- **API / Schema / Contract Impact:** None. Local builds (`pnpm android` / `pnpm ios`) unaffected.
- **Verification Run:** File gone; grep found no other references.
- **Open Blockers / Handoff Notes:** If EAS builds are wanted later, run `eas init` and recreate one `eas.json` per app with matching profiles.

---

## CP-20261212-013 — Verification of All Uncommitted Changes (Read-Only Audit)

- **Timestamp:** 2026-12-12 18:30 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-012`
- **Work Summary:** Reviewed every uncommitted change in this repo (own and other agents') and ran all checks. No code changed in this entry.
- **Files Touched / Created:** `checkpoint.md` only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `typecheck`, `lint:strict`, `arch:check` (0 FAIL), `format:check` PASS. Reviewed SecureStore token storage (sign-out/sign-in race guarded), MMKV AES-256 migration, fare-breakdown removal (`hasFinalAmount` with cached amount is consistent: cache only written after verify-code), selfie quality gate (480 px / 15 KB / 10 MB limits).
- **Open Blockers / Handoff Notes:** (1) `lib/storage.ts`: if the SecureStore key cannot be read, storage falls back to memory only. (2) Selfie gate not tried on device (needs an unregistered account). (3) Plugin change needs a native rebuild.

---

## CP-20261212-014 — Ride Request List Redesign + Text Size Merge Fix

- **Timestamp:** 2026-12-12 19:35 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Work Summary:** Incoming request page redesigned as a request list (one or many offers): new `RideOfferCard` (big total fare only, distance-led route with area labels, cash collect line, SVG countdown ring on a round skip/ignore button, large Accept, "Decline with a reason" link). Header sound ON/OFF switch (same stored setting as Account). Removed the old single-offer detail view; page auto-closes when the last offer goes. Found and fixed an app-wide bug: `src/lib/cn.ts` re-exported plain `cn`, which dropped every custom type-scale class when a colour class followed; now uses `createCn` with the type scale (copied from the customer app's `src/utils/cn.ts`).
- **Files Touched / Created:** `src/features/driver/components/ride-offer-card.tsx` (new), `src/features/driver/screens/incoming-job-screen.tsx`, `src/lib/cn.ts`, `README.md`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None (same accept / reject calls; skip sends reason "Ignored" as before).
- **Verification Run:** typecheck, lint:strict, arch:check (0 FAIL/WARN), format:check PASS. On emulator-5554: two sample offers placed only in the on-device query cache (nothing sent to the server) showed correctly; Home, Account and My trips checked after the text-size fix. Accept/decline were not tapped (they would call the backend).
- **Open Blockers / Handoff Notes:** Not tried with a real offer. The text-size fix makes most driver text larger (as designed); other screens (registration, active delivery, wallet) not re-checked visually.

---

## CP-20261212-015 — Design System Alignment With Customer App (Type Scale, Colours, Guard Rules)

- **Timestamp:** 2026-12-12 19:55 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-014`
- **Work Summary:** Font scaling (85%–120% clamp in `AppText`) and Plus Jakarta Sans weights were already the same as the customer app; they now take effect because `cn` keeps type-scale classes (CP-014). Replaced 328 off-scale text sizes in 52 files (`text-[11–20,28px]`, `text-xs…3xl`) with the nearest type-scale token (label-* for one-line text, paragraph-* where a `leading-*` showed wrapped text, dropping the manual line height). Waiting bar now uses `danger`/`warning` theme colours instead of Tailwind red/amber; map "you are here" dot uses a new `--color-location` token (light + dark). `--font-sans` matches the customer app. `scripts/check-architecture.mjs` gains `offScaleFontSize` (same regex as the customer app) and `rawPaletteColor`, both baseline 0.
- **Files Touched / Created:** 52 `src/**/*.tsx` (size classes only), `src/global.css`, `src/features/driver/components/{waiting-bar,map-markers}.tsx`, `src/features/driver/screens/incoming-job-screen.tsx`, `scripts/check-architecture.mjs`, `README.md`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck, lint:strict, arch:check (8/8 PASS), format:check PASS. Emulator (folded): Home, side menu, Wallet, My trips, Account look correct. Started the driver Metro on 8082 (`expo start --dev-client`, CI mode) and `adb reverse tcp:8082` because the earlier dev servers had stopped.
- **Open Blockers / Handoff Notes:** Not checked at min/max system text size (needs an emulator settings change). Registration, active delivery, chat and incentives screens not re-checked visually after the size mapping. Dark overlays/white text on photos (`bg-black/50`, `text-white`) left as is, as in the customer app.

---

## CP-20261212-016 — System Text Size Test (200% / 85%) + Capped-Text Measurement Fix

- **Timestamp:** 2026-12-12 20:10 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `PARTIAL` (logged-in screens not re-verified after the fix)
- **Follows up on:** `CP-20261212-015`
- **Work Summary:** With user approval set emulator `font_scale` to 2.0, then 0.85, then restored 1.0. At 200% app text stops at 120% as designed (Home, menu, Wallet OK). Found: (1) wrapped text cut off when capped (Wallet "Withdraw to bank" showed "Withdraw to") — the Text kept its size class (16 pt) while the capped style drew 19.2 pt, so Android measured one size and drew another; `AppText` now drops size/line-height classes when it applies the capped style. (2) "−₹500" split after the minus sign; `formatRupees` and trip-details signed amounts now put a word joiner (U+2060) after the sign. `check-architecture.mjs` exempts `app-text.tsx` from the type-scale rule (it names the classes in its own regex).
- **Files Touched / Created:** `src/components/ui/app-text.tsx`, `src/lib/format.ts`, `src/features/driver/screens/trip-details-screen.tsx`, `scripts/check-architecture.mjs`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck, lint:strict, arch:check, format:check PASS. Sign-in screen OK at 85% and 200%.
- **Open Blockers / Handoff Notes:** After reloads with the Argent JS debugger attached, the app hit a start-up red box ("property is not writable" in `setUpDefaultReactNativeEnvironment`) twice; a clean Metro restart fixed it. During those crashes the QA driver session ended (most likely a refresh-token rotation lost mid-crash → 401 → sign-out), so the Wallet fix and the minus-sign fix were NOT re-checked on device; needs a sign-in (OTP) by a person. The customer app's `AppText` has the same "class + capped style" pattern and may cut off wrapped text at large system sizes too; not changed or tested. Driver Metro left running on 8082 (started by this session) with `adb reverse tcp:8082`.

---

## CP-20261212-020 — Text Size Fixes Confirmed On Device

- **Timestamp:** 2026-12-12 20:15 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-016`
- **Work Summary:** After the user signed the QA driver back in, set emulator `font_scale` 2.0: Wallet "Withdraw to bank" now shows in full, and "−₹500" wraps as one piece. Restored `font_scale` 1.0; Home normal.
- **Files Touched / Created:** `checkpoint.md` only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** On-device screenshots at 200% and 100% (emulator-5554).
- **Open Blockers / Handoff Notes:** The customer app's `AppText` has the same pattern and is untested at large system sizes.

---

## CP-20261212-017 — External Packages Audit, Expo SDK 58 Alignment (20/20 `expo-doctor`) & P0/P2 API Usage Fixes

- **Timestamp:** 2026-12-12 18:55 IST
- **Agent / API / Author:** Antigravity Coordinator + Parallel External Packages Auditor (`578f8471`) & Engineer (`75b272cb`) (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-016`
- **Work Summary:**
  - **Expo SDK 58 alignment & dependency hygiene:**
    - Removed unused native dependencies: `@expo-google-fonts/inter`, `expo-device`, and `react-native-nitro-text-decoder`.
    - Added `expo-crypto` (`~58.0.9`) for OS-backed CSPRNG (`getRandomValues` / `getRandomBytes`) in MMKV AES-256 key generation (`src/lib/storage.ts`, with safe lazy-require fallback for pre-rebuild binaries).
    - Aligned all 13 SDK 58 packages (`expo` `~58.1.3`, `@expo/ui` `~58.1.2`, `expo-camera` `~58.0.15`, `expo-file-system` `~58.0.18`, `expo-location` `~58.0.24`, `expo-router` `~58.1.0`, `expo-secure-store` `~58.0.4`, `expo-status-bar` `~58.0.6`, `expo-task-manager` `~58.0.15`, `react-native` `0.88.2`, `react-native-screens` `~4.31.0`, `react-native-keyboard-controller` `1.22.7`, `react-native-svg` `15.16.0`) and safely updated non-Expo patches/minors (`@tanstack/react-query` `5.108.7`, `uniwind` `1.14.1`, `react-native-qrcode-svg` `6.3.59`, `prettier` `3.10.2`, `eslint-config-prettier` `10.2.0`, `lint-staged` `17.7.0`).
    - Added `minimumReleaseAgeExclude` for official Expo packages in `pnpm-workspace.yaml`.
  - **P0 API usage fixes:**
    - `expo-location/next` (`src/lib/background-location.ts`, `src/hooks/use-location-reporter.ts`): replaced `(position as any).accuracy` with `position.horizontalAccuracy` (previously silently dropping `accuracy_meters`) and removed unnecessary `as any` casts on `heading` and `speed`.
    - `expo-symbols` (`src/components/ui/icon.tsx` + 4 call sites): eliminated `name as any` on `<SymbolView>`, type-checked all iOS 17-compatible SF Symbols against `sf-symbols-typescript`, routed non-SF brand icon `whatsapp` to cross-platform Ionicons `logo-whatsapp`, and replaced invalid/iOS-18-only keys (`check` → `checkmark`, `document` → `doc.text`, removed `crosshair`).
    - `expo-text-extractor` (`src/lib/ocr.ts`): isolated `import('expo-text-extractor')` failure so missing native modules return `{ supported: false, lines: [] }` instead of hard-blocking KYC uploads as unreadable photos.
    - `expo-file-system` (`src/lib/api/file-part.ts`, `src/lib/selfie-quality.ts`): passed `FileMode.ReadOnly` to `file.open(FileMode.ReadOnly)` so read-only images open cleanly for MIME sniffing and dimension validation.
    - `uniwind` (`src/components/ui/app-safe-area-view.tsx`): wrapped `react-native-safe-area-context`'s `SafeAreaView` with `withUniwind(SafeAreaView)`.
    - `@expo/ui@58.1.2` (`src/components/ui/option-sheet.tsx`): removed premature `if (!isPresented) return null` and redundant outer `<Host>` wrapper so native bottom-sheet dismiss animations complete cleanly.
    - `react-native-keyboard-controller` (`src/components/ui/app-sheet-modal.tsx`): set `className="justify-end"` and `pointerEvents="box-none"` on `<AppKeyboardAvoidingView>` so keyboard-aware sheets stay bottom-anchored and backdrop taps still dismiss.
  - **P2 cleanups:**
    - Migrated `uploadMultipart` in `src/lib/api/client.ts` completely off `expo-file-system/legacy` to `new File(...).upload(..., { uploadType: UploadType.MULTIPART })`.
    - Cleaned `app.config.ts`: moved deprecated `ios.deploymentTarget` out of `expo-build-properties` to top-level `ios.deploymentTarget: '17.0'`, removed duplicate legacy Google Maps keys, and corrected the `expo-image-picker` comment.
    - Guarded `ratio` vs `pictureSize` in `selfie-screen.tsx`, updated `SplashScreen.hide()` in `src/lib/splash.ts`, and switched Reanimated `.value` accesses in `waiting-bar.tsx` and `status-bar-scrim.tsx` to `.get()`/`.set()`.
- **Files Touched / Created:**
  - `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `app.config.ts`
  - `src/lib/storage.ts`, `src/lib/background-location.ts`, `src/lib/ocr.ts`, `src/lib/splash.ts`, `src/lib/selfie-quality.ts`, `src/lib/api/client.ts`, `src/lib/api/file-part.ts`
  - `src/hooks/use-location-reporter.ts`
  - `src/components/ui/icon.tsx`, `src/components/ui/app-safe-area-view.tsx`, `src/components/ui/option-sheet.tsx`, `src/components/ui/app-sheet-modal.tsx`, `src/components/ui/status-bar-scrim.tsx`
  - `src/features/driver/components/waiting-bar.tsx`, `src/features/driver/screens/setup-vehicle-screen.tsx`, `src/features/fleet/components/company-type-picker.tsx`, `src/features/auth/components/fleet-signup-form.tsx`, `src/features/fleet/screens/company-details-screen.tsx`, `src/features/registration/screens/selfie-screen.tsx`
- **API / Schema / Contract Impact:** None (restores `accuracy_meters` population on existing location reports using `position.horizontalAccuracy`).
- **Verification Run:**
  - `npx expo-doctor` → **PASS (`20/20 checks passed. No issues detected!`)**
  - `pnpm run arch:check` → **PASS (`8/8 PASS`, `0/0` across all metrics)**
  - `pnpm run typecheck` → **PASS (`0` errors)**
  - `pnpm run lint:strict` → **PASS (`0` errors, `0` warnings)**
  - `pnpm run format:check` → **PASS**
  - `npx expo config --json` → **PASS**
- **Open Blockers / Handoff Notes:**
  - Local git-ignored `android/` and `ios/` folders still contain pre-upgrade native artifacts (old `Inter_*.ttf` entries and pre-`expo-crypto` pods/Gradle); run `npx expo prebuild --clean` + native rebuild before device/store builds. Existing dev APKs continue working via the lazy `expo-crypto` fallback.

---

## CP-20261212-018 — Text Inputs Get the Capped-Size Fix Too

- **Timestamp:** 2026-12-12 20:25 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-016` and `CP-20261212-020` ("Text Size Fixes Confirmed On Device", renumbered from a duplicate 017)
- **Work Summary:** `stripTypeSizeClasses` is now exported from `app-text.tsx` and also used by `AppTextInput` when the size is capped. The size-class pattern is written as `leading[-]`, so the type-scale rule needs no exemption; the `app-text.tsx` exemption in `check-architecture.mjs` was removed. Same change made in the customer app (its CP-20261212-011).
- **Files Touched / Created:** `src/components/ui/app-text.tsx`, `src/components/ui/app-text-input.tsx`, `scripts/check-architecture.mjs`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck, lint:strict, arch:check, prettier on `src` + `scripts` PASS.
- **Open Blockers / Handoff Notes:** `format:check` fails only on the `***` separator in another agent's CP-20261212-017 entry (not edited).

---

## CP-20261212-019 — Push and KYC Audit Notes; README KYC Line Corrected

- **Timestamp:** 2026-12-12 21:10 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `DONE`
- **Work Summary:** README said PAN goes to a provider and Aadhaar to manual review; it is the other way round. Now: Aadhaar via DigiLocker, DL and RC via Easebuzz lookups are automatic; PAN, selfie and `MANUAL_REVIEW` outcomes are checked in the CMS; bank uses the mock check. The app sends no push token (no push setup); backend has only a dev push sender (BACKEND_TODO.md).
- **Files Touched / Created:** `README.md`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck, lint:strict, arch:check PASS; `format:check` fails only on `checkpoint.md` `***` separators from another agent's entries.
- **Open Blockers / Handoff Notes:** Driver push setup waits on a backend FCM sender.

---

## CP-20261212-021 — New-Number Onboarding Run + Honest Selfie Check Text

- **Timestamp:** 2026-12-12 19:35 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `refactor_codebase`
- **Status:** `PARTIAL`
- **Work Summary:** Rebuilt and reinstalled the debug app (prebuild + `assembleDebug`, arm64) after the package upgrades; it starts fine. On a fresh account (user signed in), took onboarding as far as possible with test data: selfie (emulator camera) + gender submitted (Profile photo now "In review"); vehicle form filled (2 Wheeler, test plate, Honda Activa, Petrol, owner) and RC front photo taken — the OCR gate correctly refused it ("Document number not clearly visible") and kept Save disabled. Stopped there: DL, RC, PAN, Aadhaar and bank need real ID numbers or document photos. Fixed misleading selfie text: the check only looks at file size/resolution/format (`lib/selfie-quality.ts`), but said "Selfie quality verified · Face clearly framed" even for a photo with no face. Now "Photo is clear enough · Photo size and resolution are fine · A RYNO reviewer checks that it shows your face".
- **Files Touched / Created:** `src/features/registration/screens/selfie-screen.tsx`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None. Test account on the live server now has a selfie (emulator test scene, not a face) waiting in CMS review — reject it there.
- **Verification Run:** typecheck PASS; eslint + prettier on the changed file PASS; new text checked on device.
- **Open Blockers / Handoff Notes:** Not committed. Remaining onboarding steps need real documents.

---

## CP-20261213-001 — Font and Display Size QA on LG G8X: Four Layout Fixes

- **Timestamp:** 2026-12-13 17:55 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Status:** `DONE`
- **Work Summary:**
  - Release build installed on the LG G8X (approved test driver signed in by the user; left offline). Checked 16 screens at text 85%/100%/130% and density 357/420/546. Text is already clamped to 85%–120% in `AppText`.
  - Fixed at the largest display size (window width under 360 dp):
    - Driver ID card: "RYNO PARTNER" ran into the driver number and cut it off; plate and phone split mid-way in the two-column fields (one field per row when narrow).
    - Rate card: vehicle name cut to "2 W…" and "Effective" broke mid-word (fee tag moves under the name when narrow).
    - Help & support: Call / Email / WhatsApp overflowed and split "WhatsApp" (one button per row when narrow).
    - Account card: name up to two lines; phone and partner ID shrink slightly instead of splitting.
- **Files Changed:** `src/features/driver/screens/driver-id-card-screen.tsx`, `rate-card-screen.tsx`, `driver-support-screen.tsx`, `driver-account-screen.tsx`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck, lint:strict, arch:check PASS; prettier on changed files PASS. Fixes seen on the phone at density 546; smallest and default sizes unchanged.
- **Open Blockers / Handoff Notes:** Not checked: job offer, active delivery, pickup/drop verification and trip complete (need a live job), and registration screens (account already approved). Not committed.

---

## CP-20261213-002 — Full Trip Test on the Emulator; Offer Card Collect Note

- **Timestamp:** 2026-12-13 18:45 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Status:** `DONE`
- **Follows up on:** CP-20261213-001
- **Work Summary:**
  - Approved test driver on the emulator (GPS set by adb), with the owner's go-ahead: offer received within seconds, accepted, the 200 m arrival check refused at 1.4 km, arrived, a wrong pickup code refused, the right code accepted, arrived at drop, delivery code accepted, cash collected, Delivery complete.
  - "Show UPI QR" at the drop failed with "Our server is having trouble" (5xx from `POST /partner/jobs/{id}/payment/qr`, the Easebuzz call on the server). Written up in `../BACKEND_TODO.md`.
  - The offer card's yellow "Collect ₹… at drop" note now shows only when it adds something (collect at pickup, an amount other than the fare, or show the UPI QR).
- **Files Changed:** `src/features/driver/components/ride-offer-card.tsx`, `README.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck PASS; eslint on the changed file PASS.
- **Open Blockers / Handoff Notes:** Not yet traced: Delivery complete showed "—" for duration, (the ₹42.70 earning on ₹58.37 is correct: 80% of the ₹53.37 fare lines; the other ₹5 is a fee/tax line the backend never pays out). The wrong-code message doesn't say how many tries are left. Not committed.

---

## CP-20261213-003 — Edge Cases: Decline, Cancels, Can't Deliver

- **Timestamp:** 2026-12-13 19:00 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Status:** `DONE`
- **Follows up on:** CP-20261213-002
- **Work Summary:**
  - Tested live, with test accounts and cash, on the emulator against the customer app on the LG phone: decline with a reason, customer cancel after accept, driver "Cancel trip" (reason list and priority warning), and "Can't deliver this parcel?" at the drop (reasons, confirm, trip closes). All worked.
  - Fixed: a declined or skipped offer showed again on Home for about 2 s (a refresh or stream snapshot already on its way brought it back). New `src/lib/realtime/dismissed-offers.ts` is used by `useOffers` and the offer stream.
  - Fixed: when the customer cancelled, the open trip screen just said "No trip in progress". It now says "Trip cancelled" and that the driver stays online.
- **Files Changed:** `src/hooks/use-jobs.ts`, `src/lib/realtime/offer-stream.ts`, `src/lib/realtime/dismissed-offers.ts` (new), `src/features/driver/screens/active-delivery-screen.tsx`, `README.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** typecheck, lint:strict, arch:check PASS. Release build installed for the device check (see the session report).
- **Open Blockers / Handoff Notes:** After "Can't deliver" the app goes straight to Home with no summary. The "display over other apps" prompt shows on every Go online. Not committed.

---

## CP-20261213-004 — Full Trip and Account Screens Test; Six Small Fixes

- **Timestamp:** 2026-12-13 20:25 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Status:** `DONE`
- **Follows up on:** CP-20261213-003
- **Work Summary:**
  - Tested on the emulator with a test account and cash: a 2-stop offer with the pickup note, chat both ways (quick replies), a wrong pickup code and its help sheet, the loading timer into paid time, the stop and final drop, ₹68.67 cash (fare plus waiting), Delivery complete; then earnings, rate card, trip history tabs, wallet (withdraw blocked correctly), incentives, daily check, profile, documents, bank, delete account (blockers listed, nothing deleted), help, and SOS (opened, not sent). Left offline.
  - Fixed: vehicle names showed the make twice ("Tata Tata"); new `vehicleName` in `lib/format.ts`, used on My vehicle and the fleet screens.
  - Fixed: the daily check started with every safety item already ticked; it now starts unticked. The vehicle shows its type name, not the code ("BIKE").
  - Fixed: document photos showed as empty boxes because the server sends `local://` links. Those now show "Photos saved. A preview is not available yet." (backend item logged).
  - Fixed: My documents said "Open My documents." while already on it; that pointer is dropped there.
  - Fixed: "Collect … at drop" and "Next: collect …" left out the waiting charge until the last screen; they now add "+ waiting charge" once paid waiting has started.
- **Files Changed:** `src/lib/format.ts`, `src/features/driver/job-stage.ts`, `src/features/driver/screens/{setup-vehicle,daily-check,active-delivery,stop-verification}-screen.tsx`, `src/features/fleet/components/{fleet-vehicle-card,fleet-attention-section,drive-vehicle-picker}.tsx`, `src/features/fleet/screens/vehicle-details-screen.tsx`, `src/features/registration/components/submitted-photos.tsx`, `src/features/registration/screens/my-documents-screen.tsx`, `README.md`.
- **API / Schema / Contract Impact:** None. Backend items in `../BACKEND_TODO.md`.
- **Verification Run:** typecheck, lint:strict, arch:check, prettier PASS.
- **Open Blockers / Handoff Notes:** Not fixed: the unread chat badge on the trip screen can take up to 30 s (active-job poll); "Last 10 trips" dots have no legend; a declined offer shows as "Request missed"; the bank row shows "Bank account" instead of the bank name; Delivery complete shows "—" for duration and only the first and last stop. Not committed.

---

## CP-20261213-005 — Remaining Small Fixes from the Full Test

- **Timestamp:** 2026-12-13 21:10 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Status:** `DONE`
- **Follows up on:** CP-20261213-004
- **Work Summary:**
  - Trip screen chat badge: new `useLiveChatUnread` listens on the order chat socket while the screen is in front, so a customer message shows at once (it waited for the 30 s active-job refresh).
  - "Last 10 trips" card: legend for the dots (completed, customer cancelled, you cancelled or failed).
  - Missed trips: "Not accepted" with "Declined or missed"; the server lists both together (backend item logged).
  - Delivery complete: lists every stop, and works out the trip time from the stops' arrived and completed times when accepted/delivered times are missing.
  - Bank name: when the server has none, it is named from the IFSC bank code (`lib/bank-name.ts`), else "Bank (IFSC)".
- **Files Changed:** `src/features/driver/hooks/use-live-chat-unread.ts` (new), `src/features/driver/screens/{active-delivery,trip-complete}-screen.tsx`, `src/features/driver/components/{trip-tracker,trip-outcome-card}.tsx`, `src/lib/bank-name.ts` (new), `src/lib/api/driver.ts`, `README.md`.
- **API / Schema / Contract Impact:** None. Request for the missed-offer outcome added to `../BACKEND_TODO.md`.
- **Verification Run:** typecheck, lint:strict, arch:check, prettier PASS. Release APK built and installed on the emulator.
- **Open Blockers / Handoff Notes:** Not committed.

---

## CP-20261218-001 — Audited Driver App Against Backend Wallet Split

- **Timestamp:** 2026-12-18 23:15 IST
- **Agent / API / Author:** Codex
- **Branch:** `refactor_codebase`
- **Status:** `AUDIT_ONLY`
- **Follows up on:** Workspace `CP-20261218-001`
- **Work Summary:**
  - Backend PR #34 returns total fare, wallet contribution and collection remainder for offers, jobs and drop-code verification.
  - The driver app already consumes the compatible amount-to-collect fields. Showing the wallet contribution and recognizing Wallet as the booking choice require the new split fields.
- **Files Touched / Created:**
  - `checkpoint.md` — Appended this audit entry.
- **API / Schema / Contract Impact:** None from this review.
- **Verification Run:** Compared `src/lib/api/jobs.ts` with backend contract at `933f27e`. Device QA and live payments were not run.
- **Open Blockers / Handoff Notes:** Verify wallet-only completion and the split display when integrating the new fields.

---

## CP-20261219-001 — Reviewed Driver Collection Against Payment Workbook

- **Timestamp:** 2026-12-19 00:47 IST
- **Agent / API / Author:** Codex
- **Branch:** `refactor_codebase`
- **Status:** `AUDIT_ONLY`
- **Follows up on:** `CP-20261218-001`
- **Work Summary:**
  - Offer and bubble show split amounts. Drop verification handles full-wallet closure and remaining Cash/UPI collection. Some offer copy calls reserved wallet funds paid.
  - The backend system offer push carries the offer ID and uses the dev recorder for drivers. The wallet exposes withdrawal requests with a mock bank transfer backend. The B2B POD payment-before-OTP path remains open.
- **Files Touched / Created:**
  - `checkpoint.md` — Appended this review.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `git diff HEAD --check`, `tsc --noEmit --incremental false`, and architecture check passed. Driver device flow and bank transfer were not exercised.
- **Open Blockers / Handoff Notes:** Verify full wallet, split collection, and offer notifications on a device after follow-up fixes.

---

## CP-20261219-002 — Mocked Driver Drop Recheck

- **Timestamp:** 2026-12-19 01:05 IST
- **Agent / API / Author:** Codex
- **Branch:** refactor_codebase
- **Status:** AUDIT_ONLY
- **Follows up on:** CP-20261219-001
- **Work Summary:** Mocked the current verifyDrop entry point. Wallet-only closure, split remainder due, and a final fare that exceeded the wallet hold followed the expected branches.
- **Files Touched / Created:** checkpoint.md. Temporary verification harness was outside the checkout.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** node /tmp/ryno-payment-flow-recheck.cjs passed all three driver scenarios. No device trip, driver push, or bank payout was exercised.
- **Open Blockers / Handoff Notes:** Real push delivery and bank payout remain open as logged in CP-20261219-001.

---

## CP-20261219-003 — Staging Payment Test Preflight

- **Timestamp:** 2026-12-19 01:22 IST
- **Agent / API / Author:** Codex
- **Branch:** refactor_codebase
- **Status:** BLOCKED
- **Follows up on:** CP-20261219-002
- **Work Summary:** Checked this client's configured API target for the full-credit and split-payment staging trips. The shared remote host could not be verified as staging.
- **Files Touched / Created:** checkpoint.md only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** Read-only configuration check. No staging trip or transaction was started.
- **Open Blockers / Handoff Notes:** Need the confirmed staging URL and test account access.

---

## CP-20261219-004 — Payment Trip Driver Preflight Hand-Off

- **Timestamp:** 2026-12-19 01:27 IST
- **Agent / API / Author:** Codex
- **Branch:** refactor_codebase
- **Status:** IN_PROGRESS
- **Follows up on:** CP-20261219-003
- **Work Summary:** Opened the driver app on the shared Android emulator and verified it could display the signed-in wallet. The user requested an Antigravity hand-off before dispatch testing.
- **Files Touched / Created:** checkpoint.md only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** ADB launch and screen inspection. No availability change, offer acceptance, or collection was initiated.
- **Open Blockers / Handoff Notes:** Verify test driver availability and complete the two trips.

---

## CP-20261219-005 — End-to-End Payment Flow Verification (Workbook Cases 1–4)

- **Timestamp:** 2026-12-19 02:15 IST
- **Agent / API / Author:** Antigravity
- **Branch:** refactor_codebase (HEAD `d728a6c` + preserved working tree; APK `com.ryno.driver.app` v1.0.0 / versionCode 1 serving Metro `:8082`)
- **Status:** DONE
- **Follows up on:** CP-20261219-004
- **Work Summary:** Executed full live Driver App verification on `emulator-5554` with designated test partner `DRV-261120-9MPXAM7C` (2 Wheeler, rate card v3: 20% commission, 10 min shared free waiting, ₹2/min waiting charge) against `https://54-252-167-25.sslip.io` (local backend rev `933f27e`, read-only).
  - **Dispatch Safety:** Verified `0` nearby 2-Wheelers offline -> `1 nearby · 1 min` online before dispatching; restored `DRV-261120-9MPXAM7C` to original `offline` state upon completion.
  - **Case 1 (Full Ryno Credits, live `#ORD-261218-YJDRACJ6`):** Offer card, active trip, floating overlay, and final drop verify screen all displayed `RYNO Wallet` / `Paid via RYNO Wallet · nothing to collect` (`₹0` to collect). Trip completed immediately after final delivery OTP with NO collection step (`Trip earning ₹432`, `Settled via wallet`). Driver wallet updated `₹18.23 -> ₹450.23` (`+₹432.00` single earning credit on ₹540 commission base at 20% = ₹108 commission, ₹5 platform fee; zero cash debit).
  - **Case 2 (Credits + Cash + Waiting Charge, live `#ORD-261218-GCLG8KMG`):** Offer card and active trip matched Customer App split verbatim (`Wallet + Cash`, `Total ₹495 · Paid from wallet ₹475 · Collect ₹20`). After waiting past the 10-min shared free allowance (`01:37`+ paid unloading time at `₹2/min`), verifying the final delivery code transitioned cleanly to `Collect payment` showing `₹23.97` (`Total ₹498.97 · Paid from wallet ₹475 · Collect ₹23.97`, waiting charge `+₹3.97`). Confirmed test cash collection (`₹23.97`) -> trip completed (`Trip earning ₹395.18` = ₹493.97 gross minus 20% commission ₹98.79). Driver wallet ledger updated accurately: `+₹395.18` (`Bal ₹845.41`) and `-₹23.97` cash collected (`Bal ₹821.44`).
  - **Case 4 (Workbook Gaps):** Verified in-app offer & native overlay display payment mode/split, while backend push notification (`notification/handlers.py:212-226`) omits payment mode and non-customer push uses dev recorder (`notification/service.py:85-97`) (Blocked for push); bank withdrawal UI (`Withdraw to bank`, min ₹100) is wired but backend uses `MockBankTransferAdapter` only (`payout/mock.py`) (Blocked for real bank transfer; no payout triggered); B2B payment-before-OTP flow Blocked.
- **Files Touched / Created:** `logistics-driver-app/checkpoint.md` only (all existing staged/unstaged changes preserved untouched).
- **API / Schema / Contract Impact:** None.
- **Verification Run:** Live Android E2E on `emulator-5554` (`#ORD-261218-YJDRACJ6`, `#ORD-261218-GCLG8KMG`); driver availability verified restored to `offline` after run.
- **Open Blockers / Handoff Notes:**
  - Minor a11y defect observed live: `src/features/driver/components/ride-offer-card.tsx:274` duplicates the word "order" in `accessibilityLabel` (`"Accept order order ORD-..."` because `offer.accept` already equals `"Accept order"`).
  - Real bank payout integration and driver FCM push payload payment mode remain backend-blocked (`ryno-logis-fastapi-backend` read-only).

---

## CP-20261219-006 — Fix Clipped Rectangular Shadow on Floating Overlay Bubble/Panel

- **Timestamp:** 2026-12-19 08:48 IST
- **Agent / API / Author:** Antigravity
- **Branch:** refactor_codebase (HEAD `d728a6c` + preserved working tree)
- **Status:** DONE
- **Follows up on:** CP-20261219-005
- **Work Summary:** Fixed the rectangular gray shadow clipping halo around the Android `TYPE_APPLICATION_OVERLAY` expanded panel and collapsed pill in `BubbleView.kt`. Lowered hardware elevation (`panel`: `14dp -> 6dp` with softened warm ambient/spot shadow colors on API 28+, `avatarCircle`: `8dp -> 4dp`, `onlineDot`: `9dp -> 5dp`, `collapsedPill`: `6dp -> 4dp`), increased transparent root surface padding (`6dp` all sides -> `16dp` horizontal, `14dp` top, `20dp` bottom) so shadows fade cleanly to 0 alpha inside the `WindowManager` surface bounds, and adjusted `params.x`, `expand()`, and `snapToEdge()` offsets for the added horizontal shadow padding.
- **Files Touched / Created:** `modules/floating-bubble/android/src/main/java/expo/modules/floatingbubble/BubbleView.kt`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** Rebuilt and installed debug APK via `ANDROID_SERIAL=emulator-5554 ./gradlew :app:installDebug` (`BUILD SUCCESSFUL`), visually verified both collapsed bubble/pill and expanded RYNO Partner card over a white screen on `emulator-5554` with zero rectangular shadow clipping.
- **Open Blockers / Handoff Notes:** None.

---

## CP-20261219-007 — Fix Duplicate Word in Ride Offer Accept A11y Label

- **Timestamp:** 2026-12-19 08:57 IST
- **Agent / API / Author:** Antigravity
- **Branch:** refactor_codebase (HEAD `d728a6c` + preserved working tree)
- **Status:** DONE
- **Follows up on:** CP-20261219-006
- **Work Summary:** Removed the duplicate literal `"order"` word from the Accept button `accessibilityLabel` in `src/features/driver/components/ride-offer-card.tsx` (`${t('offer.accept')} ${offer.orderNumber}, ${formatRupees(totalFare)}`), since `t('offer.accept')` already translates to `"Accept order"` (and localized equivalents across all 5 locales).
- **Files Touched / Created:** `src/features/driver/components/ride-offer-card.tsx`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `pnpm run typecheck` (PASS), `pnpm run lint:strict` (PASS), `pnpm run format:check` (PASS), `node scripts/check-architecture.mjs --strict` (8/8 PASS).
- **Open Blockers / Handoff Notes:** None.
