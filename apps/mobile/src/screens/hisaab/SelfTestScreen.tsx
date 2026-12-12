import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as SQLite from 'expo-sqlite';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { RuledRow } from '../../components/RuledTable';
import { ExpoSqliteAdapter } from '../../data/adapters/ExpoSqliteAdapter';
import { getAndroidDict } from '../../i18n';
import type { HisaabStackParamList } from '../../navigation/types';
import { runSelfTests, type SelfTestReport } from '../../selfTest';
import { useAppState } from '../../state/AppStateContext';
import { colors, gap } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

export function SelfTestScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<HisaabStackParamList, 'SelfTest'>>();
  const { boot } = useAppState();
  const adict = getAndroidDict(boot.settings.uiLang);
  const [report, setReport] = useState<SelfTestReport | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      navigation.navigate('HisaabMain');
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  const execute = useCallback(async () => {
    setRunning(true);
    const tempDbName = 'parchi_selftest_tmp.db';
    try {
      const res = await runSelfTests(async () => {
        await SQLite.deleteDatabaseAsync(tempDbName).catch(() => {});
        const tmpDb = await SQLite.openDatabaseAsync(tempDbName);
        const adapter = new ExpoSqliteAdapter(tmpDb);
        await adapter.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
        return adapter;
      });
      setReport(res);
    } finally {
      await SQLite.deleteDatabaseAsync(tempDbName).catch(() => {});
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    void execute();
  }, [execute]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
      <Panel
        titleHi={adict.selfTestTitle}
        titleEn={adict.selfTestSub}
        right={
          <Button
            title={running ? adict.selfTestRunning : adict.selfTestRun}
            variant="primary"
            size="sm"
            disabled={running}
            onPress={() => void execute()}
          />
        }
      >
        {report && (
          <Banner variant={report.failed === 0 ? 'ok' : 'stamp'} style={styles.summaryBanner}>
            <Text style={report.failed === 0 ? textStyles.okText : textStyles.stampText}>
              {report.failed === 0 ? adict.selfTestPassed : adict.selfTestFailed} —{' '}
              {report.passed}/{report.passed + report.failed} PASS
            </Text>
          </Banner>
        )}

        {report?.items.map((item, idx) => (
          <RuledRow key={`${item.category}_${idx}`}>
            <View style={styles.nameCol}>
              <Text style={textStyles.bodyBold}>{item.name}</Text>
              <Text style={textStyles.mono}>{item.detail}</Text>
            </View>
            <View style={styles.badgeCol}>
              <Text style={item.pass ? textStyles.okText : textStyles.stampText}>
                {item.pass ? 'PASS' : 'FAIL'}
              </Text>
            </View>
          </RuledRow>
        ))}
      </Panel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  screenContent: {
    padding: gap.g3,
    paddingBottom: gap.g6,
  },
  summaryBanner: {
    marginBottom: gap.g3,
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
  },
  badgeCol: {
    width: 56,
    alignItems: 'flex-end',
  },
});
