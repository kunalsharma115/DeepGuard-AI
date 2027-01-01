import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ApiResponse, DashboardSummary } from '@deepguard/shared';
import { extractMobileErrorMessage, mobileApi } from '../lib/apiClient';
import type { MainStackParamList } from '../navigation/AppNavigator';

export function DashboardScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['mobile-dashboard'],
    queryFn: async () => {
      const res = await mobileApi.get<ApiResponse<DashboardSummary>>('/dashboard/summary');
      return res.data.data;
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
        <Pressable onPress={() => void refetch()} style={styles.retryBtn}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
      }
    >
      <Text style={styles.heading}>DeepGuard Overview</Text>
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total</Text>
          <Text style={styles.statValue}>{data.totalAnalyses}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Real</Text>
          <Text style={[styles.statValue, { color: '#059669' }]}>{data.realCount}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Potentially Fake</Text>
          <Text style={[styles.statValue, { color: '#e11d48' }]}>
            {data.potentiallyFakeCount}
          </Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Threshold</Text>
          <Text style={styles.statValue}>{data.activeModel.defaultThreshold.toFixed(2)}</Text>
        </View>
      </View>

      <View style={styles.modelCard}>
        <Text style={styles.cardTitle}>Active ML Model</Text>
        <Text style={styles.mono}>{data.activeModel.version}</Text>
        <Text style={styles.subText}>{data.activeModel.architecture}</Text>
        {!data.activeModel.trainedOnDeepfakes ? (
          <Text style={styles.warningText}>
            Baseline untrained head active. Train a checkpoint for production accuracy.
          </Text>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Recent Analyses</Text>
      {data.recentAnalyses.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.subText}>No analyses yet. Switch to Analyze tab to upload media.</Text>
        </View>
      ) : (
        data.recentAnalyses.map((item) => (
          <Pressable
            key={item.id}
            style={styles.rowCard}
            onPress={() => navigation.navigate('AnalysisDetail', { analysisId: item.id })}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item.originalFilename}
              </Text>
              <Text style={styles.subText}>
                {item.mediaType} · {new Date(item.createdAt).toLocaleDateString()}
              </Text>
            </View>
            <View
              style={[
                styles.badge,
                item.predictionLabel === 'POTENTIALLY_FAKE'
                  ? styles.badgeFake
                  : styles.badgeReal,
              ]}
            >
              <Text
                style={
                  item.predictionLabel === 'POTENTIALLY_FAKE'
                    ? styles.badgeFakeText
                    : styles.badgeRealText
                }
              >
                {item.predictionLabel === 'POTENTIALLY_FAKE' ? 'Potentially Fake' : 'Real'}
              </Text>
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  heading: { fontSize: 22, fontWeight: '700', color: '#0f172a', marginBottom: 14 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  statCard: {
    width: '48%',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  statLabel: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  statValue: { fontSize: 24, fontWeight: '700', color: '#0f172a', marginTop: 4 },
  modelCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 18,
  },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  mono: { fontSize: 13, fontWeight: '600', color: '#4f46e5' },
  subText: { fontSize: 12, color: '#64748b', marginTop: 2 },
  warningText: {
    marginTop: 8,
    fontSize: 12,
    color: '#92400e',
    backgroundColor: '#fffbeb',
    padding: 8,
    borderRadius: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 10,
  },
  rowTitle: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeReal: { backgroundColor: '#ecfdf5' },
  badgeFake: { backgroundColor: '#fff1f2' },
  badgeRealText: { color: '#047857', fontSize: 12, fontWeight: '700' },
  badgeFakeText: { color: '#be123c', fontSize: 12, fontWeight: '700' },
  errorText: { color: '#be123c', fontSize: 14, textAlign: 'center', marginBottom: 12 },
  retryBtn: { backgroundColor: '#4f46e5', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: '#ffffff', fontWeight: '600' },
});
