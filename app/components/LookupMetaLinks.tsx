import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { colors } from '../constants/theme';

export type LookupMetaLink = {
  key: string;
  label: string;
  onPress: () => void;
};

type Props = {
  links: LookupMetaLink[];
  updatedLabel: string;
  isRTL?: boolean;
};

export default function LookupMetaLinks({ links, updatedLabel, isRTL = false }: Props) {
  const directionalText = isRTL ? styles.textRight : styles.textLeft;

  return (
    <View style={styles.wrap}>
      <View style={[styles.links, isRTL && styles.linksRtl]}>
        {links.map(link => (
          <TouchableOpacity
            key={link.key}
            onPress={link.onPress}
            accessibilityRole="link"
          >
            <Text style={styles.link}>{link.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={[styles.updated, directionalText]}>{updatedLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 4,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
  },
  linksRtl: {
    flexDirection: 'row-reverse',
  },
  link: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.tealDark,
  },
  updated: {
    fontSize: 11,
    color: colors.textMuted,
  },
  textLeft: {
    textAlign: 'left',
  },
  textRight: {
    textAlign: 'right',
  },
});
