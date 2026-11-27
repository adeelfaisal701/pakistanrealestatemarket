import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { ArrowRight, Building2, Lock, Mail, MessageCircle, Phone, PhoneCall, User } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { RealEstateAuthCard } from '@/components/ui/AuthScreen';
import { Segmented } from '@/components/ui/Segmented';
import { registerBuyer } from '@/features/auth/api';
import { required, requiredEmail } from '@/features/auth/validation';
import { getApiErrorMessage } from '@/lib/api-client';
import { fonts, tw } from '@/theme/tokens';

/** Create an Account — frontend/src/components/auth/RegisterForm.tsx. */
const WHATSAPP_NUMBER = '923007589188';
const DISPLAY_PHONE = '0300 7589188';
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
  'Hello! I would like to join Ghar Safar as an Estate Agent / Agency. Please help me get my account created.',
)}`;

type RegistrationMode = 'buyer' | 'agent';

export default function RegisterScreen() {
  const [mode, setMode] = useState<RegistrationMode>('buyer');
  const isAgent = mode === 'agent';
  return (
    <RealEstateAuthCard
      title="Create an Account"
      description={isAgent ? 'Get in touch with our team to list and sell properties.' : 'Join Ghar Safar to discover and invest in Pakistan’s best properties.'}
    >
      <Segmented
        accessibilityLabel="Account type"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'agent', label: 'Estate Agent / Agency', icon: (active) => <Building2 size={14} color={active ? tw.emerald600 : tw.slate500} /> },
          { value: 'buyer', label: 'Buyer / Investor', icon: (active) => <MessageCircle size={14} color={active ? tw.emerald600 : tw.slate500} /> },
        ]}
      />
      {isAgent ? <AgentContactPanel /> : <BuyerRegisterForm />}
    </RealEstateAuthCard>
  );
}

function AgentContactPanel() {
  return (
    <View style={styles.panel}>
      <View style={styles.hero}>
        <View style={styles.heroKickerRow}>
          <Building2 size={24} color={tw.emerald200} />
          <Text style={styles.heroKicker}>AGENT &amp; AGENCY ACCOUNTS</Text>
        </View>
        <Text style={styles.heroTitle}>Want to Join Ghar Safar{'\n'}as an Agent or Agency?</Text>
        <Text style={styles.heroBody}>
          Agent and Agency accounts are created <Text style={styles.heroStrong}>exclusively by our Admin team</Text>. Reach out and we&apos;ll get your account set up quickly.
        </Text>
      </View>

      <View style={styles.contact}>
        <Text style={styles.contactTitle}>Contact Us to Get Your Account Created</Text>
        <View style={styles.phoneRow}>
          <View style={styles.phoneIcon}>
            <PhoneCall size={16} color={tw.emerald600} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.phoneLabel}>WHATSAPP / PHONE</Text>
            <Text selectable style={styles.phone}>
              {DISPLAY_PHONE}
            </Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`tel:+${WHATSAPP_NUMBER}`)} style={styles.callButton}>
            <Text style={styles.callText}>Call</Text>
          </Pressable>
        </View>
        <Button variant="whatsapp" label="Chat on WhatsApp" onPress={() => void Linking.openURL(WHATSAPP_URL)} />
        <Text style={styles.contactNote}>Tap the button above or message us directly on WhatsApp. We typically respond within a few hours during business hours.</Text>
      </View>

      <Text style={styles.footer}>
        Already have an account?{' '}
        <Link href="/login" style={styles.link}>
          Sign In
        </Link>
      </Text>
    </View>
  );
}

function BuyerRegisterForm() {
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof typeof formData, string>>>({});

  const update = (key: keyof typeof formData, value: string) => {
    setFormData((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const handleSubmit = async () => {
    if (submitting) return;
    const nextErrors = {
      fullName: required(formData.fullName),
      email: requiredEmail(formData.email),
      phone: required(formData.phone),
      password: required(formData.password),
    };
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const response = await registerBuyer(formData);
      setSuccess(response.message);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.form}>
      <Field label="Full Name" icon={User} value={formData.fullName} onChangeText={(v) => update('fullName', v)} placeholder="e.g. Tariq Mehmood" autoComplete="name" textContentType="name" error={fieldErrors.fullName} />
      <Field label="Email Address" icon={Mail} value={formData.email} onChangeText={(v) => update('email', v)} placeholder="tariq@gmail.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={fieldErrors.email} />
      <Field label="WhatsApp / Phone" icon={Phone} value={formData.phone} onChangeText={(v) => update('phone', v)} placeholder="0300 1234567" keyboardType="phone-pad" autoComplete="tel" error={fieldErrors.phone} />
      <Field label="Password" icon={Lock} value={formData.password} onChangeText={(v) => update('password', v)} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none" autoComplete="new-password" error={fieldErrors.password} />

      {error ? <Notice tone="inlineError">{error}</Notice> : null}
      {success ? (
        <Notice tone="inlineSuccess">
          {success}{' '}
          <Link href="/login" style={styles.underline}>
            Sign in
          </Link>
        </Notice>
      ) : null}

      <Button label={submitting ? 'Creating Account...' : 'Complete Registration'} onPress={handleSubmit} disabled={submitting} icon={<ArrowRight size={16} color="#ffffff" />} />

      <Text style={styles.footer}>
        Already registered?{' '}
        <Link href="/login" style={styles.link}>
          Sign In
        </Link>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  panel: { gap: 20 },
  hero: { backgroundColor: tw.emerald700, borderRadius: 16, padding: 24, gap: 8, overflow: 'hidden' },
  heroKickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroKicker: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 2, color: tw.emerald200 },
  heroTitle: { fontFamily: fonts.extrabold, fontSize: 20, lineHeight: 26, color: '#ffffff' },
  heroBody: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: tw.emerald100 },
  heroStrong: { fontFamily: fonts.semibold, color: '#ffffff' },
  contact: { borderWidth: 1, borderColor: tw.slate200, backgroundColor: tw.slate50, borderRadius: 16, padding: 20, gap: 16 },
  contactTitle: { fontFamily: fonts.semibold, fontSize: 14, color: tw.slate700 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: tw.emerald200, backgroundColor: '#ffffff', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  phoneIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: tw.emerald100, alignItems: 'center', justifyContent: 'center' },
  phoneLabel: { fontFamily: fonts.medium, fontSize: 11, letterSpacing: 0.6, color: tw.slate400 },
  phone: { fontFamily: fonts.bold, fontSize: 18, letterSpacing: 0.4, color: tw.slate800 },
  callButton: { borderWidth: 1, borderColor: tw.slate200, backgroundColor: tw.slate100, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  callText: { fontFamily: fonts.semibold, fontSize: 12, color: tw.slate600 },
  contactNote: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate400, textAlign: 'center' },
  underline: { fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  footer: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate500, textAlign: 'center' },
  link: { fontFamily: fonts.semibold, color: tw.emerald600 },
});
