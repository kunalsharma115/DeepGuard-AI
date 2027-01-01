import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MODEL_LIMITATIONS_NOTICE, type AnalysisRecord, type ApiResponse } from '@deepguard/shared';
import { extractMobileErrorMessage, mobileApi } from '../lib/apiClient';
import type { MainStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<MainStackParamList, 'AnalysisDetail'>;

export function AnalysisDetailScreen({ route, navigation }: Props) {
  const { analysisId } = route.params;
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['mobile-analysis', analysisId],
    queryFn: async () => {
      const res = await mobileApi.get<ApiResponse<AnalysisRecord>>(`/analysis/${analysisId}`);
      return res.data.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await mobileApi.delete(`/analysis/${analysisId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mobile-history'] });
      void queryClient.invalidateQueries({ queryKey: ['mobile-dashboard'] });
      navigation.goBack();
    },
  });

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#4f46e5" />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{extractMobileErrorMessage(error)}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.meta}>
          {data.mediaType} · {data.mimeType}
        </Text>
        <Text style={styles.title}>{data.originalFilename}</Text>

        <View style={styles.scoreRow}>
          <View>
            <Text style={styles.statLabel}>Prediction</Text>
            <Text
              style={[
                styles.prediction,
                data.predictionLabel === 'POTENTIALLY_FAKE'
                  ? { color: '#be123c' }
                  : { color: '#047857' },
              ]}
            >
              {data.predictionLabel === 'POTENTIALLY_FAKE' ? 'Potentially Fake' : 'Real'}
            </Text>
          </View>
          <View>
            <Text style={styles.statLabel}>Model Score</Text>
            <Text style={styles.scoreValue}>
              {data.modelScore !== null ? data.modelScore.toFixed(4) : '—'}
            </Text>
          </View>
          <View>
            <Text style={styles.statLabel}>Threshold</Text>
            <Text style={styles.scoreValue}>
              {data.decisionThreshold !== null ? data.decisionThreshold.toFixed(2) : '—'}
            </Text>
          </View>
        </View>

        <Text style={styles.statLabel}>Model Version</Text>
        <Text style={styles.valueText}>{data.modelVersion}</Text>

        <Text style={[styles.statLabel, { marginTop: 10 }]}>Processing Time</Text>
        <Text style={styles.valueText}>
          {data.processingTimeMs !== null ? `${data.processingTimeMs} ms` : '—'}
          {data.framesProcessed ? ` · ${data.framesProcessed} frames processed` : ''}
        </Text>

        {data.summary?.summaryText ? (
          <View style={styles.summaryBox}>
            <Text style={styles.valueText}>{data.summary.summaryText}</Text>
          </View>
        ) : null}
      </View>

      {data.summary?.framePredictions && data.summary.framePredictions.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Sampled Frame Scores</Text>
          {data.summary.framePredictions.map((fp) => (
            <View key={fp.frameIndex} style={styles.frameRow}>
              <Text style={styles.frameLabel}>
                Frame #{fp.frameIndex} ({fp.timestampSec}s)
              </Text>
              <Text style={styles.frameScore}>
                {fp.fakeScore.toFixed(3)} {fp.faceDetected ? '· Face' : '· Crop'}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.disclaimerCard}>
        <Text style={styles.disclaimerTitle}>Model Limitations</Text>
        <Text style={styles.disclaimerText}>
          {data.summary?.limitations || MODEL_LIMITATIONS_NOTICE}
        </Text>
      </View>

      <Pressable
        style={styles.deleteBtn}
        onPress={() =>
          Alert.alert('Delete Record', 'Remove this analysis and stored media file?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate() },
          ])
        }
      >
        <Text style={styles.deleteBtnText}>Delete Analysis &amp; Upload</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 14,
  },
  meta: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  title: { fontSize: 18, fontWeight: '700', color: '#0f172a', marginTop: 4, marginBottom: 14 },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#f1f5f9',
    marginBottom: 12,
  },
  statLabel: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  prediction: { fontSize: 16, fontWeight: '700', marginTop: 2 },
  scoreValue: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginTop: 2 },
  valueText: { fontSize: 13, color: '#334155', marginTop: 2 },
  summaryBox: {
    marginTop: 12,
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginBottom: 8 },
  frameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderColor: '#f1f5f9',
  },
  frameLabel: { fontSize: 12, color: '#334155' },
  frameScore: { fontSize: 12, fontWeight: '600', color: '#0f172a' },
  disclaimerCard: {
    backgroundColor: '#fffbeb',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#fde68a',
    marginBottom: 14,
  },
  disclaimerTitle: { fontSize: 13, fontWeight: '700', color: '#92400e', marginBottom: 4 },
  disclaimerText: { fontSize: 12, color: '#78350f' },
  deleteBtn: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#fecdd3',
    backgroundColor: '#fff1f2',
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: 30,
  },
  deleteBtnText: { color: '#be123c', fontWeight: '700', fontSize: 14 },
  errorText: { color: '#be123c', fontSize: 14 },
});
