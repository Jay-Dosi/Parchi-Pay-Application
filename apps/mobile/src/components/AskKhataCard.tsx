import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, type KhataQaResult } from '../data/api';
import { colors, gap } from '../theme/tokens';
import { textStyles } from '../theme/typography';
import { speakPrompt } from '../voice/readback';
import { Banner } from './Banner';
import { Button } from './Button';
import { Field } from './Field';
import { Panel } from './Panel';

const SAMPLE_QUESTIONS = [
  'Aaj kitni parchi bani?',
  'Kiski payment pending hai?',
  'Aaj total kitna cash diya?',
  'Is hafte kitni settlement hui?',
];

export function AskKhataCard({
  uiLang,
  speechLang,
}: {
  uiLang: 'hi' | 'en';
  speechLang: 'hi-IN' | 'en-IN';
}) {
  const isHi = uiLang === 'hi';
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<KhataQaResult | null>(null);

  async function runQuestion(qText: string) {
    const q = qText.trim();
    if (!q) return;
    setBusy(true);
    try {
      const res = await api.askKhata(q);
      setResult(res);
      const reply = isHi ? res.answerHi : res.answerEn;
      speakPrompt(reply, speechLang, res.answerEn);
    } catch {
      setResult({
        intent: 'AMBIGUOUS',
        answerHi: 'खाता जांचने में समस्या आई।',
        answerEn: 'Could not query Khata database.',
        needsClarification: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      titleHi={isHi ? 'खाता पूछें (Ask Your Khata)' : 'Ask Your Khata'}
      titleEn={isHi ? 'डेटाबेस से सीधा सटीक जवाब — कोई अनुमान नहीं' : 'Deterministic Khata Q&A + voice read-out'}
    >
      <View style={styles.inputRow}>
        <Field
          containerStyle={styles.flex}
          value={question}
          onChangeText={setQuestion}
          placeholder={isHi ? 'उदा. "Aaj kitni parchi bani?" या "Mohan ka kitna baaki hai?"' : 'Ask about slips, pending payouts, or a farmer'}
        />
        <Button
          title={busy ? '…' : isHi ? 'पूछें' : 'Ask'}
          variant="primary"
          size="sm"
          disabled={busy || !question.trim()}
          onPress={() => void runQuestion(question)}
        />
      </View>

      {result && (
        <Banner variant={result.needsClarification ? 'warn' : 'ok'} style={styles.mt2}>
          <Text style={result.needsClarification ? textStyles.warnText : textStyles.okText}>
            {isHi ? result.answerHi : result.answerEn}
          </Text>
        </Banner>
      )}

      <View style={styles.chips}>
        {SAMPLE_QUESTIONS.map((sq) => (
          <Button
            key={sq}
            title={sq}
            variant="secondary"
            size="sm"
            onPress={() => {
              setQuestion(sq);
              void runQuestion(sq);
            }}
          />
        ))}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g2,
  },
  flex: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  mt2: {
    marginTop: gap.g2,
  },
});
