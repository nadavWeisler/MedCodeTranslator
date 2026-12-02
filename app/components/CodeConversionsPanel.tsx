import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import type { CodeConversion, SchemeKey } from '@medcode/core';
import { chipForConversion } from '../../scripts/lib/provenance';
import { SCHEMES } from './SchemeTabs';
import SourceChip from './SourceChip';
import type { ConversionGroup } from '../services/conversionConfig';
import { spacing } from '../constants/spacing';
import { colors, radii, typography } from '../constants/theme';

const MONO = typography.monoFamily;

type Props = {
  groups: ConversionGroup[];
  loading?: boolean;
  schemeColor: string;
  sourceCode: string;
  lang: string;
  t: (key: string, options?: Record<string, unknown>) => string;
  onOpenConversion: (targetScheme: SchemeKey, targetCode: string) => void;
  onAddConversion?: (targetScheme: SchemeKey, targetCode: string) => void;
};

function ConversionRow({
  targetCode,
  targetName,
  cardinality,
  approximate,
  combination,
  scenario,
  choice,
  targetAvailable = true,
  targetColor,
  relation,
  targetScheme,
  lang,
  onPress,
  onAdd,
  t,
}: {
  targetCode: string;
  targetName: string | null;
  cardinality?: string;
  approximate?: boolean;
  combination?: boolean;
  scenario?: string;
  choice?: string;
  targetAvailable?: boolean;
  targetColor: string;
  relation: CodeConversion['relation'];
  targetScheme: SchemeKey;
  lang: string;
  onPress: () => void;
  onAdd?: () => void;
  t: Props['t'];
}) {
  const chip = chipForConversion(relation, targetScheme, targetCode);
  const disabled = targetAvailable === false;
  return (
    <View style={[styles.row, disabled && styles.rowDisabled]}>
      <View style={styles.rowTop}>
      <TouchableOpacity
        style={styles.rowMain}
        onPress={disabled ? undefined : onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={
          disabled
            ? t('conversion_unavailable_a11y', { code: targetCode })
            : t('conversion_open_a11y', { code: targetCode })
        }
      >
        <View style={styles.rowCodes}>
          <Text style={[styles.rowCode, { color: targetColor, fontFamily: MONO }]}>
            {targetCode}
          </Text>
          {cardinality && cardinality !== '1:1' ? (
            <Text style={[styles.cardinality, { borderColor: `${targetColor}40`, color: targetColor }]}>
              {cardinality}
            </Text>
          ) : null}
          {approximate ? (
            <Text style={[styles.cardinality, { borderColor: `${targetColor}40`, color: targetColor }]}>
              {t('conversions_approximate')}
            </Text>
          ) : null}
          {combination ? (
            <Text style={[styles.cardinality, { borderColor: `${targetColor}40`, color: targetColor }]}>
              {scenario && choice
                ? t('conversions_combination_detail', { scenario, choice })
                : t('conversions_combination')}
            </Text>
          ) : null}
        </View>
        {targetName ? (
          <Text style={styles.rowName} numberOfLines={2}>{targetName}</Text>
        ) : disabled ? (
          <Text style={styles.rowName}>{t('conversions_not_in_vocab')}</Text>
        ) : null}
      </TouchableOpacity>
      {onAdd && !disabled ? (
        <TouchableOpacity
          style={[styles.addBtn, { borderColor: `${targetColor}40` }]}
          onPress={onAdd}
          accessibilityRole="button"
          accessibilityLabel={t('code_lists_add_a11y', { code: targetCode })}
        >
          <Text style={[styles.addBtnText, { color: targetColor }]}>{t('code_lists_add')}</Text>
        </TouchableOpacity>
      ) : null}
      </View>
      {chip ? <SourceChip chip={chip} lang={lang} t={t} /> : null}
    </View>
  );
}

export default function CodeConversionsPanel({
  groups,
  loading = false,
  schemeColor,
  sourceCode,
  lang,
  t,
  onOpenConversion,
  onAddConversion,
}: Props) {
  const [expandedGroups, setExpandedGroups] = useState<Set<SchemeKey>>(new Set());

  if (loading) {
    return (
      <View style={[styles.panel, { borderColor: `${schemeColor}35` }]}>
        <ActivityIndicator size="small" color={schemeColor} />
        <Text style={styles.loadingText}>{t('conversions_loading')}</Text>
      </View>
    );
  }

  if (groups.length === 0) return null;

  const toggleGroup = (scheme: SchemeKey) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(scheme)) next.delete(scheme);
      else next.add(scheme);
      return next;
    });
  };

  return (
    <View style={[styles.panel, { borderColor: `${schemeColor}35` }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.navy }]}>{t('conversions_title')}</Text>
        <Text style={styles.subtitle}>
          {t('conversions_subtitle', { code: sourceCode })}
        </Text>
      </View>

      {groups.map(group => {
        const targetScheme = SCHEMES.find(s => s.key === group.targetScheme);
        const targetColor = targetScheme?.color ?? schemeColor;
        const isExpanded = expandedGroups.has(group.targetScheme);
        const visibleRows = isExpanded ? group.conversions : group.commonConversions;

        return (
          <View key={group.targetScheme} style={styles.group}>
            <View style={styles.groupHeader}>
              <Text style={[styles.groupLabel, { color: targetColor }]}>
                {group.targetLabel}
              </Text>
              <Text style={styles.groupCount}>
                {t('conversions_count', { count: group.conversions.length })}
              </Text>
            </View>

            {visibleRows.map(row => (
              <ConversionRow
                key={`${row.targetScheme}:${row.targetCode}:${row.scenario ?? ''}:${row.choice ?? ''}`}
                targetCode={row.targetCode}
                targetName={row.targetName}
                cardinality={row.cardinality}
                approximate={row.approximate}
                combination={row.combination}
                scenario={row.scenario}
                choice={row.choice}
                targetAvailable={row.targetAvailable}
                targetColor={targetColor}
                relation={row.relation}
                targetScheme={row.targetScheme}
                lang={lang}
                onPress={() => onOpenConversion(row.targetScheme, row.targetCode)}
                onAdd={onAddConversion ? () => onAddConversion(row.targetScheme, row.targetCode) : undefined}
                t={t}
              />
            ))}

            {group.hiddenCount > 0 ? (
              <TouchableOpacity
                style={styles.moreButton}
                onPress={() => toggleGroup(group.targetScheme)}
                accessibilityRole="button"
                accessibilityLabel={
                  isExpanded
                    ? t('conversions_show_less')
                    : t('conversions_show_more', { count: group.hiddenCount })
                }
              >
                <Text style={[styles.moreButtonText, { color: targetColor }]}>
                  {isExpanded
                    ? t('conversions_show_less')
                    : t('conversions_show_more', { count: group.hiddenCount })}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: radii.lg,
    borderWidth: 1,
    backgroundColor: colors.surfaceRaised,
    padding: spacing.md,
    gap: 12,
  },
  header: {
    gap: 3,
  },
  title: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
  },
  loadingText: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
  },
  group: {
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 10,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  groupCount: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  rowMain: {
    flex: 1,
    gap: 4,
  },
  addBtn: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.surfaceRaised,
  },
  addBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rowDisabled: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
  rowCodes: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  rowCode: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  cardinality: {
    fontSize: 9,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  rowName: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  rowSource: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: '500',
  },
  moreButton: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  moreButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
