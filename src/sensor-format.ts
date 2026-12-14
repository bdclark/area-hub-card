import { isRecord } from "./config";

type NumberLocale = string | string[] | undefined;

function numberLocale(locale: unknown): NumberLocale {
  if (!isRecord(locale)) return undefined;
  switch (locale.number_format) {
    case "comma_decimal":
      return ["en-US", "en"];
    case "decimal_comma":
      return ["de", "es", "it"];
    case "space_comma":
      return ["fr", "sv", "cs"];
    case "quote_decimal":
      return ["de-CH"];
    case "system":
      return undefined;
    default:
      return typeof locale.language === "string" ? locale.language : undefined;
  }
}

export function formatSensorValue(
  value: number,
  unit: string,
  locale: unknown,
): string {
  const numberFormat = isRecord(locale) ? locale.number_format : undefined;
  const resolvedLocale =
    numberFormat === "none" ? "en-US" : numberLocale(locale);
  const number = new Intl.NumberFormat(resolvedLocale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
    useGrouping: numberFormat !== "none",
  }).format(value);
  if (!unit) return number;

  // Home Assistant uses locale-specific percent spacing and a normal space for other units.
  if (unit === "%") {
    const parts = new Intl.NumberFormat(resolvedLocale, {
      style: "percent",
    }).formatToParts(1);
    const percentIndex = parts.findIndex((part) => part.type === "percentSign");
    const spacing =
      percentIndex > 0 && parts[percentIndex - 1]?.type === "literal"
        ? parts[percentIndex - 1]!.value
        : "";
    return `${number}${spacing}${unit}`;
  }
  return `${number} ${unit}`;
}
