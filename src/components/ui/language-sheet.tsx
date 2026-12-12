import { useEffect } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';

import { AppPressable } from '@/components/ui/app-pressable';
import { AppSheetModal } from '@/components/ui/app-sheet-modal';
import { AppText } from '@/components/ui/app-text';
import { AppView } from '@/components/ui/app-view';
import { Icon } from '@/components/ui/icon';
import { RadioIndicator } from '@/components/ui/radio-indicator';
import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import {
  setSelectedLanguage,
  SUPPORTED_LANGUAGES,
  useTranslation,
  type LanguageCode,
} from '@/lib/i18n';

export interface LanguageSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectLanguage?: (code: LanguageCode) => void;
}

/**
 * 5-language picker bottom sheet (English, Kannada, Hindi, Tamil, Telugu) using unified
 * `AppSheetModal` chrome, native-script glyph badges, and `RadioIndicator`.
 */
export function LanguageSheet({ visible, onClose, onSelectLanguage }: LanguageSheetProps) {
  const { language, t } = useTranslation();

  useEffect(() => {
    if (visible) void KeyboardController.dismiss();
  }, [visible]);

  const handleSelect = (code: LanguageCode) => {
    haptics.selection();
    setSelectedLanguage(code);
    onSelectLanguage?.(code);
    onClose();
  };

  return (
    <AppSheetModal
      visible={visible}
      onClose={onClose}
      title={t('language.title')}
      subtitle={t('language.subtitle')}
    >
      <AppView className="gap-2.5 pb-1">
        {SUPPORTED_LANGUAGES.map((option) => {
          const selected = option.code === language;
          return (
            <AppPressable
              key={option.code}
              onPress={() => handleSelect(option.code)}
              pressScale={0.98}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${option.nativeName}, ${option.englishName}`}
              className={cn(
                'flex-row items-center gap-3.5 rounded-2xl border px-3.5 py-3',
                selected
                  ? 'border-brand bg-brand-soft'
                  : 'border-border bg-surface active:bg-surface-muted',
              )}
            >
              <AppView
                center
                className={cn(
                  'size-11 shrink-0 rounded-xl',
                  selected ? 'bg-brand' : 'bg-surface-muted',
                )}
              >
                <AppText
                  allowFontScaling={false}
                  className={cn(
                    'text-label-lg font-bold',
                    selected ? 'text-brand-foreground' : 'text-foreground',
                  )}
                >
                  {option.glyph}
                </AppText>
              </AppView>
              <AppView className="min-w-0 flex-1">
                <AppText
                  numberOfLines={1}
                  className={cn(
                    'text-label-md font-bold',
                    selected ? 'text-brand-strong' : 'text-foreground',
                  )}
                >
                  {option.nativeName}
                </AppText>
                <AppText numberOfLines={1} className="mt-0.5 text-label-xs text-muted">
                  {option.englishName}
                </AppText>
              </AppView>
              <RadioIndicator selected={selected} />
            </AppPressable>
          );
        })}
      </AppView>
    </AppSheetModal>
  );
}

/** Compact globe pill button for Login / Auth headers. */
export function LanguagePill({
  onPress,
  tone = 'surface',
  className,
}: {
  onPress: () => void;
  tone?: 'surface' | 'onBrand';
  className?: string;
}) {
  const { languageOption, t } = useTranslation();
  const isOnBrand = tone === 'onBrand';
  return (
    <AppPressable
      onPress={() => {
        void KeyboardController.dismiss();
        onPress();
      }}
      pressScale={0.96}
      accessibilityRole="button"
      accessibilityLabel={`${t('language.rowLabel')}: ${languageOption.nativeName}`}
      className={cn(
        'min-h-9 flex-row items-center gap-1.5 rounded-full px-3 py-1.5',
        isOnBrand
          ? 'border border-white/25 bg-white/15 active:opacity-80'
          : 'border border-border bg-surface-muted active:opacity-80',
        className,
      )}
    >
      <Icon name="globe" size={14} tone={isOnBrand ? 'brand-foreground' : 'brand'} />
      <AppText
        numberOfLines={1}
        maxFontSizeMultiplier={1.1}
        className={cn(
          'text-label-xs font-semibold',
          isOnBrand ? 'text-brand-foreground' : 'text-foreground',
        )}
      >
        {languageOption.nativeName}
      </AppText>
      <Icon name="chevron.down" size={13} tone={isOnBrand ? 'brand-foreground' : 'muted'} />
    </AppPressable>
  );
}
