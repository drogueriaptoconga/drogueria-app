import API_BASE from '../api';
import React, { useState } from 'react';
import axios from 'axios';
import './Login.css';

const CambiarContrasena = ({ onSaved }) => {
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError('');
        setSuccess('');
        if (newPassword.length < 12 || newPassword.length > 128) {
            setError('La nueva contraseña debe tener entre 12 y 128 caracteres.');
            return;
        }
        if (newPassword !== confirmation) {
            setError('Las contraseñas nuevas no coinciden.');
            return;
        }
        setIsSaving(true);
        try {
            await axios.post(`${API_BASE}/api/auth/change-password`, { currentPassword, newPassword });
            setCurrentPassword('');
            setNewPassword('');
            setConfirmation('');
            setSuccess('Contraseña actualizada correctamente.');
            if (typeof onSaved === 'function') onSaved();
        } catch (requestError) {
            setError(requestError.response?.data?.error || 'No se pudo cambiar la contraseña.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <main className="login-page">
            <form className="login-form" onSubmit={handleSubmit}>
                <h1>Cambiar contraseña</h1>
                <label htmlFor="current-password">Contraseña actual</label>
                <input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required />
                <label htmlFor="new-password">Nueva contraseña</label>
                <input id="new-password" type="password" autoComplete="new-password" minLength="12" maxLength="128" value={newPassword} onChange={event => setNewPassword(event.target.value)} required />
                <label htmlFor="confirm-password">Confirmar contraseña</label>
                <input id="confirm-password" type="password" autoComplete="new-password" minLength="12" maxLength="128" value={confirmation} onChange={event => setConfirmation(event.target.value)} required />
                {error && <p className="login-error" role="alert">{error}</p>}
                {success && <p className="login-success" role="status">{success}</p>}
                <button type="submit" disabled={isSaving}>{isSaving ? 'Guardando...' : 'Actualizar contraseña'}</button>
            </form>
        </main>
    );
};

export default CambiarContrasena;
