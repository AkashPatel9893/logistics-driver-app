import { AppImage, AppText, AppView } from '@/components/ui';

/** The photos last submitted from this phone, if it still has them (the backend can't send them). */
export function SubmittedPhotos({ uris }: { uris: (string | null)[] }) {
  const photos = uris.filter((u): u is string => Boolean(u));
  if (photos.length === 0) return null;
  return (
    <AppView className="gap-3">
      <AppText className="text-[13px] font-bold text-foreground-secondary">Photos you sent</AppText>
      <AppView row className="gap-3">
        {photos.map((uri) => (
          <AppImage
            key={uri}
            source={{ uri }}
            contentFit="cover"
            className="h-28 flex-1 rounded-2xl border border-border"
          />
        ))}
      </AppView>
    </AppView>
  );
}
