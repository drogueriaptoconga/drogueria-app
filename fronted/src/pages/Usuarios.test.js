import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Usuarios from './Usuarios';

jest.mock('axios');

const USUARIOS = [
  { id: 1, nombre_usuario: 'admin', rol: 'admin', activo: true },
  { id: 8, nombre_usuario: 'vendedor2', rol: 'vendedor', activo: true },
];

describe('Usuarios - cambio de contraseñas', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.setItem('authToken', 'token-prueba');
    window.localStorage.setItem('currentUser', JSON.stringify({ id: 1, nombre_usuario: 'admin', role: 'admin' }));
    axios.get.mockResolvedValue({ data: USUARIOS });
  });

  it('muestra el acceso para cambiar la contraseña del administrador', async () => {
    render(<MemoryRouter><Usuarios /></MemoryRouter>);

    expect(await screen.findByText('vendedor2')).toBeInTheDocument();
    const enlace = screen.getByRole('link', { name: 'Cambiar mi contraseña' });
    expect(enlace).toHaveAttribute('href', '/cambiar-contrasena');
  });

  it('permite al administrador restablecer la clave de un vendedor', async () => {
    axios.patch.mockResolvedValue({ data: { message: 'ok' } });
    render(<MemoryRouter><Usuarios /></MemoryRouter>);

    await screen.findByText('vendedor2');
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer clave' }));

    const input = screen.getByLabelText('Contraseña temporal');
    fireEvent.change(input, { target: { value: 'NuevaClaveLarga123' } });
    fireEvent.submit(input.closest('form'));

    await waitFor(() => {
      expect(axios.patch).toHaveBeenCalledWith(
        expect.stringContaining('/api/usuarios/8/password'),
        { password: 'NuevaClaveLarga123' }
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Contraseña restablecida para vendedor2');
  });
});
