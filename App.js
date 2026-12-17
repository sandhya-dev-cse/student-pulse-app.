import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { COLORS } from './src/theme';
import { clearSession, loadSession, saveSession } from './src/api';
import LoginScreen from './src/screens/LoginScreen';
import StudentDashboard from './src/screens/StudentDashboard';
import AdminDashboard from './src/screens/AdminDashboard';

export default function App() {
  const [session, setSession] = useState(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    loadSession()
      .then(setSession)
      .finally(() => setBooting(false));
  }, []);

  const handleAuthenticated = async (token, user) => {
    await saveSession(token, user);
    setSession({ token, user });
  };

  const handleLogout = async () => {
    await clearSession();
    setSession(null);
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={COLORS.bg} />
      {booting ? (
        <View
          style={{
            flex: 1,
            backgroundColor: COLORS.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : !session ? (
        <LoginScreen onAuthenticated={handleAuthenticated} />
      ) : session.user.role === 'admin' ? (
        <AdminDashboard
          user={session.user}
          token={session.token}
          onLogout={handleLogout}
        />
      ) : (
        <StudentDashboard
          user={session.user}
          token={session.token}
          onLogout={handleLogout}
        />
      )}
    </SafeAreaProvider>
  );
}
