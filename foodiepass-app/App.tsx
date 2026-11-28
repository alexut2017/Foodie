import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { CONFIG, opensInApp } from './src/config';
import { C } from './src/theme';

// The LocalScout app is the website (joinlocalscout.com) in a full-screen web view. Every page, form and word comes
// from the website, so the app always matches it and there is one codebase to update. On phones the website shows
// its app layout: Sign In / Join up top and a tab bar along the bottom.
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Shell />
    </SafeAreaProvider>
  );
}

function Shell() {
  const insets = useSafeAreaInsets();
  const web = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [failed, setFailed] = useState(false);

  // Android back button: go back a page on the website before leaving the app.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack && web.current) { web.current.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  const openOutside = useCallback((url: string) => { Linking.openURL(url).catch(() => {}); }, []);

  // LocalScout, Stripe and sign-in pages load here; everything else (tel:, mailto:, sms:, maps, restaurant sites)
  // goes to the phone's own apps.
  const shouldLoad = useCallback((req: ShouldStartLoadRequest) => {
    if (req.url === 'about:blank' || req.url.startsWith('data:')) return true;
    if (Platform.OS === 'ios' && req.isTopFrame === false) return true; // embedded frames, e.g. Stripe's card fields
    if (opensInApp(req.url)) return true;
    openOutside(req.url);
    return false;
  }, [openOutside]);

  if (failed) {
    return (
      <View style={{ flex: 1, backgroundColor: C.linen, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.bayou, textAlign: 'center' }}>We couldn’t reach LocalScout</Text>
        <Text style={{ fontSize: 16, color: C.ink2, textAlign: 'center' }}>Check your connection and try again.</Text>
        <Pressable onPress={() => setFailed(false)} style={{ backgroundColor: C.chili, borderRadius: 999, paddingVertical: 14, paddingHorizontal: 28 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: C.bayou }}>Try Again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    // The top inset matches the website's header (linen); the bottom inset matches its tab bar (card).
    <View style={{ flex: 1, backgroundColor: C.card }}>
      <View style={{ height: insets.top, backgroundColor: C.linen }} />
      <WebView
        ref={web}
        source={{ uri: CONFIG.siteUrl }}
        style={{ flex: 1, backgroundColor: C.linen }}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={shouldLoad}
        setSupportMultipleWindows={false}
        onOpenWindow={(e) => { const url = e.nativeEvent.targetUrl; if (opensInApp(url)) web.current?.injectJavaScript(`location.href=${JSON.stringify(url)};true;`); else openOutside(url); }}
        onNavigationStateChange={(s) => setCanGoBack(s.canGoBack)}
        onError={() => setFailed(true)}
        applicationNameForUserAgent={`LocalScoutApp/${CONFIG.version}`}
        geolocationEnabled
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        startInLoadingState
        renderLoading={() => (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bayou, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={C.chili} size="large" />
          </View>
        )}
      />
      <View style={{ height: insets.bottom, backgroundColor: C.card }} />
    </View>
  );
}
