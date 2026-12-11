import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Animated, StyleSheet, View } from 'react-native';

import { HoverPressable } from '@/components/hover-pressable';
import { Text } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Glass } from '@/constants/theme';
import { formatWeekdayDayMonth, useAppLanguage } from '@/lib/i18n';
import { addDays, dateKey, dayLabels, formatWeek } from '@/lib/week';

const FONT = 'Aspekta';

type Props = {
  // El lunes de la semana que se enseña
  weekStart: Date;
  // El día elegido, como «AAAA-MM-DD»
  selectedDay: string;
  // Cambiar de semana: -1 la anterior, 1 la siguiente
  onChangeWeek: (amount: number) => void;
  onSelectDay: (key: string) => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  disabled?: boolean;
};

// La flecha de cambiar de semana: un círculo que aparece y crece con el ratón encima (con un
// pequeño rebote), se encoge al pulsarla, y la flecha se adelanta un poco hacia donde apunta
function WeekArrow({ progress, direction }: { progress: Animated.Value; direction: 1 | -1 }) {
  return (
    <Animated.View
      style={[
        styles.weekArrow,
        {
          backgroundColor: progress.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [
              Glass.idle,
              Glass.hover,
              Glass.pressed,
            ],
            extrapolate: 'clamp',
          }),
          transform: [
            { scale: progress.interpolate({ inputRange: [0, 1, 2], outputRange: [1, 1.1, 0.9] }) },
          ],
        },
      ]}>
      <Animated.View
        style={{
          transform: [
            {
              translateX: progress.interpolate({
                inputRange: [0, 1, 2],
                outputRange: [0, 2 * direction, 2 * direction],
                extrapolate: 'clamp',
              }),
            },
          ],
        }}>
        <MaterialCommunityIcons
          name={direction === 1 ? 'chevron-right' : 'chevron-left'}
          size={20}
          color={C.text}
        />
      </Animated.View>
    </Animated.View>
  );
}

// La barra de semana de Tareas, Calendario y Reparto: píldora con flechas e intervalo de fechas
export function WeekBar({
  weekStart,
  onChangeWeek,
  canGoBack = true,
  canGoForward = true,
  disabled = false,
}: {
  weekStart: Date;
  onChangeWeek: (amount: number) => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  disabled?: boolean;
}) {
  const language = useAppLanguage();
  const prevEnabled = !disabled && canGoBack;
  const nextEnabled = !disabled && canGoForward;
  return (
    <View style={styles.weekNav}>
      <HoverPressable
        // Sin rol, el lector de pantalla lee «Semana anterior» sin decir que es un botón (RNF-02,
        // hallazgo 20)
        accessibilityRole="button"
        accessibilityLabel="Semana anterior"
        disabled={!prevEnabled}
        hitSlop={10}
        onPress={() => onChangeWeek(-1)}
        style={!prevEnabled ? styles.weekArrowDisabled : undefined}>
        {({ progress }) => <WeekArrow progress={progress} direction={-1} />}
      </HoverPressable>
      <Text style={styles.weekTitle}>{formatWeek(weekStart, language)}</Text>
      <HoverPressable
        accessibilityRole="button"
        accessibilityLabel="Semana siguiente"
        disabled={!nextEnabled}
        hitSlop={10}
        onPress={() => onChangeWeek(1)}
        style={!nextEnabled ? styles.weekArrowDisabled : undefined}>
        {({ progress }) => <WeekArrow progress={progress} direction={1} />}
      </HoverPressable>
    </View>
  );
}

// El selector de semana y de día que usan Tareas y la vista de la casa: las flechas con el
// intervalo de fechas y, debajo, los siete días con su número
export function WeekPicker({
  weekStart,
  selectedDay,
  onChangeWeek,
  onSelectDay,
  canGoBack = true,
  canGoForward = true,
  disabled = false,
}: Props) {
  const language = useAppLanguage();
  return (
    <View style={styles.picker}>
      <WeekBar
        weekStart={weekStart}
        onChangeWeek={onChangeWeek}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        disabled={disabled}
      />

      <View style={styles.daysRow}>
        {dayLabels(language).map((label, index) => {
          const day = addDays(weekStart, index);
          const key = dateKey(day);
          const active = key === selectedDay;
          return (
            <HoverPressable
              key={key}
              accessibilityLabel={formatWeekdayDayMonth(day, language)}
              // Botón con estado «pulsado» y no accessibilityState: en la web react-native-web ya
              // no lee accessibilityState y el lector no sabría qué día se ve (RNF-02, hallazgo 13)
              accessibilityRole="button"
              aria-pressed={active}
              onPress={() => onSelectDay(key)}
              style={styles.dayColumn}>
              {({ progress }) => (
                <>
                  <Text style={styles.dayLabel}>{label}</Text>
                  {/* Con el ratón encima crece con un pequeño rebote y se aclara (si no es la
                      elegida); al pulsarla se encoge */}
                  <Animated.View
                    style={[
                      styles.dayCircle,
                      active && styles.dayCircleActive,
                      {
                        transform: [
                          {
                            scale: progress.interpolate({
                              inputRange: [0, 1, 2],
                              outputRange: [1, 1.1, 0.94],
                            }),
                          },
                        ],
                      },
                      !active && {
                        backgroundColor: progress.interpolate({
                          inputRange: [0, 1, 2],
                          outputRange: [C.surface, C.segment, C.segment],
                          extrapolate: 'clamp',
                        }),
                      },
                    ]}>
                    <Text style={[styles.dayNumber, active && styles.dayNumberActive]}>
                      {day.getDate()}
                    </Text>
                  </Animated.View>
                </>
              )}
            </HoverPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 22 },
  weekNav: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.text,
  },
  weekTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  // El círculo de detrás de las flechas de la semana: se ve al pasar el ratón
  weekArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekArrowDisabled: { opacity: 0.35 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayColumn: { alignItems: 'center', gap: 10 },
  dayLabel: { fontFamily: FONT, fontSize: 13, fontWeight: '400', color: C.text },
  dayCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  dayCircleActive: { backgroundColor: C.accent, ...LIME_GLOW },
  dayNumber: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  dayNumberActive: { color: C.onPrimary },
});
