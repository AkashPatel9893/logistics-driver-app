import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';

import { requestAutoStart } from '@/features/registration/next-step';
import { Alert } from '@/lib/app-alert';
import { getErrorMessage } from '@/lib/api/api-error';
import { authApi, getReferralRejectionMessage } from '@/lib/api/auth';
import { normalizePhoneInput } from '@/lib/format';

import { driverProfileSchema } from '../schema';
import { useAuthStore } from '../use-auth-store';
import { useCityStore } from '../use-city-store';
import { useDobField } from './use-dob-field';

type FieldErrors = { name?: string; phone?: string; dob?: string };

/** Stored as +91XXXXXXXXXX; the field shows just the 10 digits. */
function localDigits(phone: string | null | undefined): string {
  return phone?.replace(/^\+91/, '').replace(/\D/g, '') ?? '';
}

export function useOnboardingForm() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(localDigits(user?.phone));
  const dobField = useDobField(user?.dob ?? '');
  const { dob } = dobField;
  const [referralCode, setReferralCode] = useState('');
  const [validationErrors, setValidationErrors] = useState<FieldErrors>({});
  // Required consent: the account holder confirms they are 18 or older.
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);

  const updateProfile = useMutation({
    mutationFn: authApi.updateProfile,
    onSuccess: (updated) => {
      const { referral, ...profileUser } = updated;
      const mergedUser = {
        ...profileUser,
        email: profileUser.email || useAuthStore.getState().user?.email || '',
      };
      // Straight into the first document step (Documents stays underneath for back / resume).
      // Requested before setUser: saving the profile makes the sign-up layout redirect to
      // Documents on its own, and that screen must already know to open the first step.
      requestAutoStart();
      useAuthStore.getState().setUser(mergedUser);
      // A driver stays in registration until approved (see Home).
      router.replace('/registration');
      if (referral?.applied === false && referral.errorCode) {
        Alert.alert('Referral code not applied', getReferralRejectionMessage(referral.errorCode));
      }
    },
    onError: (error) => Alert.alert('Could not save profile', getErrorMessage(error)),
  });

  const clearError = (field: keyof FieldErrors) =>
    setValidationErrors((prev) => ({ ...prev, [field]: undefined }));

  const handleNameChange = (text: string) => {
    clearError('name');
    setName(text);
  };

  const handlePhoneChange = (text: string) => {
    clearError('phone');
    setPhone(normalizePhoneInput(text));
  };

  const handleReferralCodeChange = (text: string) => {
    setReferralCode(
      text
        .replace(/[^A-Za-z0-9_-]/g, '')
        .toUpperCase()
        .slice(0, 16),
    );
  };

  const handleSubmit = () => {
    if (updateProfile.isPending || !isAdultConfirmed) return;
    void KeyboardController.dismiss();
    const result = driverProfileSchema.safeParse({ name, phone, dob });
    if (!result.success) {
      const errors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof FieldErrors;
        errors[field] ??= issue.message;
      }
      setValidationErrors(errors);
      if (errors.dob) dobField.setError(errors.dob);
      return;
    }
    const cleanReferral = referralCode.trim();
    updateProfile.mutate({
      ...result.data,
      marketCode: useCityStore.getState().city?.marketCode,
      ageConfirmed: true,
      ...(cleanReferral ? { referralCode: cleanReferral } : {}),
    });
  };

  return {
    name,
    phone,
    dob,
    referralCode,
    isLoading: updateProfile.isPending,
    isAdultConfirmed,
    toggleAdultConfirmed: () => setIsAdultConfirmed((v) => !v),
    isFormValid:
      name.trim().length >= 2 && phone.length === 10 && dob.length === 14 && isAdultConfirmed,
    validationErrors: { ...validationErrors, dob: dobField.error },
    handleNameChange,
    handlePhoneChange,
    handleReferralCodeChange,
    handleDobChange: dobField.handleChange,
    handleDobBlur: dobField.handleBlur,
    handleSubmit,
  };
}
