import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import axios from 'axios';
import Dashboard from './Dashboard';

jest.mock('axios');
jest.mock('recharts', () => {
  const ReactLib = require('react');
  const Wrapper = ({ children }) => ReactLib.createElement('div', null, children);
  return {
    ResponsiveContainer: Wrapper,
    BarChart: Wrapper,
    Bar: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
  };
});

function configurarAdmin() {
  window.localStorage.setItem('authToken', 'token-prueba');
  window.localStorage.setItem('currentUser', JSON.stringify({ id: 1, nombre: 'Admin', role: 'admin' }));
}

function mockReportes(obtenerVentas) {
  axios.get.mockImplementation((url) => {
    if (url.endsWith('/ventas_diarias')) {
      return Promise.resolve({
        data: {
          ventas_diarias: obtenerVentas(),
          ventas_efectivo: 0,
          ventas_transferencia: 0,
          ventas_mixto: 0,
          porcentaje_transferencia: 0,
        },
      });
    }
    if (url.endsWith('/ganancia_diaria')) {
      return Promise.resolve({ data: { gastos_diarios: 0, ganancia_neta_diaria: 0 } });
    }
    if (url.endsWith('/ventas_semana')) return Promise.resolve({ data: [] });
    if (url.endsWith('/promedio_mensual')) {
      return Promise.resolve({ data: { promedio_mensual: 0, promedio_dia_con_venta: 0 } });
    }
    if (url.endsWith('/resumen')) {
      return Promise.resolve({
        data: { totalIngresos: 0, gananciaNeta: 0, porcentajeGananciaNeta: 0, totalCapitalInvertido: 0 },
      });
    }
    return Promise.resolve({ data: {} });
  });
}

describe('Dashboard - refresco automatico silencioso', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    configurarAdmin();
  });

  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  it('actualiza los valores cada intervalo sin volver a mostrar la pantalla de carga', async () => {
    let ventasActuales = 100000;
    mockReportes(() => ventasActuales);

    render(<Dashboard refreshIntervalMs={60} />);

    expect(await screen.findByText(/100\.000/)).toBeInTheDocument();
    expect(screen.queryByText('Cargando datos del Dashboard...')).not.toBeInTheDocument();

    ventasActuales = 250000;
    await waitFor(() => expect(screen.getByText(/250\.000/)).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.queryByText('Cargando datos del Dashboard...')).not.toBeInTheDocument();
    expect(screen.getByTestId('dashboard-updated').textContent).toMatch(/^Actualizado /);
    expect(axios.get.mock.calls.length).toBeGreaterThan(5);
  });

  it('no consulta cuando la pestana esta oculta', async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    mockReportes(() => 100000);

    render(<Dashboard refreshIntervalMs={40} />);
    await screen.findByText(/100\.000/);
    const llamadasIniciales = axios.get.mock.calls.length;

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    expect(axios.get.mock.calls.length).toBe(llamadasIniciales);
  });
});
