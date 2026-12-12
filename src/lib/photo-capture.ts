import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';

import { getErrorMessage } from '@/lib/api/api-error';
import { validateLocalUploadFile } from '@/lib/api/file-part';
import { Alert } from '@/lib/app-alert';

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.85,
  exif: false,
};

async function validatePickedPhoto(uri: string | null): Promise<string | null> {
  if (!uri) return null;
  try {
    await validateLocalUploadFile(uri);
    return uri;
  } catch (error) {
    Alert.alert('Photo cannot be used', getErrorMessage(error));
    return null;
  }
}

/**
 * Takes a photo with the camera. Photos are captured live by default (selfies, pickup/drop proof,
 * most documents), so a driver can't upload someone else's document or an old photo. Resolves null
 * if the user cancels, the camera can't be used, or the photo fails size/format validation.
 */
export async function capturePhoto(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Camera access needed',
      'Allow camera access in Settings to take verification photos.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open settings', onPress: () => Linking.openSettings() },
      ],
    );
    return null;
  }
  try {
    const result = await ImagePicker.launchCameraAsync(PICKER_OPTIONS);
    const uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
    return await validatePickedPhoto(uri);
  } catch {
    Alert.alert('Camera unavailable', 'This device has no camera that can take the photo.');
    return null;
  }
}

/**
 * Picks an existing photo from the gallery. Offered for vehicle papers (RC, insurance, pollution)
 * and identity cards/driving licence, which partners often already have on the phone.
 */
export async function pickPhotoFromLibrary(): Promise<string | null> {
  // The system photo picker needs no storage permission.
  const result = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  const uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
  return await validatePickedPhoto(uri);
}

/** Camera or gallery, as the person chooses. */
export function captureOrPickPhoto(): Promise<string | null> {
  return new Promise((resolve) => {
    Alert.alert(
      'Add the document',
      undefined,
      [
        { text: 'Take photo', onPress: () => void capturePhoto().then(resolve) },
        { text: 'Choose from gallery', onPress: () => void pickPhotoFromLibrary().then(resolve) },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}
