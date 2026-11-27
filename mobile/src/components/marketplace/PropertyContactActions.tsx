import * as Linking from 'expo-linking';
import { MessageCircle, Phone } from 'lucide-react-native';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { recordPropertyEvent, type PublicPropertyEvent } from '@/features/property-details/analytics';
import {
  buildPropertyShareContent,
  propertyContactIsAvailable,
  propertyWhatsAppMessage,
  telephoneUrl,
  trackBeforeExternalAction,
  whatsappUrl,
} from '@/features/property-details/contact-actions';
import { formatAvailabilityStatus } from '@/features/property-details/presentation';
import { formatPKR } from '@/features/marketplace/format';
import type { MarketplaceProperty } from '@/types/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';
import { marketplace } from '@/theme/marketplace';

function publicContactDetails(property: MarketplaceProperty) {
  const formattedPrice = typeof property.price === 'number' && Number.isFinite(property.price)
    ? formatPKR(property.price)
    : undefined;
  return {
    id: property.id,
    title: property.title,
    propertyType: property.propertyType,
    purpose: property.purpose,
    formattedPrice,
    location: property.location,
  };
}

export async function sharePublicProperty(property: MarketplaceProperty) {
  const shareContent = buildPropertyShareContent(publicContactDetails(property));
  if (!shareContent) {
    Alert.alert('Sharing unavailable', 'A public link could not be created for this property.');
    return;
  }
  try {
    await Share.share({ title: shareContent.title, message: shareContent.message, url: shareContent.url });
  } catch {
    Alert.alert('Sharing unavailable', 'Could not open the share menu. Please try again.');
  }
}

export function PropertyContactActions({ property, compact = false, detailAction }: { property: MarketplaceProperty; compact?: boolean; detailAction?: 'call' | 'whatsapp' }) {
  const available = propertyContactIsAvailable(property.availabilityStatus);
  const publicDetails = publicContactDetails(property);
  const callDestination = available ? telephoneUrl(property.agent?.phone) : undefined;
  const whatsappDestination = available
    ? whatsappUrl(property.agent?.phone, propertyWhatsAppMessage(publicDetails))
    : undefined;
  const hasContactNumber = Boolean(telephoneUrl(property.agent?.phone));

  const openContact = async (event: PublicPropertyEvent, destination: string, label: string) => {
    try {
      await trackBeforeExternalAction(
        () => recordPropertyEvent(property.id, event),
        () => Linking.openURL(destination),
      );
    } catch {
      Alert.alert(`${label} unavailable`, `Could not open ${label}. Please try again.`);
    }
  };

  const unavailableMessage = !available
    ? property.availabilityStatus?.trim()
      ? `Contact actions are unavailable because this listing is ${formatAvailabilityStatus(property.availabilityStatus).toLowerCase()}.`
      : 'Contact actions are unavailable because this listing\'s availability could not be confirmed.'
    : !hasContactNumber
      ? 'The agent contact number is missing or invalid.'
      : undefined;

  if (detailAction === 'call') {
    return callDestination ? (
      <Pressable accessibilityRole="button" onPress={() => void openContact('call-click', callDestination, 'the dialer')} style={styles.detailCall}>
        <Phone size={16} color={colors.ink700} />
        <Text style={styles.detailCallText}>Call agent</Text>
      </Pressable>
    ) : <Text style={styles.detailUnavailable}>{available ? 'Contact details are not available for this listing.' : unavailableMessage}</Text>;
  }

  if (detailAction === 'whatsapp') {
    return whatsappDestination ? (
      <Pressable accessibilityRole="button" onPress={() => void openContact('whatsapp-click', whatsappDestination, 'WhatsApp')} style={styles.detailWhatsApp}>
        <MessageCircle size={14} color="#ffffff" />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.detailWhatsAppText}>WhatsApp</Text>
      </Pressable>
    ) : null;
  }

  if (compact && !callDestination && !whatsappDestination) return null;

  return (
    <View style={compact ? styles.compactPanel : styles.panel}>
      {unavailableMessage ? <Text accessibilityLiveRegion="polite" style={styles.message}>{unavailableMessage}</Text> : null}
      <View style={styles.actions}>
        {!compact && publicDetails.formattedPrice ? (
          <View style={styles.priceSummary}>
            <Text style={styles.priceLabel}>{property.purpose === 'Rent' ? 'Monthly rent' : 'Price'}</Text>
            <Text style={styles.price}>{publicDetails.formattedPrice}</Text>
          </View>
        ) : null}
        <ActionButton
          label="Call"
          icon={<Phone size={18} color={callDestination ? colors.ink700 : tw.slate400} />}
          disabled={!callDestination}
          iconOnly={compact}
          onPress={() => callDestination && void openContact('call-click', callDestination, 'the dialer')}
        />
        <ActionButton
          label="WhatsApp"
          icon={<MessageCircle size={18} color={whatsappDestination ? '#ffffff' : tw.slate400} />}
          disabled={!whatsappDestination}
          emphasized
          displayLabel={compact ? 'Chat' : undefined}
          onPress={() => whatsappDestination && void openContact('whatsapp-click', whatsappDestination, 'WhatsApp')}
        />
      </View>
    </View>
  );
}

function ActionButton({
  label,
  icon,
  disabled,
  iconOnly = false,
  displayLabel,
  emphasized = false,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  disabled: boolean;
  iconOnly?: boolean;
  displayLabel?: string;
  emphasized?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        emphasized && !disabled ? styles.whatsappAction : styles.standardAction,
        disabled && styles.disabledAction,
        iconOnly && styles.iconOnly,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon}
      {iconOnly ? null : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[
        styles.actionText,
        emphasized && !disabled ? styles.whatsappText : styles.standardText,
        disabled && styles.disabledText,
      ]}>{displayLabel ?? label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  detailCall: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 8 },
  detailCallText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink700 },
  detailUnavailable: { padding: 12, borderRadius: 8, backgroundColor: tw.slate50, fontFamily: fonts.regular, fontSize: 14, color: tw.slate500 },
  detailWhatsApp: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12, paddingHorizontal: 4, backgroundColor: '#009966' },
  detailWhatsAppText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 11, color: '#ffffff' },
  panel: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: 'rgba(255,255,255,0.98)', paddingHorizontal: 14, paddingTop: 11, paddingBottom: 10, elevation: 12 },
  message: { marginBottom: 8, borderRadius: 10, backgroundColor: tw.amber50, padding: 8, fontFamily: fonts.regular, fontSize: 10, lineHeight: 15, color: tw.amber900 },
  compactPanel: { paddingTop: 7, borderTopWidth: 1, borderTopColor: marketplace.border },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  priceSummary: { flex: 0.75, minWidth: 0 },
  priceLabel: { fontFamily: fonts.semibold, fontSize: 10, color: marketplace.muted },
  price: { fontFamily: fonts.extrabold, fontSize: 12, color: marketplace.ink },
  action: { minWidth: 0, minHeight: 44, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 6 },
  standardAction: { backgroundColor: marketplace.tonal },
  iconOnly: { width: 44, flex: 0 },
  whatsappAction: { backgroundColor: tw.whatsapp },
  disabledAction: { borderWidth: 1, borderColor: tw.slate200, backgroundColor: tw.slate100 },
  actionText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12 },
  standardText: { color: colors.ink700 },
  whatsappText: { color: '#ffffff' },
  disabledText: { color: tw.slate400 },
  pressed: { opacity: 0.72 },
});
