import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppSheetModal,
  AppSpinner,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  ScreenHeader,
  TextField,
} from '@/components/ui';
import { switchDashboardRole } from '@/features/fleet/switch-role';
import { useRegistrationStore } from '@/features/registration/use-registration-store';
import { getErrorMessage } from '@/lib/api/api-error';
import { cityApi, type CityMatch, type CitySuggestion } from '@/lib/api/city';
import { Alert } from '@/lib/app-alert';
import { useTranslation } from '@/lib/i18n';

import { useCityStore } from '../use-city-store';

/** After login, before the role choice: the city the partner will work in. */
export function SelectCityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const saved = useCityStore((s) => s.city);
  const setCity = useCityStore((s) => s.setCity);
  const [picked, setPicked] = useState<CityMatch | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // Invited by a fleet owner: they drive the owner's vehicle, so no role or vehicle type to pick.
  const invitedBy = useRegistrationStore((s) => s.fleetInviteCompany);

  const detected = useQuery({
    queryKey: ['city', 'detect'],
    queryFn: cityApi.detect,
    // Shown instantly when this device detected the city before; no new API calls.
    initialData: cityApi.cached() ?? undefined,
    enabled: !saved,
    retry: false,
    staleTime: Infinity,
  });

  const city: CityMatch | null =
    picked ??
    (saved ? { name: saved.name, marketCode: saved.marketCode } : (detected.data ?? null));
  const detecting = !picked && !saved && detected.isLoading;
  const notServiceable = city !== null && !city.marketCode;

  const handleConfirm = () => {
    if (!city?.marketCode) return;
    setCity({ name: city.name, marketCode: city.marketCode });
    if (invitedBy) {
      switchDashboardRole('driver');
      router.push('/(auth)/onboarding');
      return;
    }
    router.push('/(auth)/choose-role');
  };

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <ScreenHeader title={t('auth.cityTitle')} variant="transparent" />

      <AppView className="flex-1 px-5 pt-3">
        {invitedBy ? (
          <AppView className="mb-5 flex-row items-center gap-3 rounded-2xl border border-brand-border bg-brand-soft p-4">
            <Icon name="building.2" size={24} tone="brand" />
            <AppView className="flex-1">
              <AppText className="text-label-md font-bold text-foreground">
                {invitedBy} invited you
              </AppText>
              <AppText className="mt-0.5 text-paragraph-sm text-muted">
                You will drive their vehicle. Confirm your city, then add your details.
              </AppText>
            </AppView>
          </AppView>
        ) : null}

        <AppView className="size-16 items-center justify-center rounded-2xl bg-brand-soft">
          <Icon name="mappin.circle.fill" size={34} tone="brand" />
        </AppView>
        <AppText className="mt-5 text-label-lg font-bold text-foreground">
          {t('auth.citySubtitle')}
        </AppText>

        <AppView
          className={`mt-4 flex-row items-center gap-3 rounded-2xl border px-4 py-4 shadow-card-subtle ${
            notServiceable ? 'border-danger/40 bg-danger-soft' : 'border-brand-border bg-brand-soft'
          }`}
        >
          {detecting ? (
            <>
              <AppSpinner size="small" />
              <AppText className="flex-1 text-paragraph-md text-muted">Finding your city…</AppText>
            </>
          ) : (
            <>
              <Icon name="location" size={22} tone={notServiceable ? 'danger' : 'brand'} />
              <AppText className="flex-1 text-label-lg font-bold text-foreground" numberOfLines={1}>
                {city?.name ?? 'Choose your city'}
              </AppText>
              {/* Only Bengaluru is served, so a served city needs no CHANGE (QA list, 29 Nov). */}
              {!city || notServiceable ? (
                <AppPressable
                  onPress={() => setSearchOpen(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <AppText className="text-label-xs font-bold tracking-wide text-brand underline">
                    {city ? 'CHANGE' : 'SELECT'}
                  </AppText>
                </AppPressable>
              ) : null}
            </>
          )}
        </AppView>

        {notServiceable ? (
          <AppText className="mt-2 text-paragraph-sm font-medium text-danger">
            {`RYNO is not available in ${city?.name} yet. Choose another city.`}
          </AppText>
        ) : null}
        {detected.isError && !city ? (
          <AppText className="mt-2 text-paragraph-sm text-muted">
            Could not detect your location. Tap SELECT to search for your city.
          </AppText>
        ) : null}
      </AppView>

      <AppView style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }} className="px-5 pt-3">
        <Button
          variant="primary"
          shape="rounded"
          label={t('common.continue')}
          onPress={handleConfirm}
          disabled={!city?.marketCode}
          size="lg"
        />
      </AppView>

      <CitySearchModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        onPick={(match) => {
          setPicked(match);
          setSearchOpen(false);
        }}
      />
    </AppView>
  );
}

function CitySearchModal({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (city: CityMatch) => void;
}) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [resolving, setResolving] = useState<string | null>(null);

  // Wait for a pause in typing before searching: each search is a billed maps call.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const results = useQuery({
    queryKey: ['city', 'search', query],
    queryFn: ({ signal }) => cityApi.search(query, signal),
    enabled: query.length >= 2,
  });

  const pick = async (s: CitySuggestion) => {
    setResolving(s.id);
    try {
      const match = await cityApi.resolve(s);
      if (!match.marketCode) {
        Alert.alert('Not available yet', `RYNO is not available in ${s.name} yet.`);
        return;
      }
      onPick(match);
      setText('');
    } catch (e) {
      Alert.alert('Could not select city', getErrorMessage(e));
    } finally {
      setResolving(null);
    }
  };

  return (
    <AppSheetModal
      visible={visible}
      onClose={onClose}
      title="Search city"
      subtitle="Select an operating city where you plan to drive."
      keyboardAware
      className="max-h-[85%]"
    >
      <TextField
        variant="outlined"
        value={text}
        onChangeText={setText}
        placeholder="Type your city name"
        autoFocus
        autoCorrect={false}
        leading={<Icon name="magnifyingglass" size={18} tone="icon-subtle" />}
        inputClassName="ml-2"
      />
      <AppScrollView
        className="mt-3 flex-initial max-h-[340px]"
        contentContainerClassName="gap-2 pb-4"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {results.isFetching ? <AppSpinner className="mt-6" /> : null}
        {(results.data ?? []).map((s) => (
          <AppPressable
            key={s.id}
            onPress={() => pick(s)}
            disabled={resolving !== null}
            pressScale={0.98}
            className="flex-row items-center gap-3 rounded-2xl border border-divider bg-background px-4 py-3.5 active:bg-surface-muted"
          >
            <Icon name="location" size={18} tone="brand" />
            <AppView className="min-w-0 flex-1">
              <AppText className="text-label-md font-bold text-foreground">{s.name}</AppText>
              <AppText className="text-paragraph-xs text-muted" numberOfLines={1}>
                {s.address}
              </AppText>
            </AppView>
            {resolving === s.id ? <AppSpinner size="small" /> : null}
          </AppPressable>
        ))}
        {query.length >= 2 && results.isSuccess && results.data.length === 0 ? (
          <AppText className="mt-6 text-center text-paragraph-sm text-muted">
            No matching city found.
          </AppText>
        ) : null}
      </AppScrollView>
    </AppSheetModal>
  );
}
