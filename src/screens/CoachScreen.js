import React, { useState, useRef, useEffect, useCallback, useSyncExternalStore } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, ActivityIndicator } from 'react-native';
import { KeyboardRoom, useKeyboardHeight } from '../components/KeyboardRoom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, ff, R } from '../theme/tokens';
import { Icon, Button, LinkButton } from '../components';
import { coachChat } from '../lib/coachChat';
import { richLines } from '../lib/richText';
import Mascot from '../components/Mascot';
import { isNetworkError } from '../lib/query';
import { supabase } from '../lib/supabase';
import { track } from '../lib/analytics';
import { haptics } from '../lib/haptics';
import { useSettings } from '../contexts/SettingsContext';
import { useRegion } from '../contexts/RegionContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useDashboardData } from '../hooks/useDashboardData';
import { useGoals } from '../hooks/useGoals';
import { useDebts } from '../hooks/useDebts';
import { buildCoachContext, COACH_SUGGESTIONS } from '../lib/coachContext';

/** Say which of the three it was: no connection, too many questions, or us. */
const failure = (e) => {
  if (isNetworkError(e)) return 'No connection. Your question is still here, so try again when you’re online.';
  if (e?.context?.status === 429) return 'That’s all the questions for now. Try again a little later.';
  return 'The coach couldn’t answer just now. This is on our side. Please try again in a few minutes.';
};

/** An answer with its bold words and lists shown as such. */
function Answer({ text, color }) {
  const base = { fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color };
  return (
    <View accessible accessibilityLabel={richLines(text).map((l) => l.parts.map((p) => p.text).join('')).filter(Boolean).join('. ').replace(/([.!?:])\. /g, '$1 ')}>
      {richLines(text).map((line, i) => {
        if (line.kind === 'gap') return <View key={i} style={{ height: 8 }} />;
        const words = line.parts.map((p, n) => (p.bold ? <Text key={n} style={{ fontFamily: ff.semi }}>{p.text}</Text> : p.text));
        if (line.kind === 'bullet') {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 3 }}>
              <Text style={[base, { color: c('primary'), minWidth: 12 }]}>{line.mark}</Text>
              <Text style={[base, { flexShrink: 1 }]}>{words}</Text>
            </View>
          );
        }
        return <Text key={i} style={[base, line.kind === 'heading' && { fontFamily: ff.semi }]}>{words}</Text>;
      })}
    </View>
  );
}

/** One chat bubble. Coach on the left (surface), user on the right (primary). */
function Bubble({ role, text, soft }) {
  const isUser = role === 'user';
  return (
    <View style={{ flexDirection: 'row', justifyContent: isUser ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
      <View
        style={{
          maxWidth: '86%',
          backgroundColor: isUser ? c('primary') : c('surface'),
          borderWidth: isUser ? 0 : 1,
          borderColor: c('border'),
          borderRadius: 16,
          borderBottomRightRadius: isUser ? 4 : 16,
          borderBottomLeftRadius: isUser ? 16 : 4,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        {isUser
          ? <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('onPrimary') }}>{text}</Text>
          : <Answer text={text} color={soft ? c('fgMuted') : c('fg')} />}
      </View>
    </View>
  );
}

/** The coach comes with a plan. Say what it does before asking for money. */
function CoachLocked({ onUpgrade }) {
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
      <Mascot name="hello" height={150} />
      <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), textAlign: 'center' }}>Ask about your own money</Text>
      <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', maxWidth: 320 }}>“Can I afford this?” “Where did it go?” The coach answers from your numbers. It comes with a plan.</Text>
      <Button size="lg" onPress={onUpgrade} style={{ alignSelf: 'center' }}>See plans</Button>
    </ScrollView>
  );
}

export default function CoachScreen() {
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { country } = useRegion();
  const { isPremium, presentPaywall } = useEntitlement();
  const { data: dash } = useDashboardData();
  const { data: goalData } = useGoals();
  const { ordered: debts } = useDebts();

  const { messages, busy } = useSyncExternalStore(coachChat.subscribe, coachChat.get);
  const typing = useKeyboardHeight() > 0;
  const [input, setInput] = useState('');
  const scrollRef = useRef(null);

  useEffect(() => { track('coach_open'); }, []);

  // Keep the newest message in view as the conversation grows / coach "thinks".
  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const ask = useCallback(async (raw, retryOf = null) => {
    const question = String(raw || '').trim();
    if (!question || busy) return;
    haptics.impact();
    setInput('');
    // Asking again replaces the failed attempt instead of repeating it.
    const answer = coachChat.ask(question, { replacing: retryOf });
    track('coach_message', { len: question.length });
    const context = buildCoachContext(dash, {
      currency: settings.currency,
      country,
      goals: goalData?.goals || [],
      debts: debts || [],
    });
    // Send recent turns so the coach can handle follow-ups ("what about last
    // month?") — bounded to the last 6 messages to keep the request small.
    const history = messages.filter((x) => !x.soft && x.id !== retryOf).slice(-6).map((m) => ({ role: m.role === 'user' ? 'user' : 'coach', text: String(m.text || '').slice(0, 400) }));
    let reply;
    try {
      const { data: res, error } = await supabase.functions.invoke('ai-coach', { body: { question, context, history } });
      if (error) throw error;
      if (res?.answer) reply = { role: 'coach', text: res.answer };
      else if (res?.error === 'premium_required') reply = { role: 'coach', text: 'The coach comes with a plan.', cta: true };
      else reply = { role: 'coach', text: failure(), soft: true, question };
    } catch (e) {
      reply = { role: 'coach', text: failure(e), soft: true, question };
    }
    answer(reply);
  }, [busy, dash, settings.currency, country, goalData, debts, messages]);

  if (!isPremium) return <CoachLocked onUpgrade={() => presentPaywall('coach')} />;

  const empty = messages.length === 0;

  return (
    <KeyboardRoom offset={insets.top + 52}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 8, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={scrollToEnd}
      >
        {empty ? (
          <View style={{ flex: 1, justifyContent: 'center', gap: 14, paddingVertical: 24 }}>
            <View style={{ alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <Mascot name="hello" height={124} />
              <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>What would you like to know?</Text>
            </View>
            {COACH_SUGGESTIONS.map((s) => (
              <Pressable
                key={s}
                onPress={() => ask(s)}
                accessibilityRole="button"
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 16, borderRadius: R.card, borderWidth: 1, borderColor: c('border'), backgroundColor: pressed ? c('surfaceHover') : c('surface') }]}
              >
                <Icon name="messageCircle" size={17} color={c('primary')} />
                <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.reg, color: c('fg') }}>{s}</Text>
                <Icon name="chevronRight" size={15} color={c('fgMuted')} />
              </Pressable>
            ))}
          </View>
        ) : (
          <>
            {!busy ? <View style={{ alignItems: 'center', marginBottom: 14 }}><LinkButton onPress={coachChat.clear} tone={c('fgMuted')}>Start a new chat</LinkButton></View> : null}
            {messages.map((m, i) => (
              <View key={m.id}>
                <Bubble role={m.role} text={m.text} soft={m.soft} />
                {m.cta ? <Button size="sm" onPress={() => presentPaywall('coach')} style={{ alignSelf: 'flex-start', marginBottom: 10 }}>See plans</Button> : null}
                {m.soft && i === messages.length - 1 && !busy ? <Button size="sm" variant="secondary" onPress={() => ask(m.question, messages[i - 1]?.id)} style={{ alignSelf: 'flex-start', marginBottom: 10 }}>Try again</Button> : null}
              </View>
            ))}
            {busy ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <View style={{ backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color={c('primary')} />
                  <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted') }}>Looking at your numbers…</Text>
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Input bar */}
      <View style={{ borderTopWidth: 1, borderTopColor: c('border'), backgroundColor: c('bg'), paddingHorizontal: 12, paddingTop: 10, paddingBottom: typing ? 10 : Math.max(insets.bottom, 10) }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask about your money"
            accessibilityLabel="Your question"
            placeholderTextColor={c('fgMuted')}
            multiline
            style={{ flex: 1, maxHeight: 120, minHeight: 44, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 15, fontFamily: ff.reg, color: c('fg'), backgroundColor: c('input'), borderWidth: 1, borderColor: c('border'), borderRadius: 22 }}
            onSubmitEditing={() => ask(input)}
            returnKeyType="send"
            editable={!busy}
          />
          <Pressable
            onPress={() => ask(input)}
            disabled={busy || !input.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: input.trim() && !busy ? c('primary') : c('surfaceMuted'), alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="chevronUp" size={20} color={input.trim() && !busy ? c('onPrimary') : c('fgMuted')} stroke={2.4} />
          </Pressable>
        </View>
        <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', marginTop: 8 }}>
          Answers can be wrong, and are not financial advice. Your question and a summary of your numbers go to an AI service.
        </Text>
      </View>
    </KeyboardRoom>
  );
}
