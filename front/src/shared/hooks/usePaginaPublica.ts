import { useEffect } from 'react';

/**
 * Las páginas públicas (portada, ingresar) usan el scroll del documento; el panel no
 * (tokens.css fija html/body a la altura de la ventana). También pone el título.
 */
export function usePaginaPublica(titulo: string) {
  useEffect(() => {
    const html = document.documentElement;
    const antes = document.title;
    html.classList.add('is-public');
    document.title = titulo;
    return () => {
      html.classList.remove('is-public');
      document.title = antes;
    };
  }, [titulo]);
}
