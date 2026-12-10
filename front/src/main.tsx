import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import Root from './Root';
import './styles/tokens.css';
import './styles/app.css';
import './styles/refresh.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('No se encontró #root');
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <Root />
    </BrowserRouter>
  </StrictMode>,
);
