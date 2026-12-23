import React, { useState } from 'react';
import { Text } from 'react-native';
import { FormSheet } from '../components/FormSheet';
import CurrencyList from '../components/CurrencyList';
import { c, ff } from '../theme/tokens';
import { failureText } from '../lib/confirm';
import { useSettings } from '../contexts/SettingsContext';
import { bumpRefresh } from '../contexts/RefreshContext';

/**
 * The currency totals are shown in. Every row keeps its OWN currency and is
 * converted when read, so changing this must never rewrite stored amounts.
 */
export default function CurrencySheet({ open, onClose, bottomInset = 0 }) {
  const { settings, updateSetting } = useSettings();
  const [error, setError] = useState('');

  const pick = async (code) => {
    setError('');
    const res = await updateSetting({ currency: code });
    if (res?.error) { setError(failureText(res.error)); return; }
    bumpRefresh();
    onClose();
  };

  return (
    <FormSheet free open={open} onClose={onClose} title="Currency" error={error} bottomInset={bottomInset}>
      <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>Totals are shown in this currency. Your accounts keep their own, and nothing you entered changes.</Text>
      <CurrencyList value={settings.currency} onChange={pick} />
    </FormSheet>
  );
}
