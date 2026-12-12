import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';
import { colors } from '../theme/tokens';

interface ListeningWaveProps {
  /** Normalized mic volume 0..100 */
  level: number;
  active?: boolean;
}

const BAR_COUNT = 22;
const BAR_STAGGER_MS = 55;
const BAR_HALF_CYCLE_MS = 320;
const BAR_PEAKS = Array.from({ length: BAR_COUNT }, (_, i) => {
  // Smooth arch envelope + alternating micro-peaks so the wave reads tallest near center
  const norm = i / (BAR_COUNT - 1);
  const arch = Math.sin(norm * Math.PI);
  const ripple = i % 2 === 0 ? 0.12 : 0;
  return Number((0.42 + arch * 0.46 + ripple).toFixed(2));
});

/**
 * Full-width phase-staggered wave-worm indicator driven by live mic volume
 * using React Native's native-driver transform pipeline.
 */
export function ListeningWave({ level, active = true }: ListeningWaveProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const levelScale = useRef(new Animated.Value(0.68)).current;
  const barWaves = useMemo(
    () =>
      Array.from({ length: BAR_COUNT }, (_, idx) => {
        const seed = 0.4 + ((idx % 5) / 4) * 0.45;
        return new Animated.Value(seed);
      }),
    [],
  );

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Track mic loudness smoothly without collapsing bars into dots at idle volume
  useEffect(() => {
    const clamped = Math.max(0, Math.min(100, level));
    const target = active ? 0.64 + (clamped / 100) * 0.36 : 0.4;
    const anim = Animated.timing(levelScale, {
      toValue: target,
      duration: 90,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [active, level, levelScale]);

  // Continuous sine-like traveling wave across all bars (no flat pause inside loop)
  useEffect(() => {
    if (!active || reduceMotion) {
      barWaves.forEach((v, i) => v.setValue(0.45 + (BAR_PEAKS[i] ?? 0.75) * 0.4));
      return undefined;
    }

    const activeLoops: Animated.CompositeAnimation[] = [];
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    barWaves.forEach((val, idx) => {
      const peak = BAR_PEAKS[idx] ?? 0.88;
      const startLoop = () => {
        const loop = Animated.loop(
          Animated.sequence([
            Animated.timing(val, {
              toValue: peak,
              duration: BAR_HALF_CYCLE_MS,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(val, {
              toValue: 0.34,
              duration: BAR_HALF_CYCLE_MS,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
        );
        activeLoops.push(loop);
        loop.start();
      };

      if (idx === 0) {
        startLoop();
      } else {
        timers.push(setTimeout(startLoop, idx * BAR_STAGGER_MS));
      }
    });

    return () => {
      timers.forEach((t) => clearTimeout(t));
      activeLoops.forEach((l) => l.stop());
    };
  }, [active, barWaves, reduceMotion]);

  return (
    <Animated.View
      accessibilityLabel="Voice waveform"
      style={[styles.track, { transform: [{ scaleY: levelScale }] }]}
    >
      {barWaves.map((wave, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.bar,
            idx % 2 === 1 && styles.barAlt,
            { transform: [{ scaleY: wave }] },
          ]}
        />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 28,
  },
  bar: {
    width: 4,
    height: 28,
    borderRadius: 2,
    backgroundColor: colors.ok,
  },
  barAlt: {
    backgroundColor: colors.ink2,
  },
});
