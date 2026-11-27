import * as Linking from 'expo-linking';
import { MessageCircle } from 'lucide-react-native';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { formatPKR } from '@/features/marketplace/format';
import { recordPropertyEvent } from '@/features/property-details/analytics';
import { propertyContactIsAvailable, propertyWhatsAppMessage, trackBeforeExternalAction, whatsappUrl } from '@/features/property-details/contact-actions';
import { marketplace } from '@/theme/marketplace';
import { fonts, tw } from '@/theme/tokens';
import type { MarketplaceProperty } from '@/types/marketplace';

export function HomeListingWhatsApp({ property }: { property: MarketplaceProperty }) {
  if (!propertyContactIsAvailable(property.availabilityStatus)) return null;
  const destination = whatsappUrl(property.agent?.phone, propertyWhatsAppMessage({
    id: property.id,
    title: property.title,
    formattedPrice: Number.isFinite(property.price) ? formatPKR(property.price) : undefined,
    location: property.location,
  }));
  if (!destination) return null;

  const open = async () => {
    try {
      await trackBeforeExternalAction(
        () => recordPropertyEvent(property.id, 'whatsapp-click'),
        () => Linking.openURL(destination),
      );
    } catch {
      Alert.alert('WhatsApp unavailable', 'Could not open WhatsApp. Please try again.');
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`WhatsApp about ${property.title}`}
      onPress={() => void open()}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <MessageCircle size={17} color={marketplace.ink} />
      <Text style={styles.label}>WhatsApp</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 8, backgroundColor: tw.whatsapp },
  label: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, color: marketplace.ink },
  pressed: { opacity: 0.72 },
});
