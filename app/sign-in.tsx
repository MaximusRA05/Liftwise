import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useDb } from '../src/db/DbProvider';
import { useTheme } from '../src/theme/ThemeProvider';
import { useAccount } from '../src/sync/useAccount';
import { Backdrop } from '../src/ui/Backdrop';
import { ChromeText } from '../src/ui/ChromeText';
import { Glass } from '../src/ui/Glass';
import { GlossButton } from '../src/ui/GlossButton';
import { GoogleG } from '../src/ui/GoogleG';
import { Metal } from '../src/ui/Metal';
import { Mono } from '../src/ui/Mono';

const GOOGLE_HEIGHT = 48;

export default function SignInScreen() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font, radius, metal } = useTheme();
  const status = useAccount((s) => s.status);
  const busy = useAccount((s) => s.busy);
  const lastError = useAccount((s) => s.lastError);
  const { fromCallback } = useLocalSearchParams<{ fromCallback?: string }>();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // A stale error from an earlier attempt should not greet the user, but one from the Google callback should.
  useEffect(() => {
    if (!fromCallback) useAccount.setState({ lastError: null });
  }, [fromCallback]);

  // Web: leaving for Google and coming back (or a bfcache restore) must not leave the buttons stuck busy.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    useAccount.setState({ busy: false });
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) useAccount.setState({ busy: false });
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  useEffect(() => {
    if (status === 'signedIn') router.back();
  }, [status]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const submit = () => {
    if (!email.includes('@')) return setFormError('Enter a valid email.');
    if (password.length < 8) return setFormError('The password needs at least 8 characters.');
    setFormError(null);
    void useAccount.getState()[mode](db, email, password);
  };

  const disabled = busy || status === 'loading';
  const signUp = mode === 'signUp';
  const error = formError ?? lastError;
  const dim = { fontFamily: font.ui, color: color.textDim };

  return (
    <Backdrop>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable testID="sign-in-back" accessibilityRole="button" accessibilityLabel="Back" onPress={close} hitSlop={12}>
            <Mono style={{ fontSize: 12, color: color.textDim }}>{'‹ SETTINGS'}</Mono>
          </Pressable>

          <View style={styles.hero}>
            <ChromeText size={52} align="center">
              LIFTWISE
            </ChromeText>
            <Mono style={[styles.subtitle, { color: color.textDim }]}>YOUR LIFTS, ON EVERY PHONE</Mono>
          </View>

          <View style={styles.form}>
            <Pressable
              testID="google-sign-in"
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => void useAccount.getState().signInWithGoogle(db)}
              style={({ pressed }) => [
                styles.google,
                {
                  borderRadius: radius.pill,
                  backgroundColor: metal.body[2],
                  opacity: disabled ? 0.35 : 1,
                  transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
                },
              ]}
            >
              <Metal height={GOOGLE_HEIGHT} />
              <View style={[styles.disc, { backgroundColor: color.bg }]}>
                <GoogleG size={16} />
              </View>
              <Text style={{ fontFamily: font.uiBold, fontSize: 13, letterSpacing: 0.4, color: metal.ink }}>
                Continue with Google
              </Text>
            </Pressable>

            <View style={styles.divider}>
              <View style={[styles.line, { backgroundColor: color.glassBorder }]} />
              <Mono style={{ fontSize: 11, color: color.textDim }}>OR</Mono>
              <View style={[styles.line, { backgroundColor: color.glassBorder }]} />
            </View>

            {(['email', 'password'] as const).map((field) => (
              <Glass key={field} style={styles.field}>
                <TextInput
                  testID={`sign-in-${field}`}
                  value={field === 'email' ? email : password}
                  onChangeText={field === 'email' ? setEmail : setPassword}
                  placeholder={field === 'email' ? 'Email' : 'Password (8+ characters)'}
                  placeholderTextColor={color.textDim}
                  secureTextEntry={field === 'password'}
                  keyboardType={field === 'email' ? 'email-address' : 'default'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!disabled}
                  style={[styles.input, { fontFamily: font.ui, color: color.text }]}
                />
              </Glass>
            ))}

            {error ? (
              <Text testID="sign-in-error" style={[styles.hint, dim]}>
                {error}
              </Text>
            ) : null}

            <GlossButton
              testID="sign-in-submit"
              label={signUp ? 'Create account' : 'Sign in with email'}
              disabled={disabled}
              onPress={submit}
            />

            <View style={styles.links}>
              <Pressable
                testID="sign-in-mode"
                accessibilityRole="button"
                onPress={() => {
                  setMode(signUp ? 'signIn' : 'signUp');
                  setFormError(null);
                }}
              >
                <Text style={[styles.link, dim]}>{signUp ? 'Have an account? Sign in' : 'New here? Create account'}</Text>
              </Pressable>
              <Text style={[styles.link, dim]}>{'·'}</Text>
              <Pressable testID="sign-in-not-now" accessibilityRole="button" onPress={close}>
                <Text style={[styles.link, dim]}>Not now</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20 },
  hero: { flex: 1, justifyContent: 'center', alignItems: 'stretch', gap: 8, minHeight: 160 },
  subtitle: { fontSize: 11, textAlign: 'center' },
  form: { gap: 12 },
  google: {
    overflow: 'hidden',
    height: GOOGLE_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disc: { position: 'absolute', left: 10, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flex: 1, height: 1 },
  field: { paddingHorizontal: 12 },
  input: { fontSize: 15, paddingVertical: 10 },
  hint: { fontSize: 13, lineHeight: 18 },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, paddingTop: 4 },
  link: { fontSize: 13 },
});
