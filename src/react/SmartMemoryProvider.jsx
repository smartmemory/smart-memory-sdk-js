import React, { createContext, useState, useEffect, useCallback, useRef } from 'react';
import { SmartMemoryClient } from '../api/SmartMemoryClient.js';

export const AuthContext = createContext(null);
export const ClientContext = createContext(null);

export function SmartMemoryProvider({ children, ...config }) {
  const clientRef = useRef(null);
  if (!clientRef.current) {
    clientRef.current = new SmartMemoryClient(config);
  }
  const client = clientRef.current;

  const [authState, setAuthState] = useState({
    isAuthenticated: client.auth.isAuthenticated(),
    user: client.auth.getCurrentUser(),
    token: client.auth.getCurrentToken(),
    tenantId: client.auth.getTenantId(),
    workspaceId: client.auth.tokenManager.getWorkspaceId(),
    loading: false,
    error: null
  });

  useEffect(() => {
    const unsubscribe = client.auth.addListener((state) => {
      setAuthState(prev => ({
        ...prev,
        isAuthenticated: state.isAuthenticated,
        user: state.user,
        token: state.token,
        tenantId: state.tenantId,
        workspaceId: state.workspaceId
      }));
    });
    return unsubscribe;
  }, [client]);

  const logout = useCallback(async () => {
    await client.auth.logout();
  }, [client]);

  const hasRole = useCallback((role) => {
    return client.auth.hasRole(role);
  }, [client]);

  const getLoginUrl = useCallback((currentUrl) => {
    return client.auth.getLoginUrl(currentUrl);
  }, [client]);

  // Safe as `onClick={login}`: anything but a string (a click event) means "use the default return URL".
  const login = useCallback((currentUrl) => {
    window.location.assign(client.auth.getLoginUrl(typeof currentUrl === 'string' ? currentUrl : undefined));
  }, [client]);

  const authValue = {
    ...authState,
    login,
    logout,
    hasRole,
    getLoginUrl
  };

  return (
    <AuthContext.Provider value={authValue}>
      <ClientContext.Provider value={client}>
        {children}
      </ClientContext.Provider>
    </AuthContext.Provider>
  );
}
