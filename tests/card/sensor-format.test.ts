import { describe, expect, it } from "vitest";
import { formatSensorValue } from "../../src/card/sensor-format";

describe("aggregate sensor formatting", () => {
  it.each([
    ["", "40"],
    ["°", "40°"],
    ["°C", "40 °C"],
    ["W", "40 W"],
    ["%", "40%"],
    [" %", "40  %"],
  ])("uses the exact spacing for unit %j", (unit, expected) => {
    expect(
      formatSensorValue(40, unit, {
        language: "en",
        number_format: "comma_decimal",
      }),
    ).toBe(expected);
  });

  it.each(["cs", "de", "fi", "fr", "sk", "sv"])(
    "uses an ordinary space before percent for language %s regardless of numeric preference",
    (language) => {
      expect(
        formatSensorValue(1234.5, "%", {
          language,
          number_format: "comma_decimal",
        }),
      ).toBe("1,234.5 %");
    },
  );

  it.each([
    ["en", "decimal_comma", "1.234,5%"],
    ["en", "space_comma", "1\u202f234,5%"],
    ["fr", "space_comma", "1\u202f234,5 %"],
    ["de", "none", "1234.5 %"],
    ["en", "none", "1234.5%"],
    ["de-DE", "comma_decimal", "1,234.5%"],
    ["en-US", "comma_decimal", "1,234.5%"],
  ])(
    "keeps percent spacing independent for %s with %s",
    (language, number_format, expected) => {
      expect(formatSensorValue(1234.5, "%", { language, number_format })).toBe(
        expected,
      );
    },
  );

  it("uses the unit helper's fallback when locale data is absent", () => {
    expect(formatSensorValue(40, "%", undefined)).toBe("40 %");
    expect(formatSensorValue(40, "°", undefined)).toBe("40°");
    expect(formatSensorValue(40, "%", {})).toBe("40%");
  });

  it("retains aggregate precision, zero, and ordinary unit output", () => {
    const locale = { language: "en", number_format: "comma_decimal" };
    expect(formatSensorValue(0, "°C", locale)).toBe("0 °C");
    expect(formatSensorValue(21, "°C", locale)).toBe("21 °C");
    expect(formatSensorValue(3.57, "W", locale)).toBe("3.6 W");
    expect(formatSensorValue(3.57, "", locale)).toBe("3.6");
  });
});
