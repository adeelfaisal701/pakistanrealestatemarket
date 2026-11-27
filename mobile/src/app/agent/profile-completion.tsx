import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, Upload } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { KeyboardScreen } from '@/components/ui/AuthScreen';
import { completeAgentProfile, getProfile, type AvatarFile } from '@/features/auth/api';
import { isAgentProfileComplete, sessionUserFromProfile } from '@/features/auth/roles';
import { beginProfileUpdate, isCurrentProfileUpdate, useSession } from '@/features/auth/session-store';
import { AGENT_AVATAR_MAX_BYTES, AGENT_AVATAR_TYPES } from '@/features/auth/validation';
import { getApiErrorMessage, mediaUrl } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';

const logo = require('../../../assets/ghar-safar-logo.png');

function isCurrentAgentSession(generation: number, accountId: string): boolean {
  const state = useSession.getState();
  return state.sessionGeneration === generation && state.status === 'signedIn'
    && state.user?.id === accountId && state.user.role === 'agent';
}

/** Complete your agent profile — frontend/src/app/(auth)/agent/profile-completion/page.tsx. */
export default function AgentProfileCompletionScreen() {
  const setUser = useSession((state) => state.setUser);
  const sessionGeneration = useSession((state) => state.sessionGeneration);
  const accountId = useSession((state) => state.status === 'signedIn' && state.user?.role === 'agent' ? state.user.id : null);
  const identity = `${sessionGeneration}:${accountId ?? ''}`;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [file, setFile] = useState<AvatarFile | null>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadedIdentity, setLoadedIdentity] = useState<string | null>(null);

  // The session guard already limits this screen to agents with an incomplete profile;
  // like the website, it reloads the profile from the backend before showing the form.
  const loadProfile = useCallback(async () => {
    if (!accountId) return;
    const update = beginProfileUpdate();
    if (!update || update.generation !== sessionGeneration || update.accountId !== accountId) return;
    setError('');
    setLoading(true);
    try {
      const profile = await getProfile(update.generation);
      if (!isCurrentProfileUpdate(update)) return;
      const user = sessionUserFromProfile(profile);
      if (!user || user.id !== update.accountId || user.role !== 'agent') {
        throw new Error('Could not verify your agent profile. Please try again.');
      }
      if (isAgentProfileComplete(profile)) {
        await setUser(user, update); // guard moves the agent on
        return;
      }
      setAvatarUrl(profile.avatarUrl ?? null);
      setAddress(profile.agencyAddress ?? '');
      setPreviewUri(mediaUrl(profile.avatarUrl) ?? null);
      setLoaded(true);
    } catch (requestError) {
      if (isCurrentProfileUpdate(update)) setError(getApiErrorMessage(requestError)); // a current 401 ends the session centrally
    } finally {
      if (isCurrentProfileUpdate(update)) setLoading(false);
    }
  }, [accountId, sessionGeneration, setUser]);

  useEffect(() => {
    // Keep the previous account's form hidden until this identity's data is loaded.
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setAvatarUrl(null);
      setAddress('');
      setFile(null);
      setPreviewUri(null);
      setError('');
      setLoaded(false);
      setSubmitting(false);
      setLoadedIdentity(identity);
      if (!accountId) setLoading(false);
      else {
        setLoading(true);
        void loadProfile();
      }
    });
    return () => { cancelled = true; };
  }, [accountId, identity, loadProfile]);

  const chooseImage = async () => {
    if (!accountId || !isCurrentAgentSession(sessionGeneration, accountId)) return;
    setError('');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false });
    if (!isCurrentAgentSession(sessionGeneration, accountId) || result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const type = asset.mimeType ?? '';
    if (!AGENT_AVATAR_TYPES.includes(type)) {
      setFile(null);
      setPreviewUri(mediaUrl(avatarUrl) ?? null);
      setError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (typeof asset.fileSize === 'number' && asset.fileSize > AGENT_AVATAR_MAX_BYTES) {
      setFile(null);
      setPreviewUri(mediaUrl(avatarUrl) ?? null);
      setError('The profile picture must be 10 MB or smaller.');
      return;
    }
    const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    setFile({ uri: asset.uri, type, name: asset.fileName ?? `avatar.${extension}` });
    setPreviewUri(asset.uri);
  };

  const handleSubmit = async () => {
    if (submitting || loadedIdentity !== identity || !accountId || !isCurrentAgentSession(sessionGeneration, accountId)) return;
    setError('');
    if (!address.trim()) {
      setError('Enter your Estate or Agency office address.');
      return;
    }
    if (!file && !avatarUrl?.trim()) {
      setError('Upload a profile picture to continue.');
      return;
    }
    const update = beginProfileUpdate();
    if (!update || update.generation !== sessionGeneration || update.accountId !== accountId) return;
    setSubmitting(true);
    try {
      const saved = await completeAgentProfile(address, file, update.generation);
      if (!isCurrentProfileUpdate(update)) return;
      if (!isAgentProfileComplete(saved)) {
        throw new Error('The profile was saved without all required details. Please try again.');
      }
      const user = sessionUserFromProfile(saved);
      if (user && user.role === 'agent') await setUser(user, update); // profile complete: the guard opens the agent experience
    } catch (requestError) {
      if (isCurrentProfileUpdate(update)) setError(getApiErrorMessage(requestError));
    } finally {
      if (isCurrentProfileUpdate(update)) setSubmitting(false);
    }
  };

  if (!accountId) return null;

  if (loadedIdentity !== identity || loading) {
    return (
      <View style={styles.center}>
        <View accessibilityRole="text" style={styles.loadingRow}>
          <ActivityIndicator size="small" color={tw.slate600} />
          <Text style={styles.loadingText}>Loading your agent profile…</Text>
        </View>
      </View>
    );
  }

  if (!loaded) {
    return (
      <View style={styles.center}>
        <View style={styles.errorCard}>
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error || 'Your agent profile could not be loaded.'}
          </Text>
          <Button label="Try again" onPress={() => void loadProfile()} style={{ marginTop: 20 }} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardScreen background={tw.slate50}>
      <View style={styles.card}>
        <Image source={logo} accessibilityLabel="Ghar Safar logo" style={styles.logo} resizeMode="contain" />
        <Text accessibilityRole="header" style={styles.title}>
          Complete your agent profile
        </Text>
        <Text style={styles.subtitle}>Add your profile picture and Estate or Agency office address before opening your dashboard.</Text>

        <View style={styles.form}>
          <View>
            <Text style={styles.label}>
              Profile picture <Text style={styles.star}>*</Text>
            </Text>
            <View style={styles.avatarRow}>
              <View style={styles.avatar}>
                {previewUri ? <Image source={{ uri: previewUri }} accessibilityLabel="Profile picture preview" style={styles.avatarImage} /> : <ImagePlus size={28} color={tw.slate400} />}
              </View>
              <Pressable accessibilityRole="button" onPress={chooseImage} style={styles.choose}>
                <Upload size={16} color={tw.slate700} />
                <Text style={styles.chooseText}>Choose image</Text>
              </Pressable>
            </View>
            <Text style={styles.hint}>JPEG, PNG, or WebP; up to 10 MB.</Text>
          </View>

          <Field
            label={
              <Text>
                Estate / Agency office address <Text style={styles.star}>*</Text>
              </Text>
            }
            value={address}
            onChangeText={setAddress}
            maxLength={500}
            multilineRows={3}
            placeholder="Enter your complete office address"
          />

          {error ? <Notice tone="inlineError">{error}</Notice> : null}

          <Button label={submitting ? 'Saving profile…' : 'Save and continue'} onPress={handleSubmit} disabled={submitting} />
        </View>
      </View>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: colors.canvas },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  loadingText: { fontFamily: fonts.regular, fontSize: 14, color: tw.slate600 },
  errorCard: { width: '100%', borderWidth: 1, borderColor: '#fecaca', backgroundColor: '#ffffff', borderRadius: 16, padding: 24, alignItems: 'center' },
  errorText: { fontFamily: fonts.regular, fontSize: 14, color: tw.red700, textAlign: 'center' },
  card: { backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: tw.slate200, padding: 24, elevation: 1 },
  logo: { width: 48, height: 48, marginBottom: 24 },
  title: { fontFamily: fonts.bold, fontSize: 24, color: tw.slate900 },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate600, marginTop: 8 },
  form: { marginTop: 24, gap: 20 },
  label: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink700, marginBottom: 8 },
  star: { color: tw.red600 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: tw.slate100, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  choose: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: tw.slate300, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
  chooseText: { fontFamily: fonts.semibold, fontSize: 14, color: tw.slate700 },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate500, marginTop: 8 },
});
