# Ryno Partner (driver app)

The app for riders and fleet owners. Expo SDK 58, React Native 0.88, Expo Router, React Query.
This is the one doc for the driver app; update it when a flow changes. What the app still needs
from the backend is in [../BACKEND_TODO.md](../BACKEND_TODO.md). Backend paths below are relative
to `../ryno-logis-fastapi-backend/backend/app`.

## Run and test

- Metro: `pnpm exec expo start --port 8082`; Android: `adb reverse tcp:8081 tcp:8082`.
- Env: `.env.development` points at the AWS server (`54-252-167-25.sslip.io`, API `/api/v1`).
  **Treat it as production.** Live API docs: `https://54-252-167-25.sslip.io/docs`.
- CMS (for approvals): `../ryno_cms`, `pnpm dev --port 3000`.
- Test location is Bangalore: `adb emu geo fix 77.5946 12.9716`.
- The emulator needs `hw.camera.front=emulated` in the AVD config for the selfie step.
  `PK_Android13_API33` has only 2 GB of RAM: cold-boot it before trip tests, then redo
  `adb reverse`.
- Sign-up needs a number with no account; each role needs its own number. Never call
  `/api/v1/dev/otp`; the owner types OTPs and ID numbers.
- Checks: `pnpm typecheck && pnpm lint:strict && pnpm format:check`.
- Popups: every message and error uses `Alert.alert(...)` from `@/lib/app-alert` (same call as
  React Native's), drawn by `AppAlertHost` (mounted in the root layout) as an in-app card: warning
  icon for problems, two buttons side by side or three and more stacked, the cancel one grey and
  the main one orange (red when destructive). Don't import `Alert` from `react-native`.
- Launch splash: `expo-splash-screen` (plugin in `app.config.ts`, app background colour) stays up
  until the first screen has drawn (`src/lib/splash.ts`, at most 4 s). Home and the fleet-owner
  gate hold it until their first data is in, instead of a full-screen spinner. Changing the
  splash needs a native rebuild.

## Code rules

- **Libraries (same as the customer app):** `react-native-nitro-fetch` for HTTP (`lib/api/client.ts`;
  uploads use Expo's uploader, see `uploadMultipart`), `@shopify/flash-list` v2 behind `AppFlatList`,
  `expo-haptics` behind `lib/haptics.ts`, `react-native-mmkv`, `react-native-keyboard-controller`,
  Uniwind. React Compiler is on (`experiments.reactCompiler`), so don't add `useMemo` /
  `useCallback` (keep `useCallback` inside `useFocusEffect`).
- Screens use the wrappers in `src/components/ui` (`AppText`, `AppTextInput`, `AppPressable`,
  `AppImage`, `AppFlatList`, `AppRefreshControl`, `AppSpinner`, …), not the raw React Native parts.
  Heavy wrappers are not in the `ui` barrel: import `@/components/ui/app-map-view` and
  `@/components/ui/option-sheet` directly.
- **Keyboard:** a scrolling form uses `AppKeyboardAwareScrollView`: it scrolls the focused field
  (plus `bottomOffset`) above the keyboard. A fixed bottom bar that rides on the keyboard (chat
  composer, stop-verification footer, bottom sheets, the city list) uses `AppKeyboardAvoidingView`.
  Close the keyboard with `KeyboardController.dismiss()`. Never a plain `ScrollView` for a form.
- `AppFlatList` is FlashList: `contentContainerClassName` takes padding only; space rows with
  `ItemSeparatorComponent`, and give mixed rows a `getItemType`.
- Zustand stores: read one field per call, `useFleetStore((s) => s.dashboardRole)`. No generated
  `store.use.field()` selectors: React Compiler does not see those as hooks, skips them on re-render
  and React crashes ("Cannot read property 'length' of undefined").
- `AppPressable` press scale runs on the UI thread (shared value), so a tap does not re-render the
  button.
- Phone fields have no `maxLength`; `normalizePhoneInput` (`lib/format.ts`) keeps 10 digits and
  drops +91 / 91 / 0, so a pasted number is not cut short.
- Release builds shrink code (R8) and unused resources (set in `app.config.ts`).
- Routes in `src/app` import their screen file directly (no feature barrels).

## Code map (`src/`)

| Path                                           | Holds                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| `app/`                                         | Routes only (thin re-exports). `app/(auth)/` is sign-up; its `_layout` guards it      |
| `app/(tabs)/_layout.tsx`                       | Redirects: unapproved rider → Documents, `OwnerSetupGate` → Fleet setup               |
| `lib/api/*.ts`                                 | One file per API area; `client.ts` (nitro-fetch, tokens), `api-error.ts`, `models.ts` |
| `hooks/use-*.ts`                               | React Query hooks over `lib/api`                                                      |
| `lib/realtime/`                                | Offer stream and driver socket                                                        |
| `features/auth/screens/`                       | Login, OTP, city, role, `onboarding-screen` (shell; picks the form by role)           |
| `features/auth/components/`                    | `driver-details-form`, `fleet-signup-form`                                            |
| `features/auth/hooks/`                         | `use-onboarding-form` (rider), `use-fleet-signup-form`, `use-dob-field`, login, OTP   |
| `features/registration/registration-steps.ts`  | Pure step rules: order, state, which are done                                         |
| `features/registration/use-registration.ts`    | Requests for documents, status, assigned vehicle                                      |
| `features/registration/next-step.ts`           | Auto-start flag and step-to-step navigation                                           |
| `features/registration/use-auto-start-step.ts` | Opens the first step from a checklist screen                                          |
| `features/registration/screens/`               | One screen per rider step, the Documents hub, My documents                            |
| `features/registration/components/`            | Step row, sticky footer, photo slot, status note, document preview, progress card     |
| `features/registration/drafts.ts`              | Half-filled steps kept on the phone                                                   |
| `features/fleet/use-fleet-setup.ts`            | Fleet setup checklist and when it is complete                                         |
| `features/fleet/company.ts`                    | Company types and GSTIN rule                                                          |
| `features/fleet/fleet-members.ts`              | Driver status text; which drivers can be assigned by id                               |
| `features/driver/screens/`                     | Home, trips, wallet, rider vehicle and bank steps                                     |

`/setup-kyc` is **My documents** (`features/registration/screens/my-documents-screen.tsx`): each
document with status, the photos this phone sent, and its own Update button. Update opens the
onboarding screen with `?update=1`, which unlocks a verified document (after a warning) and
returns to the list on save.

## Screen sizes (phones, foldables, tablets)

The app follows the window width, so it also adapts live when a foldable opens or closes. Rules
live in `src/components/layout/responsive.tsx` (same values as the customer app).

- **Under 600 dp** (phones, a closed foldable): full width, as designed.
- **600 dp and wider** (an open foldable, tablets):
  - Every route sits in a centred column at most 640 dp wide (`screenLayout` in
    `src/app/_layout.tsx`), tab bar included.
  - `active-delivery` keeps the map full width; its top bar and bottom panel line up in a centred
    560 dp column (`useMapOverlayInset`).
  - `AppSheetModal` becomes a centred card at most 560 dp wide; `OptionSheet` content stays within
    Android's 640 dp sheet; the location-permission card stops at 400 dp.
- Size content with `useContentWidth()`, not the window width.

## API rules the app relies on

- `Authorization: Bearer <token>`. A 401 refreshes the token, then signs out
  (`ApiError.isUnauthorized`). A wrong OTP is also a 401 (`OTP_INVALID`, `OTP_EXPIRED`,
  `OTP_ATTEMPTS_EXCEEDED`); those are **not** session errors and are skipped.
- Throw `ApiError` for text the partner should see; `getErrorMessage` turns a plain `Error` into
  "Something went wrong".
- Uploads: `POST /uploads`, multipart `kind` and `file` (JPEG); JSON calls take the returned id or
  URL.
- Money moves send an `Idempotency-Key`, saved until the call succeeds or is refused.

## Partner onboarding

```
Login (phone) → OTP → Select city → Choose role
  Rider: Select vehicle → Driver details ──────► Driving licence → Profile photo → Vehicle & RC
                                                  → PAN & Aadhaar → Bank → Documents → Submit for review
  Fleet: Company details (creates profile + company) ─► Profile photo → PAN & Aadhaar → Bank
                                                  → Fleet setup → (ops verify) → Dashboard
  Invited by a fleet owner: Select city (shows "<fleet> invited you") → Driver details → Driving licence …
```

- **18+ confirmation:** Driver details and Company details both have a required "I confirm I am
  18 years or older" checkbox (`AgeConfirmationCheckbox` in `features/auth/components`); Continue
  stays disabled until it is ticked. It is sent as `age_confirmed: true` with the profile save
  (`PUT /partner/profile`, or a `PATCH` right after `POST /partner/onboarding/start`); the backend
  keeps `age_confirmed_at`.

- **Invited driver:** the login response has `registered_via: FLEET_INVITE` and `invited_by`.
  `verifyOtp` returns it as `session.fleetInvite`; the OTP hook calls `setFleetInvite()`
  (registration store: `fleetInviteCompany`, and `fleetDriver` so no vehicle type is picked).
  Select City then skips Choose role and Select vehicle. `POST /partner/onboarding/start` accepts
  the invite on the backend, so Documents shows the owner's vehicle as done.

- A returning partner skips city and role. A rider awaiting approval opens on **Documents**
  (`/registration`); a fleet owner with unfinished setup opens on **Fleet setup** (`/fleet-setup`).
- Permissions is a row on Documents, not part of the automatic sequence.
- Fleet setup has a **Log out** link at the bottom (also shown when the list fails to load).
- Fleet setup has **no vehicle step**; vehicles are added later from the dashboard. Because the
  backend still requires one to submit (`FLEET_VEHICLES`, BACKEND_TODO B41), a fleet owner without a
  vehicle cannot submit a driver application.

### Auto-start (first run only)

Right after sign-up the first pending step opens by itself, and each submit opens the next one.
The checklist shows only when nothing is left, on back, or after an app restart.

- `requestAutoStart()` is called before `setUser()` in both sign-up hooks. The order matters:
  `setUser` makes the auth layout redirect straight away.
- `useAutoStartStep()` (Documents and Fleet setup) shows a plain spinner meanwhile. Sign-up can
  mount the checklist twice; the second copy waits before showing its list.
- The flag lives in memory only, so a restart never auto-opens a step.
- `goToNextStep()` picks the next pending step. For a fleet owner it only walks `photo`,
  `identity`, `bank`, then goes back. For an approved rider it always goes back (an edit from
  Account or My vehicle never opens another step).
- A registered vehicle counts as "vehicle type chosen", even when the light status response (after
  a fresh login) does not name the type.

### What counts as done

|                                        | Rider                               | Fleet owner (to open the dashboard)                                  |
| -------------------------------------- | ----------------------------------- | -------------------------------------------------------------------- |
| Step is "done" (skipped by auto-start) | submitted, under review or verified | same                                                                 |
| Unlock                                 | admin approves the application      | company saved; selfie, PAN, Aadhaar **verified**; bank **submitted** |

### Backend rules (`modules/`)

- Submit (`partner_onboarding/service.py`): bank must be `VERIFIED` or `MANUAL_REVIEW`. A fleet
  owner also needs at least one fleet vehicle.
- Agreement: "Accept and submit" first posts `/partner/onboarding/agreement` with the version the
  app hard-codes (`AGREEMENT_VERSION` in `lib/api/onboarding.ts`, must equal the backend's
  `partner_agreement_version`). An old version gets `AGREEMENT_VERSION_MISMATCH`, and the app asks
  the partner to update. There is no agreement text to show yet; it comes from product or legal and is shown in the app.
- Approve and go online (`partner_onboarding/eligibility.py`): bank must be `VERIFIED` unless
  `ELIGIBILITY_REQUIRES_VERIFIED_BANK=false`.
- Add fleet vehicle, vehicle documents, assign driver, approve link request
  (`fleet/service.py::_require_owner_kyc`): owner's selfie and PAN `VERIFIED`, else 403
  `FLEET_OWNER_KYC_INCOMPLETE`. No exception for the first vehicle.
- A rider adding their own vehicle has no document check.
- Checked automatically: Aadhaar through DigiLocker, driving licence and RC through Easebuzz lookups
  (when the server runs `KYC_DIGILOCKER_PROVIDER` / `KYC_PROVIDER=easebuzz`). Still checked by a person in
  the CMS: PAN (Easebuzz has no PAN check), selfie, and any lookup that comes back `MANUAL_REVIEW`. Bank
  accounts use the mock check until a real penny-drop exists (`BACKEND_TODO.md`).
- After submission the backend lists `locked_fields` (name, birth date). Gender stays editable only
  through `PATCH /partner/profile`; `PUT` is refused.

### Errors the partner sees

- A refused document shows the backend's `rejection_reason` through `lib/api/rejection-reason.ts`:
  provider codes are translated, reviewer text is kept, unknown codes fall back to a general
  message.
- **Can't go online:** an approved partner sees the backend's own reasons
  (`GET /partner/eligibility`, or the `DRIVER_NOT_ELIGIBLE` refusal) in plain words through
  `lib/api/eligibility-reason.ts`, on Home and its card: a document missing, expired or not
  verified (on a fleet vehicle: "your fleet owner looks after its papers"), bank not verified,
  vehicle waiting for approval, owner's permission, suspended. Unknown codes give one general line.
- **Going online needs location on:** after the permission check, `setOnline` checks the phone's
  location switch. Off on Android: the system "Turn on location" dialog shows; if the driver says
  no, "Turn on location to go online." (iOS can only say to turn on Location Services). It still
  needs a fix under 120 s old, else "Could not get your location. Move to an open spot and try
  again." The toggle stays off and nothing is sent in both cases.
  Before approval Home keeps the checklist steps and the application status.
- A refused bank account has no reason from the backend (BACKEND_TODO B42). The bank screen stays open and
  says it could not be verified. Documents says "Ready to submit" until the rider submits.

## One main place per detail

Don't repeat a partner's details across screens, and keep rider and fleet-owner items apart.

| Detail                                         | Main place                                             |
| ---------------------------------------------- | ------------------------------------------------------ |
| Rider's photo, name, birth date, phone, gender | My profile (`/my-profile`), from the Account name card |
| Owner's company and fleet                      | Profile (owners only)                                  |
| Licence, PAN, Aadhaar (and an owner's photo)   | My documents (`/setup-kyc`)                            |
| Rider's vehicle and its papers                 | My vehicle (`/setup-vehicle`), own Account row         |
| Bank account                                   | Bank details                                           |
| Balance, payouts, history                      | Wallet (Earnings has no wallet tab)                    |

- Account menu rows carry no numbers, only "Needs attention". Ratings show only once there is one.
- Home keeps first name and current vehicle; the ID card shows its details together on purpose.
  "Partner since" is hidden: the profile has no `created_at` (BACKEND_TODO B30).

### Owner mode

- No "Add Vehicle" row on Account; adding is on the fleet screens (one button while empty).
- The Account name card is information only; My Fleet & Vehicles opens the fleet profile.
- The side menu leaves out Rewards, My trips and Refer friends.
- The Ryno ID card shows to an owner only once approved to drive (`showsDriverId`).
- The owner's Home has no driver checklist. With no vehicles it shows the add-vehicle section;
  otherwise **Needs your attention** (`FleetAttentionSection`, rules in `vehicle-attention.ts`):
  only vehicles that need something (papers to upload or waiting, no driver, driver not joined,
  waiting for Ryno approval), owner's to-dos first. The full list stays behind the Vehicles tile.
- Log out (Account and Documents) also ends the session on the server (`POST /auth/logout`, sent
  in the background with a 5 s limit; `logOut()` in `use-auth-store`). A session the server
  already refused only clears the phone (`signOut()`). `logOut()` also forgets the cached phone, so
  the login field starts empty.
- Logout forgets the saved dashboard role. A login without `selected_role` gets the account's own
  saved mode from the backend; sending another account's choice would overwrite it.
- Fleet setup redirects to the dashboard only while its list is focused.

- **Vehicle pictures:** `VehicleImage` shows the backend's picture: the one a screen passes, else
  the one for its type from `GET /vehicle-types` (cached an hour). That covers My vehicle and the
  fleet screens, whose APIs send no picture. The bundled drawings show only while it loads or when
  the link fails.

## Fleet vehicles and drivers

- One driver per vehicle, one vehicle per driver. Putting a driver (or the owner) on a second
  vehicle moves them; the app asks first when it can see where they are.
- A driver added by name and phone is only **invited** (`driver.invite_id`) until they sign in.
  Drop an invite with `DELETE /fleet/drivers/{invite_id}`; unassign
  (`DELETE /fleet/vehicles/{id}/drivers`) does not remove it.
- The backend sends no invite SMS yet (BACKEND_TODO B33), so the owner can **Share invite**
  (`shareFleetInvite`, the system share sheet): from the "Driver invited" alert, the invited
  driver's menu on the vehicle, and the Drivers list.
- After a paper upload the alert follows the returned status: `submitDocument` resolves with
  `verification_status`, and `documentSentMessage()` says "Verified" or "Sent for verification".
- Joined driver: Unassign keeps them in the fleet; Remove from fleet is
  `DELETE /fleet/drivers/{driver_id}`.
- **Drivers** (`/fleet-drivers`: owner's Account row, and a Home banner while a request waits)
  lists `GET /fleet/drivers` without the owner, and pending join requests (approve or decline).
- A number that already has a Ryno account cannot be invited (`DRIVER_ALREADY_REGISTERED`). That
  driver sends a join request: during sign-up ("I drive for a fleet owner") or later from My
  vehicle. The owner approves it, then assigns a vehicle by `driver_id` (the backend refuses their
  name and number). Add driver lists them under "Already in your fleet", and the vehicle's driver
  sheet names free drivers ("Pick Suresh Babu, or add someone new").
- After sending a join request the driver sees "Join request sent to …" with the date on My vehicle
  and on the sign-up vehicle step (`fleetLinkRequest` in the registration store, kept on the
  device; the backend has no driver-side list yet, BACKEND_TODO B44). It goes once a fleet vehicle arrives.
- For a fleet driver the checklist's Vehicle row opens My vehicle (`/setup-vehicle`).
- The vehicle paper sheet stays above the keyboard and asks before discarding a photo or date.
- `GET /partner/vehicles` also returns ended assignments; read it through
  `onboardingApi.listVehicles`, which keeps `PENDING` and `ACTIVE` only.
- The vehicle in use is the profile's `active_vehicle`, named only once approved. A fleet
  assignment stays `PENDING` until an admin approves it (blocked: BACKEND_TODO B32). My vehicle
  lists **Other vehicles**: an approved one has "Use this vehicle" (`POST /partner/active-vehicle`,
  refused while online or on a trip); a pending one says so.
- A fleet vehicle is read-only for the rider: no update form, and no join button while in a fleet.
- A rider's own vehicle number is read-only once saved (BACKEND_TODO B43); it stays editable only
  while the saved vehicle is refused.
- Edit (vehicle card and Vehicle Details) changes make, model and fuel type only, through
  `PATCH /fleet/vehicles/{id}` with only what changed. Once the RC is verified the backend locks
  them (`VEHICLE_DETAILS_LOCKED`) and Edit is hidden.
- **Vehicle papers (owner):** Vehicle details uploads RC, insurance and (unless electric) pollution
  certificate through `/fleet/vehicles/{id}/documents` (`FLEET_VEHICLE_DOCUMENTS_ENABLED` in
  `features/fleet/config.ts`). Until they are verified the vehicle shows "Verify this vehicle first"
  instead of Add driver: without them its driver can never go online. The card names what is left
  (`verifyFirstMessage`: papers to upload, or "Ryno is checking …"); electric leaves out pollution.
- **Other papers:** a fitness certificate and a state or national permit
  (`driver/components/other-vehicle-papers.tsx`), on Vehicle details and on a rider's My vehicle.
  A row shows when the vehicle needs one or already has one. Rider: the onboarding checklist
  names them (by type, or fitness for a vehicle over 15 years). Owner: the vehicle type's
  `requires_fitness_certificate` / `requires_commercial_permit`, so a fleet vehicle that needs
  fitness only for its age shows no row until one is uploaded; its driver sees the reason instead.
  No live type needs either on 28 November.
- The last vehicle cannot be removed while another driver or invite is on it
  (`LAST_VEHICLE_HAS_DRIVERS`). The app checks first: Remove on the last vehicle with a driver
  says "Unassign the driver first" with an Unassign button. A removed vehicle can be added again.
- After Add vehicle the app opens the new vehicle's page (`useAddFleetVehicle` waits for the list;
  Vehicle details never swaps a named vehicle for another).
- **Stop note:** the trip screen lists the customer's `instruction` for the current stop as
  "Note: …" under the address (the customer app collects it since 2 December).
- **Customer's payment choice:** offers and the active job carry `chosen_payment_method` (CASH |
  UPI). The offer badge shows UPI and says to show the QR; the trip says "Collect by UPI at drop".
  The offer card's yellow "Collect ₹… at drop" note shows only when it adds something (collect at
  pickup, an amount other than the fare, or show the UPI QR); a plain cash trip has the fare and Cash tag.
  It is only a preference: cash and the drop QR both stay available.
- **Declined or skipped offers stay gone** (13 Dec): a refresh or stream snapshot already on its way
  no longer brings the card back (`lib/realtime/dismissed-offers.ts`). If the customer cancels while
  the trip screen is open, it says "Trip cancelled" instead of "No trip in progress".
- **Waiting charge, daily check, documents** (13 Dec): once a stop runs past its free waiting time,
  the "Collect … at drop" and "Next: collect …" lines add "+ waiting charge" (the server adds it to the
  amount only when the trip ends). The daily vehicle check starts with every item unticked and shows
  the vehicle type name, not its code. Document photos whose link the phone can't open (the server
  sends `local://` links today) show "Photos saved. A preview is not available yet." instead of empty
  boxes. Make and model are shown once each (`vehicleName` in `lib/format.ts`).
- **Trip screen and history** (13 Dec): the chat badge on the trip screen updates as soon as the
  customer writes (it listens on the order chat socket while the screen is open). "Last 10 trips" has a
  legend for its dots. Missed requests read "Not accepted · Declined or missed", since the server does not
  say which. Delivery complete lists every stop and works out the time from the stops when the trip's own
  times are missing. With no bank name from the server, the bank is named from the IFSC code
  (`lib/bank-name.ts`).
- Phones show as "+91 90000 45872" everywhere (`formatPhone` in `lib/format.ts`).
- A negative wallet balance shows in red as "You owe ₹…" on Account.
- Help hides Emergency SOS for a fleet owner who is not on a trip. Partner care shows Call, Email
  and (when `GET /support` has one) WhatsApp (`wa.me`), plus a "Help articles" row for `faq_url`.
- **Customer chat:** `POST /orders/{id}/chat/read` takes `{message_id}`; the chat screen sends the
  customer's newest message once and sets the job's unread count from the answer (messages carry
  `is_mine`, no read time).
- The driver profile API has no phone or email: `getProfile` reads them from `GET /auth/me`.
- Login and owner-permission codes use `otp_length` from `GET /config` (6 if it can't be read).
- Photos are camera-only, except a fleet owner's vehicle papers, which also offer the gallery
  (`useLocalPhoto(key, { allowLibrary: true })`). PDF would need `expo-document-picker`.
- **Vehicle form (rider and owner):** asks the type, the registration number (and capacity for an
  owner), make, model and fuel as on the RC, plus the papers (rider only; an owner adds them on
  Vehicle details). The owner's form sends `make`, `model` and `fuel_type` with
  `POST /fleet/vehicles` (9 December). A vehicle saved without them has `missing_details`: the type
  name stands in for the model, My vehicle says Ryno is filling the details (CMS
  `PATCH /admin/vehicles/{id}`), and go-online shows `VEHICLE_DETAILS_MISSING`. PUC is asked for
  unless the vehicle is electric. The checklist's `VEHICLE_DETAILS: MISSING` line is not counted as
  a paper (`vehicleDocumentStatuses`). The owner's Edit sheet can still fill them before the RC is
  verified.
- Add vehicle marks each empty field in red.
- Add driver opens after the "Drive myself / Add a driver" choice, so it does not offer Drive
  myself again. Its button says "Send invite" for a new number, "Assign <name>" for a fleet member.

### A vehicle someone else owns

For a rider's own vehicle whose number is not yet locked, My vehicle asks "Who owns this
vehicle?". "Someone else" asks for a person or business, their name and mobile, and saves with
`POST /partner/vehicles`, `is_owner: false` and `owner {owner_type, first_name, last_name |
business_name, phone}`. The backend then needs the owner's permission (`OWNER_AUTHORIZATION`): the
app opens **Owner's permission** (`/owner-permission`), which uploads a photo of the signed NOC
letter (`…/owner-authorization/noc`, multipart `file`) and checks a code texted to the owner
(`…/otp/request`, `…/otp/verify {code}`). Until both are done the vehicle step reads "Owner's
permission needed".

- Errors: `OWNER_PHONE_IS_DRIVER` (the rider's own number), `VEHICLE_OWNER_MISMATCH`, and the OTP
  codes above with their own messages.
- After a successful check the app writes `owner_authorization` into the cached vehicles, then
  refreshes vehicles, onboarding status and profile.

## Money and trips

- **One total, no splits:** offers, the active trip and trip details show one figure (earning with
  any customer tip counted in; "Tip added" is a badge with no amount). Collecting shows only the
  total; the one part named is a coupon discount ("Includes a ₹X coupon discount"). There is no
  rate card screen, and Earnings does not split tips or priority out of the totals.
- **Rider wallet:** payouts with `POST /partner/payouts` (`Idempotency-Key`). Wallet reads
  `GET /partner/payouts/limits` (`minimum_amount`, `transfers_left`, `transfers_per_week`,
  `renews_at`, each null when unset) and shows only the limits that are set. The server answers
  422 `BELOW_MINIMUM_WITHDRAWAL` or 409 `PAYOUT_LIMIT_REACHED`; on the latter the app drops the
  saved key, since nothing was paid. Server on 27 November: minimum ₹100, unlimited transfers.
- **Fleet wallet (owner mode):** `GET /fleet/wallet`, `/fleet/wallet/transactions`,
  `GET/POST /fleet/payouts` (`useWallet('fleet')`, its own saved key). Trips in the fleet's
  vehicles, the owner's own driving included, are paid there; money goes to the owner's verified
  bank. At or below `minimum_balance` none of the fleet's drivers get offers, and the screen says
  so. Top-up is not built (the server's instant top-up is dev only).
- **Trips:** Completed reads `GET /partner/earnings` for the money and `GET /partner/trips?status=COMPLETED`
  (up to 2 pages of 100, matched by `trip_id`) for order number, route and distance; Cancelled and Missed read
  `GET /partner/trips?status=CANCELLED|MISSED&from=&to=` (up to 3 pages of 100) for the selected
  day, week or month. Cancelled also lists failed deliveries; Missed rows are declined or expired
  offers. These cards open no details screen.
- **Delivery complete** lists the trip's real wallet entries from `GET /wallet/orders/{id}`.
- **Safety:** SOS (Help screen, during a trip only) is `POST /partner/safety/sos` with the latest
  position. Report a problem (Trip details and the active trip) is `POST /partner/safety/incidents`
  with `{order_id, type: ACCIDENT | RUDE_BEHAVIOUR | OTHER, description (10–2000 chars)}`; the app
  shows the incident number. Errors: `ORDER_NOT_FOUND`, `VALIDATION_ERROR`, `SAFETY_RATE_LIMITED`.
  Report status is not shown yet.

## Test record

Android emulator, Bangalore, AWS server. Test accounts: fleet `9000045871` (`QA Fleet Test`),
rider `9000045872` (`QA Test Rider`, scooter `KA01QA4567`). Approvals use reason `QA_TEST`.
Temporary vehicles were removed after each run.

- **Passed (26–27 November):** rider and fleet sign-up, auto-advance, no list flash after rider
  sign-up, fleet list after back and restart, under-18 rejection, CMS document review, rider
  approval, approved rider opening Home after restart; fleet add (with driver prompt), validation,
  drive myself, move warning, invite, move invite, cancel invite, stop driving, remove, add again,
  last-vehicle refusal; join request from My vehicle, Home banner, approve, assign, unassign,
  assign by typed number, remove from fleet, refused registered number; vehicle edit kept by the
  server; empty-fleet Home; pending fleet vehicle under Other vehicles.
- **Owner's permission (27 November):** checked on the emulator with stubbed calls only (letter
  photo, send code, wrong code, right code, Continue).

## Open work

- **Not tested:** declining a join request; switching vehicles; the read-only fleet vehicle;
  sending a vehicle paper (RC, insurance, PUC, fitness, permit: turned on 28 November, sheet and
  validation checked on the emulator without sending); the "can't go online" reasons on a real
  blocked account; Log out ending the server session; the vehicle form's owner question and any real
  owner-permission call (needs a new vehicle and an owner phone we control); iOS.
- **Re-run end to end:** fleet popup → dashboard, role not carried after logout, refused-bank
  message, "Ready to submit" banner, document rejection reasons, bank save as an approved rider
  after a fresh login (fixed 27 November by checking `goToNextStep`, screen not re-run).
- "Go to Home" after approval once seemed to stay on Documents. The button now clears the stack
  first; other `replace('/home')` calls may stack copies of the tabs and were not checked.
- **Fixed 28 November (tried with real orders on the emulator):** a new offer now opens from any
  tab or screen, not only Home (it was silently "Missed" on Trips). The ring lives in the tabs
  layout's `DriverSession`, with one app-wide "already opened" list, because two stacked copies of
  the tabs each opened the same offer (two offer screens; Ignore left a dead "no longer
  available" page). Delivery complete no longer repeats the cash line.
- **Fixed 28 November, later:** GPS now keeps running during a trip even if the driver shows
  offline (pickup failed with "Could not reach the trip", since there was no GPS fix). After the
  owner moves onto another fleet vehicle, Home shows the new vehicle (the driver profile is
  reloaded). An owner who drives their own (non-fleet) vehicle can switch to Driver mode without
  being made to pick a fleet vehicle.
- **Fleet tried on the emulator 28 November** (QA Test Rider now also owns "QA Test Fleet"):
  company sign-up, add / edit / remove a vehicle, the document gate on Driver, Drivers list and
  mode switching all work. Fixed: the "Switch vehicle" sheet was empty (its list collapsed), the
  Fleet Owner Home header showed the rider's bike (now the company name), "My Fleet & Vehicles"
  opened a screen titled "Profile" (now "My Fleet"), and "Phone number* *" on Company details.
  Not tried: assigning or inviting a driver, link requests and the owner driving a fleet vehicle,
  because no fleet vehicle has verified documents yet.
- **Owner with their own vehicle and a fleet vehicle:** the backend keeps both and uses the
  "active" one to go online (`POST /partner/active-vehicle`); assigning yourself does not change
  it. So self-assigning now also makes that fleet vehicle active, and "Switch vehicle" on Home
  lists the owner's own approved vehicles too, to go back to one. Not yet tried on a device.
- Possible bug: a deep link on cold start (not reproduced yet).
- The fleet vehicle form says "you'll use for deliveries".
- **Not yet seen on a device (fixed 7 November):** accept recovery when the accept response is
  lost; a stalled offer stream (after 35 s with no data the app polls every 4 s and reconnects);
  trip lookup after a failed location report.
- **Waiting on backend:**
  - Multi-stop cash collection (BACKEND_TODO B14): route the final stop to payment, restore a
    pending collection after restart, show "Delivery complete" only after settlement.
  - Waiting bar: falls back to 10 free minutes when `free_waiting_until` is null, until product
    says what null means.
  - Payment QR is from a mock payee; keep cash as the main path (BACKEND_TODO B1).
  - Push token after login (BACKEND_TODO B19). Firebase is wired (`google-services.json` in the app root);
    the app has not been rebuilt or tried on a device.
- **From product (MOM):** "Ignore ride" without a reason; several incoming offers at once; move
  "Cancel trip" to the bottom of the active delivery screen; new cancellation reasons (BACKEND_TODO B29).
- **GPS cadence:** every 20 s when moving (over 5 km/h), every 3 minutes when waiting (under 2 km/h
  for over a minute, or at a stop), back to 20 s at once when moving again.
- **OTP input:** one digit was once lost on fast entry; reproduce typing and paste on iOS and
  Android for login, pickup and each stop.
- **Daily vehicle check:** design asks for a photo in uniform with the package; the app asks for a
  selfie with the vehicle. Align with operations.
- **Waiting on product decisions:** cargo details, proof-of-delivery photos, delivery-exception
  actions.
- **Design pass (2 December):** the Home trip card says "You earn ₹X" (the drop screen shows the
  amount to collect, which differs); the first-trips card reads "Your first 10 trips · N of 10
  done"; Select City shows CHANGE only when no city is found or the city is not served.
- **Collect payment, one screen (2 December):** after the drop code the UPI QR is drawn on the
  Collect payment screen itself (the separate `payment-qr` screen and route are gone). UPI orders
  show the QR first with "Cash received" under it; cash orders show "Cash received" first with
  the QR under it ("Or pay by UPI"). Both are always on screen, no extra tap. Once the payment is in (cash confirmed or the UPI socket
  event), the app moves on by itself: there is no "Payment received" screen any more. At the drop
  it lands on Delivery complete, which now carries the payment ("₹X collected in cash / received
  by UPI"), the earning with the wallet lines as aligned rows, the route, and a brand "Find next
  trip" button.
- **Code step (2 December):** the pickup and delivery codes are checked as soon as the fourth digit
  is typed (the button stays for a retry). Closing the keyboard used to move "Resend code to
  receiver" under the finger aimed at the confirm button. Resending now asks first, since it sends
  an SMS.
- **Driving licence, front photo only (2 December):** the backend needs only the front photo
  and the valid-until date (the number is optional there, but it is what runs the instant provider
  check, so the app still asks for it). The back photo is gone from the screen and from My
  documents; nothing is uploaded with side "back" for the licence.
- **Licence read from the photo (2 December):** after the front photo is taken, the phone reads it
  (expo-text-extractor: Google ML Kit on Android, Apple Vision on iOS, on the device, nothing sent
  anywhere) and fills the licence number and the "Valid till" date, never over something the driver
  typed. A filled-in field shows no extra note; the date of birth is read but not shown or sent
  (the document API has no date of birth). The parser is
  `src/lib/licence-ocr.ts`. The module is native: an app built before it was added just skips the
  reading. A blurry photo shows "Couldn't read the details" and the fields stay as they were.
- **Licence from the gallery (2 December):** the licence photo can be taken or chosen from the
  gallery; it's read the same way. Other driver documents stay camera-only.
- **Licence screen layout (2 December):** photo first, in a card-shaped scan frame with "Take photo"
  and "Gallery" buttons side by side (Retake on the photo offers both). "Reading your licence…"
  sits on the photo while it's read. Tips show only until a photo is added. The number and date
  are grouped under "Licence details", and the sample card folds away behind "Where do I find
  these?". The component is `components/licence-photo-card.tsx`.
- **Add your vehicle layout (2 December):** the form is numbered steps in cards: 1 Your vehicle
  (type, registration number with a sample plate), 2 Who owns it (two option cards; owner name and
  mobile when someone else owns it), 3 Vehicle documents ("x of 3 added"; RC, insurance and PUC each
  with a sample picture, the date under its photo, and a tick once done). Save vehicle is pinned
  at the bottom with any error above it.
- **PAN & Aadhaar read from the photo (2 December):** the same scan-frame card as the licence, with
  camera or gallery (it was camera only). The PAN and the 12-digit Aadhaar number are read on the
  phone (`src/lib/id-card-ocr.ts`) and filled in unless the driver typed something else; the
  Aadhaar VID is skipped, and a card that prints only the last 4 digits asks for the full number.
  An Aadhaar number must pass its check digit (Verhoeff) before Submit turns on. "Where do I find
  it?" shows the sample card. Aadhaar is front photo only, like the licence: the
  back photo was removed (the backend checks only the front).
- **Make, model and fuel when adding a vehicle (3 December):** "Your vehicle" asks the make and
  model (as on the RC) and the fuel (Diesel, Petrol, CNG, Electric), all required, and sends them
  as `make`, `model`, `fuel_type` when the vehicle is registered, so approval no longer waits for
  an admin to fill them (`VEHICLE_DETAILS_MISSING`). Electric hides PUC. A vehicle saved before
  keeps what is on file: the backend takes these only at registration (B56), so an admin fills
  them with "Fill details" in the CMS.
- **Request timer inside the card (3 December):** the incoming request screen no longer has the
  orange header with the "Ns TO ACCEPT" box. The header is plain (title, vehicle, order number).
  The countdown ("Accept within", seconds, progress bar, red when urgent) is the top band of the
  request card, so the whole request is one box.
- **Ride request list (12 December):** the incoming request page lists every live request as a
  card, one or many: big total fare, vehicle · order · time, then the route as "N km away" + pickup
  area and "N km trip" + drop area (area names only before accepting), the cash-to-collect line, a
  round X whose ring is the countdown (tap = skip, sent as reason "Ignored"), a big Accept, and a
  small "Decline with a reason" link. A sound ON/OFF switch in the header is the same setting as
  on Account. Accepting one locks the others; the page closes itself when the last request goes.
- **Text sizes (12 December):** `src/lib/cn.ts` now registers the type scale (`text-heading-*`,
  `text-label-*`, `text-paragraph-*`) with the class merger, like the customer app. Before this,
  a size class followed by a colour class (`text-label-md text-muted`) lost its size, so most
  text fell back to the default size.
- **Design system (12 December):** text uses only the type scale (`text-heading-*`, `text-label-*`
  for one-line UI text, `text-paragraph-*` for text that wraps) and theme colours (`text-danger`,
  `bg-warning-soft`, `bg-location` for the map dot…). Pixel sizes (`text-[13px]`), Tailwind sizes
  (`text-sm`), `leading-*` and palette colours (`bg-amber-500`) fail `pnpm run arch:check`, the
  same rule as the customer app. Text follows the phone's text-size setting within 85%–120%
  (`AppText`), and the font is Plus Jakarta Sans in both apps.
- **Collect only what the customer chose (4 December):** when the customer picked cash at booking,
  the collect step shows only "Cash received", with a small "Show QR" link in case they ask to pay
  by UPI. When they picked UPI, the QR shows first with cash below it. (The 20% commission line is
  no longer on trip details; it shows only "You earned".)
- **Documents screen layout (3 December):** the top card is compact: title, a "1/6" count and a
  segmented progress bar (green done, amber in review, red to fix). Under
  "Your steps", each row has an icon for what it is, a short hint, and a status pill (Done,
  Verified, In review, Fix needed); the next step is outlined with a Start pill instead of a full
  orange row. The vehicle type shows as "Vehicle type" with the chosen type under it. Fleet setup
  uses the same row.
- **Full backend parity, Easebuzz KYC, strict OCR gate, 5-language i18n & live WebSockets (12 December):**
  - **Auth, uploads & config:** Auth refresh distinguishes transient network/5xx errors from real 401/403 revocations; `logOut(allSessions)` always uses the latest rotated JWT and cleans up `pending_payout:*` / job collect caches; `api-error.ts` extracts Pydantic 422 `details.errors`; `uploads.ts` maps `upload_id` and exposes `GET /uploads/{id}`; `file-part.ts` sniffs magic bytes (JPG/PNG/WebP/PDF) with a 10 MB guard (fixing the `.jpg` draft copy bug); `plugins/with-android-config-changes.js` adds `fontScale|density|layoutDirection|locale`; drop pins use Ryno orange (`#FF5A1F`); app icons use white backgrounds with white arrow & dark `"DRIVER"` text.
  - **5-language i18n (`src/lib/i18n/`):** English, Kannada, Hindi, Tamil, and Telugu with `LanguagePill` + `LanguageSheet` on Login and Account, MMKV persistence (`STORAGE_KEYS.LANGUAGE_CODE`), and `Accept-Language` header on every request/upload.
  - **PR #31 Easebuzz KYC & strict OCR gate:** Wired Aadhaar DigiLocker (`POST /partner/kyc/aadhaar/digilocker*`), Instant DL Lookup (`POST /partner/driving-licence/lookup`), Instant RC Lookup (`POST /partner/vehicles/rc-lookup` & `/fleet/vehicles/rc-lookup` with `rc_lookup_id` solving the Electric PUC deadlock), front+back (`?side=back`) fallback, backend signed `front_url`/`back_url` previews, PR #31 comma-joined rejection/eligibility reasons, capture quality `0.85`, and `src/lib/document-ocr.ts` hard-blocking submit until PAN, Aadhaar, DL, RC, Insurance, PUC, Fitness, and Permit numbers are readable and match typed entries.
  - **Offers, Active Trip, UPI QR & GPS:** Fixed Decimal string-concatenation on earnings/tips; offers & Android floating bubble display a single **"Total fare"** (removing `"You earn"` and duplicate fare lines); compact multi-offer queue with priority pinning, haptics, and `area_label` privacy; fixed UPI QR settlement via `WS /ws/trips/{tripId}`, 4s `GET /partner/jobs/{id}` polling, manual `"Check payment status"`, and `collectedVia === 'online'`; persisted `tripId`/`amountToCollect`/`collectionBreakdown` in MMKV; included `WAYPOINT` stops, `toDeviceTime()` waiting timers, adaptive GPS cadence (`heading`, `accuracy_meters`, `recorded_at`, `trip_id`), Emergency SOS on Active Delivery, Pre-KYC Home status card, and Android 3-button nav insets.
  - **Earnings, Wallet, Rate Card & Fleet:** Fixed negative `tripEarnings`, `pending_payout:*` 409 lockout, Fleet withdrawal gating by driver limits, partial withdrawal amounts, tappable wallet rows with `balanceAfter`, Fleet Owner routing + `GET /fleet/wallet/orders/{id}` + `GET /fleet/setup-status`, `/rate-card` (`GET /partner/rate-card`), Coming Soon referrals (no wasted 501 calls), and removed dead `EditFleetVehicleSheet` / dev `topupWallet` / `'ONLINE_MINUTES'`.
  - **Live Support Bot, Order Chat & Account:** Wired `WS /ws/orders/{id}/chat` + pagination + `client_message_id` in `CustomerChatScreen`; built `/support-chat` (all 6 `/support/chats*` routes + `WS /ws/support/chats/{id}`) and upgraded ticket threads to live WS (fixing `BOT` sender misclassification & reopening `RESOLVED` tickets); added `/delete-account` (all 9 partner/fleet blockers), `/daily-check` (`POST /partner/daily-check`), `/partner-agreement` (`GET /content/partner_agreement`), `GET /partner/safety/incidents/{id}`, email OTP verification, `"Sign out of all devices"`, and `"Proudly made in India"` footers.
