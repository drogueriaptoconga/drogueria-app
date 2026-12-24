import { formatDate } from './Reportes';

describe('Reportes - etiqueta de periodo', () => {
  it('formatea fechas YYYY-MM-DD sin correr un dia por la zona horaria', () => {
    expect(formatDate('2026-12-01')).toBe('01/12/2026');
    expect(formatDate('2026-12-16')).toBe('16/12/2026');
    expect(formatDate('')).toBe('');
  });
});
