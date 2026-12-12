import { AppImage, AppPressable, AppText, AppView, Icon } from '@/components/ui';

export interface DocPhotoSlotProps {
  /** e.g. "Front side of your DL". */
  title: string;
  hint?: string;
  uri: string | null;
  onPick: () => void;
  disabled?: boolean;
}

/** A dashed box that becomes the photo preview with a Retake chip once a photo is chosen. */
export function DocPhotoSlot({ title, hint, uri, onPick, disabled }: DocPhotoSlotProps) {
  if (uri) {
    return (
      <AppPressable
        onPress={onPick}
        disabled={disabled}
        accessibilityLabel={`${title} added. Retake photo`}
        className="h-44 w-full overflow-hidden rounded-2xl border border-border bg-surface"
      >
        <AppImage source={{ uri }} contentFit="cover" className="h-full w-full" />
        <AppView
          row
          className="absolute right-3 top-3 gap-1.5 rounded-full bg-surface/95 px-3 py-1.5 shadow-card-subtle"
        >
          <Icon name="pencil" size={13} tone="brand" />
          <AppText className="text-label-xs font-bold text-brand">Retake</AppText>
        </AppView>
        <AppView className="absolute bottom-0 left-0 right-0 bg-black/45 px-3 py-1.5">
          <AppText className="text-label-xs font-semibold text-white">{title}</AppText>
        </AppView>
      </AppPressable>
    );
  }

  return (
    <AppView className="w-full items-center gap-3 rounded-2xl border-2 border-dashed border-border bg-surface/60 px-4 py-6">
      <AppText className="text-center text-label-sm font-semibold text-foreground">{title}</AppText>
      {hint ? (
        <AppText className="-mt-2 text-center text-label-xs text-muted">{hint}</AppText>
      ) : null}
      <AppPressable
        onPress={onPick}
        disabled={disabled}
        pressScale={0.97}
        accessibilityLabel={`Upload ${title}`}
        className="w-full flex-row items-center justify-center gap-2 rounded-full bg-brand py-3"
      >
        <Icon name="camera" size={17} tone="brand-foreground" />
        <AppText className="text-label-sm font-bold text-brand-foreground">Upload photo</AppText>
      </AppPressable>
    </AppView>
  );
}
