import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'pe.edu.carrion.comunidad',
  appName: 'Comunidad Carrión',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;