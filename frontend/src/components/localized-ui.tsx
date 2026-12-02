import { forwardRef, type ComponentRef, type ComponentProps, type ReactNode } from 'react';
import {
  Pressable as NativePressable,
  Text as NativeText,
  TextInput as NativeTextInput,
  type PressableProps,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { Snackbar as PaperSnackbar } from 'react-native-paper';
import { translateText, useAppLanguage } from '@/lib/language';

function localizeChildren(
  children: ReactNode,
  language: ReturnType<typeof useAppLanguage>,
): ReactNode {
  if (typeof children === 'string') return translateText(children, language);
  if (Array.isArray(children)) {
    return children.map((child) => localizeChildren(child, language));
  }
  return children;
}

export const Text = forwardRef<ComponentRef<typeof NativeText>, TextProps>(
  ({ children, ...props }, ref) => {
    const language = useAppLanguage();
    return (
      <NativeText ref={ref} {...props}>
        {localizeChildren(children, language)}
      </NativeText>
    );
  },
);
Text.displayName = 'LocalizedText';

export const TextInput = forwardRef<ComponentRef<typeof NativeTextInput>, TextInputProps>(
  ({ placeholder, ...props }, ref) => {
    const language = useAppLanguage();
    return (
      <NativeTextInput
        ref={ref}
        {...props}
        placeholder={placeholder ? translateText(placeholder, language) : placeholder}
      />
    );
  },
);
TextInput.displayName = 'LocalizedTextInput';

export const Pressable = forwardRef<ComponentRef<typeof NativePressable>, PressableProps>(
  ({ accessibilityHint, accessibilityLabel, ...props }, ref) => {
    const language = useAppLanguage();
    return (
      <NativePressable
        ref={ref}
        {...props}
        accessibilityHint={
          accessibilityHint ? translateText(accessibilityHint, language) : accessibilityHint
        }
        accessibilityLabel={
          accessibilityLabel ? translateText(accessibilityLabel, language) : accessibilityLabel
        }
      />
    );
  },
);
Pressable.displayName = 'LocalizedPressable';

export function Snackbar({ children, ...props }: ComponentProps<typeof PaperSnackbar>) {
  const language = useAppLanguage();
  return <PaperSnackbar {...props}>{localizeChildren(children, language)}</PaperSnackbar>;
}
