import { createApp } from '../app.js';
import { createStore } from '../store.js';

const app = createApp(createStore(process.env));
export default { fetch: request => app(request) };
