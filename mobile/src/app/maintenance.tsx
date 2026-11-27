import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, BackHandler, Image, Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { WebView } from 'react-native-webview';
import { MarketplaceWebView, parseWebDestination } from '@/components/marketplace/MarketplaceWebView';
import { Button } from '@/components/ui/Button';
import { markMaintenanceTiming, PUBLIC_MAINTENANCE_URL } from '@/features/navigation/corrections';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';
import { colors, fonts } from '@/theme/tokens';

const marketplacePath = /^\/(?:$|(?:properties|property|agents|agencies|projects)(?:\/|$))/;
const openPropertyMessage = 'open-native-property';
const logo = require('../../assets/ghar-safar-logo.png');

// Catch the Property link before Next.js loads the marketplace into the WebView.
const configureWebsite = `
  (function () {
    var root = document.documentElement;
    if (!root || root.hasAttribute('data-ghar-safar-property-handoff')) return;
    root.setAttribute('data-ghar-safar-property-handoff', '');
    document.addEventListener('click', function (event) {
      var link = event.target.closest && event.target.closest('a[href]');
      if (!link || !window.ReactNativeWebView) return;
      var url = new URL(link.href);
      if (url.origin !== location.origin || !${marketplacePath}.test(url.pathname)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.ReactNativeWebView.postMessage(${JSON.stringify(openPropertyMessage)});
    }, true);
  })();
  true;
`;

function openExternal(url: URL) {
  if (!['https:', 'http:', 'tel:', 'mailto:', 'whatsapp:'].includes(url.protocol)) return;
  void Linking.openURL(url.href).catch(() => {
    Alert.alert('Could not open link', 'Try again or return to Maintenance.');
  });
}

export default function MaintenanceScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const webView = useRef<WebView<unknown>>(null);
  const canGoBack = useRef(false);
  const leavingForProperty = useRef(false);
  const currentPage = useRef(PUBLIC_MAINTENANCE_URL);
  const [source, setSource] = useState({ uri: PUBLIC_MAINTENANCE_URL });
  const [attempt, setAttempt] = useState(0);
  const [shellLaidOut, setShellLaidOut] = useState(false);
  const [mountWebView, setMountWebView] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const openProperty = () => {
    if (!navigation.isFocused() || leavingForProperty.current) return;
    leavingForProperty.current = true;
    router.dismissTo('/home');
  };

  const back = useCallback(() => {
    if (canGoBack.current && !failed && webView.current) webView.current.goBack();
    else if (router.canGoBack()) router.back();
    else router.replace('/home');
    return true;
  }, [failed, router]);

  useFocusEffect(useCallback(() => {
    markMaintenanceTiming('screen focused');
    const listener = BackHandler.addEventListener('hardwareBackPress', back);
    return () => listener.remove();
  }, [back]));

  useEffect(() => {
    if (!shellLaidOut) return;
    // Give the native shell its first frame before creating a cold Android WebView.
    const frame = requestAnimationFrame(() => setMountWebView(true));
    return () => cancelAnimationFrame(frame);
  }, [shellLaidOut]);

  const retry = () => {
    canGoBack.current = false;
    setSource({ uri: currentPage.current });
    setFailed(false);
    setLoading(true);
    setAttempt((value) => value + 1);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']} onLayout={() => {
      markMaintenanceTiming('screen layout');
      setShellLaidOut(true);
    }}>
      {mountWebView && <MarketplaceWebView
        key={attempt}
        ref={webView}
        source={source}
        style={styles.screen}
        accessibilityElementsHidden={loading || failed}
        importantForAccessibility={loading || failed ? 'no-hide-descendants' : 'auto'}
        allowsBackForwardNavigationGestures
        injectedJavaScriptBeforeContentLoaded={configureWebsite}
        injectedJavaScript={configureWebsite}
        onMessage={({ nativeEvent }) => {
          if (nativeEvent.data === openPropertyMessage && parseWebDestination(nativeEvent.url)?.origin === PUBLIC_MARKETPLACE_ORIGIN) {
            openProperty();
          }
        }}
        onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
          if (isTopFrame === false) return true;
          const destination = parseWebDestination(url);
          if (destination?.origin === PUBLIC_MARKETPLACE_ORIGIN) {
            if (!marketplacePath.test(destination.pathname)) return true;
            openProperty();
            return false;
          }
          if (destination && navigation.isFocused()) openExternal(destination);
          return false;
        }}
        onOpenWindow={({ nativeEvent }) => {
          const destination = parseWebDestination(nativeEvent.targetUrl);
          if (!destination || !navigation.isFocused()) return;
          if (destination.origin === PUBLIC_MARKETPLACE_ORIGIN) {
            if (marketplacePath.test(destination.pathname)) {
              openProperty();
              return;
            }
            webView.current?.injectJavaScript(`location.assign(${JSON.stringify(destination.href)}); true;`);
          } else openExternal(destination);
        }}
        onNavigationStateChange={({ url, canGoBack: hasHistory }) => {
          canGoBack.current = hasHistory;
          const destination = parseWebDestination(url);
          if (destination?.origin !== PUBLIC_MARKETPLACE_ORIGIN) return;
          if (marketplacePath.test(destination.pathname)) {
            // A background redirect must neither navigate the app nor expose Property on reveal.
            if (navigation.isFocused()) openProperty();
            else setFailed(true);
          } else currentPage.current = url;
        }}
        onLoadStart={() => markMaintenanceTiming('document load started')}
        onLoad={() => {
          markMaintenanceTiming('document load finished');
          setLoading(false);
        }}
        onError={() => setFailed(true)}
        onHttpError={() => setFailed(true)}
        onRenderProcessGone={() => setFailed(true)}
      />}
      {failed ? (
        <View style={styles.overlay}>
          <Text accessibilityRole="alert" style={styles.message}>Maintenance couldn’t load. Check your connection and try again.</Text>
          <Button label="Retry" onPress={retry} />
          <Button label="Go back" variant="outline" onPress={back} />
        </View>
      ) : loading ? (
        <View style={[styles.overlay, styles.loading]} accessibilityLiveRegion="polite">
          <Image source={logo} style={styles.logo} resizeMode="contain" accessible={false} />
          <Text accessibilityRole="header" style={styles.title}>Maintenance</Text>
          <ActivityIndicator color={colors.brand600} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', gap: 12, paddingHorizontal: 24, backgroundColor: '#ffffff' },
  loading: { alignItems: 'center', backgroundColor: colors.canvas },
  logo: { width: 56, height: 56 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink900 },
  message: { fontFamily: fonts.semibold, color: colors.ink900, fontSize: 14, textAlign: 'center' },
});
