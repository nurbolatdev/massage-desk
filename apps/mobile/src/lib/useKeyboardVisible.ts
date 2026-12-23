import { useSyncExternalStore } from "react";
import { Keyboard } from "react-native";

// Android reports only the "did" events. `Keyboard` subscribed to them first, so `isVisible` is already updated.
function subscribe(listener: () => void): () => void {
  const shown = Keyboard.addListener("keyboardDidShow", listener);
  const hidden = Keyboard.addListener("keyboardDidHide", listener);
  return () => {
    shown.remove();
    hidden.remove();
  };
}

const getSnapshot = () => Keyboard.isVisible();

export function useKeyboardVisible(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
