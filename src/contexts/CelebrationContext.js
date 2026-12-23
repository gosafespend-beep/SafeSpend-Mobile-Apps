import React, { createContext, useContext, useState, useCallback } from 'react';
import Confetti from '../components/Confetti';
import { useToast } from './ToastContext';
import { haptics } from '../lib/haptics';
import { monthIsTight } from '../lib/mood';

/**
 * App-wide celebration: one call fires confetti, a success haptic and a toast
 * with the mascot jumping on top of it, from anywhere. Reserve it for genuine
 * wins (first transaction, reaching a goal, paying off a debt) so it stays
 * special. In a tight month the same news arrives as a plain message.
 */
const CelebrationContext = createContext({ celebrate: () => {} });

export function CelebrationProvider({ children }) {
  const [trigger, setTrigger] = useState(0);
  const { show } = useToast();

  const celebrate = useCallback((message, opts = {}) => {
    haptics.success();
    if (monthIsTight()) { if (message) show(message, { icon: 'check' }); return; }
    setTrigger((n) => n + 1);
    if (message) show(message, { icon: opts.icon || 'sparkles', mascot: opts.mascot || 'proud' });
  }, [show]);

  return (
    <CelebrationContext.Provider value={{ celebrate }}>
      {children}
      <Confetti trigger={trigger} />
    </CelebrationContext.Provider>
  );
}

export function useCelebration() {
  return useContext(CelebrationContext);
}
