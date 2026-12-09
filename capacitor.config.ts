import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.teyvat.team',
  appName: '提瓦特小助手',
  webDir: 'dist',
  android: {
    backgroundColor: '#101219',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
}

export default config
