import { useState } from 'react';

import { AppImage, type AppImageProps } from '@/components/ui';
import { useVehicleTypes } from '@/hooks/use-driver';

import { getBundledVehicleImage, getVehicleImage } from '../vehicle-images';

export interface VehicleImageProps extends Omit<AppImageProps, 'source'> {
  /**
   * Picture from the backend; may be missing or a broken link. When missing, the backend's
   * picture for `type` from GET /vehicle-types is used, and only then the bundled one.
   */
  imageUrl?: string | null;
  /** Vehicle type code or name, used to pick the bundled picture. */
  type?: string | null;
}

/** Vehicle picture: the backend's (given, or looked up by type), else the bundled one for its type. */
export function VehicleImage({
  imageUrl,
  type,
  contentFit = 'contain',
  ...props
}: VehicleImageProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Cached for an hour and shared by every vehicle picture on screen.
  const { data: vehicleTypes } = useVehicleTypes();
  const key = type?.trim().toUpperCase();
  const typeUrl = key
    ? vehicleTypes?.find((t) => t.code?.toUpperCase() === key || t.name?.toUpperCase() === key)
        ?.imageUrl
    : null;
  const backendUrl = imageUrl || typeUrl || null;
  const url = backendUrl && backendUrl !== failedUrl ? backendUrl : null;

  return (
    <AppImage
      {...props}
      contentFit={contentFit}
      source={getVehicleImage(url, type)}
      // The bundled picture shows at once while the backend's one loads.
      placeholder={url ? (getBundledVehicleImage(type) as any) : undefined}
      placeholderContentFit={contentFit}
      onError={() => {
        if (url) setFailedUrl(url);
      }}
    />
  );
}
