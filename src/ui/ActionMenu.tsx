import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';

export interface MenuAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}

/**
 * Bottom-anchored list of actions. Used instead of Alert because Android shows at most three
 * Alert buttons and the set menu has more, and because Alert.alert does nothing on web, so a
 * confirm built on it never runs its action there. Confirms pass a message and a cancel label.
 */
export function ActionMenu({
  visible,
  title,
  actions,
  onClose,
  message,
  cancelLabel = 'Cancel',
  testID,
}: {
  visible: boolean;
  title: string;
  actions: MenuAction[];
  onClose: () => void;
  message?: string;
  cancelLabel?: string;
  testID?: string;
}) {
  const { color, font, radius } = useTheme();
  const run = (action: MenuAction) => {
    onClose();
    action.onPress();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable testID={testID} style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu">
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color.bg, opacity: 0.7 }]} />
        <Pressable onPress={() => {}} style={styles.sheet}>
          <Glass fallback style={{ borderRadius: radius.lg, padding: 8 }}>
            <Text style={[styles.title, { fontFamily: font.uiBold, color: color.textDim }]}>{title}</Text>
            {message ? (
              <Text style={[styles.message, { fontFamily: font.ui, color: color.text }]}>{message}</Text>
            ) : null}
            {actions.map((action) => (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => run(action)}
                style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Text
                  style={
                    action.destructive
                      ? { fontFamily: font.mono, fontSize: 14, letterSpacing: 0.8, color: color.text }
                      : { fontFamily: font.uiBold, fontSize: 16, color: color.text }
                  }
                >
                  {action.destructive ? action.label.toUpperCase() : action.label}
                </Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={onClose} style={styles.item}>
              <Text style={{ fontFamily: font.uiBold, fontSize: 16, color: color.textDim }}>{cancelLabel}</Text>
            </Pressable>
          </Glass>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheet: {
    width: '100%',
  },
  title: {
    fontSize: 12,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  item: {
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
});
