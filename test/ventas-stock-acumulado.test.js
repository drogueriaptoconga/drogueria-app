const test = require('node:test');
const assert = require('node:assert/strict');
const { calcularConsumoPorProducto } = require('../routes/ventas');

const producto = {
    id: 255,
    nombre: 'Dolex niño 2+ tableta masticable',
    precio_unidad: 1400,
    precio_por_sobre: 12000,
    unidades_por_sobre: 10,
    precio_por_caja: 0,
    unidades_por_caja: 0,
    stock_total: 14,
    venta_exclusiva_sobre: false,
    venta_exclusiva_caja: false,
};

test('suma el consumo de sobre y unidad del mismo producto', () => {
    const { consumoPorProducto, montoTotal } = calcularConsumoPorProducto([producto], [
        { producto_id: 255, cantidad_vendida: 1, tipo_venta: 'Sobre' },
        { producto_id: 255, cantidad_vendida: 1, tipo_venta: 'Unidad' },
    ]);

    assert.equal(consumoPorProducto.get(255).unidades, 11);
    assert.equal(montoTotal, 13400);
});

test('rechaza la venta cuando la suma de líneas supera el stock disponible', () => {
    assert.throws(
        () => calcularConsumoPorProducto([producto], [
            { producto_id: 255, cantidad_vendida: 1, tipo_venta: 'Sobre' },
            { producto_id: 255, cantidad_vendida: 5, tipo_venta: 'Unidad' },
        ]),
        /Stock insuficiente/
    );
});

test('permite la venta cuando la suma de líneas cabe en el stock', () => {
    const productoConStock = { ...producto, stock_total: 30 };
    const { consumoPorProducto } = calcularConsumoPorProducto([productoConStock], [
        { producto_id: 255, cantidad_vendida: 2, tipo_venta: 'Sobre' },
        { producto_id: 255, cantidad_vendida: 1, tipo_venta: 'Unidad' },
    ]);

    assert.equal(consumoPorProducto.get(255).unidades, 21);
});
