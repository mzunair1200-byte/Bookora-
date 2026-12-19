import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, FlatList, KeyboardAvoidingView, Platform, SafeAreaView, Pressable,
} from 'react-native';
import { MotiView, AnimatePresence } from 'moti';
import { Easing } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { getWsUrl, getToken } from '../api/client';
import { getItem, setItem, removeItem } from '../api/storage';
import { AuthContext } from '../context/AuthContext';
import { ScreenHeader, IconButton } from '../components/ui';
import { colors, radius, space, tabular, easeOut } from '../theme';

const WS_UNAUTHORIZED = 4401;          // server close code: bad/expired token, don't retry
const MAX_RETRY_DELAY_MS = 15000;
const MAX_LEN = 2000;                   // the server rejects longer messages
const EASE_OUT = Easing.bezier(...easeOut);
const STARTERS = [
  'Explain closures in JavaScript',
  'How does a transformer model work?',
  'Where do I start with Blender?',
];

let nextId = 0;
const newId = () => `${Date.now()}-${nextId++}`;

// Message shapes in the list:
//   { kind: 'user' | 'ai', text, followUps? }   chat bubbles
//   { kind: 'status', text }                    "Searching..." line while the tutor works (replaced as it updates)
//   { kind: 'error', text }                     the tutor failed this turn (with a Retry)
export default function ChatScreen({ navigation }) {
  const { user, logout } = useContext(AuthContext);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [inputHeight, setInputHeight] = useState(44); // composer grows with its text, up to ~5 lines
  const [isConnected, setIsConnected] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [waiting, setWaiting] = useState(false);   // a question is in flight
  const [banner, setBanner] = useState('');
  const ws = useRef(null);
  const retry = useRef({ attempt: 0, timer: null, stopped: false });
  const lastQuestion = useRef('');
  const flatListRef = useRef(null);

  // Thread id is remembered per user so the conversation survives reconnects and app restarts
  const threadKey = `chat_thread_${user?.id}`;
  const expired = banner.startsWith('Your session');

  const handleIncomingMessage = useCallback((data) => {
    if (data.type === 'connection_established') {
      setItem(threadKey, data.thread_id).catch(() => {});
      // Redraw saved history from the server (it is the source of truth)
      setMessages((data.history || []).map((m) => ({ id: newId(), kind: m.role, text: m.text })));
      setHistoryLoaded(true);
      setWaiting(false);
    } else if (data.type === 'status') {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === 'status') return [...prev.slice(0, -1), { ...last, text: data.message }];
        return [...prev, { id: newId(), kind: 'status', text: data.message }];
      });
    } else if (data.type === 'response' || data.type === 'error') {
      setMessages((prev) => {
        const withoutStatus = prev.filter((m) => m.kind !== 'status');
        const msg = data.type === 'error'
          ? { id: newId(), kind: 'error', text: data.message }
          : {
              id: newId(),
              kind: 'ai',
              text: data.educational_response || "I don't have a specific response.",
              followUps: data.suggested_follow_ups || [],
            };
        return [...withoutStatus, msg];
      });
      setWaiting(false);
    }
  }, [threadKey]);

  const connectWebSocket = useCallback(async () => {
    const r = retry.current;
    if (r.stopped) return;
    const token = await getToken();
    const threadId = await getItem(threadKey).catch(() => null);

    const socket = new WebSocket(`${getWsUrl()}/ws/chat`);
    ws.current = socket;

    socket.onopen = () => {
      // First message authenticates. The token isn't put in the URL, so it stays out of server logs.
      socket.send(JSON.stringify({ type: 'auth', token, thread_id: threadId || undefined }));
      setIsConnected(true);
      setBanner('');
      r.attempt = 0;
    };

    socket.onmessage = (e) => {
      try {
        handleIncomingMessage(JSON.parse(e.data));
      } catch (error) {
        console.warn('Unreadable chat message', e.data);
      }
    };

    socket.onerror = () => {}; // onclose always follows and handles it

    socket.onclose = (e) => {
      if (ws.current !== socket) return; // replaced on purpose (new chat / unmount)
      setIsConnected(false);
      setWaiting(false);
      if (r.stopped) return;
      if (e.code === WS_UNAUTHORIZED) {
        r.stopped = true;
        setBanner('Your session expired. Please log in again.');
        return;
      }
      // Reconnect with exponential backoff: 1s, 2s, 4s ... capped at 15s
      const delay = Math.min(1000 * 2 ** r.attempt, MAX_RETRY_DELAY_MS);
      r.attempt += 1;
      setBanner(`Connection lost. Reconnecting in ${Math.round(delay / 1000)}s...`);
      r.timer = setTimeout(connectWebSocket, delay);
    };
  }, [threadKey, handleIncomingMessage]);

  useEffect(() => {
    const r = retry.current;
    r.stopped = false;
    connectWebSocket();
    return () => {
      r.stopped = true;
      clearTimeout(r.timer);
      const s = ws.current;
      ws.current = null;
      if (s) s.close();
    };
  }, [connectWebSocket]);

  const sendMessage = (text = inputText) => {
    const clean = text.trim();
    if (!clean || !isConnected || waiting || !ws.current) return;
    ws.current.send(clean);
    lastQuestion.current = clean;
    setWaiting(true);
    setMessages((prev) => [...prev, { id: newId(), kind: 'user', text: clean }]);
    if (text === inputText) setInputText('');
  };

  // Retry a failed turn: drop the error notice and ask the same question again
  const retryLast = () => {
    if (!lastQuestion.current || !isConnected || waiting) return;
    setMessages((prev) => prev.filter((m) => m.kind !== 'error'));
    ws.current.send(lastQuestion.current);
    setWaiting(true);
  };

  // New chat = forget this thread id; the server starts a fresh thread on reconnect
  const startNewChat = async () => {
    if (waiting) return;
    const old = ws.current;
    ws.current = null;
    clearTimeout(retry.current.timer);
    if (old) old.close();
    await removeItem(threadKey).catch(() => {});
    setMessages([]);
    setHistoryLoaded(false);
    setIsConnected(false);
    connectWebSocket();
  };

  // Web: Enter sends, Shift+Enter adds a line
  const onKeyPress = (e) => {
    if (Platform.OS !== 'web') return;
    const ne = e.nativeEvent || {};
    if (ne.key === 'Enter' && !(ne.shiftKey ?? e.shiftKey)) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Textareas don't report a smaller size when emptied, so snap back to one line after sending
  useEffect(() => { if (!inputText) setInputHeight(44); }, [inputText]);

  const lastAiIndex = messages.map((m) => m.kind).lastIndexOf('ai');
  const canSend = !!inputText.trim() && isConnected && !waiting;
  const state = isConnected ? 'online' : expired ? 'expired' : banner ? 'reconnecting' : 'connecting';
  const STATE_TEXT = { online: waiting ? 'Thinking…' : 'Online', connecting: 'Connecting…', reconnecting: 'Reconnecting…', expired: 'Signed out' };

  const renderMessage = ({ item, index }) => {
    const prevKind = messages[index - 1]?.kind;
    if (item.kind === 'status') return <Thinking text={item.text} />;
    if (item.kind === 'error') {
      return (
        <MotiView
          from={{ opacity: 0, translateY: 6 }} animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 220, easing: EASE_OUT }}
          style={styles.errorRow}
          accessibilityRole="alert"
        >
          <Ionicons name="alert-circle" size={18} color={colors.warning} />
          <Text style={styles.errorText}>{item.text || 'The tutor hit a problem.'}</Text>
          <Pressable onPress={retryLast} disabled={!isConnected || waiting} style={styles.retryBtn} accessibilityRole="button" accessibilityLabel="Retry question">
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </MotiView>
      );
    }

    const isUser = item.kind === 'user';
    const firstOfGroup = prevKind !== item.kind && !(item.kind === 'ai' && prevKind === 'status');
    // Follow-up suggestions only on the latest tutor answer, and only while idle
    const showChips = !isUser && index === lastAiIndex && item.followUps?.length > 0 && !waiting;
    return (
      <MotiView
        from={{ opacity: 0, translateY: 8 }}
        animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', duration: 240, easing: EASE_OUT }}
        style={[styles.msgRow, isUser && styles.msgRowUser, firstOfGroup && { marginTop: space.md }]}
      >
        {!isUser && (firstOfGroup ? <TutorAvatar /> : <View style={styles.avatarSpace} />)}
        <View style={{ flexShrink: 1, alignItems: isUser ? 'flex-end' : 'flex-start' }}>
          <View style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}>
            <Text style={[styles.messageText, isUser ? styles.userText : styles.aiText]} selectable>{item.text}</Text>
          </View>
          {showChips && (
            <View style={styles.chipRow}>
              {item.followUps.map((q, i) => (
                <Chip key={q} text={q} delay={i * 40} onPress={() => sendMessage(q)} disabled={!isConnected} />
              ))}
            </View>
          )}
        </View>
      </MotiView>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        onBack={() => navigation.goBack()}
        maxWidth={760}
        right={<IconButton icon="create-outline" label="New chat" onPress={startNewChat} disabled={waiting || messages.length === 0} />}
      >
        <View style={styles.headerId}>
          <TutorAvatar size={32} />
          <View style={{ marginLeft: 10 }}>
            <Text style={styles.headerTitle} accessibilityRole="header">AI Tutor</Text>
            <View style={styles.stateRow}>
              <View style={[styles.stateDot, { backgroundColor: state === 'online' ? colors.success : colors.warning }]} />
              <Text style={styles.stateText}>{STATE_TEXT[state]}</Text>
            </View>
          </View>
        </View>
      </ScreenHeader>

      <AnimatePresence>
        {!!banner && (
          <MotiView
            key="banner"
            from={{ opacity: 0, translateY: -6 }} animate={{ opacity: 1, translateY: 0 }} exit={{ opacity: 0 }}
            transition={{ type: 'timing', duration: 200, easing: EASE_OUT }}
            style={styles.banner}
            accessibilityRole="alert"
          >
            <Ionicons name={expired ? 'lock-closed' : 'cloud-offline-outline'} size={16} color={colors.warning} />
            <Text style={styles.bannerText}>{banner}</Text>
            {expired && (
              <Pressable onPress={logout} style={styles.bannerBtn} accessibilityRole="button" accessibilityLabel="Log in again">
                <Text style={styles.bannerBtnText}>Log in</Text>
              </Pressable>
            )}
          </MotiView>
        )}
      </AnimatePresence>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={[styles.messageList, messages.length === 0 && styles.messageListEmpty]}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            historyLoaded ? <Welcome name={user?.full_name?.split(' ')[0]} onPick={sendMessage} disabled={!isConnected} /> : null
          }
        />

        <View style={styles.composerWrap}>
          <View style={styles.composer}>
            <TextInput
              style={[styles.input, Platform.OS === 'web' && styles.inputWeb, { height: inputHeight }]}
              onContentSizeChange={(e) => setInputHeight(Math.max(44, Math.min(132, Math.ceil(e.nativeEvent.contentSize.height))))}
              numberOfLines={1}
              placeholder={isConnected ? 'Ask the tutor anything…' : 'Connecting…'}
              placeholderTextColor={colors.inkMuted}
              value={inputText}
              onChangeText={setInputText}
              onKeyPress={onKeyPress}
              onSubmitEditing={Platform.OS === 'web' ? undefined : () => sendMessage()}
              multiline
              maxLength={MAX_LEN}
              accessibilityLabel="Message"
            />
            <IconButton
              icon="arrow-up" tone="ink" size={20} label="Send message"
              onPress={() => sendMessage()} disabled={!canSend}
              style={styles.send}
            />
          </View>
          {inputText.length > MAX_LEN - 200 && (
            <Text style={[styles.counter, tabular]}>{inputText.length} / {MAX_LEN}</Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TutorAvatar({ size = 28 }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Ionicons name="sparkles" size={size * 0.5} color={colors.accent} />
    </View>
  );
}

/** What the tutor is doing right now ("Searching the web..."), with a calm pulse instead of bouncing dots. */
function Thinking({ text }) {
  return (
    <View style={[styles.msgRow, { marginTop: space.md }]} accessibilityLiveRegion="polite">
      <TutorAvatar />
      <View style={[styles.bubble, styles.aiBubble, styles.thinking]}>
        <MotiView
          from={{ opacity: 0.45 }} animate={{ opacity: 1 }}
          transition={{ type: 'timing', duration: 800, loop: true, repeatReverse: true }}
        >
          <Text style={styles.thinkingText}>{text}</Text>
        </MotiView>
      </View>
    </View>
  );
}

function Chip({ text, onPress, disabled, delay = 0 }) {
  return (
    <MotiView
      from={{ opacity: 0, translateY: 4 }} animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 200, easing: EASE_OUT, delay }}
    >
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Ask: ${text}`}
        style={({ pressed, hovered }) => [
          styles.chip, hovered && styles.chipHover,
          { transform: [{ scale: pressed ? 0.97 : 1 }] },
          Platform.OS === 'web' && styles.chipTransition,
        ]}
      >
        <Text style={styles.chipText}>{text}</Text>
        <Ionicons name="arrow-forward" size={14} color={colors.inkSoft} />
      </Pressable>
    </MotiView>
  );
}

/** Empty thread: says what the tutor is for and gives three one-tap starting points. */
function Welcome({ name, onPick, disabled }) {
  return (
    <MotiView
      from={{ opacity: 0, translateY: 10 }} animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 300, easing: EASE_OUT }}
      style={styles.welcome}
    >
      <TutorAvatar size={56} />
      <Text style={styles.welcomeTitle}>{name ? `Hi ${name}, what are you reading?` : 'What are you reading?'}</Text>
      <Text style={styles.welcomeBody}>
        Ask about any chapter or idea. I search your library and the web, then explain it step by step.
      </Text>
      <View style={styles.starters}>
        {STARTERS.map((q, i) => <Chip key={q} text={q} delay={120 + i * 50} onPress={() => onPick(q)} disabled={disabled} />)}
      </View>
    </MotiView>
  );
}

const COLUMN = { width: '100%', maxWidth: 760, alignSelf: 'center' };

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },

  headerId: { flexDirection: 'row', alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  stateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 1 },
  stateDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  stateText: { fontSize: 12, color: colors.inkSoft, fontWeight: '600' },

  banner: { ...COLUMN, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.warningSoft, borderRadius: radius.sm, paddingHorizontal: space.md, minHeight: 44, marginTop: space.xs },
  bannerText: { flex: 1, color: colors.warning, fontSize: 13, fontWeight: '700' },
  bannerBtn: { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.warning, alignItems: 'center', justifyContent: 'center' },
  bannerBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },

  messageList: { ...COLUMN, paddingHorizontal: space.lg, paddingBottom: space.lg, flexGrow: 1, justifyContent: 'flex-end' },
  messageListEmpty: { justifyContent: 'center' }, // welcome sits in the middle, a thread hugs the composer
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 4, gap: 8, maxWidth: '88%' },
  msgRowUser: { alignSelf: 'flex-end', justifyContent: 'flex-end' },
  avatar: { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarSpace: { width: 28 },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20 },
  userBubble: { backgroundColor: colors.ink, borderBottomRightRadius: 6 },
  aiBubble: { backgroundColor: colors.card, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: colors.line },
  messageText: { fontSize: 16, lineHeight: 24 },
  userText: { color: '#fff' },
  aiText: { color: colors.ink },
  thinking: { paddingVertical: 12 },
  thinkingText: { fontSize: 14, color: colors.inkSoft, fontWeight: '600' },

  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: colors.warningSoft, borderRadius: radius.sm, paddingLeft: space.md, paddingRight: 6, minHeight: 44, marginTop: space.md, marginLeft: 36, maxWidth: '88%' },
  errorText: { flexShrink: 1, color: colors.warning, fontSize: 14, fontWeight: '600' },
  retryBtn: { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: colors.ink, fontWeight: '800', fontSize: 13 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  chipHover: { backgroundColor: '#FBF9F6', borderColor: '#D6CFC3' },
  chipTransition: { transitionProperty: 'background-color, border-color, transform', transitionDuration: '150ms', transitionTimingFunction: 'ease-out' },
  chipText: { fontSize: 14, color: colors.ink, fontWeight: '600' },

  welcome: { alignItems: 'center', paddingHorizontal: space.lg, paddingBottom: space.xl },
  welcomeTitle: { fontSize: 24, lineHeight: 29, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, textAlign: 'center', marginTop: space.lg },
  welcomeBody: { fontSize: 15, lineHeight: 22, color: colors.inkSoft, textAlign: 'center', marginTop: space.sm, maxWidth: 380 },
  starters: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: space.xl },

  composerWrap: { ...COLUMN, paddingHorizontal: space.lg, paddingBottom: space.lg, paddingTop: space.sm },
  composer: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: colors.card, borderRadius: 26, borderWidth: 1, borderColor: colors.line, paddingLeft: space.lg, padding: 5 },
  input: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.ink, minHeight: 44, maxHeight: 132, paddingTop: 11, paddingBottom: 11 },
  inputWeb: { outlineStyle: 'none' },
  send: { marginLeft: space.sm },
  counter: { alignSelf: 'flex-end', fontSize: 12, color: colors.inkMuted, marginTop: 6, marginRight: space.sm },
});
