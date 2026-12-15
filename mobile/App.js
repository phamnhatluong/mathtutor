import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import {
  buildInjectedBridgeScript,
  isInAppNavigationUrl,
  normalizeAppUrl,
} from './src/config';

SplashScreen.preventAutoHideAsync().catch(() => {});

const BRIDGE_SCRIPT = buildInjectedBridgeScript();

export default function App() {
  const webViewRef = useRef(null);
  const canGoBackRef = useRef(false);
  const loadedRef = useRef(false);

  const appConfig = useMemo(
    () => normalizeAppUrl(process.env.EXPO_PUBLIC_APP_URL),
    []
  );

  const [loading, setLoading] = useState(appConfig.ok);
  const [loadError, setLoadError] = useState('');
  const [theme, setTheme] = useState({ dark: true, bg: '#0f172a' });

  useEffect(() => {
    if (!appConfig.ok) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [appConfig.ok]);

  const handleBackNavigation = useCallback(() => {
    if (canGoBackRef.current && webViewRef.current) {
      webViewRef.current.goBack();
      return;
    }
    if (Platform.OS === 'android') {
      BackHandler.exitApp();
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android' || !appConfig.ok) return undefined;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (loadedRef.current && webViewRef.current && !loadError) {
        webViewRef.current.injectJavaScript(
          'window.__MT_HANDLE_NATIVE_BACK__ && window.__MT_HANDLE_NATIVE_BACK__(); true;'
        );
        return true;
      }
      if (canGoBackRef.current && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    });

    return () => sub.remove();
  }, [appConfig.ok, loadError]);

  useEffect(() => {
    if (!appConfig.ok) return undefined;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && loadedRef.current && webViewRef.current && !loadError) {
        webViewRef.current.injectJavaScript(
          'window.__MT_CHECK_LIVE_UPDATE__ && window.__MT_CHECK_LIVE_UPDATE__(); true;'
        );
      }
    });
    return () => sub.remove();
  }, [appConfig.ok, loadError]);

  const onMessage = useCallback(
    (event) => {
      const raw = event && event.nativeEvent && event.nativeEvent.data;
      if (!raw) return;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch (_) {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'theme') {
        const dark = !!msg.dark;
        const bg =
          typeof msg.bg === 'string' && msg.bg.trim()
            ? msg.bg.trim()
            : dark
            ? '#0f172a'
            : '#f8fafc';
        setTheme({ dark, bg });
      } else if (msg.type === 'backResult' && !msg.handled) {
        handleBackNavigation();
      } else if (msg.type === 'haptic') {
        try {
          if (Platform.OS === 'android') {
            Vibration.vibrate(msg.kind === 'selection' ? 6 : 12);
          }
        } catch (_) {}
      }
    },
    [handleBackNavigation]
  );

  const onShouldStartLoad = useCallback(
    (req) => {
      const target = req && req.url ? req.url : '';
      if (isInAppNavigationUrl(target, appConfig.origin)) {
        return true;
      }
      if (/^https?:\/\//i.test(target) || /^mailto:/i.test(target) || /^tel:/i.test(target)) {
        Linking.openURL(target).catch(() => {});
      }
      return false;
    },
    [appConfig.origin]
  );

  const handleRetry = useCallback(() => {
    setLoadError('');
    setLoading(true);
    if (webViewRef.current) {
      webViewRef.current.reload();
    }
  }, []);

  if (!appConfig.ok) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.setupRoot}>
          <StatusBar style="light" />
          <View style={styles.card}>
            <Text style={styles.badge}>MathTutor Mobile · Expo</Text>
            <Text style={styles.title}>Chưa cấu hình URL máy chủ web</Text>
            <Text style={styles.desc}>{appConfig.reason}</Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>
                mobile/.env{'\n'}
                EXPO_PUBLIC_APP_URL=https://ten-web-cua-ban.vercel.app
              </Text>
            </View>
            <Text style={styles.hint}>
              Sau khi lưu file mobile/.env, khởi động lại bằng lệnh:{'\n'}
              npx expo start -c
            </Text>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.bg }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <WebView
          ref={webViewRef}
          source={{ uri: appConfig.url }}
          style={[styles.webview, { backgroundColor: theme.bg }]}
          injectedJavaScriptBeforeContentLoaded={BRIDGE_SCRIPT}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          allowsBackForwardNavigationGestures
          setSupportMultipleWindows={false}
          mixedContentMode="compatibility"
          cacheEnabled
          cacheMode="LOAD_DEFAULT"
          bounces={false}
          overScrollMode="never"
          pullToRefreshEnabled={false}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          onPermissionRequest={(req) => {
            if (req && typeof req.grant === 'function') {
              req.grant(req.resources);
            }
          }}
          onShouldStartLoadWithRequest={onShouldStartLoad}
          onNavigationStateChange={(nav) => {
            canGoBackRef.current = !!nav.canGoBack;
          }}
          onLoadStart={() => {
            setLoadError('');
            setLoading(true);
          }}
          onLoadEnd={() => {
            loadedRef.current = true;
            setLoading(false);
            SplashScreen.hideAsync().catch(() => {});
          }}
          onError={(e) => {
            loadedRef.current = false;
            setLoading(false);
            SplashScreen.hideAsync().catch(() => {});
            const desc =
              (e && e.nativeEvent && e.nativeEvent.description) ||
              'Không thể kết nối tới máy chủ MathTutor.';
            setLoadError(desc);
          }}
          onHttpError={(e) => {
            const status = e && e.nativeEvent && e.nativeEvent.statusCode;
            if (status >= 500 && e.nativeEvent.url === appConfig.url) {
              setLoading(false);
              setLoadError(`Máy chủ phản hồi lỗi HTTP ${status}.`);
            }
          }}
          onMessage={onMessage}
        />

        {loading && !loadError ? (
          <View style={[styles.overlay, { backgroundColor: theme.bg }]}>
            <ActivityIndicator size="large" color={theme.dark ? '#60a5fa' : '#2563eb'} />
            <Text style={[styles.overlayText, { color: theme.dark ? '#cbd5e1' : '#334155' }]}>
              Đang tải MathTutor…
            </Text>
          </View>
        ) : null}

        {loadError ? (
          <View style={styles.setupRootOverlay}>
            <View style={styles.card}>
              <Text style={styles.badge}>Mất kết nối</Text>
              <Text style={styles.title}>Không tải được MathTutor</Text>
              <Text style={styles.desc}>{loadError}</Text>
              <Pressable style={styles.retryBtn} onPress={handleRetry}>
                <Text style={styles.retryText}>Thử tải lại</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  overlayText: {
    fontSize: 15,
    fontWeight: '600',
  },
  setupRoot: {
    flex: 1,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  setupRootOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#1e293b',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 20,
    gap: 12,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(59,130,246,0.18)',
    color: '#93c5fd',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  title: {
    color: '#f8fafc',
    fontSize: 19,
    fontWeight: '700',
  },
  desc: {
    color: '#cbd5e1',
    fontSize: 14,
    lineHeight: 20,
  },
  codeBox: {
    backgroundColor: '#0f172a',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 12,
  },
  codeText: {
    color: '#e2e8f0',
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  hint: {
    color: '#94a3b8',
    fontSize: 13,
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 4,
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  retryText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
});
