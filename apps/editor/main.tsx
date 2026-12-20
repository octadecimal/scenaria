import { createRoot } from 'react-dom/client';
import { Harness } from './Harness.tsx';
import './harness.css';

createRoot(document.getElementById('root')!).render(<Harness />);
