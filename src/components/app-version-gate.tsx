import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal } from 'react-native';

import { AppPressable, AppText, AppView, Icon, StatusTag } from '@/components/ui';
import { contentApi, type AppVersionCheckResult } from '@/lib/api/content';

/** Matches backend `Cache-Control: max-age=60` on `GET /api/v1/app/version-check` (§12.6). */
const MIN_CHECK_INTERVAL_MS = 60_000;

/**
 * Startup & foreground app-version check (`GET /api/v1/app/version-check`).
 * - `FORCE`: non-dismissible blocking overlay until updated.
 * - `SOFT`: dismissible update prompt (dismissed once per session/version).
 * - `NONE`: renders nothing.
 */
export function AppVersionGate() {
  const [result, setResult] = useState<AppVersionCheckResult | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const lastCheckedAtRef = useRef(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    let active = true;
    const check = (force: boolean) => {
      const now = Date.now();
      if (inFlightRef.current) return;
      if (!force && now - lastCheckedAtRef.current < MIN_CHECK_INTERVAL_MS) return;
      inFlightRef.current = true;
      void contentApi
        .checkAppVersion()
        .then((next) => {
          lastCheckedAtRef.current = Date.now();
          if (active) setResult(next);
        })
        .catch(() => {
          // Offline or unreachable: never lock the driver out of the app.
        })
        .finally(() => {
          inFlightRef.current = false;
        });
    };

    check(true);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check(false);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  if (!result || result.update === 'NONE') return null;

  const isForce = result.update === 'FORCE';
  const versionKey = result.latestVersion ?? 'soft';
  if (!isForce && dismissedVersion === versionKey) return null;

  const handleOpenStore = () => {
    if (!result.updateUrl) return;
    void Linking.openURL(result.updateUrl).catch(() => undefined);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!isForce) setDismissedVersion(versionKey);
      }}
    >
      <AppView className="flex-1 items-center justify-center bg-black/60 px-7">
        <AppView className="w-full max-w-[400px] gap-4 rounded-3xl border border-divider bg-surface p-6 shadow-sheet">
          <AppView row className="items-center justify-between gap-2">
            <AppView className="size-12 items-center justify-center rounded-2xl bg-brand-soft">
              <Icon name="arrow.up.doc" size={24} tone="brand" />
            </AppView>
            {result.latestVersion ? (
              <StatusTag label={`v${result.latestVersion}`} tone="brand" />
            ) : null}
          </AppView>

          <AppView className="gap-1.5">
            <AppText className="text-heading-xs font-extrabold text-foreground">
              {isForce ? 'Update required' : 'Update available'}
            </AppText>
            <AppText className="text-paragraph-sm text-muted">
              {result.message ??
                (isForce
                  ? 'Please update the RYNO Partner app to the latest version to continue.'
                  : 'A newer version of RYNO Partner is available with fixes and improvements.')}
            </AppText>
          </AppView>

          <AppView className="mt-1 gap-2.5">
            {result.updateUrl ? (
              <AppPressable
                onPress={handleOpenStore}
                pressScale={0.97}
                accessibilityRole="button"
                className="items-center rounded-2xl bg-brand py-3.5"
              >
                <AppText className="text-label-md font-extrabold text-brand-foreground">
                  Update now
                </AppText>
              </AppPressable>
            ) : null}

            {!isForce ? (
              <AppPressable
                onPress={() => setDismissedVersion(versionKey)}
                pressScale={0.97}
                accessibilityRole="button"
                className="items-center rounded-2xl border border-divider bg-surface-muted py-3"
              >
                <AppText className="text-label-sm font-bold text-foreground">Later</AppText>
              </AppPressable>
            ) : null}
          </AppView>
        </AppView>
      </AppView>
    </Modal>
  );
}
