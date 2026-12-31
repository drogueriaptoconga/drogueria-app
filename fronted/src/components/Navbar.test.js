import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Navbar from './Navbar';

jest.mock('axios');

describe('Navbar - cambio de contraseña solo para admin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    axios.get.mockReturnValue(new Promise(() => {}));
    window.localStorage.clear();
  });

  it('muestra el enlace Cambiar contraseña al administrador', () => {
    render(
      <MemoryRouter>
        <Navbar currentUser={{ role: 'admin', username: 'admin' }} onLogout={jest.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Cambiar contraseña' })).toHaveAttribute('href', '/cambiar-contrasena');
  });

  it('no muestra el enlace ni la opcion de usuarios al vendedor', () => {
    render(
      <MemoryRouter>
        <Navbar currentUser={{ role: 'vendedor', username: 'vendedor2' }} onLogout={jest.fn()} />
      </MemoryRouter>
    );

    expect(screen.queryByRole('link', { name: 'Cambiar contraseña' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument();
  });
});
