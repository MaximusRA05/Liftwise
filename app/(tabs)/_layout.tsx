import { Tabs } from 'expo-router';
import { GlassTabBar } from '../../src/navigation/GlassTabBar';
import { tabSceneInterpolator, tabTransitionSpec } from '../../src/navigation/tabTransition';
import { Backdrop } from '../../src/ui/Backdrop';

// One still Backdrop behind every tab: only the content moves on a tab change (DESIGN.md §5).
export default function TabLayout() {
  return (
    <Backdrop>
      <Tabs
        tabBar={(props) => <GlassTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyleInterpolator: tabSceneInterpolator,
          transitionSpec: tabTransitionSpec,
          sceneStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Train' }} />
        <Tabs.Screen name="history" options={{ title: 'History' }} />
        <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
        <Tabs.Screen name="coach" options={{ title: 'Coach' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </Backdrop>
  );
}
