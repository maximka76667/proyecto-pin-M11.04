import { forwardRef, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import {
  Modal as NativeModal,
  Pressable as NativePressable,
  Text as NativeText,
  TextInput as NativeTextInput,
  type ModalProps,
  type PressableProps,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { Button as NativePaperButton, Snackbar as PaperSnackbar } from 'react-native-paper';

import { translateText, useAppLanguage, type AppLanguage } from '@/lib/i18n';

function isStringOrNumber(value: unknown): value is string | number {
  return typeof value === 'string' || typeof value === 'number';
}

function localizeChildren(children: ReactNode, language: AppLanguage): ReactNode {
  if (language === 'es') return children;
  if (typeof children === 'string') return translateText(children, language);
  if (Array.isArray(children)) {
    // Si todos los hijos son texto o números (p. ej. <Text>debe a {nombre}</Text> o
    // <Text>{titulo} · {count}</Text>), unirlos antes permite aplicar patrones completos y
    // respetar el orden gramatical de cada idioma
    const flat = children.filter((child) => child !== null && child !== undefined && child !== false);
    if (flat.length > 1 && flat.every(isStringOrNumber)) {
      const joined = flat.map(String).join('');
      const translated = translateText(joined, language);
      if (translated !== joined) return translated;
    }
    return children.map((child) => localizeChildren(child, language));
  }
  return children;
}

export const Text = forwardRef<ComponentRef<typeof NativeText>, TextProps>(
  ({ children, accessibilityLabel, 'aria-label': ariaLabel, ...props }, ref) => {
    const language = useAppLanguage();
    return (
      <NativeText
        ref={ref}
        {...props}
        accessibilityLabel={
          accessibilityLabel ? translateText(accessibilityLabel, language) : accessibilityLabel
        }
        aria-label={ariaLabel ? translateText(ariaLabel, language) : ariaLabel}>
        {localizeChildren(children, language)}
      </NativeText>
    );
  },
);
Text.displayName = 'LocalizedText';

export const TextInput = forwardRef<ComponentRef<typeof NativeTextInput>, TextInputProps>(
  ({ placeholder, accessibilityLabel, 'aria-label': ariaLabel, ...props }, ref) => {
    const language = useAppLanguage();
    return (
      <NativeTextInput
        ref={ref}
        {...props}
        placeholder={placeholder ? translateText(placeholder, language) : placeholder}
        accessibilityLabel={
          accessibilityLabel ? translateText(accessibilityLabel, language) : accessibilityLabel
        }
        aria-label={ariaLabel ? translateText(ariaLabel, language) : ariaLabel}
      />
    );
  },
);
TextInput.displayName = 'LocalizedTextInput';

export const Pressable = forwardRef<ComponentRef<typeof NativePressable>, PressableProps>(
  ({ accessibilityHint, accessibilityLabel, 'aria-label': ariaLabel, ...props }, ref) => {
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
        aria-label={ariaLabel ? translateText(ariaLabel, language) : ariaLabel}
      />
    );
  },
);
Pressable.displayName = 'LocalizedPressable';

export function Modal({
  accessibilityLabel,
  'aria-label': ariaLabel,
  ...props
}: ModalProps) {
  const language = useAppLanguage();
  return (
    <NativeModal
      {...props}
      accessibilityLabel={
        accessibilityLabel ? translateText(accessibilityLabel, language) : accessibilityLabel
      }
      aria-label={ariaLabel ? translateText(ariaLabel, language) : ariaLabel}
    />
  );
}

export function PaperButton({ children, ...props }: ComponentProps<typeof NativePaperButton>) {
  const language = useAppLanguage();
  return (
    <NativePaperButton {...props}>{localizeChildren(children, language)}</NativePaperButton>
  );
}

export function Snackbar({ children, ...props }: ComponentProps<typeof PaperSnackbar>) {
  const language = useAppLanguage();
  return <PaperSnackbar {...props}>{localizeChildren(children, language)}</PaperSnackbar>;
}
