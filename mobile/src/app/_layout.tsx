import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { PushRuntime } from '@/components/PushRuntime';
import { onSignOut, useSession } from '@/features/auth/session-store';
import { queryClient } from '@/lib/query-client';

// Public marketplace data is not private, but cached queries are dropped on
// sign-out so no account-specific data can outlive a session (later phases).
onSignOut(() => queryClient.removeQueries({ predicate: (q) => q.queryKey[0] === 'private' }));
import { colors, fonts, tw } from '@/theme/tokens';

const logo = require('../../assets/ghar-safar-logo.png');

export default function RootLayout() {
  const [fontAttempt, setFontAttempt] = useState(0);
  return <RootContent key={fontAttempt} onRetryFonts={() => setFontAttempt((attempt) => attempt + 1)} />;
}

function RootContent({ onRetryFonts }: { onRetryFonts: () => void }) {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const status = useSession((state) => state.status);
  const user = useSession((state) => state.user);
  const restoreError = useSession((state) => state.restoreError);
  const restore = useSession((state) => state.restore);
  const signOut = useSession((state) => state.signOut);

  useEffect(() => {
    void restore();
  }, [restore]);

  if (!fontsLoaded) {
    // Recovery UI uses system fonts because the custom fonts are unavailable.
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.splash}>
          <StatusBar style="dark" />
          {fontError ? (
            <>
              <Text accessibilityRole="alert">Could not load the app fonts. Please try again.</Text>
              <Pressable accessibilityRole="button" onPress={onRetryFonts} style={styles.fontRetry}>
                <Text>Retry</Text>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.brand500} />
              <Text>Loading Ghar Safar…</Text>
            </>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  const signedIn = status === 'signedIn' && user !== null;
  const role = signedIn ? user.role : null;

  return (
    <QueryClientProvider client={queryClient}>
    <SafeAreaProvider>
      <PushRuntime />
      <StatusBar style="dark" />
      {status === 'restoring' ? (
        <View style={styles.splash}>
          <Image source={logo} accessibilityLabel="Ghar Safar logo" style={styles.logo} resizeMode="contain" />
          {restoreError ? (
            <View style={styles.restoreError}>
              <Text style={styles.errorTitle}>Could not verify your session</Text>
              <Text accessibilityRole="alert" style={styles.errorText}>
                {restoreError}
              </Text>
              <Button label="Retry" onPress={() => void restore()} />
              <Button variant="outline" label="Sign out" onPress={() => void signOut()} />
            </View>
          ) : (
            <View accessibilityRole="text" style={styles.row}>
              <ActivityIndicator color={colors.brand500} />
              <Text style={styles.checking}>Checking your session…</Text>
            </View>
          )}
        </View>
      ) : (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
          <Stack.Screen name="index" />
          {/* Public marketplace (website /, /properties) and Phase 4 / later-phase handoffs: open to everyone. */}
          <Stack.Screen name="home" />
          <Stack.Screen name="maintenance" options={Platform.OS === 'android' ? { animation: 'none' } : undefined} />
          <Stack.Screen name="properties" />
          <Stack.Screen name="property/[id]" />
          <Stack.Screen name="coming-later" />
          {/* Agent-only destinations for other roles (website AgentAccessGuard denied state). */}
          <Stack.Screen name="agent-required" />
          <Stack.Screen name="agent-sign-in" />
          {/* Unauthenticated entry: only reachable while signed out. */}
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="agent-register" />
            <Stack.Screen name="care-login" />
            <Stack.Screen name="care-register" />
          </Stack.Protected>
          {/* Role areas: guards follow the backend-verified role (backend guards still enforce access). */}
          <Stack.Protected guard={role === 'buyer'}>
            <Stack.Screen name="buyer/index" />
            <Stack.Screen name="care/index" />
          </Stack.Protected>
          <Stack.Protected guard={role === 'agent' && user?.profileComplete === true}>
            <Stack.Screen name="agent/index" />
          </Stack.Protected>
          <Stack.Protected guard={role === 'agent' && user?.profileComplete !== true}>
            <Stack.Screen name="agent/profile-completion" />
          </Stack.Protected>
          <Stack.Protected guard={role === 'technician'}>
            <Stack.Screen name="technician/index" />
          </Stack.Protected>
        </Stack>
      )}
    </SafeAreaProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  fontRetry: { minHeight: 48, paddingHorizontal: 24, justifyContent: 'center', borderWidth: 1, borderColor: tw.slate200, borderRadius: 12 },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas, padding: 24, gap: 20 },
  logo: { width: 56, height: 56 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checking: { fontFamily: fonts.regular, fontSize: 14, color: tw.slate500 },
  restoreError: { width: '100%', gap: 12 },
  errorTitle: { fontFamily: fonts.bold, fontSize: 18, color: tw.slate900, textAlign: 'center' },
  errorText: { fontFamily: fonts.regular, fontSize: 14, color: tw.red600, textAlign: 'center' },
});
