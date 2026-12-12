import { useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';

import { AppPressable, AppText, AppView, Icon } from '@/components/ui';

import { COMPANY_TYPES } from '../company';

export interface CompanyTypePickerProps {
  value: string;
  onChange: (value: string) => void;
}

/** Inline drop-down for the kind of company. */
export function CompanyTypePicker({ value, onChange }: CompanyTypePickerProps) {
  const [open, setOpen] = useState(false);

  return (
    <AppView>
      <AppText className="mb-2 text-label-sm font-semibold text-foreground-secondary">
        Company type
      </AppText>
      <AppPressable
        onPress={() => {
          KeyboardController.dismiss();
          setOpen((prev) => !prev);
        }}
        className="flex-row items-center justify-between rounded-2xl border border-divider bg-surface px-4 py-3.5 shadow-card-subtle active:bg-surface-muted"
      >
        <AppView row className="items-center gap-3">
          <Icon name="briefcase" size={20} tone="icon-subtle" />
          <AppText className="text-label-md font-semibold text-foreground">
            {value || 'Select company type'}
          </AppText>
        </AppView>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} size={18} tone="icon-subtle" />
      </AppPressable>

      {open ? (
        <AppView className="mt-2 rounded-2xl border border-divider bg-surface p-2 shadow-card-elevated">
          {COMPANY_TYPES.map((type) => (
            <AppPressable
              key={type}
              onPress={() => {
                onChange(type);
                setOpen(false);
              }}
              className={`flex-row items-center justify-between rounded-xl px-3 py-2.5 ${
                value === type ? 'bg-brand-soft' : 'active:bg-surface-muted'
              }`}
            >
              <AppText
                className={`text-label-sm ${
                  value === type ? 'font-bold text-brand-strong' : 'font-medium text-foreground'
                }`}
              >
                {type}
              </AppText>
              {value === type ? <Icon name="checkmark" size={16} tone="brand" /> : null}
            </AppPressable>
          ))}
        </AppView>
      ) : null}
    </AppView>
  );
}
