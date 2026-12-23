import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { type ColorValue, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chatsTabLabel } from "@/lib/data/chats";
import { useWaitingCount } from "@/lib/data/conversationHooks";
import { colors, fontSize, radii, size, space, typography } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

function icon(name: IconName) {
  return function TabIcon({ color }: { color: ColorValue }) {
    // Tint colors come from the theme as strings; anything else falls back to the default.
    return <Ionicons name={name} size={28} color={typeof color === "string" ? color : colors.muted} />;
  };
}

// Labels shrink to fit the narrow tab at a 130% system font. On Android the lower bound of
// the shrinking is set by the tab width (minimumFontScale is ignored there; the platform
// uses minimumFontSize, 4 dp by default). On iOS minimumFontScale applies: 0.77 is
// 14 / 18.2, the label size at 130%. This is an iOS setting, not a 14 sp guarantee.
const LABEL_MIN_SCALE = 0.77;

function tabLabel({ children, color }: { children: string; color: ColorValue }) {
  return (
    <Text style={[typography.label, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={LABEL_MIN_SCALE}>
      {children}
    </Text>
  );
}

const BADGE_SIZE = 22; // from the Main mockup

// No fixed width: a two-digit number widens the badge.
const badgeStyle = {
  ...typography.label,
  fontWeight: "800",
  color: colors.onAccent,
  backgroundColor: colors.accent,
  height: BADGE_SIZE,
  minWidth: BADGE_SIZE,
  lineHeight: BADGE_SIZE,
  borderRadius: radii[10],
  top: -space[6],
  end: -space[12],
} as const;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const waiting = useWaitingCount();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primaryStrong,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabel: tabLabel,
        tabBarStyle: {
          height: size.tabBar + insets.bottom,
          paddingBottom: insets.bottom,
          paddingTop: space[6],
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: 1,
        },
        headerTitleStyle: { fontSize: fontSize.title },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Сегодня", headerShown: false, tabBarIcon: icon("today-outline") }} />
      <Tabs.Screen name="calendar" options={{ title: "Календарь", headerShown: false, tabBarIcon: icon("calendar-outline") }} />
      <Tabs.Screen
        name="chats"
        options={{
          title: "Чаты",
          headerShown: false,
          tabBarIcon: icon("chatbubbles-outline"),
          tabBarBadge: waiting > 0 ? waiting : undefined,
          tabBarAccessibilityLabel: waiting > 0 ? chatsTabLabel(waiting) : undefined,
          tabBarBadgeStyle: badgeStyle,
          // The badge keeps its size at a large system font, so scaled text would be cut.
          // The tab label is not affected: tabLabel renders it.
          tabBarAllowFontScaling: false,
        }}
      />
      <Tabs.Screen name="settings" options={{ title: "Настройки", tabBarIcon: icon("settings-outline") }} />
    </Tabs>
  );
}
