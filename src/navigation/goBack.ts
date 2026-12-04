import { router, type Href } from 'expo-router';

/**
 * Go back, or, when there is nothing to go back to (a reload or a deep link on web opens a screen
 * with no history), go to `fallback` instead so the button never does nothing.
 */
export function goBack(fallback: Href = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
