import React from 'react';
import { act, render, fireEvent, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import PuntoDeVenta from './PuntoDeVenta';

jest.mock('axios');

const busqueda = 'input[placeholder="Buscar producto por nombre o código..."]';

const productoBase = {
  id: 1,
  nombre: 'Paracetamol',
  precio_unidad: 2000,
  precio_por_sobre: 18000,
  precio_por_caja: 150000,
  venta_exclusiva_sobre: false,
  venta_exclusiva_caja: false,
  unidades_por_sobre: 10,
  unidades_por_caja: 20,
  precio_solo_sobre: 0,
  precio_solo_caja: 0,
  cantidad_solo_sobre: 0,
  cantidad_solo_caja: 0,
  stock_total: 5,
};

describe('PuntoDeVenta scanner flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not trigger the sale confirmation when a new scan arrives immediately after adding an item', async () => {
    axios.get.mockResolvedValue({ data: [productoBase] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');

    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => {
      expect(screen.getByText('Paracetamol')).toBeInTheDocument();
    });
    expect(input).toHaveFocus();

    fireEvent(document, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(screen.queryByText('Confirmar Venta')).not.toBeInTheDocument();
  });

  it('keeps consecutive scans in the cart when their searches finish out of order', async () => {
    let resolveFirst;
    let resolveSecond;
    const firstSearch = new Promise((resolve) => { resolveFirst = resolve; });
    const secondSearch = new Promise((resolve) => { resolveSecond = resolve; });

    axios.get
      .mockReturnValueOnce(firstSearch)
      .mockReturnValueOnce(secondSearch);

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '111' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });
    fireEvent.change(input, { target: { value: '222' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await act(async () => {
      resolveSecond({ data: [{ ...productoBase, id: 2, nombre: 'Ibuprofeno', precio_unidad: 3000 }] });
      resolveFirst({ data: [{ ...productoBase, id: 1 }] });
    });

    await waitFor(() => {
      expect(screen.getByText('Paracetamol')).toBeInTheDocument();
      expect(screen.getByText('Ibuprofeno')).toBeInTheDocument();
    });
  });

  it('only opens and confirms a sale through the visible buttons, not global Enter or Space', async () => {
    axios.get.mockResolvedValue({ data: [productoBase] });
    axios.post.mockResolvedValue({ data: { venta_id: 10 } });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => expect(screen.getByText('Paracetamol')).toBeInTheDocument());

    fireEvent(document, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fireEvent(document, new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(screen.queryByText('Confirmar Venta')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Procesar Venta' }));
    expect(screen.getByText('Confirmar Venta')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Transferencia'));
    fireEvent(document, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(axios.post).not.toHaveBeenCalled();
    expect(screen.getByText('Confirmar Venta')).toBeInTheDocument();
  });

  it('prefiere el producto con stock cuando el codigo coincide con un duplicado viejo', async () => {
    const agotado = { ...productoBase, id: 1512, nombre: 'Rubor viejo', codigo_producto: '7703378006720', stock_total: 0 };
    const activo = { ...productoBase, id: 3161, nombre: 'Rubor activo', codigo_producto: '7703378006720#3836004LCF', stock_total: 3 };
    axios.get.mockResolvedValue({ data: [agotado, activo] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '7703378006720' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => expect(screen.getByText('Rubor activo')).toBeInTheDocument());
    expect(screen.queryByText('Rubor viejo')).not.toBeInTheDocument();
    expect(input.value).toBe('');
    expect(document.querySelectorAll('.search-result-item')).toHaveLength(0);
  });

  it('no rellena resultados con respuestas viejas de sugerencias despues de agregar un producto', async () => {
    let resolveSugerencia;
    const sugerenciaPendiente = new Promise((resolve) => { resolveSugerencia = resolve; });
    axios.get
      .mockReturnValueOnce(sugerenciaPendiente)
      .mockResolvedValueOnce({ data: [productoBase] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '770' } });
    await new Promise((resolve) => setTimeout(resolve, 240));
    expect(axios.get).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: '7702006208529' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => expect(screen.getByText('Paracetamol')).toBeInTheDocument());

    await act(async () => {
      resolveSugerencia({ data: [{ ...productoBase, id: 99, nombre: 'Resultado viejo' }] });
    });
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(screen.queryByText('Resultado viejo')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.search-result-item')).toHaveLength(0);
  });

  it('limpia el buscador si el producto ya estaba en todas sus presentaciones', async () => {
    const soloUnidad = {
      ...productoBase,
      precio_por_sobre: 0,
      precio_por_caja: 0,
      unidades_por_sobre: 0,
      unidades_por_caja: 0,
    };
    axios.get.mockResolvedValue({ data: [soloUnidad] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });
    await waitFor(() => expect(screen.getByText('Paracetamol')).toBeInTheDocument());

    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => {
      expect(screen.getByText('Este producto ya fue agregado en todas sus presentaciones.')).toBeInTheDocument();
    });
    expect(input.value).toBe('');
    expect(input).toHaveFocus();
    expect(document.querySelectorAll('.search-result-item')).toHaveLength(0);
  });

  it('muestra precio real, stock e insignias de exclusivo en los resultados de busqueda', async () => {
    const exclusivo = {
      ...productoBase,
      id: 77,
      nombre: 'Crema Exclusiva Caja',
      precio_unidad: 0,
      venta_exclusiva_caja: true,
      precio_solo_caja: 110000,
      cantidad_solo_caja: 10,
      stock_total: 4,
    };
    axios.get.mockResolvedValue({ data: [exclusivo] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '7703153028695' } });

    await waitFor(() => expect(screen.getByText('Crema Exclusiva Caja')).toBeInTheDocument());
    expect(screen.getByText('$110.000')).toBeInTheDocument();
    expect(screen.getByText('Stock: 4')).toBeInTheDocument();
    expect(screen.getByText('Solo Caja')).toBeInTheDocument();
    expect(screen.queryByText('$0')).not.toBeInTheDocument();
  });

  it('muestra el stock del producto en el carrito al escanearlo', async () => {
    const producto = {
      ...productoBase,
      id: 16,
      nombre: 'Producto con stock',
      codigo_producto: '7700000000016',
      stock_total: 7,
    };
    axios.get.mockResolvedValue({ data: [producto] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '7700000000016' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => expect(screen.getByText('Producto con stock')).toBeInTheDocument());
    expect(document.querySelector('.cart-item-stock .stock-badge')).toHaveTextContent('Stock: 7');
    expect(document.querySelectorAll('.search-result-item')).toHaveLength(0);
  });

  it('advierte en el carrito cuando se supera el stock disponible', async () => {
    const producto = {
      ...productoBase,
      id: 15,
      nombre: 'Jarabe Prueba',
      precio_por_sobre: 0,
      precio_por_caja: 0,
      unidades_por_sobre: 0,
      unidades_por_caja: 0,
      stock_total: 1,
    };
    axios.get.mockResolvedValue({ data: [producto] });

    render(<PuntoDeVenta />);

    const input = screen.getByPlaceholderText('Buscar producto por nombre o código...');
    fireEvent.change(input, { target: { value: '7700000000015' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', bubbles: true });

    await waitFor(() => expect(screen.getByText('Jarabe Prueba')).toBeInTheDocument());
    expect(screen.queryByText(/Excede el stock disponible/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '+' }));

    await waitFor(() => {
      expect(screen.getByText('Excede el stock disponible (1).')).toBeInTheDocument();
    });
  });
});
