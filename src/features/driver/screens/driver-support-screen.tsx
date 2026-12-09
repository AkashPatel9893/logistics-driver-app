import { useRouter } from 'expo-router';
import { Linking } from 'react-native';

import { Alert } from '@/lib/app-alert';

import {
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  Icon,
} from '@/components/ui';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useSupportInfo } from '@/hooks/use-content';
import { useActiveJob } from '@/hooks/use-jobs';
import { useSos } from '@/hooks/use-support';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { ApiError, getErrorMessage, toApiError } from '@/lib/api/api-error';

import { SetupScreenLayout } from '../components/setup-screen-layout';

/** India's national emergency number. */
const EMERGENCY_NUMBER = '112';

export function DriverSupportScreen() {
  const { data: support, refetch } = useSupportInfo();
  const router = useRouter();
  const sos = useSos();
  // SOS is about a trip: riders always see it, a fleet owner only while driving one.
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  const { data: activeJob, refetch: refetchActiveJob } = useActiveJob();
  const showSos = !isOwner || Boolean(activeJob);

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([refetch({ throwOnError: true }), refetchActiveJob({ throwOnError: true })]),
    );

  const callEmergency = () => Linking.openURL(`tel:${EMERGENCY_NUMBER}`);
  // wa.me takes the number with its country code and no "+".
  const whatsappDigits = support?.whatsapp.replace(/\D/g, '') ?? '';
  const openUrl = (url: string) =>
    Linking.openURL(url).catch(() =>
      Alert.alert('Could not open the link', 'Try again, or call partner care instead.'),
    );

  // The safety team only hears about trips in progress; 112 is always offered as well.
  const sendSos = () =>
    sos.mutate(undefined, {
      onSuccess: (incident) =>
        Alert.alert(
          'Safety team alerted',
          `Reference ${incident.number}. They can see your location. If you are in danger, call ${EMERGENCY_NUMBER} now.`,
          [
            { text: 'OK', style: 'cancel' },
            { text: `Call ${EMERGENCY_NUMBER}`, onPress: callEmergency },
          ],
        ),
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

  return (
    <SetupScreenLayout title="Help & support" subtitle="Partner care and common questions">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="rounded-3xl border border-brand/20 bg-card p-5 shadow-sm">
          <AppText className="text-[16px] font-extrabold text-foreground">Partner care</AppText>
          <AppText className="mt-0.5 text-[12px] text-muted">
            {support ? `${support.phone} · ${support.email}` : 'Loading contact details…'}
          </AppText>
          <AppView row className="mt-4 gap-3">
            <AppPressable
              onPress={() => support && Linking.openURL(`tel:${support.phone}`)}
              disabled={!support}
              pressScale={0.96}
              className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-brand py-3 shadow-md active:bg-brand/90"
            >
              <Icon name="phone.fill" size={16} color="#ffffff" />
              <AppText className="text-[14px] font-bold text-white">Call</AppText>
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

        <AppPressable
          onPress={() => router.push('/support-tickets')}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <Icon name="message.fill" size={18} tone="brand" />
          <AppView className="flex-1">
            <AppText className="text-[14px] font-bold text-foreground">My requests</AppText>
            <AppText className="text-[12px] text-muted">
              Message partner care and track replies
            </AppText>
          </AppView>
          <Icon name="chevron.right" size={16} tone="icon-subtle" />
        </AppPressable>

        {support?.faqUrl ? (
          <AppPressable
            onPress={() => openUrl(support.faqUrl)}
            className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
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
            onPress={() =>
              Alert.alert('Emergency SOS', 'Alert the Ryno safety team about your current trip?', [
                { text: 'Cancel', style: 'cancel' },
                { text: `Call ${EMERGENCY_NUMBER}`, onPress: callEmergency },
                { text: 'Alert safety team', style: 'destructive', onPress: sendSos },
              ])
            }
            disabled={sos.isPending}
            className="flex-row items-center gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-4"
          >
            <AppView className="h-10 w-10 items-center justify-center rounded-full bg-red-500/20">
              <Icon name="exclamationmark.triangle.fill" size={20} color="#ef4444" />
            </AppView>
            <AppView className="flex-1">
              <AppText className="text-[14px] font-bold text-red-600 dark:text-red-400">
                Emergency SOS
              </AppText>
              <AppText className="text-[12px] text-red-600/80 dark:text-red-400/80">
                {sos.isPending
                  ? 'Alerting the safety team…'
                  : `Accident or safety issue — alerts our team or calls ${EMERGENCY_NUMBER}`}
              </AppText>
            </AppView>
          </AppPressable>
        ) : null}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
