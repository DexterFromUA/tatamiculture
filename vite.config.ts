import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, type Plugin, type ProxyOptions } from 'vite'

function storefrontPreviewConfig(): Plugin {
  let settings: { url?: string; key?: string }
  return {
    name: 'tatami-storefront-preview-config',
    apply: 'build',
    configResolved({ env }) {
      settings = { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_ANON_KEY }
    },
    generateBundle() {
      if (settings.url && settings.key) this.emitFile({
        type: 'asset',
        fileName: '__tatami-preview.json',
        source: JSON.stringify(settings),
      })
    },
  }
}

function mantoProxy(market: 'eu' | 'pl'): [string, ProxyOptions] {
  const prefix = `/__manto-source/${market}`
  const locale = market === 'pl' ? 'pol' : 'eng'
  const pattern = `^${prefix}/(?:product-${locale}-\\d+(?:-[^/?#]+)?\\.html|(?:hpeciai/|data/include/cms/|data/gfx/pictures/)[^?#]+\\.(?:webp|jpe?g|png))$`
  return [pattern, {
    target: `https://www.mantoshop.${market}`,
    changeOrigin: true,
    rewrite: path => path.slice(prefix.length),
    proxyTimeout: 8000,
    configure(proxy) {
      proxy.on('proxyReq', request => {
        for (const header of ['authorization', 'cookie', 'origin', 'referer']) request.removeHeader(header)
      })
    },
  }]
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    storefrontPreviewConfig(),
  ],
  server: {
    proxy: Object.fromEntries([mantoProxy('eu'), mantoProxy('pl')]),
  },
})
