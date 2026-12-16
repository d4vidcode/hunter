import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  comprarItem,
  equiparItem,
  esItemPropio,
  esMiraPropia,
  loadProgression,
  PRECIO_MIRAS,
  sanitizeProgression,
  saveProgression,
} from '../src/game/achievements.ts';
import {
  CATALOGO_TIENDA,
  itemsPorTipo,
  obtenerItemTienda,
} from '../src/game/catalogo.ts';

function storageFalso() {
  const datos = new Map<string, string>();
  return {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => {
      datos.set(clave, valor);
    },
  };
}

/** Deja un almacenamiento con el saldo de monedas indicado. */
function storageConMonedas(monedas: number) {
  const storage = storageFalso();
  saveProgression({ ...loadProgression(storage), monedas }, storage);
  return storage;
}

const AHORA = 1_700_000_000_000;

describe('catálogo de la tienda (Fase 4)', () => {
  it('tiene los 4 tipos con los precios acordados e ids únicos', () => {
    assert.equal(itemsPorTipo('mira').length, 5);
    assert.equal(itemsPorTipo('ropa').length, 4);
    assert.equal(itemsPorTipo('efecto').length, 5);
    assert.equal(itemsPorTipo('mascota').length, 3);
    const ids = CATALOGO_TIENDA.map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length);

    assert.equal(obtenerItemTienda('gorro')?.precio, 80);
    assert.equal(obtenerItemTienda('panuelo')?.precio, 50);
    assert.equal(obtenerItemTienda('chullo')?.precio, 120);
    assert.equal(obtenerItemTienda('poncho')?.precio, 200);
    assert.equal(obtenerItemTienda('vizcacha')?.precio, 180);
    assert.equal(obtenerItemTienda('alpaca')?.precio, 250);
    assert.equal(obtenerItemTienda('halcon')?.precio, 300);
    assert.equal(obtenerItemTienda('chispa')?.precio, 60);
    assert.equal(obtenerItemTienda('anillo')?.precio, 90);
    assert.equal(obtenerItemTienda('burbujas')?.precio, 110);
    assert.equal(obtenerItemTienda('estrella')?.precio, 140);
    assert.equal(obtenerItemTienda('clasico')?.precio, 0);
    // Los precios de mira del catálogo coinciden con PRECIO_MIRAS (Fase 3).
    for (const item of itemsPorTipo('mira')) {
      assert.equal(item.precio, PRECIO_MIRAS[item.id as keyof typeof PRECIO_MIRAS]);
    }
    assert.equal(obtenerItemTienda('no-existe'), undefined);
  });
});

describe('comprarItem (Fase 4)', () => {
  it('sin saldo no compra, no cobra y no anota en el ledger', () => {
    const storage = storageConMonedas(10);
    const resultado = comprarItem('gorro', storage, AHORA);
    assert.equal(resultado.comprada, false);
    assert.equal(resultado.state.monedas, 10);
    assert.equal(esItemPropio(resultado.state, 'gorro'), false);
    assert.equal(resultado.state.movimientos.some((m) => m.concepto.startsWith('compra')), false);
    assert.equal(loadProgression(storage).monedas, 10);
  });

  it('con saldo descuenta una sola vez y anota compra:<id> en el ledger', () => {
    const storage = storageConMonedas(200);
    const compra = comprarItem('gorro', storage, AHORA);
    assert.equal(compra.comprada, true);
    assert.equal(compra.state.monedas, 120);
    assert.equal(esItemPropio(compra.state, 'gorro'), true);
    const mov = compra.state.movimientos.at(-1);
    assert.equal(mov?.concepto, 'compra:gorro');
    assert.equal(mov?.cantidad, -80);
    assert.equal(mov?.saldo, 120);

    // Segunda compra: ya es propio, no vuelve a cobrar.
    const otraVez = comprarItem('gorro', storage, AHORA);
    assert.equal(otraVez.comprada, true);
    assert.equal(otraVez.state.monedas, 120);
    assert.equal(otraVez.state.movimientos.length, compra.state.movimientos.length);
  });

  it('comprar una mira conserva el concepto legado y queda en mirasCompradas', () => {
    const storage = storageConMonedas(100);
    const compra = comprarItem('neon', storage, AHORA);
    assert.equal(compra.comprada, true);
    assert.equal(compra.state.monedas, 100 - PRECIO_MIRAS.neon);
    assert.equal(compra.state.movimientos.at(-1)?.concepto, 'compra:mira:neon');
    assert.deepEqual(compra.state.mirasCompradas, ['neon']);
    assert.equal(compra.state.tiendaCompradas.includes('neon'), true);
    assert.equal(esMiraPropia(compra.state, 'neon'), true);
  });

  it('el saldo nunca baja de cero y un id inexistente no se compra', () => {
    const storage = storageConMonedas(80);
    assert.equal(comprarItem('gorro', storage, AHORA).state.monedas, 0);
    const sinSaldo = comprarItem('panuelo', storage, AHORA);
    assert.equal(sinSaldo.comprada, false);
    assert.equal(sinSaldo.state.monedas, 0);
    assert.equal(comprarItem('no-existe', storage, AHORA).comprada, false);
    // La clásica y el efecto clásico son propios sin comprarlos.
    assert.equal(comprarItem('clasica', storage, AHORA).comprada, true);
    assert.equal(esItemPropio(loadProgression(storage), 'clasico'), true);
  });
});

describe('migración y saneamiento de la tienda', () => {
  it('las miras de la Fase 3 migran a tiendaCompradas', () => {
    const state = sanitizeProgression({
      mirasCompradas: ['neon', 'neon', 'invalida', 'clasica'] as never,
      tiendaCompradas: ['gorro', 'gorro', 'no-existe'],
    });
    assert.deepEqual(state.tiendaCompradas, ['neon', 'gorro']);
    assert.equal(esItemPropio(state, 'neon'), true);
    assert.equal(esItemPropio(state, 'gorro'), true);
    assert.equal(esItemPropio(state, 'poncho'), false);
  });

  it('el equipamiento no propio o inválido vuelve a los valores por defecto', () => {
    const sinComprar = sanitizeProgression({
      ropaPerro: 'poncho',
      efectoDisparo: 'anillo',
      mascota: 'halcon',
    });
    assert.equal(sinComprar.ropaPerro, null);
    assert.equal(sinComprar.efectoDisparo, 'clasico');
    assert.equal(sinComprar.mascota, null);

    const comprado = sanitizeProgression({
      tiendaCompradas: ['poncho', 'halcon'],
      ropaPerro: 'poncho',
      efectoDisparo: 'anillo',
      mascota: 'halcon',
    });
    assert.equal(comprado.ropaPerro, 'poncho');
    assert.equal(comprado.efectoDisparo, 'clasico'); // el anillo no se compró
    assert.equal(comprado.mascota, 'halcon');
  });
});

describe('equiparItem (Fase 4)', () => {
  it('solo equipa ítems propios del tipo correcto; null quita ropa/mascota', () => {
    const storage = storageConMonedas(500);

    // Sin comprar: no se puede equipar.
    assert.equal(equiparItem('ropa', 'gorro', storage).equipado, false);
    assert.equal(loadProgression(storage).ropaPerro, null);

    comprarItem('gorro', storage, AHORA);
    const equipado = equiparItem('ropa', 'gorro', storage);
    assert.equal(equipado.equipado, true);
    assert.equal(equipado.state.ropaPerro, 'gorro');
    assert.equal(loadProgression(storage).ropaPerro, 'gorro');

    // Tipo incorrecto o mascota no propia: no cambia nada.
    assert.equal(equiparItem('ropa', 'alpaca', storage).equipado, false);
    assert.equal(equiparItem('mascota', 'alpaca', storage).equipado, false);
    assert.equal(loadProgression(storage).ropaPerro, 'gorro');

    // Quitar la ropa con null sí funciona; el efecto no se quita con null.
    assert.equal(equiparItem('ropa', null, storage).equipado, true);
    assert.equal(loadProgression(storage).ropaPerro, null);
    assert.equal(equiparItem('efecto', null, storage).equipado, false);

    // El efecto clásico (gratis) se puede equipar sin comprarlo.
    assert.equal(equiparItem('efecto', 'clasico', storage).equipado, true);
    assert.equal(loadProgression(storage).efectoDisparo, 'clasico');
  });

  it('tras comprar una mascota se puede equipar y persiste', () => {
    const storage = storageConMonedas(300);
    comprarItem('halcon', storage, AHORA);
    assert.equal(equiparItem('mascota', 'halcon', storage).equipado, true);
    assert.equal(loadProgression(storage).mascota, 'halcon');
    assert.equal(equiparItem('mascota', null, storage).equipado, true);
    assert.equal(loadProgression(storage).mascota, null);
  });
});
