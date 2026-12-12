import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Icon,
  StatusTag,
} from '@/components/ui';
import { usePartnerAgreement } from '@/hooks/use-content';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { ApiError } from '@/lib/api/api-error';
import { formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';

interface AgreementSection {
  heading: string;
  body: string;
}

const FALLBACK_VERSION = '2026-01';

const FALLBACK_SECTIONS: AgreementSection[] = [
  {
    heading: '1. Partner Eligibility & KYC Verification',
    body: 'Partners must be at least 18 years old and hold valid government-issued identity documents, PAN, and an active driving licence for the vehicle class operated. RYNO verifies submitted documents before activating delivery eligibility.',
  },
  {
    heading: '2. Vehicle Compliance & Road Safety',
    body: 'You must maintain a valid Registration Certificate (RC), motor insurance, Pollution Under Control (PUC) certificate (unless electric), and any applicable commercial permit or fitness certificate. Keep your vehicle roadworthy and follow all traffic laws.',
  },
  {
    heading: '3. Deliveries & Service Standards',
    body: 'Handle all goods safely from pickup to drop, verify pickup and drop OTP codes with the customer or recipient, and collect only the authorized amount displayed in the RYNO Partner app.',
  },
  {
    heading: '4. Earnings, Commission & Payouts',
    body: 'Trip earnings, applicable platform commissions, customer tips (100% credited to you), and incentives are reflected transparently in your earnings statement and wallet. Verified bank accounts are used for payouts.',
  },
  {
    heading: '5. Fleet Partnerships',
    body: 'If you drive a fleet-owned vehicle, trip settlements and vehicle documentation are governed by your fleet arrangement shown in the app. Fleet owners are responsible for vehicle compliance and driver authorization.',
  },
  {
    heading: '6. Privacy, Conduct & Account Closure',
    body: 'Customer contact details and addresses are provided strictly to fulfill assigned deliveries. You may close your partner account at any time from Account > Delete account once active trips and wallet dues are settled.',
  },
];

/** Renders the RYNO Partner Agreement from GET /content/partner_agreement with clean offline fallback. */
export function PartnerAgreementScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const query = usePartnerAgreement();
  const { refreshing, refresh } = usePullToRefresh();

  const onRefresh = () => void refresh(() => Promise.all([query.refetch({ throwOnError: true })]));

  const page = query.data;
  const liveParagraphs = page?.body
    ? page.body
        .split(/\n{2,}/)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
    : [];
  const hasLiveContent = liveParagraphs.length > 0;

  const isNetworkFailure =
    query.isError && !(query.error instanceof ApiError && query.error.status === 404);

  const versionLabel = page?.version ? `Version ${page.version}` : `Version ${FALLBACK_VERSION}`;
  const updatedLabel = page?.updatedAt ? `Updated ${formatShortDate(page.updatedAt)}` : null;
  const subtitle = updatedLabel ? `${versionLabel} · ${updatedLabel}` : versionLabel;

  return (
    <SetupScreenLayout title={page?.title || t('auth.partnerAgreement')} subtitle={subtitle}>
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        contentContainerClassName="gap-4 px-5 pt-5"
        showsVerticalScrollIndicator={false}
      >
        {query.isLoading ? (
          <AppView className="items-center justify-center gap-3 py-16">
            <AppSpinner size="large" />
            <AppText className="text-paragraph-sm text-muted">{t('common.loading')}</AppText>
          </AppView>
        ) : (
          <>
            {isNetworkFailure ? (
              <AppView
                row
                className="items-center gap-2.5 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3"
              >
                <Icon name="wifi.slash" size={16} tone="warning" />
                <AppText className="flex-1 text-paragraph-xs text-foreground-secondary">
                  Showing standard partner agreement while offline. Pull down to refresh.
                </AppText>
              </AppView>
            ) : null}

            <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
              <AppView row className="mb-4 items-center gap-3">
                <AppView className="size-10 items-center justify-center rounded-2xl bg-brand-soft">
                  <Icon name="doc.text.fill" size={20} tone="brand" />
                </AppView>
                <AppView className="min-w-0 flex-1">
                  <AppText className="text-label-md font-extrabold text-foreground">
                    {page?.title || t('auth.partnerAgreement')}
                  </AppText>
                  <AppText className="mt-0.5 text-label-xs text-muted">{subtitle}</AppText>
                </AppView>
                <StatusTag label={versionLabel} tone="neutral" />
              </AppView>

              {hasLiveContent ? (
                <AppView className="gap-4">
                  {liveParagraphs.map((paragraph, index) => (
                    <AppView
                      key={index}
                      className={
                        index < liveParagraphs.length - 1
                          ? 'border-b border-divider pb-4'
                          : undefined
                      }
                    >
                      <AppText className="text-paragraph-sm text-foreground-secondary">
                        {paragraph}
                      </AppText>
                    </AppView>
                  ))}
                </AppView>
              ) : (
                <AppView className="gap-4">
                  {FALLBACK_SECTIONS.map((section, index) => (
                    <AppView
                      key={section.heading}
                      className={
                        index < FALLBACK_SECTIONS.length - 1
                          ? 'gap-1.5 border-b border-divider pb-4'
                          : 'gap-1.5'
                      }
                    >
                      <AppText className="text-label-sm font-bold text-foreground">
                        {section.heading}
                      </AppText>
                      <AppText className="text-paragraph-sm text-foreground-secondary">
                        {section.body}
                      </AppText>
                    </AppView>
                  ))}
                </AppView>
              )}
            </AppView>

            <AppText className="px-2 text-center text-paragraph-xs text-muted">
              Continuing to use the RYNO Partner app confirms your acceptance of these terms.
            </AppText>
          </>
        )}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
