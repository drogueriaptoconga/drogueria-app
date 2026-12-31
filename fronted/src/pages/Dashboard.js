import API_BASE from '../api';
// src/pages/Dashboard.js
import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import './Dashboard.css';
import { getCurrentUser, getAuthHeaders } from '../auth';

const getMonthRange = (dateValue) => {
    const parts = String(dateValue || '').split('-');
    let year = Number(parts[0]);
    let month = Number(parts[1]);

    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        const now = new Date();
        year = now.getFullYear();
        month = now.getMonth() + 1;
    }

    const lastDay = new Date(year, month, 0).getDate();
    return {
        startDate: `${year}-${String(month).padStart(2, '0')}-01`,
        endDate: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    };
};

const formatCurrency = (value) => {
    const numero = Number(value) || 0;
    return numero.toLocaleString('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0
    });
};

const formatPercent = (value) => {
    const numero = Number(value) || 0;
    return `${numero.toLocaleString('es-CO', { maximumFractionDigits: 2 })}%`;
};

const Dashboard = ({ refreshIntervalMs = 10000 }) => {
    const today = new Date();
    const todayValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const [selectedDate, setSelectedDate] = useState(todayValue);
    const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('');
    const [dashboardData, setDashboardData] = useState({
        ventasDelDia: 0,
        ventasEfectivo: 0,
        ventasTransferencia: 0,
        ventasMixto: 0,
        ventasMes: 0,
        promedioMensual: 0,
        promedioDiaConVenta: 0,
        porcentajeTransferencia: 0,
        gastosDiarios: 0,
        gananciaNetaDiaria: 0,
        gananciaMensual: 0,
        porcentajeGananciaMensual: 0,
        capitalInvertido: 0,
        ventasSemana: []
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [lastUpdated, setLastUpdated] = useState(null);
    const requestSeqRef = useRef(0);
    const inFlightRef = useRef(false);

    const currentUser = getCurrentUser();

    const fetchData = useCallback(async ({ silent = false } = {}) => {
        if (silent && inFlightRef.current) return;
        const seq = ++requestSeqRef.current;
        inFlightRef.current = true;
        if (!silent) {
            setLoading(true);
            setError(null);
        }
        const headers = getAuthHeaders();
        const params = {
            fecha: selectedDate,
            ...(selectedPaymentMethod ? { metodo_pago: selectedPaymentMethod } : {})
        };
        const { startDate: mesInicio, endDate: mesFin } = getMonthRange(selectedDate);

        const [ventasRes, gananciaRes, semanaRes, promedioRes, resumenRes] = await Promise.allSettled([
            axios.get(`${API_BASE}/api/reportes/ventas_diarias`, { params, headers }),
            axios.get(`${API_BASE}/api/reportes/ganancia_diaria`, { params, headers }),
            axios.get(`${API_BASE}/api/reportes/ventas_semana`, { params: { fecha: selectedDate }, headers }),
            axios.get(`${API_BASE}/api/reportes/promedio_mensual`, { params: { fecha: selectedDate }, headers }),
            axios.get(`${API_BASE}/api/reportes/resumen`, {
                params: { startDate: mesInicio, endDate: mesFin },
                headers
            })
        ]);

        if (seq !== requestSeqRef.current) return;

        const failed = [ventasRes, gananciaRes, semanaRes, promedioRes, resumenRes].filter((r) => r.status === 'rejected');
        if (failed.length > 0) {
            console.error('Errores al cargar datos del dashboard:', failed.map((r) => r.reason?.message || r.reason));
        }
        if (failed.length === 5) {
            if (!silent) {
                setError('Error al cargar datos del dashboard. Por favor, intente de nuevo.');
                setLoading(false);
            }
            inFlightRef.current = false;
            return;
        }

        const ventasData = ventasRes.status === 'fulfilled' ? (ventasRes.value.data || {}) : null;
        const gananciaData = gananciaRes.status === 'fulfilled' ? (gananciaRes.value.data || {}) : null;
        const semanaData = semanaRes.status === 'fulfilled' ? (semanaRes.value.data || []) : null;
        const promedioData = promedioRes.status === 'fulfilled' ? (promedioRes.value.data || {}) : null;
        const resumenData = resumenRes.status === 'fulfilled' ? (resumenRes.value.data || {}) : null;

        setDashboardData((prev) => ({
            ...prev,
            ventasDelDia: ventasData ? (parseFloat(ventasData.ventas_diarias) || 0) : prev.ventasDelDia,
            ventasEfectivo: ventasData ? (parseFloat(ventasData.ventas_efectivo) || 0) : prev.ventasEfectivo,
            ventasTransferencia: ventasData ? (parseFloat(ventasData.ventas_transferencia) || 0) : prev.ventasTransferencia,
            ventasMixto: ventasData ? (parseFloat(ventasData.ventas_mixto) || 0) : prev.ventasMixto,
            porcentajeTransferencia: ventasData ? (parseFloat(ventasData.porcentaje_transferencia) || 0) : prev.porcentajeTransferencia,
            ventasMes: resumenData ? (parseFloat(resumenData.totalIngresos) || 0) : prev.ventasMes,
            promedioMensual: promedioData ? (parseFloat(promedioData.promedio_mensual) || 0) : prev.promedioMensual,
            promedioDiaConVenta: promedioData ? (parseFloat(promedioData.promedio_dia_con_venta) || 0) : prev.promedioDiaConVenta,
            gastosDiarios: gananciaData ? (parseFloat(gananciaData.gastos_diarios) || 0) : prev.gastosDiarios,
            gananciaNetaDiaria: gananciaData ? (parseFloat(gananciaData.ganancia_neta_diaria) || 0) : prev.gananciaNetaDiaria,
            gananciaMensual: resumenData ? (parseFloat(resumenData.gananciaNeta) || 0) : prev.gananciaMensual,
            porcentajeGananciaMensual: resumenData ? (parseFloat(resumenData.porcentajeGananciaNeta) || 0) : prev.porcentajeGananciaMensual,
            capitalInvertido: resumenData ? (parseFloat(resumenData.totalCapitalInvertido) || 0) : prev.capitalInvertido,
            ventasSemana: semanaData ? (Array.isArray(semanaData) ? semanaData : []) : prev.ventasSemana
        }));

        setLastUpdated(new Date());
        if (!silent) setLoading(false);
        inFlightRef.current = false;
    }, [selectedDate, selectedPaymentMethod]);

    useEffect(() => {
        fetchData({ silent: false });
    }, [fetchData]);

    useEffect(() => {
        const refrescarSiVisible = () => {
            if (document.visibilityState === 'visible') {
                fetchData({ silent: true });
            }
        };
        const timer = setInterval(refrescarSiVisible, refreshIntervalMs);
        document.addEventListener('visibilitychange', refrescarSiVisible);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refrescarSiVisible);
        };
    }, [fetchData, refreshIntervalMs]);

    if ((currentUser.role || '').toLowerCase() === 'asesor') {
        return (
            <div className="dashboard-container">
                <h2>403 - No autorizado</h2>
                <p>No tienes permisos para ver el Dashboard financiero.</p>
            </div>
        );
    }

    if (loading) return <div className="loading">Cargando datos del Dashboard...</div>;
    if (error) return <div className="error">{error}</div>;

    return (
        <div className="dashboard-container">
            <h1 className="dashboard-header">Dashboard de la Droguería</h1>

            <div className="dashboard-filters">
                <label>
                    Fecha de consulta
                    <input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} />
                </label>
                <label>
                    Método de pago
                    <select value={selectedPaymentMethod} onChange={(event) => setSelectedPaymentMethod(event.target.value)}>
                        <option value="">Todos</option>
                        <option value="Efectivo">Efectivo</option>
                        <option value="Transferencia">Transferencia</option>
                        <option value="Mixto">Mixto</option>
                    </select>
                </label>
                <span className="dashboard-updated" data-testid="dashboard-updated">
                    {lastUpdated ? `Actualizado ${lastUpdated.toLocaleTimeString('es-CO')}` : ''}
                </span>
            </div>
            
            <div className="kpi-grid">
                <div className="kpi-card">
                    <h2>Ventas del Día</h2>
                    <p>{formatCurrency(dashboardData.ventasDelDia)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Ventas Efectivo</h2>
                    <p>{formatCurrency(dashboardData.ventasEfectivo)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Ventas Transferencia</h2>
                    <p>{formatCurrency(dashboardData.ventasTransferencia)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Ventas Mixtas</h2>
                    <p>{formatCurrency(dashboardData.ventasMixto)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Venta Total del Mes</h2>
                    <p>{formatCurrency(dashboardData.ventasMes)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Promedio diario del mes</h2>
                    <p>{formatCurrency(dashboardData.promedioMensual)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Promedio por día con venta</h2>
                    <p>{formatCurrency(dashboardData.promedioDiaConVenta)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Porcentaje transferencia</h2>
                    <p>{formatPercent(dashboardData.porcentajeTransferencia)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Gastos del Día</h2>
                    <p style={{color: '#dc3545'}}>{formatCurrency(dashboardData.gastosDiarios)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Ganancia Neta del Día</h2>
                    <p style={{color: '#28a745'}}>{formatCurrency(dashboardData.gananciaNetaDiaria)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Ganancia Neta del Mes</h2>
                    <p style={{color: '#28a745'}}>{formatCurrency(dashboardData.gananciaMensual)}</p>
                </div>
                <div className="kpi-card">
                    <h2>% Ganancia Neta del Mes</h2>
                    <p style={{color: '#28a745'}}>{formatPercent(dashboardData.porcentajeGananciaMensual)}</p>
                </div>
                <div className="kpi-card">
                    <h2>Capital Invertido</h2>
                    <p>{formatCurrency(dashboardData.capitalInvertido)}</p>
                </div>
            </div>

            <div className="chart-container">
                <h2>Ventas de la Semana</h2>
                <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={dashboardData.ventasSemana}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="dia" />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="ventas" fill="#8884d8" name="Ventas diarias" />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};

export default Dashboard;