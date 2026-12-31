import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import CambiarContrasena from './CambiarContrasena';

jest.mock('axios');

describe('CambiarContrasena', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('envia el cambio de contraseña y muestra confirmacion', async () => {
    axios.post.mockResolvedValue({ data: { message: 'Contraseña actualizada.' } });
    const onSaved = jest.fn();

    render(<CambiarContrasena onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'ActualClave123' } });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'NuevaClaveLarga123' } });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'NuevaClaveLarga123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/auth/change-password'),
        { currentPassword: 'ActualClave123', newPassword: 'NuevaClaveLarga123' }
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Contraseña actualizada correctamente.');
    expect(onSaved).toHaveBeenCalled();
  });

  it('avisa si las contraseñas nuevas no coinciden sin llamar al servidor', async () => {
    render(<CambiarContrasena onSaved={jest.fn()} />);

    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'ActualClave123' } });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'NuevaClaveLarga123' } });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'OtraClaveLarga456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas nuevas no coinciden.');
    expect(axios.post).not.toHaveBeenCalled();
  });
});
