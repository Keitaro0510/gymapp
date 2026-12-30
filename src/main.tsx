// アプリの入口（index.html が読む）
import './styles/app.css';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { start } from './bootstrap.ts';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
start();
