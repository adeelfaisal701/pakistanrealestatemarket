import { useRouter } from 'expo-router';
import { Building2, MapPin, Maximize2 } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PropertySaveControl } from '@/components/buyer/PropertySaveControl';
import { PromotionBadge } from '@/components/marketplace/PromotionBadge';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { formatLandArea } from '@/features/marketplace/format';
import { formatDetailPrice } from '@/features/property-details/presentation';
import { propertyHref } from '@/features/marketplace/routes';
import { promotionPackageLabels, type MarketplaceProperty } from '@/types/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';

export function SimilarPropertyCard({ property }: { property: MarketplaceProperty }) {
  const router = useRouter();
  const place = [property.location.area, property.location.city].filter(Boolean).join(', ');
  const open = () => router.push(propertyHref(property.id, property.title));

  return (
    <View style={styles.card}>
      <View style={styles.media}>
        <RemoteImage
          uri={property.images[0]}
          style={StyleSheet.absoluteFill}
          containerStyle={StyleSheet.absoluteFill}
          accessibilityLabel={`${property.title} — ${property.propertyType} for ${property.purpose}${place ? ` in ${place}` : ''}`}
          fallback={<Building2 size={30} color={tw.slate400} />}
        />
        <View style={styles.purposeBadge}>
          <Text style={styles.purposeText}>FOR {property.purpose.toUpperCase()}</Text>
        </View>
        <PromotionBadge promotion={property.activePromotionPackage} />
        <PropertySaveControl propertyId={property.id} title={property.title} style={styles.save} />
      </View>
      <View style={styles.body}>
        {property.activePromotionPackage && <Text style={styles.factText}>{promotionPackageLabels[property.activePromotionPackage]}</Text>}
        <Text numberOfLines={1} style={styles.price}>
          {formatDetailPrice(property.price)}
          {property.purpose === 'Rent' ? <Text style={styles.rentSuffix}> / month</Text> : null}
        </Text>
        <Pressable accessibilityRole="link" accessibilityLabel={`View ${property.title}`} onPress={open} hitSlop={4}>
          <Text numberOfLines={2} style={styles.title}>{property.title}</Text>
        </Pressable>
        <View style={styles.facts}>
          <Maximize2 size={13} color={tw.slate500} />
          <Text numberOfLines={1} style={styles.factText}>{formatLandArea(property.areaSize, property.areaUnit)}</Text>
          <Text numberOfLines={1} style={styles.factText}>{property.propertyType}</Text>
        </View>
        {place ? (
          <View style={styles.location}>
            <MapPin size={13} color={colors.brand600} />
            <Text numberOfLines={1} style={styles.locationText}>{place}</Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`View details for ${property.title}`}
          onPress={open}
          style={({ pressed }) => [styles.details, pressed && styles.pressed]}
        >
          <Text style={styles.detailsText}>View details</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: 260, overflow: 'hidden', borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', elevation: 3 },
  save: { position: 'absolute', top: 12, right: 12, minHeight: 36, height: 36, minWidth: 36, width: 36 },
  media: { height: 144, backgroundColor: tw.slate200 },
  purposeBadge: { position: 'absolute', left: 10, top: 10, borderRadius: 999, backgroundColor: tw.emerald800, paddingHorizontal: 9, paddingVertical: 5 },
  purposeText: { fontFamily: fonts.bold, fontSize: 9, color: '#ffffff' },
  body: { minHeight: 178, padding: 12, gap: 10 },
  price: { fontFamily: fonts.extrabold, fontSize: 16, color: colors.brand700 },
  rentSuffix: { fontFamily: fonts.medium, fontSize: 12, color: tw.slate500 },
  title: { minHeight: 40, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink700 },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  factText: { maxWidth: 95, fontFamily: fonts.regular, fontSize: 12, color: tw.slate500 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  locationText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: tw.slate500 },
  details: { minHeight: 40, marginTop: 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.brand200, backgroundColor: '#ffffff' },
  detailsText: { fontFamily: fonts.semibold, fontSize: 14, color: tw.emerald800 },
  pressed: { backgroundColor: tw.emerald50 },
});
