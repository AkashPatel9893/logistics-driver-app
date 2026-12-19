import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';

import {
  AppImage,
  AppKeyboardAwareScrollView,
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  ChoiceChip,
  Icon,
  RadioIndicator,
  StatusTag,
  TextField,
  type IconName,
  type StatusTagTone,
} from '@/components/ui';
import { DriverChoiceSheet } from '@/features/fleet/components';
import { FLEET_VEHICLE_DOCUMENTS_ENABLED } from '@/features/fleet/config';
import { useDriveVehicle } from '@/features/fleet/use-drive-vehicle';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { StickyFooter, SubmittedPhotos } from '@/features/registration/components';
import { markSubmitted, useDraftText } from '@/features/registration/drafts';
import { goToNextStep } from '@/features/registration/next-step';
import {
  useLookupFleetVehicleRc,
  useLookupVehicleRc,
  useOnboardingStatus,
  useWithdrawFleetRequest,
} from '@/features/registration/use-registration';
import { useRegistrationStore } from '@/features/registration/use-registration-store';
import {
  useDriverProfile,
  useMyVehicles,
  useSubmitVehicleDocument,
  useUpdatePartnerVehicle,
  useVehicleDocuments,
  useVehicleTypes,
  type VehicleDocumentInfo,
} from '@/hooks/use-driver';
import { useAddFleetVehicle, useFleetVehicles, useRequestFleetLink } from '@/hooks/use-fleet';
import { ApiError, getErrorMessage, toApiError } from '@/lib/api/api-error';
import type { DriverProfile, FuelType, VehicleTypeOption } from '@/lib/api/models';
import {
  documentSentMessage,
  formatDateInput,
  isConfirmedElectric,
  onboardingApi,
  toIsoDate,
  type BackendDocumentRecord,
  type RcLookupResponse,
} from '@/lib/api/onboarding';
import { rejectionMessage } from '@/lib/api/rejection-reason';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import {
  evaluateOcrGate,
  isOcrBlocking,
  normalizeDocNumber,
  scanDocumentPhoto,
  type OcrScanResult,
} from '@/lib/document-ocr';
import { formatDayTime, normalizePhoneInput, vehicleName } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

import { EditVehicleDetailsSheet } from '../components/edit-vehicle-details-sheet';
import { OtherVehiclePapers } from '../components/other-vehicle-papers';
import { OtherVehiclesCard } from '../components/other-vehicles-card';
import { PhotoUploadBox } from '../components/photo-upload-box';
import { SetupScreenLayout } from '../components/setup-screen-layout';
import { VehicleImage } from '../components/vehicle-image';
import { useLocalPhoto } from '../hooks/use-local-photo';

const CAPACITIES = [
  { value: 500, label: '500 kg' },
  { value: 600, label: '600 kg' },
  { value: 750, label: '750 kg' },
  { value: 1000, label: '1 Ton (1000 kg)' },
  { value: 1500, label: '1.5 Ton (1500 kg)' },
  { value: 2000, label: '2 Ton (2000 kg)' },
];

function capacityOptionsFor(maxPayloadKg: number | null): { value: number; label: string }[] {
  if (maxPayloadKg == null) return CAPACITIES;
  const options = CAPACITIES.filter((cap) => cap.value < maxPayloadKg);
  options.push({ value: maxPayloadKg, label: `${maxPayloadKg} kg` });
  return options;
}

/** ISO date (YYYY-MM-DD) as the form shows it (DD/MM/YYYY). */
function toFormDate(iso: string | null | undefined): string {
  return iso ? iso.split('-').reverse().join('/') : '';
}

const FUEL_OPTIONS: { value: FuelType; label: string }[] = [
  { value: 'DIESEL', label: 'Diesel' },
  { value: 'PETROL', label: 'Petrol' },
  { value: 'CNG', label: 'CNG' },
  { value: 'ELECTRIC', label: 'Electric' },
  { value: 'LPG', label: 'LPG' },
  { value: 'HYBRID', label: 'Hybrid' },
];
const PLATE_SAMPLE = require('@/assets/images/driver/sample-number-plate.webp');
const INSURANCE_ART = require('@/assets/images/driver/insurance-illustration.webp');
const PUC_ART = require('@/assets/images/driver/puc-illustration.webp');
const RC_SAMPLE = require('@/assets/images/driver/sample-rc.webp');

const DOC_LABEL: Record<string, string> = { RC: 'RC', INSURANCE: 'Insurance', PUC: 'PUC' };

function docStatus(status: string): { label: string; tone: StatusTagTone } {
  if (status === 'VERIFIED') return { label: 'Verified', tone: 'success' };
  if (['REJECTED', 'FAILED', 'RESUBMISSION_REQUIRED', 'EXPIRED'].includes(status)) {
    return { label: status === 'EXPIRED' ? 'Expired' : 'Rejected', tone: 'danger' };
  }
  return { label: 'In review', tone: 'warning' };
}

/** Waits for the saved details, so the form never opens empty while they are still loading. */
export function SetupVehicleScreen() {
  const { data: profile } = useDriverProfile();
  const { data: vehicleTypes } = useVehicleTypes();
  const savedId = profile?.vehicle?.id;
  const docs = useVehicleDocuments(savedId);
  const rawDocs = useQuery({
    queryKey: ['driver', 'vehicle-document-links', savedId ?? ''],
    enabled: Boolean(savedId),
    queryFn: ({ signal }) => onboardingApi.listVehicleDocuments(savedId!, signal),
  });
  const waitingForDocs = Boolean(savedId) && docs.isLoading;
  if (!profile || !vehicleTypes || waitingForDocs) {
    return (
      <SetupScreenLayout
        title="Add your vehicle"
        subtitle="Tell us about the vehicle you'll use for deliveries."
      >
        <AppView className="flex-1 items-center justify-center p-6">
          <AppSpinner size="large" />
        </AppView>
      </SetupScreenLayout>
    );
  }
  return (
    <SetupVehicleForm
      // A switch changes the vehicle in use: the form must not keep the other one's details.
      key={savedId ?? 'new'}
      profile={profile}
      vehicleTypes={vehicleTypes}
      vehicleDocs={docs.data ?? []}
      vehicleDocRecords={rawDocs.data ?? []}
    />
  );
}

interface SetupVehicleFormProps {
  profile: DriverProfile;
  vehicleTypes: VehicleTypeOption[];
  vehicleDocs: VehicleDocumentInfo[];
  vehicleDocRecords: BackendDocumentRecord[];
}

function SetupVehicleForm({
  profile,
  vehicleTypes,
  vehicleDocs,
  vehicleDocRecords,
}: SetupVehicleFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const addFleetVehicle = useAddFleetVehicle();
  const driverRcLookup = useLookupVehicleRc();
  const fleetRcLookup = useLookupFleetVehicleRc();
  const withdrawFleetRequest = useWithdrawFleetRequest();
  const updateVehicle = useUpdatePartnerVehicle();
  const [editingDetails, setEditingDetails] = useState(false);
  const isFleetOwner = useFleetStore((s) => s.dashboardRole) === 'owner';

  // A driver's half-filled vehicle form is kept on the phone until saved (fleet owners adding
  // vehicles start fresh each time).
  const draft = (key: string) => (isFleetOwner ? undefined : `vehicle.${key}`);
  const rc = useLocalPhoto(draft('rc'), { allowLibrary: true });
  const rcBack = useLocalPhoto(draft('rcBack'), { allowLibrary: true });
  const insurance = useLocalPhoto(draft('insurance'), { allowLibrary: true });
  const puc = useLocalPhoto(draft('puc'), { allowLibrary: true });

  // What the backend has, to start from when this phone has no draft of its own. A fleet owner
  // adding a fleet vehicle starts empty: the saved vehicle is their personal one.
  const saved = isFleetOwner ? null : (profile.vehicle ?? null);
  const savedExpiry = (type: string) =>
    toFormDate(vehicleDocs.find((d) => d.type === type)?.expiryDate);
  const [insuranceExpiry, setInsuranceExpiry] = useDraftText(
    draft('insuranceExpiry'),
    savedExpiry('INSURANCE'),
  );
  const [pucExpiry, setPucExpiry] = useDraftText(draft('pucExpiry'), savedExpiry('PUC'));
  const requestFleetLink = useRequestFleetLink();

  // The rider's own vehicle. Never for a fleet owner: the one they drive must not prefill a new one.
  const current = saved;

  // Chosen on Select Vehicle ("I drive for a fleet owner"); fleet owners always add their own.
  const fleetDriver = useRegistrationStore((s) => s.fleetDriver);
  // A rider who already has an account joins a fleet from here too.
  const [joiningFleet, setJoiningFleet] = useState(false);
  const ownershipType: 'OWN' | 'FLEET' =
    !isFleetOwner && (fleetDriver || joiningFleet) ? 'FLEET' : 'OWN';
  const [ownerPhone, setOwnerPhone] = useState('');
  const [isLinking, setIsLinking] = useState(false);

  // A driver picks the type first on the registration screen; prefill it here.
  const pickedTypeId = useRegistrationStore((s) => s.vehicleTypeId);
  const [typeId, setTypeId] = useState(
    current?.vehicleTypeId ?? (isFleetOwner ? null : pickedTypeId) ?? (vehicleTypes[0]?.id || ''),
  );
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [plateNumber, setPlateNumber] = useDraftText(draft('plate'), current?.plateNumber ?? '');
  const plateLocked = saved != null && saved.status !== 'rejected';
  const [capacityKg, setCapacityKg] = useState<number | null>(
    vehicleTypes.find((t) => t.id === typeId)?.capacityKg ?? null,
  );
  const [showCapacityPicker, setShowCapacityPicker] = useState(false);

  const asksFuel = !plateLocked;
  const [make, setMake] = useDraftText(draft('make'), saved?.makeName ?? '');
  const [model, setModel] = useDraftText(draft('model'), saved?.modelName ?? '');
  const [fuelChoice, setFuelChoice] = useDraftText(draft('fuel'), saved?.fuelType ?? '');

  // PR #31 Instant RC Lookup state
  const [rcConsent, setRcConsent] = useState(false);
  const [rcLookup, setRcLookup] = useState<RcLookupResponse | null>(null);
  const [rcLookupError, setRcLookupError] = useState<string>();
  const [savingVehicle, setSavingVehicle] = useState(false);

  const cleanPlate = normalizeDocNumber(plateLocked && saved ? saved.plateNumber : plateNumber);
  // Only trust the stored RC lookup if it matches the currently entered registration number.
  const activeRcLookup =
    rcLookup && normalizeDocNumber(rcLookup.registration_number) === cleanPlate ? rcLookup : null;
  const rcLookupAccepted =
    activeRcLookup != null &&
    (activeRcLookup.decision === 'OK' || activeRcLookup.decision === 'MANUAL_REVIEW');
  const rcLookupRefused = activeRcLookup?.decision === 'REFUSED';

  const fuelType: FuelType | null = asksFuel
    ? ((fuelChoice || activeRcLookup?.fuel_type || null) as FuelType | null)
    : (saved?.fuelType ?? null);
  // Backend §12.5: only RC-lookup or admin-confirmed ELECTRIC skips PUC; driver-typed ELECTRIC still requires PUC.
  const confirmedElectric = asksFuel
    ? rcLookupAccepted && activeRcLookup?.fuel_type === 'ELECTRIC'
    : isConfirmedElectric(saved?.fuelType, saved?.unconfirmedDetails);
  const needsPuc = !confirmedElectric;

  const todayIso = new Date().toISOString().slice(0, 10);
  const rcCoveredByLookup = rcLookupAccepted;
  const insuranceCoveredByRc =
    rcLookupAccepted &&
    Boolean(
      activeRcLookup?.insurance.valid_till && activeRcLookup.insurance.valid_till >= todayIso,
    );
  const pucCoveredByRc =
    !needsPuc ||
    (rcLookupAccepted &&
      Boolean(activeRcLookup?.puc.valid_till && activeRcLookup.puc.valid_till >= todayIso));

  // Strict on-device OCR state for RC, Insurance, PUC photos (derived scanning avoids cascading renders)
  const [rcScanEntry, setRcScanEntry] = useState<{ uri: string; result: OcrScanResult } | null>(
    null,
  );
  const [insScanEntry, setInsScanEntry] = useState<{ uri: string; result: OcrScanResult } | null>(
    null,
  );
  const [pucScanEntry, setPucScanEntry] = useState<{ uri: string; result: OcrScanResult } | null>(
    null,
  );
  const autoPlateRef = useRef('');
  const autoInsExpiryRef = useRef('');
  const autoPucExpiryRef = useRef('');

  useEffect(() => {
    const uri = rc.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, 'RC').then((res) => {
      if (!active) return;
      setRcScanEntry({ uri, result: res });
      if (
        !plateLocked &&
        res.detectedNumber &&
        (!plateNumber || plateNumber === autoPlateRef.current)
      ) {
        setPlateNumber(res.detectedNumber);
        autoPlateRef.current = res.detectedNumber;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rc.uri]);

  useEffect(() => {
    const uri = insurance.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, 'INSURANCE').then((res) => {
      if (!active) return;
      setInsScanEntry({ uri, result: res });
      if (res.expiryDate && (!insuranceExpiry || insuranceExpiry === autoInsExpiryRef.current)) {
        setInsuranceExpiry(res.expiryDate);
        autoInsExpiryRef.current = res.expiryDate;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insurance.uri]);

  useEffect(() => {
    const uri = puc.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, 'PUC').then((res) => {
      if (!active) return;
      setPucScanEntry({ uri, result: res });
      if (res.expiryDate && (!pucExpiry || pucExpiry === autoPucExpiryRef.current)) {
        setPucExpiry(res.expiryDate);
        autoPucExpiryRef.current = res.expiryDate;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puc.uri]);

  const rcScan = rc.uri && rcScanEntry?.uri === rc.uri ? rcScanEntry.result : null;
  const rcScanning = Boolean(rc.uri) && rcScan === null;
  const insScan = insurance.uri && insScanEntry?.uri === insurance.uri ? insScanEntry.result : null;
  const insScanning = Boolean(insurance.uri) && insScan === null;
  const pucScan = puc.uri && pucScanEntry?.uri === puc.uri ? pucScanEntry.result : null;
  const pucScanning = Boolean(puc.uri) && pucScan === null;

  const rcOcr = evaluateOcrGate('RC', rcScan, rcScanning, cleanPlate);
  const insOcr = evaluateOcrGate('INSURANCE', insScan, insScanning, cleanPlate);
  const pucOcr = evaluateOcrGate('PUC', pucScan, pucScanning, cleanPlate);

  const manualRcBlocked = !rcCoveredByLookup && Boolean(rc.uri) && isOcrBlocking(rcOcr.status);
  const manualInsBlocked =
    !insuranceCoveredByRc && Boolean(insurance.uri) && isOcrBlocking(insOcr.status);
  const manualPucBlocked =
    needsPuc && !pucCoveredByRc && Boolean(puc.uri) && isOcrBlocking(pucOcr.status);
  const anyOcrBlocked = !isFleetOwner && (manualRcBlocked || manualInsBlocked || manualPucBlocked);

  // Who owns it: a rider registering a vehicle someone else owns needs the owner's permission.
  const [ownedBy, setOwnedBy] = useDraftText(draft('ownedBy'), 'self');
  const [ownerKind, setOwnerKind] = useDraftText(draft('ownerKind'), 'INDIVIDUAL');
  const [ownerName, setOwnerName] = useDraftText(draft('ownerName'), '');
  const [vehicleOwnerPhone, setVehicleOwnerPhone] = useDraftText(draft('ownerPhone'), '');
  const asksOwner = !isFleetOwner && ownershipType === 'OWN' && !plateLocked;
  const ownedByOther = asksOwner && ownedBy === 'other';

  const [error, setError] = useState<string>();
  const [missing, setMissing] = useState<string[]>([]);

  const [editing, setEditing] = useState(false);
  const requiredDocs = ['RC', 'INSURANCE', ...(needsPuc ? ['PUC'] : [])];
  const complete =
    saved != null &&
    saved.status !== 'rejected' &&
    requiredDocs.every((type) =>
      vehicleDocs.some((d) => d.type === type && d.status !== 'PENDING'),
    );
  const isFleetVehicle = saved?.isFleet === true;
  const showForm = !isFleetVehicle && (!complete || editing);
  const showVehicleForm = (showForm || joiningFleet) && ownershipType !== 'FLEET';
  const saving = addFleetVehicle.isPending || savingVehicle;
  const lookingUpRc = driverRcLookup.isPending || fleetRcLookup.isPending;

  const docsAdded = [
    rcCoveredByLookup || Boolean(rc.uri && !manualRcBlocked),
    insuranceCoveredByRc ||
      Boolean(insurance.uri && toIsoDate(insuranceExpiry) && !manualInsBlocked),
    needsPuc
      ? pucCoveredByRc || Boolean(puc.uri && toIsoDate(pucExpiry) && !manualPucBlocked)
      : null,
  ].filter((done) => done === true).length;

  const { data: onboardingStatus } = useOnboardingStatus();
  const neededPapers = Object.keys(onboardingStatus?.steps.VEHICLE_DOCUMENTS?.detail ?? {});
  const savedType = vehicleTypes.find((t) => t.id === saved?.vehicleTypeId);
  const submitPaper = useSubmitVehicleDocument(saved?.id);
  const handleSubmitPaper = async (submission: {
    type: string;
    photoUri: string;
    backPhotoUri?: string;
    expiryDate?: string;
  }) => {
    try {
      const status = await submitPaper.mutateAsync({
        type: submission.type,
        fileUri: submission.photoUri,
        backFileUri: submission.backPhotoUri,
        expiryDate: submission.expiryDate,
      });
      if (saved?.id) {
        queryClient.invalidateQueries({ queryKey: ['driver', 'vehicle-document-links', saved.id] });
      }
      const message = documentSentMessage(status);
      Alert.alert(message.title, message.body);
      return true;
    } catch (err) {
      Alert.alert('Could not send the document', getErrorMessage(err));
      return false;
    }
  };

  const { data: myVehicles = [] } = useMyVehicles({ enabled: !isFleetOwner });
  const otherVehicles = saved ? myVehicles.filter((v) => v.id !== saved.id) : [];
  const hasFleetVehicle = myVehicles.some((v) => v.relationship_type === 'FLEET_DRIVER');
  const linkRequest = useRegistrationStore((s) => s.fleetLinkRequest);
  useEffect(() => {
    if (hasFleetVehicle && linkRequest) useRegistrationStore.getState().setFleetLinkRequest(null);
  }, [hasFleetVehicle, linkRequest]);

  const { data: fleetVehicles = [] } = useFleetVehicles({ enabled: isFleetOwner });
  const { assigningVehicleId, driveVehicle } = useDriveVehicle();
  const [newVehicle, setNewVehicle] = useState<{ id: string; label: string } | null>(null);
  const [showDriverChoice, setShowDriverChoice] = useState(false);
  const selectedType = vehicleTypes.find((t) => t.id === typeId);
  const maxPayloadKg = selectedType?.capacityKg ?? null;
  const capacityOptions = capacityOptionsFor(maxPayloadKg);

  const handleRcLookup = async () => {
    if (lookingUpRc) return;
    if (cleanPlate.length < 6) {
      setRcLookupError('Enter a valid registration number (e.g. MH01XX1234) first.');
      return;
    }
    if (!rcConsent) {
      setRcLookupError('Tick the consent box above to verify this RC with RTO records.');
      return;
    }
    KeyboardController.dismiss();
    setRcLookupError(undefined);
    setError(undefined);
    try {
      const res = isFleetOwner
        ? await fleetRcLookup.mutateAsync({ registration_number: cleanPlate, consent: true })
        : await driverRcLookup.mutateAsync({ registration_number: cleanPlate, consent: true });
      setRcLookup(res);
      if (res.make) setMake(res.make);
      if (res.model) setModel(res.model);
      if (res.fuel_type) {
        setFuelChoice(res.fuel_type);
        setMissing((m) => m.filter((key) => key !== 'fuel'));
      }
      if (res.insurance.valid_till) setInsuranceExpiry(toFormDate(res.insurance.valid_till));
      if (res.puc.valid_till) setPucExpiry(toFormDate(res.puc.valid_till));
      setMissing((m) => m.filter((k) => !['plate', 'make', 'model', 'fuel'].includes(k)));
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (
        apiErr?.status === 503 ||
        apiErr?.code === 'KYC_PROVIDER_UNAVAILABLE' ||
        apiErr?.code === 'KYC_LOOKUP_LIMIT_REACHED'
      ) {
        setRcLookupError(
          'Instant RC verification is temporarily unavailable. You can fill in the details and upload clear photos manually below.',
        );
      } else {
        setRcLookupError(getErrorMessage(err));
      }
    }
  };

  const pendingMembership =
    onboardingStatus?.fleetMembership?.status === 'REQUESTED'
      ? onboardingStatus.fleetMembership
      : null;

  const handleWithdrawFleetRequest = () => {
    if (withdrawFleetRequest.isPending) return;
    const companyLabel = pendingMembership?.companyName || linkRequest?.to || 'the fleet owner';
    Alert.alert(
      'Withdraw join request?',
      `Your pending request to join ${companyLabel} will be cancelled.`,
      [
        { text: 'Keep request', style: 'cancel' },
        {
          text: 'Withdraw',
          style: 'destructive',
          onPress: async () => {
            try {
              await withdrawFleetRequest.mutateAsync();
              useRegistrationStore.getState().setFleetLinkRequest(null);
              Alert.alert('Request withdrawn', 'Your fleet join request has been withdrawn.');
            } catch (err) {
              const apiErr = toApiError(err);
              if (apiErr.status === 404 || apiErr.code === 'LINK_REQUEST_NOT_FOUND') {
                useRegistrationStore.getState().setFleetLinkRequest(null);
                void queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
                return;
              }
              if (apiErr.status === 409 && apiErr.code === 'LINK_REQUEST_NOT_PENDING') {
                const decided =
                  typeof apiErr.details?.status === 'string' ? apiErr.details.status : null;
                useRegistrationStore.getState().setFleetLinkRequest(null);
                void queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
                void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
                Alert.alert(
                  'Request already decided',
                  decided === 'APPROVED'
                    ? 'Good news — the fleet owner already approved your request.'
                    : decided === 'REJECTED'
                      ? 'The fleet owner already declined this request.'
                      : 'This join request is no longer pending. Your status has been refreshed.',
                );
                return;
              }
              Alert.alert('Could not withdraw request', getErrorMessage(err));
            }
          },
        },
      ],
    );
  };

  const linkRequestCard = pendingMembership ? (
    <AppView className="gap-2 rounded-2xl border border-brand-border bg-surface p-4 shadow-card-subtle">
      <AppView row className="items-center justify-between gap-2">
        <AppText className="flex-1 text-label-sm font-bold text-foreground">
          Join request sent to {pendingMembership.companyName}
        </AppText>
        <StatusTag label="Pending" tone="warning" />
      </AppView>
      <AppText className="text-paragraph-sm text-muted">
        {pendingMembership.requestedAt
          ? `Requested on ${formatDayTime(pendingMembership.requestedAt)}. The fleet owner approves it in their Ryno app, then assigns you a vehicle.`
          : 'The fleet owner approves it in their Ryno app, then assigns you a vehicle.'}
      </AppText>
      <Button
        variant="outline"
        size="sm"
        label={withdrawFleetRequest.isPending ? 'Withdrawing…' : 'Withdraw request'}
        loading={withdrawFleetRequest.isPending}
        disabled={withdrawFleetRequest.isPending}
        onPress={handleWithdrawFleetRequest}
      />
    </AppView>
  ) : linkRequest ? (
    <AppView className="gap-1 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle">
      <AppText className="text-label-sm font-bold text-foreground">
        Join request sent to {linkRequest.to}
      </AppText>
      <AppText className="text-paragraph-sm text-muted">
        {`Sent ${formatSentDate(linkRequest.sentAt)}. The fleet owner approves it in their Ryno app, then assigns you a vehicle. If nothing happens, call them.`}
      </AppText>
      <AppView row className="mt-1 items-center gap-4">
        <AppPressable onPress={handleWithdrawFleetRequest} accessibilityRole="button" hitSlop={8}>
          <AppText className="text-label-sm font-bold text-danger underline">
            Withdraw request
          </AppText>
        </AppPressable>
        <AppPressable
          onPress={() => useRegistrationStore.getState().setFleetLinkRequest(null)}
          accessibilityRole="button"
          hitSlop={8}
        >
          <AppText className="text-label-sm font-bold text-muted underline">Hide</AppText>
        </AppPressable>
      </AppView>
    </AppView>
  ) : null;

  const handleLinkOwner = async () => {
    const clean = ownerPhone.replace(/[^0-9]/g, '');
    if (clean.length < 10) {
      return setError('Enter a valid 10-digit mobile number for your fleet owner.');
    }
    setError(undefined);
    setIsLinking(true);
    try {
      const res = await requestFleetLink.mutateAsync({
        owner_phone: `+91 ${clean.slice(-10)}`,
      });
      setIsLinking(false);
      useRegistrationStore.getState().setFleetLinkRequest({
        to: res.owner_phone_masked || `+91 ${clean.slice(-10)}`,
        sentAt: new Date().toISOString(),
      });
      Alert.alert(
        'Request Sent to Fleet Owner',
        `We have sent an authorization request to ${res.owner_phone_masked || `+91 ${clean.slice(-10)}`}. Once your fleet owner approves and assigns you a vehicle, you will be notified to start driving!`,
        [
          {
            text: 'Got it',
            onPress: () =>
              joiningFleet ? goBack(router) : void goToNextStep(router, queryClient, 'vehicle'),
          },
        ],
      );
    } catch (err: any) {
      setIsLinking(false);
      const msg = err?.response?.data?.detail || err?.message || 'Failed to send link request.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
  };

  const finishAfterSave = () => {
    setShowDriverChoice(false);
    goBack(router);
  };

  const assignOwnerToNewVehicle = async () => {
    if (!newVehicle) return;
    if (await driveVehicle(newVehicle)) finishAfterSave();
  };

  const handleDriveMyself = () => {
    const driven = fleetVehicles.find((v) => v.driver?.isOwnerSelf && v.id !== newVehicle?.id);
    if (!driven) {
      void assignOwnerToNewVehicle();
      return;
    }
    Alert.alert(
      'Move to this vehicle?',
      `You currently drive ${driven.model} (${driven.plateNumber}). You can drive one vehicle at a time.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move', onPress: () => void assignOwnerToNewVehicle() },
      ],
    );
  };

  const handleAddDriver = () => {
    setShowDriverChoice(false);
    router.replace({ pathname: '/add-driver' as any, params: { vehicleId: newVehicle?.id } });
  };

  const handleSave = async () => {
    if (saving) return;
    if (rcLookupRefused) {
      return setError('This vehicle cannot be registered based on its RTO registration record.');
    }
    if (anyOcrBlocked) {
      return setError('Fix the unreadable or mismatched document photos highlighted in red first.');
    }

    const empty = [
      cleanPlate.length < 6 && 'plate',
      !selectedType && 'type',
      asksFuel && !rcLookupAccepted && !make.trim() && 'make',
      asksFuel && !rcLookupAccepted && !model.trim() && 'model',
      asksFuel && !rcLookupAccepted && !fuelType && 'fuel',
    ].filter((key): key is string => Boolean(key));
    setMissing(empty);
    if (empty.length > 0) {
      const only: Record<string, string> = {
        plate: 'Enter the registration number as printed on your RC.',
        type: 'Choose the vehicle type.',
        make: 'Enter the make, as on your RC (e.g. Tata).',
        model: 'Enter the model, as on your RC (e.g. Ace Gold).',
        fuel: 'Choose what fuel the vehicle runs on.',
      };
      return setError(empty.length === 1 ? only[empty[0]] : 'Fill in the fields marked in red.');
    }
    if (!selectedType) return;

    if (!isFleetOwner) {
      const missingPhotos = [
        !rcCoveredByLookup && !rc.uri && 'RC',
        !insuranceCoveredByRc && !insurance.uri && 'insurance',
        needsPuc && !pucCoveredByRc && !puc.uri && 'PUC',
      ].filter(Boolean);
      if (missingPhotos.length > 0) {
        return setError(`Add a clear photo of your ${missingPhotos.join(', ')}.`);
      }
      if (!insuranceCoveredByRc && !toIsoDate(insuranceExpiry)) {
        return setError('Enter the insurance expiry date as DD/MM/YYYY.');
      }
      if (needsPuc && !pucCoveredByRc && !toIsoDate(pucExpiry)) {
        return setError('Enter the PUC expiry date as DD/MM/YYYY.');
      }
    }

    const ownerDigits = vehicleOwnerPhone.replace(/\D/g, '').slice(-10);
    if (ownedByOther) {
      if (ownerName.trim().length < 2) {
        return setError(
          ownerKind === 'BUSINESS' ? "Enter the owner's business name." : "Enter the owner's name.",
        );
      }
      if (ownerDigits.length !== 10) return setError("Enter the owner's 10-digit mobile number.");
    }

    const trimmedOwner = ownerName.trim();
    const spaceAt = trimmedOwner.indexOf(' ');
    const owner = ownedByOther
      ? ownerKind === 'BUSINESS'
        ? {
            owner_type: 'BUSINESS' as const,
            business_name: trimmedOwner,
            phone: `+91${ownerDigits}`,
          }
        : {
            owner_type: 'INDIVIDUAL' as const,
            first_name: spaceAt > 0 ? trimmedOwner.slice(0, spaceAt) : trimmedOwner,
            ...(spaceAt > 0 ? { last_name: trimmedOwner.slice(spaceAt + 1).trim() } : {}),
            phone: `+91${ownerDigits}`,
          }
      : undefined;

    KeyboardController.dismiss();
    setError(undefined);
    setSavingVehicle(true);
    const vehicleTypeCode = selectedType.code;
    let created: { id: string } | null = null;

    try {
      let savedVehicleId: string | null = null;
      if (!isFleetOwner) {
        const res = await onboardingApi.saveDriverVehicle({
          vehicleTypeCode,
          plateNumber: cleanPlate,
          fuelType,
          ...(asksFuel && make.trim() ? { make: make.trim() } : {}),
          ...(asksFuel && model.trim() ? { model: model.trim() } : {}),
          ...(rcLookupAccepted && activeRcLookup ? { rcLookupId: activeRcLookup.lookup_id } : {}),
          rcPhotoUri: rcCoveredByLookup ? null : rc.uri,
          rcBackPhotoUri: rcCoveredByLookup ? null : rcBack.uri,
          insurancePhotoUri: insuranceCoveredByRc ? null : insurance.uri,
          insuranceExpiry: insuranceCoveredByRc ? null : toIsoDate(insuranceExpiry),
          pucPhotoUri: !needsPuc || pucCoveredByRc ? null : puc.uri,
          pucExpiry: !needsPuc || pucCoveredByRc ? null : toIsoDate(pucExpiry),
          ...(owner ? { owner } : {}),
        });
        savedVehicleId = res.vehicleId;
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.profile }),
          queryClient.invalidateQueries({ queryKey: queryKeys.myVehicles }),
          queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus }),
          queryClient.invalidateQueries({
            queryKey: ['driver', 'vehicle-documents', savedVehicleId],
          }),
          queryClient.invalidateQueries({
            queryKey: ['driver', 'vehicle-document-links', savedVehicleId],
          }),
        ]);
      } else if (rcLookupAccepted && activeRcLookup) {
        created = await onboardingApi.registerFleetVehicle({
          registration_number: cleanPlate,
          vehicle_type_code: vehicleTypeCode,
          rc_lookup_id: activeRcLookup.lookup_id,
          ...(make.trim() ? { make: make.trim() } : {}),
          ...(model.trim() ? { model: model.trim() } : {}),
          ...(fuelType ? { fuel_type: fuelType } : {}),
          capacity_kg:
            capacityKg != null && maxPayloadKg != null
              ? Math.min(capacityKg, maxPayloadKg)
              : (capacityKg ?? undefined),
        });
        queryClient.invalidateQueries({ queryKey: queryKeys.fleet.vehicles });
        queryClient.invalidateQueries({ queryKey: queryKeys.fleet.drivers });
        queryClient.invalidateQueries({ queryKey: queryKeys.fleet.stats });
        queryClient.invalidateQueries({ queryKey: queryKeys.fleet.setupStatus });
        queryClient.invalidateQueries({ queryKey: queryKeys.profile });
        await queryClient.refetchQueries({ queryKey: queryKeys.fleet.vehicles });
      } else {
        created = await addFleetVehicle.mutateAsync({
          registration_number: cleanPlate,
          vehicle_type_code: vehicleTypeCode,
          make: make.trim(),
          model: model.trim(),
          ...(fuelType ? { fuel_type: fuelType } : {}),
          capacity_kg:
            capacityKg != null && maxPayloadKg != null
              ? Math.min(capacityKg, maxPayloadKg)
              : (capacityKg ?? undefined),
        });
      }

      markSubmitted('vehicle.');
      if (owner && savedVehicleId) {
        router.replace({
          pathname: '/owner-permission' as any,
          params: { vehicleId: savedVehicleId },
        });
        return;
      }
      if (!isFleetOwner) {
        await goToNextStep(router, queryClient, 'vehicle');
        return;
      }
      if (created && FLEET_VEHICLE_DOCUMENTS_ENABLED) {
        router.replace({ pathname: '/vehicle-details' as any, params: { vehicleId: created.id } });
      } else if (created) {
        setNewVehicle({ id: created.id, label: `${selectedType.name} (${cleanPlate})` });
        setShowDriverChoice(true);
      } else {
        goBack(router);
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'OWNER_PHONE_IS_DRIVER') {
        return setError("That is your own number. If you own the vehicle, choose 'I own it'.");
      }
      if (err instanceof ApiError && err.code === 'VEHICLE_OWNER_MISMATCH') {
        return setError(
          'This vehicle is already registered with a different owner. Check the owner details.',
        );
      }
      setError(getErrorMessage(err));
    } finally {
      setSavingVehicle(false);
    }
  };

  // Enrich vehicleDocs with backend signed front_url / back_url, source & rejection_reason
  const docRecordByType = new Map(vehicleDocRecords.map((r) => [r.document_type, r]));
  const enrichedPapers = vehicleDocs.map((d) => {
    const rec = docRecordByType.get(d.type);
    return {
      ...d,
      identifierMasked: rec?.identifier_masked ?? null,
      frontUrl: rec?.front_url ?? null,
      backUrl: rec?.back_url ?? null,
      verificationSource: rec?.verification_source ?? null,
      rejectionReason: rec?.rejection_reason ?? null,
    };
  });

  return (
    <SetupScreenLayout
      title={saved ? 'My vehicle' : 'Add your vehicle'}
      subtitle={
        saved
          ? 'Your vehicle and its documents'
          : isFleetOwner
            ? 'Add a vehicle to your fleet.'
            : "Tell us about the vehicle you'll use for deliveries."
      }
    >
      <AppKeyboardAwareScrollView contentContainerClassName="gap-5 px-5 pb-16 pt-3">
        {saved ? (
          <AppView className="gap-3 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
            <AppView row className="items-center justify-between gap-2">
              <AppText className="text-label-md font-extrabold text-foreground">
                {saved.isFleet ? (saved.fleetName ?? 'Fleet vehicle') : 'Saved vehicle'}
              </AppText>
              {!isFleetVehicle ? (
                <AppPressable
                  onPress={() => setEditingDetails(true)}
                  className="flex-row items-center gap-1 rounded-xl bg-brand-soft px-2.5 py-1"
                  accessibilityRole="button"
                >
                  <Icon name="pencil" size={13} tone="brand" />
                  <AppText className="text-label-xs font-bold text-brand">Edit details</AppText>
                </AppPressable>
              ) : null}
            </AppView>
            <AppView row className="items-center gap-3">
              <VehicleImage
                imageUrl={null}
                type={
                  vehicleTypes.find((t) => t.id === saved.vehicleTypeId)?.code ??
                  saved.vehicleTypeName
                }
                className="h-12 w-16"
              />
              <AppView className="flex-1">
                <AppView row className="flex-wrap items-center gap-2">
                  <AppText className="text-label-md font-bold text-foreground">
                    {saved.plateNumber}
                  </AppText>
                  {saved.unconfirmedDetails.length > 0 ? (
                    <StatusTag label="Unconfirmed" tone="warning" />
                  ) : null}
                </AppView>
                <AppText className="text-label-xs text-muted">
                  {[
                    saved.vehicleTypeName,
                    saved.model !== saved.vehicleTypeName ? vehicleName(saved.model) : null,
                    saved.fuelType,
                    saved.color,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </AppView>
            </AppView>
            {saved.unconfirmedDetails.length > 0 ? (
              <AppText className="text-paragraph-xs text-muted">
                {saved.fuelType === 'ELECTRIC' && saved.unconfirmedDetails.includes('fuel_type')
                  ? 'Fuel type is unconfirmed — a PUC certificate is still required until RTO or RYNO confirms Electric.'
                  : 'Some entered vehicle details are awaiting RTO or RYNO confirmation.'}
              </AppText>
            ) : null}
            {enrichedPapers
              .filter((d) => d.type in DOC_LABEL)
              .map((d) => {
                const status = docStatus(d.status);
                const reason = rejectionMessage(d.rejectionReason);
                const thumbs = [d.frontUrl, d.backUrl].filter(Boolean);
                return (
                  <AppView key={d.type} className="gap-2 border-t border-divider pt-2.5">
                    <AppView row className="items-center justify-between gap-2">
                      <AppText className="flex-1 text-label-sm text-foreground">
                        {DOC_LABEL[d.type] ?? d.type}
                        {d.expiryDate ? ` · valid till ${toFormDate(d.expiryDate)}` : ''}
                      </AppText>
                      <StatusTag label={status.label} tone={status.tone} />
                    </AppView>
                    {reason && status.tone === 'danger' ? (
                      <AppView
                        row
                        className="items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2"
                      >
                        <Icon name="exclamationmark.circle.fill" size={14} tone="danger" />
                        <AppText className="flex-1 text-paragraph-xs text-danger">{reason}</AppText>
                      </AppView>
                    ) : null}
                    {thumbs.length > 0 ? (
                      <SubmittedPhotos
                        uris={[d.frontUrl, d.backUrl]}
                        labels={d.backUrl ? [t('ocr.frontSide'), t('ocr.backSide')] : undefined}
                        heading={`${DOC_LABEL[d.type] ?? d.type} photo`}
                      />
                    ) : null}
                  </AppView>
                );
              })}
            {saved.missingDetails.length > 0 ? (
              <AppText className="text-paragraph-xs text-muted">
                Ryno is filling in the vehicle details from your RC. The vehicle is approved once
                that is done.
              </AppText>
            ) : null}
            {isFleetVehicle ? (
              <AppText className="text-paragraph-xs text-muted">
                Your fleet owner looks after this vehicle and its papers.
              </AppText>
            ) : null}
          </AppView>
        ) : null}

        {saved && !isFleetVehicle ? (
          <OtherVehiclePapers
            needFitness={neededPapers.includes('FITNESS') || savedType?.requiresFitness === true}
            needPermit={
              neededPapers.some((key) => key.includes('PERMIT')) ||
              savedType?.requiresPermit === true
            }
            papers={enrichedPapers}
            expectedPlate={saved.plateNumber}
            submitting={submitPaper.isPending}
            note="Ryno checks it, usually within a day. You can go online once it is verified."
            onSubmit={handleSubmitPaper}
          />
        ) : null}

        {!isFleetOwner ? <OtherVehiclesCard vehicles={otherVehicles} /> : null}

        {!showForm && !joiningFleet ? (
          <AppView className="gap-3">
            {!isFleetVehicle ? (
              <Button variant="outline" label="Update vehicle" onPress={() => setEditing(true)} />
            ) : null}
            {!isFleetOwner && !hasFleetVehicle ? linkRequestCard : null}
            {!isFleetOwner && !hasFleetVehicle ? (
              <Button
                variant="ghost"
                label="I drive for a fleet owner"
                onPress={() => setJoiningFleet(true)}
              />
            ) : null}
          </AppView>
        ) : ownershipType === 'FLEET' ? (
          <AppView className="gap-4 rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
            <AppView row className="items-center gap-3">
              <AppView className="h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft">
                <Icon name="building.2" size={24} tone="brand" />
              </AppView>
              <AppView className="flex-1">
                <AppText className="text-label-md font-extrabold text-foreground">
                  Connect with Fleet Owner
                </AppText>
                <AppText className="text-label-xs text-muted">
                  Your owner will assign you a vehicle
                </AppText>
              </AppView>
            </AppView>

            {linkRequestCard}

            <AppText className="text-paragraph-sm text-muted">
              If you are driving for a fleet operator or transport business, enter their registered
              mobile number. Once they approve, their vehicle will be linked to your account.
            </AppText>

            <TextField
              label="Fleet Owner's Mobile Number"
              placeholder="e.g. 98765 43210"
              value={ownerPhone}
              onChangeText={(text) => setOwnerPhone(normalizePhoneInput(text))}
              keyboardType="phone-pad"
            />

            {error ? (
              <AppText className="text-label-sm font-medium text-error">{error}</AppText>
            ) : null}

            <Button
              variant="brand"
              label={isLinking ? 'Sending request...' : 'Send Link Request'}
              disabled={isLinking}
              onPress={handleLinkOwner}
              size="lg"
              textClassName="font-extrabold text-label-md"
            />
          </AppView>
        ) : (
          <>
            <FormSection step={1} title="Your vehicle">
              {!isFleetOwner && selectedType ? (
                <AppView
                  row
                  className="items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3.5"
                >
                  <AppView row className="items-center gap-3">
                    <VehicleImage
                      imageUrl={selectedType.imageUrl}
                      type={selectedType.code || selectedType.name}
                      className="h-10 w-14"
                    />
                    <AppView>
                      <AppText className="text-label-xs text-muted">Vehicle type</AppText>
                      <AppText className="text-label-md font-bold text-foreground">
                        {selectedType.name}
                      </AppText>
                    </AppView>
                  </AppView>
                  {current ? null : (
                    <AppPressable onPress={() => router.push('/register-vehicle-type')} hitSlop={8}>
                      <AppText className="text-label-sm font-bold text-brand">Change</AppText>
                    </AppPressable>
                  )}
                </AppView>
              ) : (
                <AppView>
                  <AppText className="mb-2 text-label-sm font-semibold text-foreground-secondary">
                    Vehicle type
                  </AppText>
                  <AppPressable
                    onPress={() => {
                      KeyboardController.dismiss();
                      setShowTypePicker((prev) => !prev);
                    }}
                    className="flex-row items-center justify-between rounded-2xl border border-divider bg-surface px-4 py-3.5 shadow-card-subtle active:bg-surface-muted"
                  >
                    <AppView row className="items-center gap-3">
                      {selectedType ? (
                        <VehicleImage
                          imageUrl={selectedType.imageUrl}
                          type={selectedType.code || selectedType.name}
                          className="h-10 w-14"
                        />
                      ) : (
                        <Icon name="box.truck" size={20} tone="brand" />
                      )}
                      <AppText className="text-label-md font-semibold text-foreground">
                        {selectedType?.name || 'Select vehicle type'}
                      </AppText>
                    </AppView>
                    <Icon
                      name={showTypePicker ? 'chevron.up' : 'chevron.down'}
                      size={18}
                      tone="icon-subtle"
                    />
                  </AppPressable>

                  {showTypePicker ? (
                    <AppView className="mt-2 rounded-2xl border border-divider bg-surface p-2 shadow-card-elevated">
                      {vehicleTypes.map((type) => (
                        <AppPressable
                          key={type.id}
                          onPress={() => {
                            setTypeId(type.id);
                            setCapacityKg(type.capacityKg);
                            setShowTypePicker(false);
                          }}
                          className={`flex-row items-center justify-between rounded-xl px-3 py-2.5 ${
                            typeId === type.id ? 'bg-brand-soft' : 'active:bg-surface-muted'
                          }`}
                        >
                          <AppView row className="flex-1 items-center gap-3">
                            <VehicleImage
                              imageUrl={type.imageUrl}
                              type={type.code || type.name}
                              className="h-9 w-12"
                            />
                            <AppText
                              className={`text-label-sm ${
                                typeId === type.id
                                  ? 'font-bold text-brand-strong'
                                  : 'font-medium text-foreground'
                              }`}
                            >
                              {type.name}
                            </AppText>
                          </AppView>
                          <AppText className="text-label-xs text-muted">
                            {type.capacityKg == null ? '—' : `${type.capacityKg} kg`}
                          </AppText>
                        </AppPressable>
                      ))}
                    </AppView>
                  ) : null}
                </AppView>
              )}

              {/* Registration number + PR #31 Instant RC Lookup */}
              <AppView className="gap-3">
                <TextField
                  variant="outlined"
                  label="Registration number"
                  required
                  value={plateLocked && saved ? saved.plateNumber : plateNumber}
                  onChangeText={(text) => {
                    setPlateNumber(text.toUpperCase());
                    setRcLookupError(undefined);
                  }}
                  editable={!plateLocked}
                  placeholder="e.g. MH 01 XX 1234"
                  autoCapitalize="characters"
                  returnKeyType="next"
                  submitBehavior="submit"
                  error={
                    missing.includes('plate') && cleanPlate.length < 6 && !plateLocked
                      ? 'Enter the number as printed on the RC'
                      : undefined
                  }
                  hint={
                    plateLocked
                      ? 'The number cannot be changed. To use another vehicle, contact support.'
                      : undefined
                  }
                  leading={<Icon name="tag.fill" size={18} tone="icon-subtle" />}
                  inputClassName="text-label-md"
                />

                {plateLocked ? null : (
                  <>
                    <AppView className="gap-2.5 rounded-2xl border border-brand-border bg-brand-soft/60 p-3.5">
                      <AppView row className="items-center gap-2">
                        <Icon name="checkmark.shield.fill" size={18} tone="brand" />
                        <AppText className="flex-1 text-label-sm font-extrabold text-foreground">
                          Instant RC verification (recommended)
                        </AppText>
                      </AppView>
                      <AppText className="text-paragraph-xs text-muted">
                        Auto-fills make, model, fuel type (including Electric), insurance & PUC
                        directly from RTO records.
                      </AppText>

                      <AppPressable
                        onPress={() => {
                          setRcConsent((v) => !v);
                          setRcLookupError(undefined);
                        }}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: rcConsent }}
                        className="flex-row items-start gap-2.5 rounded-xl border border-divider bg-surface p-2.5"
                      >
                        <AppView
                          className={cn(
                            'mt-0.5 size-5 items-center justify-center rounded-md border-2',
                            rcConsent ? 'border-brand bg-brand' : 'border-border-strong',
                          )}
                        >
                          {rcConsent ? (
                            <Icon name="checkmark" size={13} tone="brand-foreground" />
                          ) : null}
                        </AppView>
                        <AppText className="flex-1 text-paragraph-xs text-foreground-secondary">
                          {t('kyc.consentLabel')}
                        </AppText>
                      </AppPressable>

                      <Button
                        variant="brand"
                        size="sm"
                        label={lookingUpRc ? 'Checking RTO records…' : t('kyc.rcLookupAction')}
                        loading={lookingUpRc}
                        disabled={lookingUpRc || cleanPlate.length < 6}
                        onPress={() => void handleRcLookup()}
                      />

                      {rcLookupError ? (
                        <AppText className="text-label-xs font-medium text-danger">
                          {rcLookupError}
                        </AppText>
                      ) : null}

                      {activeRcLookup ? (
                        <AppView
                          className={cn(
                            'gap-1.5 rounded-xl border p-3',
                            activeRcLookup.decision === 'OK'
                              ? 'border-success/35 bg-success-soft'
                              : activeRcLookup.decision === 'MANUAL_REVIEW'
                                ? 'border-warning/35 bg-warning-soft'
                                : 'border-danger-border bg-danger-soft',
                          )}
                        >
                          <AppView row className="items-center gap-2">
                            <Icon
                              name={
                                activeRcLookup.decision === 'OK'
                                  ? 'checkmark.seal.fill'
                                  : activeRcLookup.decision === 'MANUAL_REVIEW'
                                    ? 'clock'
                                    : 'exclamationmark.circle.fill'
                              }
                              size={17}
                              tone={
                                activeRcLookup.decision === 'OK'
                                  ? 'success'
                                  : activeRcLookup.decision === 'MANUAL_REVIEW'
                                    ? 'warning'
                                    : 'danger'
                              }
                            />
                            <AppText
                              className={cn(
                                'flex-1 text-label-sm font-extrabold',
                                activeRcLookup.decision === 'OK'
                                  ? 'text-success'
                                  : activeRcLookup.decision === 'MANUAL_REVIEW'
                                    ? 'text-warning'
                                    : 'text-danger',
                              )}
                            >
                              {activeRcLookup.decision === 'OK'
                                ? `RC verified · ${activeRcLookup.registration_number}`
                                : activeRcLookup.decision === 'MANUAL_REVIEW'
                                  ? 'RC fetched · team will review details'
                                  : 'Vehicle cannot be registered'}
                            </AppText>
                          </AppView>
                          {activeRcLookup.make || activeRcLookup.model ? (
                            <AppText className="text-label-xs font-semibold text-foreground">
                              Vehicle:{' '}
                              {[activeRcLookup.make, activeRcLookup.model]
                                .filter(Boolean)
                                .join(' ')}
                            </AppText>
                          ) : null}
                          {activeRcLookup.fuel_type || activeRcLookup.fuel_raw ? (
                            <AppText className="text-label-xs text-foreground-secondary">
                              Fuel: {activeRcLookup.fuel_type ?? activeRcLookup.fuel_raw}
                              {activeRcLookup.fuel_type === 'ELECTRIC' ? ' (no PUC required)' : ''}
                            </AppText>
                          ) : null}
                          {activeRcLookup.owner_name ? (
                            <AppText className="text-label-xs text-foreground-secondary">
                              RC Owner: {activeRcLookup.owner_name}
                            </AppText>
                          ) : null}
                          {activeRcLookup.insurance.valid_till ? (
                            <AppText className="text-label-xs text-foreground-secondary">
                              Insurance valid till:{' '}
                              {toFormDate(activeRcLookup.insurance.valid_till)}
                            </AppText>
                          ) : null}
                          {activeRcLookup.fuel_type !== 'ELECTRIC' &&
                          activeRcLookup.puc.valid_till ? (
                            <AppText className="text-label-xs text-foreground-secondary">
                              PUC valid till: {toFormDate(activeRcLookup.puc.valid_till)}
                            </AppText>
                          ) : null}
                          {activeRcLookup.problems.map((prob) => (
                            <AppText key={prob.code} className="text-paragraph-xs text-danger">
                              • {prob.message}
                            </AppText>
                          ))}
                        </AppView>
                      ) : null}
                    </AppView>

                    <AppView row className="items-center gap-3 rounded-2xl bg-surface p-3">
                      <AppImage
                        source={PLATE_SAMPLE}
                        contentFit="contain"
                        transition={0}
                        accessibilityLabel="Sample number plate reading MH 01 XX 1234"
                        style={{ width: 104, aspectRatio: 2 }}
                      />
                      <AppText className="flex-1 text-paragraph-xs text-muted">
                        Type it as it is on your plate or RC. Spaces are fine.
                      </AppText>
                    </AppView>
                  </>
                )}
              </AppView>

              {asksFuel ? (
                <AppView row className="gap-3">
                  <AppView className="flex-1">
                    <TextField
                      variant="outlined"
                      label="Make"
                      required={!rcLookupAccepted}
                      value={make}
                      onChangeText={(text) => setMake(text.slice(0, 100))}
                      placeholder="e.g. Tata"
                      autoCapitalize="words"
                      error={
                        missing.includes('make') && !make.trim() && !rcLookupAccepted
                          ? 'Required'
                          : undefined
                      }
                    />
                  </AppView>
                  <AppView className="flex-1">
                    <TextField
                      variant="outlined"
                      label="Model"
                      required={!rcLookupAccepted}
                      value={model}
                      onChangeText={(text) => setModel(text.slice(0, 100))}
                      placeholder="e.g. Ace Gold"
                      autoCapitalize="words"
                      error={
                        missing.includes('model') && !model.trim() && !rcLookupAccepted
                          ? 'Required'
                          : undefined
                      }
                    />
                  </AppView>
                </AppView>
              ) : null}

              {asksFuel ? (
                <AppView className="gap-2">
                  <AppText className="text-label-sm font-semibold text-foreground">
                    Fuel type{' '}
                    {!rcLookupAccepted ? <AppText className="text-brand">*</AppText> : null}
                  </AppText>
                  <AppView row className="flex-wrap gap-2" accessibilityRole="radiogroup">
                    {FUEL_OPTIONS.map((option) => (
                      <ChoiceChip
                        key={option.value}
                        label={option.label}
                        selected={fuelType === option.value}
                        accessibilityRole="radio"
                        onPress={() => {
                          setFuelChoice(option.value);
                          setMissing((m) => m.filter((key) => key !== 'fuel'));
                        }}
                      />
                    ))}
                  </AppView>
                  <AppText
                    className={cn(
                      'text-label-xs',
                      missing.includes('fuel') && !fuelType ? 'text-error' : 'text-muted',
                    )}
                  >
                    {missing.includes('fuel') && !fuelType
                      ? 'Choose what fuel the vehicle runs on.'
                      : fuelType === 'ELECTRIC' && confirmedElectric
                        ? 'Electric vehicle confirmed by RTO — no pollution certificate (PUC) required.'
                        : fuelType === 'ELECTRIC'
                          ? 'Electric typed manually still requires a pollution certificate (PUC) until confirmed by RTO or RYNO.'
                          : 'As written on your RC.'}
                  </AppText>
                </AppView>
              ) : null}
            </FormSection>

            {asksOwner ? (
              <FormSection step={2} title="Who owns it?">
                <AppView className="gap-2.5">
                  <OwnerOption
                    icon="person.fill"
                    title="I own it"
                    detail="The RC is in my name"
                    selected={ownedBy === 'self'}
                    onPress={() => setOwnedBy('self')}
                  />
                  <OwnerOption
                    icon="building.2"
                    title="Someone else"
                    detail="Family, a friend or a business"
                    selected={ownedBy === 'other'}
                    onPress={() => setOwnedBy('other')}
                  />
                </AppView>
                {ownedByOther ? (
                  <>
                    <AppText className="text-label-xs text-muted">
                      After saving, you will need a signed letter (NOC) from the owner and a code
                      sent to their phone.
                    </AppText>
                    <AppView row className="gap-2">
                      {[
                        { value: 'INDIVIDUAL', label: 'A person' },
                        { value: 'BUSINESS', label: 'A business' },
                      ].map((option) => (
                        <ChoiceChip
                          key={option.value}
                          label={option.label}
                          selected={ownerKind === option.value}
                          accessibilityRole="radio"
                          onPress={() => setOwnerKind(option.value)}
                        />
                      ))}
                    </AppView>
                    <TextField
                      variant="outlined"
                      label={ownerKind === 'BUSINESS' ? 'Business name' : "Owner's full name"}
                      required
                      value={ownerName}
                      onChangeText={setOwnerName}
                      maxLength={ownerKind === 'BUSINESS' ? 200 : 100}
                    />
                    <TextField
                      variant="outlined"
                      label="Owner's mobile number"
                      required
                      value={vehicleOwnerPhone}
                      onChangeText={(text) => setVehicleOwnerPhone(normalizePhoneInput(text))}
                      keyboardType="phone-pad"
                      placeholder="10-digit number"
                      hint="The code is sent to this number."
                    />
                  </>
                ) : null}
              </FormSection>
            ) : null}

            {isFleetOwner ? (
              <AppView>
                <AppText className="mb-2 text-label-sm font-semibold text-foreground-secondary">
                  Vehicle capacity
                </AppText>
                <AppPressable
                  onPress={() => {
                    KeyboardController.dismiss();
                    setShowCapacityPicker((prev) => !prev);
                  }}
                  className="flex-row items-center justify-between rounded-2xl border border-divider bg-surface px-4 py-3.5 shadow-card-subtle active:bg-surface-muted"
                >
                  <AppView row className="items-center gap-3">
                    <Icon name="scalemass" size={20} tone="icon-subtle" />
                    <AppText className="text-label-md font-semibold text-foreground">
                      {capacityKg ? `${capacityKg} kg` : 'Select capacity'}
                    </AppText>
                  </AppView>
                  <Icon
                    name={showCapacityPicker ? 'chevron.up' : 'chevron.down'}
                    size={18}
                    tone="icon-subtle"
                  />
                </AppPressable>

                {showCapacityPicker ? (
                  <AppView className="mt-2 rounded-2xl border border-divider bg-surface p-2 shadow-card-elevated">
                    {capacityOptions.map((cap) => (
                      <AppPressable
                        key={cap.value}
                        onPress={() => {
                          setCapacityKg(cap.value);
                          setShowCapacityPicker(false);
                        }}
                        className={`flex-row items-center justify-between rounded-xl px-3 py-2.5 ${
                          capacityKg === cap.value ? 'bg-brand-soft' : 'active:bg-surface-muted'
                        }`}
                      >
                        <AppText
                          className={`text-label-sm ${
                            capacityKg === cap.value
                              ? 'font-bold text-brand-strong'
                              : 'font-medium text-foreground'
                          }`}
                        >
                          {cap.label}
                        </AppText>
                        {capacityKg === cap.value ? (
                          <Icon name="checkmark" size={16} tone="brand" />
                        ) : null}
                      </AppPressable>
                    ))}
                  </AppView>
                ) : null}
              </AppView>
            ) : null}

            <FormSection
              step={asksOwner ? 3 : 2}
              title="Vehicle documents"
              subtitle={
                isFleetOwner
                  ? undefined
                  : 'Verified from RTO when available, or upload clear readable photos.'
              }
              right={
                isFleetOwner ? null : (
                  <AppText className="text-label-xs font-bold text-muted">
                    {docsAdded} of {requiredDocs.length} ready
                  </AppText>
                )
              }
            >
              {isFleetOwner ? (
                <AppText className="text-label-sm text-muted">
                  {rcLookupAccepted
                    ? 'RC details will be attached automatically on save. Any missing or expired papers can be uploaded next.'
                    : FLEET_VEHICLE_DOCUMENTS_ENABLED
                      ? 'Save the vehicle first, then upload its RC, insurance and pollution certificate from its page.'
                      : 'Fleet vehicle document and photo uploads are not yet available.'}
                </AppText>
              ) : (
                <AppView className="gap-4">
                  {/* RC */}
                  <DocCard
                    title="Registration certificate (RC)"
                    done={rcCoveredByLookup || Boolean(rc.uri && !manualRcBlocked)}
                  >
                    {rcCoveredByLookup ? (
                      <VerifiedRtoPill text="Verified automatically from RTO RC lookup — no photo needed." />
                    ) : (
                      <>
                        <PhotoUploadBox
                          label={t('ocr.frontSide')}
                          title="Add RC front photo"
                          photoUri={rc.uri}
                          onSelectPhoto={rc.pick}
                          onRetakePhoto={() => void rc.pickFrom('camera')}
                          onChooseGallery={() => void rc.pickFrom('library')}
                          illustration={RC_SAMPLE}
                          ocrStatus={rc.uri ? rcOcr.status : 'idle'}
                          ocrDetectedNumber={rcOcr.detectedNumber}
                          ocrEnteredNumber={rcOcr.enteredNumber}
                          ocrFieldLabel={rcOcr.fieldLabel}
                        />
                        <PhotoUploadBox
                          label={`${t('ocr.backSide')} (${t('common.optional')})`}
                          title="Add RC back photo"
                          hint="Include the back side if vehicle details are on the reverse"
                          photoUri={rcBack.uri}
                          onSelectPhoto={rcBack.pick}
                          onRetakePhoto={() => void rcBack.pickFrom('camera')}
                          onChooseGallery={() => void rcBack.pickFrom('library')}
                        />
                      </>
                    )}
                  </DocCard>

                  {/* Insurance */}
                  <DocCard
                    title="Insurance"
                    done={
                      insuranceCoveredByRc ||
                      Boolean(insurance.uri && toIsoDate(insuranceExpiry) && !manualInsBlocked)
                    }
                  >
                    {insuranceCoveredByRc ? (
                      <VerifiedRtoPill
                        text={`Insurance verified from RTO record (valid till ${toFormDate(activeRcLookup?.insurance.valid_till)}).`}
                      />
                    ) : (
                      <>
                        <PhotoUploadBox
                          title="Add insurance photo"
                          photoUri={insurance.uri}
                          onSelectPhoto={insurance.pick}
                          onRetakePhoto={() => void insurance.pickFrom('camera')}
                          onChooseGallery={() => void insurance.pickFrom('library')}
                          illustration={INSURANCE_ART}
                          ocrStatus={insurance.uri ? insOcr.status : 'idle'}
                          ocrDetectedNumber={insOcr.detectedNumber}
                          ocrEnteredNumber={insOcr.enteredNumber}
                          ocrFieldLabel={insOcr.fieldLabel}
                        />
                        <TextField
                          variant="outlined"
                          label="Valid until"
                          placeholder="DD/MM/YYYY"
                          value={insuranceExpiry}
                          onChangeText={(value) => setInsuranceExpiry(formatDateInput(value))}
                          keyboardType="number-pad"
                          maxLength={10}
                        />
                      </>
                    )}
                  </DocCard>

                  {/* PUC (skipped for ELECTRIC vehicles!) */}
                  {needsPuc ? (
                    <DocCard
                      title="Pollution certificate (PUC)"
                      done={
                        pucCoveredByRc ||
                        Boolean(puc.uri && toIsoDate(pucExpiry) && !manualPucBlocked)
                      }
                    >
                      {pucCoveredByRc ? (
                        <VerifiedRtoPill
                          text={`PUC verified from RTO record (valid till ${toFormDate(activeRcLookup?.puc.valid_till)}).`}
                        />
                      ) : (
                        <>
                          <PhotoUploadBox
                            title="Add PUC photo"
                            photoUri={puc.uri}
                            onSelectPhoto={puc.pick}
                            onRetakePhoto={() => void puc.pickFrom('camera')}
                            onChooseGallery={() => void puc.pickFrom('library')}
                            illustration={PUC_ART}
                            ocrStatus={puc.uri ? pucOcr.status : 'idle'}
                            ocrDetectedNumber={pucOcr.detectedNumber}
                            ocrEnteredNumber={pucOcr.enteredNumber}
                            ocrFieldLabel={pucOcr.fieldLabel}
                          />
                          <TextField
                            variant="outlined"
                            label="Valid until"
                            placeholder="DD/MM/YYYY"
                            value={pucExpiry}
                            onChangeText={(value) => setPucExpiry(formatDateInput(value))}
                            keyboardType="number-pad"
                            maxLength={10}
                          />
                        </>
                      )}
                    </DocCard>
                  ) : (
                    <VerifiedRtoPill text="Electric vehicle — no pollution certificate (PUC) required." />
                  )}

                  <AppText className="text-paragraph-xs text-muted">
                    Some vehicle types also need a fitness certificate or permit before approval.
                  </AppText>
                </AppView>
              )}
            </FormSection>
          </>
        )}
      </AppKeyboardAwareScrollView>

      {showVehicleForm ? (
        <StickyFooter
          label={saving ? 'Saving…' : 'Save vehicle'}
          onPress={() => void handleSave()}
          disabled={saving || rcLookupRefused || anyOcrBlocked}
          loading={saving}
        >
          {error ? (
            <AppText className="text-center text-label-sm font-medium text-error">{error}</AppText>
          ) : anyOcrBlocked ? (
            <AppText className="text-center text-label-xs font-semibold text-error">
              Retake or replace unreadable / mismatched document photos to continue.
            </AppText>
          ) : (
            <AppText className="text-center text-label-xs text-muted">
              {isFleetOwner
                ? FLEET_VEHICLE_DOCUMENTS_ENABLED
                  ? 'You can manage documents and assign a driver on the next screen.'
                  : 'Fleet documents are not yet available in the app.'
                : 'Your vehicle and documents go for verification when you save.'}
            </AppText>
          )}
        </StickyFooter>
      ) : null}

      <DriverChoiceSheet
        visible={showDriverChoice}
        vehicleLabel={newVehicle?.label ?? 'Your vehicle'}
        busy={assigningVehicleId != null}
        onDriveMyself={handleDriveMyself}
        onAddDriver={handleAddDriver}
        onLater={finishAfterSave}
      />

      {saved && !isFleetVehicle && editingDetails ? (
        <EditVehicleDetailsSheet
          visible
          plateNumber={saved.plateNumber}
          make={saved.makeName || null}
          model={saved.modelName || null}
          fuelType={saved.fuelType ?? null}
          color={saved.color ?? null}
          unconfirmedDetails={saved.unconfirmedDetails}
          submitting={updateVehicle.isPending}
          onSave={async (patch) => {
            await updateVehicle.mutateAsync({ vehicleId: saved.id, patch });
          }}
          onClose={() => setEditingDetails(false)}
        />
      ) : null}
    </SetupScreenLayout>
  );
}

function VerifiedRtoPill({ text }: { text: string }) {
  return (
    <AppView
      row
      className="items-center gap-2 rounded-2xl border border-success/30 bg-success-soft px-3.5 py-2.5"
    >
      <Icon name="checkmark.seal.fill" size={17} tone="success" />
      <AppText className="flex-1 text-paragraph-xs font-semibold text-success">{text}</AppText>
    </AppView>
  );
}

/** One numbered step of the form: a card with a heading. */
function FormSection({
  step,
  title,
  subtitle,
  right,
  children,
}: {
  step: number;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AppView className="gap-4 rounded-[24px] border border-divider bg-surface p-4 shadow-card-subtle">
      <AppView row className="items-start gap-3">
        <AppView className="size-7 items-center justify-center rounded-full bg-brand">
          <AppText className="text-label-sm font-extrabold text-brand-foreground">{step}</AppText>
        </AppView>
        <AppView className="flex-1 pt-0.5">
          <AppText
            accessibilityRole="header"
            className="text-label-md font-extrabold text-foreground"
          >
            {title}
          </AppText>
          {subtitle ? (
            <AppText className="mt-0.5 text-paragraph-xs text-muted">{subtitle}</AppText>
          ) : null}
        </AppView>
        {right ? <AppView className="pt-1">{right}</AppView> : null}
      </AppView>
      {children}
    </AppView>
  );
}

/** A choice card for who owns the vehicle. */
function OwnerOption({
  icon,
  title,
  detail,
  selected,
  onPress,
}: {
  icon: IconName;
  title: string;
  detail: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <AppPressable
      onPress={onPress}
      pressScale={0.98}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      className={cn(
        'flex-row items-center gap-3 rounded-2xl border p-3.5',
        selected ? 'border-brand bg-brand-soft' : 'border-divider bg-surface',
      )}
    >
      <AppView
        style={{ width: 40, height: 40, borderRadius: 20 }}
        className={cn('items-center justify-center', selected ? 'bg-brand' : 'bg-surface-muted')}
      >
        <Icon name={icon} size={18} tone={selected ? 'brand-foreground' : 'icon-subtle'} />
      </AppView>
      <AppView className="flex-1">
        <AppText className="text-label-md font-bold text-foreground">{title}</AppText>
        <AppText className="text-label-xs text-muted">{detail}</AppText>
      </AppView>
      <RadioIndicator selected={selected} />
    </AppPressable>
  );
}

/** One document: its name with a tick once the photo (and date, where asked) is in. */
function DocCard({
  title,
  done,
  children,
}: {
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <AppView className="gap-3">
      <AppView row className="items-center gap-2">
        <Icon
          name={done ? 'checkmark.circle.fill' : 'doc.text'}
          size={17}
          tone={done ? 'success' : 'icon-subtle'}
        />
        <AppText className="flex-1 text-label-sm font-bold text-foreground">{title}</AppText>
      </AppView>
      {children}
    </AppView>
  );
}

/** "today", "yesterday" or "28 Nov". */
function formatSentDate(iso: string): string {
  const sent = new Date(iso);
  if (Number.isNaN(sent.getTime())) return 'earlier';
  const days = Math.floor((Date.now() - sent.getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return sent.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
