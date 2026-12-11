import React from 'react';
import { createRoot } from 'react-dom/client';
import { initialize } from 'react-devtools-inline/frontend';

const iframe = document.getElementById('target');
const params = new URLSearchParams(location.search);
// Only a page served from this computer may be loaded into the profiled frame.
const port = Number(params.get('port')) || 5173;
iframe.src = `http://localhost:${port}/`;
const DevTools = initialize(iframe.contentWindow);
createRoot(document.getElementById('root')).render(
  <DevTools browserTheme="light" defaultTab={params.get('tab') || 'components'} showTabBar={true} hideToggleErrorAction hideToggleSuspenseAction hideLogAction hideViewSourceAction />,
);
iframe.addEventListener('load', () => setTimeout(() => iframe.contentWindow.postMessage({ source: 'rdt-harness', type: 'activate' }, '*'), 300));
