import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import Gastos from './Gastos';

jest.mock('axios');

const SALDOS_INICIALES = [
  { medio: 'Efectivo', saldo_inicial: 100000, total_gastos: 0, saldo_actual: 100000 },
  { medio: 'Nequi', saldo_inicial: 50000, total_gastos: 0, saldo_actual: 50000 },
];

function configurarUsuario(role) {
  window.localStorage.setItem('authToken', 'token-prueba');
  window.localStorage.setItem('currentUser', JSON.stringify({ id: 1, nombre: 'Prueba', role }));
}

function mockSaldos() {
  let saldosActuales = SALDOS_INICIALES.map((s) => ({ ...s }));

  axios.get.mockImplementation((url) => {
    if (url.endsWith('/api/gastos/saldos')) {
      return Promise.resolve({ data: saldosActuales.map((s) => ({ ...s })) });
    }
    return Promise.resolve({ data: [] });
  });

  axios.put.mockImplementation((url, payload) => {
    if (url.endsWith('/api/gastos/saldos')) {
      saldosActuales = payload.saldos.map((s) => ({
        medio: s.medio,
        saldo_inicial: s.saldo_inicial,
        total_gastos: 0,
        saldo_actual: s.saldo_inicial,
      }));
      return Promise.resolve({ data: { message: 'Saldos actualizados' } });
    }
    return Promise.resolve({ data: {} });
  });
}

describe('Gastos - bloqueo de saldos iniciales', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    window.alert = jest.fn();
  });

  it('muestra los saldos bloqueados para el admin y solo permite editarlos tras pulsar Cambiar', async () => {
    configurarUsuario('admin');
    mockSaldos();

    render(<Gastos />);

    const efectivoBloqueado = await screen.findByLabelText('Saldo inicial Efectivo bloqueado');
    expect(efectivoBloqueado).toBeDisabled();
    await waitFor(() => expect(efectivoBloqueado).toHaveValue(100000));
    expect(screen.getByLabelText('Saldo inicial Nequi bloqueado')).toBeDisabled();
    expect(screen.queryByPlaceholderText('Escribe tu clave para guardar los saldos')).not.toBeInTheDocument();

    const totalEsperado = (150000).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).replace(/\u00a0/g, ' ');
    await waitFor(() => expect(screen.getByTestId('saldo-total').textContent.replace(/\u00a0/g, ' ')).toContain(totalEsperado));
    expect(screen.getByText('Efectivo + Nequi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar saldos iniciales' }));

    const efectivoEditable = screen.getByLabelText('Saldo inicial Efectivo');
    expect(efectivoEditable).not.toBeDisabled();
    expect(screen.getByPlaceholderText('Escribe tu clave para guardar los saldos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('al guardar con clave vuelve a bloquear las celdas y conserva los valores guardados', async () => {
    configurarUsuario('admin');
    mockSaldos();

    render(<Gastos />);

    await screen.findByLabelText('Saldo inicial Efectivo bloqueado');
    await waitFor(() => expect(screen.getByLabelText('Saldo inicial Nequi bloqueado')).toHaveValue(50000));
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar saldos iniciales' }));

    fireEvent.change(screen.getByLabelText('Saldo inicial Efectivo'), { target: { value: '150000' } });
    fireEvent.change(screen.getByPlaceholderText('Escribe tu clave para guardar los saldos'), { target: { value: 'ClaveAdmin1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos iniciales' }));

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining('/api/gastos/saldos'),
        {
          clave: 'ClaveAdmin1234',
          saldos: [
            { medio: 'Efectivo', saldo_inicial: 150000 },
            { medio: 'Nequi', saldo_inicial: 50000 },
          ],
        },
        expect.any(Object)
      );
    });

    const efectivoBloqueado = await screen.findByLabelText('Saldo inicial Efectivo bloqueado');
    expect(efectivoBloqueado).toBeDisabled();
    await waitFor(() => expect(efectivoBloqueado).toHaveValue(150000));
    expect(screen.queryByPlaceholderText('Escribe tu clave para guardar los saldos')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar saldos iniciales' })).not.toBeInTheDocument();

    const totalActualizado = (200000).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).replace(/\u00a0/g, ' ');
    await waitFor(() => expect(screen.getByTestId('saldo-total').textContent.replace(/\u00a0/g, ' ')).toContain(totalActualizado));
    expect(screen.getByRole('status')).toHaveTextContent('Cambio exitoso: saldos iniciales guardados.');
  });

  it('muestra Contraseña errada cuando la clave de administrador es incorrecta', async () => {
    configurarUsuario('admin');
    mockSaldos();
    axios.put.mockRejectedValueOnce({
      response: { status: 403, data: { error: 'Clave incorrecta. Solo el administrador puede cambiar los saldos iniciales.' } },
    });

    render(<Gastos />);

    await screen.findByLabelText('Saldo inicial Efectivo bloqueado');
    await waitFor(() => expect(screen.getByLabelText('Saldo inicial Efectivo bloqueado')).toHaveValue(100000));
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar saldos iniciales' }));
    fireEvent.change(screen.getByPlaceholderText('Escribe tu clave para guardar los saldos'), { target: { value: 'ClaveEquivocada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos iniciales' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Contraseña errada');
    expect(screen.getByPlaceholderText('Escribe tu clave para guardar los saldos')).toHaveValue('');
  });

  it('cancelar la edicion restaura los valores guardados y vuelve a bloquear', async () => {
    configurarUsuario('admin');
    mockSaldos();

    render(<Gastos />);

    await screen.findByLabelText('Saldo inicial Efectivo bloqueado');
    await waitFor(() => expect(screen.getByLabelText('Saldo inicial Efectivo bloqueado')).toHaveValue(100000));
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar saldos iniciales' }));
    fireEvent.change(screen.getByLabelText('Saldo inicial Efectivo'), { target: { value: '999999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    const efectivoBloqueado = screen.getByLabelText('Saldo inicial Efectivo bloqueado');
    expect(efectivoBloqueado).toBeDisabled();
    await waitFor(() => expect(efectivoBloqueado).toHaveValue(100000));
    expect(axios.put).not.toHaveBeenCalled();
  });

  it('registra un gasto mixto enviando el desglose de Efectivo y Nequi', async () => {
    configurarUsuario('vendedor');
    mockSaldos();
    axios.post = jest.fn().mockResolvedValue({ data: { message: 'ok' } });

    render(<Gastos />);
    await waitFor(() => expect(axios.get).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: 'Arreglo' } });
    fireEvent.click(screen.getByLabelText('Mixto (Efectivo + Nequi)'));
    fireEvent.change(screen.getByLabelText('Parte en Efectivo'), { target: { value: '40000' } });
    fireEvent.change(screen.getByLabelText('Parte en Nequi'), { target: { value: '60000' } });

    expect(screen.getByText(/Total del gasto:/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Gasto' }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/gastos'),
        {
          concepto: 'Arreglo',
          medio_pago: 'Mixto',
          monto: 100000,
          monto_efectivo: 40000,
          monto_nequi: 60000,
        },
        expect.any(Object)
      );
    });
  });

  it('registra dinero que entra en Efectivo y Nequi sin exigir concepto', async () => {
    configurarUsuario('admin');
    mockSaldos();
    axios.post = jest.fn().mockResolvedValue({ data: { message: 'ok' } });

    render(<Gastos />);
    await waitFor(() => expect(axios.get).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Ingreso en Efectivo'), { target: { value: '140400' } });
    fireEvent.change(screen.getByLabelText('Ingreso en Nequi'), { target: { value: '176500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar ingreso' }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/gastos/ingresos'),
        { monto_efectivo: 140400, monto_nequi: 176500, concepto: '' },
        expect.any(Object)
      );
    });
  });

  it('actualiza las tarjetas de saldo después de registrar un ingreso', async () => {
    configurarUsuario('vendedor');
    let saldosActuales = SALDOS_INICIALES.map((s) => ({ ...s }));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/gastos/saldos')) return Promise.resolve({ data: saldosActuales.map((s) => ({ ...s })) });
      return Promise.resolve({ data: [] });
    });
    axios.post = jest.fn().mockImplementation(async (url, payload) => {
      if (url.endsWith('/api/gastos/ingresos')) {
        saldosActuales = saldosActuales.map((s) => (
          s.medio === 'Efectivo'
            ? { ...s, total_ingresos: payload.monto_efectivo, saldo_actual: s.saldo_actual + payload.monto_efectivo }
            : s
        ));
      }
      return { data: { message: 'ok' } };
    });

    render(<Gastos />);
    await waitFor(() => expect(screen.getByLabelText('Ingreso en Efectivo')).toBeInTheDocument());
    await waitFor(() => expect(document.querySelector('.saldo-card.efectivo .saldo-actual')).toHaveTextContent(/100\.000/));

    fireEvent.change(screen.getByLabelText('Ingreso en Efectivo'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar ingreso' }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalled();
      expect(document.querySelector('.saldo-card.efectivo .saldo-actual')).toHaveTextContent(/101\.000/);
    });
  });

  it('muestra el historial de ingresos y permite borrarlo solo al admin', async () => {
    configurarUsuario('admin');
    mockSaldos();
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/gastos/saldos')) return Promise.resolve({ data: SALDOS_INICIALES });
      if (url.endsWith('/api/gastos/ingresos')) {
        return Promise.resolve({
          data: [{ id: 7, fecha_ingreso: '2026-12-31', monto_efectivo: 140400, monto_nequi: 176500, concepto: 'Conteo del dia', nombre_usuario: 'admin' }],
        });
      }
      return Promise.resolve({ data: [] });
    });

    render(<Gastos />);

    expect(await screen.findByText('Conteo del dia')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Borrar' })).toBeInTheDocument();
  });

  it('el vendedor no ve controles para editar saldos iniciales', async () => {
    configurarUsuario('vendedor');
    mockSaldos();

    render(<Gastos />);

    await waitFor(() => expect(axios.get).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Cambiar saldos iniciales' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Saldo inicial Efectivo bloqueado')).not.toBeInTheDocument();
    expect(screen.getByText(/Solo el administrador puede asignar o editar los saldos iniciales/)).toBeInTheDocument();
  });
});
