import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';
import { BottomSheet } from '@/components/bottom-sheet';
import { FormHeader, PrimaryButton } from '@/components/form-kit';
import { HoverPressable } from '@/components/hover-pressable';
import { ExpensePalette as C } from '@/constants/expense-palette';
import {
  formatDayLongMonth,
  formatDayShortMonth,
  formatDayShortMonthYear,
  getAppLanguage,
  useAppLanguage,
  type AppLanguage,
} from '@/lib/i18n';
import { monthLabel, shiftMonth, upperFirst } from '@/lib/month';
import { dayLabels, dateKey } from '@/lib/week';

const FONT = 'Aspekta';

export type DayRange = { from: string; to: string };

// «3 nov», o «3 nov 2025» si no es de este año
export function shortDay(key: string, language: AppLanguage = getAppLanguage()) {
  const date = new Date(`${key}T00:00:00`);
  return date.getFullYear() === new Date().getFullYear()
    ? formatDayShortMonth(date, language)
    : formatDayShortMonthYear(date, language);
}

// «3 de noviembre de 2026» para el lector de pantalla
function longDay(key: string, language: AppLanguage) {
  const date = new Date(`${key}T00:00:00`);
  const day = formatDayLongMonth(date, language);
  return language === 'es' ? `${day} de ${date.getFullYear()}` : `${day} ${date.getFullYear()}`;
}

// «3–15 nov» en el mismo mes, «28 oct – 3 nov» si cambia, o un solo día. Corto: va en un chip
export function rangeLabel({ from, to }: DayRange) {
  if (from === to) return shortDay(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${shortDay(to)}`;
  return `${shortDay(from)} – ${shortDay(to)}`;
}

// Los días del mes «AAAA-MM» en semanas de lunes a domingo; null rellena los huecos
function monthWeeks(month: string): (string | null)[][] {
  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(year, monthNumber - 1, 1);
  const days = new Date(year, monthNumber, 0).getDate();
  const cells: (string | null)[] = Array((first.getDay() + 6) % 7).fill(null);
  for (let day = 1; day <= days; day++) cells.push(dateKey(new Date(year, monthNumber - 1, day)));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Movimientos: elegir un día o un rango en un calendario. El primer toque marca el inicio y el
// segundo el final (si es anterior, se intercambian); un tercero empieza otro rango. Los días
// futuros no se pueden elegir: no hay gastos
export function DateRangeSheet({
  visible,
  initial,
  onClose,
  onApply,
}: {
  visible: boolean;
  initial: DayRange | null;
  onClose: () => void;
  onApply: (range: DayRange) => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} label="Elegir fechas">
      {visible ? <RangePicker initial={initial} onClose={onClose} onApply={onApply} /> : null}
    </BottomSheet>
  );
}

function RangePicker({
  initial,
  onClose,
  onApply,
}: {
  initial: DayRange | null;
  onClose: () => void;
  onApply: (range: DayRange) => void;
}) {
  const today = dateKey(new Date());
  const thisMonth = today.slice(0, 7);
  const language = useAppLanguage();
  const [month, setMonth] = useState((initial?.to ?? today).slice(0, 7));
  const [start, setStart] = useState<string | null>(initial?.from ?? null);
  const [end, setEnd] = useState<string | null>(initial?.to ?? null);

  const pick = (key: string) => {
    if (!start || end) {
      setStart(key);
      setEnd(null);
    } else if (key < start) {
      setEnd(start);
      setStart(key);
    } else {
      setEnd(key);
    }
  };

  const range = start ? { from: start, to: end ?? start } : null;
  const summary = range
    ? end
      ? rangeLabel(range)
      : `${shortDay(start!)}: toca otro día para un rango, o aplica solo este`
    : 'Toca el primer día';

  return (
    <View style={styles.body}>
      <FormHeader eyebrow="MOVIMIENTOS" title="Elegir fechas" onClose={onClose} />

      <View style={styles.monthRow}>
        <MonthArrow
          direction={-1}
          label="Mes anterior"
          onPress={() => setMonth((current) => shiftMonth(current, -1))}
        />
        <Text style={styles.monthTitle} accessibilityRole="header">
          {upperFirst(monthLabel(month, language))}
        </Text>
        <MonthArrow
          direction={1}
          label="Mes siguiente"
          disabled={month >= thisMonth}
          onPress={() => setMonth((current) => shiftMonth(current, 1))}
        />
      </View>

      <View>
        <View style={styles.week}>
          {dayLabels(language).map((label, column) => (
            <Text key={column} style={styles.weekday} aria-hidden>
              {label}
            </Text>
          ))}
        </View>
        {monthWeeks(month).map((week, index) => (
          <View key={index} style={styles.week}>
            {week.map((key, column) => {
              if (!key) return <View key={`hueco-${column}`} style={styles.cell} />;
              const future = key > today;
              const isEdge = range !== null && (key === range.from || key === range.to);
              const inside = range !== null && key > range.from && key < range.to;
              // La franja del rango une los días: va de borde a borde de la celda, salvo en los
              // extremos, donde empieza o acaba en el centro del círculo
              const band =
                range !== null && range.from !== range.to && (inside || isEdge)
                  ? [
                      styles.band,
                      key === range.from && styles.bandStart,
                      key === range.to && styles.bandEnd,
                    ]
                  : null;
              return (
                <View key={key} style={styles.cell}>
                  {band ? <View style={band} /> : null}
                  <HoverPressable
                    accessibilityRole="button"
                    accessibilityLabel={longDay(key, language)}
                    aria-pressed={isEdge || inside}
                    aria-disabled={future}
                    disabled={future}
                    onPress={() => pick(key)}
                    style={({ hovered, pressed }) => [
                      styles.day,
                      key === today && styles.today,
                      hovered && !isEdge && styles.dayHover,
                      isEdge && styles.dayEdge,
                      pressed && styles.pressed,
                    ]}>
                    <Text
                      style={[
                        styles.dayText,
                        future && styles.dayFuture,
                        isEdge && styles.dayEdgeText,
                      ]}>
                      {Number(key.slice(8))}
                    </Text>
                  </HoverPressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      <Text style={styles.summary} aria-live="polite">
        {summary}
      </Text>
      <PrimaryButton
        label="Ver movimientos"
        onPress={() => {
          if (range) onApply(range);
        }}
      />
    </View>
  );
}

function MonthArrow({
  direction,
  label,
  disabled,
  onPress,
}: {
  direction: 1 | -1;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <HoverPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ hovered, pressed }) => [
        styles.arrow,
        hovered && styles.arrowHover,
        disabled && styles.arrowDisabled,
        pressed && styles.pressed,
      ]}>
      <MaterialCommunityIcons
        name={direction === 1 ? 'chevron-right' : 'chevron-left'}
        size={22}
        color={C.text}
      />
    </HoverPressable>
  );
}

const CELL = 44;

const styles = StyleSheet.create({
  // BottomSheet no pone relleno: el margen lo da cada hoja (igual que el formulario de tareas)
  body: { gap: 14, paddingHorizontal: 22, paddingTop: 4, paddingBottom: 28 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthTitle: { fontFamily: FONT, fontSize: 16, fontWeight: '500', color: C.text },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  arrowHover: { backgroundColor: C.border },
  arrowDisabled: { opacity: 0.35 },
  week: { flexDirection: 'row' },
  weekday: {
    flex: 1,
    textAlign: 'center',
    paddingBottom: 6,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    color: C.secondary,
  },
  cell: { flex: 1, height: CELL + 2, alignItems: 'center', justifyContent: 'center' },
  band: {
    position: 'absolute',
    top: 1,
    bottom: 1,
    // Un píxel de más a cada lado: sin él, el redondeo dejaba rayas entre los días
    left: -1,
    right: -1,
    backgroundColor: C.segment,
  },
  bandStart: { left: '50%' },
  bandEnd: { right: '50%' },
  // 44 × 44: zona táctil mínima (PA-1698.03)
  day: {
    width: CELL,
    height: CELL,
    borderRadius: CELL / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { borderWidth: 1, borderColor: C.secondary },
  dayHover: { backgroundColor: C.border },
  dayEdge: { backgroundColor: C.primary, borderColor: C.primary },
  dayText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '400',
    lineHeight: CELL,
    includeFontPadding: false,
    color: C.text,
  },
  dayFuture: { color: C.muted },
  dayEdgeText: { fontWeight: '500', color: C.onPrimary },
  summary: {
    minHeight: 20,
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 20,
    color: C.textSecondary,
  },
  pressed: { opacity: 0.78 },
});
