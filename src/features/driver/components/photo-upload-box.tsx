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

export interface PhotoUploadBoxProps {
  label?: string;
  title?: string;
  hint?: string;
  photoUri?: string | null;
  onSelectPhoto?: () => void;
  /** Optional explicit camera retake action (used on OCR retry banner & action buttons). */
  onRetakePhoto?: () => void;
  /** Optional explicit gallery picker action (used on OCR retry banner & action buttons). */
  onChooseGallery?: () => void;
  /** Shows a spinner while the photo uploads. */
  uploading?: boolean;
  error?: string;
  className?: string;
  variant?: 'dashed' | 'compact';
  /** A picture of the document (bundled asset), shown in the empty dashed box. */
  illustration?: number;
  /** Live on-device OCR clean-image verification status. */
  ocrStatus?: OcrGateStatus;
  /** Extracted document number / plate shown in Verified or Mismatch pills. */
  ocrDetectedNumber?: string | null;
  /** User-entered number / plate shown in Mismatch banner. */
  ocrEnteredNumber?: string | null;
  /** Human-readable field label for unreadable copy (e.g. "vehicle registration number"). */
  ocrFieldLabel?: string;
}

export function PhotoUploadBox({
  label,
  title,
  hint = 'Tap to take a photo',
  photoUri,
  onSelectPhoto,
  onRetakePhoto,
  onChooseGallery,
  uploading = false,
  error,
  className = '',
  variant = 'dashed',
  illustration,
  ocrStatus = 'idle',
  ocrDetectedNumber,
  ocrEnteredNumber,
  ocrFieldLabel = 'document number',
}: PhotoUploadBoxProps) {
  const { t } = useTranslation();
  const isCompact = variant === 'compact';
  const isScanning = ocrStatus === 'scanning';
  const isVerified = ocrStatus === 'verified';
  const isUnreadable = ocrStatus === 'unreadable';
  const isMismatch = ocrStatus === 'mismatch';
  const hasOcrError = isUnreadable || isMismatch;

  const retakeAction = onRetakePhoto ?? onSelectPhoto;
  const galleryAction = onChooseGallery ?? onSelectPhoto;

  return (
    <AppView className={`w-full ${className}`}>
      {label ? (
        <AppText className="mb-2 text-[14px] font-semibold text-foreground">{label}</AppText>
      ) : null}

      {photoUri ? (
        <AppView className="gap-2.5">
          <AppPressable
            onPress={onSelectPhoto ?? retakeAction}
            disabled={uploading || isScanning}
            accessibilityLabel={`${label ?? title ?? 'Photo'} added. ${t('ocr.retakePhoto')}`}
            className={cn(
              'relative h-44 w-full overflow-hidden rounded-2xl border-2 bg-card shadow-sm',
              isVerified ? 'border-emerald-500' : hasOcrError ? 'border-red-500' : 'border-border',
            )}
          >
            <AppImage source={{ uri: photoUri }} contentFit="cover" className="h-full w-full" />
            {isScanning ? (
              <AppView className="absolute inset-0 items-center justify-center gap-2 bg-black/50 px-4">
                <AppView
                  row
                  className="items-center gap-2 rounded-full bg-white/95 px-4 py-2 shadow-sm"
                >
                  <AppSpinner size="small" />
                  <AppText className="text-[13px] font-bold text-neutral-900">
                    {t('ocr.scanning')}
                  </AppText>
                </AppView>
              </AppView>
            ) : (
              <AppView className="absolute inset-0 items-center justify-center bg-black/25">
                <AppView
                  row
                  className="items-center gap-2 rounded-full bg-white/95 px-4 py-2 shadow-sm"
                >
                  {uploading ? (
                    <AppSpinner size="small" />
                  ) : (
                    <Icon name="camera" size={16} tone="brand" />
                  )}
                  <AppText className="text-[13px] font-bold text-neutral-900">
                    {uploading ? 'Uploading…' : t('ocr.retakePhoto')}
                  </AppText>
                </AppView>
              </AppView>
            )}
          </AppPressable>

          {isVerified && ocrDetectedNumber ? (
            <AppView
              row
              className="items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5"
            >
              <Icon name="checkmark.seal.fill" size={17} color="#059669" />
              <AppText className="flex-1 text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
                {t('ocr.verified', { number: ocrDetectedNumber })}
              </AppText>
            </AppView>
          ) : null}

          {hasOcrError ? (
            <AppView className="gap-2.5 rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5">
              <AppView row className="items-start gap-2.5">
                <Icon name="exclamationmark.circle.fill" size={18} color="#dc2626" />
                <AppView className="flex-1 gap-1">
                  <AppText className="text-[13px] font-extrabold text-red-700 dark:text-red-400">
                    {isMismatch ? t('ocr.mismatchTitle') : t('ocr.unreadableTitle')}
                  </AppText>
                  <AppText className="text-[12px] leading-[17px] text-red-700/90 dark:text-red-300">
                    {isMismatch
                      ? t('ocr.mismatchBody', {
                          detected: ocrDetectedNumber ?? '—',
                          entered: ocrEnteredNumber ?? '—',
                        })
                      : t('ocr.unreadableBody', { field: ocrFieldLabel })}
                  </AppText>
                </AppView>
              </AppView>
              <AppView row className="gap-2">
                {retakeAction ? (
                  <Button
                    variant="brand"
                    size="sm"
                    label={t('ocr.retakePhoto')}
                    leftIcon={<Icon name="camera" size={14} tone="brand-foreground" />}
                    onPress={retakeAction}
                    disabled={uploading}
                    className="flex-1 rounded-full"
                    textClassName="text-[12px] font-bold"
                  />
                ) : null}
                {onChooseGallery && galleryAction ? (
                  <Button
                    variant="outline"
                    size="sm"
                    label={t('ocr.chooseFromGallery')}
                    leftIcon={<Icon name="photo.on.rectangle" size={14} />}
                    onPress={galleryAction}
                    disabled={uploading}
                    className="flex-1 rounded-full"
                    textClassName="text-[12px] font-bold"
                  />
                ) : null}
              </AppView>
            </AppView>
          ) : null}
        </AppView>
      ) : isCompact ? (
        <AppPressable
          onPress={onSelectPhoto}
          disabled={uploading}
          pressScale={0.97}
          accessibilityLabel={title ?? 'Take photo'}
          className="flex-row items-center gap-3.5 rounded-2xl border border-border/70 bg-[#F9F9FB] p-3.5 dark:bg-card/60"
        >
          <AppView className="h-12 w-12 items-center justify-center rounded-xl border border-border/50 bg-white shadow-xs dark:bg-card">
            {uploading ? (
              <AppSpinner size="small" />
            ) : (
              <Icon name="camera" size={20} tone="brand" />
            )}
          </AppView>
          <AppView className="flex-1">
            <AppText className="text-[15px] font-bold text-foreground">
              {title || 'Take photo'}
            </AppText>
            <AppText className="mt-0.5 text-[12px] leading-4 text-muted">{hint}</AppText>
          </AppView>
        </AppPressable>
      ) : illustration != null ? (
        <AppView className="w-full gap-3 rounded-2xl border-2 border-dashed border-border bg-surface/60 p-3">
          <AppView className="overflow-hidden rounded-xl border border-border/60 bg-white">
            <AppImage
              source={illustration}
              contentFit="contain"
              transition={0}
              accessibilityLabel={`Example: ${(title ?? label ?? 'document').replace(/^Add /, '')}`}
              className="h-36 w-full"
            />
            <AppView
              row
              className="absolute left-2 top-2 items-center gap-1 rounded-full bg-[#2563eb] px-2.5 py-1"
            >
              <AppText className="text-[10px] font-extrabold uppercase tracking-wider text-white">
                Example
              </AppText>
            </AppView>
          </AppView>
          {onRetakePhoto && onChooseGallery ? (
            <AppView row className="gap-2.5">
              <Button
                variant="brand"
                size="sm"
                label={title || 'Take photo'}
                leftIcon={<Icon name="camera" size={15} tone="brand-foreground" />}
                onPress={onRetakePhoto}
                disabled={uploading}
                loading={uploading}
                className="flex-1 rounded-full"
                textClassName="text-[13px] font-bold"
              />
              <Button
                variant="outline"
                size="sm"
                label="Gallery"
                leftIcon={<Icon name="photo.on.rectangle" size={15} />}
                onPress={onChooseGallery}
                disabled={uploading}
                className="rounded-full px-4"
                textClassName="text-[13px] font-bold"
              />
            </AppView>
          ) : (
            <AppPressable
              onPress={onSelectPhoto}
              disabled={uploading}
              pressScale={0.98}
              accessibilityLabel={title ?? label ?? 'Add photo'}
              className="flex-row items-center justify-center gap-2 rounded-full bg-brand py-3"
            >
              {uploading ? (
                <AppSpinner size="small" tone="brand-foreground" />
              ) : (
                <Icon name="camera" size={17} tone="brand-foreground" />
              )}
              <AppText className="text-[14px] font-bold text-brand-foreground">
                {title || 'Add photo'}
              </AppText>
            </AppPressable>
          )}
        </AppView>
      ) : (
        <AppView className="gap-2.5">
          <AppPressable
            onPress={onSelectPhoto ?? retakeAction}
            disabled={uploading}
            accessibilityLabel={label ?? title ?? 'Add photo'}
            className="h-40 w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-card/60 active:bg-neutral-100 dark:active:bg-neutral-800"
          >
            <AppView className="items-center p-4">
              <AppView className="mb-2.5 h-12 w-12 items-center justify-center rounded-full bg-brand/10">
                {uploading ? (
                  <AppSpinner size="small" />
                ) : (
                  <Icon name="camera.viewfinder" size={24} tone="brand" />
                )}
              </AppView>
              <AppText className="text-[14px] font-bold text-foreground">
                {title || 'Add photo'}
              </AppText>
              <AppText className="mt-1 text-center text-[12px] text-muted">{hint}</AppText>
            </AppView>
          </AppPressable>
          {onRetakePhoto && onChooseGallery ? (
            <AppView row className="gap-2.5">
              <Button
                variant="brand"
                size="sm"
                label="Take photo"
                leftIcon={<Icon name="camera" size={15} tone="brand-foreground" />}
                onPress={onRetakePhoto}
                disabled={uploading}
                className="flex-1 rounded-full"
                textClassName="text-[13px] font-bold"
              />
              <Button
                variant="outline"
                size="sm"
                label="Gallery"
                leftIcon={<Icon name="photo.on.rectangle" size={15} />}
                onPress={onChooseGallery}
                disabled={uploading}
                className="flex-1 rounded-full"
                textClassName="text-[13px] font-bold"
              />
            </AppView>
          ) : null}
        </AppView>
      )}
      {error ? (
        <AppText className="mt-1.5 text-[12px] font-medium text-error">{error}</AppText>
      ) : null}
    </AppView>
  );
}
