import {
  AppImage,
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
} from '@/components/ui';

/** A driving licence card is 85.6 × 54 mm. */
const CARD_RATIO = 85.6 / 54;

export type LicenceReading = 'idle' | 'busy' | 'filled' | 'unread';

export interface LicencePhotoCardProps {
  uri: string | null;
  reading: LicenceReading;
  onPick: (source: 'camera' | 'library' | 'either') => void;
  disabled?: boolean;
  /** e.g. "Front of your PAN card". */
  label?: string;
  /** Under the frame: what happens with the photo. Left out when nothing is read from it. */
  helper?: string | null;
  /** Shown under the photo when nothing could be read. */
  unreadMessage?: string;
}

/**
 * The licence photo, shaped like the card. Empty: a scan frame with a button
 * for the camera and one for the gallery. Taken: the photo, a Retake chip, and "Reading…" on top
 * while the number and date are picked out.
 */
export function LicencePhotoCard({
  uri,
  reading,
  onPick,
  disabled,
  label = 'Front of your licence',
  helper = "We'll read the licence number and validity from the photo",
  unreadMessage = "Couldn't read the details. Type them below, or retake in better light.",
}: LicencePhotoCardProps) {
  if (uri) {
    return (
      <AppView className="gap-2">
        <AppPressable
          onPress={() => onPick('either')}
          disabled={disabled || reading === 'busy'}
          accessibilityLabel={`${label} added. Retake photo`}
          style={{ aspectRatio: CARD_RATIO }}
          className="w-full overflow-hidden rounded-[20px] border border-border bg-surface"
        >
          <AppImage source={{ uri }} contentFit="cover" className="h-full w-full" />
          <AppView
            row
            className="absolute right-3 top-3 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5"
          >
            <Icon name="camera" size={13} color="#ffffff" />
            <AppText className="text-[12px] font-bold text-white">Retake</AppText>
          </AppView>
          {reading === 'busy' ? (
            <AppView className="absolute inset-0 items-center justify-center gap-2 bg-black/45">
              <AppSpinner size="large" tone="brand-foreground" />
              <AppText className="text-[14px] font-bold text-white">Reading the card…</AppText>
            </AppView>
          ) : null}
        </AppPressable>
        {reading === 'unread' ? (
          <AppView row className="items-start gap-2 px-1">
            <Icon name="exclamationmark.triangle.fill" size={14} color="#d97706" />
            <AppText className="flex-1 text-[12px] leading-4 text-amber-700 dark:text-amber-400">
              {unreadMessage}
            </AppText>
          </AppView>
        ) : null}
      </AppView>
    );
  }

  return (
    <AppView className="gap-3 rounded-[24px] border border-border/80 bg-card p-4 shadow-sm">
      <AppPressable
        onPress={() => onPick('camera')}
        disabled={disabled}
        pressScale={0.98}
        accessibilityLabel={`Take a photo: ${label}`}
        style={{ aspectRatio: CARD_RATIO }}
        className="w-full items-center justify-center overflow-hidden rounded-2xl bg-surface"
      >
        <ScanCorners />
        <AppView row className="items-center gap-2.5 rounded-full bg-card py-2 pl-2 pr-4 shadow-sm">
          <AppView className="size-9 items-center justify-center rounded-full bg-brand">
            <Icon name="camera.fill" size={18} tone="brand-foreground" />
          </AppView>
          <AppText className="text-[14px] font-extrabold text-foreground">{label}</AppText>
        </AppView>
      </AppPressable>
      {helper ? (
        <AppText className="text-center text-[13px] leading-[18px] text-muted">{helper}</AppText>
      ) : null}
      <AppView row className="gap-3">
        <Button
          variant="brand"
          label="Take photo"
          leftIcon={<Icon name="camera" size={15} tone="brand-foreground" />}
          size="sm"
          textClassName="text-[14px]"
          onPress={() => onPick('camera')}
          disabled={disabled}
          className="flex-1 rounded-full"
        />
        <Button
          variant="outline"
          label="Gallery"
          leftIcon={<Icon name="photo.on.rectangle" size={15} />}
          size="sm"
          textClassName="text-[14px]"
          onPress={() => onPick('library')}
          disabled={disabled}
          className="flex-1 rounded-full"
        />
      </AppView>
    </AppView>
  );
}

/** Four brand-coloured corners, like a scanner frame. */
function ScanCorners() {
  const corner = 'absolute size-6 border-brand';
  return (
    <>
      <AppView className={`${corner} left-3 top-3 rounded-tl-lg border-l-[3px] border-t-[3px]`} />
      <AppView className={`${corner} right-3 top-3 rounded-tr-lg border-r-[3px] border-t-[3px]`} />
      <AppView
        className={`${corner} bottom-3 left-3 rounded-bl-lg border-b-[3px] border-l-[3px]`}
      />
      <AppView
        className={`${corner} bottom-3 right-3 rounded-br-lg border-b-[3px] border-r-[3px]`}
      />
    </>
  );
}
