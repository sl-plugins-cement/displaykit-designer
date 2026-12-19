// Keep scene analysis and code generation off the interactive timeline.
'use strict';
importScripts('model.js' + location.search, 'playback.js' + location.search, 'export.js' + location.search);
let scene;
const estimates = new Map();
self.onmessage = ({ data: { project, standalone, optimize, name, id, options } }) => {
  try {
    if (project) {
      scene = project;
      estimates.clear();
    }
    if (!estimates.has(standalone)) estimates.set(standalone, DK.prepareExport(scene, standalone));
    const plan = estimates.get(standalone);
    self.postMessage({ id, source: plan.code(name, optimize, options), stats: plan.stats });
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
