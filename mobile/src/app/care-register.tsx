import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { isAxiosError } from 'axios';
import { ArrowRight, Check, X } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { CareAuthCard } from '@/components/ui/AuthScreen';
import { login, registerCareCustomer } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-store';
import { PASSWORD_RULES, validateCareRegister, type CareRegisterErrors, type CareRegisterForm } from '@/features/auth/validation';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';

/** Property Care customer registration — components/property-care/auth/PropertyCareRegisterForm.tsx. */
export default function CareRegisterScreen() {
  const signIn = useSession((state) => state.signIn);
  const [form, setForm] = useState<CareRegisterForm>({ name: '', email: '', phone: '', password: '', confirm: '', terms: false });
  const [errors, setErrors] = useState<CareRegisterErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingAccount, setExistingAccount] = useState(false);

  const update = <K extends keyof CareRegisterForm>(key: K, value: CareRegisterForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = async () => {
    if (submitting) return;
    const nextErrors = validateCareRegister(form);
    setErrors(nextErrors);
    setExistingAccount(false);
    if (Object.keys(nextErrors).length) return;
    setSubmitting(true);
    setError(null);
    const email = form.email.trim();
    try {
      // Existing public endpoint: creates customer (buyer) accounts only. No role is sent.
      await registerCareCustomer(form);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
      setSubmitting(false);
      return;
    }
    try {
      const response = await login(email, form.password);
      if (response.user.role !== 'buyer') {
        setExistingAccount(true);
        return;
      }
      await signIn(response, 'property-care');
    } catch (requestError) {
      // The register endpoint intentionally doesn't reveal existing accounts, so
      // a failed sign-in here usually means the email is already registered.
      if (isAxiosError(requestError) && requestError.response?.status === 401) setExistingAccount(true);
      else setError(getApiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CareAuthCard
      title="Create your account"
      subtitle="Book home maintenance, approve quotations and track every visit in one place."
      footer={<Text style={styles.footerText}>Customer accounts only. Ghar Safar technician accounts are created by Ghar Safar operations.</Text>}
    >
      <View style={styles.form}>
        <Field theme="care" label="Full name" value={form.name} onChangeText={(v) => update('name', v)} autoComplete="name" maxLength={100} error={errors.name} />
        <Field theme="care" label="Email address" value={form.email} onChangeText={(v) => update('email', v)} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} placeholder="you@example.com" error={errors.email} />
        <Field theme="care" label="Phone number" value={form.phone} onChangeText={(v) => update('phone', v)} keyboardType="phone-pad" autoComplete="tel" maxLength={20} placeholder="03001234567" error={errors.phone} />
        <View style={{ gap: 8 }}>
          <Field
            theme="care"
            label="Password"
            value={form.password}
            onChangeText={(v) => update('password', v)}
            autoCapitalize="none"
            autoComplete="new-password"
            maxLength={72}
            passwordToggle={{ visible: showPassword, onToggle: () => setShowPassword((value) => !value) }}
            error={errors.password}
          />
          <View accessibilityLabel="Password requirements" style={styles.rules}>
            {PASSWORD_RULES.map((rule) => {
              const met = rule.test(form.password);
              return (
                <View key={rule.key} style={styles.rule} accessibilityLabel={`${rule.label} (${met ? 'met' : 'not met'})`}>
                  {met ? <Check size={14} color={tw.emerald700} /> : <X size={14} color={tw.slate400} />}
                  <Text style={[styles.ruleText, { color: met ? tw.emerald700 : tw.slate400 }]}>{rule.label}</Text>
                </View>
              );
            })}
          </View>
        </View>
        <Field theme="care" label="Confirm password" value={form.confirm} onChangeText={(v) => update('confirm', v)} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="new-password" maxLength={72} error={errors.confirm} />

        <View style={{ gap: 6 }}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: form.terms }} onPress={() => update('terms', !form.terms)} style={styles.terms}>
            <View style={[styles.checkbox, form.terms && styles.checkboxOn]}>{form.terms ? <Check size={14} color="#ffffff" /> : null}</View>
            <Text style={styles.termsText}>
              I agree to Ghar Safar&apos;s terms of use and privacy policy, and to Ghar Safar sharing my address and phone with the technician assigned to my request.
            </Text>
          </Pressable>
          {errors.terms ? (
            <Text accessibilityRole="alert" style={styles.fieldError}>
              {errors.terms}
            </Text>
          ) : null}
        </View>

        {existingAccount ? (
          <Notice tone="warning">
            We couldn&apos;t sign you in automatically. If you already have a Ghar Safar account with this email,{' '}
            <Link href="/care-login" style={styles.bold}>
              sign in
            </Link>{' '}
            with your existing password.
          </Notice>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Button variant="carePrimary" label={submitting ? 'Creating account…' : 'Create account'} loading={submitting} onPress={submit} icon={submitting ? undefined : <ArrowRight size={16} color="#ffffff" />} />
      </View>
      <Text style={styles.signIn}>
        Already have an account?{' '}
        <Link href="/care-login" style={styles.signInLink}>
          Sign in
        </Link>
      </Text>
    </CareAuthCard>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  rules: { gap: 4 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ruleText: { fontFamily: fonts.semibold, fontSize: 12 },
  terms: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', backgroundColor: '#f5f8fd', borderRadius: 16, padding: 12 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: tw.slate400, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkboxOn: { backgroundColor: colors.care600, borderColor: colors.care600 },
  termsText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate700 },
  fieldError: { fontFamily: fonts.semibold, fontSize: 12, color: tw.rose600 },
  bold: { fontFamily: fonts.bold, textDecorationLine: 'underline' },
  signIn: { marginTop: 24, textAlign: 'center', fontFamily: fonts.regular, fontSize: 14, color: tw.slate500 },
  signInLink: { fontFamily: fonts.bold, color: colors.care600 },
  footerText: { textAlign: 'center', fontFamily: fonts.regular, fontSize: 12, lineHeight: 20, color: tw.slate400 },
});
