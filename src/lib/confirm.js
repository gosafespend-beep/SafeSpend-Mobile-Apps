import { Alert } from 'react-native';
import { bumpRefresh } from '../contexts/RefreshContext';
import { isNetworkError } from './query';

/** One sentence for a write that failed, without the server's own wording. */
export const failureText = (e) => (isNetworkError(e)
  ? 'You seem to be offline. Try again when you have a connection.'
  : 'Something went wrong on our side. Please try again.');

/**
 * Ask, delete, then refresh every screen. `run` must throw when it fails, so
 * nothing disappears from the screen while it is still saved.
 */
export function confirmDelete({ title, message, action = 'Delete', run, done }) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: action, style: 'destructive', onPress: async () => {
        try {
          await run();
          bumpRefresh();
          if (done) done();
        } catch (e) { Alert.alert('Not deleted', failureText(e)); }
      },
    },
  ]);
}

/** Run a small write from a menu, and say so if it did not work. */
export async function tryWrite(run, title = 'That didn’t save') {
  try { await run(); bumpRefresh(); return true; } catch (e) { Alert.alert(title, failureText(e)); return false; }
}
