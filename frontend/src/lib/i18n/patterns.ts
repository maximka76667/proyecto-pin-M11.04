import { translateSpanishShortDate } from './dates';
import type { NonSpanishLanguage } from './types';

export type PluralCategory = 'one' | 'few' | 'many' | 'other';

// Reglas CLDR exactas de plurales para nuestros 6 idiomas (polaco y ruso distinguen 1 / 2-4 / 5+)
export function pluralCategory(count: number, lang: NonSpanishLanguage): PluralCategory {
  const n = Math.abs(Math.trunc(count));
  if (lang === 'pl') {
    if (n === 1) return 'one';
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
    return 'many';
  }
  if (lang === 'ru') {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'one';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
    return 'many';
  }
  return n === 1 ? 'one' : 'other';
}

function pickPlural(
  count: number,
  lang: NonSpanishLanguage,
  forms: Record<NonSpanishLanguage, { one: string; few?: string; many?: string; other?: string }>,
): string {
  const f = forms[lang];
  const cat = pluralCategory(count, lang);
  if (cat === 'one') return f.one;
  if (cat === 'few' && f.few) return f.few;
  if (cat === 'many' && f.many) return f.many;
  return f.other ?? f.many ?? f.one;
}

// Traduce el destino de un gasto en notificaciones del backend cuando no tiene concepto libre:
// «la compra», «los suministros», «el hogar», «ocio», «un gasto». Si va entre «…» es texto libre
// escrito por un usuario y se deja tal cual.
const BACKEND_EXPENSE_FALLBACKS: Record<string, Record<NonSpanishLanguage, string>> = {
  'la compra': {
    en: 'groceries',
    va: 'la compra',
    eu: 'erosketa',
    pl: 'zakupy',
    ru: 'покупки',
  },
  'los suministros': {
    en: 'utilities',
    va: 'els subministraments',
    eu: 'hornidurak',
    pl: 'rachunki',
    ru: 'коммуналку',
  },
  'el hogar': {
    en: 'home',
    va: 'la llar',
    eu: 'etxea',
    pl: 'dom',
    ru: 'дом',
  },
  ocio: {
    en: 'leisure',
    va: 'oci',
    eu: 'aisia',
    pl: 'rozrywkę',
    ru: 'досуг',
  },
  'un gasto': {
    en: 'an expense',
    va: 'una despesa',
    eu: 'gastu bat',
    pl: 'wydatek',
    ru: 'расход',
  },
};

function translateExpenseRef(ref: string, lang: NonSpanishLanguage): string {
  return BACKEND_EXPENSE_FALLBACKS[ref]?.[lang] ?? ref;
}

function translateWhenWord(word: string, lang: NonSpanishLanguage): string {
  if (word === 'hoy') {
    return { en: 'today', va: 'hui', eu: 'gaur', pl: 'dzisiaj', ru: 'сегодня' }[lang];
  }
  return { en: 'tomorrow', va: 'demà', eu: 'bihar', pl: 'jutro', ru: 'завтра' }[lang];
}

function translateActor(name: string, lang: NonSpanishLanguage): string {
  if (name === 'Un compañero') {
    return {
      en: 'A roommate',
      va: 'Un company',
      eu: 'Pisukide batek',
      pl: 'Współlokator',
      ru: 'Сосед',
    }[lang];
  }
  if (name === 'un compañero') {
    return {
      en: 'a roommate',
      va: 'un company',
      eu: 'pisukide bati',
      pl: 'współlokatora',
      ru: 'соседу',
    }[lang];
  }
  if (name === 'otra persona') {
    return {
      en: 'someone else',
      va: 'una altra persona',
      eu: 'beste pertsona batek',
      pl: 'ktoś inny',
      ru: 'кто-то другой',
    }[lang];
  }
  return name;
}

// Traduce franjas como «12 nov · 18:00» dentro de los avisos e intercambios
function translateSlot(slot: string, lang: NonSpanishLanguage): string {
  const parts = slot.split(' · ');
  if (parts.length === 2) {
    return `${translateSpanishShortDate(parts[0], lang)} · ${parts[1]}`;
  }
  return translateSpanishShortDate(slot, lang);
}

// Traduce el texto de la app que se construye con variables o proviene del backend
export function translatePattern(
  text: string,
  lang: NonSpanishLanguage,
  translateExact: (s: string) => string,
): string | null {
  let m: RegExpMatchArray | null;

  // ── 1. Mensajes de balance del backend (GET /transactions/:id/my-summary) ───────────────
  if ((m = text.match(/^En total, debes (.+?) para saldar cuentas\.$/))) {
    const amount = m[1];
    return {
      en: `In total, you owe ${amount} to settle up.`,
      va: `En total, deus ${amount} per a saldar comptes.`,
      eu: `Guztira, ${amount} zor duzu kontuak kitatzeko.`,
      pl: `Łącznie jesteś winien/winna ${amount}, aby się rozliczyć.`,
      ru: `Итого вы должны ${amount} для расчёта.`,
    }[lang];
  }
  if ((m = text.match(/^En total, tienes (.+?) pendientes de cobro\.$/))) {
    const amount = m[1];
    return {
      en: `In total, you are owed ${amount}.`,
      va: `En total, tens ${amount} pendents de cobrament.`,
      eu: `Guztira, ${amount} duzu kobratzeko zain.`,
      pl: `Łącznie należy Ci się ${amount}.`,
      ru: `Итого вам должны ${amount}.`,
    }[lang];
  }
  if (text === 'Estás al día en tus pagos.') {
    return {
      en: 'You are all caught up on your payments.',
      va: 'Estàs al dia en els teus pagaments.',
      eu: 'Egunean zaude zure ordainketekin.',
      pl: 'Wszystkie Twoje płatności są uregulowane.',
      ru: 'У вас нет задолженностей.',
    }[lang];
  }

  // ── 2. Las 14 plantillas de notificaciones del backend (conservando nombres/títulos) ────
  // 2.1 task_assigned
  if ((m = text.match(/^(.+) te ha asignado «(.+)» para el (.+) a las (\d{2}:\d{2})\.$/))) {
    const [, rawName, task, rawDate, time] = m;
    const name = translateActor(rawName, lang);
    const date = translateSpanishShortDate(rawDate, lang);
    return {
      en: `${name} assigned you "${task}" for ${date} at ${time}.`,
      va: `${name} t'ha assignat «${task}» per al ${date} a les ${time}.`,
      eu: `${name}(e)k «${task}» esleitu dizu ${date} egunean ${time}(e)tan egiteko.`,
      pl: `${name} przydzielił(a) Ci „${task}” na ${date} o ${time}.`,
      ru: `${name} назначил(а) вам «${task}» на ${date} в ${time}.`,
    }[lang];
  }

  // 2.2 task_due_soon
  if ((m = text.match(/^«(.+)» vence (hoy|mañana) a las (\d{2}:\d{2})\.$/))) {
    const [, task, when, time] = m;
    const w = translateWhenWord(when, lang);
    return {
      en: `"${task}" is due ${w} at ${time}.`,
      va: `«${task}» venç ${w} a les ${time}.`,
      eu: `«${task}» ${w} ${time}(e)tan amaitzen da.`,
      pl: `Termin zadania „${task}” upływa ${w} o ${time}.`,
      ru: `Срок задачи «${task}» — ${w} в ${time}.`,
    }[lang];
  }

  // 2.3 swap_requested
  if (
    (m = text.match(
      /^(.+) te propone cambiar su «(.+)» \(([^)]+)\) por tu «(.+)» \(([^)]+)\)\.$/,
    ))
  ) {
    const [, name, offered, offeredSlot, requested, requestedSlot] = m;
    const s1 = translateSlot(offeredSlot, lang);
    const s2 = translateSlot(requestedSlot, lang);
    return {
      en: `${name} wants to swap their "${offered}" (${s1}) for your "${requested}" (${s2}).`,
      va: `${name} et proposa canviar la seua «${offered}» (${s1}) per la teua «${requested}» (${s2}).`,
      eu: `${name}(e)k bere «${offered}» (${s1}) zure «${requested}» (${s2}) zereginarekin trukatzea proposatzen dizu.`,
      pl: `${name} proponuje zamianę swojego zadania „${offered}” (${s1}) na Twoje „${requested}” (${s2}).`,
      ru: `${name} предлагает обменять «${offered}» (${s1}) на вашу задачу «${requested}» (${s2}).`,
    }[lang];
  }

  // 2.4 swap_accepted
  if (
    (m = text.match(
      /^(.+) ha aceptado el intercambio: ahora te toca «(.+)» \(([^)]+)\) en lugar de «(.+)»\.$/,
    ))
  ) {
    const [, name, nextTask, nextSlot, prevTask] = m;
    const slot = translateSlot(nextSlot, lang);
    return {
      en: `${name} accepted the swap: you now have "${nextTask}" (${slot}) instead of "${prevTask}".`,
      va: `${name} ha acceptat l'intercanvi: ara et toca «${nextTask}» (${slot}) en lloc de «${prevTask}».`,
      eu: `${name}(e)k trukea onartu du: orain «${nextTask}» (${slot}) dagokizu «${prevTask}» zereginaren ordez.`,
      pl: `${name} zaakceptował(a) zamianę: masz teraz „${nextTask}” (${slot}) zamiast „${prevTask}”.`,
      ru: `${name} принял(а) обмен: теперь ваша задача «${nextTask}» (${slot}) вместо «${prevTask}».`,
    }[lang];
  }

  // 2.5 swap_rejected
  if (
    (m = text.match(
      /^(.+) ha rechazado cambiar su «(.+)» por tu «(.+)»\. Tu tarea sigue siendo tuya\.$/,
    ))
  ) {
    const [, name, theirTask, myTask] = m;
    return {
      en: `${name} rejected swapping their "${theirTask}" for your "${myTask}". Your chore remains yours.`,
      va: `${name} ha rebutjat canviar la seua «${theirTask}» per la teua «${myTask}». La teua tasca continua sent teua.`,
      eu: `${name}(e)k bere «${theirTask}» zure «${myTask}» zereginarekin trukatzea baztertu du. Zure zeregina zurea da oraindik.`,
      pl: `${name} odrzucił(a) zamianę „${theirTask}” na „${myTask}”. Twoje zadanie nadal należy do Ciebie.`,
      ru: `${name} отклонил(а) обмен «${theirTask}» на «${myTask}». Ваша задача осталась за вами.`,
    }[lang];
  }

  // 2.6 verification_requested (normal)
  if (
    (m = text.match(
      /^(.+) ha marcado «(.+)» como hecha\. Te toca confirmarla o rechazarla\.$/,
    ))
  ) {
    const [, rawName, task] = m;
    const name = translateActor(rawName, lang);
    return {
      en: `${name} marked "${task}" as done. It's your turn to confirm or reject it.`,
      va: `${name} ha marcat «${task}» com a feta. Et toca confirmar-la o rebutjar-la.`,
      eu: `${name}(e)k «${task}» eginda bezala markatu du. Zuri dagokizu berrestea edo baztertzea.`,
      pl: `${name} oznaczył(a) „${task}” jako zrobione. Twoja kolej na potwierdzenie lub odrzucenie.`,
      ru: `${name} отметил(а) «${task}» как выполненную. Подтвердите или отклоните её.`,
    }[lang];
  }

  // 2.7 verification_requested (reassigned)
  if (
    (m = text.match(
      /^Te toca verificar «(.+)» de (.+): el verificador anterior no respondió a tiempo\.$/,
    ))
  ) {
    const [, task, rawName] = m;
    const name = translateActor(rawName, lang);
    return {
      en: `It's your turn to verify "${task}" by ${name}: the previous verifier didn't respond in time.`,
      va: `Et toca verificar «${task}» de ${name}: el verificador anterior no va respondre a temps.`,
      eu: `Zuri dagokizu ${name}(r)en «${task}» egiaztatzea: aurreko egiaztatzaileak ez du garaiz erantzun.`,
      pl: `Twoja kolej na weryfikację zadania „${task}” (${name}): poprzedni weryfikator nie odpowiedział na czas.`,
      ru: `Вам нужно проверить «${task}» (${name}): предыдущий проверяющий не ответил вовремя.`,
    }[lang];
  }

  // 2.8 verification_approved (with points)
  if ((m = text.match(/^(.+) ha confirmado «(.+)»\. Has ganado (\d+) puntos?\.$/))) {
    const [, rawName, task, ptsRaw] = m;
    const name = translateActor(rawName, lang);
    const pts = Number(ptsRaw);
    const unit = pickPlural(pts, lang, {
      en: { one: 'point', other: 'points' },
      va: { one: 'punt', other: 'punts' },
      eu: { one: 'puntu', other: 'puntu' },
      pl: { one: 'punkt', few: 'punkty', many: 'punktów' },
      ru: { one: 'балл', few: 'балла', many: 'баллов' },
    });
    return {
      en: `${name} confirmed "${task}". You earned ${pts} ${unit}.`,
      va: `${name} ha confirmat «${task}». Has guanyat ${pts} ${unit}.`,
      eu: `${name}(e)k «${task}» berretsi du. ${pts} ${unit} irabazi dituzu.`,
      pl: `${name} potwierdził(a) „${task}”. Zdobywasz ${pts} ${unit}.`,
      ru: `${name} подтвердил(а) «${task}». Вы получили ${pts} ${unit}.`,
    }[lang];
  }

  // 2.9 verification_approved (without points)
  if ((m = text.match(/^(.+) ha confirmado «(.+)»\.$/))) {
    const [, rawName, task] = m;
    const name = translateActor(rawName, lang);
    return {
      en: `${name} confirmed "${task}".`,
      va: `${name} ha confirmat «${task}».`,
      eu: `${name}(e)k «${task}» berretsi du.`,
      pl: `${name} potwierdził(a) „${task}”.`,
      ru: `${name} подтвердил(а) «${task}».`,
    }[lang];
  }

  // 2.10 verification_rejected
  if (
    (m = text.match(
      /^(.+) ha rechazado «(.+)»: (.+)\. Cuando esté lista, vuelve a marcarla como hecha\.$/,
    ))
  ) {
    const [, rawName, task, rawReason] = m;
    const name = translateActor(rawName, lang);
    const reason =
      rawReason === 'sin motivo'
        ? {
            en: 'no reason given',
            va: 'sense motiu',
            eu: 'arrazoirik gabe',
            pl: 'bez podania powodu',
            ru: 'без указания причины',
          }[lang]
        : rawReason;
    return {
      en: `${name} rejected "${task}": ${reason}. When it's ready, mark it as done again.`,
      va: `${name} ha rebutjat «${task}»: ${reason}. Quan estiga llesta, torna a marcar-la com a feta.`,
      eu: `${name}(e)k «${task}» baztertu du: ${reason}. Prest dagoenean, markatu berriro eginda gisa.`,
      pl: `${name} odrzucił(a) „${task}”: ${reason}. Gdy będzie gotowe, oznacz je ponownie jako wykonane.`,
      ru: `${name} отклонил(а) «${task}»: ${reason}. Когда будет готово, отметьте снова.`,
    }[lang];
  }

  // 2.11 expense_added
  if ((m = text.match(/^(.+) solicita (.+) por (.+)\.$/))) {
    const [, rawName, amount, rawRef] = m;
    const name = translateActor(rawName, lang);
    const ref = translateExpenseRef(rawRef, lang);
    return {
      en: `${name} requests ${amount} for ${ref}.`,
      va: `${name} sol·licita ${amount} per ${ref}.`,
      eu: `${name}(e)k ${amount} eskatzen du ${ref} kontzeptuagatik.`,
      pl: `${name} prosi o ${amount} za ${ref}.`,
      ru: `${name} запрашивает ${amount} за ${ref}.`,
    }[lang];
  }

  // 2.12 expense_updated
  if ((m = text.match(/^(.+) ha cambiado (.+): ahora te toca pagar (.+)\.$/))) {
    const [, rawName, rawRef, amount] = m;
    const name = translateActor(rawName, lang);
    const ref = translateExpenseRef(rawRef, lang);
    return {
      en: `${name} updated ${ref}: your share is now ${amount}.`,
      va: `${name} ha canviat ${ref}: ara et toca pagar ${amount}.`,
      eu: `${name}(e)k ${ref} aldatu du: orain ${amount} ordaindu behar duzu.`,
      pl: `${name} zmienił(a) ${ref}: Twoja część to teraz ${amount}.`,
      ru: `${name} изменил(а) ${ref}: теперь ваша доля составляет ${amount}.`,
    }[lang];
  }

  // 2.13 expense_deleted
  if (
    (m = text.match(/^(.+) ha eliminado (.+) \(([^)]+)\)\. Ya no le debes ese importe\.$/))
  ) {
    const [, rawName, rawRef, amount] = m;
    const name = translateActor(rawName, lang);
    const ref = translateExpenseRef(rawRef, lang);
    return {
      en: `${name} deleted ${ref} (${amount}). You no longer owe this amount.`,
      va: `${name} ha eliminat ${ref} (${amount}). Ja no li deus eixe import.`,
      eu: `${name}(e)k ${ref} (${amount}) ezabatu du. Ez diozu zenbateko hori zor.`,
      pl: `${name} usunął/usunęła ${ref} (${amount}). Nie jesteś już winien/winna tej kwoty.`,
      ru: `${name} удалил(а) ${ref} (${amount}). Вы больше не должны эту сумму.`,
    }[lang];
  }

  // 2.14 payment_marked
  if ((m = text.match(/^(.+) dice que te ha pagado (.+)\. Confírmalo en Saldar deudas\.$/))) {
    const [, rawName, amount] = m;
    const name = translateActor(rawName, lang);
    return {
      en: `${name} says they paid you ${amount}. Confirm it in Debts.`,
      va: `${name} diu que t'ha pagat ${amount}. Confirma-ho en Saldar deutes.`,
      eu: `${name}(e)k ${amount} ordaindu dizula dio. Berretsi Zorrak atalean.`,
      pl: `${name} twierdzi, że zapłacił(a) Ci ${amount}. Potwierdź w sekcji Długi.`,
      ru: `${name} сообщает об оплате ${amount}. Подтвердите в разделе Долги.`,
    }[lang];
  }

  // 2.15 payment_confirmed
  if ((m = text.match(/^(.+) ha confirmado tu pago de (.+)\.$/))) {
    const [, rawName, amount] = m;
    const name = translateActor(rawName, lang);
    return {
      en: `${name} confirmed your payment of ${amount}.`,
      va: `${name} ha confirmat el teu pagament de ${amount}.`,
      eu: `${name}(e)k zure ${amount}-ko ordainketa berretsi du.`,
      pl: `${name} potwierdził(a) Twoją płatność ${amount}.`,
      ru: `${name} подтвердил(а) ваш платёж на ${amount}.`,
    }[lang];
  }

  // 2.16 payment_rejected
  if (
    (m = text.match(
      /^(.+) dice que no le ha llegado tu pago de (.+)\. La deuda sigue pendiente\.$/,
    ))
  ) {
    const [, rawName, amount] = m;
    const name = translateActor(rawName, lang);
    return {
      en: `${name} says they didn't receive your payment of ${amount}. The debt is still pending.`,
      va: `${name} diu que no li ha arribat el teu pagament de ${amount}. El deute seguix pendent.`,
      eu: `${name}(e)k zure ${amount}-ko ordainketa ez zaio iritsi dio. Zorra ordaintzeke dago.`,
      pl: `${name} twierdzi, że nie otrzymał(a) płatności ${amount}. Dług nadal pozostaje aktywny.`,
      ru: `${name} сообщает, что платёж ${amount} не поступил. Долг остаётся активным.`,
    }[lang];
  }

  // ── 3. Etiquetas accesibles compuestas ──────────────────────────────────────────────────
  if ((m = text.match(/^(Leída|Sin leer)\. ([^.]+)\. (.*)$/))) {
    const [, status, title, body] = m;
    return `${translateExact(status)}. ${translateExact(title)}. ${translatePattern(body, lang, translateExact) ?? translateExact(body)}`;
  }
  if ((m = text.match(/^(.+)\. Desliza hacia la izquierda$/))) {
    const label = translateExact(m[1]);
    return {
      en: `${label}. Swipe left`,
      va: `${label}. Llisca cap a l'esquerra`,
      eu: `${label}. Irristatu ezkerrera`,
      pl: `${label}. Przesuń w lewo`,
      ru: `${label}. Свайпните влево`,
    }[lang];
  }
  if ((m = text.match(/^(.+)\. Desliza hacia la derecha$/))) {
    const label = translateExact(m[1]);
    return {
      en: `${label}. Swipe right`,
      va: `${label}. Llisca cap a la dreta`,
      eu: `${label}. Irristatu eskuinera`,
      pl: `${label}. Przesuń w prawo`,
      ru: `${label}. Свайпните вправо`,
    }[lang];
  }

  // ── 4. Frases dinámicas de la interfaz (gastos, tareas, perfil, documentos, tiempos) ───
  if ((m = text.match(/^pagado por (.+)$/))) {
    const who = m[1];
    return {
      en: `paid by ${who}`,
      va: `pagat per ${who}`,
      eu: `${who}(e)k ordaindua`,
      pl: `zapłacił(a) ${who}`,
      ru: `оплатил(а) ${who}`,
    }[lang];
  }
  if ((m = text.match(/^Pagó (.+)$/))) {
    const who = m[1];
    return {
      en: `Paid by ${who}`,
      va: `Va pagar ${who}`,
      eu: `${who}(e)k ordaindu zuen`,
      pl: `Zapłacił(a) ${who}`,
      ru: `Оплатил(а) ${who}`,
    }[lang];
  }
  if ((m = text.match(/^Verifica (.+)$/))) {
    const who = translateActor(m[1], lang);
    return {
      en: `Verify: ${who}`,
      va: `Verifica ${who}`,
      eu: `Egiaztatzailea: ${who}`,
      pl: `Sprawdza ${who}`,
      ru: `Проверяет ${who}`,
    }[lang];
  }
  if ((m = text.match(/^Subido por (.+)$/))) {
    const who = m[1];
    return {
      en: `Uploaded by ${who}`,
      va: `Pujat per ${who}`,
      eu: `${who}(e)k igota`,
      pl: `Przesłał(a) ${who}`,
      ru: `Загрузил(а) ${who}`,
    }[lang];
  }
  if ((m = text.match(/^Invitar a alguien a (.+)$/))) {
    const house = m[1];
    return {
      en: `Invite someone to ${house}`,
      va: `Convida algú a ${house}`,
      eu: `Gonbidatu norbait ${house} etxera`,
      pl: `Zaproś kogoś do ${house}`,
      ru: `Пригласить в ${house}`,
    }[lang];
  }
  if ((m = text.match(/^Invitar a (.+)$/))) {
    const house = m[1];
    return {
      en: `Invite to ${house}`,
      va: `Convidar a ${house}`,
      eu: `Gonbidatu ${house} etxera`,
      pl: `Zaproś do ${house}`,
      ru: `Пригласить в ${house}`,
    }[lang];
  }
  if ((m = text.match(/^Abandonar (.+)$/))) {
    const house = translateExact(m[1]);
    return {
      en: `Leave ${house}`,
      va: `Abandonar ${house}`,
      eu: `Utzi ${house}`,
      pl: `Opuść ${house}`,
      ru: `Покинуть ${house}`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) avisos? sin leer$/))) {
    const n = Number(m[1]);
    const word = pickPlural(n, lang, {
      en: { one: 'unread alert', other: 'unread alerts' },
      va: { one: 'avís sense llegir', other: 'avisos sense llegir' },
      eu: { one: 'irakurri gabeko abisu', other: 'irakurri gabeko abisu' },
      pl: {
        one: 'nieprzeczytane powiadomienie',
        few: 'nieprzeczytane powiadomienia',
        many: 'nieprzeczytanych powiadomień',
      },
      ru: {
        one: 'непрочитанное уведомление',
        few: 'непрочитанных уведомления',
        many: 'непрочитанных уведомлений',
      },
    });
    return lang === 'eu' ? `${word} ${n}` : `${n} ${word}`;
  }
  if ((m = text.match(/^[Hh]ace (\d+) min$/))) {
    const n = Number(m[1]);
    const cap = text[0] === 'H';
    const raw = {
      en: `${n} min ago`,
      va: `fa ${n} min`,
      eu: `duela ${n} min`,
      pl: `${n} min temu`,
      ru: `${n} мин назад`,
    }[lang];
    return cap ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
  }
  if ((m = text.match(/^[Hh]ace (\d+) h$/))) {
    const n = Number(m[1]);
    const cap = text[0] === 'H';
    const raw = {
      en: `${n} h ago`,
      va: `fa ${n} h`,
      eu: `duela ${n} h`,
      pl: `${n} godz. temu`,
      ru: `${n} ч назад`,
    }[lang];
    return cap ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
  }
  if ((m = text.match(/^[Hh]ace (\d+) d(?:ías)?$/))) {
    const n = Number(m[1]);
    const cap = text[0] === 'H';
    const unit = pickPlural(n, lang, {
      en: { one: 'day', other: 'days' },
      va: { one: 'dia', other: 'dies' },
      eu: { one: 'egun', other: 'egun' },
      pl: { one: 'dzień', few: 'dni', many: 'dni' },
      ru: { one: 'день', few: 'дня', many: 'дней' },
    });
    const raw = {
      en: `${n} ${unit} ago`,
      va: `fa ${n} ${unit}`,
      eu: `duela ${n} ${unit}`,
      pl: `${n} ${unit} temu`,
      ru: `${n} ${unit} назад`,
    }[lang];
    return cap ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
  }
  if ((m = text.match(/^(\d+) puntos? en total$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'point in total', other: 'points in total' },
      va: { one: 'punt en total', other: 'punts en total' },
      eu: { one: 'puntu guztira', other: 'puntu guztira' },
      pl: { one: 'punkt łącznie', few: 'punkty łącznie', many: 'punktów łącznie' },
      ru: { one: 'балл всего', few: 'балла всего', many: 'баллов всего' },
    });
    return `${n} ${unit}`;
  }
  if ((m = text.match(/^([+-]?\d+) pts$/))) {
    const n = m[1];
    return {
      en: `${n} pts`,
      va: `${n} pts`,
      eu: `${n} puntu`,
      pl: `${n} pkt`,
      ru: `${n} б.`,
    }[lang];
  }
  if ((m = text.match(/^Dentro de (\d+) semanas$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'week', other: 'weeks' },
      va: { one: 'setmana', other: 'setmanes' },
      eu: { one: 'aste', other: 'aste' },
      pl: { one: 'tydzień', few: 'tygodnie', many: 'tygodni' },
      ru: { one: 'неделю', few: 'недели', many: 'недель' },
    });
    return {
      en: `In ${n} ${unit}`,
      va: `D'ací a ${n} ${unit}`,
      eu: `${n} ${unit} barru`,
      pl: `Za ${n} ${unit}`,
      ru: `Через ${n} ${unit}`,
    }[lang];
  }
  if ((m = text.match(/^Aplicar reparto \((\d+) tareas?\)$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'chore', other: 'chores' },
      va: { one: 'tasca', other: 'tasques' },
      eu: { one: 'zeregin', other: 'zeregin' },
      pl: { one: 'zadanie', few: 'zadania', many: 'zadań' },
      ru: { one: 'задача', few: 'задачи', many: 'задач' },
    });
    return {
      en: `Apply schedule (${n} ${unit})`,
      va: `Aplicar repartiment (${n} ${unit})`,
      eu: `Aplikatu banaketa (${n} ${unit})`,
      pl: `Zastosuj podział (${n} ${unit})`,
      ru: `Применить план (${n} ${unit})`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) tareas? sin asignar$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'unassigned chore', other: 'unassigned chores' },
      va: { one: 'tasca sense assignar', other: 'tasques sense assignar' },
      eu: { one: 'esleitu gabeko zeregin', other: 'esleitu gabeko zeregin' },
      pl: {
        one: 'nieprzydzielone zadanie',
        few: 'nieprzydzielone zadania',
        many: 'nieprzydzielonych zadań',
      },
      ru: {
        one: 'неназначенная задача',
        few: 'неназначенные задачи',
        many: 'неназначенных задач',
      },
    });
    return `${n} ${unit}`;
  }
  if ((m = text.match(/^Falta el precio de (\d+) productos?(\. Toca para completarlo(?:s)?\.)?$/))) {
    const n = Number(m[1]);
    const tap = Boolean(m[2]);
    const base = {
      en: n === 1 ? '1 item is missing a price' : `${n} items are missing prices`,
      va: n === 1 ? "Falta el preu d'1 producte" : `Falta el preu de ${n} productes`,
      eu: n === 1 ? 'Produktu baten prezioa falta da' : `${n} produkturen prezioa falta da`,
      pl:
        n === 1
          ? 'Brakuje ceny dla 1 produktu'
          : `Brakuje cen dla ${n} produktów`,
      ru:
        n === 1
          ? 'Не указана цена для 1 товара'
          : `Не указаны цены для ${n} товаров`,
    }[lang];
    if (!tap) return base;
    const suffix = {
      en: 'Tap to fill in.',
      va: 'Toca per a completar-ho.',
      eu: 'Sakatu osatzeko.',
      pl: 'Dotknij, aby uzupełnić.',
      ru: 'Нажмите, чтобы заполнить.',
    }[lang];
    return `${base}. ${suffix}`;
  }
  if ((m = text.match(/^Reenviar código en (\d+) s$/))) {
    const s = m[1];
    return {
      en: `Resend code in ${s} s`,
      va: `Reenviar codi en ${s} s`,
      eu: `Berbidali kodea ${s} s barru`,
      pl: `Wyślij kod ponownie za ${s} s`,
      ru: `Отправить код снова через ${s} с`,
    }[lang];
  }
  if ((m = text.match(/^Reparto aplicado: (\d+) tareas? asignadas?\.$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'chore assigned', other: 'chores assigned' },
      va: { one: 'tasca assignada', other: 'tasques assignades' },
      eu: { one: 'zeregin esleitu da', other: 'zeregin esleitu dira' },
      pl: {
        one: 'zadanie przydzielone',
        few: 'zadania przydzielone',
        many: 'zadań przydzielonych',
      },
      ru: {
        one: 'задача назначена',
        few: 'задачи назначены',
        many: 'задач назначено',
      },
    });
    return {
      en: `Schedule applied: ${n} ${unit}.`,
      va: `Repartiment aplicat: ${n} ${unit}.`,
      eu: `Banaketa aplikatu da: ${n} ${unit}.`,
      pl: `Podział zastosowany: ${n} ${unit}.`,
      ru: `План применён: ${n} ${unit}.`,
    }[lang];
  }
  if ((m = text.match(/^Tarea confirmada: (.+) gana (\d+) puntos\.$/))) {
    const [, who, ptsRaw] = m;
    const pts = Number(ptsRaw);
    const unit = pickPlural(pts, lang, {
      en: { one: 'point', other: 'points' },
      va: { one: 'punt', other: 'punts' },
      eu: { one: 'puntu', other: 'puntu' },
      pl: { one: 'punkt', few: 'punkty', many: 'punktów' },
      ru: { one: 'балл', few: 'балла', many: 'баллов' },
    });
    return {
      en: `Chore confirmed: ${who} earns ${pts} ${unit}.`,
      va: `Tasca confirmada: ${who} guanya ${pts} ${unit}.`,
      eu: `Zeregina berretsi da: ${who}(e)k ${pts} ${unit} irabazi ditu.`,
      pl: `Zadanie potwierdzone: ${who} zdobywa ${pts} ${unit}.`,
      ru: `Задача подтверждена: ${who} получает ${pts} ${unit}.`,
    }[lang];
  }
  if ((m = text.match(/^¡Hecho! Has ganado (\d+) puntos\.$/))) {
    const pts = Number(m[1]);
    const unit = pickPlural(pts, lang, {
      en: { one: 'point', other: 'points' },
      va: { one: 'punt', other: 'punts' },
      eu: { one: 'puntu', other: 'puntu' },
      pl: { one: 'punkt', few: 'punkty', many: 'punktów' },
      ru: { one: 'балл', few: 'балла', many: 'баллов' },
    });
    return {
      en: `Done! You earned ${pts} ${unit}.`,
      va: `Fet! Has guanyat ${pts} ${unit}.`,
      eu: `Eginda! ${pts} ${unit} irabazi dituzu.`,
      pl: `Gotowe! Zdobywasz ${pts} ${unit}.`,
      ru: `Готово! Вы получили ${pts} ${unit}.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Enviada a verificar a (.+)\. Ganarás los puntos cuando la confirme\.$/,
    ))
  ) {
    const who = translateActor(m[1], lang);
    return {
      en: `Sent to ${who} for verification. You'll earn the points once confirmed.`,
      va: `Enviada a verificar a ${who}. Guanyaràs els punts quan la confirme.`,
      eu: `${who}(r)i bidali zaio egiaztatzeko. Berrestean irabaziko dituzu puntuak.`,
      pl: `Wysłano do weryfikacji do ${who}. Punkty otrzymasz po potwierdzeniu.`,
      ru: `Отправлено на проверку (${who}). Баллы начислятся после подтверждения.`,
    }[lang];
  }
  if ((m = text.match(/^El cambio se ha solicitado correctamente a (.+)\.$/))) {
    const who = m[1];
    return {
      en: `Swap request sent to ${who}.`,
      va: `S'ha sol·licitat el canvi correctament a ${who}.`,
      eu: `Truke-eskaera behar bezala bidali zaio ${who}(r)i.`,
      pl: `Prośba o zamianę wysłana do ${who}.`,
      ru: `Запрос на обмен отправлен (${who}).`,
    }[lang];
  }
  if (
    (m = text.match(
      /^(.+) te ofrece (.+) \(([^)]+)\) a cambio de tu (.+) \(([^)]+)\)\.$/,
    ))
  ) {
    const [, who, t1, s1, t2, s2] = m;
    const f1 = translateSlot(s1, lang);
    const f2 = translateSlot(s2, lang);
    return {
      en: `${who} offers ${t1} (${f1}) in exchange for your ${t2} (${f2}).`,
      va: `${who} t'oferix ${t1} (${f1}) a canvi de la teua ${t2} (${f2}).`,
      eu: `${who}(e)k ${t1} (${f1}) eskaintzen dizu zure ${t2} (${f2}) zereginaren truke.`,
      pl: `${who} proponuje ${t1} (${f1}) w zamian za Twoje ${t2} (${f2}).`,
      ru: `${who} предлагает ${t1} (${f1}) взамен на вашу задачу ${t2} (${f2}).`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Ofreces (.+) \(([^)]+)\) a cambio de (.+) de (.+) \(([^)]+)\)\.$/,
    ))
  ) {
    const [, t1, s1, t2, who, s2] = m;
    const f1 = translateSlot(s1, lang);
    const f2 = translateSlot(s2, lang);
    return {
      en: `You offer ${t1} (${f1}) in exchange for ${who}'s ${t2} (${f2}).`,
      va: `Oferixes ${t1} (${f1}) a canvi de ${t2} de ${who} (${f2}).`,
      eu: `${t1} (${f1}) eskaintzen duzu ${who}(r)en ${t2} (${f2}) zereginaren truke.`,
      pl: `Proponujesz ${t1} (${f1}) w zamian za ${t2} (${who}, ${f2}).`,
      ru: `Вы предлагаете ${t1} (${f1}) взамен на ${t2} (${who}, ${f2}).`,
    }[lang];
  }
  if ((m = text.match(/^(.+) aceptó tu cambio$/))) {
    return {
      en: `${m[1]} accepted your swap`,
      va: `${m[1]} va acceptar el teu canvi`,
      eu: `${m[1]}(e)k zure trukea onartu du`,
      pl: `${m[1]} zaakceptował(a) Twoją zamianę`,
      ru: `${m[1]} принял(а) ваш обмен`,
    }[lang];
  }
  if ((m = text.match(/^(.+) te pide un cambio$/))) {
    return {
      en: `${m[1]} requests a swap`,
      va: `${m[1]} et demana un canvi`,
      eu: `${m[1]}(e)k trukea eskatzen dizu`,
      pl: `${m[1]} prosi o zamianę`,
      ru: `${m[1]} предлагает обмен`,
    }[lang];
  }
  if ((m = text.match(/^Aceptaste el cambio con (.+)$/))) {
    return {
      en: `You accepted the swap with ${m[1]}`,
      va: `Vas acceptar el canvi amb ${m[1]}`,
      eu: `${m[1]}(r)ekin trukea onartu zenuen`,
      pl: `Zaakceptowano zamianę z ${m[1]}`,
      ru: `Вы приняли обмен с ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Esperando a (.+)$/))) {
    return {
      en: `Waiting for ${m[1]}`,
      va: `Esperant ${m[1]}`,
      eu: `${m[1]}(r)en zain`,
      pl: `Oczekiwanie na ${m[1]}`,
      ru: `Ожидание ${m[1]}`,
    }[lang];
  }

  // Deudas / partes de gastos
  if ((m = text.match(/^Pagaste (.+) a (.+)$/))) {
    return {
      en: `You paid ${m[1]} to ${m[2]}`,
      va: `Vas pagar ${m[1]} a ${m[2]}`,
      eu: `${m[1]} ordaindu zenion ${m[2]}(r)i`,
      pl: `Zapłaciłeś/aś ${m[1]} dla ${m[2]}`,
      ru: `Вы заплатили ${m[1]} (${m[2]})`,
    }[lang];
  }
  if ((m = text.match(/^(.+) te pagó (.+)$/))) {
    return {
      en: `${m[1]} paid you ${m[2]}`,
      va: `${m[1]} et va pagar ${m[2]}`,
      eu: `${m[1]}(e)k ${m[2]} ordaindu zizun`,
      pl: `${m[1]} zapłacił(a) Ci ${m[2]}`,
      ru: `${m[1]} заплатил(а) вам ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^(.+) pagó (.+) a (.+)$/))) {
    return {
      en: `${m[1]} paid ${m[2]} to ${m[3]}`,
      va: `${m[1]} va pagar ${m[2]} a ${m[3]}`,
      eu: `${m[1]}(e)k ${m[2]} ordaindu zion ${m[3]}(r)i`,
      pl: `${m[1]} zapłacił(a) ${m[2]} dla ${m[3]}`,
      ru: `${m[1]} заплатил(а) ${m[2]} (${m[3]})`,
    }[lang];
  }
  if ((m = text.match(/^(.+) te debe (.+)$/))) {
    return {
      en: `${m[1]} owes you ${m[2]}`,
      va: `${m[1]} et deu ${m[2]}`,
      eu: `${m[1]}(e)k ${m[2]} zor dizu`,
      pl: `${m[1]} jest Ci winien/winna ${m[2]}`,
      ru: `${m[1]} должен(на) вам ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^Debes (.+) a (.+)$/))) {
    return {
      en: `You owe ${m[1]} to ${m[2]}`,
      va: `Deus ${m[1]} a ${m[2]}`,
      eu: `${m[1]} zor diozu ${m[2]}(r)i`,
      pl: `Jesteś winien/winna ${m[1]} dla ${m[2]}`,
      ru: `Вы должны ${m[1]} (${m[2]})`,
    }[lang];
  }
  if ((m = text.match(/^(.+) debe (.+) a (.+)$/))) {
    return {
      en: `${m[1]} owes ${m[2]} to ${m[3]}`,
      va: `${m[1]} deu ${m[2]} a ${m[3]}`,
      eu: `${m[1]}(e)k ${m[2]} zor dio ${m[3]}(r)i`,
      pl: `${m[1]} jest winien/winna ${m[2]} dla ${m[3]}`,
      ru: `${m[1]} должен(на) ${m[2]} (${m[3]})`,
    }[lang];
  }
  if ((m = text.match(/^Te deben (.+)$/))) {
    return {
      en: `You are owed ${m[1]}`,
      va: `Et deuen ${m[1]}`,
      eu: `${m[1]} zor dizute`,
      pl: `Należy Ci się ${m[1]}`,
      ru: `Вам должны ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Debes (.+)$/))) {
    return {
      en: `You owe ${m[1]}`,
      va: `Deus ${m[1]}`,
      eu: `${m[1]} zor duzu`,
      pl: `Jesteś winien/winna ${m[1]}`,
      ru: `Вы должны ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^debe a (.+)$/))) {
    return {
      en: `owes ${m[1]}`,
      va: `deu a ${m[1]}`,
      eu: `${m[1]}(r)i zor dio`,
      pl: `jest winien/winna ${m[1]}`,
      ru: `должен(на) ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Tu parte: (.+)$/))) {
    return {
      en: `Your share: ${m[1]}`,
      va: `La teua part: ${m[1]}`,
      eu: `Zure zatia: ${m[1]}`,
      pl: `Twoja część: ${m[1]}`,
      ru: `Ваша доля: ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Parte de (.+): (.+)$/))) {
    return {
      en: `${m[1]}'s share: ${m[2]}`,
      va: `Part de ${m[1]}: ${m[2]}`,
      eu: `${m[1]}(r)en zatia: ${m[2]}`,
      pl: `Część (${m[1]}): ${m[2]}`,
      ru: `Доля ${m[1]}: ${m[2]}`,
    }[lang];
  }

  // Disponibilidad y horarios
  if ((m = text.match(/^Libre a las (.+)$/))) {
    return {
      en: `Free at ${m[1]}`,
      va: `Lliure a les ${m[1]}`,
      eu: `Libre ${m[1]}(e)tan`,
      pl: `Wolny o ${m[1]}`,
      ru: `Свободно в ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Ocupado de (.+) a (.+)$/))) {
    return {
      en: `Busy from ${m[1]} to ${m[2]}`,
      va: `Ocupat de ${m[1]} a ${m[2]}`,
      eu: `Okupatuta ${m[1]}-${m[2]}`,
      pl: `Zajęty od ${m[1]} do ${m[2]}`,
      ru: `Занято с ${m[1]} до ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^A las (.+)$/))) {
    return {
      en: `At ${m[1]}`,
      va: `A les ${m[1]}`,
      eu: `${m[1]}(e)tan`,
      pl: `O ${m[1]}`,
      ru: `В ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^De (.+) a (.+) \((\d+) min\)$/))) {
    return {
      en: `From ${m[1]} to ${m[2]} (${m[3]} min)`,
      va: `De ${m[1]} a ${m[2]} (${m[3]} min)`,
      eu: `${m[1]}(e)tatik ${m[2]}(e)tara (${m[3]} min)`,
      pl: `Od ${m[1]} do ${m[2]} (${m[3]} min)`,
      ru: `С ${m[1]} до ${m[2]} (${m[3]} мин)`,
    }[lang];
  }
  if ((m = text.match(/^(.+), no disponible en esa franja$/))) {
    return {
      en: `${m[1]}, unavailable in this slot`,
      va: `${m[1]}, no disponible en eixa franja`,
      eu: `${m[1]}, ez dago libre tarte horretan`,
      pl: `${m[1]}, niedostępny w tym przedziale`,
      ru: `${m[1]}, недоступен(на) в это время`,
    }[lang];
  }
  if ((m = text.match(/^(.+) no está disponible en esa franja: tiene ocupado de (.+) a (.+)\.$/))) {
    return {
      en: `${m[1]} is unavailable then: busy from ${m[2]} to ${m[3]}.`,
      va: `${m[1]} no està disponible en eixa franja: té ocupat de ${m[2]} a ${m[3]}.`,
      eu: `${m[1]} ez dago libre tarte horretan: okupatuta dago ${m[2]}-${m[3]}.`,
      pl: `${m[1]} jest wtedy zajęty/zajęta: od ${m[2]} do ${m[3]}.`,
      ru: `${m[1]} недоступен(на) в это время: занято с ${m[2]} до ${m[3]}.`,
    }[lang];
  }
  if ((m = text.match(/^(.+) no está disponible en esa franja\.$/))) {
    return {
      en: `${m[1]} is unavailable in this slot.`,
      va: `${m[1]} no està disponible en eixa franja.`,
      eu: `${m[1]} ez dago libre tarte horretan.`,
      pl: `${m[1]} jest niedostępny/niedostępna w tym przedziale.`,
      ru: `${m[1]} недоступен(на) в это время.`,
    }[lang];
  }

  // Miembros, notas, documentos, acciones y diálogos
  if ((m = text.match(/^(.+) ahora administra la casa$/))) {
    return {
      en: `${m[1]} is now the home admin`,
      va: `${m[1]} ara administra la casa`,
      eu: `${m[1]} da orain etxeko administratzailea`,
      pl: `${m[1]} jest teraz administratorem domu`,
      ru: `${m[1]} теперь администратор дома`,
    }[lang];
  }
  if ((m = text.match(/^(.+) ya no está en la casa$/))) {
    return {
      en: `${m[1]} is no longer in the home`,
      va: `${m[1]} ja no està a la casa`,
      eu: `${m[1]} ez dago jada etxean`,
      pl: `${m[1]} nie należy już do domu`,
      ru: `${m[1]} больше не в доме`,
    }[lang];
  }
  if ((m = text.match(/^¿Hacer admin a (.+)\?$/))) {
    return {
      en: `Make ${m[1]} admin?`,
      va: `Fer admin a ${m[1]}?`,
      eu: `${m[1]} administratzaile egin?`,
      pl: `Mianować ${m[1]} administratorem?`,
      ru: `Сделать ${m[1]} администратором?`,
    }[lang];
  }
  if ((m = text.match(/^¿Eliminar a (.+) de la casa\?$/))) {
    return {
      en: `Remove ${m[1]} from the home?`,
      va: `Eliminar ${m[1]} de la casa?`,
      eu: `${m[1]} etxetik kendu?`,
      pl: `Usunąć ${m[1]} z domu?`,
      ru: `Удалить ${m[1]} из дома?`,
    }[lang];
  }
  if ((m = text.match(/^Abrir (.+)$/))) {
    return {
      en: `Open ${m[1]}`,
      va: `Obrir ${m[1]}`,
      eu: `Ireki ${m[1]}`,
      pl: `Otwórz ${m[1]}`,
      ru: `Открыть ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Opciones de (.+)$/))) {
    return {
      en: `Options for ${m[1]}`,
      va: `Opcions de ${m[1]}`,
      eu: `${m[1]}(r)en aukerak`,
      pl: `Opcje: ${m[1]}`,
      ru: `Параметры: ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Eliminar asignación de (.+), (.+)$/))) {
    return {
      en: `Delete assignment for ${m[1]}, ${m[2]}`,
      va: `Eliminar assignació de ${m[1]}, ${m[2]}`,
      eu: `Ezabatu ${m[1]}(r)en esleipena, ${m[2]}`,
      pl: `Usuń przydział dla ${m[1]}, ${m[2]}`,
      ru: `Удалить назначение: ${m[1]}, ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^Editar asignación de (.+)$/))) {
    return {
      en: `Edit assignment for ${m[1]}`,
      va: `Editar assignació de ${m[1]}`,
      eu: `Editatu ${m[1]}(r)en esleipena`,
      pl: `Edytuj przydział: ${m[1]}`,
      ru: `Изменить назначение: ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Eliminar (.+)$/))) {
    return {
      en: `Delete ${m[1]}`,
      va: `Eliminar ${m[1]}`,
      eu: `Ezabatu ${m[1]}`,
      pl: `Usuń ${m[1]}`,
      ru: `Удалить ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Compartir (.+)$/))) {
    return {
      en: `Share ${m[1]}`,
      va: `Compartir ${m[1]}`,
      eu: `Partekatu ${m[1]}`,
      pl: `Udostępnij ${m[1]}`,
      ru: `Поделиться ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Foto de (.+)$/))) {
    return {
      en: `Photo of ${m[1]}`,
      va: `Foto de ${m[1]}`,
      eu: `${m[1]}(r)en argazkia`,
      pl: `Zdjęcie: ${m[1]}`,
      ru: `Фото: ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Nota de (.+?): (.*)$/s))) {
    return {
      en: `Note by ${m[1]}: ${m[2]}`,
      va: `Nota de ${m[1]}: ${m[2]}`,
      eu: `${m[1]}(r)en oharra: ${m[2]}`,
      pl: `Notatka od ${m[1]}: ${m[2]}`,
      ru: `Заметка от ${m[1]}: ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^Nota de (.+)$/))) {
    return {
      en: `Note by ${m[1]}`,
      va: `Nota de ${m[1]}`,
      eu: `${m[1]}(r)en oharra`,
      pl: `Notatka od ${m[1]}`,
      ru: `Заметка от ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Color (.+)$/))) {
    const color = translateExact(m[1]);
    return {
      en: `Colour ${color}`,
      va: `Color ${color}`,
      eu: `${color} kolorea`,
      pl: `Kolor ${color}`,
      ru: `Цвет: ${color}`,
    }[lang];
  }
  if ((m = text.match(/^Categoría: (.+)$/))) {
    const cat = translateExact(m[1]);
    return {
      en: `Category: ${cat}`,
      va: `Categoria: ${cat}`,
      eu: `Kategoria: ${cat}`,
      pl: `Kategoria: ${cat}`,
      ru: `Категория: ${cat}`,
    }[lang];
  }
  if ((m = text.match(/^Volver a (.+)$/))) {
    const dest = translateExact(m[1]);
    return {
      en: `Back to ${dest}`,
      va: `Tornar a ${dest}`,
      eu: `Itzuli ${dest} atalera`,
      pl: `Wróć do: ${dest}`,
      ru: `Назад в ${dest}`,
    }[lang];
  }
  if ((m = text.match(/^Yo · (.+)$/))) {
    return `${translateExact('Yo')} · ${m[1]}`;
  }
  if ((m = text.match(/^TAREA · (.+)$/))) {
    const rawCat = m[1];
    const titleCat = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).toLowerCase();
    const cat = translateExact(titleCat);
    return `${translateExact('TAREA')} · ${cat.toUpperCase()}`;
  }
  if ((m = text.match(/^ASIGNACIONES · (\d+)$/))) {
    return {
      en: `ASSIGNMENTS · ${m[1]}`,
      va: `ASSIGNACIONS · ${m[1]}`,
      eu: `ESLEIPENAK · ${m[1]}`,
      pl: `PRZYDZIAŁY · ${m[1]}`,
      ru: `НАЗНАЧЕНИЯ · ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Asignaciones, (\d+)$/))) {
    return {
      en: `Assignments, ${m[1]}`,
      va: `Assignacions, ${m[1]}`,
      eu: `Esleipenak, ${m[1]}`,
      pl: `Przydziały, ${m[1]}`,
      ru: `Назначения, ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Producto (\d+)$/))) {
    return {
      en: `Item ${m[1]}`,
      va: `Producte ${m[1]}`,
      eu: `${m[1]}. produktua`,
      pl: `Produkt ${m[1]}`,
      ru: `Товар ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Ir al paso (\d+) de (\d+)$/))) {
    return {
      en: `Go to step ${m[1]} of ${m[2]}`,
      va: `Anar al pas ${m[1]} de ${m[2]}`,
      eu: `Joan ${m[2]}(e)tik ${m[1]}. urratsera`,
      pl: `Przejdź do kroku ${m[1]} z ${m[2]}`,
      ru: `Перейти к шагу ${m[1]} из ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) de (\d+)$/))) {
    return {
      en: `${m[1]} of ${m[2]}`,
      va: `${m[1]} de ${m[2]}`,
      eu: `${m[2]}tik ${m[1]}`,
      pl: `${m[1]} z ${m[2]}`,
      ru: `${m[1]} из ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^Mínimo (\d+) caracteres\. (.+) recibirá tu motivo\.$/))) {
    return {
      en: `Minimum ${m[1]} characters. ${m[2]} will receive your reason.`,
      va: `Mínim ${m[1]} caràcters. ${m[2]} rebrà el teu motiu.`,
      eu: `Gutxienez ${m[1]} karaktere. ${m[2]}(e)k jasoko du zure arrazoia.`,
      pl: `Minimum ${m[1]} znaków. ${m[2]} otrzyma Twój powód.`,
      ru: `Минимум ${m[1]} символов. ${m[2]} получит вашу причину.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Si (.+) tiene una cuenta, te hemos enviado un código de 8 dígitos\. Escríbelo y elige tu nueva contraseña\.$/,
    ))
  ) {
    return {
      en: `If ${m[1]} has an account, we sent you an 8-digit code. Enter it and choose your new password.`,
      va: `Si ${m[1]} té un compte, t'hem enviat un codi de 8 dígits. Escriu-lo i tria la contrasenya nova.`,
      eu: `${m[1]} helbideak kontua badu, 8 digituko kodea bidali dizugu. Idatzi eta aukeratu pasahitz berria.`,
      pl: `Jeśli ${m[1]} ma konto, wysłaliśmy 8-cyfrowy kod. Wpisz go i ustaw nowe hasło.`,
      ru: `Если для ${m[1]} есть аккаунт, мы отправили 8-значный код. Введите его и выберите новый пароль.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Ahora entras con (.+)\. Te mandaremos un enlace al correo nuevo para confirmarlo\.$/,
    ))
  ) {
    return {
      en: `You currently sign in with ${m[1]}. We will send a link to your new email to confirm it.`,
      va: `Ara entres amb ${m[1]}. T'enviarem un enllaç al correu nou per a confirmar-lo.`,
      eu: `Orain ${m[1]} helbidearekin sartzen zara. Esteka bidaliko dizugu posta berrira berresteko.`,
      pl: `Obecnie logujesz się przez ${m[1]}. Wyślemy link na nowy adres e-mail w celu potwierdzenia.`,
      ru: `Сейчас вы входите с ${m[1]}. Мы отправим ссылку на новую почту для подтверждения.`,
    }[lang];
  }
  if ((m = text.match(/^ver más \((\d+)\) >$/))) {
    return {
      en: `see more (${m[1]}) >`,
      va: `vore més (${m[1]}) >`,
      eu: `ikusi gehiago (${m[1]}) >`,
      pl: `zobacz więcej (${m[1]}) >`,
      ru: `ещё (${m[1]}) >`,
    }[lang];
  }
  if ((m = text.match(/^¡Código copiado al portapapeles! \((.+)\)$/))) {
    return {
      en: `Code copied to clipboard! (${m[1]})`,
      va: `Codi copiat al porta-retalls! (${m[1]})`,
      eu: `Kodea arbelean kopiatu da! (${m[1]})`,
      pl: `Kod skopiowany do schowka! (${m[1]})`,
      ru: `Код скопирован в буфер обмена! (${m[1]})`,
    }[lang];
  }
  if ((m = text.match(/^Código de invitación: (.+)$/))) {
    return {
      en: `Invite code: ${m[1]}`,
      va: `Codi d'invitació: ${m[1]}`,
      eu: `Gonbidapen-kodea: ${m[1]}`,
      pl: `Kod zaproszenia: ${m[1]}`,
      ru: `Код приглашения: ${m[1]}`,
    }[lang];
  }
  if (
    (m = text.match(/^¡Únete a (.+) en JOMIS! Usa el código de invitación: (.+)$/))
  ) {
    return {
      en: `Join ${m[1]} on JOMIS! Use invite code: ${m[2]}`,
      va: `Unix-te a ${m[1]} en JOMIS! Usa el codi d'invitació: ${m[2]}`,
      eu: `Batu ${m[1]} etxera JOMISen! Erabili gonbidapen-kodea: ${m[2]}`,
      pl: `Dołącz do ${m[1]} w JOMIS! Użyj kodu zaproszenia: ${m[2]}`,
      ru: `Присоединяйся к ${m[1]} в JOMIS! Код приглашения: ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^«(.+)» de (.+)$/))) {
    return {
      en: `"${m[1]}" by ${m[2]}`,
      va: `«${m[1]}» de ${m[2]}`,
      eu: `${m[2]}(r)en «${m[1]}»`,
      pl: `„${m[1]}” (${m[2]})`,
      ru: `«${m[1]}» (${m[2]})`,
    }[lang];
  }
  if ((m = text.match(/^«(.+)» desaparecerá para todos los de la casa\.$/))) {
    return {
      en: `"${m[1]}" will be deleted for everyone in the home.`,
      va: `«${m[1]}» desapareixerà per a tots els de la casa.`,
      eu: `«${m[1]}» etxeko guztientzat ezabatuko da.`,
      pl: `„${m[1]}” zniknie dla wszystkich domowników.`,
      ru: `«${m[1]}» будет удалён для всех жильцов дома.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^“(.+)” se eliminará para todas las personas del hogar\.( También se eliminarán sus asignaciones\.)?$/,
    ))
  ) {
    const extra = Boolean(m[2]);
    return {
      en: `"${m[1]}" will be deleted for everyone in the home.${extra ? ' Its assignments will also be deleted.' : ''}`,
      va: `«${m[1]}» s'eliminarà per a totes les persones de la llar.${extra ? " També s'eliminaran les seues assignacions." : ''}`,
      eu: `«${m[1]}» etxeko pertsona guztientzat ezabatuko da.${extra ? ' Haren esleipenak ere ezabatuko dira.' : ''}`,
      pl: `„${m[1]}” zostanie usunięte dla wszystkich domowników.${extra ? ' Jego przydziały również zostaną usunięte.' : ''}`,
      ru: `«${m[1]}» будет удалена для всех жильцов дома.${extra ? ' Её назначения также будут удалены.' : ''}`,
    }[lang];
  }
  if ((m = text.match(/^No se han podido guardar los cambios \((.+)\)$/))) {
    const inner = translateExact(m[1]);
    return {
      en: `Could not save changes (${inner})`,
      va: `No s'han pogut guardar els canvis (${inner})`,
      eu: `Ezin izan dira aldaketak gorde (${inner})`,
      pl: `Nie udało się zapisać zmian (${inner})`,
      ru: `Не удалось сохранить изменения (${inner})`,
    }[lang];
  }
  if ((m = text.match(/^Un ticket puede tener como máximo (\d+) productos\.$/))) {
    return {
      en: `A receipt can have at most ${m[1]} items.`,
      va: `Un tiquet pot tindre com a màxim ${m[1]} productes.`,
      eu: `Tiket batek gehienez ${m[1]} produktu izan ditzake.`,
      pl: `Paragon może mieć maksymalnie ${m[1]} produktów.`,
      ru: `В чеке может быть максимум ${m[1]} товаров.`,
    }[lang];
  }
  if ((m = text.match(/^La nota no puede superar los (\d+) caracteres\.$/))) {
    return {
      en: `The note cannot exceed ${m[1]} characters.`,
      va: `La nota no pot superar els ${m[1]} caràcters.`,
      eu: `Oharrak ezin du ${m[1]} karaktere gainditu.`,
      pl: `Notatka nie może przekraczać ${m[1]} znaków.`,
      ru: `Заметка не может превышать ${m[1]} символов.`,
    }[lang];
  }
  if ((m = text.match(/^HOLA (.+)$/))) {
    return {
      en: `HELLO ${m[1]}`,
      va: `HOLA ${m[1]}`,
      eu: `KAIXO ${m[1]}`,
      pl: `CZEŚĆ ${m[1]}`,
      ru: `ПРИВЕТ, ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^(\d{2}:\d{2}) a (\d{2}:\d{2})$/))) {
    return {
      en: `${m[1]} to ${m[2]}`,
      va: `${m[1]} a ${m[2]}`,
      eu: `${m[1]}-${m[2]}`,
      pl: `${m[1]}–${m[2]}`,
      ru: `${m[1]}–${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) puntos?$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'point', other: 'points' },
      va: { one: 'punt', other: 'punts' },
      eu: { one: 'puntu', other: 'puntu' },
      pl: { one: 'punkt', few: 'punkty', many: 'punktów' },
      ru: { one: 'балл', few: 'балла', many: 'баллов' },
    });
    return `${n} ${unit}`;
  }
  if (
    (m = text.match(
      /^Confirma tu email\. Te hemos enviado un enlace a (.+)\. Al verificarlo, (se creará tu JOM|te unirás a la JOM con ese código)\.$/,
    ))
  ) {
    const [, mail, tail] = m;
    const creating = tail === 'se creará tu JOM';
    return {
      en: `Confirm your email. We sent a link to ${mail}. Once verified, ${creating ? 'your JOM will be created' : 'you will join the JOM with that code'}.`,
      va: `Confirma el teu correu. T'hem enviat un enllaç a ${mail}. En verificar-lo, ${creating ? 'es crearà la teua JOM' : "t'uniràs a la JOM amb eixe codi"}.`,
      eu: `Berretsi zure posta elektronikoa. Esteka bat bidali dugu ${mail} helbidera. Egiaztatutakoan, ${creating ? 'zure JOM sortuko da' : 'kode horrekin JOMera batuko zara'}.`,
      pl: `Potwierdź swój e-mail. Wysłaliśmy link na adres ${mail}. Po weryfikacji ${creating ? 'Twój dom JOM zostanie utworzony' : 'dołączysz do JOM z tym kodem'}.`,
      ru: `Подтвердите почту. Мы отправили ссылку на ${mail}. После подтверждения ${creating ? 'ваш дом JOM будет создан' : 'вы присоединитесь к JOM по этому коду'}.`,
    }[lang];
  }
  if ((m = text.match(/^Has abandonado (.+)$/))) {
    return {
      en: `You left ${m[1]}`,
      va: `Has abandonat ${m[1]}`,
      eu: `${m[1]} utzi duzu`,
      pl: `Opuszczono ${m[1]}`,
      ru: `Вы покинули ${m[1]}`,
    }[lang];
  }
  if (
    (m = text.match(
      /^(.+) no está disponible en esa franja: tiene ocupado de (.+) a (.+)\. Quítalo de la selección o cambia la hora\.$/,
    ))
  ) {
    return {
      en: `${m[1]} is unavailable then: busy from ${m[2]} to ${m[3]}. Remove them from the selection or change the time.`,
      va: `${m[1]} no està disponible en eixa franja: té ocupat de ${m[2]} a ${m[3]}. Lleva'l de la selecció o canvia l'hora.`,
      eu: `${m[1]} ez dago libre tarte horretan: okupatuta dago ${m[2]}-${m[3]}. Kendu hautapenetik edo aldatu ordua.`,
      pl: `${m[1]} jest wtedy zajęty/zajęta: od ${m[2]} do ${m[3]}. Usuń z wyboru lub zmień godzinę.`,
      ru: `${m[1]} недоступен(на) в это время: занято с ${m[2]} до ${m[3]}. Уберите из выбора или измените время.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^(.+) no está disponible en esa franja\. Quítalo de la selección o cambia la hora\.$/,
    ))
  ) {
    return {
      en: `${m[1]} is unavailable in this slot. Remove them from the selection or change the time.`,
      va: `${m[1]} no està disponible en eixa franja. Lleva'l de la selecció o canvia l'hora.`,
      eu: `${m[1]} ez dago libre tarte horretan. Kendu hautapenetik edo aldatu ordua.`,
      pl: `${m[1]} jest niedostępny/niedostępna w tym przedziale. Usuń z wyboru lub zmień godzinę.`,
      ru: `${m[1]} недоступен(на) в это время. Уберите из выбора или измените время.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Elige la tarea de un compañero para cambiarla por «(.+)» \(([^)]+)\)\.$/,
    ))
  ) {
    const [, task, rawSlot] = m;
    const slot = translateSlot(rawSlot, lang);
    return {
      en: `Pick a roommate's chore to swap for "${task}" (${slot}).`,
      va: `Tria la tasca d'un company per a canviar-la per «${task}» (${slot}).`,
      eu: `Aukeratu pisukide baten zeregina «${task}» (${slot}) zereginarekin trukatzeko.`,
      pl: `Wybierz zadanie współlokatora do zamiany za „${task}” (${slot}).`,
      ru: `Выберите задачу соседа для обмена на «${task}» (${slot}).`,
    }[lang];
  }
  if ((m = text.match(/^Reparto igual: (.+) € por persona$/))) {
    return {
      en: `Equal split: ${m[1]} € per person`,
      va: `Repartiment igual: ${m[1]} € per persona`,
      eu: `Banaketa berdina: ${m[1]} € pertsonako`,
      pl: `Równy podział: ${m[1]} € na osobę`,
      ru: `Поровну: ${m[1]} € на человека`,
    }[lang];
  }
  if ((m = text.match(/^\+ (.+) solo tuyo$/))) {
    return {
      en: `+ ${m[1]} yours only`,
      va: `+ ${m[1]} només teu`,
      eu: `+ ${m[1]} zurea bakarrik`,
      pl: `+ ${m[1]} tylko Twoje`,
      ru: `+ ${m[1]} только ваше`,
    }[lang];
  }
  if ((m = text.match(/^Productos \((\d+)\)$/))) {
    return {
      en: `Items (${m[1]})`,
      va: `Productes (${m[1]})`,
      eu: `Produktuak (${m[1]})`,
      pl: `Produkty (${m[1]})`,
      ru: `Товары (${m[1]})`,
    }[lang];
  }

  return null;
}

// Mensaje de estado semanal de Tareas (StatusCard): 3 trozos [antes, resaltado, después]
// para mantener el número/palabra en verde lima y la gramática natural en cada idioma
export function localizedMissingParts(
  total: number,
  missing: number,
  lang: NonSpanishLanguage | 'es',
): [before: string, highlight: string, after: string] {
  if (total === 0) {
    return {
      es: ['Reparte las ', 'tareas', ' de la semana'] as [string, string, string],
      en: ['Assign this week’s ', 'chores', ''] as [string, string, string],
      va: ['Repartix les ', 'tasques', ' de la setmana'] as [string, string, string],
      eu: ['Banatu asteko ', 'zereginak', ''] as [string, string, string],
      pl: ['Podziel ', 'zadania', ' na ten tydzień'] as [string, string, string],
      ru: ['Распределите ', 'задачи', ' на неделю'] as [string, string, string],
    }[lang];
  }
  if (missing === 0) {
    return {
      es: ['¡Semana ', 'completada', '!'] as [string, string, string],
      en: ['Week ', 'completed', '!'] as [string, string, string],
      va: ['Setmana ', 'completada', '!'] as [string, string, string],
      eu: ['Astea ', 'osatuta', '!'] as [string, string, string],
      pl: ['Tydzień ', 'ukończony', '!'] as [string, string, string],
      ru: ['Неделя ', 'завершена', '!'] as [string, string, string],
    }[lang];
  }
  const n = String(missing);
  if (lang === 'es') {
    return missing === 1 ? ['Queda ', '1', ' tarea más'] : ['Quedan ', n, ' tareas más'];
  }
  if (lang === 'en') {
    return missing === 1 ? ['', '1', ' chore left'] : ['', n, ' chores left'];
  }
  if (lang === 'va') {
    return missing === 1 ? ['Queda ', '1', ' tasca més'] : ['Queden ', n, ' tasques més'];
  }
  if (lang === 'eu') {
    return ['', n, ' zeregin geratzen dira'];
  }
  if (lang === 'pl') {
    const cat = pluralCategory(missing, 'pl');
    if (cat === 'one') return ['Zostało ', '1', ' zadanie'];
    if (cat === 'few') return ['Zostały ', n, ' zadania'];
    return ['Zostało ', n, ' zadań'];
  }
  const cat = pluralCategory(missing, 'ru');
  if (cat === 'one') return ['Осталась ', n, ' задача'];
  if (cat === 'few') return ['Осталось ', n, ' задачи'];
  return ['Осталось ', n, ' задач'];
}
