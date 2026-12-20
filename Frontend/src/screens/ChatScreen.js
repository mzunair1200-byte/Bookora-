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
import { ScreenHeader, IconButton, Notice } from '../components/ui';
import RichText from '../components/RichText';
import SageMark from '../components/SageMark';
import { colors, radius, space, tabular, easeOut } from '../theme';

const WS_UNAUTHORIZED = 4401;          // server close code: bad/expired token, don't retry
const MAX_RETRY_DELAY_MS = 15000;
const MAX_LEN = 2000;                   // the server rejects longer messages
const EASE_OUT = Easing.bezier(...easeOut);
const STARTERS = [
  { icon: 'logo-react', topic: 'React', ask: 'What is a React hook?' },
  { icon: 'server-outline', topic: 'FastAPI', ask: 'Why does FastAPI use type hints?' },
  { icon: 'language-outline', topic: 'Language AI', ask: 'How does a transformer model work?' },
  { icon: 'code-slash-outline', topic: 'JavaScript', ask: 'Explain closures in JavaScript' },
];
// One tap to study the last answer a different way
const STUDY = [
  { icon: 'bulb-outline', label: 'Simpler', ask: 'Explain that more simply.' },
  { icon: 'flask-outline', label: 'Example', ask: 'Give me an example of that.' },
  { icon: 'help-circle-outline', label: 'Quiz me', ask: 'Quiz me on this, one question at a time.' },
];

let nextId = 0;
const newId = () => `${Date.now()}-${nextId++}`;

// Message shapes in the list:
//   { kind: 'user' | 'ai', text, followUps? }   chat bubbles
//   { kind: 'status', text }                    "Searching..." line while the tutor works (replaced as it updates)
//   { kind: 'error', text }                     the tutor failed this turn (with a Retry)
/** "tomorrow at 5:00 AM", in the reader's own time zone. */
function unlockTime(iso) {
  const at = new Date(iso);
  const day = at.toDateString() === new Date().toDateString() ? 'today' : 'tomorrow';
  return `${day} at ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export default function ChatScreen({ navigation }) {
  const { user, logout } = useContext(AuthContext);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [inputHeight, setInputHeight] = useState(44); // composer grows with its text, up to ~5 lines
  const [isConnected, setIsConnected] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [waiting, setWaiting] = useState(false);   // a question is in flight
  const [banner, setBanner] = useState('');
  const [lockedUntil, setLockedUntil] = useState(null); // ISO time; set once today's messages are used up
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
      setLockedUntil(data.locked_until || null);
    } else if (data.type === 'locked') {
      setMessages((prev) => prev.filter((m) => m.kind !== 'status'));
      setLockedUntil(data.until);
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
    if (!clean || !isConnected || locked || waiting || !ws.current) return;
    ws.current.send(clean);
    lastQuestion.current = clean;
    setWaiting(true);
    setMessages((prev) => [...prev, { id: newId(), kind: 'user', text: clean }]);
    if (text === inputText) setInputText('');
  };

  const locked = !!lockedUntil;
  // Unlock on its own if the screen is still open when the limit resets
  useEffect(() => {
    if (!lockedUntil) return undefined;
    const timer = setTimeout(() => setLockedUntil(null), Math.max(0, new Date(lockedUntil) - Date.now()));
    return () => clearTimeout(timer);
  }, [lockedUntil]);

  // Retry a failed turn: drop the error notice and ask the same question again
  const retryLast = () => {
    if (!lastQuestion.current || !isConnected || locked || waiting) return;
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
  const canSend = !!inputText.trim() && isConnected && !waiting && !locked;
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
          <Text style={styles.errorText}>{item.text || 'Sage hit a problem.'}</Text>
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
            {isUser
              ? <Text style={[styles.messageText, styles.userText]} selectable>{item.text}</Text>
              : <RichText text={item.text} />}
          </View>
          {!isUser && (
            <View style={styles.tools}>
              {index === lastAiIndex && !waiting && STUDY.map((s) => (
                <Tool key={s.label} icon={s.icon} label={s.label} onPress={() => sendMessage(s.ask)} disabled={!isConnected || locked} />
              ))}
              {Platform.OS === 'web' && <CopyTool text={item.text} />}
            </View>
          )}
          {showChips && (
            <View style={styles.chipRow}>
              {item.followUps.map((q, i) => (
                <Chip key={q} text={q} delay={i * 40} onPress={() => sendMessage(q)} disabled={!isConnected || locked} />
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
            <Text style={styles.headerTitle} accessibilityRole="header">Bookora Sage</Text>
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
            historyLoaded ? <Welcome name={user?.full_name?.split(' ')[0]} onPick={sendMessage} disabled={!isConnected || locked} /> : null
          }
        />

        <View style={styles.composerWrap}>
          {locked && (
            <Notice icon="lock-closed" style={styles.lock}>
              You’ve reached your message limit. Sage unlocks {unlockTime(lockedUntil)}.
            </Notice>
          )}
          <View style={[styles.composer, locked && styles.composerLocked]}>
            <TextInput
              style={[styles.input, Platform.OS === 'web' && styles.inputWeb, { height: inputHeight }]}
              onContentSizeChange={(e) => setInputHeight(Math.max(44, Math.min(132, Math.ceil(e.nativeEvent.contentSize.height))))}
              numberOfLines={1}
              placeholder={locked ? 'Chat locked' : isConnected ? 'Ask Sage anything…' : 'Connecting…'}
              editable={!locked}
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
  return <SageMark size={size} />;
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

/** Small pill under an answer. */
function Tool({ icon, label, onPress, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed, hovered }) => [styles.tool, (pressed || hovered) && styles.toolActive]}
    >
      <Ionicons name={icon} size={15} color={colors.inkSoft} />
      <Text style={styles.toolText}>{label}</Text>
    </Pressable>
  );
}

function CopyTool({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }).catch(() => {});
  return <Tool icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? 'Copied' : 'Copy'} onPress={copy} />;
}

/** Empty thread: says who Sage is and gives a one-tap starting point for each subject. */
function Welcome({ name, onPick, disabled }) {
  return (
    <View style={styles.welcome}>
      {/* the mark hovers, with a halo that breathes under it */}
      <View style={styles.orbWrap}>
        <MotiView
          from={{ scale: 0.9, opacity: 0.7 }} animate={{ scale: 1.35, opacity: 0 }}
          transition={{ type: 'timing', duration: 2200, loop: true, repeatReverse: false }}
          style={styles.halo}
        />
        <MotiView
          from={{ translateY: 3 }} animate={{ translateY: -5 }}
          transition={{ type: 'timing', duration: 1800, loop: true, repeatReverse: true }}
        >
          <TutorAvatar size={72} />
        </MotiView>
      </View>
      <Text style={styles.welcomeTitle}>{name ? `Hi ${name}, I’m Sage.` : 'Hi, I’m Sage.'}</Text>
      <Text style={styles.welcomeBody}>
        Ask about any chapter or idea. I check my textbooks and the web, then explain it step by step.
      </Text>
      <View style={styles.starters}>
        {STARTERS.map((s, i) => (
          <MotiView
            key={s.topic}
            from={{ opacity: 0, translateY: 14 }} animate={{ opacity: 1, translateY: 0 }}
            transition={{ type: 'timing', duration: 320, easing: EASE_OUT, delay: 150 + i * 80 }}
            style={styles.starterCell}
          >
            <Pressable
              onPress={() => onPick(s.ask)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`Ask: ${s.ask}`}
              style={({ pressed, hovered }) => [styles.starter, (pressed || hovered) && styles.chipHover]}
            >
              <View style={styles.starterTop}>
                <Ionicons name={s.icon} size={16} color={colors.accentDeep} />
                <Text style={styles.starterTopic}>{s.topic}</Text>
              </View>
              <Text style={styles.starterAsk}>{s.ask}</Text>
            </Pressable>
          </MotiView>
        ))}
      </View>
    </View>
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
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: space.xl, width: '100%', maxWidth: 520 },
  starterCell: { flexGrow: 1, flexBasis: 220 },
  starter: { flexGrow: 1, padding: 14, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  starterTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  starterTopic: { fontSize: 13, fontWeight: '800', color: colors.accentDeep },
  starterAsk: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.ink },
  orbWrap: { width: 104, height: 104, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accentSoft },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 10, borderRadius: 16 },
  toolActive: { backgroundColor: '#EBE6DD' },
  toolText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },

  lock: { marginBottom: space.sm },
  composerLocked: { opacity: 0.55 },
  composerWrap: { ...COLUMN, paddingHorizontal: space.lg, paddingBottom: space.lg, paddingTop: space.sm },
  composer: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: colors.card, borderRadius: 26, borderWidth: 1, borderColor: colors.line, paddingLeft: space.lg, padding: 5 },
  input: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.ink, minHeight: 44, maxHeight: 132, paddingTop: 11, paddingBottom: 11 },
  inputWeb: { outlineStyle: 'none' },
  send: { marginLeft: space.sm },
  counter: { alignSelf: 'flex-end', fontSize: 12, color: colors.inkMuted, marginTop: 6, marginRight: space.sm },
});
