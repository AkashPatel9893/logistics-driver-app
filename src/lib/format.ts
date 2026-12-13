/** Short date + time for order lists, in the device's locale. */
export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Day + month, e.g. "15 Sep", in the device's locale. */
export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const RUPEES = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const RUPEES_WITH_PAISE = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "+91 90000 45872": one way to show an Indian mobile everywhere; anything else is left as it is. */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return ten.length === 10 ? `+91 ${ten.slice(0, 5)} ${ten.slice(5)}` : phone;
}

/**
 * Typed or pasted mobile number → its 10 digits. Drops spaces, dashes, a leading +91 / 91 or 0,
 * so a pasted "+91 98765 43210" or "098765 43210" is not cut short. Phone fields have no maxLength:
 * it would truncate the paste before this runs.
 */
export function normalizePhoneInput(text: string): string {
  let digits = text.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length > 10 && digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

/** "₹1,250" / "₹126.70" / "−₹120" — whole rupees plain, otherwise always two decimals. */
export function formatRupees(amount: number): string {
  // Word joiner (U+2060) keeps "−" and "₹" on one line when the text wraps.
  const sign = amount < 0 ? '−\u2060' : '';
  const value = Math.abs(amount);
  const formatter = Number.isInteger(Math.round(value * 100) / 100) ? RUPEES : RUPEES_WITH_PAISE;
  return `${sign}₹${formatter.format(value)}`;
}

/** "1h 25m" / "12 min". */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.max(0, Math.round(minutes))} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** "2.4 km" / "850 m". */
export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

/** Clock time, e.g. "2:38 pm". */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** "Today, 2:38 pm" / "Yesterday, 9:10 am" / "21 Sep, 6:42 pm". */
export function formatDayTime(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const time = formatTime(iso);
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return `${formatShortDate(iso)}, ${time}`;
}

/** A segment that is only a house/flat number, such as "11", "12B" or "#4-2". */
const HOUSE_NUMBER_ONLY = /^#?\d[\w/-]{0,5}$/;

/**
 * First line of an address label: "Hans Bhawan, Wing-1…" → "Hans Bhawan".
 * A bare house number keeps its street: "11, Home street, Bengaluru" → "11, Home street".
 */
export function placeName(label: string): string {
  const [first = '', second] = label.split(',').map((part) => part.trim());
  if (second && HOUSE_NUMBER_ONLY.test(first)) return `${first}, ${second}`;
  return first || label;
}

export function greetingFor(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Make and model as one name, each word once: RC data often repeats the make inside the
 * model ("Tata" + "Tata Ace" → "Tata Ace", model "Tata Tata" → "Tata").
 */
export function vehicleName(...parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  return parts
    .flatMap((part) => (part ?? '').split(/\s+/))
    .filter((word) => {
      const key = word.toLowerCase();
      if (!word || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(' ');
}
