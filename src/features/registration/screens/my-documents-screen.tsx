import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Alert } from '@/lib/app-alert';

import {
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { getErrorMessage } from '@/lib/api/api-error';
import { eligibilityMessages } from '@/lib/api/eligibility-reason';
import { useTranslation } from '@/lib/i18n';

import { SubmittedPhotos } from '../components';
import { readSubmittedPhoto } from '../drafts';
import { documentState, findDocument, type StepState } from '../registration-steps';
import { useDriverDocuments, usePartnerEligibility } from '../use-registration';

interface DocumentEntry {
  /** Backend document type. */
  type: 'DRIVING_LICENCE' | 'PAN' | 'AADHAAR' | 'SELFIE';
  title: string;
  /** Keys of the front/back photos this phone sent (see drafts.ts). */
  photoKeys: string[];
  /** The registration screen that adds or replaces it; `update` unlocks a verified one. */
  route: Href;
}

const DOCUMENTS: DocumentEntry[] = [
  {
    type: 'DRIVING_LICENCE',
    title: 'Driving licence',
    photoKeys: ['licence.front', 'licence.back'],
    route: '/register-licence?update=1' as Href,
  },
  {
    type: 'PAN',
    title: 'PAN card',
    photoKeys: ['pan.front'],
    route: '/register-identity?update=1&type=PAN' as Href,
  },
  {
    type: 'AADHAAR',
    title: 'Aadhaar card',
    photoKeys: ['aadhaar.front', 'aadhaar.back'],
    route: '/register-identity?update=1&type=AADHAAR' as Href,
  },
  {
    type: 'SELFIE',
    title: 'Profile photo',
    photoKeys: ['profile.photo'],
    route: '/register-photo',
  },
];

const BADGES: Record<StepState, { label: string; tone: StatusTagTone }> = {
  todo: { label: 'Not added', tone: 'neutral' },
  selected: { label: 'Added', tone: 'neutral' },
  review: { label: 'In review', tone: 'warning' },
  verified: { label: 'Verified', tone: 'success' },
  rejected: { label: 'Fix needed', tone: 'danger' },
};

/** The documents on file, each with its status, signed photo thumbnails, and Update button. */
export function MyDocumentsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  const { data: docs, isPending, isError, error, refetch } = useDriverDocuments();
  const { data: eligibility, refetch: refetchEligibility } = usePartnerEligibility();

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([refetch({ throwOnError: true }), refetchEligibility({ throwOnError: true })]),
    );

  // Back from an update: show the new status.
  useFocusEffect(
    useCallback(() => {
      void refetch();
      void refetchEligibility();
    }, [refetch, refetchEligibility]),
  );

  // Already on My documents: drop the "Open My documents" pointer the messages end with.
  const warningMessages = eligibilityMessages(eligibility?.warnings ?? []).map((msg) =>
    msg.replace(/\s*Open My documents( to [^.]*)?\.$/, '').trim(),
  );

  // A fleet owner is not asked for a licence; it is listed only if they sent one.
  // A rider's profile photo is on My profile.
  const entries = DOCUMENTS.filter(
    (d) =>
      !(isOwner && d.type === 'DRIVING_LICENCE' && !findDocument(docs, d.type)) &&
      !(!isOwner && d.type === 'SELFIE'),
  );

  const openUpdate = (entry: DocumentEntry, state: StepState) => {
    if (state !== 'verified') {
      router.push(entry.route);
      return;
    }
    Alert.alert(
      `Replace ${entry.title}?`,
      'The new one has to be verified again. You may not be able to go online until it is.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Replace', onPress: () => router.push(entry.route) },
      ],
    );
  };

  return (
    <SetupScreenLayout title="My documents" subtitle="What you have sent, and its status">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-3 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 28 }}
        showsVerticalScrollIndicator={false}
      >
        {isPending ? <AppSpinner size="large" /> : null}
        {isError && !docs ? (
          <AppView className="items-center gap-3 py-6">
            <AppText className="text-center text-muted">{getErrorMessage(error)}</AppText>
            <Button label="Retry" variant="outline" size="sm" onPress={() => void refetch()} />
          </AppView>
        ) : null}

        {warningMessages.length > 0 ? (
          <AppView className="gap-1.5 rounded-2xl border border-warning/30 bg-warning-soft p-4">
            <AppView row className="items-center gap-2">
              <Icon name="exclamationmark.triangle.fill" size={16} tone="warning" />
              <AppText className="text-label-sm font-extrabold text-warning">
                Upcoming requirement
              </AppText>
            </AppView>
            {warningMessages.map((msg) => (
              <AppText key={msg} className="text-paragraph-xs text-foreground-secondary">
                • {msg}
              </AppText>
            ))}
          </AppView>
        ) : null}

        {docs
          ? entries.map((entry) => {
              const doc = findDocument(docs, entry.type);
              const state = documentState(doc?.status);
              const badge = BADGES[state];
              const localFront = entry.photoKeys[0] ? readSubmittedPhoto(entry.photoKeys[0]) : null;
              const localBack = entry.photoKeys[1] ? readSubmittedPhoto(entry.photoKeys[1]) : null;
              // Prefer backend signed URLs so partners switching/reinstalling phones see thumbnails.
              const frontThumb = state === 'todo' ? null : (doc?.frontUrl ?? localFront);
              const backThumb = state === 'todo' ? null : (doc?.backUrl ?? localBack);
              const photos = [frontThumb, backThumb];
              const labels = backThumb
                ? [t('ocr.frontSide'), t('ocr.backSide')]
                : frontThumb && entry.photoKeys.length > 1
                  ? [t('ocr.frontSide')]
                  : undefined;

              const verifiedDigitally =
                !frontThumb &&
                !backThumb &&
                (doc?.verificationSource === 'DIGILOCKER' ||
                  doc?.verificationSource === 'PROVIDER');

              const details = [
                doc?.identifierMasked,
                doc?.expiryDate
                  ? `Valid till ${doc.expiryDate.split('-').reverse().join('/')}`
                  : null,
              ].filter(Boolean);

              return (
                <AppView
                  key={entry.type}
                  className="gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
                >
                  <AppView row className="items-start justify-between gap-3">
                    <AppView className="flex-1">
                      <AppText className="text-label-md font-bold text-foreground">
                        {entry.title}
                      </AppText>
                      {details.length > 0 ? (
                        <AppText className="mt-0.5 text-label-sm text-muted">
                          {details.join(' · ')}
                        </AppText>
                      ) : null}
                    </AppView>
                    <StatusTag label={badge.label} tone={badge.tone} />
                  </AppView>

                  {state === 'rejected' && doc?.rejectionReason ? (
                    <AppView
                      row
                      className="items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2"
                    >
                      <Icon name="exclamationmark.circle.fill" size={15} tone="danger" />
                      <AppText className="flex-1 text-paragraph-xs font-medium text-danger">
                        {doc.rejectionReason}
                      </AppText>
                    </AppView>
                  ) : null}

                  {photos.some(Boolean) ? (
                    <SubmittedPhotos uris={photos} labels={labels} />
                  ) : verifiedDigitally ? (
                    <AppView
                      row
                      className="items-center gap-2 rounded-xl border border-success/25 bg-success-soft px-3 py-2"
                    >
                      <Icon name="checkmark.seal.fill" size={16} tone="success" />
                      <AppText className="flex-1 text-label-xs font-semibold text-success">
                        {doc?.verificationSource === 'DIGILOCKER'
                          ? 'Verified digitally via DigiLocker'
                          : 'Verified digitally with government records'}
                      </AppText>
                    </AppView>
                  ) : state !== 'todo' ? (
                    <AppText className="text-label-xs text-muted">
                      Submitted and on file with RYNO.
                    </AppText>
                  ) : null}

                  <Button
                    variant="outline"
                    size="sm"
                    label={state === 'todo' ? 'Add' : 'Update'}
                    accessibilityLabel={`${state === 'todo' ? 'Add' : 'Update'} ${entry.title}`}
                    onPress={() => openUpdate(entry, state)}
                  />
                </AppView>
              );
            })
          : null}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
