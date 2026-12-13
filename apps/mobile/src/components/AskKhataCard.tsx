import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MicIcon } from './Icons';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { api, type KhataQaResult } from '../data/api';
import { colors, fonts, gap } from '../theme/tokens';
import { textStyles } from '../theme/typography';
import { speakPrompt } from '../voice/readback';
import { Banner } from './Banner';
import { Button } from './Button';
import { Field } from './Field';
import { Panel } from './Panel';

const SAMPLE_QUESTIONS_HI = [
  'आज कितनी परची बनी?',
  'किसकी payment pending है?',
  'आज कुल कितना cash दिया?',
  'सबसे ज़्यादा बकी किसकी है?',
];

const SAMPLE_QUESTIONS_EN = [
  'Aaj kitni parchi bani?',
  'Kiski payment pending hai?',
  'Aaj total kitna cash diya?',
  'Sabse zyada baki kiska hai?',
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
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<KhataQaResult | null>(null);
  const listeningRef = useRef(false);

  useEffect(() => {
    void api.rebuildKhataIndex().catch(() => {});
  }, []);

  async function runQuestion(qText: string) {
    const q = qText.trim();
    if (!q) return;
    setBusy(true);
    try {
      const res = await api.askKhata(q);
      setResult(res);
      const spokenText = speechLang === 'hi-IN' ? res.answerHi : res.answerEn;
      speakPrompt(spokenText, speechLang, res.answerEn);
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

  useSpeechRecognitionEvent('result', (event) => {
    if (!listeningRef.current) return;
    const transcript = event.results[0]?.transcript ?? '';
    if (event.isFinal && transcript.trim()) {
      listeningRef.current = false;
      setListening(false);
      setQuestion(transcript.trim());
      void runQuestion(transcript.trim());
    }
  });

  useSpeechRecognitionEvent('end', () => {
    if (listeningRef.current) {
      listeningRef.current = false;
      setListening(false);
    }
  });

  useSpeechRecognitionEvent('error', () => {
    listeningRef.current = false;
    setListening(false);
  });

  async function startVoice() {
    if (listening) {
      ExpoSpeechRecognitionModule.stop();
      listeningRef.current = false;
      setListening(false);
      return;
    }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) return;
    listeningRef.current = true;
    setListening(true);
    ExpoSpeechRecognitionModule.start({
      lang: speechLang,
      interimResults: false,
      continuous: false,
    });
  }

  return (
    <Panel
      titleHi={isHi ? 'खाता पूछें (Ask Your Khata)' : 'Ask Your Khata'}
      titleEn={isHi ? 'AI + डेटाबेस से सटीक जवाब' : 'AI-powered Khata Q&A + voice read-out'}
    >
      <View style={styles.inputRow}>
        <Field
          containerStyle={styles.flex}
          value={question}
          onChangeText={setQuestion}
          placeholder={
            listening
              ? isHi ? 'सुन रहा है...' : 'Listening...'
              : isHi ? 'उदा. "Aaj kitni parchi bani?" या "Mohan ka kitna baaki hai?"' : 'Ask about slips, pending payouts, or a farmer'
          }
          onSubmitEditing={() => { if (question.trim()) void runQuestion(question); }}
        />
        {question.length > 0 && (
          <Pressable
            onPress={() => { setQuestion(''); setResult(null); }}
            style={styles.clearBtn}
            accessibilityLabel={isHi ? 'मिटाएं' : 'Clear'}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
          >
            <Text style={styles.clearBtnText}>{'x'}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => {
            if (listening) {
              void startVoice();
            } else if (question.trim()) {
              void runQuestion(question);
            } else {
              void startVoice();
            }
          }}
          style={[styles.micBtn, listening && styles.micBtnActive, busy && styles.micBtnBusy]}
          accessibilityLabel={listening ? 'Stop listening' : question.trim() ? (isHi ? 'पूछें' : 'Ask') : (isHi ? 'आवाज़ से पूछें' : 'Ask by voice')}
        >
          {busy ? (
            <Text style={[textStyles.labelEn, styles.micIcon]}>{'…'}</Text>
          ) : listening ? (
            <Text style={[textStyles.labelEn, styles.micIcon, styles.micIconActive]}>{'[]'}</Text>
          ) : question.trim() ? (
            <Text style={[textStyles.labelEn, styles.micIcon]}>{'→'}</Text>
          ) : (
            <MicIcon size={18} color={colors.ink} />
          )}
        </Pressable>
      </View>

      {result && (
        <Banner variant={result.needsClarification ? 'warn' : 'ok'} style={styles.mt2}>
          <Text style={result.needsClarification ? textStyles.warnText : textStyles.okText}>
            {isHi ? result.answerHi : result.answerEn}
          </Text>
          {result.source === 'gemini' && (
            <Text style={[textStyles.small, styles.sourceTag]}>
              {'-- AI'}
            </Text>
          )}
        </Banner>
      )}

      <View style={styles.chips}>
        {(isHi ? SAMPLE_QUESTIONS_HI : SAMPLE_QUESTIONS_EN).map((sq) => (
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
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink2,
  },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnActive: {
    backgroundColor: colors.stamp,
    borderColor: colors.stampHover,
  },
  micBtnBusy: {
    opacity: 0.6,
  },
  micIcon: {
    fontSize: 18,
    color: colors.ink,
  },
  micIconActive: {
    color: colors.sheet,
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
  sourceTag: {
    marginTop: 4,
    color: colors.ink3,
    fontSize: 11,
  },
});
