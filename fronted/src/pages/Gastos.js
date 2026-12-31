import API_BASE from '../api';
// src/pages/Gastos.js
import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import './Gastos.css';
import { getCurrentUser, getAuthHeaders } from '../auth';

const MEDIOS = ['Efectivo', 'Nequi'];
const MEDIOS_GASTO = ['Efectivo', 'Nequi', 'Mixto'];

const formatMoney = (value) => {
    const n = Number(value || 0);
    return n.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
};

const Gastos = () => {
    const [concepto, setConcepto] = useState('');
    const [monto, setMonto] = useState('');
    const [montoEfectivo, setMontoEfectivo] = useState('');
    const [montoNequi, setMontoNequi] = useState('');
    const [medioPago, setMedioPago] = useState('Efectivo');
    const [gastos, setGastos] = useState([]);
    const [ingresos, setIngresos] = useState([]);
    const [ingresoEfectivo, setIngresoEfectivo] = useState('');
    const [ingresoNequi, setIngresoNequi] = useState('');
    const [ingresoConcepto, setIngresoConcepto] = useState('');
    const [guardandoIngreso, setGuardandoIngreso] = useState(false);
    const [saldos, setSaldos] = useState([]);
    const [editingGasto, setEditingGasto] = useState(null);
    const [editSaldos, setEditSaldos] = useState({ Efectivo: '', Nequi: '' });
    const [claveAdmin, setClaveAdmin] = useState('');
    const [guardandoSaldos, setGuardandoSaldos] = useState(false);
    const [editandoSaldos, setEditandoSaldos] = useState(false);
    const [saldosFeedback, setSaldosFeedback] = useState(null);

    const currentUser = getCurrentUser();
    const role = (currentUser.role || '').toLowerCase();
    const esAdmin = role === 'admin';

    const fetchGastos = useCallback(async () => {
        try {
            const response = await axios.get(`${API_BASE}/api/gastos`, { headers: getAuthHeaders() });
            setGastos(Array.isArray(response.data) ? response.data : []);
        } catch (error) {
            console.error('Error al obtener los gastos:', error);
        }
    }, []);

    const applySaldos = useCallback((lista) => {
        if (!Array.isArray(lista) || lista.length === 0) return;
        setSaldos(lista);
        setEditSaldos((prev) => {
            const next = { ...prev };
            for (const s of lista) {
                if (MEDIOS.includes(s.medio)) next[s.medio] = String(s.saldo_inicial ?? 0);
            }
            return next;
        });
    }, []);

    const fetchSaldos = useCallback(async () => {
        try {
            const response = await axios.get(`${API_BASE}/api/gastos/saldos`, { headers: getAuthHeaders() });
            applySaldos(Array.isArray(response.data) ? response.data : []);
        } catch (error) {
            console.error('Error al obtener saldos:', error);
        }
    }, [applySaldos]);

    const fetchIngresos = useCallback(async () => {
        try {
            const response = await axios.get(`${API_BASE}/api/gastos/ingresos`, { headers: getAuthHeaders() });
            setIngresos(Array.isArray(response.data) ? response.data : []);
        } catch (error) {
            console.error('Error al obtener los ingresos:', error);
        }
    }, []);

    useEffect(() => {
        if (role === 'asesor') return;
        fetchGastos();
        fetchIngresos();
        fetchSaldos();
    }, [role, fetchGastos, fetchIngresos, fetchSaldos]);

    if (role === 'asesor') {
        return (
            <div className="gastos-container">
                <h2>403 - No autorizado</h2>
                <p>No tienes permisos para gestionar gastos.</p>
            </div>
        );
    }

    const startEditGasto = (gasto) => {
        setEditingGasto(gasto);
        setConcepto(gasto.concepto);
        setMonto(String(gasto.monto));
        const tipo = MEDIOS_GASTO.includes(gasto.medio_pago) ? gasto.medio_pago : 'Efectivo';
        setMedioPago(tipo);
        if (tipo === 'Mixto') {
            setMontoEfectivo(String(gasto.monto_efectivo ?? ''));
            setMontoNequi(String(gasto.monto_nequi ?? ''));
        } else {
            setMontoEfectivo('');
            setMontoNequi('');
        }
    };

    const cancelEdit = () => {
        setEditingGasto(null);
        setConcepto('');
        setMonto('');
        setMontoEfectivo('');
        setMontoNequi('');
        setMedioPago('Efectivo');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!concepto.trim()) {
            alert('El concepto es obligatorio.');
            return;
        }
        if (!MEDIOS_GASTO.includes(medioPago)) {
            alert('Selecciona si el gasto salió de Efectivo, Nequi o Mixto.');
            return;
        }

        let payload;
        if (medioPago === 'Mixto') {
            const efectivoValue = parseFloat(montoEfectivo);
            const nequiValue = parseFloat(montoNequi);
            if (Number.isNaN(efectivoValue) || efectivoValue <= 0 || Number.isNaN(nequiValue) || nequiValue <= 0) {
                alert('En un gasto mixto, escribe un monto mayor a cero en Efectivo y en Nequi.');
                return;
            }
            payload = {
                concepto: concepto.trim(),
                medio_pago: 'Mixto',
                monto: Math.round((efectivoValue + nequiValue) * 100) / 100,
                monto_efectivo: Math.round(efectivoValue * 100) / 100,
                monto_nequi: Math.round(nequiValue * 100) / 100,
            };
        } else {
            const montoValue = parseFloat(monto);
            if (Number.isNaN(montoValue) || montoValue <= 0) {
                alert('El monto debe ser un número mayor a cero.');
                return;
            }
            payload = { concepto: concepto.trim(), monto: montoValue, medio_pago: medioPago };
        }

        try {
            if (editingGasto) {
                const response = await axios.put(`${API_BASE}/api/gastos/${editingGasto.id}`, payload, { headers: getAuthHeaders() });
                if (response?.data?.saldos) applySaldos(response.data.saldos);
                alert('Gasto actualizado con éxito.');
            } else {
                const response = await axios.post(`${API_BASE}/api/gastos`, payload, { headers: getAuthHeaders() });
                if (response?.data?.saldos) applySaldos(response.data.saldos);
                alert('Gasto registrado. El saldo se descontó.');
            }
            cancelEdit();
            fetchGastos();
            fetchSaldos();
        } catch (error) {
            console.error('Error al guardar el gasto:', error);
            alert(error?.response?.data?.error || 'Error al guardar el gasto. Por favor, intente de nuevo.');
        }
    };

    const handleDelete = async (gasto) => {
        const ok = window.confirm(`¿Borrar el gasto "${gasto.concepto}" por ${formatMoney(gasto.monto)} (${gasto.medio_pago || 'Efectivo'})? El saldo se devolverá.`);
        if (!ok) return;
        try {
            const response = await axios.delete(`${API_BASE}/api/gastos/${gasto.id}`, { headers: getAuthHeaders() });
            if (response?.data?.saldos) applySaldos(response.data.saldos);
            if (editingGasto?.id === gasto.id) cancelEdit();
            fetchGastos();
            fetchSaldos();
        } catch (error) {
            console.error('Error al borrar el gasto:', error);
            alert(error?.response?.data?.error || 'No se pudo borrar el gasto.');
        }
    };

    const handleSubmitIngreso = async (e) => {
        e.preventDefault();
        const efectivo = ingresoEfectivo === '' ? 0 : parseFloat(ingresoEfectivo);
        const nequi = ingresoNequi === '' ? 0 : parseFloat(ingresoNequi);
        if (
            !Number.isFinite(efectivo) || !Number.isFinite(nequi) ||
            efectivo < 0 || nequi < 0 || (efectivo <= 0 && nequi <= 0)
        ) {
            alert('Escribe un monto mayor a cero en Efectivo o en Nequi.');
            return;
        }

        setGuardandoIngreso(true);
        try {
            const response = await axios.post(`${API_BASE}/api/gastos/ingresos`, {
                monto_efectivo: Math.round(efectivo * 100) / 100,
                monto_nequi: Math.round(nequi * 100) / 100,
                concepto: ingresoConcepto.trim(),
            }, { headers: getAuthHeaders() });
            if (response?.data?.saldos) applySaldos(response.data.saldos);
            setIngresoEfectivo('');
            setIngresoNequi('');
            setIngresoConcepto('');
            alert('Ingreso registrado. El saldo se sumó.');
            fetchIngresos();
            fetchSaldos();
        } catch (error) {
            console.error('Error al guardar el ingreso:', error);
            alert(error?.response?.data?.error || 'Error al registrar el ingreso.');
        } finally {
            setGuardandoIngreso(false);
        }
    };

    const handleDeleteIngreso = async (ingreso) => {
        const detalle = [
            ingreso.monto_efectivo > 0 ? `Efectivo ${formatMoney(ingreso.monto_efectivo)}` : '',
            ingreso.monto_nequi > 0 ? `Nequi ${formatMoney(ingreso.monto_nequi)}` : '',
        ].filter(Boolean).join(' · ');
        const ok = window.confirm(`¿Borrar el ingreso (${detalle})? El saldo se descontará.`);
        if (!ok) return;
        try {
            const response = await axios.delete(`${API_BASE}/api/gastos/ingresos/${ingreso.id}`, { headers: getAuthHeaders() });
            if (response?.data?.saldos) applySaldos(response.data.saldos);
            fetchIngresos();
            fetchSaldos();
        } catch (error) {
            console.error('Error al borrar el ingreso:', error);
            alert(error?.response?.data?.error || 'No se pudo borrar el ingreso.');
        }
    };

    const cancelarEdicionSaldos = () => {
        setEditSaldos(() => {
            const next = { Efectivo: '', Nequi: '' };
            for (const s of saldos) {
                if (MEDIOS.includes(s.medio)) next[s.medio] = String(s.saldo_inicial ?? 0);
            }
            return next;
        });
        setClaveAdmin('');
        setEditandoSaldos(false);
        setSaldosFeedback(null);
    };

    const totalSaldos = MEDIOS.reduce((total, medio) => {
        const saldo = saldos.find((s) => s.medio === medio);
        return total + (Number(saldo?.saldo_actual) || 0);
    }, 0);

    const handleGuardarSaldos = async (e) => {
        e.preventDefault();
        if (!esAdmin) {
            alert('Solo el administrador puede cambiar los saldos iniciales.');
            return;
        }
        if (!claveAdmin.trim()) {
            alert('Escribe tu clave de administrador para guardar los saldos iniciales.');
            return;
        }
        const payload = {
            clave: claveAdmin,
            saldos: MEDIOS.map((medio) => ({
                medio,
                saldo_inicial: Number(editSaldos[medio] || 0),
            })),
        };
        for (const s of payload.saldos) {
            if (!Number.isFinite(s.saldo_inicial) || s.saldo_inicial < 0) {
                alert(`El saldo inicial de ${s.medio} no es válido.`);
                return;
            }
        }
        setGuardandoSaldos(true);
        setSaldosFeedback(null);
        try {
            const response = await axios.put(`${API_BASE}/api/gastos/saldos`, payload, { headers: getAuthHeaders() });
            if (response?.data?.saldos) applySaldos(response.data.saldos);
            setClaveAdmin('');
            setEditandoSaldos(false);
            setSaldosFeedback({ tipo: 'exito', texto: 'Cambio exitoso: saldos iniciales guardados.' });
            fetchSaldos();
        } catch (error) {
            console.error('Error al guardar saldos:', error);
            if (error?.response?.status === 403) {
                setClaveAdmin('');
                setSaldosFeedback({ tipo: 'error', texto: 'Contraseña errada. Verifica tu clave de administrador e intenta de nuevo.' });
            } else {
                setSaldosFeedback({ tipo: 'error', texto: error?.response?.data?.error || 'No se pudieron guardar los saldos.' });
            }
        } finally {
            setGuardandoSaldos(false);
        }
    };

    return (
        <div className="gastos-container">
            <h1>Gestión de Gastos</h1>

            <div className="saldos-section">
                <h2>Saldos (Efectivo / Nequi)</h2>
                <div className="saldos-grid">
                    {MEDIOS.map((medio) => {
                        const s = saldos.find((x) => x.medio === medio) || { saldo_inicial: 0, total_gastos: 0, saldo_actual: 0 };
                        return (
                            <div key={medio} className={`saldo-card ${medio === 'Nequi' ? 'nequi' : 'efectivo'}`}>
                                <div className="saldo-medio">{medio}</div>
                                <div className="saldo-actual">{formatMoney(s.saldo_actual)}</div>
                                <div className="saldo-detalle">
                                    Inicial: {formatMoney(s.saldo_inicial)} · Gastos: {formatMoney(s.total_gastos)} · Ingresos: {formatMoney(s.total_ingresos)}
                                </div>
                            </div>
                        );
                    })}
                    <div className="saldo-card total" data-testid="saldo-total">
                        <div className="saldo-medio">Saldo total</div>
                        <div className="saldo-actual">{formatMoney(totalSaldos)}</div>
                        <div className="saldo-detalle">Efectivo + Nequi</div>
                    </div>
                </div>
                {saldosFeedback && (
                    <p
                        className={`saldos-feedback ${saldosFeedback.tipo}`}
                        role={saldosFeedback.tipo === 'error' ? 'alert' : 'status'}
                    >
                        {saldosFeedback.texto}
                    </p>
                )}
                {esAdmin ? (
                    editandoSaldos ? (
                        <form className="saldos-form" onSubmit={handleGuardarSaldos}>
                            <div className="saldos-form-grid">
                                {MEDIOS.map((medio) => (
                                    <label key={medio} className="saldo-input-group">
                                        <span>Saldo inicial {medio}</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={editSaldos[medio]}
                                            onChange={(e) => setEditSaldos((prev) => ({ ...prev, [medio]: e.target.value }))}
                                        />
                                    </label>
                                ))}
                            </div>
                            <label className="saldo-input-group saldos-clave-group">
                                <span>Clave de administrador</span>
                                <input
                                    type="password"
                                    value={claveAdmin}
                                    onChange={(e) => setClaveAdmin(e.target.value)}
                                    placeholder="Escribe tu clave para guardar los saldos"
                                    autoComplete="current-password"
                                    required
                                />
                            </label>
                            <div className="saldos-form-actions">
                                <button type="submit" className="btn-guardar-saldos" disabled={guardandoSaldos}>
                                    {guardandoSaldos ? 'Guardando...' : 'Guardar saldos iniciales'}
                                </button>
                                <button
                                    type="button"
                                    className="btn-cancelar-saldos"
                                    onClick={cancelarEdicionSaldos}
                                    disabled={guardandoSaldos}
                                >
                                    Cancelar
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className="saldos-bloqueados">
                            <div className="saldos-form-grid">
                                {MEDIOS.map((medio) => (
                                    <label key={medio} className="saldo-input-group">
                                        <span>Saldo inicial {medio}</span>
                                        <input
                                            type="number"
                                            value={editSaldos[medio]}
                                            disabled
                                            aria-label={`Saldo inicial ${medio} bloqueado`}
                                        />
                                    </label>
                                ))}
                            </div>
                            <p className="saldos-bloqueados-hint">
                                Los saldos iniciales están bloqueados. Para cambiarlos necesitas tu clave de administrador.
                            </p>
                            <button
                                type="button"
                                className="btn-editar-saldos"
                                onClick={() => { setSaldosFeedback(null); setEditandoSaldos(true); }}
                            >
                                Cambiar saldos iniciales
                            </button>
                        </div>
                    )
                ) : (
                    <p className="saldos-solo-admin">
                        Solo el administrador puede asignar o editar los saldos iniciales. Tú puedes consultar los saldos y registrar gastos.
                    </p>
                )}
            </div>

            <div className="form-section ingresos-section">
                <h2>Dinero que entró (Efectivo / Nequi)</h2>
                <p className="ingresos-hint">
                    Registra aquí el dinero que entra, sin importar de dónde venga. Se suma a los saldos y queda guardado en el historial.
                </p>
                <form onSubmit={handleSubmitIngreso}>
                    <div className="form-group ingresos-grid">
                        <label>
                            Efectivo que entra
                            <input
                                type="number"
                                aria-label="Ingreso en Efectivo"
                                step="0.01"
                                min="0"
                                placeholder="0"
                                value={ingresoEfectivo}
                                onChange={(e) => setIngresoEfectivo(e.target.value)}
                            />
                        </label>
                        <label>
                            Nequi que entra
                            <input
                                type="number"
                                aria-label="Ingreso en Nequi"
                                step="0.01"
                                min="0"
                                placeholder="0"
                                value={ingresoNequi}
                                onChange={(e) => setIngresoNequi(e.target.value)}
                            />
                        </label>
                    </div>
                    <div className="form-group">
                        <label>Concepto (opcional):</label>
                        <input
                            type="text"
                            aria-label="Concepto del ingreso"
                            placeholder="Ej.: Conteo del día"
                            value={ingresoConcepto}
                            onChange={(e) => setIngresoConcepto(e.target.value)}
                        />
                    </div>
                    <div className="form-buttons">
                        <button type="submit" className="btn-registrar-ingreso" disabled={guardandoIngreso}>
                            {guardandoIngreso ? 'Guardando...' : 'Registrar ingreso'}
                        </button>
                    </div>
                </form>

                <h3>Historial de ingresos</h3>
                <table>
                    <thead>
                        <tr>
                            <th>Efectivo</th>
                            <th>Nequi</th>
                            <th>Concepto</th>
                            <th>Fecha</th>
                            <th>Registrado por</th>
                            {esAdmin && <th>Acciones</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {ingresos.map((ingreso) => (
                            <tr key={ingreso.id}>
                                <td>{formatMoney(ingreso.monto_efectivo)}</td>
                                <td>{formatMoney(ingreso.monto_nequi)}</td>
                                <td>{ingreso.concepto || '—'}</td>
                                <td>{new Date(ingreso.fecha_ingreso).toLocaleDateString('es-CO')}</td>
                                <td>{ingreso.nombre_usuario || '—'}</td>
                                {esAdmin && (
                                    <td className="acciones-gasto">
                                        <button className="delete-button" onClick={() => handleDeleteIngreso(ingreso)}>Borrar</button>
                                    </td>
                                )}
                            </tr>
                        ))}
                        {ingresos.length === 0 && (
                            <tr>
                                <td colSpan={esAdmin ? 6 : 5} style={{ textAlign: 'center', color: '#666' }}>No hay ingresos registrados.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="form-section">
                <h2>{editingGasto ? 'Editar Gasto' : 'Registrar Nuevo Gasto'}</h2>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label>Concepto:</label>
                        <input
                            type="text"
                            aria-label="Concepto"
                            value={concepto}
                            onChange={(e) => setConcepto(e.target.value)}
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>¿De dónde salió?</label>
                        <div className="medio-pago-options">
                            {MEDIOS_GASTO.map((m) => (
                                <label key={m} className={`medio-option ${medioPago === m ? 'selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="medio_pago"
                                        value={m}
                                        checked={medioPago === m}
                                        onChange={() => setMedioPago(m)}
                                    />
                                    {m === 'Mixto' ? 'Mixto (Efectivo + Nequi)' : m}
                                </label>
                            ))}
                        </div>
                    </div>
                    {medioPago === 'Mixto' ? (
                        <>
                            <div className="form-group">
                                <label>Parte en Efectivo:</label>
                                <input
                                    type="number"
                                    aria-label="Parte en Efectivo"
                                    step="0.01"
                                    min="0"
                                    value={montoEfectivo}
                                    onChange={(e) => setMontoEfectivo(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label>Parte en Nequi (transferencia):</label>
                                <input
                                    type="number"
                                    aria-label="Parte en Nequi"
                                    step="0.01"
                                    min="0"
                                    value={montoNequi}
                                    onChange={(e) => setMontoNequi(e.target.value)}
                                    required
                                />
                            </div>
                            <p className="gasto-mixto-total">
                                Total del gasto: {formatMoney((parseFloat(montoEfectivo) || 0) + (parseFloat(montoNequi) || 0))}
                            </p>
                        </>
                    ) : (
                        <div className="form-group">
                            <label>Monto:</label>
                            <input
                                type="number"
                                aria-label="Monto del gasto"
                                step="0.01"
                                min="0"
                                value={monto}
                                onChange={(e) => setMonto(e.target.value)}
                                required
                            />
                        </div>
                    )}
                    <div className="form-buttons">
                        <button type="submit">{editingGasto ? 'Actualizar Gasto' : 'Registrar Gasto'}</button>
                        {editingGasto && (
                            <button type="button" className="cancel-button" onClick={cancelEdit}>Cancelar</button>
                        )}
                    </div>
                </form>
            </div>

            <hr />

            <div className="list-section">
                <h2>Historial de Gastos</h2>
                <table>
                    <thead>
                        <tr>
                            <th>Concepto</th>
                            <th>Monto</th>
                            <th>Medio</th>
                            <th>Fecha</th>
                            <th>Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {gastos.map((gasto) => (
                            <tr key={gasto.id}>
                                <td>{gasto.concepto}</td>
                                <td>{formatMoney(gasto.monto)}</td>
                                <td>
                                    {gasto.medio_pago || 'Efectivo'}
                                    {gasto.medio_pago === 'Mixto' && (
                                        <div className="gasto-mixto-detalle">
                                            Efectivo: {formatMoney(gasto.monto_efectivo)} · Nequi: {formatMoney(gasto.monto_nequi)}
                                        </div>
                                    )}
                                </td>
                                <td>{new Date(gasto.fecha_gasto).toLocaleDateString('es-CO')}</td>
                                <td className="acciones-gasto">
                                    <button className="edit-button" onClick={() => startEditGasto(gasto)}>Editar</button>
                                    <button className="delete-button" onClick={() => handleDelete(gasto)}>Borrar</button>
                                </td>
                            </tr>
                        ))}
                        {gastos.length === 0 && (
                            <tr>
                                <td colSpan={5} style={{ textAlign: 'center', color: '#666' }}>No hay gastos registrados.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default Gastos;
