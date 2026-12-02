import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Head from 'expo-router/head';
import { DATASET_METADATA_GENERATED_AT, DATASET_SOURCES, formatDateLabel } from './services/sourceMetadata';
import { GITHUB_REPO_URL, openExternalUrl } from './services/projectLinks';
import { isRTL as checkRTL } from './services/rtl';
import SiteChrome from './components/SiteChrome';
import { colors, radii, shadows } from './constants/theme';

export default function AboutScreen() {
  const { t, i18n } = useTranslation();
  const isRTL = checkRTL(i18n.language);
  const directionalText = isRTL ? styles.textRight : styles.textLeft;

  return (
    <SafeAreaView style={styles.safeArea}>
      <Head>
        <title>About — MedCode Clinical</title>
      </Head>
      <SiteChrome maxWidth={900}>
        <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
          <Text style={[styles.title, directionalText]}>{t('about_title')}</Text>
          <Text style={[styles.subtitle, directionalText]}>{t('about_subtitle')}</Text>

          <Text style={[styles.body, directionalText]}>{t('about_body')}</Text>
          <Text style={[styles.warning, directionalText]}>{t('footer_phi_warning')}</Text>

          {Platform.OS === 'web' ? (
            <TouchableOpacity
              style={[styles.githubLink, isRTL && styles.githubLinkRtl]}
              onPress={() => openExternalUrl(GITHUB_REPO_URL)}
            >
              <Text style={styles.githubLinkText}>{t('about_github_link')} →</Text>
            </TouchableOpacity>
          ) : null}

          <Text style={[styles.sectionTitle, directionalText]}>{t('about_dataset_heading')}</Text>
          <Text style={[styles.body, directionalText]}>{t('footer_updated', { date: formatDateLabel(DATASET_METADATA_GENERATED_AT) })}</Text>

          <Text style={[styles.sectionTitle, directionalText]}>{t('about_sources_heading')}</Text>
          {DATASET_SOURCES.map(source => (
            <View key={source.dataset} style={styles.sourceCard}>
              <Text style={[styles.sourceName, directionalText]}>{source.dataset.toUpperCase()} · {source.provider}</Text>
              <Text style={[styles.sourceMeta, directionalText]}>Version: {source.dataset_version ?? 'n/a'}</Text>
              <Text style={[styles.sourceMeta, directionalText]}>Source revision: {source.source_revision ?? 'n/a'}</Text>
              <Text style={[styles.sourceMeta, directionalText]}>Last updated: {formatDateLabel(source.last_updated_utc ?? source.retrieved_at_utc)}</Text>
              <Text style={[styles.sourceMeta, directionalText]}>Records: {source.record_count ?? 0}</Text>
              {source.coverage ? (
                <Text style={[styles.sourceMeta, directionalText]}>Coverage: {source.coverage}</Text>
              ) : null}
              <Text style={[styles.sourceMeta, directionalText]}>Attribution: {source.attribution_text ?? 'See source terms'}</Text>
              <Text style={[styles.sourceMeta, directionalText]}>License: {source.license_text ?? 'See source terms'}</Text>
              {source.url ? <Text style={[styles.sourceUrl, directionalText]}>{source.url}</Text> : null}
            </View>
          ))}
        </ScrollView>
      </SiteChrome>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.pageBg },
  page: { padding: 20, gap: 12, paddingBottom: 32 },
  title: { fontSize: 26, fontWeight: '700', color: colors.navy },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginBottom: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.navy, marginTop: 8 },
  body: { fontSize: 13, color: colors.textSecondary, lineHeight: 20 },
  warning: { fontSize: 13, color: colors.danger, fontWeight: '600' },
  githubLink: {
    alignSelf: 'flex-start',
    backgroundColor: colors.tealLight,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
  },
  githubLinkRtl: {
    alignSelf: 'flex-end',
  },
  textLeft: {
    textAlign: 'left',
  },
  textRight: {
    textAlign: 'right',
  },
  githubLinkText: { fontSize: 13, fontWeight: '700', color: colors.tealDark },
  sourceCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 14,
    gap: 4,
    ...shadows.card,
  },
  sourceName: { fontSize: 13, fontWeight: '700', color: colors.navy },
  sourceMeta: { fontSize: 12, color: colors.textSecondary },
  sourceUrl: { fontSize: 11, color: colors.teal },
});
