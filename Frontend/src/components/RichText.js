// The small part of Markdown a tutor answer uses: code blocks, headings, lists, **bold** and `code`.
// Anything else is shown as written.
import React from 'react';
import { View, Text, ScrollView, StyleSheet, Platform } from 'react-native';
import { colors, radius } from '../theme';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'Consolas, Menlo, monospace' });

const inline = (text) => text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
  if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <Text key={i} style={styles.bold}>{part.slice(2, -2)}</Text>;
  if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <Text key={i} style={styles.code}>{part.slice(1, -1)}</Text>;
  return part;
});

function Line({ line }) {
  if (!line.trim()) return <View style={styles.gap} />;
  const heading = line.match(/^#{1,4}\s+(.*)/);
  if (heading) return <Text style={[styles.text, styles.heading]} selectable>{inline(heading[1])}</Text>;
  const item = line.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)/);
  if (item) {
    return (
      <View style={styles.item}>
        <Text style={[styles.text, styles.marker]}>{item[2] ? `${item[2]}.` : '•'}</Text>
        <Text style={[styles.text, styles.itemText]} selectable>{inline(item[3])}</Text>
      </View>
    );
  }
  return <Text style={styles.text} selectable>{inline(line)}</Text>;
}

export default function RichText({ text }) {
  // Odd-numbered chunks sit between ``` fences
  return text.split(/```/).map((chunk, i) => {
    if (i % 2) {
      const code = chunk.replace(/^[\w+-]*\r?\n/, '').replace(/\s+$/, '');
      return (
        <ScrollView key={i} horizontal style={styles.block} contentContainerStyle={styles.blockInner}>
          <Text style={styles.blockText} selectable>{code}</Text>
        </ScrollView>
      );
    }
    const body = chunk.trim();
    return body ? <View key={i}>{body.split(/\r?\n/).map((line, k) => <Line key={k} line={line} />)}</View> : null;
  });
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 24, color: colors.ink },
  heading: { fontWeight: '800', marginTop: 4 },
  bold: { fontWeight: '800' },
  code: { fontFamily: MONO, fontSize: 14, backgroundColor: colors.paper },
  gap: { height: 8 },
  item: { flexDirection: 'row', gap: 8, marginTop: 4 },
  marker: { minWidth: 16, color: colors.inkSoft },
  itemText: { flex: 1 },
  block: { flexGrow: 0, backgroundColor: colors.ink, borderRadius: radius.sm, marginVertical: 8 },
  blockInner: { padding: 14 },
  blockText: { fontFamily: MONO, fontSize: 13, lineHeight: 20, color: '#F1ECE3' },
});
