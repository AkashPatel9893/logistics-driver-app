/**
 * Domain models exchanged with the RYNO backend.
 */

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

// ─── Auth & account ─────────────────────────────────────────────────────────

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  /** DD/MM/YYYY as entered during onboarding. */
  dob: string | null;
  city: string | null;
  isOnboarded: boolean;
  /**
   * Backend onboarding status (IN_PROGRESS, SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED), from
   * login, /auth/me and profile saves. Decides the first screen without loading the profile.
   * Null when not known yet (e.g. a session saved by an older app version).
   */
  onboardingStatus?: string | null;
}

export interface UpdateProfileInput {
  name?: string;
  phone?: string;
  dob?: string;
  city?: string;
  /** Operating market picked on Select City; used when the profile is first created. */
  marketCode?: string;
  /** The "I'm 18 or older" checkbox; the backend stores when it was first ticked. */
  ageConfirmed?: boolean;
  /** MALE / FEMALE / OTHER. The backend clears it on a save without it, so always send it. */
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  /** Optional partner referral code sent during POST /partner/onboarding/start. */
  referralCode?: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export interface OtpChallenge {
  otpLength: number;
  resendInSeconds: number;
  expiresInSeconds: number;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: User;
  /** Partner role the backend has on record, e.g. FLEET_OWNER; null when none. */
  selectedRole?: string | null;
  /** A fleet owner added this number before sign-up (`registered_via: FLEET_INVITE`). */
  fleetInvite?: { companyName: string } | null;
}

// ─── Shared order primitives (same as the customer app) ─────────────────────

/**
 * Order lifecycle. The driver app moves an order forward; the customer app
 * shows the same states.
 */
export type OrderStatus =
  | 'searching'
  | 'heading_to_pickup'
  | 'arrived_at_pickup'
  | 'pickup_complete'
  | 'arrived_at_drop'
  | 'awaiting_payment'
  | 'delivered'
  | 'cancelled';

export type PaymentTiming = 'on-pickup' | 'on-delivery';

export interface OrderContact {
  name: string;
  phone: string;
}

export interface OrderStop {
  label: string;
  location: GeoPoint | null;
  houseNumber: string;
  contact: OrderContact | null;
}

export interface VehicleRef {
  id: string;
  name: string;
  imageKey: string;
}

// ─── Driver onboarding ──────────────────────────────────────────────────────

export type VerificationStatus = 'under_review' | 'verified' | 'rejected';

export interface VehicleTypeOption {
  id: string;
  name: string;
  /** Backend vehicle type code, needed to register a vehicle. */
  code: string;
  capacityKg: number | null;
  imageKey: string;
  /** Picture served by the backend; null shows the app's one fallback image. */
  imageUrl: string | null;
  /** The backend asks such vehicles for a state or national permit. */
  requiresPermit: boolean;
  /** The backend asks such vehicles for a fitness certificate (also any vehicle over 15 years). */
  requiresFitness: boolean;
}

export interface VehicleDetails {
  /** Backend id, used to read this vehicle's documents. */
  id: string;
  vehicleTypeId: string;
  vehicleTypeName: string;
  /** Make and model together, for display. */
  model: string;
  /** The two parts as entered, to fill the form again. */
  makeName: string;
  modelName: string;
  fuelType: FuelType | null;
  /** Vehicle paint colour (owner-editable via PATCH /partner/vehicles/{id}). */
  color: string | null;
  /** make / model / fuel_type Ryno still has to fill from the RC; empty once all are known. */
  missingDetails: string[];
  /** Driver-typed make / model / fuel_type not yet confirmed via RC lookup or admin. */
  unconfirmedDetails: string[];
  plateNumber: string;
  /** Assigned by a fleet owner, who looks after the vehicle and its papers. */
  isFleet: boolean;
  fleetName: string | null;
  rcPhotoUrl: string;
  frontPhotoUrl: string;
  status: VerificationStatus;
  submittedAt: string;
}

export type FuelType = 'PETROL' | 'DIESEL' | 'CNG' | 'ELECTRIC' | 'LPG' | 'HYBRID';

/** Who owns a vehicle the driver does not own. */
export interface VehicleOwnerInput {
  owner_type: 'INDIVIDUAL' | 'BUSINESS';
  first_name?: string;
  last_name?: string;
  business_name?: string;
  phone: string;
}

export interface VehicleInput {
  vehicleTypeId: string;
  plateNumber: string;
  /** Known only once Ryno has filled it; until then PUC is always asked for. */
  fuelType: FuelType | null;
  /** As on the RC; sent only when the vehicle is first registered. */
  make?: string;
  model?: string;
  /** Local photo URIs and ISO expiry dates; uploaded when the form is submitted. */
  rcPhotoUri: string;
  insurancePhotoUri: string;
  insuranceExpiry: string;
  /** Pollution certificate — not needed once the vehicle is known to be electric. */
  pucPhotoUri: string | null;
  pucExpiry: string | null;
  /** Someone else owns the vehicle; they confirm with a NOC and an OTP afterwards. */
  owner?: VehicleOwnerInput;
  /** Verified Easebuzz RC lookup ID (POST /partner/vehicles/rc-lookup). */
  rcLookupId?: string | null;
}

export interface KycDetails {
  /** Masked by the backend, e.g. "••••1234"; empty when not on file. */
  panNumber: string;
  dlNumber: string;
  status: VerificationStatus;
  /** Required documents not yet submitted, e.g. ["Selfie"]. */
  missing: string[];
}

export interface BankDetails {
  holderName: string;
  /** Never the full number — the server keeps that. */
  accountLast4: string;
  ifscCode: string;
  bankName: string;
  chequePhotoUrl: string;
  status: VerificationStatus;
  /** Backend reason why this bank account was REJECTED or FAILED; null otherwise. */
  rejectionReason?: string | null;
  submittedAt: string;
}

export interface BankInput {
  holderName: string;
  accountNumber: string;
  ifscCode: string;
}

/** Where the driver's application stands with the backend. */
export interface OnboardingState {
  status: 'in_progress' | 'submitted' | 'approved' | 'rejected';
  /** Every step is complete and the application can be sent for review. */
  canSubmit: boolean;
  rejectionReason: string | null;
  /** Why the driver can't go online yet, in the backend's words. */
  blockers: string[];
  /** The vehicle's owner (not the driver) has not given permission yet: NOC and OTP. */
  ownerPermissionPending: boolean;
}

export type SetupStep = 'vehicle' | 'kyc' | 'bank';

export interface DocumentAlert {
  documentId?: string | null;
  scope?: 'DRIVER' | 'VEHICLE' | null;
  vehicleId?: string | null;
  vehicleRegistration?: string | null;
  documentType: string;
  /** Message from the backend when it sends one. */
  message: string | null;
  expiryDate: string | null;
  daysLeft: number | null;
  expired: boolean;
}

export interface FleetMembership {
  fleetCompanyId: string;
  companyName: string;
  status: string;
  joinedAt: string | null;
  /** When the driver sent a pending join request (`status: REQUESTED`); null otherwise. */
  requestedAt?: string | null;
}

export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

export interface DriverPerformance {
  window: number;
  recentResults: string[];
  completedCount: number;
  cancelledCount: number;
  missedOfferCount: number;
  acceptanceRate: number | null;
  cancellationRate: number | null;
  offerWindowDays: number | null;
}

export interface DriverProfile {
  id: string;
  /** Backend partner number (e.g. DRV-...), shown on ID card & profile. */
  driverNumber?: string | null;
  name: string;
  phone: string | null;
  email: string;
  emailVerified?: boolean;
  accountStatus?: string | null;
  complianceStatus?: string | null;
  performance?: DriverPerformance | null;
  city: string | null;
  dob: string | null;
  gender: Gender | null;
  /** Backend field names the partner can no longer change (after submission). */
  lockedFields: string[];
  /** When they joined Ryno; null while the profile response has no date. */
  joinedAt: string | null;
  /** Remote signed URL of the driver's profile selfie when available. */
  selfieUrl?: string | null;
  /** Active fleet company membership returned by /partner/profile, if any. */
  fleetMembership?: FleetMembership | null;
  /** Null until the first customer rating. */
  rating: number | null;
  ratingCount: number;
  isOnline: boolean;
  onlineSince: string | null;
  vehicle: VehicleDetails | null;
  kyc: KycDetails | null;
  bank: BankDetails | null;
  /** Steps still missing or not yet verified; empty when the driver can go online. */
  pendingSteps: SetupStep[];
  canGoOnline: boolean;
  onboarding: OnboardingState;
  lifetimeTrips: number;
  /** Documents expiring soon or expired (reminders 15 and 4 days before; expired = offline). */
  documentAlerts: DocumentAlert[];
}

// ─── Jobs ───────────────────────────────────────────────────────────────────

/** How the customer pays: cash to the driver, or already paid online. */
export type PaymentMode = 'cash' | 'prepaid';

/** A delivery offered to this driver; accept before `expiresAt`. */
export interface JobOffer {
  id: string;
  orderId: string;
  orderNumber: string;
  createdAt: string;
  /** Delivery stops before the final drop (0 for a single-drop order). */
  extraStops: number;
  expiresAt: string;
  vehicle: VehicleRef;
  pickup: OrderStop;
  drop: OrderStop;
  /** Pickup → drop road distance. */
  tripDistanceKm: number;
  /** Driver → pickup, from the driver's last reported location. */
  pickupDistanceKm: number | null;
  estimatedMinutes: number;
  /** What the customer pays. */
  fare: number;
  /** What the driver keeps after platform commission; null until the backend has computed it. */
  driverEarning: number | null;
  paymentMode: PaymentMode;
  paymentTiming: PaymentTiming;
  /** How the customer said they'd pay at booking. A preference: cash and the UPI QR both work. */
  chosenPaymentMethod: ChosenPaymentMethod;
  /** Priority booking: the customer paid extra to be served first. */
  isPriority: boolean;
  /** Tip the customer has added so far (can grow while the offer is open); 0 when none. */
  tipAmount: number;
  /** Cash/UPI amount to collect if COD; null when not sent on the offer. */
  amountToCollect?: number | null;
  /** Whole fare: quote plus tip before the delivery code. */
  totalFare: number;
  /** Portion paid from the customer's RYNO wallet (0 for non-wallet orders). */
  walletPart: number;
  /** Exact remainder the driver collects at drop (`totalFare - walletPart`). */
  cashToCollect: number;
  /** `wallet` (full wallet, nothing to collect), `split` (wallet + cash/UPI), or null. */
  paymentSplitMode: PaymentSplitMode;
  /** Pre-acceptance privacy area labels (locality/neighbourhood only). */
  pickupAreaLabel?: string | null;
  dropAreaLabel?: string | null;
}

export type PaymentSplitMode = 'wallet' | 'split' | null;

export interface JobPayment {
  mode: PaymentMode;
  timing: PaymentTiming;
  amount: number;
  methodLabel: string;
  status: 'pending' | 'collected';
  collectedVia: 'cash' | 'upi' | 'online' | null;
  collectedAt: string | null;
  /** How the customer said they'd pay at booking. A preference: cash and the UPI QR both work. */
  chosenMethod: ChosenPaymentMethod;
  /** Pending payment channel when status is pending: 'upi_qr' | 'app' | 'cash' | null. */
  pendingVia?: 'upi_qr' | 'app' | 'cash' | null;
  /** ISO expiry timestamp for the active UPI QR, if present. */
  qrExpiresAt?: string | null;
  /** True once backend finalized `order.final_amount` (which already includes tips). */
  hasFinalAmount?: boolean;
  /** Whole fare (quote + tip before drop code, final fare after). */
  totalFare: number;
  /** Portion paid from the customer's RYNO wallet (0 for non-wallet orders). */
  walletPart: number;
  /** Exact remainder the driver collects (`totalFare - walletPart`). */
  cashToCollect: number;
  /** `wallet` (full wallet, nothing to collect), `split` (wallet + cash/UPI), or null. */
  paymentSplitMode: PaymentSplitMode;
}

export type ChosenPaymentMethod = 'CASH' | 'UPI' | 'WALLET' | 'NONE';

/** Server cancel reason option from `GET /api/v1/trips/cancel-reasons`. */
export interface CancelReasonOption {
  code: string;
  label: string;
  party: 'CUSTOMER' | 'DRIVER' | 'OTHER' | string;
}

/** An order this driver accepted — the driver-side view of the customer's Order. */
export interface DriverJob {
  id: string;
  /** Backend trip UUID (`trip_id`), required for POST /payments/cash-collections and WS /ws/trips/{tripId}. */
  tripId?: string | null;
  /** Raw backend trip status (`trip_status`, e.g. AWAITING_PAYMENT, DELIVERED). */
  tripStatus?: string | null;
  number: string;
  status: OrderStatus;
  acceptedAt: string | null;
  vehicle: VehicleRef;
  pickup: OrderStop;
  drop: OrderStop;
  /** Who booked the order. */
  sender: OrderContact;
  route: GeoPoint[];
  tripDistanceKm: number;
  estimatedMinutes: number;
  fare: number;
  /** Null until the backend has computed them — the app never estimates a commission. */
  driverEarning: number | null;
  commission: number | null;
  payment: JobPayment;
  pickupPhotoUrl: string | null;
  dropPhotoUrl: string | null;
  arrivedAtPickupAt: string | null;
  pickedUpAt: string | null;
  arrivedAtDropAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  unreadMessages: number;
  /** Tips the customer added; already part of the amount to collect. */
  tipTotal: number;
  stops?: JobStop[];
  currentStopId?: string | null;
  /** Goods / items summary declared by the customer, if any. */
  items?: {
    goodsTypeName?: string | null;
    declaredWeightKg?: number | null;
    description?: string | null;
    notes?: string | null;
  } | null;
}

export interface JobStop {
  stopId: string;
  sequenceNumber: number;
  stopType: 'PICKUP' | 'WAYPOINT' | 'DROP';
  status: 'PENDING' | 'ARRIVED' | 'IN_SERVICE' | 'CODE_VERIFIED' | 'COMPLETED' | 'FAILED';
  label: string;
  addressLine1?: string | null;
  addressLine2?: string | null;
  landmark?: string | null;
  /** The customer's note for the driver at this stop (gate code, floor, who to ask for). */
  instruction?: string | null;
  location: GeoPoint | null;
  contact: OrderContact | null;
  arrivedAt?: string | null;
  /** When free waiting ends at this stop (from the order's plan). */
  freeWaitingUntil?: string | null;
  /** Shared loading/unloading pool totals when provided by the backend. */
  freeWaitingMinutesTotal?: number | null;
  freeWaitingMinutesUsed?: number | null;
  /** Charge per minute once free waiting is over, in rupees. */
  waitingRatePerMinute?: number | null;
  completedAt?: string | null;
}

export interface VerifyStopInput {
  otp: string;
  /** Hosted proof photo, when one was actually uploaded. */
  photoUrl?: string;
  /** Backend upload UUID (`POST /uploads`), sent as `photo_upload_id` on pickup/drop verify. */
  photoUploadId?: string;
}

export interface ChatMessage {
  id: string;
  orderId: string;
  sender: 'driver' | 'customer';
  text: string;
  createdAt: string | null;
}

/** A UPI collect QR for one order. `upiUri` is what the QR encodes. */
export interface PaymentQr {
  paymentId?: string | null;
  upiUri: string;
  payeeVpa: string;
  payeeName: string;
  amount: number;
  reference: string;
  expiresAt: string;
}

// ─── Earnings & wallet ──────────────────────────────────────────────────────

export type DriverTransactionKind = string;

export interface DriverTransaction {
  id: string;
  kind: DriverTransactionKind;
  title: string;
  /** Positive = credited to the wallet, negative = debited. */
  amount: number;
  /** Running wallet balance right after this ledger entry, if returned by backend. */
  balanceAfter?: number | null;
  createdAt: string;
  orderNumber: string | null;
  orderId: string | null;
}

export interface DriverWallet {
  balance: number;
  /** Authoritative amount owed (`max(0, -balance)`) from GET /wallet & GET /fleet/wallet. */
  amountDue: number;
  /** Money currently held/reserved, if returned. */
  onHold?: number;
  /** Spendable balance (`balance - onHold`), if returned. */
  availableBalance?: number;
  /** Fleet wallet only: at or below this, none of the fleet's drivers get offers. */
  minimumBalance?: number;
  transactions: DriverTransaction[];
}

/** Whose wallet: the rider's own, or the fleet owner's fleet wallet. */
export type WalletSource = 'driver' | 'fleet';

export type EarningsPeriod = 'today' | 'week' | 'month';

export interface EarningsSummary {
  period: EarningsPeriod;
  from: string;
  to: string;
  trips: number;
  /** Trip earnings + incentives + bonuses. */
  totalEarnings: number;
  tripEarnings: number;
  incentives: number;
  /** Referral bonus credits included in `totalEarnings` (0 when none). */
  referralEarnings?: number;
  cashCollected: number;
  paidToFleet: number;
  /** Part of the total from priority bookings, and from customer tips (no commission on tips). */
  priorityEarnings: number;
  tipEarnings: number;
  onlineMinutes: number | null;
  /** Chart bars: the last 7 days for "today"/"week", one per week for "month". */
  buckets: { label: string; amount: number }[];
}

export interface TripSummary {
  id: string;
  orderId: string;
  number: string;
  status: string;
  driverEarning: number;
  /** Earning before commission, and the commission taken from it. */
  grossEarning: number;
  commissionRate: number;
  commission: number;
  /** Extra for a priority booking, and the customer's tip (100% to the driver). */
  priorityEarning: number;
  tipEarning: number;
  endedAt: string;
  paidTo: 'DRIVER' | 'FLEET';
  fleetName: string | null;
  /** From the job record; null when it could not be loaded. */
  orderNumber: string | null;
  pickupLabel: string | null;
  dropLabel: string | null;
  distanceKm: number | null;
}

/** Wallet transfer rules from GET /partner/payouts/limits; null = no such limit. */
export interface PayoutLimits {
  transfersLeft: number | null;
  transfersPerWeek: number | null;
  /** When the weekly count starts again (ISO date-time). */
  renewsAt: string | null;
  minimumAmount: number | null;
}

/** A cancelled trip, failed delivery or missed request (GET /partner/trips). */
export interface TripOutcome {
  /** Trip id, or the offer id for a missed request (which never became a trip). */
  id: string;
  orderNumber: string;
  kind: 'cancelled' | 'missed';
  /** Cancelled only: who ended it. */
  result:
    'CANCELLED_BY_DRIVER' | 'CANCELLED_BY_CUSTOMER' | 'CANCELLED_BY_OPS' | 'FAILED_DELIVERY' | null;
  /** Missed offers only: whether the driver declined or the offer timed out. */
  offerOutcome?: 'REJECTED' | 'EXPIRED' | null;
  reason: string | null;
  endedAt: string;
  pickupLabel: string;
  dropLabel: string;
}

// ─── Content ────────────────────────────────────────────────────────────────

export interface SupportInfo {
  phone: string | null;
  email: string | null;
  /** WhatsApp number for partner care, or null when not set. */
  whatsapp: string | null;
  /** Help articles page, or null when not set. */
  faqUrl: string | null;
}

export interface ContentPage {
  key: string;
  title: string;
  body: string;
  version: string | null;
  updatedAt: string | null;
}

// ─── Account Deletion ───────────────────────────────────────────────────────

export type DeletionBlockerCode =
  | 'DRIVER_ON_TRIP'
  | 'DRIVER_ONLINE'
  | 'PAYOUT_IN_FLIGHT'
  | 'RIDER_WALLET_NEGATIVE'
  | 'RIDER_WALLET_WITHDRAW_FIRST'
  | 'LINKED_DRIVERS_EXIST'
  | 'FLEET_HAS_DRIVERS'
  | 'FLEET_HAS_VEHICLES'
  | 'FLEET_WALLET_NOT_ZERO'
  | string;

export interface DeletionBlocker {
  code: DeletionBlockerCode;
  message: string;
  details: Record<string, unknown> | null;
}

export interface DeletionStatus {
  canDelete: boolean;
  blockers: DeletionBlocker[];
  walletBalance: number | null;
  walletAckRequired: boolean;
  gracePeriodDays: number | null;
}

// ─── Rate Card & Daily Check ────────────────────────────────────────────────

export type CommissionType =
  'PERCENT' | 'FIXED' | 'PERCENT_PLUS_FIXED' | 'PERCENT_MIN_MAX' | 'SLABS';

export interface RateCardCommissionSlab {
  fromAmount: number;
  toAmount: number | null;
  percent: number;
}

export interface RateCardVehicleRate {
  vehicleTypeCode: string;
  vehicleTypeName: string;
  baseFare: number;
  baseDistanceKm: number;
  perKmRate: number;
  perMinuteRate?: number | null;
  minimumFare: number;
  freeWaitingMinutes: number;
  waitingRatePerMinute: number;
  commissionPercent: number | null;
  commissionType?: CommissionType | null;
  commissionFixedAmount?: number | null;
  commissionMinAmount?: number | null;
  commissionMaxAmount?: number | null;
  commissionSlabs?: RateCardCommissionSlab[];
  commissionFormulaText?: string | null;
  nightMultiplier: number | null;
  priorityFee: number | null;
  gstPercent?: number | null;
  handlingFee?: number | null;
}

export interface RateCard {
  marketCode: string | null;
  cityName: string | null;
  currency: string;
  rates: RateCardVehicleRate[];
}

export interface DailyCheckInput {
  vehicleClean: boolean;
  lightsWorking: boolean;
  tyresOk: boolean;
  documentsCarried: boolean;
  photoUrl?: string | null;
  notes?: string | null;
}

export interface DailyCheckResult {
  id: string;
  passed: boolean;
  checkedAt: string;
  validUntil: string | null;
}

// ─── Fleet Setup Status ─────────────────────────────────────────────────────

export interface FleetSetupStatus {
  companyComplete: boolean;
  hasVehicle: boolean;
  hasApprovedVehicle: boolean;
  hasDriver: boolean;
  bankComplete: boolean;
  bankVerified: boolean;
  ready: boolean;
  missingSteps: string[];
}

// ─── Safety Incident ────────────────────────────────────────────────────────

export interface SafetyIncident {
  id: string;
  status: string;
  orderId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  note: string | null;
}
