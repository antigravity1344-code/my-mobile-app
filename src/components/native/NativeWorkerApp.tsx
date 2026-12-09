import React, { useState, useEffect, useCallback } from 'react';
import { previewActive } from './previewRuntime';
import {
  View,
  StyleSheet,
  SafeAreaView as RNSafeAreaView,
  StatusBar,
} from 'react-native';
import { WorkerAuthScreen } from './WorkerAuthScreen';
import { WorkerOnboardingScreen } from './WorkerOnboardingScreen';
import { WorkerComplianceScreen } from './WorkerComplianceScreen';
import { WorkerMainShell, type WorkerMainView } from './WorkerMainShell';
import { appStorage } from '../../utils/storage';
import { apiFetch } from '../../api/apiClient';
import { attachStoredAuthToken } from '../../api/authToken';
import {
  clearWorkerSession,
  loadWorkerSession,
  saveWorkerSession,
  WORKER_TOKEN_KEY,
  type WorkerSessionUser,
} from './workerLoginStorage';
import { useAccountBlockedLogout } from './useAccountBlockedLogout';
import { colors, useCustomerFonts } from '../../theme/customerHome';

type UserData = WorkerSessionUser;

export const NativeWorkerApp: React.FC<{ onPreviewExit?: () => void }> = ({ onPreviewExit }) => {
  const [fontsLoaded, fontError] = useCustomerFonts();
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [mainView, setMainView] = useState<WorkerMainView>('home');
  const [complianceEligible, setComplianceEligible] = useState<boolean | null>(null);

  const refreshWorkerFromServer = async (current: UserData) => {
    await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
    const res = await apiFetch('/users/me');
    if (res.success && res.user && res.user.role === 'WORKER') {
      const next: UserData = {
        ...current,
        id: res.user.id,
        phone: res.user.phone,
        name: res.user.name || '',
        avatar: res.user.avatar || '',
        role: res.user.role,
        status: res.user.status,
      };
      setUserData(next);
      await saveWorkerSession(appStorage, next);
      return next;
    }
    if (res && res.success === false && typeof res.message === 'string' && res.message.includes('ورود لازم')) {
      setIsLoggedIn(false);
      setUserData(null);
      await clearWorkerSession(appStorage);
      return current;
    }
    return current;
  };

  useEffect(() => {
    let isMounted = true;
    const restoreState = async () => {
      if (previewActive()) {
        const demo: UserData = { id: 'PREVIEW-WORKER', name: 'علی رضایی', phone: '09000000000', avatar: '', role: 'WORKER', status: 'ACTIVE' };
        setUserData(demo);
        setComplianceEligible(true);
        setIsLoggedIn(true);
        setIsLoading(false);
        return;
      }
      const user = await loadWorkerSession(appStorage);

      if (!isMounted) return;

      if (user) {
        setUserData(user);
        setIsLoggedIn(true);
        void refreshWorkerFromServer(user);
      }
      setIsLoading(false);
    };
    restoreState();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !userData) return;
    if (userData.status === 'APPROVED' || userData.status === 'ACTIVE') return;
    const current = userData;
    const timer = setInterval(() => {
      void refreshWorkerFromServer(current);
    }, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, userData?.id, userData?.status]);

  const refreshCompliance = useCallback(async () => {
    try {
      await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
      const result = await apiFetch('/workers/me/compliance');
      if (result.success && result.compliance) setComplianceEligible(result.compliance.eligible === true);
      else setComplianceEligible(false);
    } catch {
      setComplianceEligible(false);
    }
  }, []);

  useEffect(() => {
    if (previewActive()) { setComplianceEligible(true); return; }
    if (!isLoggedIn || !userData?.id || !['APPROVED', 'ACTIVE'].includes(userData.status)) {
      setComplianceEligible(null);
      return;
    }
    void refreshCompliance();
    const timer = setInterval(() => { void refreshCompliance(); }, 30000);
    return () => clearInterval(timer);
  }, [isLoggedIn, userData?.id, userData?.status, refreshCompliance]);

  const handleComplianceReady = useCallback(() => setComplianceEligible(true), []);

  const handleLogin = async (user: UserData, token: string) => {
    setComplianceEligible(null);
    await saveWorkerSession(appStorage, user, token);
    setUserData(user);
    setIsLoggedIn(true);
    await refreshWorkerFromServer(user);
  };

  const handleUpdateUser = async (updatedUser: UserData) => {
    setUserData(updatedUser);
    await saveWorkerSession(appStorage, updatedUser);
  };

  const handleLogout = async () => {
    if (previewActive()) { onPreviewExit?.(); return; }
    await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
    await apiFetch('/auth/logout', { method: 'POST' });
    setIsLoggedIn(false);
    setUserData(null);
    setComplianceEligible(null);
    setMainView('home');
    await clearWorkerSession(appStorage);
  };

  useAccountBlockedLogout(isLoggedIn, handleLogout);

  if (isLoading) {
    return <View style={styles.loadingContainer} />;
  }

  if (!isLoggedIn || !userData) {
    return (
      <RNSafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
        <WorkerAuthScreen onLogin={handleLogin} />
      </RNSafeAreaView>
    );
  }

  if (!fontsLoaded && !fontError) {
    return <View style={styles.homeLoading} />;
  }

  const isApproved = userData.status === 'APPROVED' || userData.status === 'ACTIVE';

  if (!isApproved) {
    return (
      <RNSafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
        <WorkerOnboardingScreen user={userData} onUpdateUser={handleUpdateUser} onLogout={() => { void handleLogout(); }} />
      </RNSafeAreaView>
    );
  }

  if (complianceEligible !== true) {
    return <WorkerComplianceScreen onReady={handleComplianceReady} onLogout={() => { void handleLogout(); }} />;
  }

  return <WorkerMainShell user={userData} mainView={mainView} onChangeView={setMainView} onLogout={handleLogout} onUpdateUser={(u) => void handleUpdateUser(u)} />;
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  homeLoading: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  homeShell: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flex: 1,
  },
});
