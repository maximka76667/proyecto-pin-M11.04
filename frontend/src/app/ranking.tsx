import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Animated, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Text } from '@/components/localized-ui';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Glass, Overlay, RankingColors } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { useAppLanguage } from '@/lib/i18n';
import { currentMonth, monthLabel, shiftMonth, upperFirst } from '@/lib/month';

const FONT = 'Aspekta';

// GET /points/ranking: puntos del mes y totales de cada miembro de la casa
type RankingRow = {
  user_id: string;
  full_name: string;
  isCurrentUser: boolean;
  points: number;
  total_points: number;
  rank: number;
};

type RankingResponse = { month: string; ranking: RankingRow[] };

function MonthArrow({
  progress,
  direction,
  disabled,
}: {
  progress: Animated.Value;
  direction: 1 | -1;
  disabled?: boolean;
}) {
  return (
    <Animated.View
      style={[
        styles.monthArrow,
        !disabled && {
          backgroundColor: progress.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [Glass.idle, Glass.hover, Glass.pressed],
            extrapolate: 'clamp',
          }),
          transform: [
            { scale: progress.interpolate({ inputRange: [0, 1, 2], outputRange: [1, 1.1, 0.9] }) },
          ],
        },
      ]}>
      <Animated.View
        style={
          !disabled
            ? {
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1, 2],
                      outputRange: [0, 2 * direction, 2 * direction],
                      extrapolate: 'clamp',
                    }),
                  },
                ],
              }
            : undefined
        }>
        <MaterialCommunityIcons
          name={direction === 1 ? 'chevron-right' : 'chevron-left'}
          size={20}
          color={C.text}
        />
      </Animated.View>
    </Animated.View>
  );
}

export default function RankingScreen() {
  const language = useAppLanguage();
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState<RankingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (silent = false, isActive?: () => boolean) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const result = (await api(
          'GET',
          `/points/ranking?apartment_id=${encodeURIComponent(APARTMENT_ID)}&month=${month}`,
        )) as RankingResponse;
        if (!isActive || isActive()) setData(result);
      } catch (e) {
        if (!isActive || isActive()) setError(errorMessage(e));
      } finally {
        if (!isActive || isActive()) setLoading(false);
      }
    },
    [month],
  );

  // Se vuelve a cargar al volver a la pantalla (p. ej. tras verificar una tarea) y al cambiar de mes
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(false, () => active);
      return () => {
        active = false;
      };
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/chores');
  };

  const isCurrentMonth = month === currentMonth();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.accent}
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.header}>
          <BackButton onPress={goBack} />
          <Text accessibilityRole="header" style={styles.title}>
            RANKING
          </Text>
          <Text style={styles.subtitle}>Puntos mensuales de la casa</Text>
        </View>

        <View style={styles.monthNav}>
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel="Mes anterior"
            hitSlop={10}
            onPress={() => setMonth((current) => shiftMonth(current, -1))}>
            {({ progress }) => <MonthArrow progress={progress} direction={-1} />}
          </HoverPressable>
          <Text style={styles.monthTitle}>{upperFirst(monthLabel(month, language))}</Text>
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel="Mes siguiente"
            disabled={isCurrentMonth}
            hitSlop={10}
            onPress={() => setMonth((current) => shiftMonth(current, 1))}
            style={isCurrentMonth && styles.disabled}>
            {({ progress }) => (
              <MonthArrow progress={progress} direction={1} disabled={isCurrentMonth} />
            )}
          </HoverPressable>
        </View>

        {loading ? (
          <View style={styles.loading}>
            <LoadingIndicator size="large" color={C.accent} />
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {!loading && !error && data ? (
          <View style={styles.stackWrap}>
            <View style={styles.stack}>
              {data.ranking.map((row, index) => {
                const isLast = index === data.ranking.length - 1;
                const isRight = index % 2 === 0;
                const cardColor = RankingColors[index % RankingColors.length];
                const displayName = row.isCurrentUser ? `${row.full_name} (tú)` : row.full_name;
                // Son los puntos del mes elegido arriba, no los de siempre: antes decía «en total» (F5)
                const pointsText = `${row.points} ${row.points === 1 ? 'punto' : 'puntos'} ${isCurrentMonth ? 'este mes' : 'ese mes'}`;

                return (
                  <View
                    key={row.user_id}
                    style={[
                      styles.card,
                      isRight ? styles.cardRight : styles.cardLeft,
                      !isLast && styles.cardSpaced,
                      index > 0 && styles.cardOverlap,
                      { backgroundColor: cardColor, zIndex: index + 1 },
                    ]}>
                    <Text numberOfLines={2} style={styles.cardName}>
                      {displayName}
                    </Text>
                    <Text style={styles.cardPoints}>{pointsText}</Text>
                  </View>
                );
              })}
            </View>
            {data.ranking.every((row) => row.points === 0) ? (
              <Text style={styles.muted}>
                Todavía no hay puntos este mes. Se ganan cuando un compañero confirma que has hecho
                tu tarea.
              </Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 22,
  },
  header: { gap: 6 },
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    color: C.text,
  },
  monthNav: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.text,
  },
  monthArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '400',
    color: C.text,
  },
  disabled: { opacity: 0.3 },
  loading: { alignItems: 'center', paddingVertical: 40 },
  error: { fontFamily: FONT, fontSize: 14, textAlign: 'center', color: C.error },
  stackWrap: { gap: 20 },
  stack: { marginTop: 4 },
  card: {
    minHeight: 112,
    borderRadius: 20,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 22,
    gap: 4,
  },
  cardRight: { alignSelf: 'flex-end', width: '70%' },
  cardLeft: { alignSelf: 'flex-start', width: '76%' },
  // Margen inferior extra cuando otra tarjeta monta por encima, para que no tape los textos
  cardSpaced: { paddingBottom: 42 },
  cardOverlap: {
    marginTop: -24,
    boxShadow: [{ offsetX: 0, offsetY: -4, blurRadius: 12, color: Overlay.tint }],
  },
  cardName: {
    fontFamily: FONT,
    fontSize: 26,
    lineHeight: 31,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: C.onPrimary,
  },
  cardPoints: {
    fontFamily: FONT,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
    color: C.onPrimary,
  },
  muted: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 18,
    textAlign: 'center',
    color: C.secondary,
  },
});
