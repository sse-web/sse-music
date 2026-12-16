import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

// Shrinks slightly while pressed.
export function Press({ children, style, ...p }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (n: number) => Animated.spring(v, { toValue: n, useNativeDriver: true, speed: 40 }).start();
  return <Pressable {...p} onPressIn={() => to(0.94)} onPressOut={() => to(1)}>
    <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View></Pressable>;
}

// Fades and slides up whenever it mounts.
export function Appear({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 250, useNativeDriver: true }).start(); }, []);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>{children}</Animated.View>;
}

// Rotates the cover while music plays.
export function Spin({ on, children }: { on: boolean; children: ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    v.setValue(0);
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 12000, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [on]);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>{children}</Animated.View>;
}
