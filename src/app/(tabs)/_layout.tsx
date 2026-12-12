import { Redirect, Tabs, usePathname, useRouter, useSegments } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { FloatingTabBar, FloatingTabBarSpacer, type TabName } from '@/components/floating-tab-bar';
import { AppSpinner, AppView } from '@/components/ui';
import { useAuthStore } from '@/features/auth/use-auth-store';
import { useFleetSetup } from '@/features/fleet/use-fleet-setup';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useDriverProfile } from '@/hooks/use-driver';
import { useDriverRealtime } from '@/hooks/use-driver-realtime';
import { useActiveJob, useOffers } from '@/hooks/use-jobs';
import { useLocationReporter } from '@/hooks/use-location-reporter';
import {
  setBubbleJob,
  setBubbleOffers,
  setBubbleOnline,
  startBubbleTracking,
} from '@/lib/driver-bubble';
import { playRideAlert, stopRideAlert } from '@/lib/ride-alert-sound';
import { hideSplash, holdSplash } from '@/lib/splash';

/**
 * Offers already opened, shared app-wide: the tabs can be mounted more than once in the stack, and
 * each copy must not open the same offer again (two screens stacked on top of each other).
 */
const ringedOfferIds = new Set<string>();
const TAB_PATHS = new Set(['/', '/home', '/orders', '/account']);

/** User id for which we already ran the cold-launch active-trip resume (one-shot per app session). */
let resumedTripForUserId: string | null = null;

function activeJobRoute(
  status: string,
): '/pickup-verification' | '/drop-verification' | '/active-delivery' | null {
  switch (status) {
    case 'arrived_at_pickup':
      return '/pickup-verification';
    case 'arrived_at_drop':
    case 'awaiting_payment':
      return '/drop-verification';
    case 'heading_to_pickup':
    case 'pickup_complete':
      return '/active-delivery';
    default:
      return null;
  }
}

/** Background work for a signed-in driver: server pushes (SSE + Trip WS) and adaptive GPS reporting. */
function DriverSession({ userId }: { userId: string }) {
  const { data: profile } = useDriverProfile();
  const isOnline = profile?.isOnline ?? false;
  // The only place that polls these two; every other screen reads the cache.
  const { data: activeJob = null, isFetched: activeJobLoaded } = useActiveJob({ poll: true });
  const { data: offers } = useOffers(isOnline && !activeJob, { poll: true });

  useDriverRealtime(userId, { tripId: activeJob?.tripId, orderId: activeJob?.id });
  // GPS keeps running through a trip even if the driver shows offline: pickup and drop need a fix.
  useLocationReporter(isOnline || activeJob != null);

  const router = useRouter();
  const pathname = usePathname();
  const dashboardRole = useFleetStore((s) => s.dashboardRole);
  const wasRingingRef = useRef(false);

  // Silence any active incoming-ride chime if the session unmounts (e.g. sign-out).
  useEffect(() => () => stopRideAlert(), []);

  // Cold-launch resume: if the driver already has an active trip, jump straight to its current
  // screen once on launch (keeping Home in the back stack so Back still works).
  useEffect(() => {
    if (resumedTripForUserId === userId || !activeJobLoaded || dashboardRole !== 'driver') return;
    resumedTripForUserId = userId;
    if (!activeJob || !TAB_PATHS.has(pathname)) return;
    const route = activeJobRoute(activeJob.status);
    if (route) router.push(route);
  }, [activeJob, activeJobLoaded, dashboardRole, pathname, router, userId]);

  // A new offer rings with the native Ryno chime and opens the incoming offers queue from any tab.
  useEffect(() => {
    const liveOffers = offers ?? [];
    if (activeJob || dashboardRole !== 'driver' || liveOffers.length === 0) {
      if (wasRingingRef.current) {
        wasRingingRef.current = false;
        stopRideAlert();
      }
      return;
    }

    const unseen = liveOffers.filter((o) => !ringedOfferIds.has(o.id));
    if (unseen.length === 0) return;

    for (const offer of unseen) ringedOfferIds.add(offer.id);
    const hasPriority = unseen.some((o) => o.isPriority);
    wasRingingRef.current = true;
    playRideAlert({ priority: hasPriority, repeat: true });

    if (pathname !== '/incoming-job') {
      router.push({ pathname: '/incoming-job', params: { offerId: unseen[0].id } });
    }
  }, [activeJob, offers, pathname, router, dashboardRole]);

  // Floating bubble (Android): follows online state, the trip and new requests.
  useEffect(() => startBubbleTracking(), []);
  useEffect(() => setBubbleOnline(isOnline), [isOnline]);
  useEffect(() => setBubbleJob(activeJob), [activeJob]);
  useEffect(() => setBubbleOffers(offers ?? []), [offers]);
  return null;
}

/**
 * A fleet owner opens the dashboard only once Fleet setup is complete (company, verified ID and
 * bank account). If the check itself fails, the owner is let through rather than locked out by a
 * network error.
 */
function OwnerSetupGate({ children }: { children: ReactNode }) {
  const setup = useFleetSetup();
  // Spinner only until the first answer: a later refetch must not tear the dashboard down.
  const [settled, setSettled] = useState(false);
  if (!setup.loading && !settled) setSettled(true);
  // Keep the launch splash up instead of the spinner until the first answer.
  useEffect(() => {
    if (settled) hideSplash();
    else holdSplash();
  }, [settled]);
  if (setup.loading && !settled) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background">
        <AppSpinner size="large" />
      </AppView>
    );
  }
  if (!setup.error && !setup.complete) return <Redirect href={'/fleet-setup' as any} />;
  return <>{children}</>;
}

const TAB_NAMES: readonly TabName[] = ['home', 'orders', 'account'];

function isTabName(value: string | undefined): value is TabName {
  return TAB_NAMES.includes(value as TabName);
}

export default function TabsLayout() {
  const router = useRouter();
  const segments = useSegments();
  const isSignedIn = useAuthStore((state) => state.status === 'signIn');
  const isOnboarded = useAuthStore((state) => state.user?.isOnboarded === true);
  const userId = useAuthStore((state) => state.user?.id);
  const lastSegment = segments.at(-1);
  const dashboardRole = useFleetStore((s) => s.dashboardRole);
  const activeTab: TabName = isTabName(lastSegment) ? lastSegment : 'home';

  if (!isSignedIn) return <Redirect href="/" />;
  // Unfinished sign-up restarts at its first step, so every later screen has a real back stack.
  if (!isOnboarded) return <Redirect href={'/(auth)/select-city' as any} />;

  // Pre-KYC drivers stay on Home with an in-place verification status card (no double redirect loop).
  const dashboard = (
    <AppView className="flex-1 bg-background">
      {userId ? <DriverSession userId={userId} /> : null}
      <Tabs screenOptions={{ headerShown: false, tabBarStyle: { display: 'none' } }}>
        <Tabs.Screen name="home" />
        <Tabs.Screen name="orders" />
        <Tabs.Screen name="account" />
      </Tabs>
      <FloatingTabBarSpacer />
      <FloatingTabBar
        activeTab={activeTab}
        onTabChange={(tab) => {
          if (tab !== activeTab) router.navigate(`/${tab}`);
        }}
      />
    </AppView>
  );
  return dashboardRole === 'owner' ? <OwnerSetupGate>{dashboard}</OwnerSetupGate> : dashboard;
}
