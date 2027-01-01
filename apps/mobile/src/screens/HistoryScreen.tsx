import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ApiResponse, PaginatedAnalyses } from '@deepguard/shared';
import { extractMobileErrorMessage, mobileApi } from '../lib/apiClient';
import type { MainStackParamList } from '../navigation/AppNavigator';

export function HistoryScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['mobile-history'],
    queryFn: async () => {
      const res = await mobileApi.get<ApiResponse<PaginatedAnalyses>>('/analysis?limit=25');
      return res.data.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await mobileApi.delete(`/analysis/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mobile-history'] });
      void queryClient.invalidateQueries({ queryKey: ['mobile-dashboard'] });
    },
  });

  const confirmDelete = (id: string, filename: string) => {
    Alert.alert('Delete Analysis', `Delete "${filename}" and its media file?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteMutation.mutate(id),
      },
    ]);
  };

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
    <FlatList
      style={styles.container}
      data={data.items}
      keyExtractor={(item) => item.id}
      refreshing={isRefetching}
      onRefresh={() => void refetch()}
      ListEmptyComponent={
        <View style={styles.emptyCard}>
          <Text style={styles.subText}>No analyses recorded yet.</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          style={styles.card}
          onPress={() => navigation.navigate('AnalysisDetail', { analysisId: item.id })}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {item.originalFilename}
            </Text>
            <Text style={styles.subText}>
              {item.mediaType} · Score:{' '}
              {item.modelScore !== null ? item.modelScore.toFixed(3) : '—'}
            </Text>
          </View>
          <View style={styles.rightCol}>
            <Text
              style={[
                styles.labelText,
                item.predictionLabel === 'POTENTIALLY_FAKE'
                  ? { color: '#be123c' }
                  : { color: '#047857' },
              ]}
            >
              {item.predictionLabel === 'POTENTIALLY_FAKE' ? 'Potentially Fake' : 'Real'}
            </Text>
            <Pressable onPress={() => confirmDelete(item.id, item.originalFilename)}>
              <Text style={styles.deleteText}>Delete</Text>
            </Pressable>
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 10,
  },
  title: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  subText: { fontSize: 12, color: '#64748b', marginTop: 3 },
  rightCol: { alignItems: 'flex-end', gap: 6 },
  labelText: { fontSize: 12, fontWeight: '700' },
  deleteText: { fontSize: 12, color: '#e11d48', fontWeight: '600' },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
  },
  errorText: { color: '#be123c', fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: '#4f46e5', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: '#ffffff', fontWeight: '600' },
});
