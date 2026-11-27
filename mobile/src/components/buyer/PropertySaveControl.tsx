import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Heart } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session-store';
import { changeSavedProperty, savedPropertyIdsQuery, savedPropertyMutationKey } from '@/features/buyer/saved-queries';
import { currentBuyerSession, isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';

interface SaveProps {
  propertyId: string;
  title: string;
  savedInList?: boolean;
  showLabel?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function PropertySaveControl(props: SaveProps) {
  const signedInUser = useSession((state) => state.status === 'signedIn' ? state.user : null);
  const session = currentBuyerSession();
  const router = useRouter();
  if (session && signedInUser?.id === session.accountId) {
    return <BuyerSaveControl key={session.version} {...props} session={session} />;
  }
  if (signedInUser) return null;
  return <SaveButton {...props} label="Sign in to save" onPress={() => router.push('/login')} />;
}

function BuyerSaveControl({ session, savedInList = false, ...props }: SaveProps & { session: BuyerSession }) {
  const client = useQueryClient();
  const idOptions = savedPropertyIdsQuery(session);
  const ids = useQuery({ ...idOptions, enabled: !savedInList, select: (items) => items.includes(props.propertyId) });
  const key = savedPropertyMutationKey(session, props.propertyId);
  const saving = useIsMutating({ mutationKey: key, exact: true }) > 0;
  const mutation = useMutation({
    mutationKey: key,
    mutationFn: (save: boolean) => changeSavedProperty(client, session, props.propertyId, save),
    gcTime: 0,
  });
  const saved = savedInList || ids.data === true;
  const loading = !savedInList && ids.data === undefined && ids.isFetching;
  const needsIds = !savedInList && ids.data === undefined;
  const label = loading ? 'Checking saved status' : needsIds ? 'Retry saved status' : saved ? 'Remove from saved' : 'Save property';

  function toggle() {
    if (!isCurrentBuyerSession(session) || client.isMutating({ mutationKey: key, exact: true })) return;
    const current = client.getQueryData(idOptions.queryKey);
    if (!savedInList && !current) {
      void ids.refetch().then((result) => {
        if (result.isError && isCurrentBuyerSession(session)) Alert.alert('Could not load saved status', getApiErrorMessage(result.error));
      });
      return;
    }
    const remove = savedInList || current?.includes(props.propertyId) === true;
    mutation.mutate(!remove, {
      onError: (error) => {
        if (isCurrentBuyerSession(session)) Alert.alert(remove ? 'Could not remove property' : 'Could not save property', getApiErrorMessage(error));
      },
    });
  }

  return <SaveButton {...props} label={label} saved={saved} busy={saving || loading} onPress={toggle} />;
}

function SaveButton({ title, label, saved = false, busy = false, showLabel, style, onPress }: SaveProps & {
  label: string;
  saved?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const color = saved ? tw.red700 : colors.ink700;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${title}`} accessibilityState={{ busy, disabled: busy, selected: saved }}
      disabled={busy} onPress={onPress} style={[styles.button, showLabel && styles.labelled, style]}>
      {busy ? <ActivityIndicator size="small" color={color} /> : <Heart size={18} color={color} fill={saved ? color : 'none'} />}
      {showLabel ? <Text style={styles.label}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1, borderColor: tw.slate200 },
  labelled: { flexDirection: 'row', alignSelf: 'flex-start', gap: 8, paddingHorizontal: 12, marginTop: 4 },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink700 },
});
