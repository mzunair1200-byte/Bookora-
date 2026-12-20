import React, { useContext } from 'react';
import { View, Text, StyleSheet, SafeAreaView } from 'react-native';
import Book3D from '../components/book3d/Book3D';
import Button from '../components/Button';
import Copyright from '../components/Copyright';
import { AuthContext } from '../context/AuthContext';
import { colors, space, type } from '../theme';

/** Phone version of the landing page. The scrolling 3D story is in LandingScreen.web.js. */
export default function LandingScreen({ navigation }) {
  const { user } = useContext(AuthContext);

  return (
    <SafeAreaView style={styles.safe}>
      <Book3D color={colors.accent} accent={colors.ink} style={styles.book} />
      <View style={styles.copy}>
        <Text style={type.display}>Books you buy. A tutor that explains them.</Text>
        {user ? (
          <Button title="Go to the store" type="accent" onPress={() => navigation.popTo('Home')} />
        ) : (
          <>
            <Button title="Create account" type="accent" onPress={() => navigation.navigate('Register')} />
            <Button title="Sign in" type="secondary" onPress={() => navigation.navigate('Login')} />
          </>
        )}
        <Copyright />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  book: { flex: 1 },
  copy: { padding: space.xl, gap: space.md },
});
