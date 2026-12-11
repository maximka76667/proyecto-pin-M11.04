import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { TextInput } from '@/components/localized-ui';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { ToastColors } from '@/constants/theme';

const FONT = 'Aspekta';

// Una hora editable (Reparto de la semana, Asignar tarea): un campo oscuro con un lápiz, para que se vea que se puede
// cambiar. El texto ocupa todo el campo, así que tocar en cualquier parte (también sobre el lápiz,
// que no recoge toques) lo pone a escribir
export function TimeField({
  value,
  label,
  invalid,
  onChangeText,
  onBlur,
}: {
  value: string;
  label: string;
  invalid: boolean;
  onChangeText: (text: string) => void;
  onBlur: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.timeField,
        focused && styles.timeFieldFocused,
        invalid && styles.timeFieldInvalid,
      ]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur();
        }}
        selectTextOnFocus
        style={[styles.timeInput, invalid && styles.timeInputInvalid]}
        accessibilityLabel={label}
        accessibilityHint="Escribe otra hora para cambiarla"
        placeholder="09:00"
        placeholderTextColor={C.secondary}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
      />
      <View pointerEvents="none" style={styles.timePencil}>
        <MaterialCommunityIcons
          name="pencil-outline"
          size={13}
          color={invalid ? ToastColors.error : C.secondary}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // El campo de la hora: oscuro, con borde y lápiz; con el foco, borde lima
  timeField: {
    width: 78,
    height: 42,
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  timePencil: { position: 'absolute', right: 9 },
  timeFieldFocused: { borderColor: C.text },
  timeFieldInvalid: { borderColor: ToastColors.error },
  // Sin rellenos propios del campo de texto: así el número queda centrado en vertical
  timeInput: {
    width: '100%',
    height: 40,
    paddingVertical: 0,
    paddingLeft: 6,
    // Sitio para el lápiz a la derecha
    paddingRight: 20,
    margin: 0,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontFamily: FONT,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: C.text,
    borderWidth: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  timeInputInvalid: { color: ToastColors.error },
});
