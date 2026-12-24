import { Alert } from 'react-native';
import { bumpRefresh } from '../contexts/RefreshContext';
import { isNetworkError } from './query';
import { hide, unhide } from './gone';

/** One sentence for a write that failed, without the server's own wording. */
export const failureText = (e) => (isNetworkError(e)
  ? 'You seem to be offline. Try again when you have a connection.'
  : 'Something went wrong on our side. Please try again.');

/**
 * Ask, delete, then refresh every screen. With an `id`, the row leaves the lists
 * on the tap and comes back if `run` throws, which it must do when it fails.
 */
export function confirmDelete({ id, title, message, action = 'Delete', run, done }) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: action, style: 'destructive', onPress: async () => {
        let failed = false;
        // Close its own page first, or that page says "this is gone" on the way out.
        if (id && done) { done(); setTimeout(() => { if (!failed) hide(id); }, 300); } else if (id) hide(id);
        try {
          await run();
          bumpRefresh();
          if (!id && done) done();
        } catch (e) { failed = true; if (id) unhide(id); Alert.alert('Not deleted', failureText(e)); }
      },
    },
  ]);
}

/** Run a small write from a menu, and say so if it did not work. */
export async function tryWrite(run, title = 'That didn’t save') {
  try { await run(); bumpRefresh(); return true; } catch (e) { Alert.alert(title, failureText(e)); return false; }
}
