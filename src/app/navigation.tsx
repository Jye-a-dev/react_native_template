import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ExampleScreen } from '@/features/example/ExampleScreen';

export type RootStackParamList = {
  Example: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="Example"
      screenOptions={{
        headerStyle: { backgroundColor: '#FFFFFF' },
        headerTitleStyle: { fontWeight: '600', color: '#0F172A' },
      }}
    >
      <Stack.Screen
        name="Example"
        component={ExampleScreen}
        options={{ title: 'React Native Template' }}
      />
    </Stack.Navigator>
  );
}
