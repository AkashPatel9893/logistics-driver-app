import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAvoidingView,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  TextField,
} from '@/components/ui';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useSupportInfo } from '@/hooks/use-content';
import { useActiveJob } from '@/hooks/use-jobs';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useIncidentStatus, useSos } from '@/hooks/use-support';
import { ApiError, getErrorMessage, toApiError } from '@/lib/api/api-error';
import {
  clearTrackedSosIncidentId,
  getTrackedSosIncidentId,
  type Incident,
} from '@/lib/api/safety';
import { Alert } from '@/lib/app-alert';
import { formatDayTime } from '@/lib/format';

import { SetupScreenLayout } from '../components/setup-screen-layout';

/** India's national emergency number. */
const EMERGENCY_NUMBER = '112';

function incidentStatusLabel(status: string): string {
  const text = status.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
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
      className={`rounded-3xl border p-4 ${
        done ? 'border-border bg-surface' : 'border-danger-border bg-danger-soft'
      }`}
    >
      <AppView row className="items-center justify-between gap-2">
        <AppView row className="items-center gap-2">
          <Icon
            name={done ? 'checkmark.shield.fill' : 'exclamationmark.shield.fill'}
            size={18}
            tone={done ? 'success' : 'danger'}
          />
          <AppText
            className={`text-[14px] font-extrabold ${done ? 'text-foreground' : 'text-danger'}`}
          >
            {done ? 'SOS incident resolved' : 'Active SOS alert'}
          </AppText>
        </AppView>

        <AppView className={`rounded-full px-2.5 py-1 ${done ? 'bg-success/15' : 'bg-danger/15'}`}>
          <AppText className={`text-[11px] font-bold ${done ? 'text-success' : 'text-danger'}`}>
            {incidentStatusLabel(incident.status)}
          </AppText>
        </AppView>
      </AppView>

      <AppText className="mt-1.5 text-[12px] font-semibold text-foreground">
        Reference {incident.number}
        {incident.createdAt ? ` · ${formatDayTime(incident.createdAt)}` : ''}
      </AppText>

      <AppText className="mt-1 text-[12px] text-muted">
        {done
          ? incident.outcome
            ? `Outcome: ${incident.outcome}`
            : 'Our safety team has closed this alert.'
          : 'Our safety team has been alerted and can track your trip location.'}
      </AppText>

      <AppView row className="mt-3 gap-2.5">
        {!done ? (
          <AppPressable
            onPress={onCallEmergency}
            pressScale={0.96}
            className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-danger py-2.5"
          >
            <Icon name="phone.fill" size={14} tone="brand-foreground" />
            <AppText className="text-[12px] font-bold text-brand-foreground">
              Call {EMERGENCY_NUMBER}
            </AppText>
          </AppPressable>
        ) : null}

        <AppPressable
          onPress={onRefresh}
          disabled={refreshing}
          pressScale={0.96}
          className="flex-row items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2.5"
        >
          {refreshing ? (
            <AppSpinner size="small" />
          ) : (
            <Icon name="arrow.clockwise" size={14} tone="foreground" />
          )}
          <AppText className="text-[12px] font-bold text-foreground">Status</AppText>
        </AppPressable>

        {done ? (
          <AppPressable
            onPress={onDismiss}
            pressScale={0.96}
            className="flex-1 items-center justify-center rounded-xl border border-border bg-surface-muted py-2.5"
          >
            <AppText className="text-[12px] font-bold text-foreground">Dismiss</AppText>
          </AppPressable>
        ) : null}
      </AppView>
    </AppView>
  );
}

export function DriverSupportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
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
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        refetch({ throwOnError: true }),
        refetchActiveJob({ throwOnError: true }),
        ...(trackedIncidentId ? [incidentQuery.refetch()] : []),
      ]),
    );

  const callEmergency = () => Linking.openURL(`tel:${EMERGENCY_NUMBER}`);
  // wa.me takes the number with its country code and no "+".
  const whatsappDigits = support?.whatsapp.replace(/\D/g, '') ?? '';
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
    <SetupScreenLayout title="Help & support" subtitle="Partner care and common questions">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-4 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {/* Prominent 24×7 Support Assistant Live Chat hero card */}
        <AppPressable
          onPress={openLiveChat}
          pressScale={0.98}
          className="rounded-3xl border border-brand-border bg-brand-soft p-5 shadow-sm"
        >
          <AppView row className="items-center gap-3.5">
            <AppView className="h-12 w-12 items-center justify-center rounded-2xl bg-brand">
              <Icon name="sparkles" size={22} tone="brand-foreground" />
            </AppView>
            <AppView className="flex-1">
              <AppView row className="items-center gap-2">
                <AppText className="text-[16px] font-black text-foreground">
                  24×7 Support Assistant
                </AppText>
              </AppView>
              <AppText className="mt-0.5 text-[12px] text-muted">
                Instant help for trips, earnings & KYC, or connect directly to our support team
              </AppText>
            </AppView>
          </AppView>
          <AppView
            row
            className="mt-4 items-center justify-center gap-2 rounded-2xl bg-brand py-3 shadow-sm"
          >
            <Icon name="message.fill" size={16} tone="brand-foreground" />
            <AppText className="text-[14px] font-extrabold text-brand-foreground">
              Start live chat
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
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4"
        >
          <AppView className="h-10 w-10 items-center justify-center rounded-xl bg-brand-soft">
            <Icon name="doc.text.fill" size={18} tone="brand" />
          </AppView>
          <AppView className="flex-1">
            <AppText className="text-[14px] font-bold text-foreground">My tickets</AppText>
            <AppText className="text-[12px] text-muted">
              Track open requests, reply live, or raise a new ticket
            </AppText>
          </AppView>
          <Icon name="chevron.right" size={16} tone="icon-subtle" />
        </AppPressable>

        <AppView className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
          <AppText className="text-[16px] font-extrabold text-foreground">Partner care</AppText>
          <AppText className="mt-0.5 text-[12px] text-muted">
            {support ? `${support.phone} · ${support.email}` : 'Loading contact details…'}
          </AppText>
          <AppView row className="mt-4 gap-3">
            <AppPressable
              onPress={() => support && Linking.openURL(`tel:${support.phone}`)}
              disabled={!support}
              pressScale={0.96}
              className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-brand py-3 shadow-sm"
            >
              <Icon name="phone.fill" size={16} tone="brand-foreground" />
              <AppText className="text-[14px] font-bold text-brand-foreground">Call</AppText>
            </AppPressable>
            <AppPressable
              onPress={() => support && Linking.openURL(`mailto:${support.email}`)}
              disabled={!support}
              pressScale={0.96}
              className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-surface-muted py-3"
            >
              <Icon name="envelope.fill" size={16} tone="brand" />
              <AppText className="text-[14px] font-bold text-foreground">Email</AppText>
            </AppPressable>
            {whatsappDigits ? (
              <AppPressable
                onPress={() => openUrl(`https://wa.me/${whatsappDigits}`)}
                pressScale={0.96}
                className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-surface-muted py-3"
              >
                <Icon name="whatsapp" size={16} color="#25D366" />
                <AppText className="text-[14px] font-bold text-foreground">WhatsApp</AppText>
              </AppPressable>
            ) : null}
          </AppView>
        </AppView>

        {support?.faqUrl ? (
          <AppPressable
            onPress={() => openUrl(support.faqUrl)}
            pressScale={0.98}
            className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4"
          >
            <Icon name="questionmark.circle" size={18} tone="brand" />
            <AppView className="flex-1">
              <AppText className="text-[14px] font-bold text-foreground">Help articles</AppText>
              <AppText className="text-[12px] text-muted">Answers to common questions</AppText>
            </AppView>
            <Icon name="chevron.right" size={16} tone="icon-subtle" />
          </AppPressable>
        ) : null}

        {showSos ? (
          <AppPressable
            onPress={() => setSosModalVisible(true)}
            disabled={sos.isPending}
            pressScale={0.98}
            className="flex-row items-center gap-3 rounded-2xl border border-danger-border bg-danger-soft p-4"
          >
            <AppView className="h-10 w-10 items-center justify-center rounded-full bg-danger/15">
              <Icon name="exclamationmark.triangle.fill" size={20} tone="danger" />
            </AppView>
            <AppView className="flex-1">
              <AppText className="text-[14px] font-bold text-danger">Emergency SOS</AppText>
              <AppText className="text-[12px] text-danger/80">
                {sos.isPending
                  ? 'Alerting the safety team…'
                  : `Accident or safety issue — alerts our team or calls ${EMERGENCY_NUMBER}`}
              </AppText>
            </AppView>
            <Icon name="chevron.right" size={16} tone="danger" />
          </AppPressable>
        ) : null}
      </AppScrollView>

      <Modal
        visible={sosModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!sos.isPending) setSosModalVisible(false);
        }}
      >
        <AppKeyboardAvoidingView className="justify-end bg-black/50">
          <AppView
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
            className="rounded-t-3xl bg-background px-5 pt-5"
          >
            <AppView row className="items-center gap-3">
              <AppView className="h-10 w-10 items-center justify-center rounded-full bg-danger-soft">
                <Icon name="exclamationmark.triangle.fill" size={20} tone="danger" />
              </AppView>
              <AppView className="flex-1">
                <AppText className="text-[18px] font-extrabold text-foreground">
                  Emergency SOS
                </AppText>
                <AppText className="text-[12px] text-muted">
                  Alerts the RYNO safety team with your live trip location
                </AppText>
              </AppView>
            </AppView>

            <TextField
              variant="outlined"
              className="mt-4"
              label="Optional note"
              placeholder="Briefly describe what happened (optional)"
              value={sosNote}
              onChangeText={setSosNote}
              multiline
              maxLength={1000}
              inputClassName="min-h-20 text-top"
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
                label="Cancel"
                variant="outline"
                size="md"
                className="flex-1"
                disabled={sos.isPending}
                onPress={() => setSosModalVisible(false)}
              />
            </AppView>
          </AppView>
        </AppKeyboardAvoidingView>
      </Modal>
    </SetupScreenLayout>
  );
}
