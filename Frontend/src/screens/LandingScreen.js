import React from 'react';
import { View, Text, StyleSheet, SafeAreaView } from 'react-native';
import Book3D from '../components/book3d/Book3D';
import Button from '../components/Button';
import { colors, space, type } from '../theme';

/** Phone version of the landing page. The scrolling 3D story is in LandingScreen.web.js. */
export default function LandingScreen({ navigation }) {
  return (
    <SafeAreaView style={styles.safe}>
      <Book3D color={colors.accent} accent={colors.ink} style={styles.book} />
      <View style={styles.copy}>
        <Text style={type.display}>Books you buy. A tutor that explains them.</Text>
        <Button title="Create account" type="accent" onPress={() => navigation.navigate('Register')} />
        <Button title="Sign in" type="secondary" onPress={() => navigation.navigate('Login')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  book: { flex: 1 },
  copy: { padding: space.xl, gap: space.md },
});
