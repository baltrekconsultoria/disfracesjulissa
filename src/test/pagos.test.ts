import { describe, it, expect } from "vitest";
import { round2, totalPagado, saldo, excedente, estadoPago, validarMontoPago } from "@/lib/pagos";

const p = (monto: number, anulado = false) => ({ monto, anulado_at: anulado ? "2026-01-01" : null });

describe("pagos del contrato", () => {
  it("suma con decimales sin errores de coma flotante", () => {
    expect(totalPagado([p(0.1), p(0.2)])).toBe(0.3);
    expect(totalPagado([p(33.33), p(33.33), p(33.34)])).toBe(100);
  });

  it("ignora los pagos anulados", () => {
    expect(totalPagado([p(50), p(50, true)])).toBe(50);
  });

  it("calcula saldo cero exacto y marca CANCELADO", () => {
    const pagos = [p(50), p(50)];
    expect(saldo(100, pagos)).toBe(0);
    expect(estadoPago(100, pagos)).toBe("CANCELADO");
  });

  it("marca PARCIAL y PENDIENTE", () => {
    expect(estadoPago(100, [p(50)])).toBe("PARCIAL");
    expect(estadoPago(100, [])).toBe("PENDIENTE");
  });

  it("al anular un pago vuelve a PARCIAL", () => {
    expect(estadoPago(100, [p(50), p(50, true)])).toBe("PARCIAL");
  });

  it("rechaza sobrepago y montos no positivos", () => {
    expect(validarMontoPago("60", 50).ok).toBe(false);
    expect(validarMontoPago("0", 50).ok).toBe(false);
    expect(validarMontoPago("-10", 50).ok).toBe(false);
    expect(validarMontoPago("abc", 50).ok).toBe(false);
    expect(validarMontoPago("50", 50)).toMatchObject({ ok: true, monto: 50 });
  });

  it("si el total baja por debajo de lo pagado, no hay saldo y sí excedente", () => {
    expect(saldo(80, [p(100)])).toBe(0);
    expect(excedente(80, [p(100)])).toBe(20);
  });

  it("round2 redondea a dos decimales", () => {
    expect(round2(10.005)).toBe(10.01);
    expect(round2(10.004)).toBe(10);
  });
});

import { mensajeErrorPago } from "@/hooks/useAlquilerPagos";

describe("mensajeErrorPago", () => {
  it("traduce el error de permisos de RLS", () => {
    expect(mensajeErrorPago({ code: "42501", message: 'new row violates row-level security policy for table "alquiler_pagos"' }))
      .toBe("No tienes permiso para registrar pagos en alquileres");
  });
  it("traduce por texto aunque no venga el código", () => {
    expect(mensajeErrorPago({ message: 'new row violates row-level security policy' }))
      .toBe("No tienes permiso para registrar pagos en alquileres");
  });
  it("deja pasar otros errores tal cual", () => {
    expect(mensajeErrorPago({ message: "monto debe ser mayor a 0" })).toBe("monto debe ser mayor a 0");
  });
});
