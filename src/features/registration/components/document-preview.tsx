import { AppImage, AppText, AppView, Icon } from '@/components/ui';

export type PreviewKind = 'dl' | 'pan' | 'aadhaar';

const BLUE = '#2563eb';

/** A sample licence (placeholder values), shown as an image of a real-looking card. */
function DrivingLicenceCard() {
  return (
    <AppImage
      source={require('@/assets/images/driver/sample-driving-licence.webp')}
      accessibilityLabel="Sample driving licence: DL No and Valid Till are near the top left"
      style={{ width: '100%', aspectRatio: 1576 / 998 }}
      contentFit="contain"
      transition={0}
    />
  );
}

function PanCard() {
  return (
    <AppImage
      source={require('@/assets/images/driver/sample-pan.webp')}
      accessibilityLabel="Sample PAN card: the number is under Permanent Account Number"
      style={{ width: '100%', aspectRatio: 1536 / 1024 }}
      contentFit="contain"
      transition={0}
    />
  );
}

function AadhaarCard() {
  return (
    <AppImage
      source={require('@/assets/images/driver/sample-aadhaar.webp')}
      accessibilityLabel="Sample Aadhaar card: the 12-digit number is at the bottom of the front"
      style={{ width: '100%', aspectRatio: 1586 / 992 }}
      contentFit="contain"
      transition={0}
    />
  );
}

const CARDS: Record<PreviewKind, () => React.JSX.Element> = {
  dl: DrivingLicenceCard,
  pan: PanCard,
  aadhaar: AadhaarCard,
};

export interface DocumentPreviewProps {
  kind: PreviewKind;
  /** One line telling the driver where to look. */
  caption: string;
}

/** "Where to find it" preview: a sample card image and where its number is. */
export function DocumentPreview({ kind, caption }: DocumentPreviewProps) {
  const Card = CARDS[kind];
  return (
    <AppView className="gap-3 rounded-2xl bg-[#E8F1FD] p-4 dark:bg-[#132339]">
      <AppText className="text-[11px] font-bold uppercase tracking-wider text-[#2563eb]">
        Sample · where to find it
      </AppText>
      <AppView className="px-2">
        <Card />
      </AppView>
      <AppView row className="items-start gap-2">
        <Icon name="info.circle" size={16} color={BLUE} />
        <AppText className="flex-1 text-[12px] leading-4 text-foreground-secondary">
          {caption}
        </AppText>
      </AppView>
    </AppView>
  );
}
