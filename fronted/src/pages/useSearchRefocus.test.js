import React, { useRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import useSearchRefocus from './useSearchRefocus';

function TestHarness({ enabled = true, blockedSelector = '.modal-overlay' }) {
  const searchRef = useRef(null);
  useSearchRefocus(searchRef, enabled, blockedSelector);
  return (
    <div>
      <input ref={searchRef} placeholder="buscar" />
      <button>Filtro</button>
      <input type="number" placeholder="cantidad" />
      <select aria-label="tipo">
        <option>Unidad</option>
      </select>
      <div className="modal-overlay">
        <button>Boton modal</button>
      </div>
      <button data-no-search-refocus>Editar</button>
    </div>
  );
}

describe('useSearchRefocus', () => {
  it('devuelve el foco al buscador al hacer clic en un boton', () => {
    render(<TestHarness />);
    const search = screen.getByPlaceholderText('buscar');
    fireEvent.click(screen.getByText('Filtro'));
    expect(search).toHaveFocus();
  });

  it('no quita el foco a un campo de texto al hacer clic en el', () => {
    render(<TestHarness />);
    const search = screen.getByPlaceholderText('buscar');
    const cantidad = screen.getByPlaceholderText('cantidad');
    cantidad.focus();
    fireEvent.click(cantidad);
    expect(cantidad).toHaveFocus();
    expect(search).not.toHaveFocus();
  });

  it('no mueve el foco al hacer clic en un select', () => {
    render(<TestHarness />);
    const select = screen.getByLabelText('tipo');
    select.focus();
    fireEvent.click(select);
    expect(select).toHaveFocus();
  });

  it('no mueve el foco cuando el clic es dentro de un modal o formulario bloqueado', () => {
    render(<TestHarness />);
    const botonModal = screen.getByText('Boton modal');
    botonModal.focus();
    fireEvent.click(botonModal);
    expect(botonModal).toHaveFocus();
  });

  it('no mueve el foco si el control pide no enfocar el buscador', () => {
    render(<TestHarness />);
    const search = screen.getByPlaceholderText('buscar');
    fireEvent.click(screen.getByText('Editar'));
    expect(search).not.toHaveFocus();
  });

  it('no hace nada cuando esta deshabilitado', () => {
    render(<TestHarness enabled={false} />);
    const search = screen.getByPlaceholderText('buscar');
    fireEvent.click(screen.getByText('Filtro'));
    expect(search).not.toHaveFocus();
  });
});
