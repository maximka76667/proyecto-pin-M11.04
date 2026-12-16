import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type ReactNode } from 'react';
import { StyleSheet, View, type TextProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/localized-ui';
import { PersonColors, Theme, tone, type PersonColor } from '@/constants/theme';
import { useAppLanguage, WEEKDAY_SHORT_BY_LANGUAGE } from '@/lib/i18n';

// Ilustraciones de las pantallas de bienvenida del tutorial (UT1148). Las tres comparten la
// estética del diseño JOMIS (tarjetas oscuras con borde gris, Aspekta, flechas a mano alzada e
// insignias en lima, colores de persona y tonos de categoría), pero cada una tiene su propia
// composición.
// Se dibujan en un lienzo fijo (CANVAS_WIDTH × CANVAS_HEIGHT) que se escala al ancho
// disponible, así las proporciones son las del diseño en cualquier pantalla
const CANVAS_WIDTH = 842;
const CANVAS_HEIGHT = 615;
// Contornos y textos sobre el fondo oscuro
const LINE = Theme.border;
const INK = Theme.text;
const FONT = 'Aspekta';

type Icon = keyof typeof MaterialCommunityIcons.glyphMap;
type Box = { left: number; top: number; width: number; height: number };

export type IllustrationProps = { width: number };

// ---------- Piezas compartidas ----------

function ScaledCanvas({ width, children }: { width: number; children: ReactNode }) {
  const scale = width / CANVAS_WIDTH;
  const height = CANVAS_HEIGHT * scale;
  return (
    <View
      style={{ width, height }}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <View
        style={[
          styles.canvas,
          {
            left: (width - CANVAS_WIDTH) / 2,
            top: (height - CANVAS_HEIGHT) / 2,
            transform: [{ scale }],
          },
        ]}>
        {children}
      </View>
    </View>
  );
}

// Tarjeta con contorno. Con `stacked`, otra tarjeta asoma por detrás
function Card({
  box,
  stacked = false,
  spread = false,
  tint,
  children,
}: {
  box: Box;
  stacked?: boolean;
  spread?: boolean;
  // Tarjeta teñida de un color, como las de Gastos
  tint?: PersonColor;
  children?: ReactNode;
}) {
  const tinted = tint
    ? { backgroundColor: tone(tint).background, borderColor: tone(tint).border }
    : null;
  return (
    <>
      {stacked ? (
        <View
          style={[
            styles.card,
            styles.cardBehind,
            { ...box, left: box.left + 14, top: box.top + 13 },
          ]}
        />
      ) : null}
      <View style={[styles.card, tinted, spread && styles.cardSpread, box]}>{children}</View>
    </>
  );
}

function IconBadge({ icon, left, top }: { icon: Icon; left: number; top: number }) {
  return (
    <View style={[styles.badge, { left, top }]}>
      <MaterialCommunityIcons name={icon} size={34} color={Theme.onLime} />
    </View>
  );
}

// Sin color, círculo gris con la letra en blanco; con `color`, el de la persona; `active` (el día
// de hoy), en lima. Sobre un color, la letra va en negro
function Avatar({
  initial,
  active = false,
  color,
  size = 44,
}: {
  initial: string;
  active?: boolean;
  color?: PersonColor;
  size?: number;
}) {
  const fill = active ? Theme.lime : color ? PersonColors[color] : null;
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
        fill ? { backgroundColor: fill } : null,
      ]}>
      <Text
        style={[styles.avatarText, { fontSize: size * 0.42 }, fill && styles.avatarTextOnColor]}>
        {initial}
      </Text>
    </View>
  );
}

// Botón en lima, como los del diseño; con `tint`, teñido de un color
function Pill({
  box,
  icon,
  label,
  tint,
}: {
  box: Box;
  icon?: Icon;
  label: string;
  tint?: PersonColor;
}) {
  const tinted = tint
    ? { backgroundColor: tone(tint).background, borderColor: tone(tint).border }
    : null;
  const color = tint ? INK : Theme.onLime;
  return (
    <View style={[styles.pill, tinted, box, { borderRadius: box.height / 2 }]}>
      {icon ? <MaterialCommunityIcons name={icon} size={24} color={color} /> : null}
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

function CardIcon({ icon, tint }: { icon: Icon; tint?: PersonColor }) {
  return (
    <View style={[styles.cardIcon, tint ? { backgroundColor: tone(tint).iconBackground } : null]}>
      <MaterialCommunityIcons name={icon} size={26} color={tint ? Theme.onLime : INK} />
    </View>
  );
}

// Trazos a mano alzada. Cada flecha lleva su punta en el mismo `d`
function Scribbles({ paths }: { paths: string[] }) {
  return (
    <Svg width={CANVAS_WIDTH} height={CANVAS_HEIGHT} style={StyleSheet.absoluteFill}>
      {paths.map((d) => (
        <Path key={d} d={d} stroke={Theme.lime} strokeWidth={3} fill="none" strokeLinecap="round" />
      ))}
    </Svg>
  );
}

function Label({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.text, style]} />;
}

// ---------- Pantalla 1: el diseño original ----------

export function HomeIllustration({ width }: IllustrationProps) {
  const language = useAppLanguage();
  const weekdays = WEEKDAY_SHORT_BY_LANGUAGE[language];
  return (
    <ScaledCanvas width={width}>
      <View style={styles.frame} />
      <Scribbles
        paths={[
          // De la tarjeta de arriba al centro, con un rizo
          'M523 118 C470 125 440 170 470 210 C490 235 515 195 488 182 C458 170 430 215 420 260 M420 260 L407 240 M420 260 L437 245',
          // De la tarjeta de abajo al centro
          'M317 470 C360 466 382 444 372 422 C362 400 338 420 352 437 C372 458 406 425 415 370 M415 370 L401 387 M415 370 L426 390',
          // Del centro a la tarjeta lateral
          'M475 372 C480 432 530 466 605 461',
        ]}
      />
      <Text style={styles.brand}>JOMIS</Text>
      <IconBadge icon="account-multiple-outline" left={312} top={13} />

      <Card box={{ left: 0, top: 100, width: 265, height: 160 }} stacked>
        <Label style={styles.size24}>BALANCE JOMIS</Label>
        <Label style={styles.balanceAmount}>+254,7</Label>
        <Label style={styles.caption}>a cargo de Marta</Label>
      </Card>
      <Pill box={{ left: 145, top: 220, width: 122, height: 42 }} label="Solicitar" />

      <DatedCard
        box={{ left: 538, top: 0, width: 183, height: 192 }}
        tint="orange"
        icon="television-classic"
        date="15 oct"
        title="Cuota Netflix"
        amount="-2,9€"
      />
      <DatedCard
        box={{ left: 122, top: 433, width: 183, height: 192 }}
        tint="blue"
        icon="pizza"
        date="25 oct"
        title="Cena Globo"
        amount="-30,4€"
      />

      <Card box={{ left: 605, top: 320, width: 220, height: 218 }} stacked spread tint="yellow">
        <CardHead icon="television-classic" date="22 oct" tint="yellow" />
        <View style={styles.gap10}>
          <Label style={styles.size22}>Disponibilidad</Label>
          <View style={styles.row8}>
            {DAY_COLORS.map(([dayIndex, color]) => (
              <Avatar key={dayIndex} initial={weekdays[dayIndex]} color={color} size={40} />
            ))}
          </View>
        </View>
      </Card>
    </ScaledCanvas>
  );
}

// Disponibilidad de cada día, con el color de quien está libre
const DAY_COLORS: [number, PersonColor][] = [
  [0, 'pink'],
  [1, 'yellow'],
  [3, 'orange'],
  [5, 'blue'],
];

function CardHead({ icon, date, tint }: { icon: Icon; date: string; tint?: PersonColor }) {
  return (
    <View style={styles.cardHead}>
      <CardIcon icon={icon} tint={tint} />
      <Label style={styles.date}>{date}</Label>
    </View>
  );
}

function DatedCard({
  box,
  tint,
  icon,
  date,
  title,
  amount,
}: {
  box: Box;
  tint: PersonColor;
  icon: Icon;
  date: string;
  title: string;
  amount: string;
}) {
  return (
    <Card box={box} spread tint={tint}>
      <CardHead icon={icon} date={date} tint={tint} />
      <View style={styles.gap2}>
        <Label style={styles.size22} numberOfLines={1}>
          {title}
        </Label>
        <Label style={styles.size38}>{amount}</Label>
      </View>
    </Card>
  );
}

// ---------- Pantalla 2: un ticket escaneado que se reparte ----------

const TICKET = { left: 291, top: 40, right: 551, bottom: 530, radius: 28, tooth: 20 };

// Contorno del ticket: esquinas de arriba redondeadas y el borde de abajo en zigzag
function ticketPath() {
  const { left, top, right, bottom, radius, tooth } = TICKET;
  let d = `M${left} ${top + radius} A${radius} ${radius} 0 0 1 ${left + radius} ${top} `;
  d += `H${right - radius} A${radius} ${radius} 0 0 1 ${right} ${top + radius} V${bottom} `;
  for (let x = right; x > left; x -= tooth) {
    d += `L${Math.max(x - tooth / 2, left)} ${bottom + 16} L${Math.max(x - tooth, left)} ${bottom} `;
  }
  return `${d}Z`;
}

// Esquinas del encuadre de la cámara alrededor del ticket
function scanCorners() {
  const pad = 20;
  const len = 42;
  const l = TICKET.left - pad;
  const r = TICKET.right + pad;
  const t = TICKET.top - pad + 4;
  const b = TICKET.bottom + pad + 16;
  return [
    `M${l} ${t + len} V${t} H${l + len}`,
    `M${r - len} ${t} H${r} V${t + len}`,
    `M${l} ${b - len} V${b} H${l + len}`,
    `M${r - len} ${b} H${r} V${b - len}`,
  ].join(' ');
}

const RECEIPT_LINES: [string, string][] = [
  ['Pan', '1,20'],
  ['Leche', '0,95'],
  ['Fruta', '3,40'],
  ['Pizza', '6,90'],
];

export function ExpensesIllustration({ width }: IllustrationProps) {
  return (
    <ScaledCanvas width={width}>
      <Svg width={CANVAS_WIDTH} height={CANVAS_HEIGHT} style={StyleSheet.absoluteFill}>
        <Path
          d={ticketPath()}
          fill={Theme.surface}
          stroke={LINE}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <Path
          d={scanCorners()}
          fill="none"
          stroke={Theme.lime}
          strokeWidth={5}
          strokeLinecap="round"
        />
      </Svg>
      <Scribbles
        paths={[
          // Del ticket a la parte de Marta
          'M300 178 C272 150 262 214 238 206 M238 206 L255 193 M238 206 L256 217',
          // Del ticket a la parte de Leo
          'M300 392 C276 362 262 404 238 394 M238 394 L255 382 M238 394 L255 406',
          // Del aviso de escaneado al ticket, con un rizo
          'M712 124 C716 168 678 150 676 172 C674 192 700 190 690 176 C676 158 640 196 590 188 M590 188 L606 177 M590 188 L605 200',
          // Del ticket al balance
          'M600 300 C640 300 650 330 660 336 M660 336 L644 334 M660 336 L654 321',
        ]}
      />
      <IconBadge icon="receipt-text-outline" left={389} top={8} />

      <View style={styles.receipt}>
        <Label style={styles.receiptTitle}>TICKET</Label>
        {RECEIPT_LINES.map(([item, price]) => (
          <View key={item} style={styles.receiptLine}>
            <Label style={styles.size22}>{item}</Label>
            <Label style={styles.size22}>{price}</Label>
          </View>
        ))}
        <View style={styles.dashed} />
        <View style={styles.receiptLine}>
          <Label style={styles.receiptTotal}>TOTAL</Label>
          <Label style={styles.receiptTotal}>12,45€</Label>
        </View>
      </View>

      <Card box={{ left: 0, top: 150, width: 232, height: 116 }} tint="pink">
        <PersonShare initial="M" name="Marta" amount="6,23€" color="pink" />
      </Card>
      <Card box={{ left: 0, top: 336, width: 232, height: 116 }} tint="blue">
        <PersonShare initial="L" name="Leo" amount="6,22€" color="blue" />
      </Card>

      <Pill
        box={{ left: 598, top: 62, width: 236, height: 54 }}
        icon="line-scan"
        label="Escaneado"
        tint="blue"
      />

      <Card box={{ left: 604, top: 344, width: 222, height: 166 }} stacked>
        <Label style={styles.size22}>BALANCE</Label>
        <Label style={styles.balanceAmount}>+6,2€</Label>
        <Label style={styles.caption}>te debe Leo</Label>
      </Card>
      <Pill box={{ left: 706, top: 490, width: 122, height: 42 }} label="Saldar" />
    </ScaledCanvas>
  );
}

function PersonShare({
  initial,
  name,
  amount,
  color,
}: {
  initial: string;
  name: string;
  amount: string;
  color: PersonColor;
}) {
  return (
    <View style={styles.personRow}>
      <Avatar initial={initial} color={color} size={54} />
      <View>
        <Label style={styles.size22}>{name}</Label>
        <Label style={styles.size34}>{amount}</Label>
      </View>
    </View>
  );
}

// ---------- Pantalla 3: la semana, la lista de tareas y los turnos ----------

const WEEK: { dayIndex: number; tasks: number }[] = [
  { dayIndex: 0, tasks: 1 },
  { dayIndex: 1, tasks: 0 },
  { dayIndex: 2, tasks: 2 },
  { dayIndex: 3, tasks: 0 },
  { dayIndex: 4, tasks: 1 },
  { dayIndex: 5, tasks: 2 },
  { dayIndex: 6, tasks: 0 },
];
const TODAY_INDEX = 2;

const CHORES: { title: string; who: string; color: PersonColor; done: boolean }[] = [
  { title: 'Sacar basura', who: 'M', color: 'pink', done: true },
  { title: 'Fregar', who: 'L', color: 'blue', done: false },
  { title: 'Aspirar', who: 'A', color: 'orange', done: false },
];

export function ChoresIllustration({ width }: IllustrationProps) {
  const language = useAppLanguage();
  const weekdays = WEEKDAY_SHORT_BY_LANGUAGE[language];
  return (
    <ScaledCanvas width={width}>
      <Scribbles
        paths={[
          // De la semana a la lista
          'M236 198 C206 200 200 222 214 246 M214 246 L200 233 M214 246 L222 228',
          // De la lista al turno, con un rizo
          'M448 376 C478 380 486 350 470 338 C456 328 446 350 466 354 C486 358 496 324 516 320 M516 320 L499 313 M516 320 L502 332',
          // Del turno a los puntos
          'M760 418 C772 434 766 450 752 458 M752 458 L758 442 M752 458 L768 460',
        ]}
      />

      <Card box={{ left: 40, top: 34, width: 762, height: 158 }}>
        <View style={styles.week}>
          {WEEK.map(({ dayIndex, tasks }) => (
            <View key={dayIndex} style={styles.weekDay}>
              <Avatar initial={weekdays[dayIndex]} active={dayIndex === TODAY_INDEX} size={58} />
              <View style={styles.taskDots}>
                {Array.from({ length: tasks }, (_, dot) => (
                  <View key={dot} style={styles.taskDot} />
                ))}
              </View>
            </View>
          ))}
        </View>
      </Card>
      <IconBadge icon="calendar-check-outline" left={389} top={2} />

      <Card box={{ left: 20, top: 252, width: 424, height: 300 }}>
        <Label style={styles.size24}>Esta semana</Label>
        <View style={styles.chores}>
          {CHORES.map(({ title, who, color, done }) => (
            <View key={title} style={styles.choreRow}>
              <View style={[styles.checkbox, done && styles.checkboxDone]}>
                {done ? (
                  <MaterialCommunityIcons name="check" size={24} color={Theme.onLime} />
                ) : null}
              </View>
              <Label style={[styles.choreTitle, done && styles.choreDone]}>{title}</Label>
              <Avatar initial={who} color={color} size={42} />
            </View>
          ))}
        </View>
      </Card>

      <Card box={{ left: 524, top: 252, width: 300, height: 156 }} tint="blue">
        <Label style={styles.date}>Turno de</Label>
        <View style={styles.personRow}>
          <Avatar initial="L" color="blue" size={62} />
          <View>
            <Label style={styles.size30}>Leo</Label>
            <Label style={styles.caption}>Hoy a las 20:00</Label>
          </View>
        </View>
      </Card>

      <Card box={{ left: 548, top: 470, width: 240, height: 124 }} stacked tint="yellow">
        <View style={styles.personRow}>
          <CardIcon icon="trophy-outline" tint="yellow" />
          <View>
            <Label style={styles.size34}>+10 pts</Label>
            <Label style={styles.caption}>por tarea hecha</Label>
          </View>
        </View>
      </Card>
    </ScaledCanvas>
  );
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
  text: { fontFamily: FONT, color: INK },
  frame: {
    position: 'absolute',
    left: 75,
    top: 45,
    width: 692,
    height: 505,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: LINE,
    backgroundColor: Theme.surfaceBehind,
  },
  brand: {
    position: 'absolute',
    left: 221,
    top: 270,
    width: 400,
    textAlign: 'center',
    fontFamily: FONT,
    fontSize: 66,
    fontWeight: '800',
    letterSpacing: -1,
    color: INK,
  },
  badge: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.lime,
  },
  card: {
    position: 'absolute',
    borderRadius: 28,
    borderWidth: 2.5,
    borderColor: LINE,
    backgroundColor: Theme.surface,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  cardBehind: { backgroundColor: Theme.surfaceBehind },
  cardSpread: { justifyContent: 'space-between' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.roundButton,
  },
  avatar: { alignItems: 'center', justifyContent: 'center', backgroundColor: Theme.roundButton },
  avatarText: { fontFamily: FONT, color: Theme.text },
  avatarTextOnColor: { color: Theme.onLime },
  pill: {
    position: 'absolute',
    flexDirection: 'row',
    gap: 8,
    borderWidth: 2.5,
    borderColor: Theme.limeBorder,
    backgroundColor: Theme.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontFamily: FONT, fontSize: 19, fontWeight: '500', color: Theme.onLime },
  size22: { fontSize: 22, fontWeight: '500' },
  size24: { fontSize: 24, fontWeight: '500' },
  size30: { fontSize: 30, fontWeight: '500' },
  size34: { fontSize: 34, fontWeight: '500' },
  size38: { fontSize: 38, fontWeight: '500' },
  date: { fontSize: 16, color: Theme.textSecondary },
  caption: { marginTop: 4, fontSize: 15, color: Theme.textSecondary },
  balanceAmount: {
    marginTop: 14,
    alignSelf: 'flex-end',
    fontSize: 38,
    fontWeight: '500',
    color: Theme.lime,
  },
  gap2: { gap: 2 },
  gap10: { gap: 10 },
  row8: { flexDirection: 'row', gap: 8 },
  // Pantalla 2
  receipt: {
    position: 'absolute',
    left: TICKET.left + 26,
    top: TICKET.top + 62,
    width: TICKET.right - TICKET.left - 52,
    gap: 16,
  },
  receiptTitle: { fontSize: 20, fontWeight: '700', letterSpacing: 3, marginBottom: 6 },
  receiptLine: { flexDirection: 'row', justifyContent: 'space-between' },
  receiptTotal: { fontSize: 26, fontWeight: '800' },
  dashed: { marginTop: 10, borderTopWidth: 2.5, borderStyle: 'dashed', borderColor: LINE },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 },
  // Pantalla 3
  // Hueco arriba para la insignia del calendario, que va sobre el borde
  week: {
    marginTop: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  weekDay: { alignItems: 'center', gap: 10 },
  taskDots: { flexDirection: 'row', gap: 6, height: 10 },
  taskDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Theme.lime },
  chores: { marginTop: 22, gap: 24 },
  choreRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  checkbox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 2.5,
    borderColor: LINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxDone: { backgroundColor: Theme.lime, borderColor: Theme.limeBorder },
  choreTitle: { flex: 1, fontSize: 24, fontWeight: '500' },
  choreDone: { color: LINE, textDecorationLine: 'line-through' },
});
