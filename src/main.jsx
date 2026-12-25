import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './themes/walnut.css';
import './themes/shore.css';
import './themes/jelly.css';
import './themes/ansi.css';
import './themes/pirate.css';
import './themes/oil.css';
import './themes/contour.css';
import './themes/vcr.css';
import './themes/portal.css';

createRoot(document.getElementById('root')).render(<App />);

// it loaded: the next failed load gets its tries back (index.html)
try { sessionStorage.removeItem('sbc.retry'); } catch { /* private browsing */ }
