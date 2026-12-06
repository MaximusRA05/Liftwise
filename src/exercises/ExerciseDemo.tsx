import React from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { mediaFor } from './catalog';

// The dataset's GIFs are drawn dark on white. Inverting them gives the Titanium look (light lines on
// black). RN's `filter` style works on Android and web; iOS ignores part of it, so there the original shows.
const NEGATIVE = 'invert(1) grayscale(1) contrast(1.1) brightness(0.9)';
const filter = Platform.OS === 'ios' ? undefined : NEGATIVE;

/**
 * The looping demo of an exercise, loaded from the dataset's GitHub raw URL and kept in expo-image's
 * disk cache. Renders nothing for exercises without media; callers show a plain card instead.
 */
export function ExerciseDemo({ id, style, contentFit = 'cover' }: { id: string; style?: StyleProp<ViewStyle>; contentFit?: 'cover' | 'contain' }) {
  const media = mediaFor(id);
  if (!media) return null;
  return (
    <Image
      source={{ uri: media.gif }}
      placeholder={{ uri: media.image }}
      contentFit={contentFit}
      cachePolicy="memory-disk"
      recyclingKey={id}
      transition={200}
      accessible={false}
      style={[style as object, filter ? { filter } : null]}
    />
  );
}
