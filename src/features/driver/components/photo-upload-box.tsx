import {
  AppImage,
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  StatusTag,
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
        <AppText className="mb-2 text-label-sm font-semibold text-foreground">{label}</AppText>
      ) : null}

      {photoUri ? (
        <AppView className="gap-2.5">
          <AppPressable
            onPress={onSelectPhoto ?? retakeAction}
            disabled={uploading || isScanning}
            accessibilityLabel={`${label ?? title ?? 'Photo'} added. ${t('ocr.retakePhoto')}`}
            className={cn(
              'relative h-44 w-full overflow-hidden rounded-2xl border-2 bg-surface shadow-card-subtle',
              isVerified ? 'border-success' : hasOcrError ? 'border-danger' : 'border-border',
            )}
          >
            <AppImage source={{ uri: photoUri }} contentFit="cover" className="h-full w-full" />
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
            ) : (
              <AppView className="absolute inset-0 items-center justify-center bg-black/25">
                <AppView
                  row
                  className="items-center gap-2 rounded-full bg-surface/95 px-4 py-2 shadow-card-subtle"
                >
                  {uploading ? (
                    <AppSpinner size="small" />
                  ) : (
                    <Icon name="camera" size={16} tone="brand" />
                  )}
                  <AppText className="text-label-sm font-bold text-foreground">
                    {uploading ? 'Uploading…' : t('ocr.retakePhoto')}
                  </AppText>
                </AppView>
              </AppView>
            )}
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

          {hasOcrError ? (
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
                    textClassName="text-label-xs font-bold"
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
                    textClassName="text-label-xs font-bold"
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
          className="flex-row items-center gap-3.5 rounded-2xl border border-divider bg-surface-muted p-3.5"
        >
          <AppView className="h-12 w-12 items-center justify-center rounded-xl border border-divider bg-surface shadow-card-subtle">
            {uploading ? (
              <AppSpinner size="small" />
            ) : (
              <Icon name="camera" size={20} tone="brand" />
            )}
          </AppView>
          <AppView className="flex-1">
            <AppText className="text-label-md font-bold text-foreground">
              {title || 'Take photo'}
            </AppText>
            <AppText className="mt-0.5 text-paragraph-xs text-muted">{hint}</AppText>
          </AppView>
        </AppPressable>
      ) : illustration != null ? (
        <AppView className="w-full gap-3 rounded-2xl border-2 border-dashed border-border bg-surface p-3">
          <AppView className="overflow-hidden rounded-xl border border-divider bg-surface">
            <AppImage
              source={illustration}
              contentFit="contain"
              transition={0}
              accessibilityLabel={`Example: ${(title ?? label ?? 'document').replace(/^Add /, '')}`}
              className="h-36 w-full"
            />
            <StatusTag
              label="Example"
              tone="brand"
              emphasis="solid"
              className="absolute left-2 top-2"
            />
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
                textClassName="text-label-sm font-bold"
              />
              <Button
                variant="outline"
                size="sm"
                label="Gallery"
                leftIcon={<Icon name="photo.on.rectangle" size={15} />}
                onPress={onChooseGallery}
                disabled={uploading}
                className="rounded-full px-4"
                textClassName="text-label-sm font-bold"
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
              <AppText className="text-label-sm font-bold text-brand-foreground">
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
            className="h-40 w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-surface active:bg-surface-muted"
          >
            <AppView className="items-center p-4">
              <AppView className="mb-2.5 h-12 w-12 items-center justify-center rounded-full bg-brand-soft">
                {uploading ? (
                  <AppSpinner size="small" />
                ) : (
                  <Icon name="camera.viewfinder" size={24} tone="brand" />
                )}
              </AppView>
              <AppText className="text-label-sm font-bold text-foreground">
                {title || 'Add photo'}
              </AppText>
              <AppText className="mt-1 text-center text-label-xs text-muted">{hint}</AppText>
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
                textClassName="text-label-sm font-bold"
              />
              <Button
                variant="outline"
                size="sm"
                label="Gallery"
                leftIcon={<Icon name="photo.on.rectangle" size={15} />}
                onPress={onChooseGallery}
                disabled={uploading}
                className="flex-1 rounded-full"
                textClassName="text-label-sm font-bold"
              />
            </AppView>
          ) : null}
        </AppView>
      )}
      {error ? (
        <AppText className="mt-1.5 text-label-xs font-medium text-error">{error}</AppText>
      ) : null}
    </AppView>
  );
}
