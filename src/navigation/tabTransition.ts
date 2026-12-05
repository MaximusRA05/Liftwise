import type { ComponentProps } from 'react';
import { Easing } from 'react-native';
import type { Tabs } from 'expo-router';
import { LIQUID_MS } from '../ui/liquid';

type TabOptions = Exclude<NonNullable<ComponentProps<typeof Tabs>['screenOptions']>, (...args: never[]) => unknown>;

// Tab change (DESIGN.md §5): the content fades and glides 24 px over one still backdrop.
// The outgoing page is gone at the midpoint, where the incoming one starts, so two pages never show at once.
const GLIDE = 24;

export const tabTransitionSpec: NonNullable<TabOptions['transitionSpec']> = {
  animation: 'timing',
  // Same curve as LIQUID_EASE, but for RN Animated (the tabs navigator), not Reanimated.
  config: { duration: LIQUID_MS, easing: Easing.bezier(0.3, 0.7, 0.2, 1) },
};

export const tabSceneInterpolator: NonNullable<TabOptions['sceneStyleInterpolator']> = ({ current }) => ({
  sceneStyle: {
    opacity: current.progress.interpolate({
      inputRange: [-1, -0.5, 0, 0.5, 1],
      outputRange: [0, 0, 1, 0, 0],
    }),
    transform: [
      { translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-GLIDE, 0, GLIDE] }) },
    ],
  },
});
