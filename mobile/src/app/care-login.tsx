import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, HelpCircle, Lock, Mail, ShieldCheck } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { CareAuthCard } from '@/components/ui/AuthScreen';
import { login } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-store';
import { EMAIL_PATTERN } from '@/features/auth/validation';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';

/** Property Care / Maintenance sign-in — components/property-care/auth/PropertyCareLoginForm.tsx. */
export default function CareLoginScreen() {
  const router = useRouter();
  const { registered } = useLocalSearchParams<{ registered?: string }>();
  const signIn = useSession((state) => state.signIn);
  const notice = useSession((state) => state.notice);
  const clearNotice = useSession((state) => state.clearNotice);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const submit = async () => {
    if (submitting) return;
    const nextErrors: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Enter your password.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    setError(null);
    clearNotice();
    try {
      const response = await login(email, password);
      // Only customer and technician sessions start here; the role comes from the backend.
      if (response.user.role !== 'buyer' && response.user.role !== 'technician') {
        setError(
          response.user.role === 'agent'
            ? 'This is a Ghar Safar Real Estate agent account. Property Care sign-in is for customers and Ghar Safar technicians. Please use the Real Estate sign-in.'
            : "This account can't be used with Property Care.",
        );
        return;
      }
      await signIn(response, 'property-care');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CareAuthCard
      title="Welcome back"
      subtitle="Sign in to manage your maintenance requests, service visits and property care."
      footer={
        <View style={styles.footer}>
          <Text style={styles.footerText}>Ghar Safar technicians: use the account details provided by Ghar Safar operations.</Text>
          <Text style={styles.footerSmall}>
            Looking for property listings?{' '}
            <Link href="/login" style={styles.footerLink}>
              Real Estate sign-in
            </Link>
          </Text>
        </View>
      }
    >
      <View style={styles.form}>
        {registered === '1' ? <Notice tone="success">Your account is ready. Sign in to continue.</Notice> : null}
        <Field
          theme="care"
          label="Email address"
          icon={Mail}
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setErrors((current) => ({ ...current, email: undefined }));
          }}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={errors.email}
        />
        <View>
          <Field
            theme="care"
            label="Password"
            icon={Lock}
            labelAccessory={
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHelp }} onPress={() => setShowHelp((open) => !open)} hitSlop={8}>
                <Text style={styles.forgot}>Forgot password?</Text>
              </Pressable>
            }
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setErrors((current) => ({ ...current, password: undefined }));
            }}
            autoCapitalize="none"
            autoComplete="current-password"
            passwordToggle={{ visible: showPassword, onToggle: () => setShowPassword((value) => !value) }}
            returnKeyType="go"
            onSubmitEditing={submit}
            error={errors.password}
          />
          {showHelp ? (
            <View style={styles.help}>
              <HelpCircle size={16} color={colors.care600} />
              <Text style={styles.helpText}>
                Online password reset isn&apos;t available yet. Contact Ghar Safar support on{' '}
                <Text style={styles.helpLink} onPress={() => void Linking.openURL('tel:+923001234567')}>
                  +92 300 1234567
                </Text>{' '}
                and we&apos;ll help you regain access. Technicians should contact their Ghar Safar coordinator.
              </Text>
            </View>
          ) : null}
        </View>

        {notice && !error ? <Notice tone="error">{notice}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Button variant="carePrimary" label={submitting ? 'Signing in…' : 'Sign in'} loading={submitting} onPress={submit} icon={submitting ? undefined : <ArrowRight size={16} color="#ffffff" />} />
      </View>

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>New to Property Care?</Text>
        <View style={styles.dividerLine} />
      </View>
      <Button variant="careSecondary" label="Create customer account" onPress={() => router.push('/care-register')} />
      <View style={styles.reassure}>
        <ShieldCheck size={16} color={tw.emerald600} />
        <Text style={styles.reassureText}>Your dashboard is chosen automatically from your account — customers go to Property Care, technicians to their job console.</Text>
      </View>
    </CareAuthCard>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  forgot: { fontFamily: fonts.bold, fontSize: 12, color: colors.care600 },
  help: { flexDirection: 'row', gap: 8, marginTop: 12, backgroundColor: colors.care100, borderRadius: 16, padding: 12 },
  helpText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 20, color: tw.slate700 },
  helpLink: { fontFamily: fonts.bold, color: colors.care600 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 24 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#e2e9f3' },
  dividerText: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate400 },
  reassure: { flexDirection: 'row', gap: 8, marginTop: 16 },
  reassureText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 20, color: '#7a8594' },
  footer: { gap: 12 },
  footerText: { fontFamily: fonts.regular, fontSize: 14, color: tw.slate500, textAlign: 'center' },
  footerSmall: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate400, textAlign: 'center' },
  footerLink: { fontFamily: fonts.semibold, color: tw.slate500 },
});
