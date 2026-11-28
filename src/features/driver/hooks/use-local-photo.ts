import { useState } from 'react';

import { readDraftPhoto, saveDraftPhoto } from '@/features/registration/drafts';
import { capturePhoto, captureOrPickPhoto } from '@/lib/photo-capture';

export interface LocalPhoto {
  /** Local file URI of the chosen photo; sent to the backend when the form is submitted. */
  uri: string | null;
  pick: () => Promise<void>;
}

/**
 * One photo field whose file is uploaded together with the form, not on selection.
 * The camera by default; `allowLibrary` also offers the gallery (fleet vehicle papers only). With a
 * `draftKey` the photo is kept on the phone until the form is submitted, so closing the app mid-step
 * doesn't lose it.
 */
export function useLocalPhoto(draftKey?: string, { allowLibrary = false } = {}): LocalPhoto {
  const [uri, setUri] = useState<string | null>(() => (draftKey ? readDraftPhoto(draftKey) : null));
  const pick = async () => {
    const picked = await (allowLibrary ? captureOrPickPhoto() : capturePhoto());
    if (!picked) return;
    setUri(draftKey ? await saveDraftPhoto(draftKey, picked) : picked);
  };
  return { uri, pick };
}
