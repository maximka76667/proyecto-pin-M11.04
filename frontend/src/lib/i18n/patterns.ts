import { formatAtTime, translateSpanishLongDate, translateSpanishShortDate } from './dates';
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

// Traduce franjas como «12 nov a las 18:00» (o el formato antiguo «12 nov · 18:00») dentro de
// los avisos e intercambios
function translateSlot(slot: string, lang: NonSpanishLanguage): string {
  const atTime = slot.match(/^(.+) a las (\d{1,2}:\d{2})$/);
  if (atTime) return formatAtTime(translateSpanishShortDate(atTime[1], lang), atTime[2], lang);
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

  // ── 0. Textos con variables de la auditoría y de la rama de seguridad ───────────────────
  // Van primero porque algunos empiezan igual que patrones más generales («Subido por…»)

  // 0.1 Avisos nuevos del backend
  if ((m = text.match(/^(.+) se ha unido a la casa\.$/))) {
    const name = m[1];
    return {
      en: `${name} has joined the house.`,
      va: `${name} s'ha unit a la casa.`,
      eu: `${name} etxean sartu da.`,
      pl: `${name} dołączył(a) do domu.`,
      ru: `${name} присоединился(-ась) к дому.`,
    }[lang];
  }
  if ((m = text.match(/^(.+) ya no está en la casa\.$/))) {
    const name = m[1];
    return {
      en: `${name} is no longer in the house.`,
      va: `${name} ja no és a la casa.`,
      eu: `${name} ez dago jada etxean.`,
      pl: `${name} nie mieszka już w domu.`,
      ru: `${name} больше нет в доме.`,
    }[lang];
  }
  if ((m = text.match(/^(.+) ha salido de la casa\.$/))) {
    const name = m[1];
    return {
      en: `${name} has left the house.`,
      va: `${name} ha eixit de la casa.`,
      eu: `${name} etxetik irten da.`,
      pl: `${name} opuścił(a) dom.`,
      ru: `${name} покинул(а) дом.`,
    }[lang];
  }
  if ((m = text.match(/^(.+?) te ha etiquetado: «([\s\S]*)»$/))) {
    const [, name, excerpt] = m;
    return {
      en: `${name} tagged you: "${excerpt}"`,
      va: `${name} t'ha etiquetat: «${excerpt}»`,
      eu: `${name}(e)k etiketatu zaitu: «${excerpt}»`,
      pl: `${name} oznaczył(a) cię: „${excerpt}”`,
      ru: `${name} отметил(а) вас: «${excerpt}»`,
    }[lang];
  }
  if (
    (m = text.match(
      /^«(.+)» era para el (.+)\. Si la entregas ahora ganas la mitad de los puntos(?: \((\d+) de (\d+)\))?\.$/,
    ))
  ) {
    const [, task, rawDate, half, total] = m;
    const date = translateSpanishLongDate(rawDate, lang);
    const pts = half ? ` (${half}/${total})` : '';
    return {
      en: `"${task}" was due on ${date}. If you do it now you get half the points${pts}.`,
      va: `«${task}» era per al ${date}. Si l'entregues ara guanyes la meitat dels punts${pts}.`,
      eu: `«${task}» ${date} egunerako zen. Orain entregatzen baduzu puntuen erdia irabaziko duzu${pts}.`,
      pl: `„${task}” było na ${date}. Jeśli zrobisz je teraz, dostaniesz połowę punktów${pts}.`,
      ru: `Срок «${task}» истёк: ${date}. Если сделать сейчас, получите половину баллов${pts}.`,
    }[lang];
  }

  // 0.2 Pantallas
  if ((m = text.match(/^(.+), de (\d{2}:\d{2}) a (\d{2}:\d{2}) \(\+(\d+) pts\)$/))) {
    const [, rawName, start, end, pts] = m;
    const name = translateExact(rawName);
    return {
      en: `${name}, ${start} to ${end} (+${pts} pts)`,
      va: `${name}, de ${start} a ${end} (+${pts} pts)`,
      eu: `${name}, ${start}-${end} (+${pts} puntu)`,
      pl: `${name}, ${start}–${end} (+${pts} pkt)`,
      ru: `${name}, с ${start} до ${end} (+${pts} б.)`,
    }[lang];
  }
  if ((m = text.match(/^Tarea asignada a (\d+) personas\.$/))) {
    const n = Number(m[1]);
    const people = pickPlural(n, lang, {
      en: { one: 'person', other: 'people' },
      va: { one: 'persona', other: 'persones' },
      eu: { one: 'pertsonari', other: 'pertsonari' },
      pl: { one: 'osobie', few: 'osobom', many: 'osobom' },
      ru: { one: 'человеку', few: 'людям', many: 'людям' },
    });
    return {
      en: `Chore assigned to ${n} ${people}.`,
      va: `Tasca assignada a ${n} ${people}.`,
      eu: `Zeregina ${n} ${people} esleitu zaio.`,
      pl: `Zadanie przypisane ${n} ${people}.`,
      ru: `Задача назначена ${n} ${people}.`,
    }[lang];
  }
  if ((m = text.match(/^(.+) dejará de tener este turno\. La tarea se conserva\.$/))) {
    const name = m[1] === 'Esta persona' ? null : m[1];
    if (!name) {
      return {
        en: 'This person will no longer have this shift. The chore is kept.',
        va: 'Esta persona deixarà de tindre este torn. La tasca es conserva.',
        eu: 'Pertsona honek ez du txanda hau izango. Zeregina mantentzen da.',
        pl: 'Ta osoba nie będzie już mieć tego dyżuru. Zadanie zostaje.',
        ru: 'У этого человека больше не будет этой смены. Задача сохранится.',
      }[lang];
    }
    return {
      en: `${name} will no longer have this shift. The chore is kept.`,
      va: `${name} deixarà de tindre este torn. La tasca es conserva.`,
      eu: `${name}(e)k ez du txanda hau izango. Zeregina mantentzen da.`,
      pl: `${name} nie będzie już mieć tego dyżuru. Zadanie zostaje.`,
      ru: `У ${name} больше не будет этой смены. Задача сохранится.`,
    }[lang];
  }
  if (
    (m = text.match(
      /^“(.*)” se eliminará para todas las personas de la casa\.( También se eliminarán sus asignaciones\.)?$/,
    ))
  ) {
    const [, task, withAssignments] = m;
    const extra = withAssignments
      ? {
          en: ' Its assignments will be deleted too.',
          va: ' També se n’eliminaran les assignacions.',
          eu: ' Bere esleipenak ere ezabatuko dira.',
          pl: ' Jego przypisania też zostaną usunięte.',
          ru: ' Её назначения тоже будут удалены.',
        }[lang]
      : '';
    return (
      {
        en: `"${task}" will be deleted for everyone in the house.`,
        va: `«${task}» s'eliminarà per a totes les persones de la casa.`,
        eu: `«${task}» etxeko guztientzat ezabatuko da.`,
        pl: `„${task}” zostanie usunięte dla wszystkich w domu.`,
        ru: `«${task}» будет удалена для всех в доме.`,
      }[lang] + extra
    );
  }
  if ((m = text.match(/^Hecha \(\+(\d+) pts\)$/))) {
    const pts = m[1];
    return {
      en: `Done (+${pts} pts)`,
      va: `Feta (+${pts} pts)`,
      eu: `Eginda (+${pts} puntu)`,
      pl: `Zrobione (+${pts} pkt)`,
      ru: `Готово (+${pts} б.)`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) de (\d+) pts \(atrasada\)$/))) {
    const [, half, total] = m;
    return {
      en: `${half} of ${total} pts (overdue)`,
      va: `${half} de ${total} pts (endarrerida)`,
      eu: `${half}/${total} puntu (atzeratua)`,
      pl: `${half} z ${total} pkt (zaległe)`,
      ru: `${half} из ${total} б. (просрочена)`,
    }[lang];
  }
  if ((m = text.match(/^Enlace de Google subido(?: por (.+?))? el (.+)$/))) {
    const [, who, date] = m;
    return who
      ? {
          en: `Google link uploaded by ${who} on ${date}`,
          va: `Enllaç de Google pujat per ${who} el ${date}`,
          eu: `${who}(e)k igotako Google esteka, ${date}`,
          pl: `Link Google dodany przez ${who} ${date}`,
          ru: `Ссылка Google, загрузил(а) ${who} ${date}`,
        }[lang]
      : {
          en: `Google link uploaded on ${date}`,
          va: `Enllaç de Google pujat el ${date}`,
          eu: `Google esteka igota, ${date}`,
          pl: `Link Google dodany ${date}`,
          ru: `Ссылка Google загружена ${date}`,
        }[lang];
  }
  if ((m = text.match(/^Subido(?: por (.+?))? el (.+?)(?: \(([^()]+)\))?$/))) {
    const [, who, date, size] = m;
    const extra = size ? ` (${size})` : '';
    return (
      (who
        ? {
            en: `Uploaded by ${who} on ${date}`,
            va: `Pujat per ${who} el ${date}`,
            eu: `${who}(e)k igoa, ${date}`,
            pl: `Dodane przez ${who} ${date}`,
            ru: `Загрузил(а) ${who} ${date}`,
          }[lang]
        : {
            en: `Uploaded on ${date}`,
            va: `Pujat el ${date}`,
            eu: `Igota, ${date}`,
            pl: `Dodane ${date}`,
            ru: `Загружено ${date}`,
          }[lang]) + extra
    );
  }
  if ((m = text.match(/^Te han sacado de «(.+)»$/))) {
    const house = m[1];
    return {
      en: `You were removed from "${house}"`,
      va: `T'han tret de «${house}»`,
      eu: `«${house}» etxetik atera zaituzte`,
      pl: `Usunięto cię z „${house}”`,
      ru: `Вас удалили из «${house}»`,
    }[lang];
  }
  if ((m = text.match(/^Etiquetar a (.+)$/))) {
    const name = m[1];
    return {
      en: `Tag ${name}`,
      va: `Etiquetar ${name}`,
      eu: `Etiketatu ${name}`,
      pl: `Oznacz: ${name}`,
      ru: `Отметить: ${name}`,
    }[lang];
  }
  if ((m = text.match(/^No se han podido guardar los cambios(?: \((.+)\))?$/))) {
    const detail = m[1] ? ` (${translateExact(m[1])})` : '';
    return (
      {
        en: "Couldn't save the changes",
        va: "No s'han pogut guardar els canvis",
        eu: 'Ezin izan dira aldaketak gorde',
        pl: 'Nie udało się zapisać zmian',
        ru: 'Не удалось сохранить изменения',
      }[lang] + detail
    );
  }
  if ((m = text.match(/^Cambio pendiente a (.+): pulsa el enlace que te hemos enviado$/))) {
    const email = m[1];
    return {
      en: `Pending change to ${email}: tap the link we sent you`,
      va: `Canvi pendent a ${email}: prem l'enllaç que t'hem enviat`,
      eu: `${email} helbidera aldaketa zain: sakatu bidali dizugun esteka`,
      pl: `Oczekująca zmiana na ${email}: kliknij link, który ci wysłaliśmy`,
      ru: `Ожидается смена на ${email}: перейдите по ссылке, которую мы отправили`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Tienes un cambio pendiente a (.+)\. El enlace vale hasta el (.+)\. Si pides otro, el anterior deja de valer\.$/,
    ))
  ) {
    const [, email, until] = m;
    return {
      en: `You have a pending change to ${email}. The link is valid until ${until}. If you ask for another one, the previous one stops working.`,
      va: `Tens un canvi pendent a ${email}. L'enllaç val fins al ${until}. Si en demanes un altre, l'anterior deixa de valdre.`,
      eu: `${email} helbidera aldaketa bat duzu zain. Estekak ${until} arte balio du. Beste bat eskatzen baduzu, aurrekoak ez du balioko.`,
      pl: `Masz oczekującą zmianę na ${email}. Link jest ważny do ${until}. Jeśli poprosisz o nowy, poprzedni przestanie działać.`,
      ru: `У вас ожидается смена на ${email}. Ссылка действует до ${until}. Если запросите новую, старая перестанет работать.`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) puntos? (este|ese) mes$/))) {
    const n = Number(m[1]);
    const thisMonth = m[2] === 'este';
    const unit = pickPlural(n, lang, {
      en: { one: 'point', other: 'points' },
      va: { one: 'punt', other: 'punts' },
      eu: { one: 'puntu', other: 'puntu' },
      pl: { one: 'punkt', few: 'punkty', many: 'punktów' },
      ru: { one: 'балл', few: 'балла', many: 'баллов' },
    });
    const when = thisMonth
      ? {
          en: 'this month',
          va: 'este mes',
          eu: 'hilabete honetan',
          pl: 'w tym miesiącu',
          ru: 'в этом месяце',
        }[lang]
      : {
          en: 'that month',
          va: 'eixe mes',
          eu: 'hilabete horretan',
          pl: 'w tamtym miesiącu',
          ru: 'в том месяце',
        }[lang];
    return `${n} ${unit} ${when}`;
  }
  if ((m = text.match(/^(\d+) movimientos?(?:, página (\d+) de (\d+))?$/))) {
    const n = Number(m[1]);
    const unit = pickPlural(n, lang, {
      en: { one: 'transaction', other: 'transactions' },
      va: { one: 'moviment', other: 'moviments' },
      eu: { one: 'mugimendu', other: 'mugimendu' },
      pl: { one: 'operacja', few: 'operacje', many: 'operacji' },
      ru: { one: 'операция', few: 'операции', many: 'операций' },
    });
    const page = m[2]
      ? {
          en: `, page ${m[2]} of ${m[3]}`,
          va: `, pàgina ${m[2]} de ${m[3]}`,
          eu: `, ${m[2]}/${m[3]} orria`,
          pl: `, strona ${m[2]} z ${m[3]}`,
          ru: `, страница ${m[2]} из ${m[3]}`,
        }[lang]
      : '';
    return `${n} ${unit}${page}`;
  }
  if ((m = text.match(/^(.+): toca otro día para un rango, o aplica solo este$/))) {
    const day = m[1];
    return {
      en: `${day}: tap another day for a range, or apply just this one`,
      va: `${day}: toca un altre dia per a un rang, o aplica només este`,
      eu: `${day}: ukitu beste egun bat tarte baterako, edo aplikatu hau bakarrik`,
      pl: `${day}: dotknij innego dnia, aby wybrać zakres, albo zastosuj tylko ten`,
      ru: `${day}: нажмите другой день для диапазона или примените только этот`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Saldrás de «(.+)», como al abandonarla: no puedes tener cuentas pendientes con nadie y, si eres el administrador y hay más gente, antes tienes que dar tu rol\.$/,
    ))
  ) {
    const house = m[1];
    return {
      en: `You'll leave "${house}", just like leaving it: you can't have unsettled debts with anyone and, if you're the admin and there are other people, you have to hand over your role first.`,
      va: `Eixiràs de «${house}», com en abandonar-la: no pots tindre comptes pendents amb ningú i, si eres l'administrador i hi ha més gent, abans has de donar el teu rol.`,
      eu: `«${house}» etxetik irtengo zara, uztean bezala: ezin duzu inorekin konturik kitatu gabe izan eta, administratzailea bazara eta jende gehiago badago, lehenik zure rola eman behar duzu.`,
      pl: `Opuścisz „${house}”, tak jak przy wyjściu z domu: nie możesz mieć z nikim nierozliczonych długów, a jeśli jesteś administratorem i są inni domownicy, najpierw przekaż swoją rolę.`,
      ru: `Вы покинете «${house}», как при выходе из дома: у вас не должно быть непогашенных долгов, а если вы администратор и в доме есть другие люди, сначала передайте свою роль.`,
    }[lang];
  }
  if ((m = text.match(/^Pagaste tú el (.+)$/))) {
    const date = m[1];
    return {
      en: `You paid on ${date}`,
      va: `Vas pagar tu el ${date}`,
      eu: `Zuk ordaindu zenuen, ${date}`,
      pl: `Zapłacono przez ciebie ${date}`,
      ru: `Вы заплатили ${date}`,
    }[lang];
  }
  if ((m = text.match(/^Pagó (.+) el (\d{1,2}[./-]\d{1,2}[./-]\d{2,4})$/))) {
    const [, name, date] = m;
    return {
      en: `Paid by ${name} on ${date}`,
      va: `Ho va pagar ${name} el ${date}`,
      eu: `${name}(e)k ordaindu zuen, ${date}`,
      pl: `Zapłacił(a) ${name} ${date}`,
      ru: `Заплатил(а) ${name} ${date}`,
    }[lang];
  }
  if ((m = text.match(/^Editar (?!asignación de )(.+)$/))) {
    const what = translateExact(m[1]);
    return {
      en: `Edit ${what}`,
      va: `Editar ${what}`,
      eu: `Editatu ${what}`,
      pl: `Edytuj: ${what}`,
      ru: `Изменить: ${what}`,
    }[lang];
  }
  if ((m = text.match(/^Página (\d+) de (\d+)$/))) {
    return {
      en: `Page ${m[1]} of ${m[2]}`,
      va: `Pàgina ${m[1]} de ${m[2]}`,
      eu: `${m[1]}/${m[2]} orria`,
      pl: `Strona ${m[1]} z ${m[2]}`,
      ru: `Страница ${m[1]} из ${m[2]}`,
    }[lang];
  }
  if ((m = text.match(/^Página (\d+), la actual$/))) {
    return {
      en: `Page ${m[1]}, current`,
      va: `Pàgina ${m[1]}, l'actual`,
      eu: `${m[1]}. orria, oraingoa`,
      pl: `Strona ${m[1]}, bieżąca`,
      ru: `Страница ${m[1]}, текущая`,
    }[lang];
  }
  if ((m = text.match(/^Página (\d+)$/))) {
    return {
      en: `Page ${m[1]}`,
      va: `Pàgina ${m[1]}`,
      eu: `${m[1]}. orria`,
      pl: `Strona ${m[1]}`,
      ru: `Страница ${m[1]}`,
    }[lang];
  }
  if ((m = text.match(/^Mínimo (\d+) caracteres\.$/))) {
    const n = m[1];
    return {
      en: `At least ${n} characters.`,
      va: `Mínim ${n} caràcters.`,
      eu: `Gutxienez ${n} karaktere.`,
      pl: `Co najmniej ${n} znaków.`,
      ru: `Минимум ${n} символов.`,
    }[lang];
  }
  if ((m = text.match(/^(.+), (.+), (.+)\. No disponible: (.+)$/))) {
    const [, task, name, slot, conflict] = m;
    const reason = translatePattern(conflict, lang, translateExact) ?? translateExact(conflict);
    return {
      en: `${task}, ${name}, ${slot}. Not available: ${reason}`,
      va: `${task}, ${name}, ${slot}. No disponible: ${reason}`,
      eu: `${task}, ${name}, ${slot}. Ez dago erabilgarri: ${reason}`,
      pl: `${task}, ${name}, ${slot}. Niedostępne: ${reason}`,
      ru: `${task}, ${name}, ${slot}. Недоступно: ${reason}`,
    }[lang];
  }
  if ((m = text.match(/^Has pagado (.+) a (.+)$/))) {
    const [, amount, name] = m;
    return {
      en: `You paid ${amount} to ${name}`,
      va: `Has pagat ${amount} a ${name}`,
      eu: `${amount} ordaindu diozu ${name}(r)i`,
      pl: `Zapłacono ${amount} dla ${name}`,
      ru: `Вы заплатили ${amount} ${name}`,
    }[lang];
  }
  if ((m = text.match(/^Has pagado (.+)$/))) {
    const amount = m[1];
    return {
      en: `You paid ${amount}`,
      va: `Has pagat ${amount}`,
      eu: `${amount} ordaindu duzu`,
      pl: `Zapłacono ${amount}`,
      ru: `Вы заплатили ${amount}`,
    }[lang];
  }
  if ((m = text.match(/^Has recibido (.+) de (.+)$/))) {
    const [, amount, name] = m;
    return {
      en: `You received ${amount} from ${name}`,
      va: `Has rebut ${amount} de ${name}`,
      eu: `${amount} jaso duzu ${name}(r)en eskutik`,
      pl: `Otrzymano ${amount} od ${name}`,
      ru: `Вы получили ${amount} от ${name}`,
    }[lang];
  }

  // 0.3 Mensajes de error del backend con variables
  if ((m = text.match(/^(No se admite el campo|Falta el campo) «(.+)»$/))) {
    const field = m[2];
    return m[1] === 'Falta el campo'
      ? {
          en: `The field "${field}" is missing`,
          va: `Falta el camp «${field}»`,
          eu: `«${field}» eremua falta da`,
          pl: `Brakuje pola „${field}”`,
          ru: `Нет поля «${field}»`,
        }[lang]
      : {
          en: `The field "${field}" isn't allowed`,
          va: `No s'admet el camp «${field}»`,
          eu: `«${field}» eremua ez da onartzen`,
          pl: `Pole „${field}” jest niedozwolone`,
          ru: `Поле «${field}» не допускается`,
        }[lang];
  }
  if ((m = text.match(/^El campo «(.+)» (.+)$/))) {
    const [, field, rule] = m;
    const RULES: Record<string, Record<NonSpanishLanguage, string>> = {
      'es obligatorio': {
        en: 'is required',
        va: 'és obligatori',
        eu: 'derrigorrezkoa da',
        pl: 'jest wymagane',
        ru: 'обязательно',
      },
      'no puede estar vacío': {
        en: "can't be empty",
        va: 'no pot estar buit',
        eu: 'ezin da hutsik egon',
        pl: 'nie może być puste',
        ru: 'не может быть пустым',
      },
      'tiene que ser un texto': {
        en: 'must be text',
        va: 'ha de ser un text',
        eu: 'testua izan behar du',
        pl: 'musi być tekstem',
        ru: 'должно быть текстом',
      },
      'tiene que ser sí o no': {
        en: 'must be yes or no',
        va: 'ha de ser sí o no',
        eu: 'bai edo ez izan behar du',
        pl: 'musi mieć wartość tak lub nie',
        ru: 'должно быть «да» или «нет»',
      },
      'tiene que ser un número entero': {
        en: 'must be a whole number',
        va: 'ha de ser un número enter',
        eu: 'zenbaki osoa izan behar du',
        pl: 'musi być liczbą całkowitą',
        ru: 'должно быть целым числом',
      },
      'tiene que ser un número': {
        en: 'must be a number',
        va: 'ha de ser un número',
        eu: 'zenbakia izan behar du',
        pl: 'musi być liczbą',
        ru: 'должно быть числом',
      },
      'tiene que ser una lista': {
        en: 'must be a list',
        va: 'ha de ser una llista',
        eu: 'zerrenda izan behar du',
        pl: 'musi być listą',
        ru: 'должно быть списком',
      },
      'no es un identificador válido': {
        en: "isn't a valid identifier",
        va: 'no és un identificador vàlid',
        eu: 'ez da identifikatzaile baliozkoa',
        pl: 'nie jest prawidłowym identyfikatorem',
        ru: 'не является допустимым идентификатором',
      },
      'no tiene un valor permitido': {
        en: "doesn't have an allowed value",
        va: 'no té un valor permés',
        eu: 'ez du balio baimendurik',
        pl: 'ma niedozwoloną wartość',
        ru: 'имеет недопустимое значение',
      },
      'no es una fecha válida': {
        en: "isn't a valid date",
        va: 'no és una data vàlida',
        eu: 'ez da data baliozkoa',
        pl: 'nie jest prawidłową datą',
        ru: 'не является допустимой датой',
      },
      'no tiene el formato correcto': {
        en: "doesn't have the right format",
        va: 'no té el format correcte',
        eu: 'ez du formatu egokia',
        pl: 'ma nieprawidłowy format',
        ru: 'имеет неверный формат',
      },
      'es demasiado largo': {
        en: 'is too long',
        va: 'és massa llarg',
        eu: 'luzeegia da',
        pl: 'jest za długie',
        ru: 'слишком длинное',
      },
      'es demasiado corto': {
        en: 'is too short',
        va: 'és massa curt',
        eu: 'laburregia da',
        pl: 'jest za krótkie',
        ru: 'слишком короткое',
      },
      'supera el máximo permitido': {
        en: 'is above the allowed maximum',
        va: 'supera el màxim permés',
        eu: 'baimendutako gehienekoa gainditzen du',
        pl: 'przekracza dozwolone maksimum',
        ru: 'превышает допустимый максимум',
      },
      'está por debajo del mínimo permitido': {
        en: 'is below the allowed minimum',
        va: 'està per davall del mínim permés',
        eu: 'baimendutako gutxienekoaren azpitik dago',
        pl: 'jest poniżej dozwolonego minimum',
        ru: 'ниже допустимого минимума',
      },
      'tiene demasiados elementos': {
        en: 'has too many items',
        va: 'té massa elements',
        eu: 'elementu gehiegi ditu',
        pl: 'ma za dużo elementów',
        ru: 'содержит слишком много элементов',
      },
      'tiene muy pocos elementos': {
        en: 'has too few items',
        va: 'té massa pocs elements',
        eu: 'elementu gutxiegi ditu',
        pl: 'ma za mało elementów',
        ru: 'содержит слишком мало элементов',
      },
      'no es válido': {
        en: "isn't valid",
        va: 'no és vàlid',
        eu: 'ez da baliozkoa',
        pl: 'jest nieprawidłowe',
        ru: 'недопустимо',
      },
    };
    const translated = RULES[rule]?.[lang];
    if (translated) {
      return {
        en: `The field "${field}" ${translated}`,
        va: `El camp «${field}» ${translated}`,
        eu: `«${field}» eremua: ${translated}`,
        pl: `Pole „${field}” ${translated}`,
        ru: `Поле «${field}» ${translated}`,
      }[lang];
    }
  }
  if ((m = text.match(/^(.+) ya administra otra casa con el mismo nombre$/))) {
    const name = m[1];
    return {
      en: `${name} already manages another house with the same name`,
      va: `${name} ja administra una altra casa amb el mateix nom`,
      eu: `${name}(e)k izen bereko beste etxe bat administratzen du jada`,
      pl: `${name} zarządza już innym domem o tej samej nazwie`,
      ru: `${name} уже управляет другим домом с таким же названием`,
    }[lang];
  }
  if ((m = text.match(/^El calendario no puede abarcar más de (\d+) días$/))) {
    const n = m[1];
    return {
      en: `The calendar can't cover more than ${n} days`,
      va: `El calendari no pot abastar més de ${n} dies`,
      eu: `Egutegiak ezin ditu ${n} egun baino gehiago hartu`,
      pl: `Kalendarz nie może obejmować więcej niż ${n} dni`,
      ru: `Календарь не может охватывать больше ${n} дней`,
    }[lang];
  }
  if ((m = text.match(/^El piso ya tiene (\d+) documentos: borra alguno para añadir más$/))) {
    const n = m[1];
    return {
      en: `The house already has ${n} documents: delete some to add more`,
      va: `El pis ja té ${n} documents: esborra'n algun per a afegir-ne més`,
      eu: `Etxeak ${n} dokumentu ditu jada: ezabatu batzuk gehiago gehitzeko`,
      pl: `Dom ma już ${n} dokumentów: usuń któryś, aby dodać kolejne`,
      ru: `В доме уже ${n} документов: удалите какой-нибудь, чтобы добавить новые`,
    }[lang];
  }
  if ((m = text.match(/^Hay demasiadas preferencias \(como mucho (\d+)\)$/))) {
    const n = m[1];
    return {
      en: `Too many preferences (at most ${n})`,
      va: `Hi ha massa preferències (com a molt ${n})`,
      eu: `Hobespen gehiegi daude (gehienez ${n})`,
      pl: `Za dużo preferencji (najwyżej ${n})`,
      ru: `Слишком много предпочтений (не больше ${n})`,
    }[lang];
  }
  if ((m = text.match(/^El reparto no es válido\. ([\s\S]+)$/))) {
    const details = m[1];
    return {
      en: `The split isn't valid. ${details}`,
      va: `El repartiment no és vàlid. ${details}`,
      eu: `Banaketa ez da baliozkoa. ${details}`,
      pl: `Podział jest nieprawidłowy. ${details}`,
      ru: `Распределение недопустимо. ${details}`,
    }[lang];
  }
  if ((m = text.match(/^(.+) ya no está en la casa: el intercambio no se puede hacer$/))) {
    const name = m[1];
    return {
      en: `${name} is no longer in the house: the swap can't go ahead`,
      va: `${name} ja no és a la casa: l'intercanvi no es pot fer`,
      eu: `${name} ez dago jada etxean: ezin da trukea egin`,
      pl: `${name} nie mieszka już w domu: zamiana nie jest możliwa`,
      ru: `${name} больше нет в доме: обмен невозможен`,
    }[lang];
  }
  if ((m = text.match(/^No se puede solicitar el cambio\. (.+)$/))) {
    const rest = m[1];
    const prefix = {
      en: "The swap can't be requested.",
      va: 'No es pot sol·licitar el canvi.',
      eu: 'Ezin da aldaketa eskatu.',
      pl: 'Nie można poprosić o zamianę.',
      ru: 'Нельзя запросить обмен.',
    }[lang];
    let r: RegExpMatchArray | null;
    if (
      (r = rest.match(/^A esa hora ya tienes otra tarea asignada que se solapa con la de (.+)$/))
    ) {
      return `${prefix} ${
        {
          en: `At that time you already have another chore that overlaps with ${r[1]}'s`,
          va: `A eixa hora ja tens una altra tasca assignada que se solapa amb la de ${r[1]}`,
          eu: `Ordu horretan beste zeregin bat duzu ${r[1]}(r)enarekin gainjartzen dena`,
          pl: `O tej godzinie masz już inne zadanie, które nakłada się na zadanie ${r[1]}`,
          ru: `В это время у вас уже есть другая задача, которая пересекается с задачей ${r[1]}`,
        }[lang]
      }`;
    }
    if (
      (r = rest.match(/^No tienes disponibilidad en tu calendario para realizar la tarea de (.+)$/))
    ) {
      return `${prefix} ${
        {
          en: `You're not available in your calendar to do ${r[1]}'s chore`,
          va: `No tens disponibilitat en el teu calendari per a fer la tasca de ${r[1]}`,
          eu: `Ez duzu erabilgarritasunik zure egutegian ${r[1]}(r)en zeregina egiteko`,
          pl: `Nie masz w kalendarzu wolnego czasu na zadanie ${r[1]}`,
          ru: `В вашем календаре нет свободного времени для задачи ${r[1]}`,
        }[lang]
      }`;
    }
    if ((r = rest.match(/^(.+) ya tiene otra tarea asignada a la hora de la tuya$/))) {
      return `${prefix} ${
        {
          en: `${r[1]} already has another chore at the time of yours`,
          va: `${r[1]} ja té una altra tasca assignada a l'hora de la teua`,
          eu: `${r[1]}(e)k beste zeregin bat du zurearen orduan`,
          pl: `${r[1]} ma już inne zadanie w czasie twojego`,
          ru: `У ${r[1]} уже есть другая задача во время вашей`,
        }[lang]
      }`;
    }
    if (
      (r = rest.match(/^(.+) no tiene disponibilidad en su calendario para realizar tu tarea$/))
    ) {
      return `${prefix} ${
        {
          en: `${r[1]} isn't available in their calendar to do your chore`,
          va: `${r[1]} no té disponibilitat en el seu calendari per a fer la teua tasca`,
          eu: `${r[1]}(e)k ez du erabilgarritasunik bere egutegian zure zeregina egiteko`,
          pl: `${r[1]} nie ma w kalendarzu wolnego czasu na twoje zadanie`,
          ru: `В календаре ${r[1]} нет свободного времени для вашей задачи`,
        }[lang]
      }`;
    }
  }
  if ((m = text.match(/^(.+) ya tiene una tarea asignada en ese horario$/))) {
    const name = m[1];
    return {
      en: `${name} already has a chore at that time`,
      va: `${name} ja té una tasca assignada en eixe horari`,
      eu: `${name}(e)k badu zeregin bat ordutegi horretan`,
      pl: `${name} ma już zadanie w tym czasie`,
      ru: `У ${name} уже есть задача в это время`,
    }[lang];
  }
  if ((m = text.match(/^(.+) ya tiene otra tarea asignada que se solapa con ese horario$/))) {
    const name = m[1];
    return {
      en: `${name} already has another chore that overlaps with that time`,
      va: `${name} ja té una altra tasca assignada que se solapa amb eixe horari`,
      eu: `${name}(e)k badu ordutegi horrekin gainjartzen den beste zeregin bat`,
      pl: `${name} ma już inne zadanie, które nakłada się na ten czas`,
      ru: `У ${name} уже есть другая задача, пересекающаяся с этим временем`,
    }[lang];
  }
  if (
    (m = text.match(
      /^Con esa duración, el turno del (\d{4}-\d{2}-\d{2}) terminaría después de medianoche$/,
    ))
  ) {
    const day = m[1];
    return {
      en: `With that duration, the shift on ${day} would end after midnight`,
      va: `Amb eixa duració, el torn del ${day} acabaria després de mitjanit`,
      eu: `Iraupen horrekin, ${day} eguneko txanda gauerdia ondoren amaituko litzateke`,
      pl: `Przy takim czasie trwania dyżur z ${day} skończyłby się po północy`,
      ru: `С такой продолжительностью смена ${day} закончится после полуночи`,
    }[lang];
  }
  if ((m = text.match(/^(.+) tiene que ser un día con el formato AAAA-MM-DD$/))) {
    const field = m[1];
    return {
      en: `${field} must be a day in YYYY-MM-DD format`,
      va: `${field} ha de ser un dia amb el format AAAA-MM-DD`,
      eu: `${field}(e)k UUUU-HH-EE formatuko egun bat izan behar du`,
      pl: `${field} musi być dniem w formacie RRRR-MM-DD`,
      ru: `${field} должно быть днём в формате ГГГГ-ММ-ДД`,
    }[lang];
  }

  if ((m = text.match(/^(.+) \(tú\)$/))) {
    const name = translateExact(m[1]);
    return {
      en: `${name} (you)`,
      va: `${name} (tu)`,
      eu: `${name} (zu)`,
      pl: `${name} (ty)`,
      ru: `${name} (вы)`,
    }[lang];
  }
  if ((m = text.match(/^(\d+) min$/))) {
    const n = m[1];
    return { en: `${n} min`, va: `${n} min`, eu: `${n} min`, pl: `${n} min`, ru: `${n} мин` }[lang];
  }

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
    (m = text.match(/^(.+) te propone cambiar su «(.+)» \(([^)]+)\) por tu «(.+)» \(([^)]+)\)\.$/))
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
    (m = text.match(/^(.+) ha marcado «(.+)» como hecha\. Te toca confirmarla o rechazarla\.$/))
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
  if ((m = text.match(/^(.+) ha eliminado (.+) \(([^)]+)\)\. Ya no le debes ese importe\.$/))) {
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
  if (
    (m = text.match(/^Falta el precio de (\d+) productos?(\. Toca para completarlo(?:s)?\.)?$/))
  ) {
    const n = Number(m[1]);
    const tap = Boolean(m[2]);
    const base = {
      en: n === 1 ? '1 item is missing a price' : `${n} items are missing prices`,
      va: n === 1 ? "Falta el preu d'1 producte" : `Falta el preu de ${n} productes`,
      eu: n === 1 ? 'Produktu baten prezioa falta da' : `${n} produkturen prezioa falta da`,
      pl: n === 1 ? 'Brakuje ceny dla 1 produktu' : `Brakuje cen dla ${n} produktów`,
      ru: n === 1 ? 'Не указана цена для 1 товара' : `Не указаны цены для ${n} товаров`,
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
  if ((m = text.match(/^Enviada a verificar a (.+)\. Ganarás los puntos cuando la confirme\.$/))) {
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
  if ((m = text.match(/^(.+) te ofrece (.+) \(([^)]+)\) a cambio de tu (.+) \(([^)]+)\)\.$/))) {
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
  if ((m = text.match(/^Ofreces (.+) \(([^)]+)\) a cambio de (.+) de (.+) \(([^)]+)\)\.$/))) {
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
  // La hoja de una tarea: «TAREA DE LIMPIEZA»
  if ((m = text.match(/^TAREA DE (.+)$/))) {
    const rawCat = m[1];
    const titleCat = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).toLowerCase();
    const cat = translateExact(titleCat).toUpperCase();
    return {
      en: `${cat} CHORE`,
      va: `TASCA DE ${cat}`,
      eu: `${cat} ZEREGINA`,
      pl: `ZADANIE: ${cat}`,
      ru: `ЗАДАЧА: ${cat}`,
    }[lang];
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
  if ((m = text.match(/^¡Únete a (.+) en JOMIS! Usa el código de invitación: (.+)$/))) {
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
    (m = text.match(/^Elige la tarea de un compañero para cambiarla por «(.+)» \(([^)]+)\)\.$/))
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
