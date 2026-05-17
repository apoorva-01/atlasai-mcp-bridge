// Forge UI Kit 2 entrypoint.
// The bundler sets jsxFactory='ForgeUI.createElement'; the namespace import provides it.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import * as ForgeUI from '@forge/react';
import ForgeReconciler from '@forge/react';
import AdminPage from './admin-page';

// Module-level render call registers the component tree with the Forge bridge.
// The exported `run` satisfies the manifest handler regex (<module>.<export>)
// but is not called by the runtime — module evaluation triggers the render.
ForgeReconciler.render(<AdminPage />);

// eslint-disable-next-line @typescript-eslint/no-empty-function
export const run = () => {};
