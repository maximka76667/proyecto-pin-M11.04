import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Modal, PaperButton, Pressable, Text } from '@/components/localized-ui';
import { Toast, useToast } from '@/components/toast';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { LoadingIndicator } from '@/components/loading-indicator';

import { ExpensePalette as Palette } from '@/constants/expense-palette';
import { Radius } from '@/constants/onboarding';
import { Overlay } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { formatEuros } from '@/lib/expenses';
import { initialOf } from '@/lib/members';
import { useAppLanguage } from '@/lib/i18n';

type Accion = 'marcar_pagado' | 'confirmar_pago' | 'rechazar_pago';

// El backend decide el rol del usuario y qué puede hacer en cada deuda: aquí solo se pinta
type Deuda = {
  deudorId: string;
  deudor: string;
  acreedorId: string;
  acreedor: string;
  monto: number;
  estado: 'por_pagar' | 'pendiente_confirmacion';
  pagoPendienteId: string | null;
  rol: 'deudor' | 'acreedor' | 'ajeno';
  acciones: Accion[];
};

// Sin Palette.mint: es el fondo de la fila y el avatar desaparecería
const AVATAR_COLORS = [Palette.peach, Palette.sun, Palette.surface];
const FONT = 'Aspekta';

const TEXTOS: Record<Accion, { boton: string; titulo: string; confirmar: string; hecho: string }> =
  {
    marcar_pagado: {
      boton: 'He realizado el pago',
      titulo: '¿Has realizado el pago?',
      confirmar: 'Sí, lo he pagado',
      hecho: 'Aviso enviado',
    },
    confirmar_pago: {
      boton: 'Confirmar pago recibido',
      titulo: '¿Confirmas que has recibido el pago?',
      confirmar: 'Confirmar',
      hecho: 'Pago confirmado ✓',
    },
    rechazar_pago: {
      boton: 'No lo he recibido',
      titulo: '¿No te ha llegado el pago?',
      confirmar: 'Rechazar',
      hecho: 'Pago rechazado',
    },
  };

// Un par deudor-acreedor puede tener a la vez su deuda y un aviso que ya no encaja con ella
function debtKey(deuda: Deuda) {
  return `${deuda.deudorId}-${deuda.acreedorId}-${deuda.pagoPendienteId ?? 'deuda'}`;
}

function Avatar({ id, name }: { id: string; name: string }) {
  const hash = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const initial = initialOf(name);

  return (
    <View style={[styles.avatar, { backgroundColor: AVATAR_COLORS[hash % AVATAR_COLORS.length] }]}>
      <Text style={styles.avatarText}>{initial}</Text>
    </View>
  );
}

function DebtText({ deuda }: { deuda: Deuda }) {
  const language = useAppLanguage();
  const pendiente = deuda.estado === 'pendiente_confirmacion';
  const deudor = <Text style={styles.bold}>{deuda.deudor}</Text>;
  const acreedor = <Text style={styles.bold}>{deuda.acreedor}</Text>;

  let frase: ReactNode;
  let estado: string | null;

  if (deuda.rol === 'deudor') {
    if (pendiente) {
      switch (language) {
        case 'en':
          frase = <>You paid {acreedor}</>;
          break;
        case 'eu':
          frase = <>Ordaindu diozu: {acreedor}</>;
          break;
        case 'va':
          frase = <>Has pagat a {acreedor}</>;
          break;
        case 'pl':
          frase = <>Zapłacono: {acreedor}</>;
          break;
        case 'ru':
          frase = <>Вы заплатили: {acreedor}</>;
          break;
        default:
          frase = <>Has pagado a {acreedor}</>;
      }
    } else {
      switch (language) {
        case 'en':
          frase = <>You pay {acreedor}</>;
          break;
        case 'eu':
          frase = <>Ordaindu behar diozu: {acreedor}</>;
          break;
        case 'va':
          frase = <>Pagues a {acreedor}</>;
          break;
        case 'pl':
          frase = <>Płacisz: {acreedor}</>;
          break;
        case 'ru':
          frase = <>Вы платите: {acreedor}</>;
          break;
        default:
          frase = <>Pagas a {acreedor}</>;
      }
    }
    estado = pendiente ? 'Pendiente de que lo confirme' : null;
  } else if (deuda.rol === 'acreedor') {
    if (pendiente) {
      switch (language) {
        case 'en':
          frase = <>{deudor} paid you</>;
          break;
        case 'eu':
          frase = <>{deudor} · ordaindu dizu</>;
          break;
        case 'va':
          frase = <>{deudor} t&apos;ha pagat</>;
          break;
        case 'pl':
          frase = <>{deudor} — zapłacono</>;
          break;
        case 'ru':
          frase = <>{deudor} — оплачено</>;
          break;
        default:
          frase = <>{deudor} te ha pagado</>;
      }
    } else {
      switch (language) {
        case 'en':
          frase = <>{deudor} pays you</>;
          break;
        case 'eu':
          frase = <>{deudor} · ordaindu behar dizu</>;
          break;
        case 'va':
          frase = <>{deudor} et paga</>;
          break;
        case 'pl':
          frase = <>{deudor} płaci Ci</>;
          break;
        case 'ru':
          frase = <>{deudor} платит вам</>;
          break;
        default:
          frase = <>{deudor} te paga</>;
      }
    }
    estado = pendiente ? 'Confírmalo cuando lo recibas' : 'Esperando su pago';
  } else {
    switch (language) {
      case 'en':
        frase = (
          <>
            {deudor} pays {acreedor}
          </>
        );
        break;
      case 'eu':
        frase = (
          <>
            {deudor} → {acreedor}
          </>
        );
        break;
      case 'va':
        frase = (
          <>
            {deudor} paga a {acreedor}
          </>
        );
        break;
      case 'pl':
        frase = (
          <>
            {deudor} płaci: {acreedor}
          </>
        );
        break;
      case 'ru':
        frase = (
          <>
            {deudor} платит: {acreedor}
          </>
        );
        break;
      default:
        frase = (
          <>
            {deudor} paga a {acreedor}
          </>
        );
    }
    estado = pendiente ? 'Pendiente de confirmar' : null;
  }

  return (
    <View style={styles.rowInfo}>
      {/* Un nombre larguísimo sin espacios ocupaba 5 líneas: como en Inicio y Miembros, se corta */}
      <Text style={styles.rowText} numberOfLines={2}>
        {frase}
      </Text>
      {estado ? (
        <View style={styles.statusRow}>
          {pendiente ? (
            <MaterialCommunityIcons name="clock-outline" size={13} color={Palette.textSecondary} />
          ) : null}
          <Text style={styles.rowStatus}>{estado}</Text>
        </View>
      ) : null}
    </View>
  );
}

function DialogText({ accion, deuda }: { accion: Accion; deuda: Deuda }) {
  const language = useAppLanguage();
  const monto = <Text style={styles.bold}>{formatEuros(deuda.monto)}</Text>;
  const acreedor = <Text style={styles.bold}>{deuda.acreedor}</Text>;
  const deudor = <Text style={styles.bold}>{deuda.deudor}</Text>;

  if (accion === 'marcar_pagado') {
    switch (language) {
      case 'en':
        return (
          <Text style={styles.dialogText}>
            You will notify {acreedor} that you paid {monto}. It will stay pending until they
            confirm.
          </Text>
        );
      case 'eu':
        return (
          <Text style={styles.dialogText}>
            {acreedor} jakinaraziko diozu {monto} ordaindu diozula. Zain geratuko da berretsi arte.
          </Text>
        );
      case 'va':
        return (
          <Text style={styles.dialogText}>
            Avisaràs {acreedor} que li has pagat {monto}. Quedarà pendent fins que ho confirme.
          </Text>
        );
      case 'pl':
        return (
          <Text style={styles.dialogText}>
            Powiadomisz {acreedor}, że zapłacono {monto}. Płatność pozostanie oczekująca do czasu
            potwierdzenia.
          </Text>
        );
      case 'ru':
        return (
          <Text style={styles.dialogText}>
            Вы уведомите {acreedor} об оплате {monto}. Платёж останется в ожидании до подтверждения.
          </Text>
        );
      default:
        return (
          <Text style={styles.dialogText}>
            Vas a avisar a {acreedor} de que le has pagado {monto}. Quedará pendiente hasta que lo
            confirme.
          </Text>
        );
    }
  }
  if (accion === 'confirmar_pago') {
    switch (language) {
      case 'en':
        return (
          <Text style={styles.dialogText}>
            {deudor} paid you {monto}. Your balance will update.
          </Text>
        );
      case 'eu':
        return (
          <Text style={styles.dialogText}>
            {deudor}: {monto} ordaindu dizu. Zure balantzea eguneratuko da.
          </Text>
        );
      case 'va':
        return (
          <Text style={styles.dialogText}>
            {deudor} t&apos;ha pagat {monto}. El teu balanç s&apos;actualitzarà.
          </Text>
        );
      case 'pl':
        return (
          <Text style={styles.dialogText}>
            {deudor} — potwierdzasz otrzymanie {monto}. Twój bilans zostanie zaktualizowany.
          </Text>
        );
      case 'ru':
        return (
          <Text style={styles.dialogText}>
            {deudor} — вы подтверждаете получение {monto}. Ваш баланс обновится.
          </Text>
        );
      default:
        return (
          <Text style={styles.dialogText}>
            {deudor} te ha pagado {monto}. Tu balance se actualizará.
          </Text>
        );
    }
  }
  switch (language) {
    case 'en':
      return (
        <Text style={styles.dialogText}>
          The notice from {deudor} will be dismissed and the debt will return to pending.
        </Text>
      );
    case 'eu':
      return (
        <Text style={styles.dialogText}>
          {deudor} bidalitako abisua baztertuko da eta zorra ordaintzeko zain geratuko da berriro.
        </Text>
      );
    case 'va':
      return (
        <Text style={styles.dialogText}>
          Es descartarà l&apos;avís de {deudor} i el deute tornarà a estar pendent de pagament.
        </Text>
      );
    case 'pl':
      return (
        <Text style={styles.dialogText}>
          Powiadomienie od {deudor} zostanie odrzucone, a dług wróci do oczekujących.
        </Text>
      );
    case 'ru':
      return (
        <Text style={styles.dialogText}>
          Уведомление от {deudor} будет отклонено, и долг снова станет ожидающим оплаты.
        </Text>
      );
    default:
      return (
        <Text style={styles.dialogText}>
          Se descartará el aviso de {deudor} y la deuda volverá a estar pendiente de pago.
        </Text>
      );
  }
}

export function SettleUpCard({
  apartmentId,
  refreshKey,
  paymentId,
  onSettled,
}: {
  apartmentId: string;
  refreshKey: number;
  paymentId?: string;
  onSettled: () => void;
}) {
  // null = la lista no se ha podido cargar; [] = cargada y sin ninguna deuda pendiente
  const [deudas, setDeudas] = useState<Deuda[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // «¿Por qué?» de la nota de las deudas simplificadas
  const [whyOpen, setWhyOpen] = useState(false);
  // Se guarda la deuda al abrir el diálogo para que su contenido no cambie mientras
  // se cierra ni cuando la lista se recarga después de confirmar
  const [dialogo, setDialogo] = useState<{
    accion: Accion;
    deuda: Deuda;
  } | null>(null);
  const [dialogoVisible, setDialogoVisible] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // Sube cuando una acción falla, para recargar la lista (F12): si el backend responde 409 «El
  // balance ha cambiado» o 404, la tarjeta seguía con el importe viejo y reintentar daba el mismo
  // error. El mensaje se guarda aparte porque una carga correcta borra el error
  const [reloadKey, setReloadKey] = useState(0);
  const errorTrasRecargar = useRef('');
  const toast = useToast();

  useEffect(() => {
    // Una respuesta que llega después de cambiar de casa o de recargar otra vez no pisa la nueva
    let activo = true;
    const loadDeudas = async () => {
      try {
        const data: Deuda[] = await api(
          'GET',
          `/transactions/${encodeURIComponent(apartmentId)}/settle-up`,
        );
        if (!activo) return;
        // Solo se muestran los pagos que afectan a la cuenta de quien está usando la app.
        const personales = data.filter((deuda) => deuda.rol !== 'ajeno');
        setDeudas(personales);
        const notificado = personales.find(
          (deuda) => deuda.pagoPendienteId === paymentId && deuda.acciones.length > 0,
        );
        // si solo hay una deuda con la que puedas hacer algo, se preselecciona
        const accionables = personales.filter((deuda) => deuda.acciones.length > 0);
        setSelectedKey(
          notificado
            ? debtKey(notificado)
            : accionables.length === 1
              ? debtKey(accionables[0])
              : null,
        );
        setError(errorTrasRecargar.current);
        errorTrasRecargar.current = '';
      } catch (e) {
        if (!activo) return;
        // sin lista no se puede dar por hecho que las cuentas estén saldadas
        errorTrasRecargar.current = '';
        setDeudas(null);
        setError(errorMessage(e));
      } finally {
        if (activo) setLoading(false);
      }
    };

    void loadDeudas();
    return () => {
      activo = false;
    };
  }, [apartmentId, paymentId, refreshKey, reloadKey]);

  const listaDeudas = deudas ?? [];
  const selected = listaDeudas.find((deuda) => debtKey(deuda) === selectedKey) ?? null;
  const hayAccionables = listaDeudas.some((deuda) => deuda.acciones.length > 0);

  // Cerrar el diálogo de confirmación, salvo mientras se envía la acción
  const cerrarDialogo = () => {
    if (!enviando) setDialogoVisible(false);
  };

  const ejecutar = async () => {
    if (!dialogo) return;
    const { accion, deuda } = dialogo;
    setEnviando(true);
    try {
      if (accion === 'marcar_pagado') {
        await api('POST', `/transactions/${encodeURIComponent(apartmentId)}/settle`, {
          acreedor_id: deuda.acreedorId,
          amount: deuda.monto.toFixed(2),
        });
      } else if (deuda.pagoPendienteId) {
        const paso = accion === 'confirmar_pago' ? 'confirm' : 'reject';
        await api('POST', `/transactions/${encodeURIComponent(deuda.pagoPendienteId)}/${paso}`);
      }
      toast.show(TEXTOS[accion].hecho);
      setDialogoVisible(false);
      onSettled();
    } catch (e) {
      setDialogoVisible(false);
      const message = errorMessage(e);
      setError(message);
      errorTrasRecargar.current = message;
      setReloadKey((key) => key + 1);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View style={styles.card}>
      {/* Mismo título que «MOVIMIENTOS» y «BALANCE JOMIS» de la pantalla de Gastos */}
      <Text style={styles.title} accessibilityRole="header">
        DEUDAS
      </Text>

      {loading ? (
        // Dos filas como las de verdad: los dos círculos, la flecha, el texto y la cantidad
        <Skeleton label="Cargando deudas" style={styles.list}>
          {[0, 1].map((i) => (
            <View key={i} style={[styles.row, styles.skeletonRow]}>
              <SkeletonBlock style={styles.skeletonAvatar} />
              <SkeletonBlock style={styles.skeletonArrow} />
              <SkeletonBlock style={styles.skeletonAvatar} />
              <View style={styles.rowInfo}>
                <SkeletonBlock style={styles.skeletonText} />
                <SkeletonBlock style={styles.skeletonStatus} />
              </View>
              <SkeletonBlock style={styles.skeletonAmount} />
            </View>
          ))}
        </Skeleton>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!loading && deudas === null ? (
        <View style={styles.empty}>
          <MaterialCommunityIcons name="alert-circle-outline" size={22} color={Palette.error} />
          <Text style={styles.muted}>No se han podido cargar las deudas pendientes.</Text>
        </View>
      ) : null}

      {!loading && deudas !== null && deudas.length === 0 ? (
        <View style={styles.empty}>
          <MaterialCommunityIcons name="check-circle-outline" size={22} color={Palette.primary} />
          <Text style={styles.muted}>No tienes deudas ni pagos por confirmar.</Text>
        </View>
      ) : null}

      {listaDeudas.length > 0 ? (
        <>
          {/* Con las deudas simplificadas se puede pagar a quien no apuntó el gasto (H44) */}
          {/* Corto porque sale cada vez que se abre; el ejemplo, solo para quien lo pida */}
          <View style={styles.noteBox}>
            <Text style={styles.simplifiedNote}>
              Para hacer menos pagos, a veces pagas a alguien que no apuntó tu gasto.{' '}
              <Text
                accessibilityRole="button"
                aria-expanded={whyOpen}
                onPress={() => setWhyOpen((open) => !open)}
                style={styles.whyLink}>
                {whyOpen ? 'Ocultar' : '¿Por qué?'}
              </Text>
            </Text>
            {whyOpen ? (
              <Text style={styles.simplifiedNote}>
                Si debes 10 € a Ana y Ana debe 10 € a Luis, pagas tú a Luis y todos quedáis en paz.
              </Text>
            ) : null}
          </View>
          <View style={styles.list}>
            {listaDeudas.map((deuda) => {
              const key = debtKey(deuda);
              const selectable = deuda.acciones.length > 0;
              const isSelected = key === selectedKey;

              return (
                <Pressable
                  accessibilityRole="radio"
                  aria-checked={isSelected}
                  key={key}
                  disabled={!selectable}
                  onPress={() => setSelectedKey(key)}
                  style={({ pressed }) => [
                    styles.row,
                    isSelected && styles.rowSelected,
                    !selectable && styles.rowDisabled,
                    pressed && styles.pressed,
                  ]}>
                  <Avatar id={deuda.deudorId} name={deuda.deudor} />
                  <MaterialCommunityIcons name="chevron-right" size={20} color={Palette.primary} />
                  <Avatar id={deuda.acreedorId} name={deuda.acreedor} />
                  <DebtText deuda={deuda} />
                  <Text style={styles.amount}>{formatEuros(deuda.monto)}</Text>
                </Pressable>
              );
            })}
          </View>

          {hayAccionables ? (
            <View style={styles.actions}>
              {selected ? (
                selected.acciones.map((accion) => {
                  const secundaria = accion === 'rechazar_pago';

                  return (
                    <Pressable
                      accessibilityRole="button"
                      key={accion}
                      onPress={() => {
                        setDialogo({ accion, deuda: selected });
                        setDialogoVisible(true);
                      }}
                      disabled={enviando}
                      style={({ pressed }) => [
                        secundaria ? styles.secondaryButton : styles.button,
                        enviando && styles.buttonDisabled,
                        pressed && styles.pressed,
                      ]}>
                      {enviando && dialogo?.accion === accion ? (
                        <LoadingIndicator color={secundaria ? Palette.error : Palette.onPrimary} />
                      ) : (
                        <Text style={secundaria ? styles.secondaryButtonText : styles.buttonText}>
                          {TEXTOS[accion].boton}
                        </Text>
                      )}
                    </Pressable>
                  );
                })
              ) : (
                <View style={[styles.button, styles.buttonDisabled]}>
                  <Text style={styles.buttonText}>Selecciona una deuda</Text>
                </View>
              )}
            </View>
          ) : (
            <Text style={styles.muted}>No tienes ningún pago que marcar ni confirmar.</Text>
          )}
        </>
      ) : null}

      {/* Modal de React Native y no Dialog de react-native-paper: el de Paper no es accesible
          (lo dice su propio código) y en la web no se anunciaba como diálogo (RNF-02,
          hallazgo 12). Mismo contenido y mismos botones; aria-label = su título */}
      <Modal
        visible={dialogoVisible}
        transparent
        animationType="fade"
        onRequestClose={cerrarDialogo}
        aria-label={dialogo ? TEXTOS[dialogo.accion].titulo : undefined}>
        {/* Tocar fuera la cierra. Eran dos Pressable, uno dentro del otro: en iOS un pulsable es un
            único elemento para VoiceOver, que leía todo de un tirón y no llegaba a sus botones.
            Ahora el fondo es un botón «Cerrar» detrás y el diálogo, una vista normal (RNF-02, hallazgo 33) */}
        <View style={styles.dialogBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
            style={StyleSheet.absoluteFill}
            onPress={cerrarDialogo}
          />
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{dialogo ? TEXTOS[dialogo.accion].titulo : ''}</Text>
            {dialogo ? <DialogText accion={dialogo.accion} deuda={dialogo.deuda} /> : null}
            <View style={styles.dialogActions}>
              <PaperButton
                onPress={() => setDialogoVisible(false)}
                disabled={enviando}
                textColor={Palette.textSecondary}>
                Cancelar
              </PaperButton>
              <PaperButton
                onPress={ejecutar}
                loading={enviando}
                disabled={enviando}
                textColor={dialogo?.accion === 'rechazar_pago' ? Palette.error : Palette.primary}>
                {dialogo ? TEXTOS[dialogo.accion].confirmar : ''}
              </PaperButton>
            </View>
          </View>
        </View>
      </Modal>

      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide} duration={3000}>
        {toast.text}
      </Toast>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 16,
    backgroundColor: Palette.surface,
  },
  // Las letras siguen a la pantalla de Gastos (300–500): en negrita la tarjeta parecía de otra app
  title: {
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '400',
    lineHeight: 30,
    letterSpacing: -0.3,
    color: Palette.text,
  },
  list: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 14,
    backgroundColor: Palette.mint,
  },
  skeletonRow: { backgroundColor: 'transparent', borderColor: Palette.segment },
  skeletonAvatar: { width: 36, height: 36, borderRadius: 18 },
  skeletonArrow: { width: 14, height: 4, borderRadius: 2 },
  skeletonText: { width: '80%', height: 11, borderRadius: 6 },
  skeletonStatus: { width: '50%', marginTop: 6 },
  skeletonAmount: { width: 52, height: 14, borderRadius: 7 },
  rowSelected: {
    borderColor: Palette.primary,
  },
  rowDisabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.85,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: Palette.text,
  },
  rowInfo: {
    flex: 1,
    marginLeft: 4,
    gap: 2,
  },
  rowText: {
    fontFamily: FONT,
    fontSize: 14,
    color: Palette.text,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowStatus: {
    fontFamily: FONT,
    fontSize: 12,
    color: Palette.textSecondary,
  },
  bold: {
    fontWeight: '600',
  },
  amount: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '500',
    color: Palette.primary,
  },
  actions: {
    gap: 10,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    borderRadius: Radius.button,
    backgroundColor: Palette.primary,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '500',
    color: Palette.onPrimary,
  },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.surface,
  },
  secondaryButtonText: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '500',
    color: Palette.error,
  },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteBox: { gap: 4 },
  whyLink: { fontWeight: '500', color: Palette.text, textDecorationLine: 'underline' },
  simplifiedNote: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 19,
    color: Palette.textSecondary,
  },
  muted: {
    fontFamily: FONT,
    flex: 1,
    fontSize: 14,
    color: Palette.textSecondary,
  },
  error: {
    fontFamily: FONT,
    fontSize: 14,
    color: Palette.error,
  },
  dialogBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: Overlay.backdrop,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    gap: 16,
    padding: 24,
    paddingBottom: 12,
    backgroundColor: Palette.surface,
    borderRadius: 16,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  dialogTitle: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '500',
    color: Palette.text,
  },
  dialogText: {
    fontFamily: FONT,
    fontSize: 15,
    lineHeight: 22,
    color: Palette.text,
  },
});
