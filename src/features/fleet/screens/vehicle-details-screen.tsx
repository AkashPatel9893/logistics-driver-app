import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  ScreenHeader,
  SectionLabel,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import { EditVehicleDetailsSheet } from '@/features/driver/components/edit-vehicle-details-sheet';
import { OtherVehiclePapers } from '@/features/driver/components/other-vehicle-papers';
import { VehicleImage } from '@/features/driver/components/vehicle-image';
import { VehicleDocumentSheet, type VehicleDocumentType } from '@/features/fleet/components';
import type { VehicleDocumentSubmission } from '@/features/fleet/components/vehicle-document-sheet';
import { SubmittedPhotos } from '@/features/registration/components';
import { useVehicleTypes } from '@/hooks/use-driver';
import {
  useAssignFleetDriver,
  useFleetCompany,
  useFleetDrivers,
  useFleetVehicles,
  useRemoveFleetDriver,
  useRemoveFleetVehicle,
  useSubmitFleetVehicleDocument,
  useUnassignFleetDriver,
  useUpdateFleetVehicle,
} from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage } from '@/lib/api/api-error';
import { fleetApi, type FleetVehicleDocumentResponse } from '@/lib/api/fleet';
import { documentSentMessage, isConfirmedElectric } from '@/lib/api/onboarding';
import { rejectionMessage } from '@/lib/api/rejection-reason';
import { Alert } from '@/lib/app-alert';
import { formatPhone, vehicleName } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

import { FLEET_VEHICLE_DOCUMENTS_ENABLED } from '../config';
import { joinedDrivers } from '../fleet-members';
import { shareFleetInvite } from '../share-invite';
import { verifyFirstMessage } from '../vehicle-attention';
import { DriverOptionsSheet, type DriverOption } from '../components/driver-options-sheet';
import { vehicleDocumentsReady } from '../types';

const DOCUMENT_ROWS = [
  { type: 'RC', key: 'rc', label: 'Vehicle RC', icon: 'doc.text.fill' },
  { type: 'INSURANCE', key: 'insurance', label: 'Insurance', icon: 'shield.fill' },
  { type: 'PUC', key: 'pollution', label: 'Pollution certificate', icon: 'leaf.fill' },
] as const;

function formatIsoDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parts = iso.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

function sourceBadgeLabel(source: string | null | undefined): string | null {
  switch (source?.toUpperCase()) {
    case 'PROVIDER':
      return 'RTO Verified';
    case 'DIGILOCKER':
      return 'DigiLocker';
    case 'MANUAL_ADMIN':
      return 'Reviewed by RYNO';
    default:
      return null;
  }
}

function rowStatusTone(
  verified: boolean,
  label: string | undefined,
  doc: FleetVehicleDocumentResponse | undefined,
): StatusTagTone {
  if (verified) return 'success';
  const status = doc?.verification_status;
  if (
    status === 'REJECTED' ||
    status === 'FAILED' ||
    status === 'RESUBMISSION_REQUIRED' ||
    status === 'EXPIRED' ||
    label === 'Rejected' ||
    label === 'Expired'
  ) {
    return 'danger';
  }
  if (!doc || label === 'Not uploaded' || label === '—') return 'neutral';
  return 'warning';
}

export function VehicleDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ vehicleId?: string }>();

  const { data: vehicles, isLoading, refetch: refetchVehicles } = useFleetVehicles();
  const { data: company, refetch: refetchCompany } = useFleetCompany();
  const { data: members = [], refetch: refetchMembers } = useFleetDrivers();
  const assignDriverMutation = useAssignFleetDriver();
  const unassignDriverMutation = useUnassignFleetDriver();
  const removeVehicleMutation = useRemoveFleetVehicle();
  const removeDriverMutation = useRemoveFleetDriver();
  const submitDocument = useSubmitFleetVehicleDocument();
  const updateVehicle = useUpdateFleetVehicle();
  const [documentToUpload, setDocumentToUpload] = useState<VehicleDocumentType | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);

  const vehicleId = params.vehicleId || vehicles?.[0]?.id;
  // A named vehicle is never swapped for another one: "Vehicle not found" is honest, a wrong one is not.
  const vehicle = params.vehicleId ? vehicles?.find((v) => v.id === vehicleId) : vehicles?.[0];
  // Fetch full VehicleDocumentResponse records (signed URLs, verification_source, rejection_reason, identifier_masked).
  const { data: docRecords = [], refetch: refetchPapers } = useQuery({
    queryKey: [...queryKeys.fleet.vehicles, vehicle?.id ?? '', 'document-records'],
    enabled: Boolean(vehicle?.id),
    queryFn: ({ signal }) => fleetApi.listVehicleDocuments(vehicle!.id, signal),
  });
  const docByType = new Map(docRecords.map((doc) => [doc.document_type, doc]));
  const papers = docRecords.map((doc) => ({
    type: doc.document_type,
    status: doc.verification_status,
    expiryDate: doc.expiry_date,
    identifierMasked: doc.identifier_masked,
    frontUrl: doc.front_url,
    backUrl: doc.back_url,
    verificationSource: doc.verification_source,
    rejectionReason: doc.rejection_reason,
  }));
  const { data: vehicleTypes = [], refetch: refetchVehicleTypes } = useVehicleTypes();
  const vehicleType = vehicleTypes.find((t) => t.code === vehicle?.vehicleTypeCode);

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        refetchVehicles({ throwOnError: true }),
        refetchCompany({ throwOnError: true }),
        refetchMembers({ throwOnError: true }),
        refetchVehicleTypes({ throwOnError: true }),
        ...(vehicle?.id ? [refetchPapers({ throwOnError: true })] : []),
      ]),
    );

  const [showDriverSheet, setShowDriverSheet] = useState(false);

  if (isLoading) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background p-6">
        <AppSpinner size="large" />
      </AppView>
    );
  }

  if (!vehicle) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background p-6">
        <AppText className="text-label-md text-muted">Vehicle not found</AppText>
        <Button label="Go back" className="mt-4" onPress={() => goBack(router)} />
      </AppView>
    );
  }

  const driver = vehicle.driver;
  const documentsReady = vehicleDocumentsReady(vehicle);
  const verifyFirst = verifyFirstMessage(vehicle);

  const handleSubmitDocument = async (submission: VehicleDocumentSubmission) => {
    try {
      const status = await submitDocument.mutateAsync({
        vehicleId: vehicle.id,
        input: {
          type: submission.type,
          fileUri: submission.photoUri,
          backFileUri: submission.backPhotoUri,
          expiryDate: submission.expiryDate,
          ...(submission.type === 'RC' ? { identifier: vehicle.plateNumber } : {}),
        },
      });
      setDocumentToUpload(null);
      const message = documentSentMessage(status);
      Alert.alert(message.title, message.body);
    } catch (err) {
      Alert.alert('Could not send the document', getErrorMessage(err));
    }
  };

  // Fitness and permits: sent the same way; the papers card closes its sheet on success.
  const handleSubmitOtherPaper = async (submission: VehicleDocumentSubmission) => {
    try {
      const status = await submitDocument.mutateAsync({
        vehicleId: vehicle.id,
        input: {
          type: submission.type,
          fileUri: submission.photoUri,
          backFileUri: submission.backPhotoUri,
          expiryDate: submission.expiryDate,
        },
      });
      const message = documentSentMessage(status);
      Alert.alert(message.title, message.body);
      return true;
    } catch (err) {
      Alert.alert('Could not send the document', getErrorMessage(err));
      return false;
    }
  };

  const run = async (action: () => Promise<unknown>, failure: string, done?: string) => {
    try {
      await action();
      if (done) Alert.alert(done);
    } catch (err) {
      Alert.alert(failure, getErrorMessage(err));
    }
  };

  /** Closes the sheet, asks first, then runs: every one of these takes a driver off the vehicle. */
  const confirm = (
    title: string,
    message: string,
    label: string,
    action: () => void,
    keep = 'Cancel',
  ) => {
    setShowDriverSheet(false);
    Alert.alert(title, message, [
      { text: keep, style: 'cancel' },
      { text: label, style: 'destructive', onPress: action },
    ]);
  };

  const assignSelf = () =>
    run(
      () =>
        assignDriverMutation.mutateAsync({
          vehicleId: vehicle.id,
          body: { is_owner_self: true },
        }),
      'Could not assign you',
      'You now drive this vehicle',
    );

  const handleSelfAssign = () => {
    setShowDriverSheet(false);
    const drivenByMe = vehicles?.find((v) => v.id !== vehicle.id && v.driver?.isOwnerSelf);
    const leaving = [
      driver ? `${driver.name} will no longer be on this vehicle.` : null,
      drivenByMe ? `You will stop driving ${drivenByMe.plateNumber}.` : null,
    ].filter(Boolean);
    if (leaving.length === 0) {
      void assignSelf();
      return;
    }
    Alert.alert('Drive this vehicle yourself?', leaving.join(' '), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Drive it', onPress: () => void assignSelf() },
    ]);
  };

  const unassign = (title: string, message: string, label: string) =>
    confirm(title, message, label, () => {
      void run(() => unassignDriverMutation.mutateAsync(vehicle.id), 'Could not unassign');
    });

  const removeDriver = (id: string, title: string, message: string, label: string, keep?: string) =>
    confirm(
      title,
      message,
      label,
      () => {
        void run(() => removeDriverMutation.mutateAsync(id), 'Could not remove the driver');
      },
      keep,
    );

  const handleDeleteVehicle = () => {
    // The backend refuses to remove the last vehicle while someone drives it: say so before asking.
    if (driver && (vehicles?.length ?? 0) <= 1) {
      const who = driver.isOwnerSelf ? 'you' : driver.name;
      Alert.alert(
        'Unassign the driver first',
        `This is your fleet's last vehicle and ${who} ${driver.isOwnerSelf ? 'drive' : 'drives'} it. Unassign ${driver.isOwnerSelf ? 'yourself' : 'them'} first, then remove the vehicle.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: driver.isOwnerSelf ? 'Unassign me' : 'Unassign driver',
            onPress: () => {
              void run(() => unassignDriverMutation.mutateAsync(vehicle.id), 'Could not unassign');
            },
          },
        ],
      );
      return;
    }
    Alert.alert(
      'Remove Vehicle',
      `Remove ${vehicle.model} (${vehicle.plateNumber}) from your fleet?${
        driver ? ` ${driver.isOwnerSelf ? 'You' : driver.name} will no longer be on it.` : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeVehicleMutation.mutateAsync(vehicle.id);
              goBack(router);
            } catch (err) {
              Alert.alert('Could not remove the vehicle', getErrorMessage(err));
            }
          },
        },
      ],
    );
  };

  const handleAddNewDriver = () => {
    setShowDriverSheet(false);
    router.push({ pathname: '/add-driver' as any, params: { vehicleId: vehicle.id } });
  };

  const driverOptions: DriverOption[] = [];
  if (!driver?.isOwnerSelf) {
    driverOptions.push({
      key: 'self',
      icon: 'steeringwheel',
      title: `Drive myself${company?.ownerName ? ` (${company.ownerName})` : ''}`,
      detail: 'You drive one vehicle at a time',
      onPress: handleSelfAssign,
    });
  }
  // Fleet drivers with no vehicle can be picked on the next screen: say so here.
  const freeDrivers = joinedDrivers(members).filter((m) => !m.vehicle);
  driverOptions.push({
    key: 'new',
    icon: 'person.badge.plus',
    title: driver ? 'Assign a different driver' : 'Add a driver',
    detail:
      freeDrivers.length === 0
        ? 'By name and mobile number'
        : freeDrivers.length === 1
          ? `Pick ${freeDrivers[0].name}, or add someone new`
          : `Pick one of your ${freeDrivers.length} drivers, or add someone new`,
    onPress: handleAddNewDriver,
  });
  if (driver?.isInvited && driver.inviteId) {
    const inviteId = driver.inviteId;
    driverOptions.push({
      key: 'share-invite',
      icon: 'square.and.arrow.up',
      title: 'Share invite',
      detail: 'Send them a message on WhatsApp or SMS',
      onPress: () => {
        setShowDriverSheet(false);
        shareFleetInvite({
          driverName: driver.name,
          phone: driver.phone,
          companyName: company?.companyName,
          plate: vehicle.plateNumber,
        });
      },
    });
    driverOptions.push({
      key: 'cancel-invite',
      icon: 'xmark',
      danger: true,
      title: 'Cancel invite',
      detail: 'They will not join your fleet',
      onPress: () =>
        removeDriver(
          inviteId,
          'Cancel this invite?',
          `${driver.name} will not join your fleet.`,
          'Cancel invite',
          'Keep invite',
        ),
    });
  } else if (driver?.isOwnerSelf) {
    driverOptions.push({
      key: 'stop',
      icon: 'xmark',
      danger: true,
      title: 'Stop driving this vehicle',
      detail: 'The vehicle will have no driver',
      onPress: () => unassign('Stop driving?', 'This vehicle will have no driver.', 'Stop driving'),
    });
  } else if (driver) {
    driverOptions.push(
      {
        key: 'unassign',
        icon: 'xmark',
        danger: true,
        title: 'Unassign from this vehicle',
        detail: 'They stay in your fleet',
        onPress: () =>
          unassign('Unassign driver?', `${driver.name} stays in your fleet.`, 'Unassign'),
      },
      {
        key: 'remove',
        icon: 'trash.fill',
        danger: true,
        title: 'Remove from fleet',
        detail: 'Takes them off your fleet and its vehicles',
        onPress: () =>
          removeDriver(
            driver.id,
            'Remove from fleet?',
            `${driver.name} will leave your fleet.`,
            'Remove',
          ),
      },
    );
  }

  const activeUploadDoc = documentToUpload ? docByType.get(documentToUpload) : null;
  const confirmedElectric = isConfirmedElectric(vehicle.fuelType, vehicle.unconfirmedDetails);
  const visibleDocRows = DOCUMENT_ROWS.filter((row) => !(row.type === 'PUC' && confirmedElectric));

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <ScreenHeader title="Vehicle Details" variant="surface" onBack={() => goBack(router)} />
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Vehicle Card */}
        <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
          <AppView row className="items-center gap-4">
            <AppView className="h-20 w-24 items-center justify-center overflow-hidden rounded-2xl border border-divider bg-surface-muted">
              <VehicleImage
                imageUrl={null}
                type={vehicle.vehicleTypeCode}
                className="h-full w-full"
              />
            </AppView>

            <AppView className="flex-1 justify-center">
              <AppText className="text-label-xs font-semibold text-muted">
                {vehicle.vehicleTypeName || 'Mini truck'}
              </AppText>

              <AppText className="text-label-lg font-black text-foreground">
                {vehicleName(vehicle.make, vehicle.model)}
              </AppText>

              <AppText className="mt-0.5 text-label-sm font-semibold text-muted">
                {[vehicle.plateNumber, vehicle.fuelType, vehicle.color].filter(Boolean).join(' · ')}
              </AppText>

              <AppView row className="mt-2 flex-wrap items-center gap-2">
                <AppView className="self-start rounded-md bg-surface-muted px-2.5 py-0.5">
                  <AppText className="text-label-xs font-bold text-foreground">
                    {vehicle.capacityKg} kg
                  </AppText>
                </AppView>
                {vehicle.unconfirmedDetails.length > 0 ? (
                  <StatusTag label="Unconfirmed details" tone="warning" />
                ) : null}
              </AppView>
            </AppView>
          </AppView>

          {vehicle.unconfirmedDetails.length > 0 ? (
            <AppText className="mt-3 text-paragraph-xs text-muted">
              {vehicle.fuelType === 'ELECTRIC' && vehicle.unconfirmedDetails.includes('fuel_type')
                ? 'Fuel type is unconfirmed — PUC remains required until RTO or RYNO confirms Electric.'
                : 'Some owner-entered vehicle details are awaiting RTO or RYNO confirmation.'}
            </AppText>
          ) : null}

          <AppView className="mt-3 border-t border-divider pt-3">
            <AppPressable
              onPress={() => setEditingDetails(true)}
              className="flex-row items-center justify-center gap-1.5 self-start rounded-xl bg-brand-soft px-3 py-1.5"
              accessibilityRole="button"
            >
              <Icon name="pencil" size={14} tone="brand" />
              <AppText className="text-label-xs font-bold text-brand">Edit details</AppText>
            </AppPressable>
          </AppView>
        </AppView>

        {/* Documents Section */}
        <AppView className="gap-2.5">
          <SectionLabel className="mb-0 px-1">Documents</SectionLabel>

          <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
            {visibleDocRows.map((row, index) => {
              const state = vehicle.documents?.[row.key];
              const docRecord = docByType.get(row.type);
              const verified = state?.verified === true;
              const statusTone = rowStatusTone(verified, state?.label, docRecord);
              const sourceLabel = sourceBadgeLabel(docRecord?.verification_source);
              const rejectionText = rejectionMessage(docRecord?.rejection_reason);
              const details = [
                docRecord?.identifier_masked,
                docRecord?.expiry_date
                  ? `Valid till ${formatIsoDate(docRecord.expiry_date)}`
                  : null,
              ].filter(Boolean);
              const thumbs = [docRecord?.front_url, docRecord?.back_url];

              return (
                <AppView
                  key={row.type}
                  className={`gap-3 p-4 ${
                    index < visibleDocRows.length - 1 ? 'border-b border-divider' : ''
                  }`}
                >
                  <AppView row className="items-start justify-between gap-3">
                    <AppView row className="flex-1 items-start gap-3">
                      <AppView className="h-10 w-10 items-center justify-center rounded-xl bg-surface-muted">
                        <Icon name={row.icon} size={18} tone="foreground" />
                      </AppView>
                      <AppView className="flex-1">
                        <AppText className="text-label-md font-bold text-foreground">
                          {row.label}
                        </AppText>
                        {details.length > 0 ? (
                          <AppText className="mt-0.5 text-label-xs text-muted">
                            {details.join(' · ')}
                          </AppText>
                        ) : null}
                        {sourceLabel ? (
                          <AppView className="mt-1.5">
                            <StatusTag
                              label={sourceLabel}
                              tone="brand"
                              icon="checkmark.seal.fill"
                            />
                          </AppView>
                        ) : null}
                      </AppView>
                    </AppView>
                    <AppView className="items-end gap-1.5">
                      <StatusTag label={state?.label || '—'} tone={statusTone} />
                      {FLEET_VEHICLE_DOCUMENTS_ENABLED && !verified ? (
                        <AppPressable
                          onPress={() => setDocumentToUpload(row.type)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <AppText className="text-label-sm font-bold text-brand">
                            {state?.label && state.label !== 'Not uploaded'
                              ? 'Upload again'
                              : 'Upload'}
                          </AppText>
                        </AppPressable>
                      ) : null}
                    </AppView>
                  </AppView>

                  {rejectionText && statusTone === 'danger' ? (
                    <AppView
                      row
                      className="items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2"
                    >
                      <Icon name="exclamationmark.circle.fill" size={15} tone="danger" />
                      <AppText className="flex-1 text-paragraph-xs font-medium text-danger">
                        {rejectionText}
                      </AppText>
                    </AppView>
                  ) : null}

                  {thumbs.some(Boolean) ? (
                    <SubmittedPhotos
                      uris={thumbs}
                      labels={
                        docRecord?.back_url ? [t('ocr.frontSide'), t('ocr.backSide')] : undefined
                      }
                      heading="Uploaded copy"
                    />
                  ) : null}
                </AppView>
              );
            })}
          </AppView>
        </AppView>

        <OtherVehiclePapers
          needFitness={vehicleType?.requiresFitness === true}
          needPermit={vehicleType?.requiresPermit === true}
          papers={papers}
          expectedPlate={vehicle.plateNumber}
          submitting={submitDocument.isPending}
          note="An admin checks it, usually within a day. Your driver can go online once every paper is verified."
          onSubmit={handleSubmitOtherPaper}
        />

        {/* Driver Section */}
        <AppView className="gap-2.5">
          <AppView row className="items-center justify-between px-1">
            <SectionLabel className="mb-0">Driver</SectionLabel>
            {driver ? (
              <AppPressable
                onPress={() => setShowDriverSheet(true)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppText className="text-label-sm font-bold text-brand">Change</AppText>
              </AppPressable>
            ) : null}
          </AppView>

          {!driver && !documentsReady ? (
            <AppView className="rounded-3xl border border-dashed border-border-strong bg-surface p-5 shadow-card-subtle">
              <AppView row className="items-center gap-4">
                <AppView className="h-14 w-14 items-center justify-center rounded-full bg-warning-soft">
                  <Icon name="lock.fill" size={22} tone="warning" />
                </AppView>
                <AppView className="flex-1">
                  <AppText className="text-label-lg font-black text-foreground">
                    {verifyFirst.title}
                  </AppText>
                  <AppText className="mt-0.5 text-label-sm text-muted">{verifyFirst.body}</AppText>
                </AppView>
              </AppView>
            </AppView>
          ) : null}

          {!driver && documentsReady ? (
            <AppView className="rounded-3xl border border-dashed border-brand-border bg-surface p-5 shadow-card-subtle">
              <AppView row className="items-center gap-4">
                <AppView className="h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
                  <Icon name="person.badge.plus" size={24} tone="brand" />
                </AppView>
                <AppView className="flex-1">
                  <AppText className="text-label-lg font-black text-foreground">
                    No driver yet
                  </AppText>
                  <AppText className="mt-0.5 text-label-sm text-muted">
                    Add a driver, or drive this vehicle yourself.
                  </AppText>
                </AppView>
              </AppView>
              <Button
                variant="brand"
                label="Add driver"
                className="mt-4"
                onPress={() => setShowDriverSheet(true)}
              />
            </AppView>
          ) : driver ? (
            <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
              <AppView row className="items-center gap-4">
                <AppView className="h-14 w-14 items-center justify-center rounded-full border-2 border-brand-border bg-brand-soft">
                  <AppText className="text-heading-xs font-black text-brand">
                    {driver?.name ? driver.name.slice(0, 1).toUpperCase() : 'D'}
                  </AppText>
                </AppView>

                <AppView className="flex-1">
                  <AppView row className="flex-wrap items-center gap-2">
                    <AppText className="text-label-lg font-black text-foreground">
                      {driver?.name}
                    </AppText>
                    {driver?.isInvited ? (
                      <StatusTag label="Invited · Not joined" tone="warning" />
                    ) : null}
                    {driver?.isOwnerSelf ? <StatusTag label="Owner (You)" tone="brand" /> : null}
                  </AppView>

                  <AppView row className="mt-1 items-center gap-2">
                    {driver?.rating != null ? (
                      <StatusTag
                        label={Number(driver.rating).toFixed(1)}
                        tone="warning"
                        icon="star.fill"
                      />
                    ) : null}

                    {driver?.phone ? (
                      <AppText className="text-label-sm font-medium text-muted">
                        {formatPhone(driver.phone)}
                      </AppText>
                    ) : null}
                  </AppView>
                </AppView>

                <AppPressable
                  onPress={() => setShowDriverSheet(true)}
                  className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted"
                >
                  <Icon name="chevron.right" size={16} tone="icon-subtle" />
                </AppPressable>
              </AppView>
            </AppView>
          ) : null}
        </AppView>

        {documentToUpload ? (
          <VehicleDocumentSheet
            key={documentToUpload}
            visible
            type={documentToUpload}
            title={DOCUMENT_ROWS.find((row) => row.type === documentToUpload)?.label ?? 'Document'}
            expectedPlate={vehicle.plateNumber}
            existingDocument={
              activeUploadDoc
                ? {
                    status: activeUploadDoc.verification_status,
                    rejectionReason: activeUploadDoc.rejection_reason,
                    verificationSource: activeUploadDoc.verification_source,
                    identifierMasked: activeUploadDoc.identifier_masked,
                    expiryDate: activeUploadDoc.expiry_date,
                    frontUrl: activeUploadDoc.front_url,
                    backUrl: activeUploadDoc.back_url,
                  }
                : null
            }
            submitting={submitDocument.isPending}
            onSubmit={handleSubmitDocument}
            onClose={() => setDocumentToUpload(null)}
          />
        ) : null}

        <DriverOptionsSheet
          visible={showDriverSheet}
          title={`${driver ? 'Driver of' : 'Add a driver to'} ${vehicle.plateNumber}`}
          options={driverOptions}
          busy={assignDriverMutation.isPending}
          onClose={() => setShowDriverSheet(false)}
        />

        {editingDetails ? (
          <EditVehicleDetailsSheet
            visible
            plateNumber={vehicle.plateNumber}
            make={vehicle.make || null}
            model={
              vehicle.modelName ?? (vehicle.missingDetails.includes('model') ? null : vehicle.model)
            }
            fuelType={vehicle.fuelType ?? null}
            color={vehicle.color ?? null}
            unconfirmedDetails={vehicle.unconfirmedDetails}
            submitting={updateVehicle.isPending}
            onSave={async (patch) => {
              await updateVehicle.mutateAsync({ vehicleId: vehicle.id, patch });
            }}
            onClose={() => setEditingDetails(false)}
          />
        ) : null}

        {/* Remove vehicle button */}
        <AppView className="mt-4 border-t border-divider pt-4">
          <Button
            variant="destructive-soft"
            size="md"
            label="Remove Vehicle from Fleet"
            leftIcon={<Icon name="trash.fill" size={16} tone="danger" />}
            onPress={handleDeleteVehicle}
          />
        </AppView>
      </AppScrollView>
    </AppView>
  );
}
