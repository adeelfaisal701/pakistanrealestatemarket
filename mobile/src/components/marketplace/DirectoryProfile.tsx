import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, BackHandler, Image, Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { WebView } from 'react-native-webview';
import { MarketplaceWebView, parseWebDestination } from '@/components/marketplace/MarketplaceWebView';
import { Button } from '@/components/ui/Button';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';
import { colors, fonts } from '@/theme/tokens';

const logo = require('../../../assets/ghar-safar-logo.png');

export function DirectoryProfile({ uri, kind }: { uri?: string; kind: 'agent' | 'agency' }) {
  const router = useRouter();
  const navigation = useNavigation();
  const webView = useRef<WebView<unknown>>(null);
  const canGoBack = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rendererGone, setRendererGone] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const source = useMemo(() => uri ? { uri } : undefined, [uri]);

  const back = useCallback(() => {
    if (canGoBack.current && webView.current) {
      setError('');
      setLoading(false);
      webView.current.goBack();
    } else if (router.canGoBack()) router.back();
    else router.replace(kind === 'agent' ? '/agents' : '/agencies');
    return true;
  }, [kind, router]);

  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', back);
    return () => listener.remove();
  }, [back]));

  const retry = () => {
    setError('');
    setLoading(true);
    if (rendererGone) {
      setRendererGone(false);
      setAttempt((value) => value + 1);
    } else webView.current?.reload();
  };

  const openExternal = (url: URL) => {
    if (!navigation.isFocused() || !['https:', 'http:', 'tel:', 'mailto:', 'whatsapp:'].includes(url.protocol)) return;
    void Linking.openURL(url.href).catch(() => {
      Alert.alert('Could not open link', 'Try again or use another contact option on the page.');
    });
  };

  const message = source ? error : `This ${kind} profile link is invalid.`;
  return (
    <SafeAreaView style={styles.screen}>
      {source && !rendererGone && <MarketplaceWebView
        guardProfileFooter
        key={attempt}
        ref={webView}
        source={source}
        style={styles.screen}
        accessibilityElementsHidden={loading || Boolean(error)}
        importantForAccessibility={loading || error ? 'no-hide-descendants' : 'auto'}
        renderError={() => <View />}
        onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
          if (isTopFrame === false) return true;
          const destination = parseWebDestination(url);
          if (destination?.origin === PUBLIC_MARKETPLACE_ORIGIN) return true;
          if (destination) openExternal(destination);
          return false;
        }}
        onOpenWindow={({ nativeEvent }) => {
          const destination = parseWebDestination(nativeEvent.targetUrl);
          if (!destination || !navigation.isFocused()) return;
          if (destination.origin === PUBLIC_MARKETPLACE_ORIGIN) {
            webView.current?.injectJavaScript(`location.assign(${JSON.stringify(destination.href)}); true;`);
          } else openExternal(destination);
        }}
        onNavigationStateChange={(state) => { canGoBack.current = state.canGoBack; }}
        onLoad={() => setLoading(false)}
        onError={({ nativeEvent }) => {
          canGoBack.current = nativeEvent.canGoBack;
          setError('Could not load this page. Check your connection and try again.');
        }}
        onHttpError={({ nativeEvent }) => {
          canGoBack.current = nativeEvent.canGoBack;
          setError(nativeEvent.statusCode === 404
            ? 'This page could not be found.'
            : 'This page is temporarily unavailable. Try again.');
        }}
        onRenderProcessGone={() => {
          canGoBack.current = false;
          setRendererGone(true);
          setError('The page stopped responding. Try again to reopen the profile.');
        }}
      />}
      {message ? (
        <View style={styles.overlay}>
          <Text accessibilityRole="alert" style={styles.message}>{message}</Text>
          {source && <Button label="Retry" onPress={retry} />}
          <Button label="Go back" variant="outline" onPress={back} />
        </View>
      ) : loading ? (
        <View style={[styles.overlay, styles.loading]} accessibilityLiveRegion="polite">
          <Image source={logo} style={styles.logo} resizeMode="contain" accessible={false} />
          <Text style={styles.message}>Loading {kind} profile…</Text>
          <ActivityIndicator color={colors.brand600} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', gap: 12, padding: 24, backgroundColor: '#ffffff' },
  loading: { alignItems: 'center', backgroundColor: colors.canvas },
  logo: { width: 56, height: 56 },
  message: { fontFamily: fonts.semibold, color: colors.ink900, fontSize: 14, textAlign: 'center' },
});
