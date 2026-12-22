import { StyleSheet, Text, View } from 'react-native';
import type { ExampleItem } from '@/features/example/types/example.types';

interface ExampleCardProps {
  item: ExampleItem;
}

export function ExampleCard({ item }: ExampleCardProps) {
  const isActive = item.status === 'active';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{item.title}</Text>
        <View
          style={[
            styles.badge,
            isActive ? styles.badgeActive : styles.badgeArchived,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              isActive ? styles.badgeTextActive : styles.badgeTextArchived,
            ]}
          >
            {item.status}
          </Text>
        </View>
      </View>
      <Text style={styles.description}>{item.description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeActive: {
    backgroundColor: '#DCFCE7',
  },
  badgeArchived: {
    backgroundColor: '#F1F5F9',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  badgeTextActive: {
    color: '#166534',
  },
  badgeTextArchived: {
    color: '#475569',
  },
});
