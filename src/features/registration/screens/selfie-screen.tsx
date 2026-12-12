import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppPressable,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  StatusTag,
} from '@/components/ui';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';
import { getErrorMessage } from '@/lib/api/api-error';
import { cn } from '@/lib/cn';
import { goBack } from '@/lib/go-back';
import {
  SELFIE_MIN_DIMENSION_PX,
  validateSelfiePhoto,
  type SelfieQualityResult,
} from '@/lib/selfie-quality';

import { saveDraftPhoto } from '../drafts';
import { useSelfieStore } from '../use-selfie-store';

type Stage = 'intro' | 'camera' | 'review';

const TITLE = 'Take a selfie';
const SUBTITLE = 'Remove any helmet, sunglasses or mask. Your face should be clearly visible.';

/** Largest available "WxH" size at least 480×480 whose long side is at most 1600 px, if any. */
function pickPictureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((size) => {
      const [w, h] = size.split('x').map(Number);
      return { size, short: Math.min(w, h), long: Math.max(w, h), area: w * h };
    })
    .filter((s) => Number.isFinite(s.area) && s.short >= SELFIE_MIN_DIMENSION_PX && s.long <= 1600)
    .sort((a, b) => b.area - a.area);
  return parsed[0]?.size;
}

/** Drawn illustration: a phone showing a face inside the framed oval guide. */
function SelfieIllustration() {
  return (
    <AppView className="items-center">
      <AppView className="h-[230px] w-[134px] items-center rounded-[26px] border-[5px] border-foreground-emphasis bg-surface-muted pt-2">
        <AppView className="h-[6px] w-10 rounded-full bg-foreground-emphasis" />
        <AppView className="mt-5 h-[128px] w-[96px] items-center justify-center rounded-[48px] border-2 border-dashed border-brand bg-brand-soft">
          <Icon name="person.fill" size={58} tone="brand" />
        </AppView>
        <AppView className="mt-4 h-8 w-8 rounded-full border-[3px] border-foreground-emphasis bg-surface" />
      </AppView>
      <AppView row className="mt-6 flex-wrap justify-center gap-4">
        {['No helmet', 'No sunglasses', 'Good light'].map((tip) => (
          <AppView key={tip} row className="items-center gap-1">
            <Icon name="checkmark.circle.fill" size={14} tone="success" />
            <AppText className="text-label-xs font-semibold text-foreground-secondary">
              {tip}
            </AppText>
          </AppView>
        ))}
      </AppView>
    </AppView>
  );
}

/**
 * Selfie for "Photo and name": intro tips, front camera with a framed oval face guide,
 * client-side quality/resolution/format gate, and review with explicit error & retake recovery.
 */
export function SelfieScreen() {
  const router = useRouter();
  // From Documents: continue to Profile information. From that screen (retake): just go back.
  const { next } = useLocalSearchParams<{ next?: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  // Portrait oval dimensions (1 : 1.26 ratio) bounded safely for compact Android & small iPhones.
  const ovalWidth = Math.max(196, Math.min(width - 80, Math.round(height * 0.29), 268));
  const ovalHeight = Math.round(ovalWidth * 1.26);
  const guideWidth = Math.round(ovalWidth * 0.78);
  const guideHeight = Math.round(ovalHeight * 0.78);
  // 3:4 portrait camera dimensions sized to cover the oval completely without black bars or stretch.
  const cameraWidth = Math.max(ovalWidth, Math.ceil((ovalHeight * 3) / 4));
  const cameraHeight = Math.max(ovalHeight, Math.ceil((cameraWidth * 4) / 3));

  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [stage, setStage] = useState<Stage>('intro');
  const [photo, setPhoto] = useState<string | null>(null);
  const [quality, setQuality] = useState<SelfieQualityResult | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    const granted = permission?.granted || (await requestPermission()).granted;
    if (granted) {
      setCaptureError(null);
      setStage('camera');
    }
  };

  const retake = () => {
    setPhoto(null);
    setQuality(null);
    setCaptureError(null);
    setReady(false);
    setStage('camera');
  };

  const capture = async () => {
    if (!camera.current || busy) return;
    setBusy(true);
    setCaptureError(null);
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.85, skipProcessing: false });
      if (!shot?.uri) {
        setCaptureError('Could not capture a photo. Keep your face inside the oval and try again.');
        return;
      }
      const result = await validateSelfiePhoto({
        uri: shot.uri,
        width: shot.width,
        height: shot.height,
      });
      setPhoto(shot.uri);
      setQuality(result);
      setStage('review');
    } catch (err) {
      setCaptureError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const qualityPassed = stage === 'review' && Boolean(photo) && quality?.ok === true;
  const qualityFailed = stage === 'review' && quality !== null && !quality.ok;

  const usePhoto = async () => {
    if (!photo || !quality?.ok) return;
    // Kept on the phone until Profile information is submitted, in case the app closes.
    useSelfieStore.getState().setUri(await saveDraftPhoto('profile.photo', photo));
    if (next === 'info') router.replace('/register-photo');
    else goBack(router);
  };

  const blocked = permission && !permission.granted && !permission.canAskAgain;
  const footerPad = { paddingBottom: Math.max(insets.bottom, 12) + 4 };
  const frameBorderClass =
    stage === 'review'
      ? qualityPassed
        ? 'border-success'
        : qualityFailed
          ? 'border-danger'
          : 'border-brand'
      : 'border-brand';

  return (
    <SetupScreenLayout title="Profile photo" subtitle="Step 1 of 2 · A clear photo of your face">
      <AppScrollView
        contentContainerClassName="flex-grow items-center px-6 pb-4 pt-6"
        showsVerticalScrollIndicator={false}
      >
        <AppText className="text-center text-heading-xs font-extrabold text-foreground">
          {TITLE}
        </AppText>
        <AppText className="mt-1.5 text-center text-paragraph-sm text-muted">{SUBTITLE}</AppText>

        <AppView className="mt-5 flex-1 items-center justify-center">
          {stage === 'intro' ? (
            <SelfieIllustration />
          ) : (
            <AppView className="items-center">
              <AppView
                style={{
                  width: ovalWidth,
                  height: ovalHeight,
                  borderRadius: ovalWidth / 2,
                }}
                className={cn(
                  'items-center justify-center overflow-hidden border-[3px] bg-promo shadow-card-elevated',
                  frameBorderClass,
                )}
              >
                {stage === 'camera' ? (
                  <>
                    {/* The camera feed is 3:4 portrait. Sized to cover the portrait oval without
                        letterboxing or stretching. */}
                    <CameraView
                      ref={camera}
                      facing="front"
                      mirror
                      ratio={pictureSize ? undefined : '4:3'}
                      style={{
                        position: 'absolute',
                        width: cameraWidth,
                        height: cameraHeight,
                      }}
                      pictureSize={pictureSize}
                      onCameraReady={async () => {
                        setReady(true);
                        // Pick the highest resolution >= 480 px up to 1600 px for crisp verification
                        // without multi-megabyte upload stalls.
                        const sizes = await camera.current
                          ?.getAvailablePictureSizesAsync()
                          .catch(() => []);
                        const chosen = pickPictureSize(sizes ?? []);
                        if (chosen) setPictureSize(chosen);
                      }}
                    />

                    {/* Framed inner oval guide helping the driver center their face clearly. */}
                    <AppView
                      pointerEvents="none"
                      style={{
                        width: guideWidth,
                        height: guideHeight,
                        borderRadius: guideWidth / 2,
                        borderStyle: 'dashed',
                      }}
                      className="items-center justify-between border-2 border-brand-foreground/85 py-3"
                    >
                      <AppView className="h-1 w-8 rounded-full bg-brand-foreground/80" />
                      <AppView className="h-1 w-8 rounded-full bg-brand-foreground/80" />
                    </AppView>

                    {!ready ? (
                      <AppView className="absolute inset-0 items-center justify-center bg-promo/60">
                        <AppSpinner tone="brand-foreground" />
                      </AppView>
                    ) : null}
                  </>
                ) : photo ? (
                  <AppImage source={{ uri: photo }} contentFit="cover" className="h-full w-full" />
                ) : null}
              </AppView>

              <AppView className="mt-4 items-center gap-1.5">
                {stage === 'camera' ? (
                  <>
                    <StatusTag
                      label={ready ? 'Align your face inside the oval' : 'Starting camera…'}
                      tone={ready ? 'brand' : 'neutral'}
                      icon={ready ? 'camera.viewfinder' : undefined}
                      className="self-center"
                    />
                    <AppText className="text-center text-paragraph-xs text-muted">
                      Face forward in bright light · Keep eyes & chin inside the dashed oval
                    </AppText>
                  </>
                ) : qualityPassed ? (
                  <>
                    <StatusTag
                      label="Photo is clear enough"
                      tone="success"
                      icon="checkmark.seal.fill"
                      className="self-center"
                    />
                    <AppText className="text-center text-paragraph-xs text-muted">
                      Photo size and resolution are fine · A RYNO reviewer checks that it shows your
                      face
                    </AppText>
                  </>
                ) : qualityFailed ? (
                  <StatusTag
                    label="Selfie needs retake"
                    tone="danger"
                    icon="exclamationmark.circle.fill"
                    className="self-center"
                  />
                ) : null}
              </AppView>
            </AppView>
          )}

          {stage === 'camera' && captureError ? (
            <AppView className="mt-4 w-full rounded-2xl border border-danger-border bg-danger-soft p-3.5">
              <AppView row className="items-start gap-2.5">
                <Icon name="exclamationmark.circle.fill" size={18} tone="danger" />
                <AppView className="flex-1 gap-0.5">
                  <AppText className="text-label-sm font-extrabold text-danger">
                    Could not take selfie
                  </AppText>
                  <AppText className="text-paragraph-xs text-danger">{captureError}</AppText>
                </AppView>
              </AppView>
            </AppView>
          ) : null}

          {qualityFailed && quality ? (
            <AppView className="mt-4 w-full rounded-2xl border border-danger-border bg-danger-soft p-3.5">
              <AppView row className="items-start gap-2.5">
                <Icon name="exclamationmark.circle.fill" size={18} tone="danger" />
                <AppView className="flex-1 gap-1">
                  <AppText className="text-label-sm font-extrabold text-danger">
                    {quality.title ?? 'Selfie cannot be used'}
                  </AppText>
                  <AppText className="text-paragraph-xs text-danger">
                    {quality.message ??
                      'Retake your selfie in good light with your full face inside the oval guide.'}
                  </AppText>
                </AppView>
              </AppView>
            </AppView>
          ) : null}
        </AppView>
      </AppScrollView>

      <AppView style={footerPad} className="px-5 pt-3">
        {stage === 'intro' ? (
          <>
            {blocked ? (
              <AppText className="mb-2 text-center text-paragraph-xs text-muted">
                Camera access is off. Allow it in Settings to take your photo.
              </AppText>
            ) : null}
            <Button
              variant="brand"
              label={blocked ? 'Open settings' : 'I am ready'}
              onPress={blocked ? () => Linking.openSettings() : start}
              size="lg"
              textClassName="font-extrabold text-label-md"
            />
          </>
        ) : stage === 'camera' ? (
          <AppView className="items-center pb-2">
            <AppPressable
              onPress={capture}
              disabled={!ready || busy}
              pressScale={0.92}
              accessibilityRole="button"
              accessibilityLabel="Take selfie"
              className="h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-surface bg-brand shadow-floating"
            >
              {busy ? (
                <AppSpinner tone="brand-foreground" />
              ) : (
                <Icon name="camera.fill" size={28} tone="brand-foreground" />
              )}
            </AppPressable>
          </AppView>
        ) : qualityPassed ? (
          <AppView row className="gap-3">
            <Button
              variant="outline"
              label="Retake selfie"
              className="flex-1"
              onPress={retake}
              size="lg"
              textClassName="font-bold text-label-md"
            />
            <Button
              variant="brand"
              label="Use this photo"
              className="flex-1"
              onPress={usePhoto}
              size="lg"
              textClassName="font-extrabold text-label-md"
            />
          </AppView>
        ) : (
          <Button
            variant="brand"
            label="Retake selfie"
            leftIcon={<Icon name="camera" size={16} tone="brand-foreground" />}
            onPress={retake}
            size="lg"
            textClassName="font-extrabold text-label-md"
          />
        )}
      </AppView>
    </SetupScreenLayout>
  );
}
