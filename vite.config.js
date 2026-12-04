import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { BACKEND_ORIGIN, DEV_PORT } from './src/config/lan.js'

// 说明：
// - 本项目已改为「在线浏览」形态：由 HTTP 服务（dev / 静态站点）提供页面，
//   局域网内任意设备可通过 http://192.168.68.76:<端口> 访问。
// - server.host / preview.host = 0.0.0.0：监听所有网卡，手机、其他电脑都能连。
// - proxy 把前端的 /api 转发到局域网后端（地址取自 src/config/lan.js）。
//   浏览器侧始终同源请求，天然没有跨域问题。
const proxy = {
  '/api': {
    target: BACKEND_ORIGIN,
    changeOrigin: true
  }
}

export default defineConfig({
  // 相对路径：同时兼容 HTTP 站点访问与 file:// 双击打开（hash 路由下均正常）
  base: './',
  plugins: [
    vue(),
    // 构建产物用普通 script 加载：IIFE 产物不依赖 ES Module，
    // 且 file:// 直接双击打开时 type="module" 会被浏览器 CORS 拦截导致白屏。
    {
      name: 'plain-script-for-file-open',
      transformIndexHtml(html) {
        return html.replace(
          /<script type="module" crossorigin src="([^"]+)"><\/script>/g,
          '<script defer src="$1"></script>'
        )
      }
    }
  ],
  server: {
    host: '0.0.0.0',
    port: DEV_PORT,
    strictPort: true,
    open: true,
    proxy
  },
  // vite preview 也按「在线站点」方式跑，方便快速验收构建产物
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    proxy
  },
  build: {
    // 不自动清空 dist：避免部分环境对批量删除的拦截；同名产物会被直接覆盖
    emptyOutDir: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        format: 'iife',
        name: 'XianDiaoApp',
        // 内容指纹：每次构建文件名都变，避免浏览器强缓存旧代码导致改动看不到
        entryFileNames: 'assets/index.[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]'
      }
    }
  }
})
