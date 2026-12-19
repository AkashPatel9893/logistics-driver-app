import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ActionPill,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSheetModal,
  AppSpinner,
  AppText,
  AppView,
  Button,
  EmptyState,
  Icon,
  SectionLabel,
  StatusTag,
  TextField,
} from '@/components/ui';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useSupportInfo } from '@/hooks/use-content';
import { useActiveJob } from '@/hooks/use-jobs';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useIncidentStatus, useSafetyIncidents, useSos } from '@/hooks/use-support';
import { ApiError, getErrorMessage, toApiError } from '@/lib/api/api-error';
import {
  clearTrackedSosIncidentId,
  getTrackedSosIncidentId,
  safetyApi,
  type Incident,
} from '@/lib/api/safety';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import { formatDayTime } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { BRAND_COLORS } from '@/theme/colors';

import { SetupScreenLayout } from '../components/setup-screen-layout';

/** India's national emergency number. */
const EMERGENCY_NUMBER = '112';

function incidentStatusLabel(status: string): string {
  const text = status.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function incidentTypeLabel(type: string): string {
  switch (type.toUpperCase()) {
    case 'SOS':
      return 'Emergency SOS';
    case 'ACCIDENT':
      return 'Accident';
    case 'RUDE_BEHAVIOUR':
      return 'Rude behaviour';
    case 'OTHER':
      return 'Other safety issue';
    default: {
      const text = type.replace(/_/g, ' ').toLowerCase();
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
  }
}

function isIncidentTerminal(status: string): boolean {
  const upper = status.toUpperCase();
  return upper === 'RESOLVED' || upper === 'CLOSED';
}

function ActiveSosCard({
  incident,
  refreshing,
  onRefresh,
  onCallEmergency,
  onDismiss,
}: {
  incident: Incident;
  refreshing: boolean;
  onRefresh: () => void;
  onCallEmergency: () => void;
  onDismiss: () => void;
}) {
  const done = isIncidentTerminal(incident.status);
  return (
    <AppView
      className={cn(
        'rounded-3xl border p-4 shadow-card-subtle',
        done ? 'border-divider bg-surface' : 'border-danger-border bg-danger-soft',
      )}
    >
      <AppView row className="items-center justify-between gap-2">
        <AppView row className="min-w-0 flex-1 items-center gap-2">
          <Icon
            name={done ? 'checkmark.shield.fill' : 'exclamationmark.shield.fill'}
            size={18}
            tone={done ? 'success' : 'danger'}
          />
          <AppText
            className={cn('text-label-sm font-extrabold', done ? 'text-foreground' : 'text-danger')}
          >
            {done ? 'SOS incident resolved' : 'Active SOS alert'}
          </AppText>
        </AppView>

        <StatusTag
          label={incidentStatusLabel(incident.status)}
          tone={done ? 'success' : 'danger'}
        />
      </AppView>

      <AppText className="mt-1.5 text-label-xs font-semibold text-foreground">
        Reference {incident.number}
        {incident.createdAt ? ` · ${formatDayTime(incident.createdAt)}` : ''}
      </AppText>

      <AppText className="mt-1 text-paragraph-xs text-muted">
        {done
          ? incident.outcome
            ? `Outcome: ${incident.outcome}`
            : 'Our safety team has closed this alert.'
          : 'Our safety team has been alerted and can track your trip location.'}
      </AppText>

      <AppView row className="mt-3 gap-2">
        {!done ? (
          <ActionPill
            label={`Call ${EMERGENCY_NUMBER}`}
            icon="phone.fill"
            variant="danger"
            size="sm"
            onPress={onCallEmergency}
            className="flex-1"
          />
        ) : null}

        <ActionPill
          label="Status"
          icon="arrow.clockwise"
          variant="surface"
          size="sm"
          loading={refreshing}
          onPress={onRefresh}
        />

        {done ? (
          <ActionPill
            label="Dismiss"
            variant="muted"
            size="sm"
            onPress={onDismiss}
            className="flex-1"
          />
        ) : null}
      </AppView>
    </AppView>
  );
}

export function DriverSupportScreen() {
  // On a narrow screen (largest display size) Call / Email / WhatsApp can't share one line:
  // each takes a full row instead of breaking "WhatsApp" in two.
  const narrowContacts = useWindowDimensions().width < 360;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { data: support, refetch } = useSupportInfo();
  const sos = useSos();
  // SOS is about a trip: riders always see it, a fleet owner only while driving one.
  const dashboardRole = useFleetStore((s) => s.dashboardRole);
  const isOwner = dashboardRole === 'owner';
  const { data: activeJob, refetch: refetchActiveJob } = useActiveJob();
  const showSos = !isOwner || Boolean(activeJob);

  const [trackedIncidentId, setTrackedIncidentId] = useState<string | null>(() =>
    getTrackedSosIncidentId(),
  );
  const [sosModalVisible, setSosModalVisible] = useState(false);
  const [sosNote, setSosNote] = useState('');
  const [incidentsOpen, setIncidentsOpen] = useState(false);
  const [olderIncidents, setOlderIncidents] = useState<Incident[]>([]);
  const [nextCursorOverride, setNextCursorOverride] = useState<string | null | undefined>(
    undefined,
  );
  const [loadingMoreIncidents, setLoadingMoreIncidents] = useState(false);

  const incidentsQuery = useSafetyIncidents();
  const incidentHistory = (() => {
    const firstPage = incidentsQuery.data?.items ?? [];
    if (olderIncidents.length === 0) return firstPage;
    const seen = new Set(firstPage.map((item) => item.id));
    return [...firstPage, ...olderIncidents.filter((item) => !seen.has(item.id))];
  })();
  const incidentsNextCursor =
    nextCursorOverride !== undefined
      ? nextCursorOverride
      : (incidentsQuery.data?.nextCursor ?? null);

  const handleLoadOlderIncidents = async () => {
    if (!incidentsNextCursor || loadingMoreIncidents) return;
    setLoadingMoreIncidents(true);
    try {
      const page = await safetyApi.listIncidents({ cursor: incidentsNextCursor, limit: 20 });
      setOlderIncidents((prev) => [...prev, ...page.items]);
      setNextCursorOverride(page.nextCursor);
    } catch (error) {
      Alert.alert('Could not load older reports', getErrorMessage(error));
    } finally {
      setLoadingMoreIncidents(false);
    }
  };

  const incidentQuery = useIncidentStatus(trackedIncidentId);
  const incidentMissing =
    Boolean(trackedIncidentId) &&
    incidentQuery.isError &&
    (() => {
      const apiErr = toApiError(incidentQuery.error);
      return apiErr.status === 404 || apiErr.code === 'INCIDENT_NOT_FOUND';
    })();

  useEffect(() => {
    if (incidentMissing) {
      clearTrackedSosIncidentId();
    }
  }, [incidentMissing]);

  const activeIncident = incidentMissing ? null : incidentQuery.data;

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => {
    setOlderIncidents([]);
    setNextCursorOverride(undefined);
    void refresh(() =>
      Promise.all([
        refetch({ throwOnError: true }),
        refetchActiveJob({ throwOnError: true }),
        incidentsQuery.refetch(),
        ...(trackedIncidentId ? [incidentQuery.refetch()] : []),
      ]),
    );
  };

  const callEmergency = () => Linking.openURL(`tel:${EMERGENCY_NUMBER}`);
  const supportPhone = support?.phone ?? null;
  const supportEmail = support?.email ?? null;
  // wa.me takes the number with its country code and no "+".
  const whatsappDigits = support?.whatsapp?.replace(/\D/g, '') ?? '';
  const faqUrl = support?.faqUrl ?? null;
  const hasAnyDirectContact = Boolean(supportPhone || supportEmail || whatsappDigits);
  const contactSubtitle = [supportPhone, supportEmail].filter(Boolean).join(' · ');
  const openUrl = (url: string) =>
    Linking.openURL(url).catch(() =>
      Alert.alert('Could not open the link', 'Try again, or call partner care instead.'),
    );

  const openLiveChat = () => {
    if (activeJob?.id) {
      router.push(`/support-chat?orderId=${encodeURIComponent(activeJob.id)}` as Href);
    } else {
      router.push('/support-chat' as Href);
    }
  };

  // The safety team only hears about trips in progress; 112 is always offered as well.
  const sendSos = () => {
    const trimmed = sosNote.trim();
    sos.mutate(trimmed ? { note: trimmed } : undefined, {
      onSuccess: (incident) => {
        setSosModalVisible(false);
        setSosNote('');
        setTrackedIncidentId(incident.id);
        Alert.alert(
          'Safety team alerted',
          `Reference ${incident.number}. They can see your location. If you are in danger, call ${EMERGENCY_NUMBER} now.`,
          [
            { text: 'OK', style: 'cancel' },
            { text: `Call ${EMERGENCY_NUMBER}`, onPress: callEmergency },
          ],
        );
      },
      onError: (error) => {
        const apiError: ApiError = toApiError(error);
        const message =
          apiError.code === 'NO_ACTIVE_TRIP'
            ? `The safety team can be alerted during a trip. For an emergency now, call ${EMERGENCY_NUMBER}.`
            : getErrorMessage(error);
        Alert.alert('Could not alert the safety team', message, [
          { text: 'Close', style: 'cancel' },
          { text: `Call ${EMERGENCY_NUMBER}`, style: 'destructive', onPress: callEmergency },
        ]);
      },
    });
  };

  const dismissTrackedIncident = () => {
    clearTrackedSosIncidentId();
    setTrackedIncidentId(null);
  };

  return (
    <SetupScreenLayout title={t('support.title')} subtitle="Partner care and common questions">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        contentContainerClassName="gap-4 px-5 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {/* Prominent 24×7 Support Assistant Live Chat hero card */}
        <AppPressable
          onPress={openLiveChat}
          pressScale={0.98}
          className="rounded-3xl border border-brand-border bg-brand-soft p-5 shadow-card-subtle"
        >
          <AppView row className="items-center gap-3.5">
            <AppView className="size-12 items-center justify-center rounded-2xl bg-brand">
              <Icon name="sparkles" size={22} tone="brand-foreground" />
            </AppView>
            <AppView className="min-w-0 flex-1">
              <AppText className="text-label-md font-extrabold text-foreground">
                {t('support.liveChatTitle')}
              </AppText>
              <AppText className="mt-0.5 text-paragraph-xs text-muted">
                {t('support.liveChatSubtitle')}
              </AppText>
            </AppView>
          </AppView>
          <AppView
            row
            className="mt-4 items-center justify-center gap-2 rounded-2xl bg-brand py-3 shadow-card-subtle"
          >
            <Icon name="message.fill" size={16} tone="brand-foreground" />
            <AppText className="text-label-sm font-bold text-brand-foreground">
              {t('support.startLiveChat')}
            </AppText>
            <Icon name="arrow.right" size={15} tone="brand-foreground" />
          </AppView>
        </AppPressable>

        {/* Active SOS incident status card (when an SOS has been triggered) */}
        {activeIncident ? (
          <ActiveSosCard
            incident={activeIncident}
            refreshing={incidentQuery.isFetching}
            onRefresh={() => void incidentQuery.refetch()}
            onCallEmergency={callEmergency}
            onDismiss={dismissTrackedIncident}
          />
        ) : null}

        <AppPressable
          onPress={() => router.push('/support-tickets')}
          pressScale={0.98}
          className="flex-row items-center gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle active:bg-surface-muted"
        >
          <AppView className="size-10 items-center justify-center rounded-xl bg-brand-soft">
            <Icon name="doc.text.fill" size={18} tone="brand" />
          </AppView>
          <AppView className="min-w-0 flex-1">
            <AppText className="text-label-sm font-bold text-foreground">
              {t('support.myTickets')}
            </AppText>
            <AppText className="mt-0.5 text-label-xs text-muted">
              Track open requests, reply live, or raise a new ticket
            </AppText>
          </AppView>
          <Icon name="chevron.right" size={16} tone="icon-subtle" />
        </AppPressable>

        {/* My safety incident reports (`GET /partner/safety/incidents`, §12.5) */}
        <AppPressable
          onPress={() => setIncidentsOpen(true)}
          pressScale={0.98}
          className="flex-row items-center gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle active:bg-surface-muted"
        >
          <AppView className="size-10 items-center justify-center rounded-xl bg-brand-soft">
            <Icon name="exclamationmark.shield.fill" size={18} tone="brand" />
          </AppView>
          <AppView className="min-w-0 flex-1">
            <AppText className="text-label-sm font-bold text-foreground">
              {t('support.myIncidents')}
            </AppText>
            <AppText className="mt-0.5 text-label-xs text-muted">
              {incidentHistory.length > 0
                ? `${incidentHistory.length} safety report${incidentHistory.length === 1 ? '' : 's'} on file`
                : 'View your past SOS alerts and trip safety reports'}
            </AppText>
          </AppView>
          <Icon name="chevron.right" size={16} tone="icon-subtle" />
        </AppPressable>

        {/* Contact channels — only rendered when at least one channel is configured (§12.9) */}
        {!support || hasAnyDirectContact ? (
          <AppView>
            <SectionLabel className="mb-2 px-1">Partner care</SectionLabel>
            <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
              <AppText className="text-label-md font-extrabold text-foreground">
                Direct contact
              </AppText>
              <AppText className="mt-0.5 text-label-xs text-muted">
                {!support
                  ? 'Loading contact details…'
                  : contactSubtitle || 'Reach partner care on WhatsApp'}
              </AppText>
              {hasAnyDirectContact ? (
                <AppView className={narrowContacts ? 'mt-4 gap-2.5' : 'mt-4 flex-row gap-2.5'}>
                  {supportPhone ? (
                    <AppPressable
                      onPress={() => Linking.openURL(`tel:${supportPhone}`)}
                      pressScale={0.96}
                      className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-brand py-3 shadow-card-subtle"
                    >
                      <Icon name="phone.fill" size={16} tone="brand-foreground" />
                      <AppText
                        className="text-label-sm font-bold text-brand-foreground"
                        numberOfLines={1}
                      >
                        Call
                      </AppText>
                    </AppPressable>
                  ) : null}
                  {supportEmail ? (
                    <AppPressable
                      onPress={() => Linking.openURL(`mailto:${supportEmail}`)}
                      pressScale={0.96}
                      className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl border border-divider bg-surface-muted py-3 active:bg-border"
                    >
                      <Icon name="envelope.fill" size={16} tone="brand" />
                      <AppText
                        className="text-label-sm font-bold text-foreground"
                        numberOfLines={1}
                      >
                        Email
                      </AppText>
                    </AppPressable>
                  ) : null}
                  {whatsappDigits ? (
                    <AppPressable
                      onPress={() => openUrl(`https://wa.me/${whatsappDigits}`)}
                      pressScale={0.96}
                      className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl border border-divider bg-surface-muted py-3 active:bg-border"
                    >
                      <Icon name="whatsapp" size={16} color={BRAND_COLORS.whatsappGreen} />
                      <AppText
                        className="text-label-sm font-bold text-foreground"
                        numberOfLines={1}
                      >
                        WhatsApp
                      </AppText>
                    </AppPressable>
                  ) : null}
                </AppView>
              ) : null}
            </AppView>
          </AppView>
        ) : null}

        {/* Learning & Resources */}
        <AppView className="gap-3">
          <SectionLabel className="mb-0 px-1">Guides & safety</SectionLabel>

          {faqUrl ? (
            <AppPressable
              onPress={() => openUrl(faqUrl)}
              pressScale={0.98}
              className="flex-row items-center gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle active:bg-surface-muted"
            >
              <AppView className="size-10 items-center justify-center rounded-xl bg-brand-soft">
                <Icon name="questionmark.circle" size={18} tone="brand" />
              </AppView>
              <AppView className="min-w-0 flex-1">
                <AppText className="text-label-sm font-bold text-foreground">Help articles</AppText>
                <AppText className="mt-0.5 text-label-xs text-muted">
                  Answers to common questions
                </AppText>
              </AppView>
              <Icon name="chevron.right" size={16} tone="icon-subtle" />
            </AppPressable>
          ) : null}

          {/* Training & safety videos — Coming soon (non-interactive until hosted on backend) */}
          <AppView
            row
            accessible
            accessibilityLabel={`Training and safety videos, ${t('common.comingSoon')}`}
            className="items-center gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
          >
            <AppView className="size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft">
              <Icon name="play.circle.fill" size={20} tone="brand" />
            </AppView>
            <AppView className="min-w-0 flex-1">
              <AppText className="text-label-sm font-bold text-foreground">
                Training & safety videos
              </AppText>
              <AppText className="mt-0.5 text-label-xs text-muted">
                Short guides for pickups, safety & payouts
              </AppText>
            </AppView>
            <StatusTag label={t('common.soon')} tone="brand" />
          </AppView>

          {showSos ? (
            <AppPressable
              onPress={() => setSosModalVisible(true)}
              disabled={sos.isPending}
              pressScale={0.98}
              className="flex-row items-center gap-3 rounded-2xl border border-danger-border bg-danger-soft p-4"
            >
              <AppView className="size-10 items-center justify-center rounded-full bg-danger/15">
                <Icon name="exclamationmark.triangle.fill" size={20} tone="danger" />
              </AppView>
              <AppView className="min-w-0 flex-1">
                <AppText className="text-label-sm font-bold text-danger">Emergency SOS</AppText>
                <AppText className="mt-0.5 text-label-xs text-danger/80">
                  {sos.isPending
                    ? 'Alerting the safety team…'
                    : `Accident or safety issue — alerts our team or calls ${EMERGENCY_NUMBER}`}
                </AppText>
              </AppView>
              <Icon name="chevron.right" size={16} tone="danger" />
            </AppPressable>
          ) : null}
        </AppView>
      </AppScrollView>

      <AppSheetModal
        visible={incidentsOpen}
        onClose={() => setIncidentsOpen(false)}
        title={t('support.myIncidents')}
        subtitle="Your SOS alerts and trip safety reports"
        className="max-h-[85%]"
      >
        <AppScrollView
          className="flex-initial"
          showsVerticalScrollIndicator={false}
          contentContainerClassName="gap-3 pb-2"
        >
          {incidentsQuery.isLoading ? (
            <AppView className="items-center py-8">
              <AppSpinner size="small" />
            </AppView>
          ) : incidentsQuery.isError ? (
            <EmptyState
              icon="exclamationmark.circle.fill"
              title="Could not load incident reports"
              description={getErrorMessage(incidentsQuery.error)}
              actionLabel={t('common.retry')}
              onAction={() => void incidentsQuery.refetch()}
            />
          ) : incidentHistory.length === 0 ? (
            <EmptyState
              icon="checkmark.shield.fill"
              title="No incident reports yet"
              description="Any SOS alerts or trip safety problems you report will appear here."
            />
          ) : (
            <>
              {incidentHistory.map((item) => {
                const done = isIncidentTerminal(item.status);
                return (
                  <AppView
                    key={item.id}
                    className="gap-1.5 rounded-2xl border border-divider bg-surface-muted p-3.5"
                  >
                    <AppView row className="items-center justify-between gap-2">
                      <AppText className="flex-1 text-label-sm font-bold text-foreground">
                        {incidentTypeLabel(item.type)}
                      </AppText>
                      <StatusTag
                        label={incidentStatusLabel(item.status)}
                        tone={done ? 'success' : item.type === 'SOS' ? 'danger' : 'warning'}
                      />
                    </AppView>
                    <AppText className="text-label-xs font-semibold text-muted">
                      {item.number ? `Ref ${item.number}` : 'Incident'}
                      {item.createdAt ? ` · ${formatDayTime(item.createdAt)}` : ''}
                    </AppText>
                    {item.outcome ? (
                      <AppText className="text-paragraph-xs text-foreground-secondary">
                        Outcome: {item.outcome}
                      </AppText>
                    ) : null}
                  </AppView>
                );
              })}

              {incidentsNextCursor ? (
                <Button
                  variant="outline"
                  size="sm"
                  label={loadingMoreIncidents ? 'Loading…' : 'Load older reports'}
                  loading={loadingMoreIncidents}
                  disabled={loadingMoreIncidents}
                  onPress={() => void handleLoadOlderIncidents()}
                />
              ) : null}
            </>
          )}
        </AppScrollView>
      </AppSheetModal>

      <AppSheetModal
        visible={sosModalVisible}
        onClose={() => {
          if (!sos.isPending) setSosModalVisible(false);
        }}
        title="Emergency SOS"
        subtitle="Alerts the RYNO safety team with your live trip location"
        keyboardAware
      >
        <TextField
          variant="outlined"
          label="Optional note"
          placeholder="Briefly describe what happened (optional)"
          value={sosNote}
          onChangeText={setSosNote}
          multiline
          maxLength={1000}
          textAlignVertical="top"
          inputClassName="min-h-20 text-paragraph-sm"
        />

        <Button
          label={sos.isPending ? 'Alerting safety team…' : 'Alert safety team now'}
          variant="destructive"
          size="lg"
          className="mt-4"
          loading={sos.isPending}
          disabled={sos.isPending}
          onPress={sendSos}
        />
        <AppView row className="mt-2.5 gap-2.5">
          <Button
            label={`Call ${EMERGENCY_NUMBER}`}
            variant="secondary"
            size="md"
            className="flex-1"
            disabled={sos.isPending}
            onPress={callEmergency}
          />
          <Button
            label={t('common.cancel')}
            variant="outline"
            size="md"
            className="flex-1"
            disabled={sos.isPending}
            onPress={() => setSosModalVisible(false)}
          />
        </AppView>
      </AppSheetModal>
    </SetupScreenLayout>
  );
}
