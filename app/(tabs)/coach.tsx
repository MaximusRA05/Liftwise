import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { chatItems, needsRetry } from '../../src/domain/aiTools';
import type { Unit } from '../../src/domain/types';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useAccount } from '../../src/sync/useAccount';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';

const SUGGESTIONS = ['How is my bench trending?', 'Build me a 3-day push/pull/legs', 'What did I skip this month?'];

const dayLabel = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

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
  const { color, font } = useTheme();
  const sendingChatId = useCoach((s) => s.sendingChatId);
  const errors = useCoach((s) => s.errors);
  // null: the chat list. 'new': a chat that has no messages yet. Otherwise a chat id.
  const [open, setOpen] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [proposals, setProposals] = useState<StoredProposal[]>([]);
  const [unit, setUnit] = useState<Unit>('kg');
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);

  const reload = useCallback(() => {
    setUnit(getSettings(db).unit);
    setChats(listChats(db));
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
  const retry = !busy && !!chatId && needsRetry(messages);

  const ask = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setDraft('');
    void useCoach.getState().send(db, chatId, t, (id) => setOpen(id));
  };

  const header = (
    <View>
      <ChromeText size={44}>COACH</ChromeText>
    </View>
  );

  if (open === null) {
    return (
      <View style={[styles.page, { paddingTop: insets.top + 16, paddingBottom: tabSpace }]}>
        <FlatList
          data={chats}
          keyExtractor={(c) => c.id}
          ListHeaderComponent={
            <View>
              {header}
              <View style={styles.row}>
                <GlossButton label="New chat" onPress={() => setOpen('new')} testID="coach-new" />
              </View>
              {chats.length === 0 ? (
                <View style={{ marginTop: 16 }}>
                  <Text style={[styles.body, { fontFamily: font.ui, color: color.textDim }]}>Ask about your training, or have it build a routine.</Text>
                  {SUGGESTIONS.map((s) => (
                    <Pressable key={s} accessibilityRole="button" onPress={() => ask(s)} style={styles.suggestion}>
                      <Glass style={styles.suggestionInner}>
                        <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.text }}>{s}</Text>
                      </Glass>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.suggestion}>
              <Glass style={styles.chatRow}>
                {/* Two sibling buttons: web does not allow a button inside a button. */}
                <Pressable accessibilityRole="button" onPress={() => setOpen(item.id)} style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: font.uiBold, fontSize: 15, color: color.text }}>
                    {item.title}
                  </Text>
                  <Mono style={{ fontSize: 11, color: color.textDim, marginTop: 4 }}>{dayLabel(item.updatedAt)}</Mono>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => {
                    if (confirmDelete === item.id) {
                      deleteChat(db, item.id);
                      setConfirmDelete(null);
                      reload();
                    } else setConfirmDelete(item.id);
                  }}
                >
                  <Mono style={{ fontSize: 11, color: color.textDim }}>{confirmDelete === item.id ? 'CONFIRM' : 'DELETE'}</Mono>
                </Pressable>
              </Glass>
            </View>
          )}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.page, { paddingTop: insets.top + 16 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.topRow}>
        <GlossButton label="Chats" variant="ghost" onPress={() => { setOpen(null); setConfirmDelete(null); }} testID="coach-back" />
      </View>
      <FlatList
        ref={listRef}
        style={{ flex: 1 }}
        data={items}
        keyExtractor={(i) => i.key}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingVertical: 12 }}
        ListEmptyComponent={
          <Text style={[styles.body, { fontFamily: font.ui, color: color.textDim }]}>Ask about your training, or have it build a routine.</Text>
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
            return <Text style={[styles.assistant, { fontFamily: font.ui, color: color.text }]}>{item.text}</Text>;
          }
          if (item.kind === 'tools') {
            return <Mono style={[styles.toolLine, { color: color.textDim }]}>{item.label}</Mono>;
          }
          const p = byToolUse.get(item.toolUseId);
          return p ? <ProposalCard proposal={p} unit={unit} onChanged={reload} /> : null;
        }}
        ListFooterComponent={
          <View>
            {sending ? <Text style={[styles.toolLine, { fontFamily: font.ui, color: color.textDim }]}>Thinking…</Text> : null}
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
          <GlossButton label="Send" onPress={() => ask(draft)} disabled={busy || !draft.trim()} testID="coach-send" />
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
  topRow: { flexDirection: 'row', marginBottom: 4 },
  suggestion: { marginTop: 12 },
  suggestionInner: { padding: 12 },
  chatRow: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  userBubble: { alignSelf: 'flex-end', maxWidth: '85%', paddingVertical: 8, paddingHorizontal: 12, marginTop: 12 },
  assistant: { fontSize: 14, lineHeight: 20, marginTop: 12 },
  toolLine: { fontSize: 11, marginTop: 8 },
  errorRow: { flexDirection: 'row', marginTop: 12 },
  inputWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8 },
  input: { flex: 1, fontSize: 14, maxHeight: 120, paddingHorizontal: 8, paddingVertical: 6 },
});
