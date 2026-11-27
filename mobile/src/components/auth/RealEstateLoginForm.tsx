import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { ArrowRight, Lock, Mail } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { RealEstateAuthCard } from '@/components/ui/AuthScreen';
import { Segmented } from '@/components/ui/Segmented';
import { login } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-store';
import { required, requiredEmail } from '@/features/auth/validation';
import { getApiErrorMessage } from '@/lib/api-client';
import { fonts, tw } from '@/theme/tokens';

/** Real Estate sign-in — frontend/src/app/(auth)/login/page.tsx. */
/**
 * Shared by /login and /agent-sign-in. `onSignedIn` runs after a successful
 * sign-in on routes that the session guards do not redirect automatically.
 */
export function RealEstateLoginForm({ onSignedIn }: { onSignedIn?: () => void } = {}) {
  const router = useRouter();
  const signIn = useSession((state) => state.signIn);
  const notice = useSession((state) => state.notice);
  const clearNotice = useSession((state) => state.clearNotice);
  const [role, setRole] = useState<'agent' | 'buyer'>('agent');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (submitting) return;
    const nextErrors = { email: requiredEmail(email), password: required(password) };
    setFieldErrors(nextErrors);
    if (nextErrors.email || nextErrors.password) return;
    setError('');
    clearNotice();
    setSubmitting(true);
    try {
      const response = await login(email, password);
      const { user } = response;
      if (user.role === 'technician') {
        // Technicians belong to the Maintenance workflow and sign in there.
        setError('This is a Ghar Safar technician account. Please use the Maintenance sign-in.');
        return;
      }
      if (user.role !== role) {
        setError(`This account is registered as a ${user.role}. Select the matching account type.`);
        return;
      }
      await signIn(response, 'real-estate');
      onSignedIn?.();
      // Navigation follows the verified session (see src/app/index.tsx).
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <RealEstateAuthCard title="Welcome Back" description="Log in to manage your real estate listings, CRM leads, and inquiries.">
      <Segmented
        accessibilityLabel="Account type"
        value={role}
        onChange={setRole}
        options={[
          { value: 'agent', label: 'Estate Agent / Agency' },
          { value: 'buyer', label: 'Buyer / Investor' },
        ]}
      />

      <View style={styles.form}>
        <Field
          label="Email Address"
          icon={Mail}
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setFieldErrors((current) => ({ ...current, email: undefined }));
          }}
          placeholder="name@agency.pk"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          error={fieldErrors.email}
        />
        <Field
          label="Password"
          icon={Lock}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setFieldErrors((current) => ({ ...current, password: undefined }));
          }}
          placeholder="••••••••"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
          error={fieldErrors.password}
        />

        {notice && !error ? <Notice tone="inlineError">{notice}</Notice> : null}
        {error ? (
          <Notice tone="inlineError">
            {error}
            {error.includes('Maintenance sign-in') ? (
              <Text>
                {' '}
                <Text style={styles.underline} onPress={() => router.push('/care-login')} accessibilityRole="link">
                  Go to Maintenance sign-in
                </Text>
              </Text>
            ) : null}
          </Notice>
        ) : null}

        <Button
          label={submitting ? 'Signing In...' : `Sign In as ${role === 'agent' ? 'Agent' : 'Buyer'}`}
          onPress={handleSubmit}
          disabled={submitting}
          icon={<ArrowRight size={16} color="#ffffff" />}
        />
      </View>

      <Text style={styles.footer}>
        Don&apos;t have an account yet?{' '}
        <Link href="/register" style={styles.link}>
          Create an account
        </Link>
      </Text>
    </RealEstateAuthCard>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  underline: { fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  footer: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate500, textAlign: 'center' },
  link: { fontFamily: fonts.semibold, color: tw.emerald600 },
});
