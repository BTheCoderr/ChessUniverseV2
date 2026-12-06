import { Tabs } from "expo-router";
import { View } from "react-native";
import { theme } from "@/lib/theme";

export default function MainTabs() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: {
          backgroundColor: theme.background,
          borderTopColor: theme.surfaceBorder,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: "800" },
        tabBarIcon: ({ color, focused }) => (
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: focused ? color : "transparent" }} />
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Universe", tabBarButtonTestID: "tab-universe" }} />
      <Tabs.Screen name="practice" options={{ title: "Play", tabBarButtonTestID: "tab-play" }} />
      <Tabs.Screen name="academy" options={{ title: "Academy", tabBarButtonTestID: "tab-academy" }} />
      <Tabs.Screen name="puzzles" options={{ title: "Puzzles", tabBarButtonTestID: "tab-puzzles" }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarButtonTestID: "tab-account" }} />
    </Tabs>
  );
}
