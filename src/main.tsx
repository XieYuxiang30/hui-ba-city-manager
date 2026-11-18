import React from 'react';
import ReactDOM from 'react-dom/client';
import { assertValidAllConfig } from './config/validator';
import App from './ui/App';
import './ui/styles.css';

assertValidAllConfig();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
