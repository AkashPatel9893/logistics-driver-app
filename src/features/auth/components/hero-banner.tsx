import { useWindowDimensions } from 'react-native';

import { AppImage, AppView } from '@/components/ui';

const HERO_TRUCK_IMAGE = require('@/assets/images/HeroTruck.png');
const HERO_BACKGROUND_IMAGE = require('@/assets/images/HeroBg.png');

export function HeroBanner() {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width <= 375 || height < 700 || fontScale > 1.15;
  // Short phones or large system font sizes shrink the banner so phone input & CTA stay above the fold.
  const bannerHeight = compact
    ? Math.min(Math.max(height * 0.3, 190), 270)
    : Math.min(Math.max(height * 0.4, 230), 420);

  return (
    <AppView
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="relative mx-4 mt-2 rounded-[32px] bg-brand shadow-xl shadow-brand/20"
      style={{ height: bannerHeight }}
    >
      <AppImage
        source={HERO_BACKGROUND_IMAGE}
        contentFit="cover"
        className="absolute inset-0 rounded-[32px]"
      />
      <AppImage
        source={HERO_TRUCK_IMAGE}
        contentFit="contain"
        className="absolute -bottom-[70px] -right-1 h-[74%] w-[92%]"
      />
    </AppView>
  );
}
