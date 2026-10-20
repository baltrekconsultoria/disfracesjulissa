import { describe, it, expect } from "vitest";
import { fechaNegocioAKommoEpoch } from "../../supabase/functions/_shared/fechas-kommo";

const enLima = (epoch: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(epoch * 1000));

describe("fechaNegocioAKommoEpoch — regresión 000655", () => {
  it("21/10 y 23/10 caen a las 00:00 de Lima", () => {
    expect(fechaNegocioAKommoEpoch("2026-10-21T00:00:00+00:00")).toBe(1792558800);
    expect(fechaNegocioAKommoEpoch("2026-10-23T00:00:00+00:00")).toBe(1792731600);
    expect(enLima(1792558800)).toBe("2026-10-21, 00:00");
    expect(enLima(1792731600)).toBe("2026-10-23, 00:00");
  });
  it("ya no produce los valores con un día menos", () => {
    expect(fechaNegocioAKommoEpoch("2026-10-21")).not.toBe(1792472400);
    expect(fechaNegocioAKommoEpoch("2026-10-23")).not.toBe(1792645200);
  });
});

describe("fechaNegocioAKommoEpoch — calendario", () => {
  it("fecha normal y formatos aceptados", () => {
    expect(fechaNegocioAKommoEpoch("2026-08-28")).toBe(Date.UTC(2026, 7, 28, 5) / 1000);
    expect(fechaNegocioAKommoEpoch("2026-08-28T00:00:00Z")).toBe(Date.UTC(2026, 7, 28, 5) / 1000);
  });
  it("fin de mes y fin de año", () => {
    expect(enLima(fechaNegocioAKommoEpoch("2026-08-31")!)).toBe("2026-08-31, 00:00");
    expect(enLima(fechaNegocioAKommoEpoch("2026-12-31")!)).toBe("2026-12-31, 00:00");
    expect(enLima(fechaNegocioAKommoEpoch("2027-01-01")!)).toBe("2027-01-01, 00:00");
  });
  it("29/02 bisiesto válido; no bisiesto inválido", () => {
    expect(enLima(fechaNegocioAKommoEpoch("2028-02-29")!)).toBe("2028-02-29, 00:00");
    expect(fechaNegocioAKommoEpoch("2026-02-29")).toBeNull();
    expect(fechaNegocioAKommoEpoch("2026-02-31")).toBeNull();
  });
  it("día 31 en mes de 30 es inválido", () => {
    expect(fechaNegocioAKommoEpoch("2026-04-31")).toBeNull();
    expect(fechaNegocioAKommoEpoch("2026-13-01")).toBeNull();
  });
  it("null, undefined e inválidos", () => {
    expect(fechaNegocioAKommoEpoch(null)).toBeNull();
    expect(fechaNegocioAKommoEpoch(undefined)).toBeNull();
    expect(fechaNegocioAKommoEpoch("")).toBeNull();
    expect(fechaNegocioAKommoEpoch("texto")).toBeNull();
    expect(fechaNegocioAKommoEpoch("21/10/2026")).toBeNull();
  });
  it("no depende de la zona horaria del servidor", () => {
    const original = process.env.TZ;
    const r: number[] = [];
    for (const tz of ["UTC", "America/Lima", "Asia/Tokyo", "Pacific/Kiritimati", "Etc/GMT+12"]) {
      process.env.TZ = tz;
      r.push(fechaNegocioAKommoEpoch("2026-10-21")!);
    }
    process.env.TZ = original;
    expect(new Set(r).size).toBe(1);
    expect(r[0]).toBe(1792558800);
  });
});

describe("casos reales: delta 0 días", () => {
  const casos: [string, string, string][] = [
    ["000645", "2026-10-26", "2026-10-29"],
    ["000646", "2026-10-19", "2026-10-22"],
    ["000647", "2026-10-19", "2026-10-21"],
    ["000650", "2026-10-27", "2026-11-02"],
    ["000654", "2026-10-27", "2026-11-01"],
    ["000655", "2026-10-21", "2026-10-23"],
  ];
  it.each(casos)("%s", (_c, rec, dev) => {
    expect(enLima(fechaNegocioAKommoEpoch(`${rec}T00:00:00+00:00`)!).slice(0, 10)).toBe(rec);
    expect(enLima(fechaNegocioAKommoEpoch(`${dev}T00:00:00+00:00`)!).slice(0, 10)).toBe(dev);
  });
});
