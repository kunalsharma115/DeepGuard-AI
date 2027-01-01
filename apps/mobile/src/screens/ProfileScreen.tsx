import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ApiResponse, UserProfile } from '@deepguard/shared';
import { useMobileAuth } from '../context/AuthContext';
import { extractMobileErrorMessage, mobileApi } from '../lib/apiClient';

export function ProfileScreen() {
  const { user, logout, setUser } = useMobileAuth();
  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await mobileApi.patch<ApiResponse<UserProfile>>('/auth/me', {
        name: name.trim(),
      });
      await setUser(res.data.data);
      setStatusMsg('Profile updated successfully.');
    } catch (err) {
      setStatusMsg(extractMobileErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.heading}>Account Profile</Text>
        <Text style={styles.email}>{user?.email}</Text>

        <Text style={styles.label}>Display Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Your name"
        />

        {statusMsg ? <Text style={styles.status}>{statusMsg}</Text> : null}

        <Pressable
          style={styles.saveBtn}
          disabled={saving}
          onPress={() => void handleSave()}
        >
          {saving ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.saveBtnText}>Save Profile</Text>
          )}
        </Pressable>
      </View>

      <Pressable style={styles.logoutBtn} onPress={() => void logout()}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  heading: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  email: { fontSize: 13, color: '#64748b', marginTop: 2, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: '#334155', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 12,
  },
  status: { fontSize: 13, color: '#4f46e5', marginBottom: 10 },
  saveBtn: {
    backgroundColor: '#4f46e5',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  logoutBtn: {
    marginTop: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#fecdd3',
    backgroundColor: '#fff1f2',
    paddingVertical: 13,
    alignItems: 'center',
  },
  logoutText: { color: '#be123c', fontWeight: '700', fontSize: 14 },
});
