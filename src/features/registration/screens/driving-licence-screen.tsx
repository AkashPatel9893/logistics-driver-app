import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppText,
  AppView,
  Button,
  Icon,
  TextField,
} from '@/components/ui';
import { useAuthStore } from '@/features/auth/use-auth-store';
import { PhotoUploadBox } from '@/features/driver/components/photo-upload-box';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';
import { useLocalPhoto } from '@/features/driver/hooks/use-local-photo';
import { useDriverProfile } from '@/hooks/use-driver';
import { ApiError, getErrorMessage } from '@/lib/api/api-error';
import { formatDateInput, toIsoDate, type DlLookupResponse } from '@/lib/api/onboarding';
import { cn } from '@/lib/cn';
import {
  evaluateOcrGate,
  isOcrBlocking,
  scanDocumentPhoto,
  type OcrScanResult,
} from '@/lib/document-ocr';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';

import {
  DocumentPreview,
  DocumentStatusNote,
  LicencePhotoCard,
  StickyFooter,
  SubmittedPhotos,
  TipsCard,
} from '../components';
import { markSubmitted, readSubmittedPhoto, useDraftText } from '../drafts';
import { goToNextStep } from '../next-step';
import { documentState, findDocument } from '../registration-steps';
import {
  useDriverDocuments,
  useLookupDrivingLicence,
  useSubmitDriverDocument,
} from '../use-registration';

function isoToDisplayDate(value: string | null | undefined): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('/');
  return value;
}

export function DrivingLicenceScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { data: docs } = useDriverDocuments();
  const { data: profile } = useDriverProfile();
  const authUser = useAuthStore((s) => s.user);
  const current = findDocument(docs, 'DRIVING_LICENCE');
  const state = documentState(current?.status);
  // Verified: view only. Under review / rejected: shows what was sent, to update.
  // Opened from My documents to replace it: unlocked, and returns there after saving.
  const { update } = useLocalSearchParams<{ update?: string }>();
  const locked = state === 'verified' && !update;
  const submit = useSubmitDriverDocument();
  const dlLookup = useLookupDrivingLicence();

  // Kept on the phone until submitted, so closing the app mid-step loses nothing.
  const front = useLocalPhoto('licence.front', { allowLibrary: true });
  const back = useLocalPhoto('licence.back', { allowLibrary: true });
  const [number, setNumber] = useDraftText('licence.number');
  const [expiry, setExpiry] = useDraftText('licence.expiry');
  const profileDobDisplay = isoToDisplayDate(profile?.dob ?? authUser?.dob);
  const [dobDraft, setDobDraft] = useState<string | null>(null);
  const dobInput = dobDraft ?? profileDobDisplay;
  const [error, setError] = useState<string>();

  // Instant DL Lookup state
  const [consent, setConsent] = useState(false);
  const [lookupResult, setLookupResult] = useState<DlLookupResponse | null>(null);
  const [lookupError, setLookupError] = useState<string>();
  const [showManualUpload, setShowManualUpload] = useState(() => Boolean(front.uri));

  // Strict on-device OCR clean-image gate for manual front photo
  const [scanEntry, setScanEntry] = useState<{ uri: string; result: OcrScanResult } | null>(null);
  const [showSample, setShowSample] = useState(false);
  const autoFilled = useRef({ number: '', expiry: '' });

  useEffect(() => {
    const uri = front.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, 'DRIVING_LICENCE').then((found) => {
      if (!active) return;
      setScanEntry({ uri, result: found });
      const free = (value: string, auto: string) => !value || value === auto;
      if (found.detectedNumber && free(number, autoFilled.current.number)) {
        setNumber(found.detectedNumber);
        autoFilled.current.number = found.detectedNumber;
      }
      if (found.expiryDate && free(expiry, autoFilled.current.expiry)) {
        setExpiry(found.expiryDate);
        autoFilled.current.expiry = found.expiryDate;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front.uri]);

  const scanResult = front.uri && scanEntry?.uri === front.uri ? scanEntry.result : null;
  const scanning = Boolean(front.uri) && scanResult === null;

  const ocrEval = evaluateOcrGate('DRIVING_LICENCE', scanResult, scanning, number);
  const ocrBlocked = !front.uri || isOcrBlocking(ocrEval.status);

  const expiryIso = toIsoDate(expiry);
  const dobIso = toIsoDate(dobInput);
  const cleanNumber = number.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const numberValid = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{7,16}$/.test(cleanNumber);
  const canSubmitManual = Boolean(front.uri && numberValid && expiryIso && !ocrBlocked);

  const finishStep = () => {
    markSubmitted('licence.');
    if (update) goBack(router);
    else void goToNextStep(router, queryClient, 'licence');
  };

  const handleInstantLookup = async () => {
    if (dlLookup.isPending) return;
    if (!numberValid) {
      setLookupError('Enter your valid driving licence number (e.g. KA0520190012345).');
      return;
    }
    if (!dobIso) {
      setLookupError('Enter your date of birth as DD/MM/YYYY (matching your profile).');
      return;
    }
    if (!consent) {
      setLookupError('Tick the consent box above to verify your driving licence.');
      return;
    }
    KeyboardController.dismiss();
    setLookupError(undefined);
    setError(undefined);
    try {
      const res = await dlLookup.mutateAsync({
        dl_number: cleanNumber,
        dob: dobIso,
        consent: true,
      });
      setLookupResult(res);
      const bestValidity = res.transport_validity_to ?? res.non_transport_validity_to;
      if (bestValidity && !expiry) setExpiry(isoToDisplayDate(bestValidity));
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setLookupError(getErrorMessage(err));
      if (
        apiErr?.status === 503 ||
        apiErr?.status === 429 ||
        apiErr?.code === 'KYC_PROVIDER_UNAVAILABLE' ||
        apiErr?.code === 'KYC_LOOKUP_LIMIT_REACHED'
      ) {
        setShowManualUpload(true);
      }
    }
  };

  const handleSubmitManual = () => {
    if (submit.isPending || !canSubmitManual) return;
    if (!expiryIso) return setError('Enter the validity date as DD/MM/YYYY.');
    if (Date.parse(expiryIso) < Date.now()) return setError('This driving licence has expired.');
    KeyboardController.dismiss();
    setError(undefined);
    submit.mutate(
      {
        type: 'DRIVING_LICENCE',
        identifier: cleanNumber,
        expiryDate: expiryIso,
        fileUri: front.uri!,
        ...(back.uri ? { backFileUri: back.uri } : {}),
      },
      {
        onSuccess: finishStep,
        onError: (e) => setError(getErrorMessage(e)),
      },
    );
  };

  const lockedPhotos = [
    current?.frontUrl ?? front.uri ?? readSubmittedPhoto('licence.front'),
    current?.backUrl ?? back.uri ?? readSubmittedPhoto('licence.back'),
  ];
  const lookupSettled =
    lookupResult?.decision === 'OK' || lookupResult?.decision === 'MANUAL_REVIEW';

  return (
    <SetupScreenLayout
      title="Driving Licence"
      subtitle="Verify instantly with transport records, or upload clear card photos."
    >
      <AppKeyboardAwareScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-4">
        <DocumentStatusNote
          state={state}
          replacing={!locked}
          masked={current?.identifierMasked}
          expiry={current?.expiryDate}
          reason={current?.rejectionReason}
        />

        {locked ? (
          lockedPhotos.some(Boolean) ? (
            <SubmittedPhotos
              uris={lockedPhotos}
              labels={lockedPhotos[1] ? [t('ocr.frontSide'), t('ocr.backSide')] : undefined}
            />
          ) : current?.verificationSource === 'PROVIDER' ? (
            <AppView
              row
              className="items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4"
            >
              <Icon name="checkmark.seal.fill" size={22} color="#059669" />
              <AppView className="flex-1">
                <AppText className="text-[14px] font-extrabold text-emerald-700 dark:text-emerald-400">
                  Verified with transport records
                </AppText>
                <AppText className="mt-0.5 text-[12px] text-emerald-700/80 dark:text-emerald-300">
                  Your driving licence was verified electronically. No photo is required.
                </AppText>
              </AppView>
            </AppView>
          ) : null
        ) : (
          <>
            {/* Instant DL Verification (PR #31 Easebuzz DL Lookup) */}
            <AppView className="gap-3.5 rounded-[24px] border border-brand/30 bg-card p-4 shadow-sm">
              <AppView row className="items-start gap-3">
                <AppView className="size-11 items-center justify-center rounded-2xl bg-brand/10">
                  <Icon name="checkmark.shield.fill" size={22} tone="brand" />
                </AppView>
                <AppView className="flex-1">
                  <AppText className="text-[16px] font-extrabold text-foreground">
                    Instant Driving Licence check
                  </AppText>
                  <AppText className="mt-0.5 text-[12px] leading-[18px] text-muted">
                    Verify in seconds from government transport records — no photo needed.
                  </AppText>
                </AppView>
              </AppView>

              <TextField
                variant="outlined"
                label="Driving licence number"
                required
                value={number}
                onChangeText={(text) => {
                  setNumber(
                    text
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 20),
                  );
                  setLookupError(undefined);
                }}
                placeholder="KA0520190012345"
                autoCapitalize="characters"
                autoCorrect={false}
                hint="Printed after 'DL No'. Letters and numbers only."
              />

              <TextField
                variant="outlined"
                label="Date of birth (as on profile)"
                required
                value={dobInput}
                onChangeText={(v) => {
                  setDobDraft(formatDateInput(v));
                  setLookupError(undefined);
                }}
                placeholder="DD/MM/YYYY"
                keyboardType="number-pad"
                maxLength={10}
                hint="Must match your RYNO profile date of birth"
              />

              {lookupResult ? (
                <AppView
                  className={cn(
                    'gap-2 rounded-2xl border p-3.5',
                    lookupResult.decision === 'OK'
                      ? 'border-emerald-500/35 bg-emerald-500/10'
                      : lookupResult.decision === 'MANUAL_REVIEW'
                        ? 'border-amber-500/35 bg-amber-500/10'
                        : 'border-red-500/35 bg-red-500/10',
                  )}
                >
                  <AppView row className="items-center gap-2">
                    <Icon
                      name={
                        lookupResult.decision === 'OK'
                          ? 'checkmark.seal.fill'
                          : lookupResult.decision === 'MANUAL_REVIEW'
                            ? 'clock'
                            : 'exclamationmark.circle.fill'
                      }
                      size={18}
                      color={
                        lookupResult.decision === 'OK'
                          ? '#059669'
                          : lookupResult.decision === 'MANUAL_REVIEW'
                            ? '#d97706'
                            : '#dc2626'
                      }
                    />
                    <AppText
                      className={cn(
                        'flex-1 text-[14px] font-extrabold',
                        lookupResult.decision === 'OK'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : lookupResult.decision === 'MANUAL_REVIEW'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400',
                      )}
                    >
                      {lookupResult.decision === 'OK'
                        ? 'Driving licence verified'
                        : lookupResult.decision === 'MANUAL_REVIEW'
                          ? 'Sent for team review'
                          : 'Driving licence could not be accepted'}
                    </AppText>
                  </AppView>
                  {lookupResult.name ? (
                    <AppText className="text-[13px] font-semibold text-foreground">
                      Holder: {lookupResult.name}
                    </AppText>
                  ) : null}
                  {lookupResult.vehicle_classes.length > 0 ? (
                    <AppText className="text-[12px] text-foreground-secondary">
                      Classes: {lookupResult.vehicle_classes.map((c) => c.vehicle_class).join(', ')}
                    </AppText>
                  ) : null}
                  {lookupResult.transport_validity_to || lookupResult.non_transport_validity_to ? (
                    <AppText className="text-[12px] text-foreground-secondary">
                      Valid till:{' '}
                      {isoToDisplayDate(
                        lookupResult.transport_validity_to ??
                          lookupResult.non_transport_validity_to,
                      )}
                    </AppText>
                  ) : null}
                  {lookupResult.problems.map((prob) => (
                    <AppText
                      key={prob.code}
                      className="text-[12px] leading-[17px] text-red-700 dark:text-red-300"
                    >
                      • {prob.message}
                    </AppText>
                  ))}
                  {lookupSettled ? (
                    <Button
                      variant="brand"
                      size="md"
                      label={t('common.continue')}
                      onPress={finishStep}
                      className="mt-1"
                    />
                  ) : null}
                </AppView>
              ) : null}

              {!lookupSettled ? (
                <>
                  <AppPressable
                    onPress={() => {
                      setConsent((v) => !v);
                      setLookupError(undefined);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: consent }}
                    className="flex-row items-start gap-3 rounded-2xl border border-border bg-surface p-3"
                  >
                    <AppView
                      className={cn(
                        'mt-0.5 size-5 items-center justify-center rounded-md border-2',
                        consent ? 'border-brand bg-brand' : 'border-border-strong',
                      )}
                    >
                      {consent ? <Icon name="checkmark" size={13} tone="brand-foreground" /> : null}
                    </AppView>
                    <AppText className="flex-1 text-[12px] leading-[18px] text-foreground-secondary">
                      {t('kyc.consentLabel')}
                    </AppText>
                  </AppPressable>

                  {lookupError ? (
                    <AppView
                      row
                      className="items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 p-3"
                    >
                      <Icon name="exclamationmark.circle.fill" size={16} color="#dc2626" />
                      <AppText className="flex-1 text-[12px] leading-[17px] text-red-700 dark:text-red-400">
                        {lookupError}
                      </AppText>
                    </AppView>
                  ) : null}

                  <Button
                    variant="brand"
                    size="md"
                    label={dlLookup.isPending ? 'Verifying licence…' : t('kyc.dlLookupAction')}
                    loading={dlLookup.isPending}
                    disabled={dlLookup.isPending || submit.isPending}
                    onPress={() => void handleInstantLookup()}
                  />
                </>
              ) : null}
            </AppView>

            {/* Manual DL photo upload fallback */}
            {!lookupSettled ? (
              <>
                <AppPressable
                  onPress={() => setShowManualUpload((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showManualUpload }}
                  className="flex-row items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3"
                >
                  <AppText className="text-[13px] font-bold text-foreground">
                    Or upload driving licence photos manually
                  </AppText>
                  <Icon
                    name={showManualUpload ? 'chevron.up' : 'chevron.down'}
                    size={16}
                    tone="icon-subtle"
                  />
                </AppPressable>

                {showManualUpload ? (
                  <AppView className="gap-4">
                    <LicencePhotoCard
                      label={`${t('ocr.frontSide')} · Driving licence`}
                      helper="Place your licence flat in bright light. We verify the licence number on your device."
                      uri={front.uri}
                      ocrStatus={front.uri ? ocrEval.status : 'idle'}
                      ocrDetectedNumber={ocrEval.detectedNumber}
                      ocrEnteredNumber={ocrEval.enteredNumber}
                      ocrFieldLabel={ocrEval.fieldLabel}
                      onPick={(source) => void front.pickFrom(source)}
                      disabled={submit.isPending}
                    />

                    {front.uri ? null : (
                      <TipsCard
                        title="For quick approval"
                        tips={[
                          'Lay the card flat in good light, all four corners in view',
                          'No blur, glare or fingers over the licence number',
                        ]}
                      />
                    )}

                    <PhotoUploadBox
                      label={`${t('ocr.backSide')} · Driving licence (${t('common.optional')})`}
                      title="Add back side of licence"
                      hint="Shows vehicle class endorsements on smart-card licences"
                      photoUri={back.uri}
                      onSelectPhoto={() => void back.pick()}
                      onRetakePhoto={() => void back.pickFrom('camera')}
                      onChooseGallery={() => void back.pickFrom('library')}
                      uploading={submit.isPending}
                    />

                    <TextField
                      variant="outlined"
                      label="Valid until"
                      required
                      value={expiry}
                      onChangeText={(v) => setExpiry(formatDateInput(v))}
                      placeholder="DD/MM/YYYY"
                      keyboardType="number-pad"
                      maxLength={10}
                      hint="The 'Valid Till' date on your licence"
                    />

                    <AppPressable
                      onPress={() => setShowSample((v) => !v)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: showSample }}
                      className="flex-row items-center gap-2 self-start py-1"
                    >
                      <Icon name="questionmark.circle" size={16} color="#2563eb" />
                      <AppText className="text-[13px] font-semibold text-[#2563eb]">
                        Where do I find these?
                      </AppText>
                      <Icon
                        name={showSample ? 'chevron.up' : 'chevron.down'}
                        size={14}
                        color="#2563eb"
                      />
                    </AppPressable>
                    {showSample ? (
                      <DocumentPreview
                        kind="dl"
                        caption="The number follows 'DL No' near the top. Type it without spaces or dashes. 'Valid Till' is just below it."
                      />
                    ) : null}
                  </AppView>
                ) : null}
              </>
            ) : null}
          </>
        )}

        <AppView className="h-2" />
      </AppKeyboardAwareScrollView>

      {!locked && !lookupSettled && showManualUpload ? (
        <StickyFooter
          label={
            submit.isPending
              ? 'Uploading… this may take a few seconds'
              : state === 'todo'
                ? 'Submit'
                : 'Update'
          }
          onPress={handleSubmitManual}
          disabled={!canSubmitManual || submit.isPending}
          loading={submit.isPending}
        >
          {error ? (
            <AppText className="text-center text-[13px] font-medium text-error">{error}</AppText>
          ) : null}
        </StickyFooter>
      ) : null}
    </SetupScreenLayout>
  );
}
