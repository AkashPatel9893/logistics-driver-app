import { AppImage, AppPressable, AppSpinner, AppText, AppView, Icon } from '@/components/ui';

export interface PhotoUploadBoxProps {
  label?: string;
  title?: string;
  hint?: string;
  photoUri?: string | null;
  onSelectPhoto?: () => void;
  /** Shows a spinner while the photo uploads. */
  uploading?: boolean;
  error?: string;
  className?: string;
  variant?: 'dashed' | 'compact';
  /** A picture of the document (bundled asset), shown in the empty dashed box. */
  illustration?: number;
}

export function PhotoUploadBox({
  label,
  title,
  hint = 'Tap to take a photo',
  photoUri,
  onSelectPhoto,
  uploading = false,
  error,
  className = '',
  variant = 'dashed',
  illustration,
}: PhotoUploadBoxProps) {
  const isCompact = variant === 'compact';

  return (
    <AppView className={`w-full ${className}`}>
      {label ? (
        <AppText className="mb-2 text-[14px] font-semibold text-foreground">{label}</AppText>
      ) : null}

      {photoUri ? (
        <AppPressable
          onPress={onSelectPhoto}
          disabled={uploading}
          accessibilityLabel={`${label ?? title ?? 'Photo'} added. Retake photo`}
          className="relative h-44 w-full overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
        >
          <AppImage source={{ uri: photoUri }} contentFit="cover" className="h-full w-full" />
          <AppView className="absolute inset-0 items-center justify-center bg-black/30">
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
                {uploading ? 'Uploading…' : 'Retake photo'}
              </AppText>
            </AppView>
          </AppView>
        </AppPressable>
      ) : isCompact ? (
        <AppPressable
          onPress={onSelectPhoto}
          disabled={uploading}
          pressScale={0.97}
          accessibilityLabel={title ?? 'Take photo'}
          className="flex-row items-center gap-3.5 rounded-2xl border border-border/70 bg-[#F9F9FB] dark:bg-card/60 p-3.5"
        >
          <AppView className="h-12 w-12 items-center justify-center rounded-xl border border-border/50 bg-white dark:bg-card shadow-xs">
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
        // Empty: the example in full view, labelled EXAMPLE, with the camera button under it, so
        // it reads as what to photograph, not as a photo already added.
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
        </AppView>
      ) : (
        <AppPressable
          onPress={onSelectPhoto}
          disabled={uploading}
          accessibilityLabel={label ?? title ?? 'Add photo'}
          className="h-40 w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-card/60 active:bg-neutral-100 dark:active:bg-neutral-800"
        >
          <AppView className="items-center p-4">
            <AppView className="mb-2.5 h-12 w-12 items-center justify-center rounded-full bg-brand/10">
              {uploading ? (
                <AppSpinner size="small" />
              ) : (
                <Icon name="camera" size={24} tone="brand" />
              )}
            </AppView>
            <AppText className="text-[14px] font-bold text-foreground">
              {title || 'Add photo'}
            </AppText>
            <AppText className="mt-1 text-center text-[12px] text-muted">{hint}</AppText>
          </AppView>
        </AppPressable>
      )}
      {error ? (
        <AppText className="mt-1.5 text-[12px] font-medium text-error">{error}</AppText>
      ) : null}
    </AppView>
  );
}
