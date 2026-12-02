import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';

import { Alert } from '@/lib/app-alert';

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.6,
  exif: false,
};

/**
 * Takes a photo with the camera. Photos are captured live by default (selfies, pickup/drop proof,
 * most documents), so a driver can't upload someone else's document or an old photo. Resolves null
 * if the user cancels or the camera can't be used.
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
    return result.canceled ? null : (result.assets[0]?.uri ?? null);
  } catch {
    Alert.alert('Camera unavailable', 'This device has no camera that can take the photo.');
    return null;
  }
}

/**
 * Picks an existing photo from the gallery. Offered for a fleet owner's vehicle papers (RC,
 * insurance, pollution) and the driving licence, which people often already have on the phone.
 */
export async function pickPhotoFromLibrary(): Promise<string | null> {
  // The system photo picker needs no storage permission.
  const result = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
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
