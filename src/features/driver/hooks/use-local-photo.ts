import { useState } from 'react';

import { readDraftPhoto, saveDraftPhoto } from '@/features/registration/drafts';
import { capturePhoto, captureOrPickPhoto, pickPhotoFromLibrary } from '@/lib/photo-capture';

export interface LocalPhoto {
  /** Local file URI of the chosen photo; sent to the backend when the form is submitted. */
  uri: string | null;
  pick: () => Promise<void>;
  /** Straight to the camera or the gallery, for screens with a button for each. */
  pickFrom: (source: 'camera' | 'library' | 'either') => Promise<void>;
}

/**
 * One photo field whose file is uploaded together with the form, not on selection.
 * The camera by default; `allowLibrary` also offers the gallery (fleet vehicle papers only). With a
 * `draftKey` the photo is kept on the phone until the form is submitted, so closing the app mid-step
 * doesn't lose it.
 */
export function useLocalPhoto(draftKey?: string, { allowLibrary = false } = {}): LocalPhoto {
  const [uri, setUri] = useState<string | null>(() => (draftKey ? readDraftPhoto(draftKey) : null));
  const keep = async (picked: string | null) => {
    if (!picked) return;
    setUri(draftKey ? await saveDraftPhoto(draftKey, picked) : picked);
  };
  const pick = async () => keep(await (allowLibrary ? captureOrPickPhoto() : capturePhoto()));
  const pickFrom = async (source: 'camera' | 'library' | 'either') => {
    if (!allowLibrary || source === 'camera') return keep(await capturePhoto());
    return keep(await (source === 'library' ? pickPhotoFromLibrary() : captureOrPickPhoto()));
  };
  return { uri, pick, pickFrom };
}
