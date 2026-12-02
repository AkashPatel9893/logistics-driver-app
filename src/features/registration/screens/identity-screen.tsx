import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppText,
  AppView,
  Icon,
  TextField,
} from '@/components/ui';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';
import { useLocalPhoto } from '@/features/driver/hooks/use-local-photo';
import { getErrorMessage } from '@/lib/api/api-error';
import { isValidAadhaar, readAadhaarPhoto, readPanPhoto } from '@/lib/id-card-ocr';

import {
  LicencePhotoCard,
  type LicenceReading,
  DocumentStatusNote,
  StepStatusIcon,
  StickyFooter,
  SubmittedPhotos,
  DocumentPreview,
} from '../components';
import { documentState, findDocument } from '../registration-steps';
import { useDriverDocuments, useSubmitDriverDocument } from '../use-registration';
import { markSubmitted, useDraftText } from '../drafts';
import { goToNextStep } from '../next-step';
import { cn } from '@/lib/cn';
import { goBack } from '@/lib/go-back';

type IdType = 'AADHAAR' | 'PAN';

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

/** "1234 5678 9012" while typing. */
function formatAadhaar(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 12);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** PAN and Aadhaar on one screen: the driver adds both (one tab each). */
export function IdentityScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: docs } = useDriverDocuments();
  const pan = findDocument(docs, 'PAN');
  const aadhaar = findDocument(docs, 'AADHAAR');
  const panState = documentState(pan?.status);
  const aadhaarState = documentState(aadhaar?.status);
  const submit = useSubmitDriverDocument();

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
  // Camera or gallery: many drivers already have a photo or scan of their cards.
  const aadhaarFront = useLocalPhoto('aadhaar.front', { allowLibrary: true });
  const panFront = useLocalPhoto('pan.front', { allowLibrary: true });
  const [aadhaarNumber, setAadhaarNumber] = useDraftText('aadhaar.number');
  const [panNumber, setPanNumber] = useDraftText('pan.number');
  const [error, setError] = useState<string>();
  const [showSample, setShowSample] = useState(false);

  // Each new front photo is read on the phone; the number fills in unless the driver typed another.
  const [panReading, setPanReading] = useState<LicenceReading>('idle');
  const [aadhaarReading, setAadhaarReading] = useState<LicenceReading>('idle');
  const [aadhaarMasked, setAadhaarMasked] = useState(false);
  const panAuto = useRef('');
  const aadhaarAuto = useRef('');
  const panReadUri = useRef(panFront.uri);
  const aadhaarReadUri = useRef(aadhaarFront.uri);

  useEffect(() => {
    const uri = panFront.uri;
    if (!uri || uri === panReadUri.current) return;
    panReadUri.current = uri;
    setPanReading('busy');
    void readPanPhoto(uri).then((found) => {
      if (panReadUri.current !== uri) return;
      if (!found) return setPanReading('unread');
      if (!panNumber || panNumber === panAuto.current) {
        setPanNumber(found);
        panAuto.current = found;
      }
      setPanReading('filled');
    });
    // Per new photo only; the typed value is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panFront.uri]);

  useEffect(() => {
    const uri = aadhaarFront.uri;
    if (!uri || uri === aadhaarReadUri.current) return;
    aadhaarReadUri.current = uri;
    setAadhaarReading('busy');
    setAadhaarMasked(false);
    void readAadhaarPhoto(uri).then((found) => {
      if (aadhaarReadUri.current !== uri) return;
      if (!found?.number) {
        setAadhaarMasked(Boolean(found?.masked));
        return setAadhaarReading('unread');
      }
      const formatted = formatAadhaar(found.number);
      if (!aadhaarNumber || aadhaarNumber === aadhaarAuto.current) {
        setAadhaarNumber(formatted);
        aadhaarAuto.current = formatted;
      }
      setAadhaarReading('filled');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aadhaarFront.uri]);

  const isAadhaar = idType === 'AADHAAR';
  const aadhaarDigits = aadhaarNumber.replace(/\D/g, '');
  const panValid = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber);
  const canSubmit = isAadhaar
    ? Boolean(aadhaarFront.uri && isValidAadhaar(aadhaarDigits))
    : Boolean(panFront.uri && panValid);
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
    // A quick double tap must not send the document twice.
    if (submit.isPending) return;
    setError(undefined);
    submit.mutate(
      isAadhaar
        ? {
            type: 'AADHAAR',
            identifier: aadhaarDigits,
            fileUri: aadhaarFront.uri!,
          }
        : { type: 'PAN', identifier: panNumber, fileUri: panFront.uri! },
      {
        onSuccess: () => {
          markSubmitted(isAadhaar ? 'aadhaar.' : 'pan.');
          if (update) {
            goBack(router);
            return;
          }
          // Both are needed: open the other one if it is still missing, else the next step.
          const otherState = isAadhaar ? panState : aadhaarState;
          if (otherState === 'todo' || otherState === 'rejected')
            switchTo(isAadhaar ? 'PAN' : 'AADHAAR');
          else goToNextStep(router, queryClient, 'identity');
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
          selected ? 'bg-card shadow-sm' : 'bg-transparent',
        )}
      >
        <AppView className="flex-1">
          <AppText
            className={cn(
              'text-[15px] font-extrabold',
              selected ? 'text-foreground' : 'text-foreground-secondary',
            )}
          >
            {label}
          </AppText>
          <AppText className="text-[11px] font-medium text-muted">{sub}</AppText>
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
        <Icon name="questionmark.circle" size={16} color="#2563eb" />
        <AppText className="text-[13px] font-semibold text-[#2563eb]">Where do I find it?</AppText>
        <Icon name={showSample ? 'chevron.up' : 'chevron.down'} size={14} color="#2563eb" />
      </AppPressable>
      {showSample ? <DocumentPreview kind={kind} caption={caption} /> : null}
    </>
  );

  const aadhaarChecksumBad = aadhaarDigits.length === 12 && !isValidAadhaar(aadhaarDigits);

  return (
    <SetupScreenLayout
      title="PAN & Aadhaar"
      subtitle="Add both cards. We read the numbers for you."
    >
      <AppKeyboardAwareScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-4">
        <AppView row className="gap-1 rounded-[18px] bg-surface-muted p-1">
          {tab('PAN', 'PAN card', tabSub(panState, 'Front photo'), panState)}
          {tab('AADHAAR', 'Aadhaar', tabSub(aadhaarState, 'Front photo'), aadhaarState)}
        </AppView>

        <DocumentStatusNote
          state={currentState}
          replacing={!locked}
          masked={current?.identifierMasked}
          reason={current?.rejectionReason}
        />

        {locked ? (
          // Verified: only what is on file (and the photos, if sent from this phone).
          <SubmittedPhotos uris={isAadhaar ? [aadhaarFront.uri] : [panFront.uri]} />
        ) : isAadhaar ? (
          <>
            <LicencePhotoCard
              label="Front of your Aadhaar"
              helper="We'll read your Aadhaar number from the photo"
              unreadMessage={
                aadhaarMasked
                  ? 'This card shows only the last 4 digits. Type your full 12-digit number below.'
                  : "Couldn't read the number. Type it below, or retake in better light."
              }
              uri={aadhaarFront.uri}
              reading={aadhaarReading}
              onPick={(source) => void aadhaarFront.pickFrom(source)}
              disabled={submit.isPending}
            />
            <AppView className="mt-2 gap-4">
              <AppText
                accessibilityRole="header"
                className="text-[17px] font-extrabold text-foreground"
              >
                Aadhaar details
              </AppText>
              <TextField
                variant="outlined"
                label="Aadhaar number"
                required
                value={aadhaarNumber}
                onChangeText={(t) => setAadhaarNumber(formatAadhaar(t))}
                placeholder="1234 5678 9012"
                keyboardType="number-pad"
                maxLength={14}
                error={
                  aadhaarChecksumBad
                    ? "This doesn't look like a valid Aadhaar number. Check each digit."
                    : undefined
                }
                hint="The 12-digit number on the front of your card"
              />
              {sampleLink(
                'aadhaar',
                'The 12-digit number is printed in large digits at the bottom of the front side.',
              )}
            </AppView>
          </>
        ) : (
          <>
            <LicencePhotoCard
              label="Front of your PAN card"
              helper="We'll read your PAN from the photo"
              unreadMessage="Couldn't read the PAN. Type it below, or retake in better light."
              uri={panFront.uri}
              reading={panReading}
              onPick={(source) => void panFront.pickFrom(source)}
              disabled={submit.isPending}
            />
            <AppView className="mt-2 gap-4">
              <AppText
                accessibilityRole="header"
                className="text-[17px] font-extrabold text-foreground"
              >
                PAN details
              </AppText>
              <TextField
                variant="outlined"
                label="PAN number"
                required
                value={panNumber}
                onChangeText={(t) =>
                  setPanNumber(
                    t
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
      {locked ? null : (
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
            <AppText className="text-center text-[13px] font-medium text-error">{error}</AppText>
          ) : null}
        </StickyFooter>
      )}
    </SetupScreenLayout>
  );
}
