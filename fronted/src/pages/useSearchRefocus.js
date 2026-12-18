import { useEffect } from 'react';

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'number',
  'tel',
  'url',
  'password',
  'date',
  'datetime-local',
  'month',
  'time',
  'week'
]);

export function esCampoDeTexto(elemento) {
  if (!elemento || !(elemento instanceof Element)) return false;
  if (elemento.isContentEditable) return true;
  if (elemento.tagName === 'TEXTAREA') return true;
  if (elemento.tagName === 'INPUT') {
    const tipo = (elemento.getAttribute('type') || 'text').toLowerCase();
    return TEXT_INPUT_TYPES.has(tipo);
  }
  return false;
}

/**
 * Devuelve el foco al buscador despues de cualquier clic en controles que no sean
 * campos de texto (botones, radios, checkboxes, filas, etc.). Mientras haya un
 * formulario o modal abierto no mueve el foco para no interrumpir lo que se escribe.
 */
export default function useSearchRefocus(searchRef, enabled = true, blockedSelector = '') {
  useEffect(() => {
    if (!enabled) return undefined;

    const handleClick = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (blockedSelector && target.closest(blockedSelector)) return;
      if (target.closest('[data-no-search-refocus]')) return;
      if (target.closest('select')) return;
      if (esCampoDeTexto(target)) return;

      const actual = document.activeElement;
      if (esCampoDeTexto(actual) && actual !== searchRef.current) return;

      const input = searchRef.current;
      if (input && !input.disabled && document.activeElement !== input) {
        input.focus({ preventScroll: true });
      }
    };

    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [searchRef, enabled, blockedSelector]);
}
