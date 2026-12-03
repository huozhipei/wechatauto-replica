export default defineNuxtConfig({
  devtools: { enabled: false },
  modules: ['@element-plus/nuxt'],
  experimental: { appManifest: false },
  compatibilityDate: '2024-11-01',
  css: ['~/assets/tokens.css', '~/assets/main.css'],
  runtimeConfig: {
    pythonExecutable: process.env.WECHAT_PYTHON || '',
    bridgeScript: process.env.WECHAT_BRIDGE_SCRIPT || '',
    public: {
      appName: 'WeChat Live Monitor'
    }
  }
})
