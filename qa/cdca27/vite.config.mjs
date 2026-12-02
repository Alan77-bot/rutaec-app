import {defineConfig,mergeConfig} from '../../frontend/node_modules/vite/dist/node/index.js';
import original from '../../frontend/vite.config.ts';
export default mergeConfig(original,defineConfig({server:{proxy:{'/api':{target:'http://localhost:3000',changeOrigin:false}}}}));
