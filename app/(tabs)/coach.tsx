import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCoach } from '../../src/ai/useCoach';
import { ProposalCard } from '../../src/components/ProposalCard';
import { useDb } from '../../src/db/DbProvider';
import {
  chatMessages,
  chatProposals,
  deleteChat,
  listChats,
  type Chat,
  type ChatMessage,
  type StoredProposal,
} from '../../src/db/repos/ai';
import { getSettings } from '../../src/db/repos/settings';
import { chatItems, historyRows, latestFollowUps, needsRetry } from '../../src/domain/aiTools';
import type { Unit } from '../../src/domain/types';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useAccount } from '../../src/sync/useAccount';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { CornerBrackets } from '../../src/ui/CornerBrackets';
import { Metal } from '../../src/ui/Metal';
import { Mono } from '../../src/ui/Mono';
import Svg, { Path } from 'react-native-svg';

const SEND_SIZE = 36;
const STARTERS = ['Plan today', 'How is my week going?', 'Compare to last week'];

/** The AI coach: a chat about your own training, and routine proposals you approve before anything is saved. */
export default function CoachScreen() {
  const status = useAccount((s) => s.status);
  if (status === 'signedIn') return <SignedIn />;
  return <SignedOut loading={status === 'loading'} />;
}

function SignedOut({ loading }: { loading: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  return (
    <View style={[styles.page, { paddingTop: insets.top + 16 }]}>
      <ChromeText size={44}>COACH</ChromeText>
      {loading ? null : (
        <Glass style={styles.panel}>
          <Text style={[styles.body, { fontFamily: font.ui, color: color.textDim }]}>
            The coach reads your training history and answers questions. It needs an account and an internet connection.
          </Text>
          <View style={styles.row}>
            <GlossButton label="Sign in to use the coach" onPress={() => router.push('/sign-in')} testID="coach-sign-in" />
          </View>
        </Glass>
      )}
    </View>
  );
}

function SignedIn() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { color, font, metal } = useTheme();
  const sendingChatId = useCoach((s) => s.sendingChatId);
  const errors = useCoach((s) => s.errors);
  // 'new': a chat that has no messages yet (not saved until the first send). Otherwise a chat id. Lives in component state only.
  const [open, setOpen] = useState<string>('new');
  const [showHistory, setShowHistory] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const [now, setNow] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [proposals, setProposals] = useState<StoredProposal[]>([]);
  const [unit, setUnit] = useState<Unit>('kg');
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);

  const reload = useCallback(() => {
    setUnit(getSettings(db).unit);
    setChats(listChats(db));
    setNow(Date.now());
    if (open && open !== 'new') {
      setMessages(chatMessages(db, open));
      setProposals(chatProposals(db, open));
    } else {
      setMessages([]);
      setProposals([]);
    }
  }, [db, open]);

  useFocusEffect(reload);
  // The store bumps `version` on every saved message. useFocusEffect does not re-run for that, so the reply would stay hidden.
  useEffect(() => useCoach.subscribe((s, prev) => s.version !== prev.version && reload()), [reload]);

  const items = useMemo(() => chatItems(messages), [messages]);
  const byToolUse = useMemo(() => new Map(proposals.map((p) => [p.toolUseId, p])), [proposals]);
  const chatId = open && open !== 'new' ? open : null;
  const sending = sendingChatId !== null && sendingChatId === chatId;
  const busy = sendingChatId !== null;
  const error = chatId ? errors[chatId] : '';
  const sendDisabled = busy || !draft.trim();
  const retry = !busy && !!chatId && needsRetry(messages);

  // Follow-up chips show under the latest answer only, and only while no newer question follows it.
  const followUps = latestFollowUps(items);

  const ask = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setDraft('');
    void useCoach.getState().send(db, chatId, t, (id) => setOpen(id));
  };

  const closeHistory = useCallback(() => { setShowHistory(false); setConfirmDelete(null); }, []);
  useEffect(() => {
    if (!showHistory) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeHistory(); return true; });
    return () => sub.remove();
  }, [showHistory, closeHistory]);

  if (showHistory) {
    const rows = historyRows(chats, now);
    return (
      <View style={[styles.page, { paddingTop: insets.top + 16 }]}>
        <Pressable testID="coach-back" accessibilityRole="button" accessibilityLabel="Back to chat" hitSlop={8} onPress={closeHistory} style={styles.back}>
          <Mono style={{ fontSize: 11, letterSpacing: 0.8, color: color.textDim }}>‹ CHAT</Mono>
        </Pressable>
        <ChromeText size={44}>HISTORY</ChromeText>
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(r) => r.key}
          contentContainerStyle={{ paddingBottom: 12 }}
          renderItem={({ item }) => {
            if (item.kind === 'label') {
              return <Mono style={{ fontSize: 10, letterSpacing: 0.5, color: color.textDim, marginTop: 16 }}>{item.label}</Mono>;
            }
            const chat = item.chat;
            const current = chat.id === open;
            return (
              <View style={styles.suggestion}>
                <Glass style={styles.chatRow}>
                  {/* Two sibling buttons: web does not allow a button inside a button. */}
                  <Pressable accessibilityRole="button" onPress={() => { setOpen(chat.id); closeHistory(); }} style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: font.uiBold, fontSize: 15, color: color.text }}>{chat.title}</Text>
                    <Mono style={{ fontSize: 11, color: color.textDim, marginTop: 4 }}>{current ? 'OPEN' : item.when}</Mono>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => {
                      if (confirmDelete === chat.id) {
                        deleteChat(db, chat.id);
                        setConfirmDelete(null);
                        if (current) setOpen('new');
                        reload();
                      } else setConfirmDelete(chat.id);
                    }}
                  >
                    <Mono style={{ fontSize: 11, color: color.textDim }}>{confirmDelete === chat.id ? 'CONFIRM' : 'DELETE'}</Mono>
                  </Pressable>
                </Glass>
              </View>
            );
          }}
        />
        <View style={{ paddingBottom: tabSpace }}>
          <GlossButton label="New chat" onPress={() => { setOpen('new'); closeHistory(); }} testID="coach-new" />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.page, { paddingTop: insets.top + 16 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.topbar}>
        <ChromeText size={44}>COACH</ChromeText>
        <View style={styles.icons}>
          <Pressable testID="coach-history" accessibilityRole="button" accessibilityLabel="History" onPress={() => setShowHistory(true)}>
            <Glass style={styles.ib}>
              <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <Path d="M3 3v5h5" />
                <Path d="M12 7v5l3 2" />
              </Svg>
            </Glass>
          </Pressable>
          {items.length > 0 ? (
            <Pressable testID="coach-new-chat" accessibilityRole="button" accessibilityLabel="New chat" onPress={() => { setOpen('new'); setDraft(''); }}>
              <Glass style={styles.ib}>
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={1.8} strokeLinecap="round">
                  <Path d="M12 5v14M5 12h14" />
                </Svg>
              </Glass>
            </Pressable>
          ) : null}
        </View>
      </View>
      <FlatList
        ref={listRef}
        style={{ flex: 1 }}
        data={items}
        keyExtractor={(i) => i.key}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={[{ paddingVertical: 12 }, items.length === 0 && { flexGrow: 1, justifyContent: 'flex-end' }]}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
              Ask about your training. I can read your workouts, routines and records.
            </Text>
            <View style={styles.stack}>
              {STARTERS.map((q) => (
                <Pressable key={q} accessibilityRole="button" onPress={() => ask(q)} disabled={busy}>
                  <Glass style={styles.chip}>
                    <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.text }}>{q}</Text>
                  </Glass>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => {
          if (item.kind === 'user') {
            return (
              <Glass style={styles.userBubble}>
                <Text style={{ fontFamily: font.ui, fontSize: 14, color: color.text }}>{item.text}</Text>
              </Glass>
            );
          }
          if (item.kind === 'assistant') {
            return (
              <View>
                <CornerBrackets style={styles.answer}>
                  <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: color.text }}>{item.text}</Text>
                </CornerBrackets>
              </View>
            );
          }
          if (item.kind === 'tools') {
            return <Mono style={[styles.toolLine, { color: color.textDim }]}>{item.label}</Mono>;
          }
          const p = byToolUse.get(item.toolUseId);
          return p ? <ProposalCard proposal={p} unit={unit} onChanged={reload} /> : null;
        }}
        ListFooterComponent={
          <View>
            {/* Follow-ups sit in the footer, under the latest answer and its "checked" line. */}
            {followUps.length > 0 ? (
              <View style={styles.chips}>
                {followUps.map((q) => (
                  <Pressable key={q} accessibilityRole="button" onPress={() => ask(q)} disabled={busy}>
                    <Glass style={styles.chip}>
                      <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.text }}>{q}</Text>
                    </Glass>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {sending ? <Text style={[styles.thinking, { fontFamily: font.ui, color: color.textDim }]}>Thinking…</Text> : null}
            {error ? (
              <View style={styles.errorRow}>
                <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.textDim, flex: 1 }}>{error}</Text>
              </View>
            ) : null}
            {retry ? (
              <View style={styles.row}>
                <GlossButton label="Retry" variant="ghost" onPress={() => chatId && void useCoach.getState().retry(db, chatId)} testID="coach-retry" />
              </View>
            ) : null}
          </View>
        }
      />
      <View style={{ paddingBottom: tabSpace }}>
        <Glass style={styles.inputWrap}>
          <TextInput
            testID="coach-input"
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask the coach"
            placeholderTextColor={color.textDim}
            multiline
            style={[styles.input, { fontFamily: font.ui, color: color.text }]}
            onSubmitEditing={() => ask(draft)}
            blurOnSubmit
          />
          <Pressable
            testID="coach-send"
            accessibilityRole="button"
            accessibilityLabel="Send"
            onPress={() => ask(draft)}
            disabled={sendDisabled}
            accessibilityState={{ disabled: sendDisabled }}
            style={[styles.send, { backgroundColor: metal.body[2], opacity: sendDisabled ? 0.35 : 1 }]}
          >
            <Metal height={SEND_SIZE} />
            {/* Wrapped in a View: on web the absolutely positioned Metal would otherwise paint over a bare Svg. */}
            <View pointerEvents="none">
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path d="M12 19V5 M5.5 11.5L12 5l6.5 6.5" stroke={metal.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </View>
          </Pressable>
        </Glass>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' },
  panel: { padding: 16, marginTop: 16 },
  body: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', marginTop: 12 },
  back: { alignSelf: 'flex-start', paddingVertical: 4 },
  answer: { marginTop: 16, padding: 12, marginRight: 24 },
  chips: { marginTop: 12, gap: 8, flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingVertical: 8, paddingHorizontal: 12 },
  send: { width: SEND_SIZE, height: SEND_SIZE, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  suggestion: { marginTop: 12 },
  topbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  icons: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  ib: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  empty: { gap: 12 },
  hint: { fontSize: 13.5, maxWidth: 260 },
  stack: { gap: 8, alignItems: 'flex-start' },
  chatRow: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  userBubble: { alignSelf: 'flex-end', maxWidth: '85%', paddingVertical: 8, paddingHorizontal: 12, marginTop: 12 },
  toolLine: { fontSize: 10, letterSpacing: 0.5, marginTop: 8, textTransform: 'uppercase' },
  thinking: { fontSize: 12.5, marginTop: 8 },
  errorRow: { flexDirection: 'row', marginTop: 12 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 12, paddingRight: 6, borderRadius: 24 },
  input: { flex: 1, fontSize: 14, maxHeight: 120, paddingHorizontal: 8, paddingVertical: 6, outlineWidth: 0 },
});
