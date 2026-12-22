import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { env } from '@/config/env';
import { useExampleItemsQuery } from '@/features/example/api/example.api';
import { ExampleCard } from '@/features/example/components/ExampleCard';
import { useExampleStore } from '@/features/example/services/example.store';
import type { ExampleFilter } from '@/features/example/types/example.types';

const FILTERS: ExampleFilter[] = ['all', 'active', 'archived'];

export function ExampleScreen() {
  const insets = useSafeAreaInsets();
  const filter = useExampleStore(state => state.filter);
  const count = useExampleStore(state => state.count);
  const setFilter = useExampleStore(state => state.setFilter);
  const increment = useExampleStore(state => state.increment);

  const { data } = useExampleItemsQuery(filter);

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 16) }]}
    >
      <View style={styles.summaryCard}>
        <Text style={styles.heading}>React Native Template</Text>
        <Text style={styles.meta}>
          API: {env.API_BASE_URL} | Source: {data.source}
        </Text>
        <View style={styles.counterRow}>
          <Text style={styles.counterText}>Zustand Count: {count}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={increment}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Increment</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.filterRow}>
        {FILTERS.map(option => {
          const selected = option === filter;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              onPress={() => setFilter(option)}
              style={[styles.filterPill, selected && styles.filterPillSelected]}
            >
              <Text
                style={[
                  styles.filterText,
                  selected && styles.filterTextSelected,
                ]}
              >
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={data.items}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => <ExampleCard item={item} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 12,
  },
  summaryCard: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  meta: {
    fontSize: 12,
    color: '#CBD5E1',
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  counterText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  primaryButton: {
    backgroundColor: '#38BDF8',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  filterPillSelected: {
    borderColor: '#0F172A',
    backgroundColor: '#0F172A',
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    textTransform: 'capitalize',
  },
  filterTextSelected: {
    color: '#FFFFFF',
  },
  listContent: {
    gap: 10,
    paddingBottom: 16,
  },
});
