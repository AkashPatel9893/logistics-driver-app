import { AppImage, AppText, AppView } from '@/components/ui';

const VIEWABLE_URI = /^(https?|file|content|data):/i;

/**
 * Displays uploaded document thumbnails (backend signed `front_url` / `back_url` preferred,
 * falling back to local submitted draft copies).
 */
export function SubmittedPhotos({
  uris,
  labels,
  heading = 'Photos on file',
}: {
  uris: (string | null | undefined)[];
  /** Optional caption per photo (e.g. ['Front side', 'Back side']). */
  labels?: string[];
  heading?: string;
}) {
  const onFile = uris
    .map((uri, index) => ({ uri, label: labels?.[index] ?? null }))
    .filter((item): item is { uri: string; label: string | null } => Boolean(item.uri));
  // Only links an image view can open; a server that hands out links it can't serve
  // (e.g. `local://…`) would otherwise leave empty boxes.
  const entries = onFile.filter((item) => VIEWABLE_URI.test(item.uri));

  if (onFile.length === 0) return null;
  if (entries.length === 0) {
    return (
      <AppText className="text-paragraph-xs text-muted">
        Photos saved. A preview is not available yet.
      </AppText>
    );
  }

  return (
    <AppView className="gap-2.5">
      <AppText className="text-label-sm font-bold text-foreground-secondary">{heading}</AppText>
      <AppView row className="gap-3">
        {entries.map((entry, index) => (
          <AppView
            key={`${index}-${entry.uri}`}
            className="flex-1 overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <AppImage source={{ uri: entry.uri }} contentFit="cover" className="h-28 w-full" />
            {entry.label ? (
              <AppView className="bg-black/55 px-2.5 py-1">
                <AppText className="text-center text-label-xs font-semibold text-white">
                  {entry.label}
                </AppText>
              </AppView>
            ) : null}
          </AppView>
        ))}
      </AppView>
    </AppView>
  );
}
