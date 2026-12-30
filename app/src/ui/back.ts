import { type Href, type useRouter } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

/** Goes back, or to the given page when this one was opened by its address. */
export const goBack = (router: ReturnType<typeof useRouter>, home: Href) => (router.canGoBack() ? router.back() : router.replace(home));

/** What the back button of an Android phone does while something covers the screen. */
export const useBackKey = (go: (() => void) | undefined) =>
  useEffect(() => {
    if (!go || Platform.OS === 'web') return;
    const listening = BackHandler.addEventListener('hardwareBackPress', () => {
      go();
      return true;
    });
    return () => listening.remove();
  }, [go]);
