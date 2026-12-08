import { describe, expect, it } from 'vitest';
import { parseCumpleanos } from '@/lib/comercial/cumpleanos';
describe('cumpleaños sin año', () => {
  it.each(['01/01','29/02','30/04','31/12'])('acepta %s', s => expect(parseCumpleanos(s)?.texto).toBe(s));
  it.each(['','1/01','01/1','00/01','30/02','31/04','01/13','29/02/2000','12-03'])('rechaza %s', s => expect(parseCumpleanos(s)).toBeNull());
});
