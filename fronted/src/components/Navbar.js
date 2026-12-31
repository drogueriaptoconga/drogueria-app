import API_BASE from '../api';
// src/components/Navbar.js
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import './Navbar.css';
import { clearAuthSession, getAuthHeaders } from '../auth';

const Navbar = ({ currentUser, onLogout }) => {
    const role = (currentUser.role || '').toLowerCase();
    const [isBackingUp, setIsBackingUp] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [appVersion, setAppVersion] = useState('');

    useEffect(() => {
        axios.get(`${API_BASE}/api/version`)
            .then(({ data }) => {
                if (data?.version) setAppVersion(data.version);
            })
            .catch(() => {});
    }, []);

    const isAdmin = role === 'admin';
    const showFinancial = isAdmin;

    const handleLogout = async () => {
        try {
            await axios.post(`${API_BASE}/api/auth/logout`);
        } catch (error) {
            console.error('Error al cerrar sesión:', error.message);
        } finally {
            clearAuthSession();
            onLogout();
        }
    };

    const handleBackup = async () => {
        setIsBackingUp(true);
        try {
            const response = await axios.get(`${API_BASE}/api/backup`, {
                headers: getAuthHeaders(),
                responseType: 'blob'
            });
            const url = window.URL.createObjectURL(response.data);
            const link = document.createElement('a');
            const contentDisposition = response.headers['content-disposition'] || '';
            const filename = contentDisposition.match(/filename="?([^";]+)"?/i)?.[1]
                || `drogueria_backup_${new Date().toISOString().slice(0, 10)}.dump`;

            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
            window.alert(`Respaldo descargado: ${filename}\nRevisa la carpeta de Descargas.`);
        } catch (error) {
            let message = error.message;
            const responseBody = error.response?.data;
            if (responseBody?.text) {
                try {
                    const responseText = await responseBody.text();
                    message = JSON.parse(responseText).error || message;
                } catch (parseError) {
                    message = responseBody.size ? message : 'No se pudo generar el respaldo.';
                }
            }
            window.alert(`No se pudo crear el respaldo: ${message}`);
        } finally {
            setIsBackingUp(false);
        }
    };

    const handleSync = async () => {
        setIsSyncing(true);
        try {
            const { data } = await axios.post(`${API_BASE}/api/supabase/sync`, {}, {
                headers: getAuthHeaders()
            });
            window.alert(data.message || 'Sincronización con Supabase completada.');
        } catch (error) {
            const message = error.response?.data?.error || error.message;
            const detail = error.response?.data?.detalle;
            const detailText = Array.isArray(detail) && detail.length ? `\n\n${detail.join('\n')}` : '';
            window.alert(`No se pudo sincronizar: ${message}${detailText}`);
        } finally {
            setIsSyncing(false);
        }
    };

    return (
        <nav className="navbar">
            <div className="logo">
                <Link to={isAdmin ? '/' : '/punto-de-venta'}>Droguería App</Link>
            </div>
            <ul className="nav-links">
                {showFinancial && (
                    <li>
                        <Link to="/">Dashboard</Link>
                    </li>
                )}
                {showFinancial && (
                    <li>
                        <Link to="/productos">Productos</Link>
                    </li>
                )}
                <li>
                    <Link to="/punto-de-venta">Punto de Venta</Link>
                </li>
                {showFinancial && (
                    <li>
                        <Link to="/historial-ventas">Historial de Ventas</Link>
                    </li>
                )}
                {showFinancial && (
                    <li>
                        <Link to="/ventas-por-vendedor">Ventas por Vendedor</Link>
                    </li>
                )}
                {showFinancial && (
                    <li>
                        <Link to="/entradas-stock">Entradas de Stock</Link>
                    </li>
                )}
                <li>
                    <Link to="/traslados">Traslados</Link>
                </li>
                <li>
                    <Link to="/gastos">Gastos</Link>
                </li>
                {showFinancial && (
                    <li>
                        <Link to="/reportes">Reportes</Link>
                    </li>
                )}
                {isAdmin && (
                    <li>
                        <Link to="/usuarios">Usuarios</Link>
                    </li>
                )}
                {isAdmin && (
                    <li>
                        <Link to="/cambiar-contrasena">Cambiar contraseña</Link>
                    </li>
                )}
                <li className="nav-user">
                    {currentUser.username} ({isAdmin ? 'Admin' : 'Vendedor'})
                    {appVersion && <span className="nav-version"> · v{appVersion}</span>}
                </li>
                {isAdmin && (
                    <li>
                        <button className="nav-action" type="button" onClick={handleBackup} disabled={isBackingUp}>
                            {isBackingUp ? 'Generando respaldo...' : 'Respaldar BD'}
                        </button>
                    </li>
                )}
                {isAdmin && (
                    <li>
                        <button className="nav-action" type="button" onClick={handleSync} disabled={isSyncing}>
                            {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                        </button>
                    </li>
                )}
                <li>
                    <button className="nav-logout" type="button" onClick={handleLogout}>Cerrar sesión</button>
                </li>
            </ul>
        </nav>
    );
};

export default Navbar;