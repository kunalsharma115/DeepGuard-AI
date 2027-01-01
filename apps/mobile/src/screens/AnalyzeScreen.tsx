import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import type { AnalysisRecord, ApiResponse } from '@deepguard/shared';
import { extractMobileErrorMessage, mobileApi } from '../lib/apiClient';
import type { MainStackParamList } from '../navigation/AppNavigator';

interface SelectedMedia {
  uri: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'video';
}

export function AnalyzeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const queryClient = useQueryClient();

  const [media, setMedia] = useState<SelectedMedia | null>(null);
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickImageFromGallery = async () => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Media library permission is required to pick an image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.95,
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setMedia({
        uri: asset.uri,
        name: asset.fileName || `photo_${Date.now()}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
        kind: 'image',
      });
    }
  };

  const captureFromCamera = async () => {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Camera permission is required to capture an image.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.95,
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setMedia({
        uri: asset.uri,
        name: asset.fileName || `camera_${Date.now()}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
        kind: 'image',
      });
    }
  };

  const pickVideoFromGallery = async () => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Media library permission is required to select a video.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setMedia({
        uri: asset.uri,
        name: asset.fileName || `clip_${Date.now()}.mp4`,
        mimeType: asset.mimeType || 'video/mp4',
        kind: 'video',
      });
    }
  };

  const uploadAndAnalyze = async () => {
    if (!media) return;
    setError(null);
    setSubmitting(true);
    setProgress(0);

    try {
      const formData = new FormData();
      formData.append('file', {
        uri: media.uri,
        name: media.name,
        type: media.mimeType,
      } as unknown as Blob);

      const endpoint = media.kind === 'image' ? '/analysis/image' : '/analysis/video';
      const res = await mobileApi.post<ApiResponse<AnalysisRecord>>(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        },
      });

      void queryClient.invalidateQueries({ queryKey: ['mobile-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['mobile-history'] });
      setMedia(null);
      navigation.navigate('AnalysisDetail', { analysisId: res.data.data.id });
    } catch (err) {
      setError(extractMobileErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.heading}>Analyze Media</Text>
      <Text style={styles.subText}>
        Select an image from gallery, capture from camera, or pick a video clip to run ML
        deepfake screening.
      </Text>

      <View style={styles.actionsRow}>
        <Pressable style={styles.pickBtn} onPress={() => void pickImageFromGallery()}>
          <Text style={styles.pickBtnText}>Gallery Image</Text>
        </Pressable>
        <Pressable style={styles.pickBtn} onPress={() => void captureFromCamera()}>
          <Text style={styles.pickBtnText}>Camera Capture</Text>
        </Pressable>
        <Pressable style={styles.pickBtn} onPress={() => void pickVideoFromGallery()}>
          <Text style={styles.pickBtnText}>Select Video</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.errorBox}>{error}</Text> : null}

      {media ? (
        <View style={styles.previewCard}>
          {media.kind === 'image' ? (
            <Image source={{ uri: media.uri }} style={styles.previewImage} resizeMode="contain" />
          ) : (
            <View style={styles.videoPlaceholder}>
              <Text style={styles.videoLabel}>Video Selected</Text>
              <Text style={styles.subText}>{media.name}</Text>
            </View>
          )}
          <Text style={styles.fileName}>{media.name}</Text>

          {submitting ? (
            <View style={styles.progressBox}>
              <ActivityIndicator color="#4f46e5" />
              <Text style={styles.progressText}>
                {progress < 100
                  ? `Uploading... ${progress}%`
                  : 'Running deepfake inference...'}
              </Text>
            </View>
          ) : (
            <Pressable style={styles.analyzeBtn} onPress={() => void uploadAndAnalyze()}>
              <Text style={styles.analyzeBtnText}>
                Run {media.kind === 'image' ? 'Image' : 'Video'} Analysis
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  heading: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  subText: { fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 16 },
  actionsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 16 },
  pickBtn: {
    flexGrow: 1,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  pickBtnText: { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  previewCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  previewImage: { width: '100%', height: 240, borderRadius: 10, backgroundColor: '#f1f5f9' },
  videoPlaceholder: {
    height: 140,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoLabel: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  fileName: { fontSize: 13, fontWeight: '600', color: '#334155', marginTop: 10 },
  progressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#eef2ff',
  },
  progressText: { fontSize: 13, fontWeight: '600', color: '#3730a3' },
  analyzeBtn: {
    marginTop: 16,
    backgroundColor: '#4f46e5',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  analyzeBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  errorBox: {
    backgroundColor: '#fff1f2',
    borderColor: '#fecdd3',
    borderWidth: 1,
    color: '#be123c',
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
    fontSize: 13,
  },
});
