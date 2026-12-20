import { isRecord } from "../shared/is-record";

type NumberLocale = string | string[] | undefined;

const PERCENT_SPACE_LANGUAGES = new Set(["cs", "de", "fi", "fr", "sk", "sv"]);

// Match frontend 20260429.3's blankBeforeUnit/blankBeforePercent helpers:
// percent spacing follows the language, independently of numeric formatting.
function blankBeforeUnit(unit: string, locale: unknown): string {
  if (unit === "°") return "";
  if (unit === "%" && isRecord(locale)) {
    return typeof locale.language === "string" &&
      PERCENT_SPACE_LANGUAGES.has(locale.language)
      ? " "
      : "";
  }
  return " ";
}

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

  return `${number}${blankBeforeUnit(unit, locale)}${unit}`;
}
