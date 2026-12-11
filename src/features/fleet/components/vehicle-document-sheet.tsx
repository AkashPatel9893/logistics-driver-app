import { useEffect, useRef, useState } from 'react';
import { Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Alert } from '@/lib/app-alert';

import {
  AppKeyboardAvoidingView,
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Button,
  TextField,
} from '@/components/ui';
import { PhotoUploadBox } from '@/features/driver/components/photo-upload-box';
import { useLocalPhoto } from '@/features/driver/hooks/use-local-photo';
import { formatDateInput, toIsoDate } from '@/lib/api/onboarding';
import {
  evaluateOcrGate,
  isOcrBlocking,
  scanDocumentPhoto,
  type OcrScanResult,
} from '@/lib/document-ocr';
import { useTranslation } from '@/lib/i18n';

export type VehicleDocumentType =
  'RC' | 'INSURANCE' | 'PUC' | 'FITNESS' | 'STATE_PERMIT' | 'NATIONAL_PERMIT';

export interface VehicleDocumentSubmission {
  type: VehicleDocumentType;
  photoUri: string;
  /** Optional back-side photo for two-sided cards such as RC. */
  backPhotoUri?: string;
  /** ISO date; undefined for the RC, which does not expire. */
  expiryDate?: string;
}

export interface VehicleDocumentSheetProps {
  visible: boolean;
  type: VehicleDocumentType;
  title: string;
  submitting?: boolean;
  /** Optional registration plate for on-device OCR cross-verification. */
  expectedPlate?: string | null;
  /** Line under the title; defaults to the fleet owner's wording. */
  note?: string;
  /** Kinds to pick from (a permit is state or national); `type` is the first choice. */
  choices?: { type: VehicleDocumentType; label: string }[];
  onSubmit: (submission: VehicleDocumentSubmission) => void;
  onClose: () => void;
}

/** One vehicle document: a photo (OCR-gated) and, where applicable, its expiry date. */
export function VehicleDocumentSheet({
  visible,
  type,
  title,
  submitting = false,
  expectedPlate,
  note = 'An admin checks it, usually within a day. You can assign a driver once it is verified.',
  choices,
  onSubmit,
  onClose,
}: VehicleDocumentSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  // Owners and drivers often already have their RC or papers on the phone, so gallery is offered.
  const photo = useLocalPhoto(undefined, { allowLibrary: true });
  const backPhoto = useLocalPhoto(undefined, { allowLibrary: true });
  const [expiry, setExpiry] = useState('');
  const [error, setError] = useState<string>();
  const [picked, setPicked] = useState<VehicleDocumentType | null>(null);
  const chosen = picked ?? type;
  const needsExpiry = chosen !== 'RC';

  const [scanEntry, setScanEntry] = useState<{
    uri: string;
    kind: VehicleDocumentType;
    result: OcrScanResult;
  } | null>(null);
  const autoExpiryRef = useRef('');

  useEffect(() => {
    const uri = photo.uri;
    if (!uri) return;
    let active = true;
    void scanDocumentPhoto(uri, chosen).then((res) => {
      if (!active) return;
      setScanEntry({ uri, kind: chosen, result: res });
      if (needsExpiry && res.expiryDate && (!expiry || expiry === autoExpiryRef.current)) {
        setExpiry(res.expiryDate);
        autoExpiryRef.current = res.expiryDate;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.uri, chosen]);

  const scanResult =
    photo.uri && scanEntry?.uri === photo.uri && scanEntry.kind === chosen
      ? scanEntry.result
      : null;
  const scanning = Boolean(photo.uri) && scanResult === null;

  const ocrEval = evaluateOcrGate(chosen, scanResult, scanning, expectedPlate);
  const ocrBlocked = Boolean(photo.uri) && isOcrBlocking(ocrEval.status);

  const handleSubmit = () => {
    if (!photo.uri) return setError('Add a clear photo of the document.');
    if (ocrBlocked) {
      return setError(
        ocrEval.status === 'mismatch'
          ? t('ocr.mismatchTitle')
          : ocrEval.status === 'scanning'
            ? t('ocr.scanning')
            : t('ocr.unreadableTitle'),
      );
    }
    const expiryDate = needsExpiry ? toIsoDate(expiry) : null;
    if (needsExpiry && !expiryDate) return setError('Enter the expiry date as DD/MM/YYYY.');
    setError(undefined);
    onSubmit({
      type: chosen,
      photoUri: photo.uri,
      backPhotoUri: chosen === 'RC' && backPhoto.uri ? backPhoto.uri : undefined,
      expiryDate: expiryDate ?? undefined,
    });
  };

  // Android Back: a photo or date already entered is not thrown away without asking.
  const handleBack = () => {
    if (submitting) return;
    if (!photo.uri && !backPhoto.uri && !expiry) return onClose();
    Alert.alert('Discard this document?', 'The photo and date you added will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleBack}>
      {/* Lifts the sheet above the keyboard so the expiry date and Send stay visible. */}
      <AppKeyboardAvoidingView className="justify-end bg-black/40">
        <AppView
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 12 }}
          className="max-h-[88%] rounded-t-3xl bg-background px-5 pt-5"
        >
          <AppText className="text-[18px] font-extrabold text-foreground">{title}</AppText>
          <AppText className="mb-4 mt-1 text-[13px] text-muted">{note}</AppText>
          {choices && choices.length > 1 ? (
            <AppView row className="mb-4 gap-2">
              {choices.map((choice) => {
                const active = choice.type === chosen;
                return (
                  <AppPressable
                    key={choice.type}
                    onPress={() => setPicked(choice.type)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    className={`flex-1 items-center rounded-2xl border px-3 py-2.5 ${
                      active ? 'border-[#FF5722] bg-[#FF5722]/10' : 'border-border bg-surface'
                    }`}
                  >
                    <AppText
                      className={`text-[14px] font-bold ${active ? 'text-[#FF5722]' : 'text-foreground'}`}
                    >
                      {choice.label}
                    </AppText>
                  </AppPressable>
                );
              })}
            </AppView>
          ) : null}

          {/* Sized to its content: the sheet has no fixed height, so flex-1 would collapse it. */}
          <AppScrollView
            className="flex-initial"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <AppView className="gap-4 pb-2">
              <PhotoUploadBox
                label={chosen === 'RC' ? t('ocr.frontSide') : undefined}
                title="Add photo"
                hint="Take a clear photo or choose one from the gallery"
                photoUri={photo.uri}
                onSelectPhoto={() => {
                  setError(undefined);
                  void photo.pick();
                }}
                onRetakePhoto={() => {
                  setError(undefined);
                  void photo.pickFrom('camera');
                }}
                onChooseGallery={() => {
                  setError(undefined);
                  void photo.pickFrom('library');
                }}
                uploading={submitting}
                ocrStatus={photo.uri ? ocrEval.status : 'idle'}
                ocrDetectedNumber={ocrEval.detectedNumber}
                ocrEnteredNumber={ocrEval.enteredNumber}
                ocrFieldLabel={ocrEval.fieldLabel}
              />
              {chosen === 'RC' ? (
                <PhotoUploadBox
                  label={`${t('ocr.backSide')} (${t('common.optional')})`}
                  title="Add RC back photo"
                  hint="Include the back side if details are printed on both sides"
                  photoUri={backPhoto.uri}
                  onSelectPhoto={() => void backPhoto.pick()}
                  onRetakePhoto={() => void backPhoto.pickFrom('camera')}
                  onChooseGallery={() => void backPhoto.pickFrom('library')}
                  uploading={submitting}
                />
              ) : null}
              {needsExpiry ? (
                <TextField
                  variant="outlined"
                  label="Expiry date"
                  placeholder="DD/MM/YYYY"
                  value={expiry}
                  onChangeText={(value) => {
                    setError(undefined);
                    setExpiry(formatDateInput(value));
                  }}
                  keyboardType="number-pad"
                  maxLength={10}
                />
              ) : null}
              {error ? (
                <AppText className="text-[13px] font-medium text-error">{error}</AppText>
              ) : null}
            </AppView>
          </AppScrollView>

          <Button
            variant="brand"
            label={submitting ? 'Sending…' : 'Send for verification'}
            className="mt-4"
            size="lg"
            disabled={submitting || !photo.uri || ocrBlocked}
            loading={submitting}
            onPress={handleSubmit}
          />
          <Button
            variant="outline"
            label="Cancel"
            className="mt-2"
            disabled={submitting}
            onPress={handleBack}
          />
        </AppView>
      </AppKeyboardAvoidingView>
    </Modal>
  );
}
