import { toIsoDate } from "./operationDate";
import { readXlsxRows } from "./xlsxRead";

const MONTHS = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

export interface ImportedExpense {
  /** Month bucket, for example «Сентябрь». */
  category: string;
  /** Spending type placed under that month. */
  subcategory: string;
  name: string;
  amount: number;
  currency: string;
  createdAt: string;
}

export interface StatementParseResult {
  expenses: ImportedExpense[];
  categoryCount: number;
}

interface Operation {
  createdAt: string;
  amount: number;
  description: string;
  bankCategory: string;
  status: string;
}

const MERCHANTS: { pattern: RegExp; name: string; category: string }[] = [
  { pattern: /yandex.*lavka|яндекс.*лавка/i, name: "Яндекс Лавка", category: "Продукты" },
  { pattern: /yandex.*eda|edarit|яндекс\s*еда|yandex\s*5814/i, name: "Яндекс Еда", category: "Еда" },
  { pattern: /yandex.*drive|драйв|7512/i, name: "Яндекс Драйв", category: "Транспорт" },
  { pattern: /yandex.*\bgo\b|яндекс\s*go/i, name: "Яндекс Go", category: "Транспорт" },
  { pattern: /delimobil|делимобиль/i, name: "Делимобиль", category: "Транспорт" },
  { pattern: /perekrest|перекрест|перекрёст/i, name: "Перекрёсток", category: "Продукты" },
  { pattern: /pyateroch|пятероч/i, name: "Пятёрочка", category: "Продукты" },
  { pattern: /vkusvill|вкусвилл|\bvv[_\s]/i, name: "ВкусВилл", category: "Продукты" },
  { pattern: /samokat|самокат/i, name: "Самокат", category: "Продукты" },
  { pattern: /magnit|магнит/i, name: "Магнит", category: "Продукты" },
  { pattern: /\batak\b|атак/i, name: "Атак", category: "Продукты" },
  { pattern: /\bspar\b/i, name: "SPAR", category: "Продукты" },
  { pattern: /miratorg|мираторг/i, name: "Мираторг", category: "Продукты" },
  { pattern: /burger|бургер/i, name: "Burger King", category: "Еда" },
  { pattern: /rostic|ростикс/i, name: "Rostic's", category: "Еда" },
  { pattern: /dodo|додо/i, name: "Додо Пицца", category: "Еда" },
  { pattern: /cofix/i, name: "Cofix", category: "Еда" },
  { pattern: /drinkit/i, name: "Дринкит", category: "Еда" },
  { pattern: /vkusnoitochka|вкусно\s*и\s*точка/i, name: "Вкусно — и точка", category: "Еда" },
  { pattern: /stolov/i, name: "Столовая", category: "Еда" },
  { pattern: /gorelektrotr/i, name: "Электротранспорт", category: "Транспорт" },
  { pattern: /mos\.?\s*transport/i, name: "Транспорт Москвы", category: "Транспорт" },
  { pattern: /metro|метро/i, name: "Метро", category: "Транспорт" },
  { pattern: /railways|ржд/i, name: "РЖД", category: "Транспорт" },
  { pattern: /gazprom|газпром/i, name: "Газпромнефть", category: "Транспорт" },
  { pattern: /parkomat|ампп|парков/i, name: "Парковка", category: "Транспорт" },
  { pattern: /aptek|аптек|gorzdrav|горздрав|epiona/i, name: "Аптека", category: "Аптеки" },
  { pattern: /cvet|цвет/i, name: "Цветы", category: "Цветы" },
  { pattern: /rostelecom|ростелеком/i, name: "Ростелеком", category: "Связь" },
  { pattern: /aliexpress|алиэкспресс/i, name: "AliExpress", category: "Покупки" },
  { pattern: /gold apple|золотое яблоко/i, name: "Золотое яблоко", category: "Покупки" },
  { pattern: /fixprice|fix price/i, name: "Fix Price", category: "Покупки" },
  { pattern: /chitaj|chitai|читай/i, name: "Читай-город", category: "Покупки" },
  { pattern: /ulybka|улыбка радуг/i, name: "Улыбка радуги", category: "Покупки" },
  { pattern: /nalog|налог/i, name: "Налоги", category: "Налоги" },
  { pattern: /alfa-?travel|альфа-?тревел/i, name: "Альфа-Тревел", category: "Путешествия" },
  { pattern: /hotel|travel|отел/i, name: "Путешествия", category: "Путешествия" },
  { pattern: /vps|firstvds|fornex|хостинг/i, name: "Хостинг", category: "Услуги" },
  { pattern: /funpay/i, name: "FunPay", category: "Развлечения" },
  { pattern: /okeanarium|океанариум/i, name: "Океанариум", category: "Развлечения" },
];

const MCC_CATEGORY: Record<string, string> = {
  "3990": "Транспорт",
  "3991": "Продукты",
  "3992": "Транспорт",
  "4111": "Транспорт",
  "4112": "Транспорт",
  "4121": "Транспорт",
  "4722": "Путешествия",
  "5311": "Покупки",
  "5331": "Покупки",
  "5411": "Продукты",
  "5499": "Продукты",
  "5541": "Транспорт",
  "5691": "Покупки",
  "5812": "Еда",
  "5814": "Еда",
  "5912": "Аптеки",
  "5942": "Покупки",
  "5947": "Покупки",
  "5992": "Цветы",
  "7221": "Развлечения",
  "7299": "Услуги",
  "7372": "Услуги",
  "7512": "Транспорт",
  "7523": "Транспорт",
  "7991": "Развлечения",
  "7998": "Развлечения",
  "8062": "Здоровье",
  "9390": "Налоги",
};

export function parseBankStatement(data: Uint8Array, fallbackCurrency: string): StatementParseResult {
  const rows = readXlsxRows(data);
  const table = findTable(rows);
  const currency = detectCurrency(rows, fallbackCurrency);
  const operations = rows.slice(table.headerIndex + 1).flatMap((row) => {
    const operation = readOperation(row, table.cols);
    return operation ? [operation] : [];
  });

  if (operations.length === 0) {
    throw new Error("В выписке не нашлось операций");
  }

  const expenses: ImportedExpense[] = [];

  for (const operation of operations) {
    if (isCancelled(operation.status) || operation.amount >= 0 || isTransfer(operation.description)) continue;
    const classified = classifyExpense(operation.description, operation.bankCategory);
    if (classified.category === "Переводы") continue;
    expenses.push({
      category: monthName(operation.createdAt),
      subcategory: classified.category,
      name: classified.name,
      amount: Math.abs(operation.amount),
      currency,
      createdAt: operation.createdAt,
    });
  }

  expenses.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name, "ru"));
  return {
    expenses,
    categoryCount: new Set(expenses.map((expense) => expense.category)).size,
  };
}

function findTable(rows: string[][]): {
  headerIndex: number;
  cols: { date: number; amount: number; description: number; category: number; status: number };
} {
  for (let index = 0; index < rows.length; index += 1) {
    const header = Array.from(rows[index], (value) => normalize(value ?? ""));
    const date = header.findIndex((cell) => cell === "дата операции" || cell === "дата транзакции");
    const amount = header.findIndex((cell) => cell.startsWith("сумма"));
    if (date < 0 || amount < 0) continue;
    return {
      headerIndex: index,
      cols: {
        date,
        amount,
        description: header.findIndex((cell) => cell.startsWith("описание") || cell.startsWith("назначение")),
        category: header.findIndex((cell) => cell === "категория"),
        status: header.findIndex((cell) => cell.startsWith("статус")),
      },
    };
  }
  throw new Error("Не удалось найти таблицу операций. Нужны колонки «Дата операции» и «Сумма».");
}

function readOperation(
  row: string[],
  cols: { date: number; amount: number; description: number; category: number; status: number },
): Operation | null {
  const amount = parseSignedAmount(cell(row, cols.amount));
  const createdAt = toIsoDate(cell(row, cols.date));
  if (amount === null || !createdAt) return null;
  return {
    createdAt,
    amount,
    description: cell(row, cols.description),
    bankCategory: cell(row, cols.category),
    status: cell(row, cols.status),
  };
}

function detectCurrency(rows: string[][], fallback: string): string {
  for (const row of rows) {
    const index = row.findIndex((value) => {
      const normalized = normalize(value);
      return normalized.includes("валюта счета") || normalized.includes("валюта счёта");
    });
    if (index < 0) continue;
    const value = row.slice(index + 1).find((cell) => cell.trim());
    if (value) return normalizeCurrency(value, fallback);
  }
  return normalizeCurrency(fallback, "RUB");
}

function normalizeCurrency(value: string, fallback: string): string {
  const code = value.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (code === "RUR" || code === "RUB") return "RUB";
  if (/^[A-Z]{3}$/.test(code)) return code;
  return /^[A-Z]{3}$/.test(fallback) ? fallback : "RUB";
}

function parseSignedAmount(value: string): number | null {
  const cleaned = value.replace(/\u00a0/g, "").replace(/\u2212/g, "-").replace(/\s/g, "").replace(",", ".");
  if (!cleaned) return null;
  const negative = cleaned.startsWith("-") || cleaned.endsWith("-") || (cleaned.startsWith("(") && cleaned.endsWith(")"));
  const amount = Number(cleaned.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(amount) || amount === 0) return null;
  return negative ? -amount : amount;
}

function monthName(iso: string): string {
  const month = Number(iso.slice(5, 7));
  return MONTHS[month - 1] ?? "Без даты";
}

function isCancelled(status: string): boolean {
  return /отмен|отклон|reject|cancel/i.test(status);
}

function isTransfer(description: string): boolean {
  return (
    /перевод/i.test(description) ||
    /на сч[её]т в другой банк/i.test(description) ||
    /между счетами/i.test(description) ||
    /card2card/i.test(description) ||
    /MCC:\s*6538/i.test(description)
  );
}

function classifyExpense(description: string, bankCategory: string): { name: string; category: string } {
  const place = extractPlace(description);
  const payee = extractQrPayee(description);
  const source = place || payee;
  if (source) {
    const rule = MERCHANTS.find((item) => item.pattern.test(source));
    if (rule) return { name: rule.name, category: rule.category };
  }
  if (/мобильная связь/i.test(description)) return { name: "Мобильная связь", category: "Связь" };

  const mcc = description.match(/MCC:\s*(\d+)/i)?.[1] ?? "";
  const byMcc = MCC_CATEGORY[mcc];
  if (byMcc) return { name: source ? tidyMerchant(source) : byMcc, category: byMcc };

  const mappedBank = mapBankCategory(bankCategory);
  if (mappedBank) return { name: source ? tidyMerchant(source) : mappedBank, category: mappedBank };
  if (source) return { name: tidyMerchant(source), category: "Прочее" };
  if (/исходящий платеж qr/i.test(description)) return { name: "Платёж по QR", category: "Прочее" };

  const short = description.replace(/^Категория:\s*/i, "").split(/[.]/)[0]?.trim() ?? "";
  return { name: short.slice(0, 80) || "Операция", category: "Прочее" };
}

function extractPlace(description: string): string {
  const labeled = description.match(/место совершения операции:\s*([^,\n]+)/i);
  if (labeled) return labeled[1].replace(/^[A-Za-z]{2}[/\\][^/\\]+[/\\]/, "").trim();
  const raw = description.match(/[\\/][A-Za-z]{2}[\\/][^\\/]+[\\/]([^\\/\n]+)/);
  return raw ? raw[1].trim() : "";
}

function extractQrPayee(description: string): string {
  return description.match(/Платеж\s+\S+\s+в\s+(.+?)\s+через/i)?.[1]?.trim() ?? "";
}

function mapBankCategory(value: string): string | null {
  const normalized = normalize(value);
  if (!normalized || normalized === "прочие операции" || normalized === "финансовые операции") return null;
  if (normalized.includes("телефон") || normalized.includes("интернет")) return "Связь";
  return value.trim();
}

function tidyMerchant(raw: string): string {
  const withoutGeo = raw.replace(/^[A-Za-z]{2}[/\\][^/\\]+[/\\]/, "").trim();
  const cut = withoutGeo
    .replace(/[_\s]+\d[\w.]*/g, "")
    .replace(/_SBP$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const base = cut || withoutGeo;
  if (/[а-яё]/i.test(base)) return base;
  return base.toLowerCase().replace(/(^|[\s-])([a-zа-яё])/gi, (match) => match.slice(0, -1) + match.slice(-1).toUpperCase());
}

function cell(row: string[], index: number): string {
  if (index < 0) return "";
  return row[index] ?? "";
}

function normalize(value: string): string {
  return (value ?? "").toLowerCase().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}
