/**
 * @format
 */

import { QueryClient } from '@tanstack/react-query';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { parseEnv } from '@/config/env';
import { useExampleStore } from '@/features/example/services/example.store';

describe('App and core template config', () => {
  afterEach(() => {
    useExampleStore.getState().reset();
  });

  test('renders App with NavigationContainer, QueryClient, and SafeAreaProvider', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          gcTime: 0,
        },
      },
    });

    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App queryClient={queryClient} />);
    });

    expect(renderer?.toJSON()).not.toBeNull();

    await ReactTestRenderer.act(async () => {
      renderer?.unmount();
    });
    queryClient.clear();
  });

  test('parseEnv validates fail-fast on invalid configuration', () => {
    const valid = parseEnv({
      PORT: '8000',
      APP_URL: 'http://localhost:8000',
      API_BASE_URL: 'http://localhost:3000/api',
    });
    expect(valid).toEqual({
      PORT: 8000,
      APP_URL: 'http://localhost:8000',
      API_BASE_URL: 'http://localhost:3000/api',
    });

    expect(() =>
      parseEnv({
        PORT: '8000',
        APP_URL: 'http://localhost:8000',
        API_BASE_URL: 'not-a-valid-url',
      }),
    ).toThrow('[env] Invalid environment configuration');

    expect(() =>
      parseEnv({
        PORT: '99999',
        APP_URL: 'http://localhost:8000',
        API_BASE_URL: 'http://localhost:3000/api',
      }),
    ).toThrow('[env] Invalid environment configuration');
  });

  test('useExampleStore updates filter and counter state', () => {
    const store = useExampleStore.getState();
    expect(store.count).toBe(0);
    expect(store.filter).toBe('all');

    store.increment();
    store.setFilter('active');

    expect(useExampleStore.getState().count).toBe(1);
    expect(useExampleStore.getState().filter).toBe('active');
  });
});
