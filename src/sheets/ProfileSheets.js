import React, { useEffect, useState } from 'react';
import { FormSheet } from '../components/FormSheet';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { failureText } from '../lib/confirm';
import { MIN_PASSWORD, authErrorText, passwordStrength } from '../lib/authText';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { bumpRefresh } from '../contexts/RefreshContext';

export function ChangePasswordSheet({ open, onClose, onSaved, bottomInset = 0 }) {
  const { updatePassword } = useAuth();
  const { show } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setCurrent(''); setNext(''); setError(''); } }, [open]);

  const save = async () => {
    if (!current) { setError('Enter the password you use now.'); return; }
    if (next.length < MIN_PASSWORD) { setError(`Use at least ${MIN_PASSWORD} characters for the new one.`); return; }
    setSaving(true); setError('');
    const { error: e } = await updatePassword(current, next);
    setSaving(false);
    if (e) { setError(authErrorText(e)); return; }
    if (onSaved) onSaved();
    onClose();
    show('Password changed');
  };

  return (
    <FormSheet free open={open} onClose={onClose} title="Change password" onSave={save} saving={saving} saveLabel="Change password" error={error} bottomInset={bottomInset}>
      <Input label="Your password now" value={current} onChange={setCurrent} secure autoComplete="current-password" />
      {/* No second box: the eye shows what was typed. */}
      <Input label="New password" placeholder={`At least ${MIN_PASSWORD} characters`} value={next} onChange={setNext} secure autoComplete="new-password" textContentType="newPassword" hint={passwordStrength(next)?.label} />
    </FormSheet>
  );
}

export function EditNameSheet({ open, onClose, onSaved, initialName = '', bottomInset = 0 }) {
  const { user } = useAuth();
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setName(initialName); setError(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!name.trim()) { setError('Enter a name.'); return; }
    setSaving(true); setError('');
    const { error: e } = await supabase
      .from('profiles')
      .upsert({ user_id: user.id, display_name: name.trim() }, { onConflict: 'user_id' });
    setSaving(false);
    if (e) { setError(failureText(e)); return; }
    bumpRefresh();
    if (onSaved) onSaved();
    onClose();
  };

  return (
    <FormSheet free open={open} onClose={onClose} title="Your name" onSave={save} saving={saving} error={error} bottomInset={bottomInset}>
      <Input label="Name" placeholder="What should we call you?" value={name} onChange={setName} autoComplete="name" autoCapitalize="words" />
    </FormSheet>
  );
}
