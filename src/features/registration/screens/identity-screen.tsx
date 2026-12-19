import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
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
import { PhotoUploadBox } from '@/features/driver/components/photo-upload-box';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';
import { useLocalPhoto } from '@/features/driver/hooks/use-local-photo';
import { ApiError, getErrorMessage } from '@/lib/api/api-error';
import type { DigiLockerSession } from '@/lib/api/onboarding';
import { cn } from '@/lib/cn';
import {
  evaluateOcrGate,
  formatAadhaarDisplay,
  isOcrBlocking,
  scanDocumentPhoto,
  type OcrScanResult,
} from '@/lib/document-ocr';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';
import { isValidAadhaar } from '@/lib/id-card-ocr';
import { queryKeys } from '@/lib/queries/keys';
import { kvStorage } from '@/lib/storage';

import {
  DocumentPreview,
  DocumentStatusNote,
  LicencePhotoCard,
  StepStatusIcon,
  StickyFooter,
  SubmittedPhotos,
} from '../components';
import { markSubmitted, readSubmittedPhoto, useDraftText } from '../drafts';
import { goToNextStep } from '../next-step';
import { documentState, findDocument } from '../registration-steps';
import {
  useCompleteAadhaarDigilocker,
  useDriverDocuments,
  useStartAadhaarDigilocker,
  useSubmitDriverDocument,
} from '../use-registration';

type IdType = 'AADHAAR' | 'PAN';

const DIGILOCKER_SESSION_KEY = 'draft:aadhaar.digilockerSessionId';
const DIGILOCKER_POLL_INTERVAL_MS = 3_000;
const DIGILOCKER_MAX_POLL_ATTEMPTS = 10;
const DIGILOCKER_FINAL_STATUSES: ReadonlySet<string> = new Set([
  'VERIFIED',
  'MANUAL_REVIEW',
  'FAILED',
  'EXPIRED',
]);

function isDigilockerPendingStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return !DIGILOCKER_FINAL_STATUSES.has(status.toUpperCase());
}

/** Small line on a tab: what to upload, or where it stands. */
function tabSub(state: ReturnType<typeof documentState>, todo: string) {
  switch (state) {
    case 'verified':
      return 'Verified';
    case 'review':
      return 'Under verification';
    case 'rejected':
      return 'Upload again';
    default:
      return todo;
  }
}

/** PAN and Aadhaar on one screen: PAN via OCR-gated photo; Aadhaar via DigiLocker + manual fallback. */
export function IdentityScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { data: docs } = useDriverDocuments();
  const pan = findDocument(docs, 'PAN');
  const aadhaar = findDocument(docs, 'AADHAAR');
  const panState = documentState(pan?.status);
  const aadhaarState = documentState(aadhaar?.status);
  const submit = useSubmitDriverDocument();
  const startDigilocker = useStartAadhaarDigilocker();
  const completeDigilocker = useCompleteAadhaarDigilocker();

  // From My documents: `type` is the card to replace, `update` unlocks it and returns there.
  const { update, type: requested } = useLocalSearchParams<{ update?: string; type?: string }>();

  // The requested one, else the one still needed: PAN first, then Aadhaar.
  const [idType, setIdType] = useState<IdType>(() => {
    if (requested === 'PAN' || requested === 'AADHAAR') return requested;
    return panState !== 'todo' &&
      panState !== 'rejected' &&
      (aadhaarState === 'todo' || aadhaarState === 'rejected')
      ? 'AADHAAR'
      : 'PAN';
  });

  // Kept on the phone until submitted, so closing the app mid-step loses nothing.
  const aadhaarFront = useLocalPhoto('aadhaar.front', { allowLibrary: true });
  const aadhaarBack = useLocalPhoto('aadhaar.back', { allowLibrary: true });
  const panFront = useLocalPhoto('pan.front', { allowLibrary: true });
  const [aadhaarNumber, setAadhaarNumber] = useDraftText('aadhaar.number');
  const [panNumber, setPanNumber] = useDraftText('pan.number');
  const [error, setError] = useState<string>();
  const [showSample, setShowSample] = useState(false);

  // DigiLocker state
  const [digilockerConsent, setDigilockerConsent] = useState(false);
  const [digilockerSession, setDigilockerSession] = useState<DigiLockerSession | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(
    () => kvStorage.getString(DIGILOCKER_SESSION_KEY) ?? null,
  );
  const [digilockerError, setDigilockerError] = useState<string>();
  const [showManualAadhaar, setShowManualAadhaar] = useState(() => Boolean(aadhaarFront.uri));
  const [autoPollingDigilocker, setAutoPollingDigilocker] = useState(false);
  const checkingDigilockerRef = useRef(false);
  const mountedRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollGenerationRef = useRef(0);
  const pollAttemptRef = useRef(0);
  const activePollSessionIdRef = useRef<string | null>(null);

  // Strict on-device OCR state for PAN & manual Aadhaar front photos (derived scanning state avoids cascading renders)
  const [panScanEntry, setPanScanEntry] = useState<{ uri: string; result: OcrScanResult } | null>(
    null,
  );
  const [aadhaarScanEntry, setAadhaarScanEntry] = useState<{
    uri: string;
    result: OcrScanResult;
  } | null>(null);
  const panAuto = useRef('');
  const aadhaarAuto = useRef('');

  useEffect(() => {
    const uri = panFront.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, 'PAN').then((result) => {
      if (!active) return;
      setPanScanEntry({ uri, result });
      if (result.detectedNumber && (!panNumber || panNumber === panAuto.current)) {
        setPanNumber(result.detectedNumber);
        panAuto.current = result.detectedNumber;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panFront.uri]);

  useEffect(() => {
    const uri = aadhaarFront.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, 'AADHAAR').then((result) => {
      if (!active) return;
      setAadhaarScanEntry({ uri, result });
      if (
        result.readable &&
        !result.isMaskedAadhaar &&
        result.detectedNumber &&
        (!aadhaarNumber || aadhaarNumber === aadhaarAuto.current)
      ) {
        setAadhaarNumber(result.detectedNumber);
        aadhaarAuto.current = result.detectedNumber;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aadhaarFront.uri]);

  const panScan = panFront.uri && panScanEntry?.uri === panFront.uri ? panScanEntry.result : null;
  const panScanning = Boolean(panFront.uri) && panScan === null;
  const aadhaarScan =
    aadhaarFront.uri && aadhaarScanEntry?.uri === aadhaarFront.uri ? aadhaarScanEntry.result : null;
  const aadhaarScanning = Boolean(aadhaarFront.uri) && aadhaarScan === null;

  const finishAadhaarStep = () => {
    if (update) {
      goBack(router);
      return;
    }
    if (panState === 'todo' || panState === 'rejected') {
      switchTo('PAN');
    } else {
      void goToNextStep(router, queryClient, 'identity');
    }
  };

  const stopDigilockerPolling = useCallback(() => {
    pollGenerationRef.current += 1;
    pollAttemptRef.current = 0;
    activePollSessionIdRef.current = null;
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (mountedRef.current) {
      setAutoPollingDigilocker(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pollGenerationRef.current += 1;
      activePollSessionIdRef.current = null;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const checkDigilockerSession = async (
    sessionId: string,
  ): Promise<'settled' | 'pending' | 'error' | 'busy'> => {
    if (checkingDigilockerRef.current) return 'busy';
    checkingDigilockerRef.current = true;
    if (mountedRef.current) setDigilockerError(undefined);
    try {
      const result = await completeDigilocker.mutateAsync(sessionId);
      if (!mountedRef.current) return 'settled';
      setDigilockerSession(result);
      if (result.status === 'VERIFIED' || result.status === 'MANUAL_REVIEW') {
        kvStorage.delete(DIGILOCKER_SESSION_KEY);
        setPendingSessionId(null);
        stopDigilockerPolling();
        return 'settled';
      }
      if (result.status === 'FAILED' || result.status === 'EXPIRED') {
        kvStorage.delete(DIGILOCKER_SESSION_KEY);
        setPendingSessionId(null);
        stopDigilockerPolling();
        setDigilockerError(
          result.failure_reason ||
            (result.status === 'EXPIRED'
              ? 'Your DigiLocker link expired. Start again or upload your Aadhaar photo manually.'
              : 'DigiLocker verification could not be completed. Retry or upload your Aadhaar photo manually.'),
        );
        setShowManualAadhaar(true);
        return 'settled';
      }
      return isDigilockerPendingStatus(result.status) ? 'pending' : 'settled';
    } catch (err) {
      if (!mountedRef.current) return 'error';
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === 'DIGILOCKER_SESSION_NOT_FOUND') {
        kvStorage.delete(DIGILOCKER_SESSION_KEY);
        setPendingSessionId(null);
        stopDigilockerPolling();
        setDigilockerError(getErrorMessage(err));
        return 'settled';
      }
      setDigilockerError(getErrorMessage(err));
      if (
        apiErr?.status === 503 ||
        apiErr?.code === 'KYC_PROVIDER_UNAVAILABLE' ||
        apiErr?.code === 'KYC_PROVIDER_ERROR'
      ) {
        setShowManualAadhaar(true);
      }
      return 'error';
    } finally {
      checkingDigilockerRef.current = false;
    }
  };

  /**
   * Checks a DigiLocker session immediately on return from the browser, and if it is still
   * PENDING / INITIATED, retries every 3s (up to 10 attempts / ~30s) until it settles or unmounts.
   */
  const startDigilockerReturnPoll = (sessionId: string) => {
    const runAttempt = (gen: number) => {
      void checkDigilockerSession(sessionId).then((outcome) => {
        if (!mountedRef.current || pollGenerationRef.current !== gen) return;
        if (outcome === 'pending' && pollAttemptRef.current < DIGILOCKER_MAX_POLL_ATTEMPTS) {
          pollAttemptRef.current += 1;
          setAutoPollingDigilocker(true);
          pollTimerRef.current = setTimeout(() => {
            pollTimerRef.current = null;
            if (!mountedRef.current || pollGenerationRef.current !== gen) return;
            runAttempt(gen);
          }, DIGILOCKER_POLL_INTERVAL_MS);
          return;
        }
        activePollSessionIdRef.current = null;
        setAutoPollingDigilocker(false);
      });
    };

    if (activePollSessionIdRef.current === sessionId) {
      pollAttemptRef.current = 0;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
        const currentGen = pollGenerationRef.current;
        runAttempt(currentGen);
      }
      return;
    }

    stopDigilockerPolling();
    const gen = pollGenerationRef.current;
    activePollSessionIdRef.current = sessionId;
    pollAttemptRef.current = 0;
    runAttempt(gen);
  };

  const handleManualCheckDigilocker = (sessionId: string) => {
    stopDigilockerPolling();
    void checkDigilockerSession(sessionId);
  };

  // On Android Chrome Custom Tabs, openBrowserAsync resolves immediately with { type: 'opened' }.
  // Auto-check (and short-poll if still pending) the moment the partner returns to the app.
  useEffect(() => {
    if (!pendingSessionId) {
      stopDigilockerPolling();
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        startDigilockerReturnPoll(pendingSessionId);
      }
    });
    return () => {
      sub.remove();
      stopDigilockerPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSessionId, stopDigilockerPolling]);

  const handleStartDigilocker = async () => {
    if (startDigilocker.isPending || completeDigilocker.isPending) return;
    if (!digilockerConsent) {
      setDigilockerError('Tick the consent box above to verify your Aadhaar via DigiLocker.');
      return;
    }
    KeyboardController.dismiss();
    stopDigilockerPolling();
    setDigilockerError(undefined);
    try {
      const session = await startDigilocker.mutateAsync();
      setDigilockerSession(session);
      if (session.status === 'VERIFIED' || session.status === 'MANUAL_REVIEW') {
        kvStorage.delete(DIGILOCKER_SESSION_KEY);
        setPendingSessionId(null);
        queryClient.invalidateQueries({ queryKey: queryKeys.driverDocuments });
        queryClient.invalidateQueries({ queryKey: queryKeys.profile });
        queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
        return;
      }
      if (!session.url) {
        setDigilockerError(
          'DigiLocker link was not returned. Try again or upload your Aadhaar photo manually.',
        );
        setShowManualAadhaar(true);
        return;
      }
      kvStorage.setString(DIGILOCKER_SESSION_KEY, session.session_id);
      setPendingSessionId(session.session_id);
      await WebBrowser.openBrowserAsync(session.url);
      // On iOS SFSafariViewController, openBrowserAsync resolves when the browser closes.
      if (Platform.OS === 'ios') {
        startDigilockerReturnPoll(session.session_id);
      }
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === 'AADHAAR_ALREADY_VERIFIED') {
        kvStorage.delete(DIGILOCKER_SESSION_KEY);
        setPendingSessionId(null);
        queryClient.invalidateQueries({ queryKey: queryKeys.driverDocuments });
        queryClient.invalidateQueries({ queryKey: queryKeys.profile });
        queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
        return;
      }
      setDigilockerError(getErrorMessage(err));
      if (
        apiErr?.status === 503 ||
        apiErr?.status === 429 ||
        apiErr?.code === 'KYC_PROVIDER_UNAVAILABLE' ||
        apiErr?.code === 'KYC_PROVIDER_ERROR' ||
        apiErr?.code === 'DIGILOCKER_TOO_MANY_ATTEMPTS'
      ) {
        setShowManualAadhaar(true);
      }
    }
  };

  const panOcr = evaluateOcrGate('PAN', panScan, panScanning, panNumber);
  const aadhaarOcr = evaluateOcrGate('AADHAAR', aadhaarScan, aadhaarScanning, aadhaarNumber);

  const isAadhaar = idType === 'AADHAAR';
  const aadhaarDigits = aadhaarNumber.replace(/\D/g, '');
  const panValid = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber);
  const panBlocked = !panFront.uri || isOcrBlocking(panOcr.status);
  const aadhaarBlocked = !aadhaarFront.uri || isOcrBlocking(aadhaarOcr.status);

  const canSubmit = isAadhaar
    ? Boolean(aadhaarFront.uri && isValidAadhaar(aadhaarDigits) && !aadhaarBlocked)
    : Boolean(panFront.uri && panValid && !panBlocked);

  const current = isAadhaar ? aadhaar : pan;
  const currentState = documentState(current?.status);
  // Verified: view only. Under review / rejected: shows what was sent, to update.
  const locked = currentState === 'verified' && !(update && idType === requested);

  const switchTo = (type: IdType) => {
    setError(undefined);
    setShowSample(false);
    setIdType(type);
  };

  const handleSubmit = () => {
    if (submit.isPending || !canSubmit) return;
    KeyboardController.dismiss();
    setError(undefined);
    submit.mutate(
      isAadhaar
        ? {
            type: 'AADHAAR',
            identifier: aadhaarDigits,
            fileUri: aadhaarFront.uri!,
            ...(aadhaarBack.uri ? { backFileUri: aadhaarBack.uri } : {}),
          }
        : { type: 'PAN', identifier: panNumber, fileUri: panFront.uri! },
      {
        onSuccess: () => {
          markSubmitted(isAadhaar ? 'aadhaar.' : 'pan.');
          if (update) {
            goBack(router);
            return;
          }
          const otherState = isAadhaar ? panState : aadhaarState;
          if (otherState === 'todo' || otherState === 'rejected') {
            switchTo(isAadhaar ? 'PAN' : 'AADHAAR');
          } else {
            void goToNextStep(router, queryClient, 'identity');
          }
        },
        onError: (e) => setError(getErrorMessage(e)),
      },
    );
  };

  const tab = (type: IdType, label: string, sub: string, state: typeof panState) => {
    const selected = idType === type;
    return (
      <AppPressable
        onPress={() => switchTo(type)}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        className={cn(
          'flex-1 flex-row items-center gap-2.5 rounded-[14px] px-3 py-2.5',
          selected ? 'bg-surface shadow-card-subtle' : 'bg-transparent',
        )}
      >
        <AppView className="flex-1">
          <AppText
            className={cn(
              'text-label-md font-extrabold',
              selected ? 'text-foreground' : 'text-foreground-secondary',
            )}
          >
            {label}
          </AppText>
          <AppText className="text-label-xs font-medium text-muted">{sub}</AppText>
        </AppView>
        {state === 'todo' ? null : <StepStatusIcon state={state} />}
      </AppPressable>
    );
  };

  const sampleLink = (kind: 'pan' | 'aadhaar', caption: string) => (
    <>
      <AppPressable
        onPress={() => setShowSample((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showSample }}
        className="flex-row items-center gap-2 self-start py-1"
      >
        <Icon name="questionmark.circle" size={16} tone="brand" />
        <AppText className="text-label-sm font-semibold text-brand">Where do I find it?</AppText>
        <Icon name={showSample ? 'chevron.up' : 'chevron.down'} size={14} tone="brand" />
      </AppPressable>
      {showSample ? <DocumentPreview kind={kind} caption={caption} /> : null}
    </>
  );

  const aadhaarChecksumBad = aadhaarDigits.length === 12 && !isValidAadhaar(aadhaarDigits);
  const showStickySubmit = !locked && (!isAadhaar || showManualAadhaar);
  const digilockerSettled =
    digilockerSession?.status === 'VERIFIED' || digilockerSession?.status === 'MANUAL_REVIEW';

  const lockedPhotos = isAadhaar
    ? [
        aadhaar?.frontUrl ?? aadhaarFront.uri ?? readSubmittedPhoto('aadhaar.front'),
        aadhaar?.backUrl ?? aadhaarBack.uri ?? readSubmittedPhoto('aadhaar.back'),
      ]
    : [pan?.frontUrl ?? panFront.uri ?? readSubmittedPhoto('pan.front')];

  return (
    <SetupScreenLayout
      title="PAN & Aadhaar"
      subtitle="Verify both identity documents to activate your account."
    >
      <AppKeyboardAwareScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-4">
        <AppView row className="gap-1 rounded-[18px] bg-surface-muted p-1">
          {tab('PAN', 'PAN card', tabSub(panState, 'Clear photo'), panState)}
          {tab('AADHAAR', 'Aadhaar', tabSub(aadhaarState, 'DigiLocker or photo'), aadhaarState)}
        </AppView>

        <DocumentStatusNote
          state={currentState}
          replacing={!locked}
          masked={current?.identifierMasked}
          reason={current?.rejectionReason}
        />

        {locked ? (
          lockedPhotos.some(Boolean) ? (
            <SubmittedPhotos
              uris={lockedPhotos}
              labels={
                isAadhaar && lockedPhotos[1] ? [t('ocr.frontSide'), t('ocr.backSide')] : undefined
              }
            />
          ) : current?.verificationSource === 'DIGILOCKER' ? (
            <AppView
              row
              className="items-center gap-3 rounded-2xl border border-success/30 bg-success-soft p-4"
            >
              <Icon name="checkmark.seal.fill" size={22} tone="success" />
              <AppView className="flex-1">
                <AppText className="text-label-sm font-extrabold text-success">
                  Verified via DigiLocker
                </AppText>
                <AppText className="mt-0.5 text-label-xs text-foreground-secondary">
                  Your Aadhaar details are verified directly from DigiLocker.
                </AppText>
              </AppView>
            </AppView>
          ) : null
        ) : isAadhaar ? (
          <>
            {/* Instant Aadhaar via DigiLocker */}
            <AppView className="gap-3.5 rounded-[24px] border border-brand-border bg-surface p-4 shadow-card-subtle">
              <AppView row className="items-start gap-3">
                <AppView className="size-11 items-center justify-center rounded-2xl bg-brand-soft">
                  <Icon name="checkmark.shield.fill" size={22} tone="brand" />
                </AppView>
                <AppView className="flex-1">
                  <AppText className="text-label-md font-extrabold text-foreground">
                    {t('kyc.digilockerTitle')}
                  </AppText>
                  <AppText className="mt-0.5 text-paragraph-xs text-muted">
                    {t('kyc.digilockerSubtitle')}
                  </AppText>
                </AppView>
              </AppView>

              {digilockerSettled ? (
                <AppView className="gap-3">
                  <AppView
                    row
                    className={cn(
                      'items-start gap-2.5 rounded-2xl border p-3.5',
                      digilockerSession?.status === 'VERIFIED'
                        ? 'border-success/30 bg-success-soft'
                        : 'border-warning/30 bg-warning-soft',
                    )}
                  >
                    <Icon
                      name={
                        digilockerSession?.status === 'VERIFIED' ? 'checkmark.seal.fill' : 'clock'
                      }
                      size={18}
                      tone={digilockerSession?.status === 'VERIFIED' ? 'success' : 'warning'}
                    />
                    <AppText
                      className={cn(
                        'flex-1 text-paragraph-sm font-semibold',
                        digilockerSession?.status === 'VERIFIED' ? 'text-success' : 'text-warning',
                      )}
                    >
                      {digilockerSession?.status === 'VERIFIED'
                        ? 'Aadhaar verified instantly via DigiLocker.'
                        : 'Aadhaar fetched from DigiLocker. Our team is reviewing a name or birth year difference.'}
                    </AppText>
                  </AppView>
                  <Button
                    variant="brand"
                    size="md"
                    label={t('common.continue')}
                    onPress={finishAadhaarStep}
                  />
                </AppView>
              ) : (
                <>
                  <AppPressable
                    onPress={() => {
                      setDigilockerConsent((v) => !v);
                      setDigilockerError(undefined);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: digilockerConsent }}
                    className="flex-row items-start gap-3 rounded-2xl border border-border bg-surface-muted p-3"
                  >
                    <AppView
                      className={cn(
                        'mt-0.5 size-5 items-center justify-center rounded-md border-2',
                        digilockerConsent ? 'border-brand bg-brand' : 'border-border-strong',
                      )}
                    >
                      {digilockerConsent ? (
                        <Icon name="checkmark" size={13} tone="brand-foreground" />
                      ) : null}
                    </AppView>
                    <AppText className="flex-1 text-paragraph-xs text-foreground-secondary">
                      {t('kyc.consentLabel')}
                    </AppText>
                  </AppPressable>

                  {digilockerError ? (
                    <AppView
                      row
                      className="items-start gap-2 rounded-2xl border border-danger-border bg-danger-soft p-3"
                    >
                      <Icon name="exclamationmark.circle.fill" size={16} tone="danger" />
                      <AppText className="flex-1 text-paragraph-xs text-danger">
                        {digilockerError}
                      </AppText>
                    </AppView>
                  ) : null}

                  <Button
                    variant="brand"
                    size="md"
                    label={
                      startDigilocker.isPending ? 'Opening DigiLocker…' : t('kyc.digilockerAction')
                    }
                    loading={startDigilocker.isPending}
                    disabled={startDigilocker.isPending || completeDigilocker.isPending}
                    onPress={() => void handleStartDigilocker()}
                  />

                  {pendingSessionId ? (
                    <AppView className="gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        label={
                          completeDigilocker.isPending
                            ? 'Checking DigiLocker status…'
                            : 'Finished in DigiLocker? Check status'
                        }
                        leftIcon={<Icon name="arrow.clockwise" size={15} />}
                        loading={completeDigilocker.isPending}
                        disabled={completeDigilocker.isPending}
                        onPress={() => handleManualCheckDigilocker(pendingSessionId)}
                      />
                      {autoPollingDigilocker ? (
                        <AppText className="text-center text-label-xs text-muted">
                          Waiting for DigiLocker confirmation… checking automatically.
                        </AppText>
                      ) : null}
                    </AppView>
                  ) : null}
                </>
              )}
            </AppView>

            {/* Manual Aadhaar upload fallback toggle */}
            <AppPressable
              onPress={() => setShowManualAadhaar((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showManualAadhaar }}
              className="flex-row items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3"
            >
              <AppText className="text-label-sm font-bold text-foreground">
                {t('kyc.manualUploadFallback')}
              </AppText>
              <Icon
                name={showManualAadhaar ? 'chevron.up' : 'chevron.down'}
                size={16}
                tone="icon-subtle"
              />
            </AppPressable>

            {showManualAadhaar ? (
              <AppView className="gap-4">
                <LicencePhotoCard
                  label={`${t('ocr.frontSide')} · Aadhaar`}
                  helper="Place the front of your Aadhaar flat in bright light. We verify the number on your device."
                  uri={aadhaarFront.uri}
                  ocrStatus={aadhaarFront.uri ? aadhaarOcr.status : 'idle'}
                  ocrDetectedNumber={aadhaarOcr.detectedNumber}
                  ocrEnteredNumber={aadhaarOcr.enteredNumber}
                  ocrFieldLabel={aadhaarOcr.fieldLabel}
                  onPick={(source) => void aadhaarFront.pickFrom(source)}
                  disabled={submit.isPending}
                />

                <PhotoUploadBox
                  label={`${t('ocr.backSide')} · Aadhaar (${t('common.optional')})`}
                  title="Add back side of Aadhaar"
                  hint="Include the address side for faster review"
                  photoUri={aadhaarBack.uri}
                  onSelectPhoto={() => void aadhaarBack.pick()}
                  onRetakePhoto={() => void aadhaarBack.pickFrom('camera')}
                  onChooseGallery={() => void aadhaarBack.pickFrom('library')}
                  uploading={submit.isPending}
                />

                <AppView className="mt-1 gap-4">
                  <AppText
                    accessibilityRole="header"
                    className="text-label-lg font-extrabold text-foreground"
                  >
                    Aadhaar details
                  </AppText>
                  <TextField
                    variant="outlined"
                    label="Aadhaar number"
                    required
                    value={aadhaarNumber}
                    onChangeText={(text) => setAadhaarNumber(formatAadhaarDisplay(text))}
                    placeholder="1234 5678 9012"
                    keyboardType="number-pad"
                    maxLength={14}
                    error={
                      aadhaarChecksumBad
                        ? "This doesn't look like a valid Aadhaar number. Check each digit."
                        : undefined
                    }
                    hint={
                      aadhaarScan?.isMaskedAadhaar
                        ? `Masked Aadhaar detected (ending ${aadhaarScan.aadhaarLast4}). Enter your full 12-digit number below.`
                        : 'The 12-digit number on the front of your card'
                    }
                  />
                  {sampleLink(
                    'aadhaar',
                    'The 12-digit number is printed in large digits at the bottom of the front side.',
                  )}
                </AppView>
              </AppView>
            ) : null}
          </>
        ) : (
          <>
            <LicencePhotoCard
              label="Front of your PAN card"
              helper="Place your PAN card flat in bright light. We verify the 10-character PAN on your device."
              uri={panFront.uri}
              ocrStatus={panFront.uri ? panOcr.status : 'idle'}
              ocrDetectedNumber={panOcr.detectedNumber}
              ocrEnteredNumber={panOcr.enteredNumber}
              ocrFieldLabel={panOcr.fieldLabel}
              onPick={(source) => void panFront.pickFrom(source)}
              disabled={submit.isPending}
            />
            <AppView className="mt-2 gap-4">
              <AppText
                accessibilityRole="header"
                className="text-label-lg font-extrabold text-foreground"
              >
                PAN details
              </AppText>
              <TextField
                variant="outlined"
                label="PAN number"
                required
                value={panNumber}
                onChangeText={(text) =>
                  setPanNumber(
                    text
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 10),
                  )
                }
                placeholder="ABCDE1234F"
                autoCapitalize="characters"
                autoCorrect={false}
                error={
                  panNumber.length === 10 && !panValid
                    ? 'Enter a valid PAN, e.g. ABCDE1234F'
                    : undefined
                }
                hint="5 letters, 4 numbers, 1 letter"
              />
              {sampleLink('pan', "The PAN is printed under 'Permanent Account Number'.")}
            </AppView>
          </>
        )}
      </AppKeyboardAwareScrollView>

      {showStickySubmit ? (
        <StickyFooter
          label={
            submit.isPending
              ? 'Uploading…'
              : `${currentState === 'todo' ? 'Submit' : 'Update'} ${isAadhaar ? 'Aadhaar' : 'PAN'}`
          }
          onPress={handleSubmit}
          disabled={!canSubmit || submit.isPending}
          loading={submit.isPending}
        >
          {error ? (
            <AppText className="text-center text-label-sm font-medium text-error">{error}</AppText>
          ) : null}
        </StickyFooter>
      ) : null}
    </SetupScreenLayout>
  );
}
