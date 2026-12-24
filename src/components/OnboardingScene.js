import React from 'react';
import { View } from 'react-native';
import Mascot from './Mascot';

/** The mascot, per onboarding screen: one scene per question. */
const ART = {
  currency: 'globe',
  account: 'wallet',
  pay: 'payslip',
  bill: 'receipt',
  'first-expense': 'coffee',
  // 'reveal' is absent on purpose: it resolves through STATE below.
};

/**
 * The reveal, which is the one screen whose mood depends on the answer.
 *
 * Cheering at someone who has just been told they cannot cover the month is the
 * exact failure this set exists to prevent. `steady` neither celebrates nor
 * panics: it is curled up round the coin, so it cannot be taken for `caution`
 * at a glance.
 */
const STATE = { safe: 'safe', caution: 'caution', steady: 'steady' };

export default function OnboardingScene({ stepId, variant = 'safe', height = 172 }) {
  const reveal = stepId === 'reveal';
  const name = reveal ? STATE[variant] || STATE.safe : ART[stepId];
  if (!name) return null;
  return <View style={{ alignItems: 'center' }}><Mascot name={name} win={reveal && name === 'safe'} height={height} /></View>;
}
