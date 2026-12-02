import { useEffect, useRef } from "react";
import { Animated, Modal, View } from "react-native";
import { Body, Button, GlassCard, Heading } from "./ui";
import { theme } from "@/theme";
export function ProximityRadarModal(
  { visible, onCancel }: { visible: boolean; onCancel: () => void },
) {
  const scale = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    if (!visible) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.2,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.6,
          duration: 1200,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [visible, scale]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: 30,
          backgroundColor: "#000B",
        }}
      >
        <GlassCard>
          <Animated.View
            style={{
              height: 180,
              width: 180,
              borderRadius: 100,
              borderWidth: 2,
              borderColor: theme.colors.amber,
              alignSelf: "center",
              transform: [{ scale }],
            }}
          />
          <Heading>Finding your bartender</Heading>
          <Body muted>
            Stay close, with both phones unlocked. You can also scan their QR
            code.
          </Body>
          <Button label="Cancel" secondary onPress={onCancel} />
        </GlassCard>
      </View>
    </Modal>
  );
}
