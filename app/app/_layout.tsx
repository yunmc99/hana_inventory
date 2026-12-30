import { AstaSans_400Regular } from '@expo-google-fonts/asta-sans/400Regular';
import { AstaSans_500Medium } from '@expo-google-fonts/asta-sans/500Medium';
import { AstaSans_600SemiBold } from '@expo-google-fonts/asta-sans/600SemiBold';
import { AstaSans_700Bold } from '@expo-google-fonts/asta-sans/700Bold';
import { AstaSans_800ExtraBold } from '@expo-google-fonts/asta-sans/800ExtraBold';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queries, useSignedIn } from '../src/api/session';
import { Frame } from '../src/ui/Screen';
import { ToastProvider } from '../src/ui/Toast';

SplashScreen.preventAutoHideAsync();

export default function Root() {
  const [ready, failed] = useFonts({ AstaSans_400Regular, AstaSans_500Medium, AstaSans_600SemiBold, AstaSans_700Bold, AstaSans_800ExtraBold });
  const signedIn = useSignedIn();
  // A browser can show the words in another face while the fonts load; a phone has them inside the app.
  const show = ready || !!failed || Platform.OS === 'web';
  useEffect(() => {
    if (show) SplashScreen.hide();
  }, [show]);
  if (!show) return null;
  return (
    <QueryClientProvider client={queries}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Frame>
          <ToastProvider>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}>
              <Stack.Protected guard={signedIn}>
                <Stack.Screen name="(main)" />
              </Stack.Protected>
              <Stack.Protected guard={!signedIn}>
                <Stack.Screen name="login" />
              </Stack.Protected>
            </Stack>
          </ToastProvider>
        </Frame>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
