import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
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
import { chatItems, type ChatItem, historyRows, latestFollowUps, lookupLabel, withoutPendingTools, needsRetry, turnAnswered } from '../../src/domain/aiTools';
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
import { Sheen } from '../../src/ui/Sheen';
import { LIQUID_EASE, useSquash } from '../../src/ui/liquid';
import {
  pourIn,
  riseIn,
  rowDelete,
  sinkOut,
  stretchIn,
  SWITCH_MS,
  THINK_H,
  usePageDock,
  usePageFade,
  usePageIcons,
  usePageItem,
  useTitleRoll,
  type PageSwitch,
} from '../../src/ui/coachMotion';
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

const ROW_LAYOUT = LinearTransition.easing(LIQUID_EASE).duration(260);

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
let lastSwitchAt = 0;
/** Starts the switch clock. Returns the time it started, or null when the previous switch is still running. */
function runSwitch(sw: PageSwitch, toHistory: boolean): number | null {
  const at = Date.now();
  if (at - lastSwitchAt < SWITCH_MS) return null;
  lastSwitchAt = at;
  sw.open.value = toHistory ? 1 : 0;
  sw.t.value = 0;
  sw.t.value = withTiming(SWITCH_MS, { duration: SWITCH_MS, easing: Easing.linear });
  return at;
}

/** The send arrow shoots up out of the button and comes back from below. */
function runArrow(y: SharedValue<number>, o: SharedValue<number>): void {
  const out = { duration: 260, easing: LIQUID_EASE };
  y.value = withSequence(withTiming(-26, out), withTiming(10, { duration: 0 }), withTiming(0, out));
  o.value = withSequence(withTiming(0, out), withTiming(0, { duration: 0 }), withTiming(1, out));
}

/** A piece of one page that takes part in the chat/history switch. */
function Paged({
  sw, onHistory, rank, inIndex, style, children,
}: { sw: PageSwitch; onHistory: boolean; rank: number; inIndex: number; style?: object; children: React.ReactNode }) {
  const motion = usePageItem(sw, onHistory, rank, inIndex);
  return <Animated.View style={[style, motion]}>{children}</Animated.View>;
}

/** The wait for an answer: a viewfinder frame that locks on, with a mono line naming the current lookup. */
function ThinkingFrame({ label }: { label: string }) {
  const { color } = useTheme();
  // One sheen per lookup: the counter moves when the label does (render-time update, no effect).
  const [seen, setSeen] = useState(label);
  const [lookups, setLookups] = useState(0);
  if (seen !== label) {
    setSeen(label);
    setLookups(lookups + 1);
  }
  return (
    <View style={styles.answerWrap}>
      <CornerBrackets lockOn style={styles.thinkFrame}>
        <Animated.View key={label} entering={riseIn(120)}>
          <Mono style={{ fontSize: 10, color: color.textDim, textTransform: 'uppercase' }}>{label}</Mono>
        </Animated.View>
        <Sheen trigger={lookups} playOnMount delay={lookups === 0 ? 350 : 150} strength={0.5} />
      </CornerBrackets>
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
  // Items that were already there when the chat was opened from history. Everything else is new this session and animates in.
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set());
  const listRef = useRef<FlatList>(null);

  // Chat <-> history clock (see coachMotion.ts). Starts settled on the chat.
  const t = useSharedValue(SWITCH_MS);
  const openSv = useSharedValue(0);
  const sw: PageSwitch = { t, open: openSv };
  const titleChat = useTitleRoll(sw, false);
  const titleHist = useTitleRoll(sw, true);
  const iconsChat = usePageIcons(sw, false);
  const dockChat = usePageDock(sw, false);
  const dockHist = usePageDock(sw, true);
  const backFade = usePageFade(sw, true);
  const squash = useSquash(true);
  const arrowY = useSharedValue(0);
  const arrowO = useSharedValue(1);
  const arrowStyle = useAnimatedStyle(() => ({ opacity: arrowO.value, transform: [{ translateY: arrowY.value }] }));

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
  const lastAnswer = [...items].reverse().find((i) => i.kind === 'assistant');
  const answerIsNew = !!lastAnswer && !known.has(lastAnswer.key);

  const ask = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setDraft('');
    void useCoach.getState().send(db, chatId, t, (id) => setOpen(id));
  };
  const sendDraft = () => {
    if (sendDisabled) return;
    runArrow(arrowY, arrowO);
    ask(draft);
  };

  // Opens a saved chat: what it already holds must not animate as if it had just arrived.
  const openChat = (id: string) => {
    setKnown(new Set(chatItems(chatMessages(db, id)).map((i) => i.key)));
    setOpen(id);
    go(false);
  };

  const go = (toHistory: boolean) => {
    const at = runSwitch(sw, toHistory);
    if (at === null) return;
    setShowHistory(toHistory);
    setConfirmDelete(null);
    if (toHistory) setNow(at);
  };
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    if (!showHistory) return;
    // Android back is the same animated back as the `‹ CHAT` link.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { goRef.current(false); return true; });
    return () => sub.remove();
  }, [showHistory]);

  const rows = historyRows(chats, now);
  const lastItem = items.length - 1;
  const thinking = sending && !turnAnswered(messages);

  return (
    <KeyboardAvoidingView
      style={[styles.page, { paddingTop: insets.top + 16 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ flex: 1 }}>
        {/* Chat */}
        <View style={styles.pane} pointerEvents={showHistory ? 'none' : 'auto'} aria-hidden={showHistory}>
          <View style={styles.topbar}>
            <Animated.View style={[{ flex: 1 }, titleChat]}>
              <ChromeText size={44}>COACH</ChromeText>
            </Animated.View>
            <Animated.View style={[styles.icons, iconsChat]}>
              <Pressable testID="coach-history" accessibilityRole="button" accessibilityLabel="History" onPress={() => go(true)}>
                <Glass style={styles.ib}>
                  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <Path d="M3 3v5h5" />
                    <Path d="M12 7v5l3 2" />
                  </Svg>
                </Glass>
              </Pressable>
              {items.length > 0 ? (
                <Pressable testID="coach-new-chat" accessibilityRole="button" accessibilityLabel="New chat" onPress={() => { setOpen('new'); setKnown(new Set()); setDraft(''); }}>
                  <Glass style={styles.ib}>
                    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={1.8} strokeLinecap="round">
                      <Path d="M12 5v14M5 12h14" />
                    </Svg>
                  </Glass>
                </Pressable>
              ) : null}
            </Animated.View>
          </View>
          <FlatList
            ref={listRef}
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            data={thinking ? withoutPendingTools(items) : items}
            keyExtractor={(i) => i.key}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            contentContainerStyle={[{ paddingVertical: 12 }, items.length === 0 && { flexGrow: 1, justifyContent: 'flex-end' }]}
            ListEmptyComponent={
              <Paged sw={sw} onHistory={false} rank={0} inIndex={0}>
                <View style={styles.empty}>
                  <Animated.View entering={riseIn(0)} exiting={sinkOut(0)}>
                    <Text style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
                      Ask about your training. I can read your workouts, routines and records.
                    </Text>
                  </Animated.View>
                  <View style={styles.stack}>
                    {STARTERS.map((q, i) => (
                      <Animated.View key={q} entering={riseIn(30 * (i + 1))} exiting={sinkOut(i + 1)}>
                        <Pressable accessibilityRole="button" onPress={() => ask(q)} disabled={busy}>
                          <Glass style={styles.chip}>
                            <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.text }}>{q}</Text>
                          </Glass>
                        </Pressable>
                      </Animated.View>
                    ))}
                  </View>
                </View>
              </Paged>
            }
            renderItem={({ item, index }: { item: ChatItem; index: number }) => {
              const fresh = !known.has(item.key);
              let body: React.ReactNode = null;
              if (item.kind === 'user') {
                body = (
                  <Animated.View entering={fresh ? pourIn : undefined} style={styles.userWrap}>
                    <Glass style={styles.userBubble}>
                      <Text style={{ fontFamily: font.ui, fontSize: 14, color: color.text }}>{item.text}</Text>
                    </Glass>
                  </Animated.View>
                );
              } else if (item.kind === 'assistant') {
                body = (
                  <Animated.View entering={fresh ? stretchIn : undefined} style={styles.answerWrap}>
                    <CornerBrackets style={styles.answer}>
                      {item.text.split(/\n{2,}/).map((para, i) => (
                        <Animated.View key={i} entering={fresh ? riseIn(120 + i * 40) : undefined} style={i > 0 ? { marginTop: 8 } : undefined}>
                          <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: color.text }}>{para}</Text>
                        </Animated.View>
                      ))}
                    </CornerBrackets>
                  </Animated.View>
                );
              } else if (item.kind === 'tools') {
                body = (
                  <Animated.View entering={fresh ? riseIn(260) : undefined}>
                    <Mono style={[styles.toolLine, { color: color.textDim }]}>{item.label}</Mono>
                  </Animated.View>
                );
              } else {
                const p = byToolUse.get(item.toolUseId);
                body = p ? <ProposalCard proposal={p} unit={unit} onChanged={reload} /> : null;
              }
              return (
                <Paged sw={sw} onHistory={false} rank={Math.min(lastItem - index + 1, 8)} inIndex={Math.min(index, 5)}>
                  {body}
                </Paged>
              );
            }}
            ListFooterComponent={
              <Paged sw={sw} onHistory={false} rank={0} inIndex={Math.min(items.length, 5)}>
                {/* Follow-ups sit in the footer, under the latest answer and its "checked" line. */}
                {followUps.length > 0 ? (
                  <View style={styles.chips}>
                    {followUps.map((q, i) => (
                      <Animated.View key={q} entering={answerIsNew ? riseIn(320 + i * 30) : undefined}>
                        <Pressable accessibilityRole="button" onPress={() => ask(q)} disabled={busy}>
                          <Glass style={styles.chip}>
                            <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.text }}>{q}</Text>
                          </Glass>
                        </Pressable>
                      </Animated.View>
                    ))}
                  </View>
                ) : null}
                {thinking ? <ThinkingFrame label={lookupLabel(messages)} /> : null}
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
              </Paged>
            }
          />
          <Animated.View style={[{ paddingBottom: tabSpace }, dockChat]}>
            <Glass style={styles.inputWrap}>
              <TextInput
                testID="coach-input"
                value={draft}
                onChangeText={setDraft}
                placeholder="Ask the coach"
                placeholderTextColor={color.textDim}
                multiline
                style={[styles.input, { fontFamily: font.ui, color: color.text }]}
                onSubmitEditing={sendDraft}
                blurOnSubmit
              />
              <Animated.View style={squash.style}>
                <Pressable
                  testID="coach-send"
                  accessibilityRole="button"
                  accessibilityLabel="Send"
                  onPress={sendDraft}
                  onPressIn={sendDisabled ? undefined : squash.onPressIn}
                  disabled={sendDisabled}
                  accessibilityState={{ disabled: sendDisabled }}
                  style={[styles.send, { backgroundColor: metal.body[2], opacity: sendDisabled ? 0.35 : 1 }]}
                >
                  <Metal height={SEND_SIZE} />
                  {/* Wrapped in a View: on web the absolutely positioned Metal would otherwise paint over a bare Svg. */}
                  <Animated.View pointerEvents="none" style={arrowStyle}>
                    <Svg width={20} height={20} viewBox="0 0 24 24">
                      <Path d="M12 19V5 M5.5 11.5L12 5l6.5 6.5" stroke={metal.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </Svg>
                  </Animated.View>
                </Pressable>
              </Animated.View>
            </Glass>
          </Animated.View>
        </View>

        {/* History */}
        <View style={styles.pane} pointerEvents={showHistory ? 'auto' : 'none'} aria-hidden={!showHistory}>
          <Animated.View style={[styles.back, backFade]}>
            <Pressable testID="coach-back" accessibilityRole="button" accessibilityLabel="Back to chat" hitSlop={8} onPress={() => go(false)}>
              <Mono style={{ fontSize: 11, letterSpacing: 0.8, color: color.textDim }}>‹ CHAT</Mono>
            </Pressable>
          </Animated.View>
          <Animated.View style={titleHist}>
            <ChromeText size={44}>HISTORY</ChromeText>
          </Animated.View>
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
            {rows.map((item, i) => {
              const rank = Math.min(rows.length - 1 - i, 8);
              const inIndex = Math.min(i, 5);
              if (item.kind === 'label') {
                return (
                  <Animated.View key={item.key} layout={ROW_LAYOUT} exiting={FadeOut.duration(150)}>
                    <Paged sw={sw} onHistory rank={rank} inIndex={inIndex}>
                      <Mono style={{ fontSize: 10, letterSpacing: 0.5, color: color.textDim, marginTop: 16 }}>{item.label}</Mono>
                    </Paged>
                  </Animated.View>
                );
              }
              const chat = item.chat;
              const current = chat.id === open;
              return (
                <Animated.View key={item.key} layout={ROW_LAYOUT} exiting={rowDelete} style={{ transformOrigin: '0% 50%' }}>
                  <Paged sw={sw} onHistory rank={rank} inIndex={inIndex} style={styles.suggestion}>
                    <Glass style={styles.chatRow}>
                      {/* Two sibling buttons: web does not allow a button inside a button. */}
                      <Pressable accessibilityRole="button" onPress={() => openChat(chat.id)} style={{ flex: 1 }}>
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
                  </Paged>
                </Animated.View>
              );
            })}
          </ScrollView>
          <Animated.View style={[{ paddingBottom: tabSpace }, dockHist]}>
            <GlossButton label="New chat" onPress={() => { setOpen('new'); setKnown(new Set()); go(false); }} testID="coach-new" />
          </Animated.View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' },
  pane: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  panel: { padding: 16, marginTop: 16 },
  body: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', marginTop: 12 },
  back: { alignSelf: 'flex-start', paddingVertical: 4 },
  answerWrap: { marginTop: 16, marginRight: 24, overflow: 'hidden' },
  answer: { padding: 12 },
  thinkFrame: { padding: 12, minHeight: THINK_H, justifyContent: 'center', overflow: 'hidden' },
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
  userWrap: { alignSelf: 'flex-end', maxWidth: '85%', marginTop: 12, transformOrigin: '100% 100%' },
  userBubble: { paddingVertical: 8, paddingHorizontal: 12 },
  toolLine: { fontSize: 10, letterSpacing: 0.5, marginTop: 8, textTransform: 'uppercase' },
  errorRow: { flexDirection: 'row', marginTop: 12 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 12, paddingRight: 6, borderRadius: 24 },
  input: { flex: 1, fontSize: 14, maxHeight: 120, paddingHorizontal: 8, paddingVertical: 6, outlineWidth: 0 },
});
