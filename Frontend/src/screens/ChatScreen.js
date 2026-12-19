import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ActivityIndicator
} from 'react-native';
import { getWsUrl, getToken } from '../api/client';
import { getItem, setItem } from '../api/storage';
import { AuthContext } from '../context/AuthContext';

const WS_UNAUTHORIZED = 4401;          // server close code: bad/expired token, don't retry
const MAX_RETRY_DELAY_MS = 15000;
const GREETING = 'Hi! I am your AI Tutor. How can I help you today?';

let nextId = 0;
const newId = () => `${Date.now()}-${nextId++}`;

// Message shapes in the list:
//   { kind: 'user' | 'ai', text, followUps? }   chat bubbles
//   { kind: 'status', text }                    "Searching..." spinner line (replaced as it updates)
//   { kind: 'error', text }                     red notice
export default function ChatScreen({ navigation }) {
  const { user, logout } = useContext(AuthContext);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [waiting, setWaiting] = useState(false);   // a question is in flight
  const [banner, setBanner] = useState('');
  const ws = useRef(null);
  const retry = useRef({ attempt: 0, timer: null, stopped: false });
  const flatListRef = useRef(null);

  // Thread id is remembered per user so the conversation survives reconnects and app restarts
  const threadKey = `chat_thread_${user?.id}`;

  const handleIncomingMessage = useCallback((data) => {
    if (data.type === 'connection_established') {
      setItem(threadKey, data.thread_id).catch(() => {});
      // Redraw saved history from the server (it is the source of truth)
      const history = (data.history || []).map((m) => ({ id: newId(), kind: m.role, text: m.text }));
      setMessages(history.length ? history : [{ id: newId(), kind: 'ai', text: GREETING }]);
      setWaiting(false);
    } else if (data.type === 'status') {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === 'status') {
          return [...prev.slice(0, -1), { ...last, text: data.message }];
        }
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
        console.error('Error parsing message', error, e.data);
      }
    };

    socket.onerror = () => {}; // onclose always follows and handles it

    socket.onclose = (e) => {
      setIsConnected(false);
      setWaiting(false);
      if (r.stopped || ws.current !== socket) return;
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
      if (ws.current) ws.current.close();
    };
  }, [connectWebSocket]);

  const sendMessage = (text = inputText) => {
    const clean = text.trim();
    if (!clean || !isConnected || waiting || !ws.current) return;
    ws.current.send(clean);
    setWaiting(true);
    setMessages((prev) => [...prev, { id: newId(), kind: 'user', text: clean }]);
    if (text === inputText) setInputText('');
  };

  const lastAiIndex = messages.map((m) => m.kind).lastIndexOf('ai');

  const renderMessage = ({ item, index }) => {
    if (item.kind === 'status') {
      return (
        <View style={styles.statusContainer}>
          <ActivityIndicator size="small" color="#4f46e5" />
          <Text style={styles.statusText}>{item.text}</Text>
        </View>
      );
    }
    if (item.kind === 'error') {
      return (
        <View style={styles.errorBubble}>
          <Text style={styles.errorText}>{item.text}</Text>
        </View>
      );
    }

    const isUser = item.kind === 'user';
    // Follow-up suggestions only on the latest tutor answer, and only while idle
    const showChips = !isUser && index === lastAiIndex && item.followUps?.length > 0 && !waiting;
    return (
      <View>
        <View style={[styles.messageBubble, isUser ? styles.userBubble : styles.aiBubble]}>
          <Text style={[styles.messageText, isUser ? styles.userText : styles.aiText]}>
            {item.text}
          </Text>
        </View>
        {showChips && (
          <View style={styles.chipRow}>
            {item.followUps.map((q) => (
              <TouchableOpacity
                key={q}
                style={styles.chip}
                onPress={() => sendMessage(q)}
                disabled={!isConnected}
                accessibilityRole="button"
                accessibilityLabel={`Ask: ${q}`}
              >
                <Text style={styles.chipText}>{q}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  const canSend = !!inputText.trim() && isConnected && !waiting;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>AI Tutor</Text>
          <View style={[styles.connectionDot, { backgroundColor: isConnected ? '#10b981' : '#ef4444' }]} />
        </View>
      </View>

      {!!banner && (
        <TouchableOpacity
          style={styles.banner}
          disabled={!banner.startsWith('Your session')}
          onPress={logout}
        >
          <Text style={styles.bannerText}>{banner}</Text>
        </TouchableOpacity>
      )}

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.messageList}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
        />

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder={isConnected ? 'Type your message...' : 'Connecting...'}
            placeholderTextColor="#9ca3af"
            value={inputText}
            onChangeText={setInputText}
            onSubmitEditing={() => sendMessage()}
            maxLength={2000}
          />
          <TouchableOpacity
            style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
            onPress={() => sendMessage()}
            disabled={!canSend}
            accessibilityLabel="Send message"
          >
            <Text style={styles.sendButtonText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  backButton: {
    paddingRight: 16,
  },
  backButtonText: {
    color: '#4f46e5',
    fontSize: 16,
    fontWeight: '600',
  },
  headerTitleContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingRight: 48, // Balance the back button
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#111827',
    marginRight: 8,
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  keyboardView: {
    flex: 1,
  },
  messageList: {
    padding: 16,
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  messageBubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 20,
    marginBottom: 12,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#4f46e5',
    borderBottomRightRadius: 4,
  },
  aiBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderBottomLeftRadius: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 24,
  },
  userText: {
    color: '#fff',
  },
  aiText: {
    color: '#374151',
  },
  statusContainer: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    marginBottom: 12,
  },
  statusText: {
    fontSize: 12,
    color: '#6b7280',
    marginLeft: 8,
    fontStyle: 'italic',
  },
  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  input: {
    flex: 1,
    backgroundColor: '#f3f4f6',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    color: '#1f2937',
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: '#4f46e5',
    borderRadius: 24,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sendButtonDisabled: {
    backgroundColor: '#9ca3af',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: -4,
    marginBottom: 12,
    maxWidth: '90%',
  },
  chip: {
    backgroundColor: '#eef2ff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
    marginBottom: 8,
  },
  chipText: {
    color: '#4338ca',
    fontSize: 14,
  },
  errorBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
    maxWidth: '85%',
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 14,
  },
  banner: {
    backgroundColor: '#fffbeb',
    borderBottomWidth: 1,
    borderBottomColor: '#fde68a',
    paddingVertical: 6,
    paddingHorizontal: 16,
  },
  bannerText: {
    color: '#92400e',
    fontSize: 13,
    textAlign: 'center',
  },
  sendButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
});
