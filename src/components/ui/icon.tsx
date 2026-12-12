import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';

import { useThemeColor, type ThemeColor } from '@/hooks/use-theme-color';

type VectorGlyph =
  | { set: 'ionicons'; name: ComponentProps<typeof Ionicons>['name'] }
  | { set: 'material-community'; name: ComponentProps<typeof MaterialCommunityIcons>['name'] };

type SFSymbolName = Extract<SymbolViewProps['name'], string>;

/**
 * SF Symbol name (iOS 17.0+) → Android vector glyph. Keys are type-checked
 * against `expo-symbols`'s `SFSymbol` union so invalid symbols never slip in
 * and render blank on iOS.
 */
const SF_SYMBOL_ICONS = {
  banknote: { set: 'ionicons', name: 'cash-outline' },
  'line.3.horizontal': { set: 'ionicons', name: 'menu' },
  iphone: { set: 'ionicons', name: 'phone-portrait-outline' },
  creditcard: { set: 'ionicons', name: 'card-outline' },
  'wallet.pass.fill': { set: 'ionicons', name: 'wallet' },
  'checkmark.circle.fill': { set: 'ionicons', name: 'checkmark-circle' },
  checkmark: { set: 'ionicons', name: 'checkmark' },
  'box.truck.fill': { set: 'material-community', name: 'truck' },
  'box.truck': { set: 'material-community', name: 'truck-outline' },
  'arrow.right': { set: 'ionicons', name: 'arrow-forward' },
  'slider.horizontal.3': { set: 'ionicons', name: 'options-outline' },
  magnifyingglass: { set: 'ionicons', name: 'search' },
  'mic.fill': { set: 'ionicons', name: 'mic' },
  'xmark.circle.fill': { set: 'ionicons', name: 'close-circle' },
  pencil: { set: 'ionicons', name: 'pencil' },
  location: { set: 'ionicons', name: 'location-outline' },
  scope: { set: 'ionicons', name: 'locate' },
  star: { set: 'ionicons', name: 'star-outline' },
  'star.fill': { set: 'ionicons', name: 'star' },
  'bolt.fill': { set: 'ionicons', name: 'flash' },
  person: { set: 'ionicons', name: 'person-outline' },
  'person.fill': { set: 'ionicons', name: 'person' },
  mappin: { set: 'material-community', name: 'map-marker' },
  'mappin.circle.fill': { set: 'material-community', name: 'map-marker' },
  'shippingbox.fill': { set: 'material-community', name: 'package-variant' },
  clock: { set: 'ionicons', name: 'time-outline' },
  'chevron.right': { set: 'ionicons', name: 'chevron-forward' },
  'chevron.left': { set: 'ionicons', name: 'chevron-back' },
  'chevron.up': { set: 'ionicons', name: 'chevron-up' },
  'chevron.down': { set: 'ionicons', name: 'chevron-down' },
  phone: { set: 'ionicons', name: 'call-outline' },
  'phone.fill': { set: 'ionicons', name: 'call' },
  'envelope.fill': { set: 'ionicons', name: 'mail' },
  house: { set: 'ionicons', name: 'home-outline' },
  'house.fill': { set: 'ionicons', name: 'home' },
  briefcase: { set: 'ionicons', name: 'briefcase-outline' },
  heart: { set: 'ionicons', name: 'heart-outline' },
  'heart.fill': { set: 'ionicons', name: 'heart' },
  percent: { set: 'material-community', name: 'percent' },
  'gift.fill': { set: 'ionicons', name: 'gift' },
  'tag.fill': { set: 'ionicons', name: 'pricetag' },
  'checkmark.shield.fill': { set: 'ionicons', name: 'shield-checkmark' },
  'questionmark.circle': { set: 'ionicons', name: 'help-circle-outline' },
  globe: { set: 'ionicons', name: 'globe-outline' },
  'square.and.arrow.up': { set: 'ionicons', name: 'share-outline' },
  'lock.fill': { set: 'ionicons', name: 'lock-closed' },
  calendar: { set: 'ionicons', name: 'calendar-outline' },
  camera: { set: 'ionicons', name: 'camera-outline' },
  'camera.fill': { set: 'ionicons', name: 'camera' },
  qrcode: { set: 'ionicons', name: 'qr-code-outline' },
  'bell.fill': { set: 'ionicons', name: 'notifications' },
  bell: { set: 'ionicons', name: 'notifications-outline' },
  'message.fill': { set: 'ionicons', name: 'chatbubble' },
  message: { set: 'ionicons', name: 'chatbubble-outline' },
  shield: { set: 'ionicons', name: 'shield-outline' },
  xmark: { set: 'ionicons', name: 'close' },
  power: { set: 'ionicons', name: 'power-outline' },
  'doc.text': { set: 'ionicons', name: 'document-text-outline' },
  'arrow.left': { set: 'ionicons', name: 'arrow-back' },
  plus: { set: 'ionicons', name: 'add' },
  'location.north.fill': { set: 'ionicons', name: 'navigate' },
  'arrow.down.left': { set: 'ionicons', name: 'arrow-down' },
  'arrow.up.right': { set: 'ionicons', name: 'arrow-up' },
  'exclamationmark.triangle.fill': { set: 'ionicons', name: 'warning' },
  'photo.on.rectangle': { set: 'ionicons', name: 'images-outline' },
  envelope: { set: 'ionicons', name: 'mail-outline' },
  'building.2': { set: 'ionicons', name: 'business-outline' },
  steeringwheel: { set: 'material-community', name: 'steering' },
  'person.badge.plus': { set: 'ionicons', name: 'person-add-outline' },
  'arrow.up.doc': { set: 'ionicons', name: 'cloud-upload-outline' },
  'doc.text.fill': { set: 'ionicons', name: 'document-text' },
  'shield.fill': { set: 'ionicons', name: 'shield' },
  'leaf.fill': { set: 'ionicons', name: 'leaf' },
  scalemass: { set: 'material-community', name: 'weight-kilogram' },
  trash: { set: 'ionicons', name: 'trash-outline' },
  'trash.fill': { set: 'ionicons', name: 'trash' },
  car: { set: 'ionicons', name: 'car-outline' },
  'car.fill': { set: 'ionicons', name: 'car' },
  'info.circle': { set: 'ionicons', name: 'information-circle-outline' },
  'person.text.rectangle': { set: 'ionicons', name: 'id-card-outline' },
  'person.crop.circle': { set: 'ionicons', name: 'person-circle-outline' },
  sparkles: { set: 'ionicons', name: 'sparkles-outline' },
  'paperplane.fill': { set: 'ionicons', name: 'send' },
  'arrow.clockwise': { set: 'ionicons', name: 'refresh-outline' },
  'doc.on.doc': { set: 'ionicons', name: 'copy-outline' },
  'rectangle.portrait.and.arrow.right': { set: 'ionicons', name: 'log-out-outline' },
  'exclamationmark.circle.fill': { set: 'ionicons', name: 'alert-circle' },
  'checkmark.seal.fill': { set: 'ionicons', name: 'checkmark-done-circle' },
  'wifi.slash': { set: 'ionicons', name: 'cloud-offline-outline' },
  'creditcard.fill': { set: 'ionicons', name: 'card' },
  'person.2.fill': { set: 'ionicons', name: 'people' },
  'indianrupeesign.circle': { set: 'ionicons', name: 'cash-outline' },
  'hand.raised.fill': { set: 'ionicons', name: 'hand-left' },
  'list.bullet.rectangle': { set: 'ionicons', name: 'list-outline' },
  'phone.badge.checkmark': { set: 'ionicons', name: 'call' },
  'camera.viewfinder': { set: 'ionicons', name: 'scan-outline' },
  headphones: { set: 'ionicons', name: 'headset-outline' },
  'exclamationmark.shield.fill': { set: 'ionicons', name: 'shield-half' },
  'speaker.wave.2.fill': { set: 'ionicons', name: 'volume-high-outline' },
  'speaker.slash.fill': { set: 'ionicons', name: 'volume-mute-outline' },
  'play.circle.fill': { set: 'ionicons', name: 'play-circle-outline' },
  'graduationcap.fill': { set: 'ionicons', name: 'school-outline' },
} as const satisfies Partial<Record<SFSymbolName, VectorGlyph>>;

/** Brand/non-SF-Symbol icons rendered via vector icons on both iOS and Android. */
const BRAND_VECTOR_ICONS = {
  whatsapp: { set: 'ionicons', name: 'logo-whatsapp' },
} as const satisfies Record<string, VectorGlyph>;

type SfIconName = keyof typeof SF_SYMBOL_ICONS;
type BrandIconName = keyof typeof BRAND_VECTOR_ICONS;

export type IconName = SfIconName | BrandIconName;

function isBrandIcon(name: IconName): name is BrandIconName {
  return name in BRAND_VECTOR_ICONS;
}

export interface IconProps {
  /** SF Symbol name (mapped to an Android glyph) or cross-platform brand icon. */
  name: IconName;
  size?: number;
  /** Theme token for the icon color. Ignored when `color` is set. */
  tone?: ThemeColor;
  /** Explicit color override — prefer `tone`. */
  color?: string;
  weight?: SymbolViewProps['weight'];
}

export function Icon({ name, size = 20, tone = 'foreground', color, weight }: IconProps) {
  const themeColor = useThemeColor(tone);
  const tintColor = color ?? themeColor;

  if (Platform.OS === 'ios' && !isBrandIcon(name)) {
    return <SymbolView name={name} size={size} tintColor={tintColor} weight={weight} />;
  }

  const glyph: VectorGlyph = isBrandIcon(name) ? BRAND_VECTOR_ICONS[name] : SF_SYMBOL_ICONS[name];
  if (glyph.set === 'material-community') {
    return (
      <MaterialCommunityIcons
        name={glyph.name}
        size={size}
        color={tintColor}
        allowFontScaling={false}
      />
    );
  }
  return <Ionicons name={glyph.name} size={size} color={tintColor} allowFontScaling={false} />;
}
