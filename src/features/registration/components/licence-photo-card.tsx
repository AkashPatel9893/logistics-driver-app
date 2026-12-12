import {
  AppImage,
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import type { OcrGateStatus } from '@/lib/document-ocr';
import { useTranslation } from '@/lib/i18n';

/** A driving licence / PAN / Aadhaar card is 85.6 × 54 mm. */
const CARD_RATIO = 85.6 / 54;

export type LicenceReading = 'idle' | 'busy' | 'filled' | 'unread';

export interface LicencePhotoCardProps {
  uri: string | null;
  /** Legacy reading state (mapped to OCR status when `ocrStatus` is not passed). */
  reading?: LicenceReading;
  /** Strict on-device OCR gate status. */
  ocrStatus?: OcrGateStatus;
  ocrDetectedNumber?: string | null;
  ocrEnteredNumber?: string | null;
  ocrFieldLabel?: string;
  onPick: (source: 'camera' | 'library' | 'either') => void;
  disabled?: boolean;
  /** e.g. "Front of your PAN card". */
  label?: string;
  /** Under the frame: what happens with the photo. Left out when nothing is read from it. */
  helper?: string | null;
  /** Optional custom unreadable hint. */
  unreadMessage?: string;
}

function resolveStatus(ocrStatus?: OcrGateStatus, reading?: LicenceReading): OcrGateStatus {
  if (ocrStatus) return ocrStatus;
  if (reading === 'busy') return 'scanning';
  if (reading === 'filled') return 'verified';
  if (reading === 'unread') return 'unreadable';
  return 'idle';
}

/**
 * The card photo frame (ID / DL / RC). Empty: a scan frame with camera + gallery buttons.
 * Taken: preview + live on-device OCR status pill (Scanning / Verified / Unreadable / Mismatch)
 * with explicit Retake and Choose clearer photo buttons whenever unreadable or mismatched.
 */
export function LicencePhotoCard({
  uri,
  reading = 'idle',
  ocrStatus,
  ocrDetectedNumber,
  ocrEnteredNumber,
  ocrFieldLabel = 'document number',
  onPick,
  disabled,
  label = 'Front of your licence',
  helper = "We'll read the licence number and validity from the photo",
  unreadMessage,
}: LicencePhotoCardProps) {
  const { t } = useTranslation();
  const status = resolveStatus(ocrStatus, reading);
  const isScanning = status === 'scanning';
  const isVerified = status === 'verified';
  const isUnreadable = status === 'unreadable';
  const isMismatch = status === 'mismatch';
  const hasError = isUnreadable || isMismatch;

  if (uri) {
    return (
      <AppView className="gap-2.5">
        <AppPressable
          onPress={() => onPick('either')}
          disabled={disabled || isScanning}
          accessibilityLabel={`${label} added. ${t('ocr.retakePhoto')}`}
          style={{ aspectRatio: CARD_RATIO }}
          className={cn(
            'w-full overflow-hidden rounded-[20px] border-2 bg-surface',
            isVerified ? 'border-success' : hasError ? 'border-danger' : 'border-border',
          )}
        >
          <AppImage source={{ uri }} contentFit="cover" className="h-full w-full" />
          <AppView
            row
            className="absolute right-3 top-3 items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5"
          >
            <Icon name="camera" size={13} tone="brand-foreground" />
            <AppText className="text-label-xs font-bold text-brand-foreground">
              {t('ocr.retakePhoto')}
            </AppText>
          </AppView>
          {isScanning ? (
            <AppView className="absolute inset-0 items-center justify-center gap-2 bg-black/50 px-4">
              <AppView
                row
                className="items-center gap-2 rounded-full bg-surface/95 px-4 py-2 shadow-card-subtle"
              >
                <AppSpinner size="small" />
                <AppText className="text-label-sm font-bold text-foreground">
                  {t('ocr.scanning')}
                </AppText>
              </AppView>
            </AppView>
          ) : null}
        </AppPressable>

        {isVerified && ocrDetectedNumber ? (
          <AppView
            row
            className="items-center gap-2 rounded-2xl border border-success/30 bg-success-soft px-3.5 py-2.5"
          >
            <Icon name="checkmark.seal.fill" size={17} tone="success" />
            <AppText className="flex-1 text-label-sm font-bold text-success">
              {t('ocr.verified', { number: ocrDetectedNumber })}
            </AppText>
          </AppView>
        ) : null}

        {hasError ? (
          <AppView className="gap-2.5 rounded-2xl border border-danger-border bg-danger-soft p-3.5">
            <AppView row className="items-start gap-2.5">
              <Icon name="exclamationmark.circle.fill" size={18} tone="danger" />
              <AppView className="flex-1 gap-1">
                <AppText className="text-label-sm font-extrabold text-danger">
                  {isMismatch ? t('ocr.mismatchTitle') : t('ocr.unreadableTitle')}
                </AppText>
                <AppText className="text-paragraph-xs text-danger">
                  {isMismatch
                    ? t('ocr.mismatchBody', {
                        detected: ocrDetectedNumber ?? '—',
                        entered: ocrEnteredNumber ?? '—',
                      })
                    : (unreadMessage ?? t('ocr.unreadableBody', { field: ocrFieldLabel }))}
                </AppText>
              </AppView>
            </AppView>
            <AppView row className="gap-2">
              <Button
                variant="brand"
                size="sm"
                label={t('ocr.retakePhoto')}
                leftIcon={<Icon name="camera" size={14} tone="brand-foreground" />}
                onPress={() => onPick('camera')}
                disabled={disabled}
                className="flex-1 rounded-full"
                textClassName="text-label-xs font-bold"
              />
              <Button
                variant="outline"
                size="sm"
                label={t('ocr.chooseFromGallery')}
                leftIcon={<Icon name="photo.on.rectangle" size={14} />}
                onPress={() => onPick('library')}
                disabled={disabled}
                className="flex-1 rounded-full"
                textClassName="text-label-xs font-bold"
              />
            </AppView>
          </AppView>
        ) : null}
      </AppView>
    );
  }

  return (
    <AppView className="gap-3 rounded-[24px] border border-divider bg-surface p-4 shadow-card-subtle">
      <AppPressable
        onPress={() => onPick('camera')}
        disabled={disabled}
        pressScale={0.98}
        accessibilityLabel={`Take a photo: ${label}`}
        style={{ aspectRatio: CARD_RATIO }}
        className="w-full items-center justify-center overflow-hidden rounded-2xl bg-surface-muted"
      >
        <ScanCorners />
        <AppView
          row
          className="items-center gap-2.5 rounded-full bg-surface py-2 pl-2 pr-4 shadow-card-subtle"
        >
          <AppView className="size-9 items-center justify-center rounded-full bg-brand">
            <Icon name="camera.viewfinder" size={18} tone="brand-foreground" />
          </AppView>
          <AppText className="text-label-sm font-extrabold text-foreground">{label}</AppText>
        </AppView>
      </AppPressable>
      {helper ? (
        <AppText className="text-center text-paragraph-sm text-muted">{helper}</AppText>
      ) : null}
      <AppView row className="gap-3">
        <Button
          variant="brand"
          label="Take photo"
          leftIcon={<Icon name="camera" size={15} tone="brand-foreground" />}
          size="sm"
          textClassName="text-label-sm"
          onPress={() => onPick('camera')}
          disabled={disabled}
          className="flex-1 rounded-full"
        />
        <Button
          variant="outline"
          label="Gallery"
          leftIcon={<Icon name="photo.on.rectangle" size={15} />}
          size="sm"
          textClassName="text-label-sm"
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
