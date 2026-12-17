import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { SmartMemoryProvider, useAuthActions } from '../../src/react/index.js';

// BUG-SDK-JS-LOGOUT-CSRF-AND-LOGIN-ACTION-1 (N04)
const wrapper = mode => ({ children }) => (
  <SmartMemoryProvider mode={mode} apiBaseUrl="http://localhost:9001" webAppUrl="http://localhost:5173" storage="memory">
    {children}
  </SmartMemoryProvider>
);
const actions = mode => renderHook(() => useAuthActions(), { wrapper: wrapper(mode) }).result;

describe('useAuthActions', () => {
  const real = window.location;
  let assign;
  beforeEach(() => {
    assign = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true, value: { href: 'http://localhost:5173/here', hostname: 'localhost', origin: 'http://localhost:5173', assign }
    });
  });
  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: real });
    vi.unstubAllGlobals();
  });

  it('every action it returns is a function', () => {
    for (const [name, fn] of Object.entries(actions('sso').current)) expect(typeof fn, name).toBe('function');
  });

  it('login() goes to the login URL, and takes a click event as no argument', () => {
    const { current } = actions('sso');
    current.login('http://localhost:5173/back');
    expect(assign).toHaveBeenLastCalledWith(current.getLoginUrl('http://localhost:5173/back'));
    current.login({ type: 'click' });
    expect(assign).toHaveBeenLastCalledWith(current.getLoginUrl());
  });

  it('login() outside sso mode says why it cannot run', () => {
    expect(() => actions('custom').current.login()).toThrow('only available in sso mode');
    expect(assign).not.toHaveBeenCalled();
  });

  it('logout() rejects when the server refuses it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 403 })));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { current } = actions('sso');
    await act(async () => { await expect(current.logout()).rejects.toMatchObject({ status: 403 }); });
  });
});
