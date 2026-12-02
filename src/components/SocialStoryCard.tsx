import { Text, View } from "react-native";
import { theme } from "@/theme";
export function SocialStoryCard(
  { name, date, count }: { name: string; date: string; count: number },
) {
  return (
    <View
      collapsable={false}
      style={{
        backgroundColor: theme.colors.background,
        padding: 36,
        width: 270,
        minHeight: 480,
        justifyContent: "space-between",
        borderWidth: 2,
        borderColor: theme.colors.amber,
        borderRadius: 24,
      }}
    >
      <Text
        style={{ color: theme.colors.amber, fontSize: 18, letterSpacing: 4 }}
      >
        SHAKEWELL
      </Text>
      <Text
        style={{ fontSize: 72, color: theme.colors.amber, textAlign: "center" }}
      >
        ✦
      </Text>
      <View style={{ gap: 16 }}>
        <Text
          style={{ color: theme.colors.text, fontSize: 30, fontWeight: "700" }}
        >
          {name}
        </Text>
        <Text style={{ color: theme.colors.muted, fontSize: 16 }}>
          Visit verified · {date}
        </Text>
        <Text style={{ color: theme.colors.amber, fontSize: 20 }}>
          {count} passport stamps collected
        </Text>
      </View>
    </View>
  );
}
