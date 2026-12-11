import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  TextField,
} from '@/components/ui';
import { goToNextStep } from '@/features/registration/next-step';
import { useDriverProfile, useSaveBank } from '@/hooks/use-driver';
import { getErrorMessage } from '@/lib/api/api-error';
import type { DriverProfile } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const STATUS_LABEL = {
  verified: 'Verified',
  under_review: 'In review',
  rejected: 'Rejected',
} as const;
const STATUS_STYLE = {
  verified: 'bg-emerald-500/15 text-emerald-700',
  under_review: 'bg-amber-500/15 text-amber-700',
  rejected: 'bg-red-500/15 text-red-700',
} as const;

function SavedRow({ label, value }: { label: string; value: string }) {
  return (
    <AppView row className="items-center justify-between gap-4 border-t border-border/60 py-3">
      <AppText className="text-[13px] text-muted">{label}</AppText>
      <AppText className="flex-1 text-right text-[14px] font-bold text-foreground">{value}</AppText>
    </AppView>
  );
}

/** Waits for the saved details, so the form never opens empty while they are still loading. */
export function SetupBankScreen() {
  const { data: profile, isLoading } = useDriverProfile();
  if (!profile) {
    return (
      <SetupScreenLayout title="Bank details" subtitle="Wallet payouts go to this account">
        <AppView className="flex-1 items-center justify-center p-6">
          {isLoading ? (
            <AppSpinner size="large" />
          ) : (
            <AppText className="text-muted">Could not load your bank details.</AppText>
          )}
        </AppView>
      </SetupScreenLayout>
    );
  }
  return <SetupBankForm profile={profile} />;
}

function SetupBankForm({ profile }: { profile: DriverProfile }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const saveBank = useSaveBank();
  const current = profile.bank ?? null;
  // A saved account is shown as a summary first; the form opens immediately if none or rejected.
  const [changing, setChanging] = useState(current === null || current.status === 'rejected');

  const [holderName, setHolderName] = useState(current?.holderName ?? profile.name ?? '');
  // The full account number is never sent back to the app; re-enter to change it.
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccount, setConfirmAccount] = useState('');
  const [ifscCode, setIfscCode] = useState(current?.ifscCode ?? '');
  const [error, setError] = useState<string>();

  const cleanHolder = holderName.trim();
  const cleanIfsc = ifscCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const holderInvalid = cleanHolder.length > 0 && cleanHolder.length < 2;
  const mismatchAccount =
    confirmAccount.length > 0 && accountNumber.length > 0 && accountNumber !== confirmAccount;
  const ifscInvalid = cleanIfsc.length === 11 && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc);

  const handleSave = () => {
    if (saveBank.isPending) return;
    if (cleanHolder.length < 2) {
      return setError('Enter the account holder name as printed on your bank passbook.');
    }
    if (!/^\d{6,18}$/.test(accountNumber)) {
      return setError('Enter a valid 6–18 digit bank account number.');
    }
    if (accountNumber !== confirmAccount) {
      return setError('Account numbers do not match.');
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      return setError('Enter a valid 11-character IFSC code (e.g. HDFC0001234).');
    }
    KeyboardController.dismiss();
    setError(undefined);
    saveBank.mutate(
      { holderName: cleanHolder, accountNumber, ifscCode: cleanIfsc },
      {
        onSuccess: (updated) => {
          const last4 = updated.bank?.accountLast4 ?? '';
          // Saved but refused by the bank check: stay here so it can be corrected.
          if (updated.bank?.status === 'rejected') {
            setError(
              `The account ending ${last4} could not be verified. Check the account number and IFSC code, then submit again.`,
            );
            return;
          }
          Alert.alert('Bank account submitted', `Account ending ${last4} has been added.`, [
            { text: 'OK', onPress: () => void goToNextStep(router, queryClient, 'bank') },
          ]);
        },
        onError: (e) => setError(getErrorMessage(e)),
      },
    );
  };

  return (
    <SetupScreenLayout title="Bank details" subtitle="Wallet payouts go to this account">
      <AppKeyboardAwareScrollView
        contentContainerClassName="gap-5 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 28 }}
      >
        {current ? (
          <AppView className="rounded-3xl border border-border bg-card px-5 pb-2 pt-4">
            <AppView row className="items-center justify-between pb-3">
              <AppText className="text-[16px] font-extrabold text-foreground">
                Saved bank account
              </AppText>
              <AppView
                className={`rounded-full px-3 py-1 ${STATUS_STYLE[current.status].split(' ')[0]}`}
              >
                <AppText
                  className={`text-[12px] font-bold ${STATUS_STYLE[current.status].split(' ')[1]}`}
                >
                  {STATUS_LABEL[current.status]}
                </AppText>
              </AppView>
            </AppView>
            <SavedRow label="Bank" value={current.bankName} />
            <SavedRow label="Account holder" value={current.holderName} />
            <SavedRow label="Account number" value={`•••• ${current.accountLast4}`} />
            <SavedRow label="IFSC" value={current.ifscCode} />
            {current.status === 'rejected' ? (
              <AppView
                row
                className="mb-2 mt-1 items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 p-3"
              >
                <Icon name="exclamationmark.circle.fill" size={16} color="#dc2626" />
                <AppText className="flex-1 text-[12px] leading-[17px] text-red-700 dark:text-red-400">
                  This bank account could not be verified. Check the account number and IFSC code,
                  then submit again below.
                </AppText>
              </AppView>
            ) : null}
          </AppView>
        ) : null}

        {current && !changing ? (
          <>
            <AppText className="px-1 text-[12px] leading-5 text-muted">
              For your security the full account number is never shown again.
            </AppText>
            <Button
              label="Change bank account"
              variant="outline"
              onPress={() => setChanging(true)}
              size="lg"
            />
          </>
        ) : null}

        {changing ? (
          <>
            <TextField
              variant="outlined"
              label="Account holder name"
              required
              value={holderName}
              onChangeText={(text) => {
                setHolderName(text);
                setError(undefined);
              }}
              placeholder="As printed on your passbook"
              autoCapitalize="words"
              error={holderInvalid ? 'Enter at least 2 characters' : undefined}
              leading={<Icon name="person" size={18} tone="icon-subtle" />}
            />

            <TextField
              variant="outlined"
              label="Account number"
              required
              hint={
                current
                  ? `Enter the full number. The saved account ends ${current.accountLast4}.`
                  : undefined
              }
              value={accountNumber}
              onChangeText={(t) => {
                setAccountNumber(t.replace(/\D/g, ''));
                setError(undefined);
              }}
              placeholder="6–18 digits"
              keyboardType="number-pad"
              maxLength={18}
              secureTextEntry
              leading={<Icon name="banknote" size={18} tone="icon-subtle" />}
            />

            <TextField
              variant="outlined"
              label="Confirm account number"
              required
              value={confirmAccount}
              onChangeText={(t) => {
                setConfirmAccount(t.replace(/\D/g, ''));
                setError(undefined);
              }}
              placeholder="Re-enter account number"
              keyboardType="number-pad"
              maxLength={18}
              error={mismatchAccount ? 'Account numbers do not match' : undefined}
              leading={<Icon name="checkmark" size={18} tone="icon-subtle" />}
            />

            <TextField
              variant="outlined"
              label="IFSC code"
              required
              value={ifscCode}
              onChangeText={(t) => {
                setIfscCode(t.replace(/[^A-Z0-9]/gi, '').toUpperCase());
                setError(undefined);
              }}
              placeholder="HDFC0001234"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={11}
              error={ifscInvalid ? 'Enter a valid IFSC code (e.g. HDFC0001234)' : undefined}
              hint="11 characters: 4 letters, 0, then 6 alphanumeric characters"
              leading={<Icon name="tag.fill" size={18} tone="icon-subtle" />}
            />

            {error ? (
              <AppView
                row
                className="items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 p-3"
              >
                <Icon name="exclamationmark.circle.fill" size={16} color="#dc2626" />
                <AppText className="flex-1 text-[13px] font-medium text-error">{error}</AppText>
              </AppView>
            ) : null}

            <Button
              variant="brand"
              label={current ? 'Update bank account' : 'Submit bank account'}
              onPress={handleSave}
              loading={saveBank.isPending}
              disabled={saveBank.isPending}
              size="lg"
              textClassName="font-extrabold text-base"
            />

            {current ? (
              <Button
                label="Cancel"
                variant="ghost"
                onPress={() => {
                  setError(undefined);
                  setChanging(false);
                }}
                size="lg"
              />
            ) : null}
          </>
        ) : null}
      </AppKeyboardAwareScrollView>
    </SetupScreenLayout>
  );
}
