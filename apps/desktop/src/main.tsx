import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { useState } from 'react';
function Agent() {
  const [status, setStatus] = useState('Ready for runtime check');
  return (
    <main style={{ fontFamily: 'system-ui', padding: 20 }}>
      <h2>Jobs Finder</h2>
      <p role="status">{status}</p>
      <button
        onClick={() =>
          void invoke<string>('check_runtime')
            .then((v) => setStatus('Node ' + v))
            .catch(() => setStatus('Runtime unavailable'))
        }
      >
        Check Node sidecar
      </button>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Agent />);
