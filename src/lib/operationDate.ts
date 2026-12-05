/** Parses a bank-statement date into a UTC noon timestamp so the calendar day does not shift. */
export function toIsoDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const dmy = trimmed.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const iso = `${year}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}T12:00:00.000Z`;
    if (!Number.isNaN(Date.parse(iso))) return iso;
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const iso = trimmed.length === 10 ? `${trimmed}T12:00:00.000Z` : trimmed;
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) {
      return trimmed.length === 10 ? iso : parsed.toISOString();
    }
  }

  if (/^\d{5,6}(?:\.\d+)?$/.test(trimmed)) {
    const serial = Math.floor(Number(trimmed));
    if (serial > 20000 && serial < 80000) {
      const utc = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      const year = utc.getUTCFullYear();
      const month = String(utc.getUTCMonth() + 1).padStart(2, "0");
      const day = String(utc.getUTCDate()).padStart(2, "0");
      return `${year}-${month}-${day}T12:00:00.000Z`;
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}
