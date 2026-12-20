import { render } from 'preact';
import './styles.css';
import { App } from './App';
import { setupSingleFilePWA } from './pwa';

// Same order as the original app: PWA injection runs immediately,
// then the app initializes (initApp inside App's mount effect).
setupSingleFilePWA();
render(<App />, document.getElementById('app')!);
