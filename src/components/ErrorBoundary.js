import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff } from '../theme/tokens';
import { captureException } from '../lib/errorReporting';

/**
 * Catches render-time exceptions anywhere in the tree so a single bad value can't
 * white-screen the whole app. Shows a friendly recovery screen and reports the
 * error. `resetKey` (if provided) auto-clears the error when it changes.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    captureException(error, { componentStack: info?.componentStack });
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: c('bg'), alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
        <Text style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), textAlign: 'center' }}>This screen stopped working</Text>
        <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', lineHeight: 21, maxWidth: 320 }}>
          What you saved is safe. Try again, and if it happens again, close the app and open it.
        </Text>
        <Pressable
          onPress={() => this.setState({ error: null })}
          accessibilityRole="button"
          style={({ pressed }) => [{ marginTop: 8, minHeight: 48, justifyContent: 'center', paddingHorizontal: 24, borderRadius: 12, backgroundColor: c('primary') }, pressed && { opacity: 0.9 }]}
        >
          <Text style={{ color: c('onPrimary'), fontSize: 15, fontFamily: ff.semi }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}
