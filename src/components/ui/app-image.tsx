import { Image, type ImageProps } from 'expo-image';
import type { ImageSourcePropType } from 'react-native';
import { withUniwind } from 'uniwind';

const StyledImage = withUniwind(Image);

export interface AppImageProps extends Omit<ImageProps, 'source'> {
  source?: ImageProps['source'] | ImageSourcePropType;
  className?: string;
}

function isSignedFileSource(source: AppImageProps['source']): boolean {
  if (!source) return false;
  if (typeof source === 'string') return source.includes('/files/');
  if (typeof source === 'object' && !Array.isArray(source) && 'uri' in source) {
    return typeof source.uri === 'string' && source.uri.includes('/files/');
  }
  return false;
}

/**
 * expo-image with Uniwind `className` support and the app's default transition.
 * Disables disk/memory caching automatically for short-lived signed `/files/{token}` URLs (§12.2).
 */
export function AppImage({ transition = 200, source, cachePolicy, ...props }: AppImageProps) {
  const effectivePolicy = cachePolicy ?? (isSignedFileSource(source) ? 'none' : undefined);
  return (
    <StyledImage
      transition={transition}
      source={source as any}
      cachePolicy={effectivePolicy}
      {...props}
    />
  );
}
