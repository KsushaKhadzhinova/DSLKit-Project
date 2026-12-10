import { getStorage } from './utils/storage.js';

// Starts every component that finds its markup on the page; a failing component is reported and does not stop the others.
export const boot = (root, { components, logger = console }) => {
  const storage = getStorage(root.defaultView);
  const started = [];
  components.forEach((init) => {
    try {
      if (init({ root, storage })) started.push(init.name);
    } catch (error) {
      logger.error(`DSLKit: component ${init.name} failed`, error);
    }
  });
  // The placeholders of the markup stay hidden until the components have written the real content.
  root.documentElement.classList.add('is-ready');
  return started;
};
