import { Alert, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { laterHref } from '@/features/marketplace/later';
import { agenciesHref } from '@/features/marketplace/routes';
import { openAgentPropertyCreate } from '@/features/navigation/corrections';
import { colors, fonts, tw } from '@/theme/tokens';

const logo = require('../../../assets/ghar-safar-logo.png');
const lahore = require('../../../assets/marketplace/lahore.jpg');

/** Contact details exactly as published in the website footer (components/marketplace/Footer.tsx). */
export const FOOTER_CONTACT = {
  phoneLabel: '+92 300 1234567',
  phoneUrl: 'tel:+923001234567',
  emailLabel: 'Ghar Safar Support',
  emailUrl: 'mailto:support@zameenconnect.pk',
  location: 'Lahore / Islamabad, Pakistan',
  whatsappUrl: 'https://wa.me/923007589188?text=Assalam%20o%20Alaikum%20Ghar%20Safar%20Support',
} as const;

/** Only these fixed website addresses are ever opened from the footer. */
const EXTERNAL_URLS: readonly string[] = [FOOTER_CONTACT.phoneUrl, FOOTER_CONTACT.emailUrl, FOOTER_CONTACT.whatsappUrl];

export async function openExternal(url: string): Promise<void> {
  if (!EXTERNAL_URLS.includes(url)) return;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Unable to open link', 'No app on this device can open this link.');
  }
}

const SOCIAL_PATHS = {
  Facebook: 'M13.5 21v-7.4H16l.4-2.9h-2.9V8.9c0-.8.2-1.4 1.5-1.4h1.5V4.9c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v1.9H7.7v2.9h2.6V21H13.5z',
  Instagram:
    'M7.8 3h8.4A4.8 4.8 0 0 1 21 7.8v8.4a4.8 4.8 0 0 1-4.8 4.8H7.8A4.8 4.8 0 0 1 3 16.2V7.8A4.8 4.8 0 0 1 7.8 3zm0 2A2.8 2.8 0 0 0 5 7.8v8.4A2.8 2.8 0 0 0 7.8 19h8.4a2.8 2.8 0 0 0 2.8-2.8V7.8A2.8 2.8 0 0 0 16.2 5H7.8zm4.2 2.2a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6zm0 2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zm5-3.1a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z',
  YouTube: 'M23 7.1a3 3 0 0 0-2.1-2.1C19 4.5 12 4.5 12 4.5s-7 0-8.9.5A3 3 0 0 0 1 7.1 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.9A3 3 0 0 0 3.1 19c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.9 31 31 0 0 0-.5-4.9zM9.8 15.6V8.4l6.3 3.6-6.3 3.6z',
  LinkedIn:
    'M5.2 3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM3.3 9h3.8v12H3.3V9zm6.2 0h3.6v1.6h.1A4 4 0 0 1 16.8 8c3.9 0 4.6 2.5 4.6 5.7V21h-3.8v-6.5c0-1.6 0-3.6-2.2-3.6s-2.5 1.7-2.5 3.5V21H9.5V9z',
} as const;

/** The website shows these as icons only ("link is not configured") — not links. */
function SocialIcon({ label }: { label: keyof typeof SOCIAL_PATHS }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${label} (link not configured)`} style={styles.social}>
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d={SOCIAL_PATHS[label]} fill={tw.slate300} />
      </Svg>
    </View>
  );
}

function FooterLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={6} style={styles.linkHit}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

/**
 * Website HomepageFooter (phone layout), shown on Home and Properties as on the
 * website. `onBackToTop` scrolls the screen's own list back to the top.
 */
export function SiteFooter({ onBackToTop }: { onBackToTop: () => void }) {
  const router = useRouter();
  // Read the live session again at press time so a stale render cannot cross roles.
  const postFreeListing = () => openAgentPropertyCreate(router);

  return (
    <View style={styles.footer} accessibilityLabel="Site footer">
      <View style={styles.topLine} />
      <Image source={lahore} style={styles.backdrop} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />

      <View style={styles.grid}>
        <View style={styles.brandSection}>
          <Pressable accessibilityRole="link" accessibilityLabel="Ghar Safar home" onPress={() => router.push('/home')} style={styles.brandRow}>
            <Image source={logo} accessibilityLabel="Ghar Safar logo" style={styles.logo} resizeMode="contain" />
            <Text style={styles.brandName}>Ghar Safar</Text>
          </Pressable>
          <Text style={styles.tagline}>Har Khwab Ki Manzil, Apna Ghar.</Text>
          <View style={styles.socialRow} accessibilityLabel="Social networks">
            <SocialIcon label="Facebook" />
            <SocialIcon label="Instagram" />
            <SocialIcon label="YouTube" />
            <SocialIcon label="LinkedIn" />
          </View>
        </View>

        <View style={styles.column} accessibilityLabel="Quick Links">
          <Text style={styles.columnTitle}>QUICK LINKS</Text>
          <FooterLink label="Properties" onPress={() => router.push('/properties')} />
          <FooterLink label="Featured Agencies" onPress={() => router.push(agenciesHref())} />
          <FooterLink label="Post Free Listing" onPress={postFreeListing} />
        </View>

        <View style={styles.column} accessibilityLabel="Legal">
          <Text style={styles.columnTitle}>LEGAL</Text>
          <FooterLink label="Terms & Conditions" onPress={() => router.push(laterHref('terms'))} />
          <FooterLink label="Privacy Policy" onPress={() => router.push(laterHref('privacy'))} />
          <FooterLink label="Agent Verification" onPress={() => router.push(laterHref('agent-verification'))} />
        </View>

        <View style={styles.contact}>
          <Text style={styles.columnTitle}>GET IN TOUCH</Text>
          <Pressable accessibilityRole="link" accessibilityLabel={`Call ${FOOTER_CONTACT.phoneLabel}`} onPress={() => void openExternal(FOOTER_CONTACT.phoneUrl)} style={styles.contactRow}>
            <Phone size={16} color={colors.brand500} />
            <Text style={styles.contactText}>{FOOTER_CONTACT.phoneLabel}</Text>
          </Pressable>
          <Pressable accessibilityRole="link" accessibilityLabel="Email Ghar Safar Support" onPress={() => void openExternal(FOOTER_CONTACT.emailUrl)} style={styles.contactRow}>
            <Mail size={16} color={colors.brand500} />
            <Text style={styles.contactText}>{FOOTER_CONTACT.emailLabel}</Text>
          </Pressable>
          <View style={styles.contactRow}>
            <MapPin size={16} color={colors.brand500} />
            <Text style={styles.contactText}>{FOOTER_CONTACT.location}</Text>
          </View>
          <Pressable accessibilityRole="link" accessibilityLabel="WhatsApp Support" onPress={() => void openExternal(FOOTER_CONTACT.whatsappUrl)} style={styles.contactRow}>
            <MessageCircle size={16} color="#6ee7b7" />
            <Text style={styles.whatsapp}>WhatsApp Support</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.bottom}>
        <Text style={styles.copyright}>© {new Date().getFullYear()} Ghar Safar. All rights reserved.</Text>
        <Pressable accessibilityRole="button" onPress={onBackToTop} hitSlop={8} style={styles.backToTop}>
          <Text style={styles.backToTopText}>Back to top</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { backgroundColor: colors.ink950, overflow: 'hidden' },
  topLine: { height: 1, backgroundColor: 'rgba(0,184,137,0.7)', marginHorizontal: 40 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 144, opacity: 0.1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingVertical: 20, rowGap: 20, columnGap: 16 },
  brandSection: { width: '100%' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start' },
  logo: { width: 72, height: 70 },
  brandName: { fontFamily: fonts.extrabold, fontSize: 25, color: '#ffffff' },
  tagline: { marginTop: 4, fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: tw.slate300 },
  socialRow: { marginTop: 12, flexDirection: 'row', gap: 10 },
  social: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center' },
  column: { flex: 1, minWidth: 140 },
  columnTitle: { marginBottom: 8, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.7, color: tw.slate400 },
  linkHit: { minHeight: 32, justifyContent: 'center' },
  link: { fontFamily: fonts.regular, fontSize: 13, color: tw.slate300 },
  contact: { width: '100%', gap: 4 },
  contactRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 12 },
  contactText: { fontFamily: fonts.regular, fontSize: 13, color: tw.slate300 },
  whatsapp: { fontFamily: fonts.semibold, fontSize: 12, color: '#6ee7b7' },
  bottom: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', gap: 4 },
  copyright: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate400, textAlign: 'center' },
  backToTop: { minHeight: 36, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 6 },
  backToTopText: { fontFamily: fonts.semibold, fontSize: 12, color: '#6ee7b7' },
});
