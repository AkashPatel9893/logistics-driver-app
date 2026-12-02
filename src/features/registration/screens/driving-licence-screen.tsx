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
import { readLicencePhoto } from '@/lib/licence-ocr';
import { formatDateInput, toIsoDate } from '@/lib/api/onboarding';

import {
  LicencePhotoCard,
  type LicenceReading,
  DocumentStatusNote,
  StickyFooter,
  SubmittedPhotos,
  TipsCard,
  DocumentPreview,
} from '../components';
import { documentState, findDocument } from '../registration-steps';
import { useDriverDocuments, useSubmitDriverDocument } from '../use-registration';
import { markSubmitted, useDraftText } from '../drafts';
import { goToNextStep } from '../next-step';
import { goBack } from '@/lib/go-back';

export function DrivingLicenceScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: docs } = useDriverDocuments();
  const current = findDocument(docs, 'DRIVING_LICENCE');
  const state = documentState(current?.status);
  // Verified: view only. Under review / rejected: shows what was sent, to update.
  // Opened from My documents to replace it: unlocked, and returns there after saving.
  const { update } = useLocalSearchParams<{ update?: string }>();
  const locked = state === 'verified' && !update;
  const submit = useSubmitDriverDocument();
  // Kept on the phone until submitted, so closing the app mid-step loses nothing.
  // Camera or gallery: many drivers already have a photo or scan of their licence.
  const front = useLocalPhoto('licence.front', { allowLibrary: true });
  const [number, setNumber] = useDraftText('licence.number');
  const [expiry, setExpiry] = useDraftText('licence.expiry');
  const [error, setError] = useState<string>();

  // Reading the photo fills the number and validity, unless the driver typed something else.
  const [reading, setReading] = useState<LicenceReading>('idle');
  const [showSample, setShowSample] = useState(false);
  const autoFilled = useRef({ number: '', expiry: '' });
  const readUri = useRef(front.uri); // a photo restored from an earlier visit isn't re-read
  useEffect(() => {
    const uri = front.uri;
    if (!uri || uri === readUri.current) return;
    readUri.current = uri;
    let live = true;
    setReading('busy');
    void readLicencePhoto(uri).then((found) => {
      if (!live || readUri.current !== uri) return;
      if (!found || (!found.number && !found.validTill)) return setReading('unread');
      const free = (value: string, auto: string) => !value || value === auto;
      if (found.number && free(number, autoFilled.current.number)) {
        setNumber(found.number);
        autoFilled.current.number = found.number;
      }
      if (found.validTill && free(expiry, autoFilled.current.expiry)) {
        setExpiry(found.validTill);
        autoFilled.current.expiry = found.validTill;
      }
      setReading(found.number || found.validTill ? 'filled' : 'unread');
    });
    return () => {
      live = false;
    };
    // Runs per new photo only; the typed values are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front.uri]);

  const expiryIso = toIsoDate(expiry);
  const numberValid = number.length >= 10;
  const canSubmit = Boolean(front.uri && numberValid && expiryIso);

  const handleSubmit = () => {
    // A quick double tap must not send the document twice.
    if (submit.isPending) return;
    if (!expiryIso) return setError('Enter the validity date as DD/MM/YYYY.');
    if (Date.parse(expiryIso) < Date.now()) return setError('This driving licence has expired.');
    setError(undefined);
    submit.mutate(
      {
        type: 'DRIVING_LICENCE',
        identifier: number,
        expiryDate: expiryIso,
        fileUri: front.uri!,
      },
      {
        onSuccess: () => {
          markSubmitted('licence.');
          if (update) goBack(router);
          else goToNextStep(router, queryClient, 'licence');
        },
        onError: (e) => setError(getErrorMessage(e)),
      },
    );
  };

  return (
    <SetupScreenLayout
      title="Driving Licence"
      subtitle="One photo of the front. We fill in the rest."
    >
      <AppKeyboardAwareScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-4">
        <DocumentStatusNote
          state={state}
          replacing={!locked}
          masked={current?.identifierMasked}
          expiry={current?.expiryDate}
          reason={current?.rejectionReason}
        />

        {/* Verified: only what is on file (and the photos, if sent from this phone). */}
        {locked ? (
          <SubmittedPhotos uris={[front.uri]} />
        ) : (
          <>
            <LicencePhotoCard
              uri={front.uri}
              reading={reading}
              onPick={(source) => void front.pickFrom(source)}
              disabled={submit.isPending}
            />

            {front.uri ? null : (
              <TipsCard
                title="For quick approval"
                tips={[
                  'Lay the card flat in good light, all four corners in view',
                  'No blur, glare or fingers over the text',
                ]}
              />
            )}

            <AppView className="mt-2 gap-4">
              <AppText
                accessibilityRole="header"
                className="text-[17px] font-extrabold text-foreground"
              >
                Licence details
              </AppText>
              <TextField
                variant="outlined"
                label="Driving licence number"
                required
                value={number}
                onChangeText={(t) =>
                  setNumber(
                    t
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 16),
                  )
                }
                placeholder="KA0520190012345"
                autoCapitalize="characters"
                autoCorrect={false}
                hint="Printed after 'DL No'. Letters and numbers only."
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
                <Icon name={showSample ? 'chevron.up' : 'chevron.down'} size={14} color="#2563eb" />
              </AppPressable>
              {showSample ? (
                <DocumentPreview
                  kind="dl"
                  caption="The number follows 'DL No' near the top. Type it without spaces or dashes. 'Valid Till' is just below it."
                />
              ) : null}
            </AppView>
          </>
        )}

        <AppView className="h-2" />
      </AppKeyboardAwareScrollView>
      {locked ? null : (
        <StickyFooter
          label={
            submit.isPending
              ? 'Uploading… this may take a few seconds'
              : state === 'todo'
                ? 'Submit'
                : 'Update'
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
