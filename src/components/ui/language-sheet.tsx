import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppPressable } from '@/components/ui/app-pressable';
import { AppText } from '@/components/ui/app-text';
import { AppView } from '@/components/ui/app-view';
import { Icon } from '@/components/ui/icon';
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
 * 5-language picker bottom sheet (English, Kannada, Hindi, Tamil, Telugu) with native-script
 * glyph badges, safe-area inset handling for Android 3-button nav, and instant live switching.
 */
export function LanguageSheet({ visible, onClose, onSelectLanguage }: LanguageSheetProps) {
  const { language, t } = useTranslation();
  const insets = useSafeAreaInsets();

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
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <AppView className="flex-1 justify-end bg-black/45">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={t('common.close')}
        />
        <AppView
          className="rounded-t-3xl bg-surface px-5 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 20) + 12 }}
        >
          <AppView className="mb-4 items-center">
            <AppView className="h-1 w-10 rounded-full bg-border-strong" />
          </AppView>
          <AppView className="mb-4 flex-row items-center justify-between gap-3">
            <AppView className="min-w-0 flex-1">
              <AppText accessibilityRole="header" className="text-lg font-bold text-foreground">
                {t('language.title')}
              </AppText>
              <AppText className="mt-0.5 text-xs text-muted">{t('language.subtitle')}</AppText>
            </AppView>
            <AppPressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              className="size-9 items-center justify-center rounded-full bg-surface-muted"
            >
              <Icon name="xmark" size={16} tone="foreground" />
            </AppPressable>
          </AppView>

          <AppView className="gap-2.5">
            {SUPPORTED_LANGUAGES.map((option) => {
              const selected = option.code === language;
              return (
                <AppPressable
                  key={option.code}
                  onPress={() => handleSelect(option.code)}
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
                    className={cn(
                      'size-11 shrink-0 items-center justify-center rounded-xl',
                      selected ? 'bg-brand' : 'bg-surface-muted',
                    )}
                  >
                    <AppText
                      allowFontScaling={false}
                      className={cn(
                        'text-base font-bold',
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
                        'text-[15px] font-bold',
                        selected ? 'text-brand-strong' : 'text-foreground',
                      )}
                    >
                      {option.nativeName}
                    </AppText>
                    <AppText numberOfLines={1} className="mt-0.5 text-xs text-muted">
                      {option.englishName}
                    </AppText>
                  </AppView>
                  <AppView
                    className={cn(
                      'size-5 items-center justify-center rounded-full border-2',
                      selected ? 'border-brand bg-brand' : 'border-border-strong bg-transparent',
                    )}
                  >
                    {selected ? <Icon name="checkmark" size={11} tone="brand-foreground" /> : null}
                  </AppView>
                </AppPressable>
              );
            })}
          </AppView>
        </AppView>
      </AppView>
    </Modal>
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
          'text-xs font-semibold',
          isOnBrand ? 'text-brand-foreground' : 'text-foreground',
        )}
      >
        {languageOption.nativeName}
      </AppText>
      <Icon name="chevron.down" size={13} tone={isOnBrand ? 'brand-foreground' : 'muted'} />
    </AppPressable>
  );
}
