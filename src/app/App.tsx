import { StatusBar, useColorScheme } from 'react-native';
import type { QueryClient } from '@tanstack/react-query';
import { RootNavigator } from '@/app/navigation';
import { AppProviders } from '@/app/providers';

interface AppProps {
  queryClient?: QueryClient;
}

export function App({ queryClient }: AppProps) {
  const isDarkMode = useColorScheme() === 'dark';

  return (
    <AppProviders queryClient={queryClient}>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <RootNavigator />
    </AppProviders>
  );
}

export default App;
